import os
import sys
import time
import socket
import platform
import pathlib

# Ensure parent directory is in sys.path when executed directly as a script
if __package__ is None or __package__ == "":
    parent_dir = str(pathlib.Path(__file__).resolve().parent.parent)
    if parent_dir not in sys.path:
        sys.path.insert(0, parent_dir)
    from src.config.settings import APP_WINDOW_TITLE, get_settings
    from src.utils.logger import setup_logger
    from src.storage.sqlite import LocalStorage
    from src.sync.api_client import ApiClient
    from src.system.metrics import get_machine_guid, collect_telemetry
    from src.system.power import get_power_status
    from src.system.session import get_session_state
    from src.attendance.tracker import AttendanceTracker
    from src.applications.monitor import AppActivityMonitor
    from src.browser.tracker import BrowserActivityTracker
    from src.screenshots.capturer import ScreenshotCapturer
    from src.config.policy import MonitoringPolicy
else:
    from .config.settings import APP_WINDOW_TITLE, get_settings
    from .utils.logger import setup_logger
    from .storage.sqlite import LocalStorage
    from .sync.api_client import ApiClient
    from .system.metrics import get_machine_guid, collect_telemetry
    from .system.power import get_power_status
    from .system.session import get_session_state
    from .attendance.tracker import AttendanceTracker
    from .applications.monitor import AppActivityMonitor
    from .browser.tracker import BrowserActivityTracker
    from .screenshots.capturer import ScreenshotCapturer
    from .config.policy import MonitoringPolicy

def _acquire_single_instance_mutex():
    """Creates a named Windows mutex. Returns handle if primary instance, or None if already running."""
    if platform.system() != "Windows":
        return True
    try:
        import ctypes

        kernel32 = ctypes.windll.kernel32
        ERROR_ALREADY_EXISTS = 183
        handle = kernel32.CreateMutexW(None, False, "Local\\WorkforceIQAgentMutex")
        if not handle:
            return True
        if kernel32.GetLastError() == ERROR_ALREADY_EXISTS:
            kernel32.CloseHandle(handle)
            _focus_existing_window()
            return None
        return handle
    except Exception:
        return True


def _focus_existing_window():
    """Restores and brings an existing WorkforceIQAgent window to the foreground."""
    if platform.system() != "Windows":
        return
    try:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        SW_RESTORE = 9
        found_hwnd = None

        WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

        def enum_cb(hwnd, _lparam):
            nonlocal found_hwnd
            length = user32.GetWindowTextLengthW(hwnd)
            if length > 0:
                buf = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buf, length + 1)
                if buf.value.endswith(APP_WINDOW_TITLE):
                    found_hwnd = hwnd
                    return False
            return True

        user32.EnumWindows(WNDENUMPROC(enum_cb), 0)
        if found_hwnd:
            user32.ShowWindow(found_hwnd, SW_RESTORE)
            user32.SetForegroundWindow(found_hwnd)
    except Exception:
        pass


def main():
    settings = get_settings()
    logger = setup_logger(settings.agent_name, settings.log_level)

    # Launch desktop UI by default unless running in headless or single-pass mode
    if "--headless" not in sys.argv and "--cli" not in sys.argv and "--once" not in sys.argv:
        mutex_handle = _acquire_single_instance_mutex()
        if mutex_handle is None:
            logger.info("Another instance of WorkforceIQAgent is already running. Focused existing window.")
            return 0

        if "--autostart" in sys.argv:
            logger.info("Launched via Windows auto-start (--autostart). Waiting 10s for network readiness...")
            time.sleep(10)

        if __package__ is None or __package__ == "":
            from src.ui.modal_utils import enable_windows_dpi_awareness
            from src.ui.app import AgentApp
        else:
            from .ui.modal_utils import enable_windows_dpi_awareness
            from .ui.app import AgentApp
        enable_windows_dpi_awareness()
        app = AgentApp()
        app.mainloop()
        return 0

    logger.info("==================================================")
    logger.info(f"Starting {settings.agent_name} v{settings.agent_version} (Headless Mode)")
    logger.info(f"Target API Endpoint: {settings.api_base_url}")
    logger.info(f"SQLite Storage Path: {settings.sqlite_db_path}")
    logger.info("==================================================")

    # Initialize local SQLite storage
    try:
        storage = LocalStorage(settings.sqlite_db_path)
        logger.info("Local SQLite storage and event queue initialized successfully.")
    except Exception as exc:
        logger.error(f"Failed to initialize SQLite storage: {exc}")
        sys.exit(1)

    # Verify connectivity with Backend API
    client = ApiClient(settings.api_base_url)
    health = client.check_health()
    if not health.get("success"):
        logger.warning(f"Could not connect to Backend API: {health.get('error')}. Agent will operate in offline mode.")
        return 1

    logger.info("Successfully connected to Backend API. Server reports healthy.")

    # Retrieve or pair device
    machine_guid = get_machine_guid()
    computer_name = socket.gethostname()
    os_platform = platform.system()
    os_version = platform.version()

    device_token = storage.get_metadata("device_token") or settings.device_token
    organisation_id = storage.get_metadata("organisation_id") or settings.organisation_id

    if not device_token:
        logger.info(f"Provisioning and pairing agent for machine '{computer_name}' (GUID: {machine_guid})...")
        pair_res = client.pair_device(
            machine_guid=machine_guid,
            computer_name=computer_name,
            os_platform=os_platform,
            os_version=os_version,
            agent_version=settings.agent_version,
            organisation_slug=None,
        )

        if pair_res.get("success"):
            data = pair_res.get("data", {})
            device_token = data.get("deviceToken")
            organisation_id = data.get("organisationId")
            monitoring_level = data.get("monitoringLevel")
            storage.set_metadata("device_token", device_token)
            storage.set_metadata("organisation_id", organisation_id)
            storage.set_metadata("monitoring_level", monitoring_level)
            logger.info(f"Agent successfully paired! Org ID: {organisation_id} | Policy: {monitoring_level}")
        else:
            logger.error(f"Failed to pair agent: {pair_res.get('error')}")
            return 1
    else:
        logger.info(f"Using cached pairing credentials for Org ID: {organisation_id}")

    # Phase 7: Collect Power Status & Session State
    power_status = get_power_status()
    session_state = get_session_state()

    logger.info(
        f"Power Status: {power_status.get('powerSource')} ({power_status.get('batteryPercent')}%, Plugged: {power_status.get('isPlugged')}) | Session: {session_state.upper()}"
    )

    # Collect live telemetry and dispatch heartbeat
    telemetry = collect_telemetry()
    telemetry["powerStatus"] = power_status
    telemetry["sessionState"] = session_state

    logger.info(
        f"Collected telemetry: CPU: {telemetry['cpuPercent']}% | RAM: {telemetry['memoryPercent']}% | Window: '{telemetry['activeWindow']}'"
    )
    
    hb_res = client.send_heartbeat(
        device_token=device_token,
        organisation_id=organisation_id,
        telemetry=telemetry,
    )

    idle_threshold = 180.0
    monitoring_policy = MonitoringPolicy()
    if hb_res.get("success"):
        hb_data = hb_res.get("data", {})
        policy_str = hb_data.get("monitoringLevel", "level_1")
        settings_info = hb_data.get("settings", {})
        idle_threshold = float(settings_info.get("idleThresholdSeconds", 180))
        screenshot_interval = int(settings_info.get("screenshotIntervalSeconds", 300))
        level_int = 2 if policy_str == "level_2" else 1
        monitoring_policy = MonitoringPolicy(
            monitoring_level=level_int,
            screenshots_enabled=(level_int == 2),
            screenshot_interval_seconds=screenshot_interval,
        )
        logger.info(f"Heartbeat acknowledged by server! Active Monitoring Policy: {policy_str.upper()}")
        logger.info(f"Capture screenshots: {monitoring_policy.screenshots_enabled} | Interval: {monitoring_policy.screenshot_interval_seconds}s")

    # Phase 7: Dispatch Power & Session Lifecycle Event
    sys_event_res = client.send_system_event(
        device_token=device_token,
        organisation_id=organisation_id,
        event_type="unlock" if session_state == "unlocked" else "lock",
        details={
            "batteryPercent": power_status.get("batteryPercent"),
            "isPlugged": power_status.get("isPlugged"),
            "powerSource": power_status.get("powerSource"),
            "uptimeSeconds": telemetry.get("uptimeSeconds"),
            "notes": f"Workstation session is {session_state}",
        },
    )
    if sys_event_res.get("success"):
        logger.info(f"System event '{session_state.upper()}' dispatched successfully.")

    # Phase 6: Attendance Tracking & Input Inactivity Sampling
    logger.info(f"Starting Attendance & Input Inactivity Engine (Threshold: {idle_threshold}s)...")
    attendance_tracker = AttendanceTracker(
        api_client=client,
        device_token=device_token,
        organisation_id=organisation_id,
        idle_threshold_seconds=idle_threshold,
    )

    # Execute attendance sampling pass
    attendance_status = attendance_tracker.sample_and_sync()
    logger.info(f"Attendance slice synced! Current State: {attendance_status['status']}")

    # Phase 8: Application Activity & Window Title Tracking
    logger.info("Sampling active foreground application and window title...")
    app_monitor = AppActivityMonitor(
        api_client=client,
        device_token=device_token,
        organisation_id=organisation_id,
    )
    app_result = app_monitor.sample_and_sync()
    logger.info(
        f"Application activity synced: '{app_result['appInfo']['appName']}' | "
        f"Title: '{app_result['appInfo']['windowTitle'][:45]}...' ({app_result['durationSeconds']:.1f}s)"
    )

    logger.info("Phase 8 Application Activity & Window Title Tracking verified successfully!")

    # Phase 9: Browser Activity Tracking (Chrome & Edge)
    logger.info("Sampling active web browser tabs and domains...")
    browser_tracker = BrowserActivityTracker(
        api_client=client,
        device_token=device_token,
        organisation_id=organisation_id,
    )
    browser_result = browser_tracker.sample_and_sync()
    if browser_result:
        logger.info("Browser activity telemetry synced to server!")
    else:
        logger.info("Current active window is not a supported web browser (idle/background monitoring active).")

    logger.info("Phase 9 Browser Activity Tracking verified successfully!")

    # Phase 10: Screenshot Capture & Storage Engine (REQ-009, REQ-010, REQ-034)
    logger.info("Evaluating Screenshot Engine policy...")
    screenshot_capturer = ScreenshotCapturer(
        api_client=client,
        device_token=device_token,
        organisation_id=organisation_id,
        policy=monitoring_policy,
    )
    if monitoring_policy.monitoring_level == 1:
        logger.info("Level 1 Monitoring Policy Enforced: Screenshots are disabled for privacy (REQ-019).")
    else:
        logger.info(f"Level 2 Policy Active: Capturing compressed screenshot (Interval: {monitoring_policy.screenshot_interval_seconds}s)...")
        screenshot_capturer.capture_and_upload(force=True)

    logger.info("Initial telemetry sampling pass completed successfully!")

    if "--once" in sys.argv:
        logger.info("Completed single pass verification (--once mode). Exiting cleanly.")
        return 0

    logger.info("Entering continuous monitoring daemon loop (Ctrl+C to stop)...")
    last_hb_time = time.time()

    try:
        while True:
            time.sleep(10)

            # 1. Update power & session
            cur_power = get_power_status()
            cur_session = get_session_state()

            # 2. Heartbeat every heartbeat_interval
            if time.time() - last_hb_time >= settings.heartbeat_interval:
                last_hb_time = time.time()
                cur_telemetry = collect_telemetry()
                cur_telemetry["powerStatus"] = cur_power
                cur_telemetry["sessionState"] = cur_session
                client.send_heartbeat(
                    device_token=device_token,
                    organisation_id=organisation_id,
                    telemetry=cur_telemetry,
                )

            # 3. Attendance activity slice
            attendance_tracker.sample_and_sync()

            # 4. Foreground app activity
            app_monitor.sample_and_sync()

            # 5. Active browser tab & domain
            browser_tracker.sample_and_sync()

            # 6. Screenshot capture under Level 2
            if monitoring_policy.monitoring_level == 2:
                screenshot_capturer.capture_and_upload()

    except KeyboardInterrupt:
        logger.info("Received interrupt signal (Ctrl+C). Shutting down Windows Monitoring Agent daemon cleanly.")
        return 0

if __name__ == "__main__":
    sys.exit(main())
