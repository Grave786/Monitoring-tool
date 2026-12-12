import sys
import time
import platform
from typing import Tuple

class LASTINPUTINFO:
    pass

def get_idle_duration_seconds() -> float:
    """Returns the number of seconds since the last keyboard or mouse input on Windows."""
    if platform.system() != "Windows":
        return 0.0

    try:
        import ctypes
        from ctypes import Structure, c_uint, sizeof, byref

        class LASTINPUTINFO(Structure):
            _fields_ = [
                ("cbSize", c_uint),
                ("dwTime", c_uint),
            ]

        lii = LASTINPUTINFO()
        lii.cbSize = sizeof(LASTINPUTINFO)

        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        kernel32.GetTickCount.restype = c_uint

        if user32.GetLastInputInfo(byref(lii)):
            millis = (kernel32.GetTickCount() - lii.dwTime) & 0xFFFFFFFF
            return max(0.0, float(millis) / 1000.0)
    except Exception:
        pass

    return 0.0

def check_is_idle(threshold_seconds: float = 180.0) -> Tuple[float, bool]:
    """Returns (idle_duration_seconds, is_idle)."""
    idle_seconds = get_idle_duration_seconds()
    is_idle = idle_seconds >= threshold_seconds
    return idle_seconds, is_idle
