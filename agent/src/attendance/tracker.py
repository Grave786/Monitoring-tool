import time
from typing import Optional
from ..system.idle import check_is_idle
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("AttendanceTracker")

MAX_SLICE_SECONDS = 60.0

class AttendanceTracker:
    def __init__(
        self,
        api_client: ApiClient,
        device_token: str,
        organisation_id: str,
        idle_threshold_seconds: float = 180.0,
    ):
        self.client = api_client
        self.device_token = device_token
        self.organisation_id = organisation_id
        self.idle_threshold_seconds = idle_threshold_seconds
        
        self.last_tick = time.monotonic()
        self.accumulated_active_seconds = 0.0
        self.accumulated_idle_seconds = 0.0

    def sample_and_sync(self) -> dict:
        """Samples the current idle state, calculates elapsed delta, and syncs slice with backend."""
        now = time.monotonic()
        delta = max(0.0, now - self.last_tick)
        self.last_tick = now

        idle_duration, is_idle = check_is_idle(self.idle_threshold_seconds)

        if delta > MAX_SLICE_SECONDS:
            # Sleep/wake or long pause gap: never count as active time
            capped_idle = min(delta, 300.0)
            self.accumulated_idle_seconds += capped_idle
            slice_active = 0.0
            slice_idle = capped_idle
            is_idle = True
            state_str = f"IDLE (sleep/wake gap {int(delta)}s)"
        elif is_idle:
            self.accumulated_idle_seconds += delta
            slice_active = 0.0
            slice_idle = delta
            state_str = f"IDLE ({int(idle_duration)}s without input)"
        else:
            self.accumulated_active_seconds += delta
            slice_active = delta
            slice_idle = 0.0
            state_str = "ACTIVE"

        logger.info(f"Input State: {state_str} | Slice delta: {delta:.1f}s")

        res = self.client.sync_attendance(
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            active_seconds=slice_active,
            idle_seconds=slice_idle,
            is_idle=is_idle,
        )

        return {
            "status": state_str,
            "is_idle": is_idle,
            "idle_duration": idle_duration,
            "sync_result": res,
        }
