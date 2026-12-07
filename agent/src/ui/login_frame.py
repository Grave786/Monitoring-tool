import customtkinter as ctk
import threading
from typing import Callable, Dict, Any
from .theme import THEME, SPACING, RADIUS, TYPOGRAPHY
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("LoginFrame")


class LoginFrame(ctk.CTkFrame):
    def __init__(
        self,
        master,
        api_client: ApiClient,
        on_login_success: Callable[[Dict[str, Any], Dict[str, Any], Dict[str, Any]], None],
        **kwargs,
    ):
        super().__init__(master, fg_color=THEME["bg_dark"], **kwargs)
        self.client = api_client
        self.on_login_success = on_login_success

        self.server_ready = False
        self._build_ui()
        self.after(80, self.email_entry.focus_set)
        self._wake_server()

    def _build_ui(self):
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(0, weight=1)

        container = ctk.CTkFrame(self, fg_color="transparent")
        container.grid(row=0, column=0, padx=SPACING["xl"], pady=SPACING["xl"])

        # Brand Header
        header_frame = ctk.CTkFrame(container, fg_color="transparent")
        header_frame.pack(pady=(0, SPACING["xl"]))

        brand_badge = ctk.CTkLabel(
            header_frame,
            text="⚡ WORKFORCE IQ",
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

        # Login Card Container
        card = ctk.CTkFrame(
            container,
            fg_color=THEME["card_bg"],
            corner_radius=RADIUS["lg"],
            border_width=1,
            border_color=THEME["border_subtle"],
            width=440,
        )
        card.pack(ipadx=SPACING["lg"], ipady=SPACING["lg"])

        # Email field
        email_label = ctk.CTkLabel(
            card,
            text="Work Email Address",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        email_label.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["md"], SPACING["xs"]))

        self.email_entry = ctk.CTkEntry(
            card,
            placeholder_text="e.g. john.doe@acme.com",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color=THEME["input_bg"],
            border_color=THEME["input_border"],
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=42,
            corner_radius=RADIUS["md"],
        )
        self.email_entry.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["md"]))
        self.email_entry.bind("<Return>", lambda _e: self._handle_login())

        # Password field
        pw_header = ctk.CTkFrame(card, fg_color="transparent")
        pw_header.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["xs"]))

        pw_label = ctk.CTkLabel(
            pw_header,
            text="Password",
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            text_color=THEME["text_primary"],
            anchor="w",
        )
        pw_label.pack(side="left")

        self.show_pw_var = ctk.BooleanVar(value=False)
        self.show_pw_cb = ctk.CTkCheckBox(
            pw_header,
            text="Show",
            variable=self.show_pw_var,
            command=self._toggle_password_visibility,
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_secondary"],
            checkbox_width=16,
            checkbox_height=16,
            corner_radius=4,
            border_width=1,
            cursor="hand2",
        )
        self.show_pw_cb.pack(side="right")

        self.pw_entry = ctk.CTkEntry(
            card,
            placeholder_text="••••••••",
            show="*",
            font=ctk.CTkFont(*TYPOGRAPHY["body"]),
            fg_color=THEME["input_bg"],
            border_color=THEME["input_border"],
            text_color=THEME["input_text"],
            placeholder_text_color=THEME["text_muted"],
            height=42,
            corner_radius=RADIUS["md"],
        )
        self.pw_entry.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["md"]))
        self.pw_entry.bind("<Return>", lambda _e: self._handle_login())

        # Inline error banner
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
            wraplength=300,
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
        self.login_btn.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["xs"], SPACING["md"]))

        # Footer notes
        footer_label = ctk.CTkLabel(
            container,
            text="🔒 Verified Machine Guid & Enterprise Tenant Isolation",
            font=ctk.CTkFont(*TYPOGRAPHY["caption"]),
            text_color=THEME["text_muted"],
        )
        footer_label.pack(pady=(SPACING["lg"], 0))

    def _toggle_password_visibility(self):
        if self.show_pw_var.get():
            self.pw_entry.configure(show="")
        else:
            self.pw_entry.configure(show="*")

    def _set_form_disabled(self, disabled: bool, button_text: str = "Sign In to Agent"):
        state = "disabled" if disabled else "normal"
        self.email_entry.configure(state=state)
        self.pw_entry.configure(state=state)
        self.show_pw_cb.configure(state=state)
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
                    padx=SPACING["lg"],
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

        def thread_task():
            res = self.client.login(email=email, password=password)
            self.after(0, lambda: self._process_login_response(res))

        threading.Thread(target=thread_task, daemon=True).start()

    def _process_login_response(self, res: Dict[str, Any]):
        self._set_form_disabled(False)

        if not res.get("success"):
            error_msg = res.get("error") or res.get("message") or "Authentication failed. Check credentials."
            self._show_error(error_msg)
            return

        data = res.get("data", {})
        user_info = data.get("user", {})
        org_info = data.get("organisation", {})
        token_info = data.get("tokens", {})

        logger.info(f"User {user_info.get('email')} successfully logged in on agent.")
        self.on_login_success(user_info, org_info, token_info)

    def set_prefilled_email(self, email: str):
        if email:
            self.email_entry.delete(0, "end")
            self.email_entry.insert(0, email)
