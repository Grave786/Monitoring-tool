import sys
import platform
import socket
import uuid
import psutil
from typing import Dict, Any

def get_machine_guid() -> str:
    """Returns a stable hardware identifier for the machine."""
    try:
        if platform.system() == "Windows":
            import winreg
            registry = winreg.ConnectRegistry(None, winreg.HKEY_LOCAL_MACHINE)
            key = winreg.OpenKey(registry, r"SOFTWARE\Microsoft\Cryptography")
            guid, _ = winreg.QueryValueEx(key, "MachineGuid")
            return guid
    except Exception:
        pass
    # Fallback to MAC address-based UUID
    return str(uuid.UUID(int=uuid.getnode()))

def get_active_window_title() -> str:
    """Gets the title of the currently focused foreground window on Windows."""
    if platform.system() != "Windows":
        return "Desktop Session"
    try:
        import ctypes
        user32 = ctypes.windll.user32
        h_wnd = user32.GetForegroundWindow()
        length = user32.GetWindowTextLengthW(h_wnd)
        if length > 0:
            buff = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(h_wnd, buff, length + 1)
            return buff.value
        return "Idle / Desktop"
    except Exception:
        return "Active Desktop"

def collect_telemetry() -> Dict[str, Any]:
    """Gathers real-time performance and active session metrics."""
    try:
        cpu = psutil.cpu_percent(interval=None)
        mem = psutil.virtual_memory().percent
        disk = psutil.disk_usage("/").percent if sys.platform != "win32" else psutil.disk_usage("C:").percent
        active_window = get_active_window_title()
        
        # Calculate uptime
        boot_time = psutil.boot_time()
        import time
        uptime = int(time.time() - boot_time)

        return {
            "cpuPercent": cpu,
            "memoryPercent": mem,
            "diskPercent": disk,
            "activeWindow": active_window,
            "uptimeSeconds": uptime,
        }
    except Exception as exc:
        return {
            "cpuPercent": 0.0,
            "memoryPercent": 0.0,
            "diskPercent": 0.0,
            "activeWindow": "Unknown",
            "uptimeSeconds": 0,
            "error": str(exc),
        }
