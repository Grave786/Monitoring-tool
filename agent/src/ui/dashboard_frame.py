import datetime
import time
import threading
import customtkinter as ctk
from typing import Callable, Dict, Any, Optional
from .theme import THEME, SPACING, RADIUS, TYPOGRAPHY
from .idle_warning import IdleWarningPopup
from .modal_utils import configure_centered_modal
from ..sync.api_client import ApiClient
from ..config.policy import MonitoringPolicy
from ..config.settings import APP_NAME
from ..ui.monitor_worker import MonitorWorker
from ..system import autostart
from ..utils.logger import setup_logger

logger = setup_logger("DashboardFrame")

IST_TZ = datetime.timezone(datetime.timedelta(hours=5, minutes=30))


class DashboardFrame(ctk.CTkFrame):
    def __init__(
        self,
        master,
        api_client: ApiClient,
        user_info: Dict[str, Any],
        org_info: Dict[str, Any],
        device_token: str,
        monitoring_policy: MonitoringPolicy,
        idle_threshold: float,
        on_logout: Callable[[], None],
        shift_timings: Optional[Dict[str, str]] = None,
        lunch_break: Optional[Dict[str, Any]] = None,
        app_version: str = "1.0.4",
        **kwargs,
    ):
        super().__init__(master, fg_color=THEME["bg_dark"], **kwargs)
        self.client = api_client
        self.user_info = user_info
        self.org_info = org_info
        self.device_token = device_token
        self.organisation_id = str(org_info.get("id") or org_info.get("_id") or org_info.get("organisationId") or "")
        self.monitoring_policy = monitoring_policy
        self.idle_threshold = idle_threshold
        self.on_logout = on_logout
        self.app_version = app_version
        self.shift_timings: Dict[str, str] = {
            "shiftStart": "10:00",
            "shiftEnd": "19:00",
            "lateAfter": "10:10",
            "earlyBefore": "18:55",
        }
        if shift_timings:
            self.shift_timings.update(shift_timings)
        self.lunch_break: Dict[str, Any] = {
            "enabled": False,
            "start": "13:00",
            "end": "14:00",
        }
        if isinstance(lunch_break, dict):
            self.lunch_break.update(lunch_break)

        # Attendance and runtime state
        self._destroyed = False
        self.is_monitoring = False
        self.is_workstation_idle = False
        self.is_backend_reachable = True
        self.connection_state = "connecting"
        self._pulse_phase = False
        self.attendance_status_text = "Ready to start"
        self.attendance_status_sub = "Click the button below to clock in"
        self.attendance_status_type = "ready"
        self.clock_in_time_str: Optional[str] = None
        self.clock_out_time_str: Optional[str] = None
        self.active_seconds = 0
        self.worker: Optional[MonitorWorker] = None
        self.idle_warning_popup: Optional[IdleWarningPopup] = None
        self._feedback_after_id: Optional[str] = None
        self.server_utc_anchor: Optional[datetime.datetime] = None
        self.monotonic_anchor: Optional[float] = None

        self._build_ui()
        self._load_today_attendance()

        # Start 1-second UI clock / ticker and periodic settings refresh (even before monitoring starts)
        self._tick_timer()
        self._pulse_status_dot()
        self._schedule_settings_refresh()

    def _format_display_name(self) -> str:
        raw_name = str(self.user_info.get("name") or "").strip()
        if raw_name and "@" not in raw_name:
            return raw_name
        email = str(self.user_info.get("email") or raw_name or "Employee").strip()
        local_part = email.split("@", 1)[0] if "@" in email else email
        words = [w for w in local_part.replace(".", " ").replace("_", " ").replace("-", " ").split() if w]
        return " ".join(w.capitalize() for w in words) if words else "Employee"

    def _format_idle_chip(self) -> str:
        secs = max(1, int(round(self.idle_threshold)))
        if secs >= 60 and secs % 60 == 0:
            return f"Idle after {secs // 60} min"
        if secs >= 60:
            mins = round(secs / 60, 1)
            return f"Idle after {mins:g} min"
        return f"Idle after {secs}s"

    def _update_footer_chips(self):
        if self._destroyed:
            return
        self.idle_chip.configure(text=self._format_idle_chip())

    def _update_connection_status(self, state: str):
        if self._destroyed:
            return
        self.connection_state = state
        if state == "connected":
            self.conn_dot_label.configure(text_color=THEME["emerald"])
            self.conn_status_label.configure(text="Connected", text_color=THEME["text_secondary"])
        elif state == "offline":
            self.conn_dot_label.configure(text_color=THEME["ruby"])
            self.conn_status_label.configure(text="Offline", text_color=THEME["text_ruby"])
        else:
            self.conn_dot_label.configure(text_color=THEME["amber"])
            self.conn_status_label.configure(text="Connecting", text_color=THEME["text_secondary"])

    def sync_autostart_state(self):
        if self._destroyed:
            return
        try:
            self.autostart_var.set(autostart.is_enabled())
        except Exception:
            pass

    def _attach_tooltip(self, widget, text: str):
        tip_win = {"win": None}

        def show_tip(_event=None):
            if self._destroyed or tip_win["win"] is not None:
                return
            try:
                import tkinter as tk
                tw = tk.Toplevel(widget)
                tw.wm_overrideredirect(True)
                tw.wm_attributes("-topmost", True)
                tw.configure(bg=THEME["card_bg_elevated"], padx=1, pady=1)
                lbl = tk.Label(
                    tw,
                    text=text,
                    bg=THEME["card_bg_elevated"],
                    fg=THEME["text_primary"],
                    font=(TYPOGRAPHY["family"], 9),
                    padx=8,
                    pady=4,
                )
                lbl.pack()
                tw.update_idletasks()
                x = max(8, widget.winfo_rootx() + widget.winfo_width() - tw.winfo_reqwidth())
                y = max(8, widget.winfo_rooty() - tw.winfo_reqheight() - 6)
                tw.wm_geometry(f"+{x}+{y}")
                tip_win["win"] = tw
            except Exception:
                tip_win["win"] = None

        def hide_tip(_event=None):
            tw = tip_win["win"]
            tip_win["win"] = None
            if tw is not None:
                try:
                    tw.destroy()
                except Exception:
                    pass

        widget.bind("<Enter>", show_tip, add="+")
        widget.bind("<Leave>", hide_tip, add="+")
        widget.bind("<ButtonPress-1>", hide_tip, add="+")

    def _pulse_status_dot(self):
        if self._destroyed:
            return
        if self.is_monitoring and not self.is_workstation_idle:
            self._pulse_phase = not self._pulse_phase
            dot_color = THEME["text_emerald"] if self._pulse_phase else THEME["emerald"]
            self.status_pill.configure(text_color=dot_color)
            self.live_indicator.configure(text_color=dot_color)
        self.after(900, self._pulse_status_dot)

    def _build_ui(self):
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(1, weight=1)

        # -------------------------------------------------------------
        # 1. Top Navbar / Header Bar
        # -------------------------------------------------------------
        top_bar = ctk.CTkFrame(
            self,
            fg_color=THEME["card_bg"],
            height=56,
            corner_radius=0,
            border_width=1,
            border_color=THEME["card_border"],
        )
        top_bar.grid(row=0, column=0, sticky="ew")
        top_bar.grid_columnconfigure(1, weight=1)

        brand_frame = ctk.CTkFrame(top_bar, fg_color="transparent")
        brand_frame.grid(row=0, column=0, padx=SPACING["xl"], pady=SPACING["md"], sticky="w")

        brand_logo = ctk.CTkLabel(
            brand_frame,
            text=f"⚡ {APP_NAME.upper()}",
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=14, weight="bold"),
            text_color=THEME["blue"],
        )
        brand_logo.pack(side="left")

        org_name = self.org_info.get("name", "Acme Corporation")
        org_pill = ctk.CTkLabel(
            brand_frame,
            text=org_name,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["sm"],
            padx=SPACING["sm"],
            pady=2,
        )
        org_pill.pack(side="left", padx=(SPACING["md"], 0))

        user_frame = ctk.CTkFrame(top_bar, fg_color="transparent")
        user_frame.grid(row=0, column=2, padx=SPACING["xl"], pady=SPACING["md"], sticky="e")

        user_name = self._format_display_name()
        user_initials = "".join([part[0] for part in user_name.split()[:2]]).upper() or "U"

        avatar_label = ctk.CTkLabel(
            user_frame,
            text=user_initials,
            font=ctk.CTkFont(*TYPOGRAPHY["badge"]),
            text_color="#FFFFFF",
            fg_color=THEME["indigo"],
            width=28,
            height=28,
            corner_radius=14,
        )
        avatar_label.pack(side="left", padx=(0, SPACING["sm"]))

        user_label = ctk.CTkLabel(
            user_frame,
            text=user_name,
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
        )
        user_label.pack(side="left", padx=(0, SPACING["md"]))

        logout_btn = ctk.CTkButton(
            user_frame,
            text="Sign Out",
            command=self._handle_sign_out,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            fg_color=THEME["card_bg_elevated"],
            hover_color=THEME["ruby_glow"],
            text_color=THEME["text_secondary"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=76,
            height=30,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )
        logout_btn.pack(side="left")

        # -------------------------------------------------------------
        # 2. Main Body Content (Scrollable + Max Width 1100px Centered)
        # -------------------------------------------------------------
        self.body_scroll = ctk.CTkScrollableFrame(
            self,
            fg_color="transparent",
        )
        self.body_scroll.grid(row=1, column=0, sticky="nsew")
        self.body_scroll.grid_columnconfigure(0, weight=1)

        self.content_wrap = ctk.CTkFrame(self.body_scroll, fg_color="transparent")
        self.content_wrap.grid(row=0, column=0, sticky="ew", padx=SPACING["xl"], pady=SPACING["lg"])

        # Non-blocking inline feedback / toast / offline banner
        self.feedback_banner = ctk.CTkFrame(
            self.content_wrap,
            fg_color=THEME["toast_error_bg"],
            corner_radius=RADIUS["md"],
            border_width=1,
            border_color=THEME["ruby"],
        )
        self.feedback_label = ctk.CTkLabel(
            self.feedback_banner,
            text="",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            text_color=THEME["text_primary"],
            anchor="w",
            wraplength=480,
            justify="left",
        )
        self.feedback_label.pack(side="left", fill="x", expand=True, padx=SPACING["lg"], pady=SPACING["sm"])

        self.retry_btn = ctk.CTkButton(
            self.feedback_banner,
            text="Retry",
            command=self._handle_retry_connection,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            fg_color=THEME["card_bg_elevated"],
            hover_color=THEME["surface_hover"],
            text_color=THEME["text_primary"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=72,
            height=28,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )

        # Primary Dashboard Card
        center_card = ctk.CTkFrame(
            self.content_wrap,
            fg_color=THEME["card_bg"],
            corner_radius=RADIUS["lg"],
            border_width=1,
            border_color=THEME["border_subtle"],
        )
        center_card.pack(fill="x", pady=SPACING["xs"], ipady=SPACING["sm"])

        # Status Chip Banner
        self.status_pill = ctk.CTkLabel(
            center_card,
            text="● MONITORING: INACTIVE",
            font=ctk.CTkFont(*TYPOGRAPHY["badge"]),
            text_color=THEME["text_amber"],
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["lg"],
            padx=SPACING["lg"],
            pady=SPACING["xs"],
        )
        self.status_pill.pack(pady=(SPACING["xl"], SPACING["md"]))

        # Welcome Greeting
        self.welcome_label = ctk.CTkLabel(
            center_card,
            text=f"Welcome, {user_name}",
            font=ctk.CTkFont(*TYPOGRAPHY["heading"]),
            text_color=THEME["text_primary"],
        )
        self.welcome_label.pack(pady=(0, SPACING["xs"]))

        subtitle = ctk.CTkLabel(
            center_card,
            text="Track your work hours and attendance with our secure monitoring system",
            font=ctk.CTkFont(*TYPOGRAPHY["subheading"]),
            text_color=THEME["text_secondary"],
        )
        subtitle.pack(pady=(0, SPACING["xl"]))

        # Two Side-by-Side Metric Cards (equal height)
        two_cards_frame = ctk.CTkFrame(center_card, fg_color="transparent")
        two_cards_frame.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["lg"]))
        two_cards_frame.grid_columnconfigure(0, weight=1, uniform="info_cards")
        two_cards_frame.grid_columnconfigure(1, weight=1, uniform="info_cards")
        two_cards_frame.grid_rowconfigure(0, weight=1)

        # Card 1: Shift Window
        shift_card = ctk.CTkFrame(
            two_cards_frame,
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["md"],
            border_width=1,
            border_color=THEME["border_subtle"],
        )
        shift_card.grid(row=0, column=0, sticky="nsew", padx=(0, SPACING["sm"]))

        shift_title = ctk.CTkLabel(
            shift_card,
            text="🕒  SHIFT WINDOW",
            font=ctk.CTkFont(*TYPOGRAPHY["card_title"]),
            text_color=THEME["text_muted"],
            anchor="w",
        )
        shift_title.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["lg"], SPACING["xs"]))

        self.shift_val_label = ctk.CTkLabel(
            shift_card,
            text=f"{self._format_hhmm_12h(self.shift_timings['shiftStart'])} to {self._format_hhmm_12h(self.shift_timings['shiftEnd'])}",
            font=ctk.CTkFont(*TYPOGRAPHY["card_value"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        self.shift_val_label.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["xs"]))

        self.shift_sub_label = ctk.CTkLabel(
            shift_card,
            text=f"Cutoffs: Late after {self._format_hhmm_12h(self.shift_timings['lateAfter'])} | Early before {self._format_hhmm_12h(self.shift_timings['earlyBefore'])}",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            anchor="w",
            wraplength=260,
            justify="left",
        )
        self.shift_sub_label.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["sm"]))

        self.lunch_info_label = ctk.CTkLabel(
            shift_card,
            text="",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["blue"],
            anchor="w",
            wraplength=260,
            justify="left",
        )
        self._refresh_lunch_label()

        # Card 2: Attendance Status
        att_card = ctk.CTkFrame(
            two_cards_frame,
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["md"],
            border_width=1,
            border_color=THEME["border_subtle"],
        )
        att_card.grid(row=0, column=1, sticky="nsew", padx=(SPACING["sm"], 0))

        att_title = ctk.CTkLabel(
            att_card,
            text="📋  ATTENDANCE STATUS",
            font=ctk.CTkFont(*TYPOGRAPHY["card_title"]),
            text_color=THEME["text_muted"],
            anchor="w",
        )
        att_title.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["lg"], SPACING["xs"]))

        self.att_status_label = ctk.CTkLabel(
            att_card,
            text=self.attendance_status_text,
            font=ctk.CTkFont(*TYPOGRAPHY["card_value"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        self.att_status_label.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["xs"]))

        self.att_sub_label = ctk.CTkLabel(
            att_card,
            text=self.attendance_status_sub,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            anchor="w",
            wraplength=260,
            justify="left",
        )
        self.att_sub_label.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["lg"]))

        # Active Time Card (Prominent, Tabular Timer)
        active_card = ctk.CTkFrame(
            center_card,
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["md"],
            border_width=1,
            border_color=THEME["border_subtle"],
        )
        active_card.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["xl"]))

        active_card_header = ctk.CTkFrame(active_card, fg_color="transparent")
        active_card_header.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["md"], SPACING["xs"]))

        active_title = ctk.CTkLabel(
            active_card_header,
            text="⏱️  Today's Active Time",
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=13, weight="bold"),
            text_color=THEME["blue"],
            anchor="w",
        )
        active_title.pack(side="left")

        self.live_indicator = ctk.CTkLabel(
            active_card_header,
            text="● IDLE / PAUSED",
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=10, weight="bold"),
            text_color=THEME["text_muted"],
            fg_color=THEME["bg_dark"],
            corner_radius=RADIUS["sm"],
            padx=SPACING["sm"],
            pady=2,
        )
        self.live_indicator.pack(side="right")

        self.timer_label = ctk.CTkLabel(
            active_card,
            text="00h 00m 00s",
            font=ctk.CTkFont(*TYPOGRAPHY["timer"]),
            text_color=THEME["text_primary"],
        )
        self.timer_label.pack(pady=(SPACING["xs"], SPACING["xs"]))

        self.timer_desc_label = ctk.CTkLabel(
            active_card,
            text=f"Calculated only for active usage between {self._format_hhmm_12h(self.shift_timings['shiftStart'])} and {self._format_hhmm_12h(self.shift_timings['shiftEnd'])}.",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
        )
        self.timer_desc_label.pack(pady=(0, SPACING["lg"]))

        # Main Attendance / Monitoring Action Button
        self.action_btn = ctk.CTkButton(
            center_card,
            text="Mark Attendance & Start Monitoring",
            command=self._handle_action_button,
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=15, weight="bold"),
            fg_color=THEME["emerald"],
            hover_color=THEME["emerald_hover"],
            text_color="#FFFFFF",
            height=48,
            corner_radius=RADIUS["md"],
            cursor="hand2",
        )
        self.action_btn.pack(fill="x", padx=SPACING["2xl"], pady=(0, SPACING["sm"]))

        self.action_hint = ctk.CTkLabel(
            center_card,
            text=f"Shift cutoff: Mark attendance before {self._format_hhmm_12h(self.shift_timings['lateAfter'])} for full day",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
        )
        self.action_hint.pack(pady=(0, SPACING["lg"]))

        # -------------------------------------------------------------
        # 3. Bottom Compact Modern Status Bar
        # -------------------------------------------------------------
        footer_container = ctk.CTkFrame(self, fg_color=THEME["card_bg"], corner_radius=0)
        footer_container.grid(row=2, column=0, sticky="ew")
        footer_container.grid_columnconfigure(0, weight=1)

        footer_top_border = ctk.CTkFrame(
            footer_container,
            fg_color=THEME["card_border"],
            height=1,
            corner_radius=0,
        )
        footer_top_border.grid(row=0, column=0, sticky="ew")

        footer_strip = ctk.CTkFrame(footer_container, fg_color="transparent", corner_radius=0)
        footer_strip.grid(row=1, column=0, sticky="ew", padx=SPACING["lg"], pady=6)
        footer_strip.grid_columnconfigure(0, weight=0)
        footer_strip.grid_columnconfigure(1, weight=1)
        footer_strip.grid_columnconfigure(2, weight=0)

        # Left: compact idle chip
        left_chips = ctk.CTkFrame(footer_strip, fg_color="transparent")
        left_chips.grid(row=0, column=0, sticky="w")

        self.idle_chip = ctk.CTkLabel(
            left_chips,
            text=self._format_idle_chip(),
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["sm"],
            padx=8,
            pady=2,
        )
        self.idle_chip.pack(side="left")

        # Centre: connection status with coloured dot
        centre_status = ctk.CTkFrame(footer_strip, fg_color="transparent")
        centre_status.grid(row=0, column=1)

        self.conn_dot_label = ctk.CTkLabel(
            centre_status,
            text="●",
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=10),
            text_color=THEME["amber"],
        )
        self.conn_dot_label.pack(side="left", padx=(0, 4))

        self.conn_status_label = ctk.CTkLabel(
            centre_status,
            text="Connecting",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
        )
        self.conn_status_label.pack(side="left")

        # Right: Start with Windows switch + app version
        right_controls = ctk.CTkFrame(footer_strip, fg_color="transparent")
        right_controls.grid(row=0, column=2, sticky="e")

        self.autostart_var = ctk.BooleanVar(value=autostart.is_enabled())
        self.autostart_switch = ctk.CTkSwitch(
            right_controls,
            text="Start with Windows",
            variable=self.autostart_var,
            command=self._on_toggle_autostart,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            switch_width=34,
            switch_height=18,
            cursor="hand2",
        )
        self.autostart_switch.pack(side="left", padx=(0, SPACING["md"]))
        self._attach_tooltip(
            self.autostart_switch,
            "Opens Requin automatically when you sign in to Windows",
        )

        self.version_label = ctk.CTkLabel(
            right_controls,
            text=f"v{self.app_version}",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
        )
        self.version_label.pack(side="left")

    def _on_toggle_autostart(self):
        desired = bool(self.autostart_var.get())
        ok = autostart.enable() if desired else autostart.disable()
        if not ok:
            self.autostart_var.set(autostart.is_enabled())
            self._show_feedback(
                "Could not update Windows auto-start (only available in the packaged Windows .exe).",
                kind="error",
                auto_hide_ms=5000,
            )

    def _show_feedback(self, message: str, kind: str = "error", show_retry: bool = False, auto_hide_ms: int = 0):
        if self._destroyed:
            return
        if self._feedback_after_id is not None:
            try:
                self.after_cancel(self._feedback_after_id)
            except Exception:
                pass
            self._feedback_after_id = None

        if kind == "success":
            bg = THEME["toast_success_bg"]
            border = THEME["emerald"]
            text_col = THEME["text_emerald"]
        else:
            bg = THEME["toast_error_bg"]
            border = THEME["ruby"]
            text_col = THEME["text_ruby"]

        self.feedback_banner.configure(fg_color=bg, border_color=border)
        self.feedback_label.configure(text=message, text_color=text_col)

        if show_retry:
            if not self.retry_btn.winfo_manager():
                self.retry_btn.pack(side="right", padx=(0, SPACING["md"]), pady=SPACING["xs"])
        else:
            if self.retry_btn.winfo_manager():
                self.retry_btn.pack_forget()

        if not self.feedback_banner.winfo_manager():
            self.feedback_banner.pack(
                fill="x",
                pady=(0, SPACING["md"]),
                before=self.feedback_banner.master.winfo_children()[1] if len(self.feedback_banner.master.winfo_children()) > 1 else None,
            )

        if auto_hide_ms > 0:
            self._feedback_after_id = self.after(auto_hide_ms, self._hide_feedback)

    def _hide_feedback(self):
        if self._destroyed:
            return
        if self._feedback_after_id is not None:
            try:
                self.after_cancel(self._feedback_after_id)
            except Exception:
                pass
            self._feedback_after_id = None
        if self.feedback_banner.winfo_manager():
            self.feedback_banner.pack_forget()

    def _handle_retry_connection(self):
        self._show_feedback("Reconnecting to backend...", kind="success", show_retry=False)
        self._load_today_attendance()

    def _format_hhmm_12h(self, hhmm: str) -> str:
        """Converts 24-hour HH:mm string to 12-hour format (e.g. '10:00 AM', '6:55 PM')."""
        try:
            parts = hhmm.split(":")
            hour = int(parts[0])
            minute = int(parts[1])
            period = "AM" if hour < 12 else "PM"
            hour_12 = hour % 12
            if hour_12 == 0:
                hour_12 = 12
            return f"{hour_12}:{minute:02d} {period}"
        except Exception:
            return hhmm

    def _to_minutes(self, hhmm: str) -> int:
        try:
            h, m = hhmm.split(":")
            return int(h) * 60 + int(m)
        except Exception:
            return 0

    def _is_valid_hhmm(self, hhmm: Any) -> bool:
        if not isinstance(hhmm, str) or len(hhmm) != 5 or hhmm[2] != ":":
            return False
        try:
            h, m = int(hhmm[:2]), int(hhmm[3:])
            return 0 <= h <= 23 and 0 <= m <= 59
        except Exception:
            return False

    def _is_in_lunch_window(self) -> bool:
        if not self.lunch_break.get("enabled"):
            return False
        start_str = self.lunch_break.get("start")
        end_str = self.lunch_break.get("end")
        if not self._is_valid_hhmm(start_str) or not self._is_valid_hhmm(end_str):
            return False
        start_mins = self._to_minutes(start_str)
        end_mins = self._to_minutes(end_str)
        if start_mins >= end_mins:
            return False
        server_ist_now = self._get_server_ist_now()
        if server_ist_now is None:
            return False
        now_mins = server_ist_now.hour * 60 + server_ist_now.minute
        return start_mins <= now_mins < end_mins

    def _refresh_lunch_label(self):
        if self._destroyed:
            return
        enabled = bool(self.lunch_break.get("enabled"))
        start_str = self.lunch_break.get("start")
        end_str = self.lunch_break.get("end")
        if enabled and self._is_valid_hhmm(start_str) and self._is_valid_hhmm(end_str) and self._to_minutes(start_str) < self._to_minutes(end_str):
            start_12 = self._format_hhmm_12h(start_str)
            end_12 = self._format_hhmm_12h(end_str)
            self.lunch_info_label.configure(text=f"Lunch break: {start_12} to {end_12}")
            if not self.lunch_info_label.winfo_manager():
                self.lunch_info_label.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["lg"]))
        else:
            if self.lunch_info_label.winfo_manager():
                self.lunch_info_label.pack_forget()

    def _apply_lunch_break(self, lunch_cfg: Optional[Dict[str, Any]]):
        if not isinstance(lunch_cfg, dict):
            return
        self.lunch_break["enabled"] = bool(lunch_cfg.get("enabled", False))
        if lunch_cfg.get("start"):
            self.lunch_break["start"] = str(lunch_cfg["start"])
        if lunch_cfg.get("end"):
            self.lunch_break["end"] = str(lunch_cfg["end"])
        self._refresh_lunch_label()
        if self._is_in_lunch_window():
            self._close_idle_warning_popup("lunch_break")
            self.live_indicator.configure(text="● LUNCH BREAK", text_color=THEME["blue"])

    def _is_within_shift_window(self) -> bool:
        """Checks if current server IST time is within [shiftStart, shiftEnd]."""
        server_ist_now = self._get_server_ist_now()
        if server_ist_now is None:
            return False
        now_mins = server_ist_now.hour * 60 + server_ist_now.minute
        start_mins = self._to_minutes(self.shift_timings.get("shiftStart", "10:00"))
        end_mins = self._to_minutes(self.shift_timings.get("shiftEnd", "19:00"))
        return start_mins <= now_mins <= end_mins

    def _apply_shift_timings(self, timings: Optional[Dict[str, Any]]):
        """Updates shift timings and refreshes UI labels on the Tkinter main thread."""
        if not isinstance(timings, dict):
            return
        for key in ("shiftStart", "shiftEnd", "lateAfter", "earlyBefore"):
            if timings.get(key):
                self.shift_timings[key] = str(timings[key])

        start_12 = self._format_hhmm_12h(self.shift_timings["shiftStart"])
        end_12 = self._format_hhmm_12h(self.shift_timings["shiftEnd"])
        late_12 = self._format_hhmm_12h(self.shift_timings["lateAfter"])
        early_12 = self._format_hhmm_12h(self.shift_timings["earlyBefore"])

        self.shift_val_label.configure(text=f"{start_12} to {end_12}")
        self.shift_sub_label.configure(text=f"Cutoffs: Late after {late_12} | Early before {early_12}")
        self.timer_desc_label.configure(text=f"Calculated only for active usage between {start_12} and {end_12}.")
        if self.is_monitoring:
            self.action_hint.configure(text=f"Shift cutoff: Stopping before {early_12} will mark attendance as Half Day")
        else:
            self.action_hint.configure(text=f"Shift cutoff: Mark attendance before {late_12} for full day")

    def _format_time_hms(self, total_seconds: int) -> str:
        hours = total_seconds // 3600
        minutes = (total_seconds % 3600) // 60
        seconds = total_seconds % 60
        return f"{hours:02d}h {minutes:02d}m {seconds:02d}s"

    def destroy(self):
        self._destroyed = True
        self._close_idle_warning_popup()
        super().destroy()

    def _tick_timer(self):
        """1-second recurring clock tick for live active seconds (only when active & inside shift window)."""
        if self._destroyed:
            return
        if self.is_monitoring and not self.is_workstation_idle and self._is_within_shift_window():
            self.active_seconds += 1
            self.timer_label.configure(text=self._format_time_hms(self.active_seconds))

        self.after(1000, self._tick_timer)

    def _schedule_settings_refresh(self):
        """Periodically refreshes shift timings & attendance from backend even when monitoring is not started."""
        if self._destroyed:
            return
        self.after(15000, self._periodic_refresh_tick)

    def _periodic_refresh_tick(self):
        if self._destroyed:
            return
        self._load_today_attendance()
        self._schedule_settings_refresh()

    def _load_today_attendance(self):
        """Fetches existing today's attendance record from backend."""
        user_id = self.user_info.get("id")

        def fetch_task():
            res = self.client.get_my_today(
                device_token=self.device_token,
                organisation_id=self.organisation_id,
                user_id=user_id,
            )
            if not self._destroyed:
                self.after(0, lambda: self._apply_attendance_data(res))

        threading.Thread(target=fetch_task, daemon=True).start()

    def _sync_server_clock(self, server_time_iso: Optional[str]):
        """Anchors server UTC timestamp to local monotonic clock."""
        if not server_time_iso:
            return
        try:
            parsed = datetime.datetime.fromisoformat(server_time_iso.replace("Z", "+00:00"))
            self.server_utc_anchor = parsed
            self.monotonic_anchor = time.monotonic()
        except Exception as exc:
            logger.warning(f"Failed to parse serverTime '{server_time_iso}': {exc}")

    def _get_server_ist_now(self) -> Optional[datetime.datetime]:
        """Returns current server time in IST by advancing anchored server time with time.monotonic()."""
        if self.server_utc_anchor is None or self.monotonic_anchor is None:
            return None
        elapsed = max(0.0, time.monotonic() - self.monotonic_anchor)
        return (self.server_utc_anchor + datetime.timedelta(seconds=elapsed)).astimezone(IST_TZ)

    def _format_ist_time(self, iso_str: Optional[str]) -> Optional[str]:
        if not iso_str:
            return None
        try:
            dt = datetime.datetime.fromisoformat(iso_str.replace("Z", "+00:00")).astimezone(IST_TZ)
            return dt.strftime("%I:%M %p")
        except Exception:
            return None

    def _apply_attendance_data(self, res: Dict[str, Any]):
        if self._destroyed:
            return

        if not res.get("success"):
            self.is_backend_reachable = False
            self._update_connection_status("offline")
            if not self.is_monitoring:
                self.status_pill.configure(
                    text="● MONITORING: OFFLINE",
                    text_color=THEME["text_ruby"],
                    fg_color=THEME["offline_bg"],
                )
            self._show_feedback(
                "Backend unreachable. Check server connection and retry.",
                kind="error",
                show_retry=True,
            )
            return

        self._update_connection_status("connected")
        if not self.is_backend_reachable:
            self.is_backend_reachable = True
            self._hide_feedback()
            if not self.is_monitoring:
                self.status_pill.configure(
                    text="● MONITORING: INACTIVE",
                    text_color=THEME["text_amber"],
                    fg_color=THEME["card_bg_elevated"],
                )

        self._sync_server_clock(res.get("serverTime"))
        self._apply_shift_timings(res.get("shiftTimings"))
        self._apply_lunch_break(res.get("lunchBreak"))

        record = res.get("data")
        if not record:
            return

        self.active_seconds = int(record.get("totalActiveSeconds", 0))
        self.timer_label.configure(text=self._format_time_hms(self.active_seconds))

        clock_in = record.get("clockIn")
        status = record.get("status", "present")

        if clock_in:
            self.clock_in_time_str = self._format_ist_time(clock_in) or "--:--"
            status_display = "Present" if status == "present" else "Half Day"
            self.attendance_status_text = f"{status_display} (In: {self.clock_in_time_str} IST)"
            self.att_status_label.configure(
                text=self.attendance_status_text,
                text_color=THEME["emerald"] if status == "present" else THEME["amber"],
            )
            self.att_sub_label.configure(text="Attendance marked for today")

    def _handle_action_button(self):
        if not self.is_monitoring:
            self._clock_in_and_start()
        else:
            self._handle_stop_request()

    def _clock_in_and_start(self):
        """Clock-in logic using authoritative server IST time."""
        logger.info("Marking attendance clock-in via server...")
        self.action_btn.configure(state="disabled", text="Marking attendance...")

        user_id = self.user_info.get("id")

        def clock_in_task():
            res = self.client.clock_in(
                device_token=self.device_token,
                organisation_id=self.organisation_id,
                user_id=user_id,
            )
            if not self._destroyed:
                self.after(0, lambda: self._on_clock_in_complete(res))

        threading.Thread(target=clock_in_task, daemon=True).start()

    def _on_clock_in_complete(self, res: Dict[str, Any]):
        if self._destroyed:
            return

        if not res.get("success"):
            err_msg = res.get("error") or res.get("message") or "Unable to reach server for clock-in."
            logger.error(f"Clock-in failed: {err_msg}")
            self.action_btn.configure(state="normal", text="Mark Attendance & Start Monitoring")
            self.att_sub_label.configure(text=f"Error: {err_msg}", text_color=THEME["ruby"])
            self._show_feedback(f"Clock-in failed: {err_msg}", kind="error", show_retry=True)
            return

        self.is_backend_reachable = True
        self._update_connection_status("connected")
        data = res.get("data", {})
        if data.get("shiftTimings"):
            self._apply_shift_timings(data.get("shiftTimings"))
        is_late = bool(data.get("isLate", False) or data.get("status") == "half_day")
        time_str = self._format_ist_time(data.get("clockIn")) or "--:--"
        if res.get("serverTime"):
            self._sync_server_clock(res.get("serverTime"))

        self.is_monitoring = True
        self.is_workstation_idle = False
        self.clock_in_time_str = time_str

        self.status_pill.configure(
            text="● MONITORING: ACTIVE",
            text_color=THEME["emerald"],
            fg_color=THEME["emerald_glow"],
        )

        late_12 = self._format_hhmm_12h(self.shift_timings["lateAfter"])
        early_12 = self._format_hhmm_12h(self.shift_timings["earlyBefore"])
        status_word = "Half Day" if is_late else "Present"
        reason = f"Late Clock-in after {late_12} IST" if is_late else "On-time arrival"
        self.attendance_status_text = f"{status_word} (In: {time_str} IST)"
        self.attendance_status_sub = f"Attendance marked & monitoring active ({reason})"

        self.att_status_label.configure(
            text=self.attendance_status_text,
            text_color=THEME["emerald"] if not is_late else THEME["amber"],
        )
        self.att_sub_label.configure(text=self.attendance_status_sub, text_color=THEME["text_secondary"])

        self.action_btn.configure(
            state="normal",
            text="Mark Attendance & Stop Monitoring",
            fg_color=THEME["ruby"],
            hover_color=THEME["ruby_hover"],
        )
        self.action_hint.configure(
            text=f"Shift cutoff: Stopping before {early_12} will mark attendance as Half Day"
        )
        self.live_indicator.configure(
            text="● MONITORING ACTIVE",
            text_color=THEME["emerald"],
        )

        self._show_feedback("Attendance clocked in and monitoring started.", kind="success", auto_hide_ms=4000)
        self._start_worker()

    def _start_worker(self):
        if self.worker and self.worker.is_running():
            return

        self.worker = MonitorWorker(
            api_client=self.client,
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            monitoring_policy=self.monitoring_policy,
            idle_threshold_seconds=self.idle_threshold,
            on_active_slice=self._on_worker_slice,
            on_status_change=self._on_worker_status_change,
            on_heartbeat_settings=self._on_heartbeat_settings,
            on_idle_warning=self._on_worker_idle_warning,
        )
        self.worker.start()

    def _set_root_warning_attention(self, active: bool):
        try:
            root = self.winfo_toplevel()
            if hasattr(root, "set_warning_attention"):
                root.set_warning_attention(active)
        except Exception:
            pass

    def _get_root_window_state(self) -> tuple[bool, bool]:
        try:
            root = self.winfo_toplevel()
            if hasattr(root, "get_window_attention_state"):
                return root.get_window_attention_state()
        except Exception:
            pass
        return False, False

    def _close_idle_warning_popup(self, reason: str = "closed"):
        self._set_root_warning_attention(False)
        if self.idle_warning_popup is not None:
            popup = self.idle_warning_popup
            self.idle_warning_popup = None
            popup.close(reason)

    def _on_popup_closed(self, reason: str):
        self.idle_warning_popup = None
        if reason in ("ok_clicked", "window_close"):
            self._set_root_warning_attention(False)
        logger.info(f"Inactivity warning popup dismissed ({reason}).")

    def _on_worker_idle_warning(
        self,
        level: int,
        idle_seconds: float,
        threshold_seconds: float,
        auto_close_seconds: float,
    ):
        if not self._destroyed:
            self.after(
                0,
                lambda: self._handle_idle_warning_ui(
                    level, idle_seconds, threshold_seconds, auto_close_seconds
                ),
            )

    def _handle_idle_warning_ui(
        self,
        level: int,
        idle_seconds: float,
        threshold_seconds: float,
        auto_close_seconds: float,
    ):
        if self._destroyed or not self.is_monitoring:
            self._close_idle_warning_popup("monitoring_inactive")
            return

        if self._is_in_lunch_window():
            self._close_idle_warning_popup("lunch_break")
            return

        if level <= 0:
            self._close_idle_warning_popup("activity_resumed")
            return

        if self.idle_warning_popup is not None:
            popup = self.idle_warning_popup
            self.idle_warning_popup = None
            popup.close("replaced_by_higher_warning")

        is_minimized, is_in_background = self._get_root_window_state()
        logger.info(
            f"Showing inactivity warning popup (level {level}) at {int(idle_seconds)}s/{int(threshold_seconds)}s idle "
            f"| main_window_minimized={is_minimized} | in_background={is_in_background}"
        )
        self._set_root_warning_attention(True)
        try:
            self.idle_warning_popup = IdleWarningPopup(
                master=self,
                level=level,
                idle_seconds=idle_seconds,
                threshold_seconds=threshold_seconds,
                auto_close_ms=max(1000, int(round(auto_close_seconds * 1000))),
                on_close=self._on_popup_closed,
            )
        except Exception:
            logger.exception("Failed to create inactivity warning popup")
            self.idle_warning_popup = None
            self._show_native_warning_fallback(level, idle_seconds)

    def _show_native_warning_fallback(self, level: int, idle_seconds: float):
        """Fallback native Windows topmost warning dialog in a daemon thread if CTkToplevel fails."""
        import platform
        if platform.system() != "Windows":
            return

        if level >= 2:
            msg = (
                f"No activity detected for {int(round(idle_seconds))} seconds. "
                "You are about to be marked idle. Please resume work now."
            )
        else:
            msg = (
                f"No activity detected for {int(round(idle_seconds))} seconds. "
                "Please resume work to stay marked active."
            )

        def _show_box():
            try:
                import ctypes
                # MB_OK (0x0) | MB_ICONWARNING (0x30) | MB_TOPMOST (0x40000) | MB_SYSTEMMODAL (0x1000)
                flags = 0x00000000 | 0x00000030 | 0x00040000 | 0x00001000
                ctypes.windll.user32.MessageBoxW(0, msg, f"{APP_NAME} - Inactivity Warning", flags)
            except Exception:
                pass

        threading.Thread(target=_show_box, daemon=True).start()

    def _on_worker_slice(self, att_res: Dict[str, Any]):
        def update_ui():
            if self._destroyed:
                return
            in_lunch = self._is_in_lunch_window()
            is_idle = bool(att_res.get("is_idle", False)) and not in_lunch
            state_str = str(att_res.get("status", "ACTIVE"))
            self.is_workstation_idle = is_idle

            if in_lunch:
                self.live_indicator.configure(
                    text="● LUNCH BREAK",
                    text_color=THEME["blue"],
                )
            else:
                self.live_indicator.configure(
                    text=f"● WORKSTATION {state_str}",
                    text_color=THEME["amber"] if is_idle else THEME["emerald"],
                )
            if self.is_monitoring:
                if is_idle:
                    self.status_pill.configure(
                        text="● MONITORING: IDLE",
                        text_color=THEME["text_amber"],
                        fg_color=THEME["card_bg_elevated"],
                    )
                else:
                    self.status_pill.configure(
                        text="● MONITORING: ACTIVE",
                        text_color=THEME["emerald"],
                        fg_color=THEME["emerald_glow"],
                    )

            sync_res = att_res.get("sync_result", {})
            if isinstance(sync_res, dict) and sync_res.get("success"):
                self._update_connection_status("connected")
                sync_data = sync_res.get("data", {})
                if isinstance(sync_data, dict) and "totalActiveSeconds" in sync_data:
                    self.active_seconds = int(sync_data["totalActiveSeconds"])
                    self.timer_label.configure(text=self._format_time_hms(self.active_seconds))

        if not self._destroyed:
            self.after(0, update_ui)

    def _on_heartbeat_settings(self, hb_data: Dict[str, Any]):
        def update_ui():
            if self._destroyed or not isinstance(hb_data, dict):
                return
            if hb_data.get("serverTimeIso"):
                self._sync_server_clock(hb_data.get("serverTimeIso"))
            settings_info = hb_data.get("settings", {})
            if not isinstance(settings_info, dict):
                return
            if isinstance(settings_info.get("shiftTimings"), dict):
                self._apply_shift_timings(settings_info["shiftTimings"])
            if isinstance(settings_info.get("lunchBreak"), dict):
                self._apply_lunch_break(settings_info["lunchBreak"])
            if "idleThresholdSeconds" in settings_info:
                new_idle = float(settings_info["idleThresholdSeconds"])
                self.idle_threshold = new_idle
                if self.worker:
                    self.worker.idle_threshold_seconds = new_idle
                    self.worker.attendance_tracker.idle_threshold_seconds = new_idle
            self._update_connection_status("connected")
            self._update_footer_chips()

        if not self._destroyed:
            self.after(0, update_ui)

    def _on_worker_status_change(self, status: str):
        pass

    def _handle_stop_request(self):
        """Fetches fresh server IST time without freezing UI, then evaluates earlyBefore cutoff."""
        self.action_btn.configure(state="disabled", text="Checking server time...")
        user_id = self.user_info.get("id")

        def fetch_time_task():
            res = self.client.get_my_today(
                device_token=self.device_token,
                organisation_id=self.organisation_id,
                user_id=user_id,
            )
            if not self._destroyed:
                self.after(0, lambda: self._evaluate_stop_with_server_time(res))

        threading.Thread(target=fetch_time_task, daemon=True).start()

    def _evaluate_stop_with_server_time(self, res: Dict[str, Any]):
        if self._destroyed:
            return

        if not res.get("success") or not res.get("serverTime"):
            logger.error("Server IST time unavailable; cannot evaluate early logout cutoff.")
            self.action_btn.configure(state="normal", text="Mark Attendance & Stop Monitoring")
            self.att_sub_label.configure(
                text="Error: Server time unavailable. Cannot verify shift cutoff.",
                text_color=THEME["ruby"],
            )
            self._show_feedback(
                "Backend unreachable: cannot verify server IST time to clock out.",
                kind="error",
                show_retry=True,
            )
            return

        self._sync_server_clock(res.get("serverTime"))
        if res.get("shiftTimings"):
            self._apply_shift_timings(res.get("shiftTimings"))

        server_ist_now = self._get_server_ist_now()
        if server_ist_now is None:
            logger.error("Failed to compute server IST time; cannot evaluate early logout cutoff.")
            self.action_btn.configure(state="normal", text="Mark Attendance & Stop Monitoring")
            self.att_sub_label.configure(
                text="Error: Server time unavailable. Cannot verify shift cutoff.",
                text_color=THEME["ruby"],
            )
            return

        self.action_btn.configure(state="normal", text="Mark Attendance & Stop Monitoring")

        hours = server_ist_now.hour
        minutes = server_ist_now.minute
        time_str = f"{server_ist_now.strftime('%I:%M %p')} IST"

        early_mins = self._to_minutes(self.shift_timings.get("earlyBefore", "18:55"))
        is_early = (hours * 60 + minutes) < early_mins

        if is_early:
            self._show_early_logout_modal(time_str)
        else:
            self._perform_stop_and_clock_out()

    def _show_early_logout_modal(self, current_time_str: str):
        """Displays centred modal asking user confirmation before marking half-day for early logout."""
        dialog = ctk.CTkToplevel(self)
        dialog.title("Confirm Early Logout")
        dialog.configure(fg_color=THEME["card_bg"])

        early_12 = self._format_hhmm_12h(self.shift_timings.get("earlyBefore", "18:55"))
        keep_btn_ref: Dict[str, Optional[ctk.CTkButton]] = {"widget": None}
        close_fn_ref: Dict[str, Optional[Callable[[], None]]] = {"fn": None}

        def on_keep_working():
            if close_fn_ref["fn"]:
                close_fn_ref["fn"]()

        def on_confirm_early():
            if close_fn_ref["fn"]:
                close_fn_ref["fn"]()
            self._perform_stop_and_clock_out()

        def build_content(win: ctk.CTkToplevel):
            content = ctk.CTkFrame(
                win,
                fg_color=THEME["card_bg"],
                corner_radius=RADIUS["md"],
                border_width=1,
                border_color=THEME["border_subtle"],
            )
            content.pack(fill="both", expand=True, padx=SPACING["md"], pady=SPACING["md"])

            warning_title = ctk.CTkLabel(
                content,
                text="⚠️  Early Logout Warning",
                font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=16, weight="bold"),
                text_color=THEME["amber"],
                anchor="w",
            )
            warning_title.pack(fill="x", padx=SPACING["xl"], pady=(SPACING["lg"], SPACING["sm"]))

            msg_text = (
                f"Current time: {current_time_str}\n"
                f"Shift cutoff: {early_12} IST\n\n"
                "Stopping monitoring before the cutoff will mark today's attendance as HALF DAY."
            )
            msg_label = ctk.CTkLabel(
                content,
                text=msg_text,
                font=ctk.CTkFont(*TYPOGRAPHY["body"]),
                text_color=THEME["text_primary"],
                justify="left",
                anchor="w",
                wraplength=390,
            )
            msg_label.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["xl"]))

            btn_row = ctk.CTkFrame(content, fg_color="transparent")
            btn_row.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["lg"]))

            keep_btn = ctk.CTkButton(
                btn_row,
                text="Keep Working",
                command=on_keep_working,
                font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
                fg_color=THEME["card_bg_elevated"],
                hover_color=THEME["surface_hover"],
                text_color=THEME["text_primary"],
                border_width=1,
                border_color=THEME["border_subtle"],
                height=38,
                width=180,
                corner_radius=RADIUS["sm"],
                cursor="hand2",
            )
            keep_btn.pack(side="left", padx=(0, SPACING["sm"]))
            keep_btn_ref["widget"] = keep_btn

            confirm_btn = ctk.CTkButton(
                btn_row,
                text="Confirm Early Logout",
                command=on_confirm_early,
                font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
                fg_color=THEME["ruby"],
                hover_color=THEME["ruby_hover"],
                text_color="#FFFFFF",
                height=38,
                width=180,
                corner_radius=RADIUS["sm"],
                cursor="hand2",
            )
            confirm_btn.pack(side="right")

        close_fn_ref["fn"] = configure_centered_modal(
            dialog=dialog,
            parent=self,
            build_content=build_content,
            on_confirm=on_confirm_early,
            on_cancel=on_keep_working,
            default_focus_widget=lambda: keep_btn_ref["widget"],
        )

    def _perform_stop_and_clock_out(self):
        """Stops background monitoring worker and clocks out on backend using server IST time."""
        self.action_btn.configure(state="disabled", text="Stopping monitoring...")
        self._close_idle_warning_popup("stop_monitoring")

        if self.worker:
            self.worker.stop()
            self.worker = None

        user_id = self.user_info.get("id")

        def stop_task():
            res = self.client.clock_out(
                device_token=self.device_token,
                organisation_id=self.organisation_id,
                user_id=user_id,
            )
            if not self._destroyed:
                self.after(0, lambda: self._on_stop_complete(res))

        threading.Thread(target=stop_task, daemon=True).start()

    def _on_stop_complete(self, res: Dict[str, Any]):
        if self._destroyed:
            return

        if not res.get("success"):
            err_msg = res.get("error") or res.get("message") or "Unable to reach server for clock-out."
            logger.error(f"Clock-out failed: {err_msg}")
            self.action_btn.configure(state="normal", text="Mark Attendance & Stop Monitoring")
            self.att_sub_label.configure(text=f"Error: {err_msg}", text_color=THEME["ruby"])
            self._show_feedback(f"Clock-out failed: {err_msg}", kind="error", show_retry=True)
            return

        self.is_backend_reachable = True
        self._update_connection_status("connected")
        data = res.get("data", {})
        if data.get("shiftTimings"):
            self._apply_shift_timings(data.get("shiftTimings"))
        is_early = bool(data.get("isEarly", False) or data.get("status") == "half_day")
        time_str = self._format_ist_time(data.get("clockOut")) or "--:--"
        if res.get("serverTime"):
            self._sync_server_clock(res.get("serverTime"))

        self.is_monitoring = False
        self.is_workstation_idle = False
        self.clock_out_time_str = time_str

        self.status_pill.configure(
            text="● MONITORING: INACTIVE",
            text_color=THEME["text_amber"],
            fg_color=THEME["card_bg_elevated"],
        )

        late_12 = self._format_hhmm_12h(self.shift_timings["lateAfter"])
        early_12 = self._format_hhmm_12h(self.shift_timings["earlyBefore"])
        final_status = "Half Day" if is_early else "Present"
        self.attendance_status_text = f"{final_status} (Out: {time_str} IST)"
        reason = f"Early checkout before {early_12} IST" if is_early else "Full shift completed"
        self.attendance_status_sub = f"Monitoring stopped ({reason})"

        self.att_status_label.configure(
            text=self.attendance_status_text,
            text_color=THEME["amber"] if is_early else THEME["emerald"],
        )
        self.att_sub_label.configure(text=self.attendance_status_sub, text_color=THEME["text_secondary"])

        self.action_btn.configure(
            state="normal",
            text="Mark Attendance & Start Monitoring",
            fg_color=THEME["emerald"],
            hover_color=THEME["emerald_hover"],
        )
        self.action_hint.configure(
            text=f"Shift cutoff: Mark attendance before {late_12} for full day"
        )
        if self._is_in_lunch_window():
            self.live_indicator.configure(
                text="● LUNCH BREAK",
                text_color=THEME["blue"],
            )
        else:
            self.live_indicator.configure(
                text="● IDLE / PAUSED",
                text_color=THEME["text_muted"],
            )
        self._show_feedback("Monitoring stopped and attendance clocked out.", kind="success", auto_hide_ms=4000)

    def _handle_sign_out(self):
        """Stops active monitoring if running, then calls on_logout."""
        self._close_idle_warning_popup("sign_out")
        if self.worker and self.worker.is_running():
            self.worker.stop()
            self.worker = None
        self.is_monitoring = False
        self.on_logout()
