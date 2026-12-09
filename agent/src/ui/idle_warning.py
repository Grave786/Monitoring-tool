import platform
import customtkinter as ctk
from typing import Callable, Optional
from .theme import THEME, SPACING, RADIUS, TYPOGRAPHY
from .modal_utils import apply_window_icon, position_bottom_right
from ..config.settings import APP_NAME


def format_duration_words(seconds: float) -> str:
    """Formats seconds as human-readable text like '30 seconds' or '2 minutes 24 seconds'."""
    total = max(0, int(round(seconds)))
    mins, secs = divmod(total, 60)
    parts = []
    if mins > 0:
        parts.append(f"{mins} minute" if mins == 1 else f"{mins} minutes")
    if secs > 0 or mins == 0:
        parts.append(f"{secs} second" if secs == 1 else f"{secs} seconds")
    return " ".join(parts)


def format_mm_ss(seconds: float) -> str:
    """Formats remaining seconds as MM:SS."""
    total = max(0, int(round(seconds)))
    mins, secs = divmod(total, 60)
    return f"{mins:02d}:{secs:02d}"


class IdleWarningPopup(ctk.CTkToplevel):
    """Non-focus-stealing bottom-right inactivity warning popup visible over other apps."""

    def __init__(
        self,
        master,
        level: int,
        idle_seconds: float = 0.0,
        threshold_seconds: float = 180.0,
        on_close: Optional[Callable[[str], None]] = None,
        auto_close_ms: int = 30000,
    ):
        super().__init__(master)
        self._level = level
        self._elapsed_seconds = max(0, int(round(idle_seconds)))
        self._remaining_seconds = max(0, int(round(threshold_seconds - idle_seconds)))
        self._on_close_callback = on_close
        self._auto_close_after_id: Optional[str] = None
        self._countdown_after_id: Optional[str] = None
        self._beep_after_id: Optional[str] = None
        self._reassert_after_id: Optional[str] = None
        self._closed = False

        # Never make transient to master so popup still shows when master is minimised/withdrawn
        self.withdraw()
        self.title(f"{APP_NAME} - Inactivity Warning")
        self.resizable(False, False)
        self.configure(fg_color=THEME["card_bg"])
        self.attributes("-topmost", True)
        apply_window_icon(self)
        self.protocol("WM_DELETE_WINDOW", lambda: self.close("window_close"))

        # Prevent Enter/Space from triggering any unintended action
        self.bind("<Return>", lambda _e: "break")
        self.bind("<space>", lambda _e: "break")

        is_second = level >= 2
        accent_color = THEME["ruby"] if is_second else THEME["amber"]
        header_text = "Strong Inactivity Warning" if is_second else "Inactivity Warning"
        title_font = (
            ctk.CTkFont(family=TYPOGRAPHY["family"], size=15, weight="bold")
            if is_second
            else ctk.CTkFont(family=TYPOGRAPHY["family"], size=13, weight="bold")
        )
        body_font = (
            ctk.CTkFont(family=TYPOGRAPHY["family"], size=13, weight="bold")
            if is_second
            else ctk.CTkFont(*TYPOGRAPHY["body"])
        )

        container = ctk.CTkFrame(
            self,
            fg_color=THEME["card_bg"],
            corner_radius=RADIUS["md"],
            border_width=2 if is_second else 1,
            border_color=accent_color,
            width=380,
        )
        container.pack(fill="both", expand=True, padx=SPACING["sm"], pady=SPACING["sm"])

        title_lbl = ctk.CTkLabel(
            container,
            text=f"⚠  {header_text}",
            font=title_font,
            text_color=accent_color,
            anchor="w",
        )
        title_lbl.pack(fill="x", padx=SPACING["lg"], pady=(SPACING["md"], SPACING["xs"]))

        self.msg_lbl = ctk.CTkLabel(
            container,
            text=self._build_message(),
            font=body_font,
            text_color=THEME["text_primary"],
            justify="left",
            wraplength=340,
            anchor="w",
        )
        self.msg_lbl.pack(fill="x", padx=SPACING["lg"], pady=(0, SPACING["md"]))

        ok_btn = ctk.CTkButton(
            container,
            text="OK",
            command=lambda: self.close("ok_clicked"),
            font=ctk.CTkFont(*TYPOGRAPHY["body_bold"]),
            fg_color=accent_color,
            hover_color=THEME["ruby_hover"] if is_second else THEME["amber_hover"],
            text_color="#FFFFFF",
            width=84,
            height=30,
            corner_radius=RADIUS["sm"],
            cursor="hand2",
        )
        ok_btn.pack(anchor="e", padx=SPACING["lg"], pady=(0, SPACING["md"]))

        position_bottom_right(self, margin_x=20, margin_y=20)
        self._show_without_focus()
        self._reassert_after_id = self.after(220, self._reassert_topmost_and_position)

        self._play_beep()
        if is_second:
            # Second warning stays on screen until activity resumes or OK is clicked; beep every 10s
            self._beep_after_id = self.after(10000, self._repeat_beep)
        else:
            # First warning has a live 1s countdown and auto-closes after min(30s, gap)
            self._countdown_after_id = self.after(1000, self._tick_countdown)
            self._auto_close_after_id = self.after(auto_close_ms, lambda: self.close("auto_closed"))

    def _build_message(self) -> str:
        elapsed_str = format_duration_words(self._elapsed_seconds)
        if self._level >= 2:
            return (
                f"No activity detected for {elapsed_str}. "
                "You are about to be marked idle. Please resume work now."
            )
        return (
            f"No activity detected for {elapsed_str}. "
            f"You will be marked idle in {format_mm_ss(self._remaining_seconds)}."
        )

    def _show_without_focus(self):
        """Shows the popup above other apps without stealing keyboard focus on Windows."""
        if platform.system() == "Windows":
            try:
                import ctypes
                self.update_idletasks()
                hwnd = self.winfo_id()
                root_hwnd = ctypes.windll.user32.GetAncestor(hwnd, 2) or hwnd
                SW_SHOWNOACTIVATE = 4
                HWND_TOPMOST = -1
                SWP_NOMOVE = 0x0002
                SWP_NOSIZE = 0x0001
                SWP_NOACTIVATE = 0x0010
                SWP_SHOWWINDOW = 0x0040
                ctypes.windll.user32.ShowWindow(root_hwnd, SW_SHOWNOACTIVATE)
                ctypes.windll.user32.SetWindowPos(
                    root_hwnd,
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                )
                self.attributes("-topmost", True)
                return
            except Exception:
                pass
        try:
            self.deiconify()
            self.attributes("-topmost", True)
            self.lift()
        except Exception:
            pass

    def _reassert_topmost_and_position(self):
        if self._closed:
            return
        try:
            position_bottom_right(self, margin_x=20, margin_y=20)
            self._show_without_focus()
        except Exception:
            pass

    def _tick_countdown(self):
        if self._closed:
            return
        self._elapsed_seconds += 1
        self._remaining_seconds = max(0, self._remaining_seconds - 1)
        try:
            self.msg_lbl.configure(text=self._build_message())
        except Exception:
            return
        self._countdown_after_id = self.after(1000, self._tick_countdown)

    def _repeat_beep(self):
        if self._closed:
            return
        self._play_beep()
        self._beep_after_id = self.after(10000, self._repeat_beep)

    def _play_beep(self):
        if platform.system() != "Windows":
            return
        try:
            import winsound
            winsound.MessageBeep()
        except Exception:
            pass

    def _cancel_timer(self, attr_name: str):
        timer_id = getattr(self, attr_name, None)
        if timer_id is not None:
            try:
                self.after_cancel(timer_id)
            except Exception:
                pass
            setattr(self, attr_name, None)

    def close(self, reason: str = "closed"):
        if self._closed:
            return
        self._closed = True
        self._cancel_timer("_auto_close_after_id")
        self._cancel_timer("_countdown_after_id")
        self._cancel_timer("_beep_after_id")
        self._cancel_timer("_reassert_after_id")
        try:
            self.destroy()
        except Exception:
            pass
        if self._on_close_callback:
            self._on_close_callback(reason)
