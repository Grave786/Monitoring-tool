import io
import time
import base64
import platform
from datetime import datetime
from typing import Dict, Any, Optional, Tuple
from PIL import Image, ImageDraw, ImageFont, ImageGrab
from ..config.policy import MonitoringPolicy
from ..sync.api_client import ApiClient
from ..applications.monitor import get_foreground_app_info
from ..system.session import get_session_state
from ..system.power import get_power_status
from ..utils.logger import setup_logger

logger = setup_logger("ScreenshotCapturer")

class ScreenshotCapturer:
    """
    Captures periodic desktop screenshots under Monitoring Level 2 policy (REQ-009, REQ-010).
    Compresses images to WebP/JPEG before upload with isolated tenant storage (REQ-034).
    """

    def __init__(
        self,
        api_client: ApiClient,
        device_token: str,
        organisation_id: str,
        policy: Optional[MonitoringPolicy] = None,
    ):
        self.client = api_client
        self.device_token = device_token
        self.organisation_id = organisation_id
        self.policy = policy or MonitoringPolicy()
        self.last_capture_time: float = 0.0

    def should_capture(self) -> bool:
        """Evaluates whether screenshot capture is enabled and interval has elapsed."""
        if not self.policy.screenshots_enabled or self.policy.monitoring_level < 2:
            return False

        elapsed = time.time() - self.last_capture_time
        return elapsed >= self.policy.screenshot_interval_seconds

    def _create_fallback_frame(
        self,
        width: int = 1280,
        height: int = 720,
        active_app: Optional[Dict[str, Any]] = None,
    ) -> Image.Image:
        """
        Creates a high-contrast system status frame when physical desktop grab
        is unavailable (e.g. workstation locked, non-interactive session, Winlogon).
        """
        img = Image.new("RGB", (width, height), color=(15, 23, 42)) # Deep slate background
        draw = ImageDraw.Draw(img)

        # Draw decorative grid & header banner
        draw.rectangle([(0, 0), (width, 80)], fill=(30, 41, 59))
        draw.line([(0, 80), (width, 80)], fill=(56, 189, 248), width=2)

        timestamp_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        app_name = active_app.get("appName", "Desktop Session") if active_app else "Desktop Session"
        proc_name = active_app.get("processName", "explorer.exe") if active_app else "explorer.exe"
        window_title = active_app.get("windowTitle", "Active Session") if active_app else "Active Session"
        session_state = get_session_state().upper()
        power = get_power_status()

        # Render status texts
        draw.text((40, 25), "WORKFORCE MONITORING AGENT — LEVEL 2 TELEMETRY", fill=(56, 189, 248))
        draw.text((width - 250, 25), timestamp_str, fill=(148, 163, 184))

        # Main details panel
        draw.rounded_rectangle([(40, 120), (width - 40, height - 60)], radius=12, fill=(30, 41, 59), outline=(71, 85, 105), width=1)

        draw.text((80, 160), "ACTIVE APPLICATION:", fill=(148, 163, 184))
        draw.text((280, 160), f"{app_name} ({proc_name})", fill=(248, 250, 252))

        draw.text((80, 210), "WINDOW TITLE:", fill=(148, 163, 184))
        draw.text((280, 210), window_title[:65], fill=(248, 250, 252))

        draw.text((80, 260), "SESSION STATUS:", fill=(148, 163, 184))
        draw.text((280, 260), f"{session_state} (Lock / Desktop Protected)", fill=(52, 211, 153) if session_state == "UNLOCKED" else (251, 191, 36))

        draw.text((80, 310), "POWER SOURCE:", fill=(148, 163, 184))
        draw.text((280, 310), f"{power.get('powerSource')} • {power.get('batteryPercent')}% (Plugged: {power.get('isPlugged')})", fill=(248, 250, 252))

        draw.text((80, 360), "MONITORING LEVEL:", fill=(148, 163, 184))
        draw.text((280, 360), "Level 2 (Full Telemetry & Isolated Storage Enabled)", fill=(56, 189, 248))

        draw.text((80, 460), "Note: Physical screen buffer was unavailable or switched to secure Winlogon.", fill=(100, 116, 139))
        return img

    def capture(self) -> Tuple[bytes, str, int, int, Dict[str, Any]]:
        """
        Captures the screen, applies compression (WebP / JPEG), and returns binary payload.
        """
        active_app = get_foreground_app_info()

        img: Optional[Image.Image] = None
        if platform.system() == "Windows":
            try:
                img = ImageGrab.grab(all_screens=True)
            except Exception as exc:
                logger.debug(f"Direct screen grab unavailable: {exc}. Generating fallback telemetry frame.")
                img = self._create_fallback_frame(1280, 720, active_app)
        else:
            img = self._create_fallback_frame(1280, 720, active_app)

        if not img:
            img = self._create_fallback_frame(1280, 720, active_app)

        # Scale down if unusually high resolution to keep upload payload lightweight (REQ-009)
        max_width = 1920
        max_height = 1080
        if img.width > max_width or img.height > max_height:
            img.thumbnail((max_width, max_height), Image.Resampling.LANCZOS)

        orig_w, orig_h = img.size

        # Compress to WebP or JPEG with quality 75
        buffer = io.BytesIO()
        mime_type = "image/webp"
        try:
            img.save(buffer, format="WEBP", quality=75)
        except Exception:
            buffer = io.BytesIO()
            img.save(buffer, format="JPEG", quality=75)
            mime_type = "image/jpeg"

        image_bytes = buffer.getvalue()
        return image_bytes, mime_type, orig_w, orig_h, active_app

    def capture_and_upload(self, force: bool = False) -> Optional[Dict[str, Any]]:
        """
        Executes capture pass and uploads compressed image payload to backend API (REQ-034).
        """
        if not force and not self.should_capture():
            return None

        self.last_capture_time = time.time()
        logger.info("Executing scheduled Level 2 desktop screenshot capture...")

        try:
            img_bytes, mime_type, width, height, active_app = self.capture()
            base64_payload = base64.b64encode(img_bytes).decode("utf-8")

            logger.info(
                f"Screenshot compressed: {len(img_bytes) / 1024:.1f} KB ({mime_type}) | Resolution: {width}x{height} | "
                f"Window: '{active_app.get('windowTitle', '')[:40]}...'"
            )

            res = self.client.upload_screenshot(
                device_token=self.device_token,
                organisation_id=self.organisation_id,
                image_base64=base64_payload,
                mime_type=mime_type,
                width=width,
                height=height,
                active_window=active_app.get("windowTitle", "Desktop Session"),
                active_process=active_app.get("processName", "explorer.exe"),
            )

            if res.get("success"):
                logger.info("Screenshot uploaded and stored in isolated storage successfully!")
            else:
                logger.warn(f"Screenshot upload response: {res}")

            return res
        except Exception as exc:
            logger.error(f"Error during screenshot capture/upload: {exc}")
            return None
