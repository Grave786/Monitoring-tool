import platform
import time
import psutil
from typing import Dict, Any, Optional
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("AppActivityMonitor")

KNOWN_APPS: Dict[str, Dict[str, Any]] = {
    "code.exe": {"appName": "Visual Studio Code", "category": "development", "isProductive": True},
    "devenv.exe": {"appName": "Visual Studio", "category": "development", "isProductive": True},
    "idea64.exe": {"appName": "IntelliJ IDEA", "category": "development", "isProductive": True},
    "pycharm64.exe": {"appName": "PyCharm", "category": "development", "isProductive": True},
    "windowsterminal.exe": {"appName": "Windows Terminal", "category": "development", "isProductive": True},
    "powershell.exe": {"appName": "PowerShell", "category": "development", "isProductive": True},
    "cmd.exe": {"appName": "Command Prompt", "category": "development", "isProductive": True},
    "chrome.exe": {"appName": "Google Chrome", "category": "browsing", "isProductive": True},
    "msedge.exe": {"appName": "Microsoft Edge", "category": "browsing", "isProductive": True},
    "firefox.exe": {"appName": "Mozilla Firefox", "category": "browsing", "isProductive": True},
    "brave.exe": {"appName": "Brave Browser", "category": "browsing", "isProductive": True},
    "slack.exe": {"appName": "Slack", "category": "communication", "isProductive": True},
    "teams.exe": {"appName": "Microsoft Teams", "category": "communication", "isProductive": True},
    "discord.exe": {"appName": "Discord", "category": "communication", "isProductive": True},
    "outlook.exe": {"appName": "Microsoft Outlook", "category": "communication", "isProductive": True},
    "zoom.exe": {"appName": "Zoom", "category": "communication", "isProductive": True},
    "excel.exe": {"appName": "Microsoft Excel", "category": "productivity", "isProductive": True},
    "winword.exe": {"appName": "Microsoft Word", "category": "productivity", "isProductive": True},
    "powerpnt.exe": {"appName": "Microsoft PowerPoint", "category": "productivity", "isProductive": True},
    "notion.exe": {"appName": "Notion", "category": "productivity", "isProductive": True},
    "spotify.exe": {"appName": "Spotify", "category": "entertainment", "isProductive": False},
    "steam.exe": {"appName": "Steam", "category": "entertainment", "isProductive": False},
    "vlc.exe": {"appName": "VLC Media Player", "category": "entertainment", "isProductive": False},
    "explorer.exe": {"appName": "Windows Explorer", "category": "utilities", "isProductive": True},
    "notepad.exe": {"appName": "Notepad", "category": "utilities", "isProductive": True},
    "taskmgr.exe": {"appName": "Task Manager", "category": "utilities", "isProductive": True},
}

def get_foreground_app_info() -> Dict[str, Any]:
    """Inspects the currently active Windows application process name and window title."""
    if platform.system() != "Windows":
        return {
            "processName": "python.exe",
            "appName": "Python Agent",
            "windowTitle": "Active Desktop Session",
            "category": "development",
            "isProductive": True,
        }

    try:
        import ctypes
        from ctypes import c_ulong, byref

        user32 = ctypes.windll.user32
        h_wnd = user32.GetForegroundWindow()
        if not h_wnd:
            return {
                "processName": "idle.exe",
                "appName": "Desktop Session",
                "windowTitle": "Idle / Desktop",
                "category": "utilities",
                "isProductive": True,
            }

        # Get Process ID
        pid = c_ulong()
        user32.GetWindowThreadProcessId(h_wnd, byref(pid))
        
        process_name = "unknown.exe"
        if pid.value > 0:
            try:
                proc = psutil.Process(pid.value)
                process_name = proc.name()
            except Exception:
                process_name = "system.exe"

        # Get Window Title
        length = user32.GetWindowTextLengthW(h_wnd)
        window_title = "Desktop Session"
        if length > 0:
            buff = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(h_wnd, buff, length + 1)
            window_title = buff.value or "Desktop Session"

        lookup_key = process_name.lower()
        meta = KNOWN_APPS.get(lookup_key, {})

        app_name = meta.get("appName", process_name.replace(".exe", "").capitalize())
        category = meta.get("category", "other")
        is_productive = meta.get("isProductive", True)

        return {
            "processName": process_name,
            "appName": app_name,
            "windowTitle": window_title,
            "category": category,
            "isProductive": is_productive,
        }
    except Exception as exc:
        return {
            "processName": "explorer.exe",
            "appName": "Windows Desktop",
            "windowTitle": "Active Session",
            "category": "utilities",
            "isProductive": True,
            "error": str(exc),
        }

MAX_SLICE_SECONDS = 60.0

class AppActivityMonitor:
    def __init__(self, api_client: ApiClient, device_token: str, organisation_id: str):
        self.client = api_client
        self.device_token = device_token
        self.organisation_id = organisation_id
        self.last_sample_time = time.monotonic()
        self.last_app_info = get_foreground_app_info()

    def sample_and_sync(self) -> Dict[str, Any]:
        """Samples active application, calculates elapsed duration, and syncs slice to backend."""
        now = time.monotonic()
        raw_delta = max(0.0, now - self.last_sample_time)
        self.last_sample_time = now
        # Do not count sleep/wake gaps as active application time
        delta_seconds = 0.0 if raw_delta > MAX_SLICE_SECONDS else max(1.0, raw_delta)

        current_app = get_foreground_app_info()

        logger.info(
            f"Active Application: '{current_app['appName']}' ({current_app['processName']}) | "
            f"Title: '{current_app['windowTitle'][:45]}...' | Category: {current_app['category']} | Duration: {delta_seconds:.1f}s"
        )

        res = self.client.sync_app_activity(
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            activities=[
                {
                    "appName": current_app["appName"],
                    "processName": current_app["processName"],
                    "windowTitle": current_app["windowTitle"],
                    "durationSeconds": round(delta_seconds, 1),
                    "category": current_app["category"],
                    "isProductive": current_app["isProductive"],
                }
            ],
        )

        self.last_app_info = current_app
        return {
            "appInfo": current_app,
            "durationSeconds": delta_seconds,
            "syncResult": res,
        }
