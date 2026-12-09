import ctypes
import os
import platform
import tkinter as tk
from typing import Callable, Optional, Tuple
import customtkinter as ctk
from ..config.settings import resource_path


def set_windows_app_user_model_id(app_id: str = "WorkforceIQ.Agent") -> None:
    """Sets Windows AppUserModelID before creating windows so taskbar uses our icon."""
    if platform.system() != "Windows":
        return
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(app_id)
    except Exception:
        pass


def apply_window_icon(win: tk.Misc, logger=None) -> None:
    """Applies assets/workforceiq.ico and re-applies after 200ms (CustomTkinter Windows override)."""
    icon_path = resource_path("assets/workforceiq.ico")
    if not os.path.exists(icon_path):
        if logger is not None:
            logger.warning(f"Application icon not found at '{icon_path}'. Continuing with default icon.")
        return

    def _set_icon():
        try:
            if not win.winfo_exists():
                return
            if platform.system() == "Windows":
                win.iconbitmap(icon_path)
        except Exception as exc:
            if logger is not None:
                logger.warning(f"Failed to set window icon '{icon_path}': {exc}")

    _set_icon()
    try:
        win.after(200, _set_icon)
    except Exception:
        pass


def enable_windows_dpi_awareness() -> None:
    """Enables per-monitor DPI awareness on Windows so text and layouts render crisply."""
    if platform.system() != "Windows":
        return
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def get_work_area_for_point(widget: tk.Misc, x: int, y: int) -> Tuple[int, int, int, int]:
    """
    Returns the visible monitor work area (left, top, right, bottom) excluding the taskbar
    for the monitor containing (x, y). Supports multi-monitor setups on Windows.
    """
    if platform.system() == "Windows":
        try:
            from ctypes import Structure, byref, c_int, c_uint, sizeof

            class POINT(Structure):
                _fields_ = [("x", c_int), ("y", c_int)]

            class RECT(Structure):
                _fields_ = [
                    ("left", c_int),
                    ("top", c_int),
                    ("right", c_int),
                    ("bottom", c_int),
                ]

            class MONITORINFO(Structure):
                _fields_ = [
                    ("cbSize", c_uint),
                    ("rcMonitor", RECT),
                    ("rcWork", RECT),
                    ("dwFlags", c_uint),
                ]

            MONITOR_DEFAULTTONEAREST = 2
            pt = POINT(int(x), int(y))
            h_mon = ctypes.windll.user32.MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST)
            if h_mon:
                mi = MONITORINFO()
                mi.cbSize = sizeof(MONITORINFO)
                if ctypes.windll.user32.GetMonitorInfoW(h_mon, byref(mi)):
                    return (
                        mi.rcWork.left,
                        mi.rcWork.top,
                        mi.rcWork.right,
                        mi.rcWork.bottom,
                    )
        except Exception:
            pass

    return (0, 0, widget.winfo_screenwidth(), widget.winfo_screenheight())


def _get_scaling(widget: tk.Misc) -> float:
    try:
        return float(ctk.ScalingTracker.get_widget_scaling(widget))
    except Exception:
        return 1.0


def center_window_on_screen(win: ctk.CTk, logical_width: int, logical_height: int) -> None:
    """Centres the main application window inside the primary monitor work area."""
    win.update_idletasks()
    scale = _get_scaling(win)
    phys_w = int(round(logical_width * scale))
    phys_h = int(round(logical_height * scale))
    left, top, right, bottom = get_work_area_for_point(win, 0, 0)
    x = left + max(0, (right - left - phys_w) // 2)
    y = top + max(0, (bottom - top - phys_h) // 2)
    win.geometry(f"{logical_width}x{logical_height}+{x}+{y}")


def position_bottom_right(
    win: ctk.CTkToplevel,
    margin_x: int = 20,
    margin_y: int = 20,
) -> None:
    """Positions a notification popup at the bottom-right of the visible work area above the taskbar."""
    win.update_idletasks()
    scale = _get_scaling(win)
    phys_w = max(win.winfo_reqwidth(), win.winfo_width())
    phys_h = max(win.winfo_reqheight(), win.winfo_height())

    # Use primary monitor work area (where taskbar usually resides)
    left, top, right, bottom = get_work_area_for_point(win, 0, 0)
    x = max(left, right - phys_w - int(round(margin_x * scale)))
    y = max(top, bottom - phys_h - int(round(margin_y * scale)))
    win.geometry(f"+{x}+{y}")


def configure_centered_modal(
    dialog: ctk.CTkToplevel,
    parent: tk.Misc,
    build_content: Callable[[ctk.CTkToplevel], None],
    on_confirm: Optional[Callable[[], None]] = None,
    on_cancel: Optional[Callable[[], None]] = None,
    default_focus_widget: Optional[Callable[[], Optional[tk.Misc]]] = None,
) -> Callable[[], None]:
    """
    Configures a modal CTkToplevel so it is measured after layout, centred on the parent window
    (or visible work area if parent is minimised/off-screen), clamped to monitor bounds,
    re-centred after CustomTkinter's Windows ~200ms icon/geometry pass, and re-centred on
    parent move/resize. Returns a cleanup/close function.
    """
    parent_win = parent.winfo_toplevel()
    dialog.withdraw()
    dialog.transient(parent_win)
    dialog.resizable(False, False)
    apply_window_icon(dialog)

    build_content(dialog)
    dialog.update_idletasks()

    closed = {"value": False}
    configure_bind_id = {"id": None}

    def recenter(_event=None):
        if closed["value"]:
            return
        try:
            if not dialog.winfo_exists():
                return
            dialog.update_idletasks()
            dlg_w = max(dialog.winfo_reqwidth(), dialog.winfo_width())
            dlg_h = max(dialog.winfo_reqheight(), dialog.winfo_height())

            parent_minimized = False
            try:
                parent_minimized = parent_win.state() == "iconic"
            except Exception:
                pass

            p_w = parent_win.winfo_width()
            p_h = parent_win.winfo_height()
            p_x = parent_win.winfo_rootx()
            p_y = parent_win.winfo_rooty()

            if parent_minimized or p_w <= 1 or p_h <= 1:
                left, top, right, bottom = get_work_area_for_point(parent_win, 0, 0)
                x = left + (right - left - dlg_w) // 2
                y = top + (bottom - top - dlg_h) // 2
            else:
                center_x = p_x + (p_w // 2)
                center_y = p_y + (p_h // 2)
                left, top, right, bottom = get_work_area_for_point(parent_win, center_x, center_y)
                x = center_x - (dlg_w // 2)
                y = center_y - (dlg_h // 2)

            # Clamp inside visible monitor work area
            max_x = max(left, right - dlg_w)
            max_y = max(top, bottom - dlg_h)
            x = max(left, min(x, max_x))
            y = max(top, min(y, max_y))

            dialog.geometry(f"+{x}+{y}")
        except Exception:
            pass

    def close_modal():
        if closed["value"]:
            return
        closed["value"] = True
        if configure_bind_id["id"] is not None:
            try:
                parent_win.unbind("<Configure>", configure_bind_id["id"])
            except Exception:
                pass
            configure_bind_id["id"] = None
        try:
            dialog.grab_release()
        except Exception:
            pass
        try:
            dialog.destroy()
        except Exception:
            pass

    def handle_cancel(_event=None):
        if on_cancel:
            on_cancel()
        else:
            close_modal()

    def handle_confirm(_event=None):
        if on_confirm:
            on_confirm()

    dialog.protocol("WM_DELETE_WINDOW", handle_cancel)
    dialog.bind("<Escape>", handle_cancel)
    if on_confirm:
        dialog.bind("<Return>", handle_confirm)

    recenter()
    dialog.deiconify()
    dialog.lift()
    dialog.grab_set()

    try:
        configure_bind_id["id"] = parent_win.bind("<Configure>", recenter, add="+")
    except Exception:
        pass

    def post_show_adjust():
        if closed["value"]:
            return
        recenter()
        try:
            dialog.lift()
            if default_focus_widget:
                target = default_focus_widget()
                if target is not None:
                    target.focus_set()
        except Exception:
            pass

    dialog.after(50, post_show_adjust)
    dialog.after(220, recenter)
    return close_modal
