import psutil
from typing import Dict, Any

def get_power_status() -> Dict[str, Any]:
    """Inspects battery charge, AC connection, and remaining power duration."""
    try:
        battery = psutil.sensors_battery()
        if battery is None:
            # Desktop computer without battery - permanently on AC
            return {
                "batteryPercent": 100,
                "isPlugged": True,
                "powerSource": "AC",
                "secondsLeft": None,
            }

        is_plugged = bool(battery.power_plugged)
        return {
            "batteryPercent": round(battery.percent, 1),
            "isPlugged": is_plugged,
            "powerSource": "AC" if is_plugged else "Battery",
            "secondsLeft": battery.secsleft if battery.secsleft > 0 else None,
        }
    except Exception as exc:
        return {
            "batteryPercent": 100,
            "isPlugged": True,
            "powerSource": "AC",
            "error": str(exc),
        }
