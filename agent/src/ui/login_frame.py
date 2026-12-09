import customtkinter as ctk
import threading
from typing import Callable, Dict, Any, Optional
from .theme import THEME, SPACING, RADIUS, TYPOGRAPHY
from ..config.settings import APP_NAME
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("LoginFrame")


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
            self._show_error(self.initial_error)

        self._wake_server()

    def _build_ui(self):
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(0, weight=1)

        container = ctk.CTkFrame(self, fg_color="transparent")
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

        # Login Card Container (~420-440px)
        card = ctk.CTkFrame(
            container,
            fg_color=THEME["card_bg"],
            corner_radius=RADIUS["lg"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=430,
        )
        card.pack(ipadx=SPACING["lg"], ipady=SPACING["md"])
        card.pack_propagate(False) if False else None

        # Email field
        email_label = ctk.CTkLabel(
            card,
            text="Work Email Address",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        email_label.pack(fill="x", padx=SPACING["xl"], pady=(SPACING["xl"], SPACING["xs"]))

        self.email_entry = ctk.CTkEntry(
            card,
            placeholder_text="name@company.com",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color=THEME["input_bg"],
            border_color=THEME["input_border"],
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=44,
            width=380,
            corner_radius=RADIUS["md"],
        )
        self.email_entry.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["md"]))
        self.email_entry.bind("<Return>", lambda _e: self._handle_login())
        self.email_entry.bind("<FocusIn>", lambda _e: self.email_entry.configure(border_color=THEME["card_border_focus"]))
        self.email_entry.bind("<FocusOut>", lambda _e: self.email_entry.configure(border_color=THEME["input_border"]))
        self.email_entry.bind("<KeyRelease>", self._on_input_change)

        # Password field
        pw_header = ctk.CTkFrame(card, fg_color="transparent")
        pw_header.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["xs"]))

        pw_label = ctk.CTkLabel(
            pw_header,
            text="Password",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        pw_label.pack(side="left")

        self.show_pw_visible = False
        self.show_pw_btn = ctk.CTkButton(
            pw_header,
            text="Show",
            command=self._toggle_password_visibility,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            fg_color="transparent",
            hover_color=THEME["card_bg_elevated"],
            text_color=THEME["blue"],
            width=48,
            height=22,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )
        self.show_pw_btn.pack(side="right")

        self.pw_entry = ctk.CTkEntry(
            card,
            placeholder_text="Enter your password",
            show="*",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color=THEME["input_bg"],
            border_color=THEME["input_border"],
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=44,
            width=380,
            corner_radius=RADIUS["md"],
        )
        self.pw_entry.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["md"]))
        self.pw_entry.bind("<Return>", lambda _e: self._handle_login())
        self.pw_entry.bind("<FocusIn>", lambda _e: self.pw_entry.configure(border_color=THEME["card_border_focus"]))
        self.pw_entry.bind("<FocusOut>", lambda _e: self.pw_entry.configure(border_color=THEME["input_border"]))
        self.pw_entry.bind("<KeyRelease>", self._on_input_change)

        # Remember me checkbox + hint
        remember_frame = ctk.CTkFrame(card, fg_color="transparent")
        remember_frame.pack(fill="x", padx=SPACING["xl"], pady=(0, SPACING["md"]))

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
            card,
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
            wraplength=290,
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
            card,
            text="Sign In to Agent",
            command=self._handle_login,
            font=ctk.CTkFont(family=TYPOGRAPHY["family"], size=14, weight="bold"),
            fg_color=THEME["blue"],
            hover_color=THEME["blue_hover"],
            text_color="#FFFFFF",
            height=44,
            corner_radius=RADIUS["md"],
            cursor="hand2",
        )
        self.login_btn.pack(fill="x", padx=SPACING["xl"], pady=(SPACING["xs"], SPACING["xl"]))

        # Explicit Tab order: email -> password -> remember me -> sign in
        def _focus_next(target):
            target.focus_set()
            return "break"

        self.email_entry.bind("<Tab>", lambda _e: _focus_next(self.pw_entry))
        self.pw_entry.bind("<Tab>", lambda _e: _focus_next(self.remember_cb))
        self.remember_cb.bind("<Tab>", lambda _e: _focus_next(self.login_btn))
        self.login_btn.bind("<Tab>", lambda _e: _focus_next(self.email_entry))

        # Footer notes + app version
        footer_frame = ctk.CTkFrame(container, fg_color="transparent")
        footer_frame.pack(pady=(SPACING["lg"], 0))

        footer_label = ctk.CTkLabel(
            footer_frame,
            text="🔒 Verified Machine Guid & Enterprise Tenant Isolation",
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

    def _on_input_change(self, _event=None):
        if self.server_ready and self.error_banner.winfo_manager():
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
                    padx=SPACING["xl"],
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

    def _wake_server(self):
        """Wakes backend server (handles Render cold starts) on a background thread."""
        self.server_ready = False
        self.login_btn.configure(state="disabled", text="Waking server...")
        self._show_banner(
            "Connecting to server... (first start may take up to a minute)",
            kind="info",
            show_retry=False,
        )

        def wake_task():
            res = self.client.check_health(timeout=60.0)
            self.after(0, lambda: self._on_wake_complete(res))

        threading.Thread(target=wake_task, daemon=True).start()

    def _on_wake_complete(self, res: Dict[str, Any]):
        if not res.get("success"):
            err_msg = res.get("error") or "Server unreachable. Please retry."
            self.server_ready = False
            self.login_btn.configure(state="disabled", text="Sign In to Agent")
            self._show_banner(err_msg, kind="error", show_retry=True)
            return

        self.server_ready = True
        if self.initial_error:
            self._show_error(self.initial_error)
            self.initial_error = ""
        else:
            self._show_banner("", kind="info", show_retry=False)
        self.login_btn.configure(state="normal", text="Sign In to Agent")

    def _handle_login(self):
        if not self.server_ready:
            return
        email = self.email_entry.get().strip()
        password = self.pw_entry.get().strip()

        if not email or not password:
            self._show_error("Please provide both email address and password.")
            return

        self._show_error("")
        self._set_form_disabled(True)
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
        self._set_form_disabled(False)

        if not res.get("success"):
            error_msg = res.get("error") or res.get("message") or "Authentication failed. Check credentials."
            if was_prefilled and self._is_invalid_credentials_error(error_msg):
                if self.on_clear_saved_password:
                    self.on_clear_saved_password()
                self.pw_entry.delete(0, "end")
                self._used_prefilled_password = False
                self._show_error("Your saved password is no longer valid. Please enter your new password.")
                self.pw_entry.focus_set()
                return
            self._show_error(error_msg)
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
