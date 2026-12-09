import platform
import sys
from ..utils.logger import setup_logger

logger = setup_logger("AutoStart")

RUN_KEY_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
VALUE_NAME = "WorkforceIQAgent"


def _is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def _build_command() -> str:
    return f'"{sys.executable}" --autostart'


def is_enabled() -> bool:
    """Returns True if the Windows HKCU Run entry for WorkforceIQAgent exists."""
    if platform.system() != "Windows" or not _is_frozen():
        return False
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, VALUE_NAME)
            return bool(val)
    except FileNotFoundError:
        return False
    except Exception as exc:
        logger.warning(f"Failed to check auto-start registry status: {exc}")
        return False


def enable() -> bool:
    """Enables auto-start in HKCU Run when running as a frozen Windows executable."""
    if platform.system() != "Windows":
        logger.info("Auto-start is only supported on Windows.")
        return False
    if not _is_frozen():
        logger.info("Running from Python source; skipping Windows auto-start registry write.")
        return False
    try:
        import winreg

        cmd = _build_command()
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH) as key:
            winreg.SetValueEx(key, VALUE_NAME, 0, winreg.REG_SZ, cmd)
        logger.info(f"Enabled Windows auto-start: {cmd}")
        return True
    except Exception as exc:
        logger.error(f"Failed to enable Windows auto-start: {exc}")
        return False


def disable() -> bool:
    """Disables auto-start by removing the HKCU Run entry."""
    if platform.system() != "Windows":
        return False
    if not _is_frozen():
        logger.info("Running from Python source; skipping Windows auto-start registry removal.")
        return False
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
            try:
                winreg.DeleteValue(key, VALUE_NAME)
            except FileNotFoundError:
                pass
        logger.info("Disabled Windows auto-start.")
        return True
    except FileNotFoundError:
        return True
    except Exception as exc:
        logger.error(f"Failed to disable Windows auto-start: {exc}")
        return False


def refresh() -> bool:
    """Refreshes the auto-start registry path to the current executable if already enabled."""
    if platform.system() != "Windows" or not _is_frozen():
        return False
    try:
        if not is_enabled():
            return False
        return enable()
    except Exception as exc:
        logger.warning(f"Failed to refresh Windows auto-start path: {exc}")
        return False
