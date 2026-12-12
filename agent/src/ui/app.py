import json
import socket
import platform
import customtkinter as ctk
from typing import Optional, Dict, Any

from .theme import THEME
from .modal_utils import (
    apply_window_icon,
    center_window_on_screen,
    enable_windows_dpi_awareness,
    set_windows_app_user_model_id,
)
from .login_frame import LoginFrame
from .dashboard_frame import DashboardFrame
from ..config.settings import APP_WINDOW_TITLE, get_settings
from ..config.policy import MonitoringPolicy
from ..storage.sqlite import LocalStorage
from ..sync.api_client import ApiClient
from ..system.metrics import get_machine_guid
from ..system import autostart
from ..system.secure_store import decrypt_text, encrypt_text
from ..utils.logger import setup_logger

logger = setup_logger("AgentApp")

class AgentApp(ctk.CTk):
    def __init__(self):
        set_windows_app_user_model_id("WorkforceIQ.Agent")
        enable_windows_dpi_awareness()
        super().__init__()

        # Appearance configuration
        ctk.set_appearance_mode("Dark")
        ctk.set_default_color_theme("blue")

        self._base_title = APP_WINDOW_TITLE
        self.title(self._base_title)
        self.minsize(720, 600)
        center_window_on_screen(self, 880, 740)
        self.configure(fg_color=THEME["bg_dark"])
        apply_window_icon(self, logger=logger)

        # Dependencies
        self.settings = get_settings()
        self.storage = LocalStorage(self.settings.sqlite_db_path)
        self.client = ApiClient(self.settings.api_base_url)

        # Machine identification
        self.machine_guid = get_machine_guid()
        self.computer_name = socket.gethostname()
        self.os_platform = platform.system()
        self.os_version = platform.version()

        # Session state
        self.current_user: Optional[Dict[str, Any]] = None
        self.current_org: Optional[Dict[str, Any]] = None
        self.device_token: Optional[str] = None
        self.monitoring_policy = MonitoringPolicy()
        self.idle_threshold = 180.0
        self.shift_timings: Dict[str, str] = {
            "shiftStart": "10:00",
            "shiftEnd": "19:00",
            "lateAfter": "10:10",
            "earlyBefore": "18:55",
        }
        self.lunch_break: Dict[str, Any] = {
            "enabled": False,
            "start": "13:00",
            "end": "14:00",
        }

        # Frame container
        self.current_frame: Optional[ctk.CTkFrame] = None

        # Clean shutdown handler
        self.protocol("WM_DELETE_WINDOW", self._on_close)

        # Refresh auto-start path if already enabled (handles moved exe)
        autostart.refresh()

        # Sync auto-start switch with real HKCU Run state whenever window regains focus
        self.bind("<FocusIn>", self._on_window_focus_in, add="+")

        # Initial bootstrap: check for cached user session or show login
        self._bootstrap_session()

    def _on_window_focus_in(self, event):
        if event.widget is self and isinstance(self.current_frame, DashboardFrame):
            self.current_frame.sync_autostart_state()

    def _load_prefilled_credentials(self) -> tuple[str, str, bool]:
        """Loads remembered email and DPAPI-decrypted password if Remember me is enabled."""
        remember_me = self.storage.get_metadata("remember_me") == "1"
        if not remember_me:
            return ("", "", False)
        remembered_email = self.storage.get_metadata("remembered_email") or ""
        enc_pw = self.storage.get_metadata("remembered_password_enc") or ""
        decrypted_pw = ""
        if enc_pw:
            decrypted = decrypt_text(enc_pw)
            if decrypted is None:
                self.storage.delete_metadata("remembered_password_enc")
            else:
                decrypted_pw = decrypted
        return (remembered_email, decrypted_pw, True)

    def _bootstrap_session(self):
        """Checks Remember me preference & SQLite session; clears stale session if disabled."""
        remember_me = self.storage.get_metadata("remember_me")
        self.device_token = self.storage.get_metadata("device_token") or self.settings.device_token

        if remember_me != "1":
            self.storage.clear_cached_session()
            self.storage.clear_remembered_credentials()
            self._show_login_frame(prefilled_email="", prefilled_password="", remember_me=False)
            return

        cached_user_json = self.storage.get_metadata("cached_user_profile")
        cached_org_json = self.storage.get_metadata("cached_org_profile")

        if cached_user_json and cached_org_json:
            try:
                self.current_user = json.loads(cached_user_json)
                self.current_org = json.loads(cached_org_json)
                logger.info(f"Loaded existing session for user: {self.current_user.get('email')}")
                self._ensure_pairing_and_show_dashboard()
                return
            except Exception as exc:
                logger.warning(f"Could not parse cached session: {exc}")
                self.storage.clear_cached_session()

        remembered_email, decrypted_pw, _ = self._load_prefilled_credentials()
        self._show_login_frame(
            prefilled_email=remembered_email,
            prefilled_password=decrypted_pw,
            remember_me=True,
        )

    def _show_login_frame(
        self,
        prefilled_email: str = "",
        prefilled_password: str = "",
        remember_me: bool = False,
        initial_error: str = "",
    ):
        if self.current_frame:
            self.current_frame.destroy()

        self.current_frame = LoginFrame(
            master=self,
            api_client=self.client,
            on_login_success=self._on_login_success,
            prefilled_email=prefilled_email,
            prefilled_password=prefilled_password,
            remember_me=remember_me,
            app_version=self.settings.agent_version,
            initial_error=initial_error,
            on_clear_saved_password=lambda: self.storage.delete_metadata("remembered_password_enc"),
        )
        self.current_frame.pack(fill="both", expand=True)

    def _on_login_success(
        self,
        user_info: Dict[str, Any],
        org_info: Dict[str, Any],
        tokens: Dict[str, Any],
        remember_me: bool = False,
        password: str = "",
    ):
        self.current_user = user_info
        self.current_org = org_info

        # Persist Remember me preference, email & DPAPI-encrypted password after successful login
        if remember_me and user_info.get("email"):
            encrypted_pw = encrypt_text(password) if password else ""
            self.storage.save_remembered_credentials(str(user_info["email"]), encrypted_pw)
        else:
            self.storage.clear_remembered_credentials()

        # Cache session in local storage
        self.storage.set_metadata("cached_user_profile", json.dumps(user_info))
        self.storage.set_metadata("cached_org_profile", json.dumps(org_info))
        if tokens.get("accessToken"):
            self.storage.set_metadata("access_token", tokens["accessToken"])

        # Enable auto-start automatically after first successful login on this machine
        if self.storage.get_metadata("autostart_initialized") != "1":
            autostart.enable()
            self.storage.set_metadata("autostart_initialized", "1")

        self._ensure_pairing_and_show_dashboard()

    def _ensure_pairing_and_show_dashboard(self):
        """Shows dashboard immediately and pairs/wakes backend on a background thread without freezing UI."""
        assigned_email = self.current_user.get("email") if self.current_user else None
        org_id = str(self.current_org.get("id")) if self.current_org else None

        self._show_dashboard_frame()

        import threading

        def pair_task():
            self.client.check_health(timeout=60.0)
            pair_res = self.client.pair_device(
                machine_guid=self.machine_guid,
                computer_name=self.computer_name,
                os_platform=self.os_platform,
                os_version=self.os_version,
                agent_version=self.settings.agent_version,
                organisation_id=org_id,
                assigned_user_email=assigned_email,
            )
            self.after(0, lambda: self._apply_pair_result(pair_res, assigned_email))

        threading.Thread(target=pair_task, daemon=True).start()

    def _apply_pair_result(self, pair_res: Dict[str, Any], assigned_email: Optional[str]):
        if pair_res.get("success"):
            data = pair_res.get("data", {})
            self.device_token = data.get("deviceToken")
            self.storage.set_metadata("device_token", self.device_token)
            paired_org_id = data.get("organisationId")
            paired_org_name = data.get("organisationName")
            if paired_org_id:
                self.storage.set_metadata("organisation_id", str(paired_org_id))
                if self.current_org is None:
                    self.current_org = {}
                self.current_org["id"] = str(paired_org_id)
                if paired_org_name:
                    self.current_org["name"] = paired_org_name
                self.storage.set_metadata("cached_org_profile", json.dumps(self.current_org))
            policy_str = data.get("monitoringLevel", "level_1")
            settings_info = data.get("settings", {})
            self.idle_threshold = float(settings_info.get("idleThresholdSeconds", 180))
            screenshot_interval = int(settings_info.get("screenshotIntervalSeconds", 300))
            if isinstance(settings_info.get("shiftTimings"), dict):
                self.shift_timings.update(settings_info["shiftTimings"])
            if isinstance(settings_info.get("lunchBreak"), dict):
                self.lunch_break.update(settings_info["lunchBreak"])
            level_int = 2 if policy_str == "level_2" else 1

            self.monitoring_policy = MonitoringPolicy(
                monitoring_level=level_int,
                screenshots_enabled=(level_int == 2),
                screenshot_interval_seconds=screenshot_interval,
            )
            logger.info(f"Agent successfully paired for {assigned_email}. Level: {policy_str.upper()}")

            if isinstance(self.current_frame, DashboardFrame):
                self.current_frame.device_token = self.device_token or ""
                if paired_org_id:
                    self.current_frame.organisation_id = str(paired_org_id)
                self.current_frame.monitoring_policy = self.monitoring_policy
                self.current_frame._on_heartbeat_settings({"settings": settings_info})
                self.current_frame._load_today_attendance()
        else:
            err_str = str(pair_res.get("error") or "")
            logger.warning(f"Device pairing returned error: {err_str}")
            lower_err = err_str.lower()
            is_rejected = any(
                marker in lower_err
                for marker in ("401", "403", "404", "revoked", "inactive", "mismatch", "unrecognized", "unauthorized")
            )
            if is_rejected:
                if isinstance(self.current_frame, DashboardFrame):
                    if self.current_frame.worker and self.current_frame.worker.is_running():
                        self.current_frame.worker.stop()
                self.storage.clear_cached_session()
                self.current_user = None
                self.current_org = None
                remembered_email, decrypted_pw, remember_me = self._load_prefilled_credentials()
                if not remember_me:
                    self.storage.clear_remembered_credentials()
                self._show_login_frame(
                    prefilled_email=remembered_email,
                    prefilled_password=decrypted_pw,
                    remember_me=remember_me,
                    initial_error="Your session or device pairing was rejected by the server. Please sign in again.",
                )

    def _show_dashboard_frame(self):
        if self.current_frame:
            self.current_frame.destroy()

        self.current_frame = DashboardFrame(
            master=self,
            api_client=self.client,
            user_info=self.current_user or {},
            org_info=self.current_org or {},
            device_token=self.device_token or "",
            monitoring_policy=self.monitoring_policy,
            idle_threshold=self.idle_threshold,
            shift_timings=self.shift_timings,
            lunch_break=self.lunch_break,
            app_version=self.settings.agent_version,
            on_logout=self._on_logout,
        )
        self.current_frame.pack(fill="both", expand=True)

    def _get_root_hwnd(self) -> Optional[int]:
        if platform.system() != "Windows":
            return None
        try:
            import ctypes
            hwnd = self.winfo_id()
            # GA_ROOT = 2 resolves the outer top-level Windows HWND
            root_hwnd = ctypes.windll.user32.GetAncestor(hwnd, 2)
            return int(root_hwnd or hwnd)
        except Exception:
            return None

    def get_window_attention_state(self) -> tuple[bool, bool]:
        """Returns (is_minimized, is_in_background)."""
        is_minimized = False
        try:
            is_minimized = self.state() == "iconic"
        except Exception:
            pass

        is_in_background = is_minimized
        if platform.system() == "Windows":
            try:
                import ctypes
                fg_hwnd = ctypes.windll.user32.GetForegroundWindow()
                root_hwnd = self._get_root_hwnd()
                if root_hwnd:
                    is_in_background = (fg_hwnd != root_hwnd) or is_minimized
            except Exception:
                pass

        return is_minimized, is_in_background

    def set_warning_attention(self, active: bool) -> None:
        """Prefixes title with '(!) ' and flashes taskbar when in background."""
        try:
            self.title(f"(!) {self._base_title}" if active else self._base_title)
        except Exception:
            pass

        if platform.system() != "Windows":
            return
        try:
            import ctypes
            from ctypes import Structure, byref, c_uint, c_void_p, sizeof

            root_hwnd = self._get_root_hwnd()
            if not root_hwnd:
                return

            class FLASHWINFO(Structure):
                _fields_ = [
                    ("cbSize", c_uint),
                    ("hwnd", c_void_p),
                    ("dwFlags", c_uint),
                    ("uCount", c_uint),
                    ("dwTimeout", c_uint),
                ]

            FLASHW_STOP = 0x00000000
            FLASHW_TRAY = 0x00000002
            FLASHW_TIMERNOFG = 0x0000000C

            if active:
                _, is_in_background = self.get_window_attention_state()
                if not is_in_background:
                    return
                flags = FLASHW_TRAY | FLASHW_TIMERNOFG
            else:
                flags = FLASHW_STOP

            fwi = FLASHWINFO(
                cbSize=sizeof(FLASHWINFO),
                hwnd=root_hwnd,
                dwFlags=flags,
                uCount=0,
                dwTimeout=0,
            )
            ctypes.windll.user32.FlashWindowEx(byref(fwi))
        except Exception:
            pass

    def _on_logout(self, reason: str = "sign_out"):
        """Notifies backend in background, clears cached session, and displays login frame."""
        logger.info("Logging out current user from agent.")
        self.set_warning_attention(False)

        device_token = self.device_token or self.storage.get_metadata("device_token") or ""
        org_id = str((self.current_org or {}).get("id") or self.storage.get_metadata("organisation_id") or "")
        access_token = self.storage.get_metadata("access_token")
        if device_token or access_token:
            import threading

            threading.Thread(
                target=lambda: self.client.logout(
                    device_token=device_token,
                    organisation_id=org_id,
                    access_token=access_token,
                    reason=reason,
                    timeout=3.0,
                ),
                daemon=True,
            ).start()

        self.storage.clear_cached_session()
        remembered_email, decrypted_pw, remember_me = self._load_prefilled_credentials()
        if not remember_me:
            self.storage.clear_remembered_credentials()
        self.current_user = None
        self.current_org = None
        self._show_login_frame(
            prefilled_email=remembered_email,
            prefilled_password=decrypted_pw,
            remember_me=remember_me,
        )

    def _on_close(self):
        """Gracefully terminate background workers before destroying window."""
        self.set_warning_attention(False)
        if isinstance(self.current_frame, DashboardFrame):
            if self.current_frame.worker and self.current_frame.worker.is_running():
                logger.info("Stopping active monitoring worker on window close...")
                self.current_frame.worker.stop()
        self.destroy()
