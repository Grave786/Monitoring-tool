import platform
import ctypes
from typing import Tuple

def is_workstation_locked() -> bool:
    """Detects if the active Windows desktop session is locked (Winlogon active)."""
    if platform.system() != "Windows":
        return False
    try:
        user32 = ctypes.windll.user32
        # DESKTOP_SWITCHDESKTOP = 0x0100
        h_desk = user32.OpenInputDesktop(0, False, 0x0100)
        if h_desk == 0:
            # Cannot switch to input desktop -> Screen is locked by OS
            return True
        user32.CloseDesktop(h_desk)
        return False
    except Exception:
        return False

def get_session_state() -> str:
    """Returns 'locked' or 'unlocked'."""
    return "locked" if is_workstation_locked() else "unlocked"
