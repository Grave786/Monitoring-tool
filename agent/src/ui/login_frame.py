import platform
import threading
import customtkinter as ctk
from typing import Callable, Dict, Any, Optional
from .theme import THEME, SPACING, RADIUS, TYPOGRAPHY
from ..config.settings import APP_NAME
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("LoginFrame")


def _is_caps_lock_on() -> bool:
    """Returns True on Windows when Caps Lock is toggled on."""
    if platform.system() != "Windows":
        return False
    try:
        import ctypes
        return bool(ctypes.windll.user32.GetKeyState(0x14) & 1)
    except Exception:
        return False


def _format_friendly_error(raw_error: str) -> str:
    """Converts technical or HTTP errors into friendly user-facing text without URLs or status codes."""
    msg = (raw_error or "").strip()
    lower = msg.lower()
    if msg:
        logger.warning(f"Login/connection error detail: {msg}")

    if any(k in lower for k in ("invalid", "incorrect", "wrong password", "credentials", "unauthorized", "401")):
        return "Incorrect email or password. Please try again."
    if any(k in lower for k in ("inactive", "suspended", "disabled", "403", "forbidden")):
        return "Your account is inactive or suspended. Please contact your administrator."
    if any(k in lower for k in ("timed out", "timeout", "unable to connect", "connection", "network", "dns", "resolve", "unreachable")):
        return "Unable to connect. Please check your internet connection and try again."
    if any(k in lower for k in ("500", "502", "503", "504", "429", "too many", "rate limit", "busy")):
        return "The server is busy right now. Please try again in a moment."
    if "http://" in lower or "https://" in lower or "traceback" in lower or "exception" in lower:
        return "Unable to reach the server right now. Please try again."
    if msg and len(msg) <= 140 and not any(code in lower for code in ("status ", "errno", "socket")):
        return msg
    return "Sign-in could not be completed. Please try again."


class LoginFrame(ctk.CTkFrame):
    def __init__(
        self,
        master,
        api_client: ApiClient,
        on_login_success: Callable[[Dict[str, Any], Dict[str, Any], Dict[str, Any], bool, str], None],
        prefilled_email: str = "",
        prefilled_password: str = "",
        remember_me: bool = False,
        app_version: str = "1.0.0",
        initial_error: str = "",
        on_clear_saved_password: Optional[Callable[[], None]] = None,
        **kwargs,
    ):
        super().__init__(master, fg_color=THEME["bg_dark"], **kwargs)
        self.client = api_client
        self.on_login_success = on_login_success
        self.prefilled_email = prefilled_email
        self.prefilled_password = prefilled_password
        self.initial_remember_me = remember_me
        self.app_version = app_version
        self.initial_error = initial_error
        self.on_clear_saved_password = on_clear_saved_password
        self._used_prefilled_password = bool(prefilled_email and prefilled_password)
        self.server_ready = False
        self._is_submitting = False
        self._slow_login_after_id: Optional[str] = None

        self._build_ui()
        if self.prefilled_email:
            self.set_prefilled_email(self.prefilled_email)
        if self.prefilled_password:
            self.set_prefilled_password(self.prefilled_password)
            # Clear transient attribute immediately after populating entry widget
            self.prefilled_password = ""

        if self.prefilled_email and self._used_prefilled_password:
            self.after(80, self.login_btn.focus_set)
        elif self.prefilled_email:
            self.after(80, self.pw_entry.focus_set)
        else:
            self.after(80, self.email_entry.focus_set)

        if self.initial_error:
            self._show_error(_format_friendly_error(self.initial_error))

        self._wake_server()

    def _build_ui(self):
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(0, weight=1)

        scroll_host = ctk.CTkScrollableFrame(self, fg_color="transparent")
        scroll_host.grid(row=0, column=0, sticky="nsew")
        scroll_host.grid_columnconfigure(0, weight=1)

        container = ctk.CTkFrame(scroll_host, fg_color="transparent")
        container.grid(row=0, column=0, padx=SPACING["xl"], pady=SPACING["xl"])

        # Brand Header
        header_frame = ctk.CTkFrame(container, fg_color="transparent")
        header_frame.pack(pady=(0, SPACING["lg"]))

        brand_badge = ctk.CTkLabel(
            header_frame,
            text=f"⚡ {APP_NAME.upper()}",
            font=ctk.CTkFont(*TYPOGRAPHY["badge"]),
            text_color=THEME["blue"],
            fg_color=THEME["card_bg_elevated"],
            corner_radius=RADIUS["sm"],
            padx=SPACING["md"],
            pady=SPACING["xs"],
        )
        brand_badge.pack(pady=(0, SPACING["sm"]))

        brand_title = ctk.CTkLabel(
            header_frame,
            text="Desktop Monitoring Agent",
            font=ctk.CTkFont(*TYPOGRAPHY["heading"]),
            text_color=THEME["text_primary"],
        )
        brand_title.pack()

        brand_sub = ctk.CTkLabel(
            header_frame,
            text="Sign in using credentials created by your organisation admin",
            font=ctk.CTkFont(*TYPOGRAPHY["subheading"]),
            text_color=THEME["text_secondary"],
        )
        brand_sub.pack(pady=(SPACING["xs"], 0))

        # Login Card Container (580px centered)
        card = ctk.CTkFrame(
            container,
            fg_color=THEME["card_bg"],
            corner_radius=RADIUS["lg"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=580,
        )
        card.pack(fill="x")
        card.grid_columnconfigure(0, weight=1)

        form_inner = ctk.CTkFrame(card, fg_color="transparent", width=516)
        form_inner.pack(fill="x", padx=SPACING["2xl"], pady=SPACING["xl"])

        # Email field
        email_label = ctk.CTkLabel(
            form_inner,
            text="Work Email Address",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        email_label.pack(fill="x", pady=(0, SPACING["xs"]))

        self.email_entry = ctk.CTkEntry(
            form_inner,
            placeholder_text="you@company.com",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color=THEME["input_bg"],
            border_color=THEME["input_border"],
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=46,
            width=516,
            corner_radius=RADIUS["md"],
        )
        self.email_entry.pack(fill="x", pady=(0, SPACING["md"]))
        self.email_entry.bind("<Return>", lambda _e: self.pw_entry.focus_set())
        self.email_entry.bind("<FocusIn>", lambda _e: self.email_entry.configure(border_color=THEME["card_border_focus"]))
        self.email_entry.bind("<FocusOut>", lambda _e: self.email_entry.configure(border_color=THEME["input_border"]))
        self.email_entry.bind("<KeyRelease>", self._on_input_change)

        # Password field with inline Show/Hide toggle inside the field box
        pw_label = ctk.CTkLabel(
            form_inner,
            text="Password",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        pw_label.pack(fill="x", pady=(0, SPACING["xs"]))

        self.pw_box = ctk.CTkFrame(
            form_inner,
            fg_color=THEME["input_bg"],
            border_width=2,
            border_color=THEME["input_border"],
            corner_radius=RADIUS["md"],
            height=46,
        )
        self.pw_box.pack(fill="x")
        self.pw_box.pack_propagate(False)
        self.pw_box.grid_columnconfigure(0, weight=1)
        self.pw_box.grid_rowconfigure(0, weight=1)

        self.pw_entry = ctk.CTkEntry(
            self.pw_box,
            placeholder_text="Enter your password",
            show="*",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color="transparent",
            border_width=0,
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=40,
        )
        self.pw_entry.grid(row=0, column=0, sticky="ew", padx=(SPACING["sm"], 0), pady=2)

        self.show_pw_visible = False
        self.show_pw_btn = ctk.CTkButton(
            self.pw_box,
            text="Show",
            command=self._toggle_password_visibility,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            fg_color="transparent",
            hover_color=THEME["card_bg_elevated"],
            text_color=THEME["blue"],
            width=52,
            height=30,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )
        self.show_pw_btn.grid(row=0, column=1, padx=(SPACING["xs"], SPACING["sm"]), pady=2)

        self.pw_entry.bind("<Return>", lambda _e: self._handle_login())
        self.pw_entry.bind("<FocusIn>", self._on_pw_focus_in)
        self.pw_entry.bind("<FocusOut>", self._on_pw_focus_out)
        self.pw_entry.bind("<KeyRelease>", self._on_pw_key_event)

        # Caps Lock hint (shown only when typing password with Caps Lock active)
        self.caps_lock_label = ctk.CTkLabel(
            form_inner,
            text="Caps Lock is on",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_amber"],
            anchor="w",
        )

        # Spacer under password field
        self._pw_spacer = ctk.CTkFrame(form_inner, fg_color="transparent", height=SPACING["md"])
        self._pw_spacer.pack(fill="x")

        # Remember me checkbox + hint
        remember_frame = ctk.CTkFrame(form_inner, fg_color="transparent")
        remember_frame.pack(fill="x", pady=(0, SPACING["md"]))

        self.remember_var = ctk.BooleanVar(value=self.initial_remember_me)
        self.remember_cb = ctk.CTkCheckBox(
            remember_frame,
            text="Remember me on this device",
            variable=self.remember_var,
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            text_color=THEME["text_primary"],
            fg_color=THEME["blue"],
            hover_color=THEME["blue_hover"],
            border_color=THEME["text_secondary"],
            checkmark_color="#FFFFFF",
            checkbox_width=18,
            checkbox_height=18,
            corner_radius=4,
            border_width=2,
            cursor="hand2",
        )
        self.remember_cb.pack(anchor="w")

        remember_hint = ctk.CTkLabel(
            remember_frame,
            text="Saved securely on this computer for this Windows user",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
            anchor="w",
        )
        remember_hint.pack(anchor="w", padx=(26, 0), pady=(2, 0))

        # Inline error / connecting banner
        self.error_banner = ctk.CTkFrame(
            form_inner,
            fg_color=THEME["toast_error_bg"],
            corner_radius=RADIUS["sm"],
            border_width=1,
            border_color=THEME["ruby"],
        )
        self.error_label = ctk.CTkLabel(
            self.error_banner,
            text="",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_ruby"],
            wraplength=390,
            justify="left",
            anchor="w",
        )
        self.error_label.pack(side="left", fill="x", expand=True, padx=SPACING["md"], pady=SPACING["sm"])

        self.retry_wake_btn = ctk.CTkButton(
            self.error_banner,
            text="Retry",
            command=self._wake_server,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            fg_color=THEME["card_bg_elevated"],
            hover_color=THEME["surface_hover"],
            text_color=THEME["text_primary"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=64,
            height=26,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )

        # Submit button
        self.login_btn = ctk.CTkButton(
            form_inner,
            text="Sign In to Agent",
            command=self._handle_login,
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=14, weight="bold"),
            fg_color=THEME["blue"],
            hover_color=THEME["blue_hover"],
            text_color="#FFFFFF",
            height=46,
            corner_radius=RADIUS["md"],
            cursor="hand2",
        )
        self.login_btn.pack(fill="x", pady=(SPACING["xs"], SPACING["sm"]))

        # Helper line under button
        forgot_label = ctk.CTkLabel(
            form_inner,
            text="Forgot your password? Contact your administrator.",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
            anchor="center",
        )
        forgot_label.pack(fill="x")

        # Explicit Tab order: email -> password -> remember me -> sign in
        def _focus_next(target):
            target.focus_set()
            return "break"

        self.email_entry.bind("<Tab>", lambda _e: _focus_next(self.pw_entry))
        self.pw_entry.bind("<Tab>", lambda _e: _focus_next(self.remember_cb))
        self.remember_cb.bind("<Tab>", lambda _e: _focus_next(self.login_btn))
        self.login_btn.bind("<Tab>", lambda _e: _focus_next(self.email_entry))

        # Footer notes + app version (centred)
        footer_frame = ctk.CTkFrame(container, fg_color="transparent")
        footer_frame.pack(pady=(SPACING["lg"], 0))

        footer_label = ctk.CTkLabel(
            footer_frame,
            text="Secure sign-in. Your data stays within your organisation.",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
        )
        footer_label.pack()

        version_label = ctk.CTkLabel(
            footer_frame,
            text=f"{APP_NAME} Agent v{self.app_version}",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
        )
        version_label.pack(pady=(2, 0))

    def _update_caps_lock_hint(self, visible: bool):
        if visible and _is_caps_lock_on():
            if not self.caps_lock_label.winfo_manager():
                self.caps_lock_label.pack(fill="x", pady=(4, 0), before=self._pw_spacer)
        else:
            if self.caps_lock_label.winfo_manager():
                self.caps_lock_label.pack_forget()

    def _on_pw_focus_in(self, _event=None):
        self.pw_box.configure(border_color=THEME["card_border_focus"])
        self._update_caps_lock_hint(True)

    def _on_pw_focus_out(self, _event=None):
        self.pw_box.configure(border_color=THEME["input_border"])
        self._update_caps_lock_hint(False)

    def _on_pw_key_event(self, _event=None):
        self._update_caps_lock_hint(True)
        self._on_input_change()

    def _on_input_change(self, _event=None):
        if self.server_ready and not self._is_submitting and self.error_banner.winfo_manager():
            self._show_banner("", kind="error", show_retry=False)

    def _toggle_password_visibility(self):
        self.show_pw_visible = not self.show_pw_visible
        if self.show_pw_visible:
            self.pw_entry.configure(show="")
            self.show_pw_btn.configure(text="Hide")
        else:
            self.pw_entry.configure(show="*")
            self.show_pw_btn.configure(text="Show")

    def _set_form_disabled(self, disabled: bool, button_text: str = "Sign In to Agent"):
        state = "disabled" if disabled else "normal"
        self.email_entry.configure(state=state)
        self.pw_entry.configure(state=state)
        self.show_pw_btn.configure(state=state)
        self.remember_cb.configure(state=state)
        self.login_btn.configure(
            state=state,
            text="Signing in..." if (disabled and button_text == "Sign In to Agent") else button_text,
        )

    def _show_banner(self, message: str, kind: str = "error", show_retry: bool = False):
        if message:
            if kind == "info":
                self.error_banner.configure(fg_color=THEME["card_bg_elevated"], border_color=THEME["blue"])
                self.error_label.configure(text=message, text_color=THEME["text_secondary"])
            else:
                self.error_banner.configure(fg_color=THEME["toast_error_bg"], border_color=THEME["ruby"])
                self.error_label.configure(text=f"⚠ {message}", text_color=THEME["text_ruby"])

            if show_retry:
                if not self.retry_wake_btn.winfo_manager():
                    self.retry_wake_btn.pack(side="right", padx=(0, SPACING["sm"]), pady=SPACING["xs"])
            else:
                if self.retry_wake_btn.winfo_manager():
                    self.retry_wake_btn.pack_forget()

            if not self.error_banner.winfo_manager():
                self.error_banner.pack(
                    fill="x",
                    pady=(0, SPACING["md"]),
                    before=self.login_btn,
                )
        else:
            self.error_label.configure(text="")
            if self.retry_wake_btn.winfo_manager():
                self.retry_wake_btn.pack_forget()
            if self.error_banner.winfo_manager():
                self.error_banner.pack_forget()

    def _show_error(self, message: str):
        self._show_banner(message, kind="error", show_retry=False)

    def _cancel_slow_login_timer(self):
        if self._slow_login_after_id is not None:
            try:
                self.after_cancel(self._slow_login_after_id)
            except Exception:
                pass
            self._slow_login_after_id = None

    def _show_slow_login_notice(self):
        self._slow_login_after_id = None
        if self._is_submitting:
            self._show_banner(
                "Connecting to the server, this can take up to a minute...",
                kind="info",
                show_retry=False,
            )

    def _wake_server(self):
        """Wakes backend server (handles Render cold starts) on a background thread."""
        self.server_ready = False
        self.login_btn.configure(state="disabled", text="Waking server...")
        self._show_banner(
            "Connecting to the server, this can take up to a minute...",
            kind="info",
            show_retry=False,
        )

        def wake_task():
            res = self.client.check_health(timeout=60.0)
            self.after(0, lambda: self._on_wake_complete(res))

        threading.Thread(target=wake_task, daemon=True).start()

    def _on_wake_complete(self, res: Dict[str, Any]):
        if not res.get("success"):
            err_msg = _format_friendly_error(str(res.get("error") or "Server unreachable."))
            self.server_ready = False
            self.login_btn.configure(state="disabled", text="Sign In to Agent")
            self._show_banner(err_msg, kind="error", show_retry=True)
            return

        self.server_ready = True
        if self.initial_error:
            self._show_error(_format_friendly_error(self.initial_error))
            self.initial_error = ""
        else:
            self._show_banner("", kind="info", show_retry=False)
        self.login_btn.configure(state="normal", text="Sign In to Agent")

    def _handle_login(self):
        if not self.server_ready or self._is_submitting:
            return
        email = self.email_entry.get().strip()
        password = self.pw_entry.get().strip()

        if not email or not password:
            self._show_error("Please provide both email address and password.")
            return

        self._is_submitting = True
        self._show_error("")
        self._set_form_disabled(True)
        self._cancel_slow_login_timer()
        self._slow_login_after_id = self.after(3000, self._show_slow_login_notice)
        was_prefilled = self._used_prefilled_password and (password == self.pw_entry.get().strip())

        def thread_task():
            res = self.client.login(email=email, password=password)
            self.after(0, lambda: self._process_login_response(res, password, was_prefilled))

        threading.Thread(target=thread_task, daemon=True).start()

    def _is_invalid_credentials_error(self, error_msg: str) -> bool:
        lower = (error_msg or "").lower()
        if any(net in lower for net in ("timed out", "unable to connect", "connection", "500", "502", "503", "504")):
            return False
        return any(
            marker in lower
            for marker in ("invalid", "incorrect", "password", "credentials", "unauthorized", "401")
        )

    def _process_login_response(self, res: Dict[str, Any], submitted_password: str, was_prefilled: bool):
        self._is_submitting = False
        self._cancel_slow_login_timer()
        self._set_form_disabled(False)

        if not res.get("success"):
            raw_error = str(res.get("error") or res.get("message") or "Authentication failed.")
            if was_prefilled and self._is_invalid_credentials_error(raw_error):
                if self.on_clear_saved_password:
                    self.on_clear_saved_password()
                self.pw_entry.delete(0, "end")
                self._used_prefilled_password = False
                self._show_error("Your saved password is no longer valid. Please enter your new password.")
                self.pw_entry.focus_set()
                return
            self._show_error(_format_friendly_error(raw_error))
            return

        data = res.get("data", {})
        user_info = data.get("user", {})
        org_info = data.get("organisation", {})
        token_info = data.get("tokens", {})
        remember = bool(self.remember_var.get())

        if not remember:
            self.pw_entry.delete(0, "end")

        logger.info(f"User {user_info.get('email')} successfully logged in on agent.")
        self.on_login_success(user_info, org_info, token_info, remember, submitted_password if remember else "")

    def set_prefilled_email(self, email: str):
        if email:
            self.email_entry.delete(0, "end")
            self.email_entry.insert(0, email)

    def set_prefilled_password(self, password: str):
        if password:
            self.pw_entry.delete(0, "end")
            self.pw_entry.insert(0, password)
