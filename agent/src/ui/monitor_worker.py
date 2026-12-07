import threading
import time
from typing import Callable, Dict, Any, Optional
from ..utils.logger import setup_logger
from ..sync.api_client import ApiClient
from ..config.policy import MonitoringPolicy
from ..config.settings import IDLE_WARNING_FIRST_RATIO, IDLE_WARNING_SECOND_RATIO
from ..system.metrics import collect_telemetry
from ..system.power import get_power_status
from ..system.session import get_session_state
from ..attendance.tracker import AttendanceTracker
from ..applications.monitor import AppActivityMonitor
from ..browser.tracker import BrowserActivityTracker
from ..screenshots.capturer import ScreenshotCapturer

logger = setup_logger("MonitorWorker")

class MonitorWorker:
    def __init__(
        self,
        api_client: ApiClient,
        device_token: str,
        organisation_id: str,
        monitoring_policy: MonitoringPolicy,
        idle_threshold_seconds: float = 180.0,
        heartbeat_interval_seconds: float = 30.0,
        on_active_slice: Optional[Callable[[Dict[str, Any]], None]] = None,
        on_status_change: Optional[Callable[[str], None]] = None,
        on_heartbeat_settings: Optional[Callable[[Dict[str, Any]], None]] = None,
        on_idle_warning: Optional[Callable[[int, float, float, float], None]] = None,
    ):
        self.client = api_client
        self.device_token = device_token
        self.organisation_id = organisation_id
        self.monitoring_policy = monitoring_policy
        self.idle_threshold_seconds = idle_threshold_seconds
        self.heartbeat_interval_seconds = heartbeat_interval_seconds
        self.on_active_slice = on_active_slice
        self.on_status_change = on_status_change
        self.on_heartbeat_settings = on_heartbeat_settings
        self.on_idle_warning = on_idle_warning

        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._idle_warning_level_sent = 0
        self._last_logged_threshold: Optional[float] = None

        # Engine modules
        self.attendance_tracker = AttendanceTracker(
            api_client=self.client,
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            idle_threshold_seconds=self.idle_threshold_seconds,
        )
        self.app_monitor = AppActivityMonitor(
            api_client=self.client,
            device_token=self.device_token,
            organisation_id=self.organisation_id,
        )
        self.browser_tracker = BrowserActivityTracker(
            api_client=self.client,
            device_token=self.device_token,
            organisation_id=self.organisation_id,
        )
        self.screenshot_capturer = ScreenshotCapturer(
            api_client=self.client,
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            policy=self.monitoring_policy,
        )

    def is_running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def start(self):
        if self.is_running():
            logger.warning("Monitoring worker is already active.")
            return

        self._stop_event.clear()
        self._idle_warning_level_sent = 0
        self._last_logged_threshold = None
        self._thread = threading.Thread(target=self._run_loop, daemon=True, name="WorkforceIQ-Daemon")
        self._thread.start()
        logger.info("Monitoring daemon worker thread started.")
        if self.on_status_change:
            self.on_status_change("ACTIVE")

    def stop(self):
        if not self.is_running():
            return
        logger.info("Stopping monitoring worker thread...")
        self._stop_event.set()
        self._idle_warning_level_sent = 0
        if self._thread:
            self._thread.join(timeout=3.0)
            self._thread = None
        logger.info("Monitoring worker stopped.")
        if self.on_status_change:
            self.on_status_change("INACTIVE")

    def _run_loop(self):
        last_heartbeat_time = 0.0

        # Perform initial telemetry & screenshot on startup if policy allows
        try:
            if self.monitoring_policy.monitoring_level == 2:
                self.screenshot_capturer.capture_and_upload(force=True)
        except Exception as exc:
            logger.error(f"Initial screenshot capture error: {exc}")

        while not self._stop_event.is_set():
            try:
                now = time.time()

                # 1. Heartbeat & system telemetry check
                if now - last_heartbeat_time >= self.heartbeat_interval_seconds:
                    last_heartbeat_time = now
                    power = get_power_status()
                    session = get_session_state()
                    telemetry = collect_telemetry()
                    telemetry["powerStatus"] = power
                    telemetry["sessionState"] = session
                    hb_res = self.client.send_heartbeat(
                        device_token=self.device_token,
                        organisation_id=self.organisation_id,
                        telemetry=telemetry,
                    )
                    if hb_res.get("success") and self.on_heartbeat_settings:
                        self.on_heartbeat_settings(hb_res.get("data", {}))

                # 2. Attendance & idle time slice
                att_res = self.attendance_tracker.sample_and_sync()

                # Notify UI with full slice status and server totalActiveSeconds
                if self.on_active_slice:
                    self.on_active_slice(att_res)

                # Evaluate inactivity warning thresholds dynamically from current admin idle threshold
                current_threshold = max(1.0, float(self.attendance_tracker.idle_threshold_seconds))
                raw_first = current_threshold * IDLE_WARNING_FIRST_RATIO
                second_at = current_threshold * IDLE_WARNING_SECOND_RATIO
                has_first = (second_at - raw_first) >= 5.0
                first_at = raw_first if has_first else None
                gap_seconds = (second_at - raw_first) if has_first else max(1.0, current_threshold - second_at)
                auto_close_seconds = min(30.0, max(1.0, gap_seconds))

                if self._last_logged_threshold != current_threshold:
                    self._last_logged_threshold = current_threshold
                    if first_at is not None:
                        logger.info(
                            f"Idle threshold {int(current_threshold)}s, warnings at {int(round(first_at))}s and {int(round(second_at))}s"
                        )
                    else:
                        logger.info(
                            f"Idle threshold {int(current_threshold)}s, warning at {int(round(second_at))}s (first skipped: gap < 5s)"
                        )

                idle_duration = float(att_res.get("idle_duration", 0.0))
                reset_cutoff = first_at if first_at is not None else second_at
                if idle_duration < reset_cutoff:
                    if self._idle_warning_level_sent != 0:
                        self._idle_warning_level_sent = 0
                        if self.on_idle_warning:
                            self.on_idle_warning(0, idle_duration, current_threshold, 0.0)
                else:
                    if first_at is None:
                        target_level = 2
                    else:
                        target_level = 2 if idle_duration >= second_at else 1

                    if target_level > self._idle_warning_level_sent:
                        self._idle_warning_level_sent = target_level
                        logger.info(
                            f"Inactivity warning level {target_level} triggered ({int(idle_duration)}s/{int(current_threshold)}s)."
                        )
                        if self.on_idle_warning:
                            self.on_idle_warning(target_level, idle_duration, current_threshold, auto_close_seconds)

                # 3. Application activity tracking
                self.app_monitor.sample_and_sync()

                # 4. Web browser tracking
                self.browser_tracker.sample_and_sync()

                # 5. Screenshot capture under Level 2
                if self.monitoring_policy.monitoring_level == 2:
                    self.screenshot_capturer.capture_and_upload()

            except Exception as exc:
                logger.error(f"Unexpected exception during monitoring iteration: {exc}")

            # Sleep in small slices for fast, clean stop reaction
            for _ in range(50):
                if self._stop_event.is_set():
                    break
                time.sleep(0.1)
