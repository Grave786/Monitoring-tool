import httpx
from typing import Dict, Any, Optional
from ..utils.logger import setup_logger

logger = setup_logger("AgentApiClient")

class ApiClient:
    def __init__(self, base_url: str, timeout: float = 10.0):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def check_health(self) -> Dict[str, Any]:
        """Queries server health endpoint to verify connectivity."""
        url = f"{self.base_url}/health"
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.get(url)
                response.raise_for_status()
                return response.json()
        except httpx.HTTPError as exc:
            logger.error(f"HTTP error communicating with server at {url}: {exc}")
            return {"success": False, "error": str(exc)}
        except Exception as exc:
            logger.error(f"Unexpected error communicating with server: {exc}")
            return {"success": False, "error": str(exc)}

    def pair_device(
        self,
        machine_guid: str,
        computer_name: str,
        os_platform: str,
        os_version: str,
        agent_version: str,
        organisation_slug: Optional[str] = None,
        organisation_id: Optional[str] = None,
        assigned_user_email: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Registers or re-pairs the agent device with the backend."""
        url = f"{self.base_url}/agents/pair"
        payload = {
            "machineGuid": machine_guid,
            "computerName": computer_name,
            "osPlatform": os_platform,
            "osVersion": os_version,
            "agentVersion": agent_version,
        }
        if organisation_slug:
            payload["organisationSlug"] = organisation_slug
        if organisation_id:
            payload["organisationId"] = organisation_id
        if assigned_user_email:
            payload["assignedUserEmail"] = assigned_user_email

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Device pairing failed: {exc}")
            return {"success": False, "error": str(exc)}

    def send_heartbeat(
        self,
        device_token: str,
        organisation_id: str,
        telemetry: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Transmits periodic heartbeat and system telemetry to the backend."""
        url = f"{self.base_url}/agents/heartbeat"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=telemetry, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Heartbeat transmission failed: {exc}")
            return {"success": False, "error": str(exc)}

    def sync_attendance(
        self,
        device_token: str,
        organisation_id: str,
        active_seconds: float,
        idle_seconds: float,
        is_idle: bool,
    ) -> Dict[str, Any]:
        """Transmits activity vs inactivity time slice to the attendance tracking engine."""
        url = f"{self.base_url}/attendance/sync"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        payload = {
            "activeSeconds": round(active_seconds, 1),
            "idleSeconds": round(idle_seconds, 1),
            "isIdle": is_idle,
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Attendance sync failed: {exc}")
            return {"success": False, "error": str(exc)}

    def send_system_event(
        self,
        device_token: str,
        organisation_id: str,
        event_type: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Transmits power or system lifecycle event (startup, lock, unlock, sleep, wake) to backend."""
        url = f"{self.base_url}/system-events"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        payload = {
            "eventType": event_type,
            "details": details or {},
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"System event dispatch failed: {exc}")
            return {"success": False, "error": str(exc)}

    def sync_app_activity(
        self,
        device_token: str,
        organisation_id: str,
        activities: list,
    ) -> Dict[str, Any]:
        """Transmits active application process and window title usage slices to the backend."""
        url = f"{self.base_url}/app-activity/sync"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=activities, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"App activity sync failed: {exc}")
            return {"success": False, "error": str(exc)}

    def sync_browser_activity(
        self,
        device_token: str,
        organisation_id: str,
        activities: list,
    ) -> Dict[str, Any]:
        """Transmits active browser tab titles and domain usage slices to backend."""
        url = f"{self.base_url}/browser-activity/sync"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=activities, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Browser activity sync failed: {exc}")
            return {"success": False, "error": str(exc)}

    def upload_screenshot(
        self,
        device_token: str,
        organisation_id: str,
        image_base64: str,
        mime_type: str = "image/webp",
        width: int = 1920,
        height: int = 1080,
        active_window: str = "Desktop Session",
        active_process: str = "explorer.exe",
    ) -> Dict[str, Any]:
        """Transmits compressed screenshot image and window metadata to backend isolated storage (REQ-034)."""
        url = f"{self.base_url}/screenshots/upload"
        headers = {
            "X-Device-Token": str(device_token or ""),
            "X-Organisation-Id": str(organisation_id or ""),
        }
        payload = {
            "imageBase64": image_base64,
            "mimeType": mime_type,
            "width": width,
            "height": height,
            "activeWindow": active_window,
            "activeProcess": active_process,
        }
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Screenshot upload failed: {exc}")
            return {"success": False, "error": str(exc)}

    def login(
        self,
        email: str,
        password: str,
        organisation_slug: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Authenticates user with email and password (created by organisation admin)."""
        url = f"{self.base_url}/auth/login"
        payload = {
            "email": email,
            "password": password,
        }
        if organisation_slug:
            payload["organisationSlug"] = organisation_slug

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload)
                data = response.json()
                if response.status_code >= 400:
                    return {
                        "success": False,
                        "error": data.get("message", f"HTTP {response.status_code}"),
                    }
                return data
        except Exception as exc:
            logger.error(f"Agent login request failed: {exc}")
            return {"success": False, "error": str(exc)}

    def clock_in(
        self,
        device_token: str,
        organisation_id: str,
        user_id: Optional[str] = None,
        client_time: Optional[str] = None,
        client_hours: Optional[int] = None,
        client_minutes: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Clock in attendance on backend. Server enforces 10:10 AM IST cutoff."""
        url = f"{self.base_url}/attendance/clock-in"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        payload = {}
        if user_id:
            payload["userId"] = user_id

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload, headers=headers)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Attendance clock-in failed: {exc}")
            return {"success": False, "error": str(exc)}

    def clock_out(
        self,
        device_token: str,
        organisation_id: str,
        user_id: Optional[str] = None,
        client_time: Optional[str] = None,
        client_hours: Optional[int] = None,
        client_minutes: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Clock out attendance on backend. Server enforces 6:55 PM (18:55) IST cutoff."""
        url = f"{self.base_url}/attendance/clock-out"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        payload = {}
        if user_id:
            payload["userId"] = user_id

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(url, json=payload, headers=headers)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Attendance clock-out failed: {exc}")
            return {"success": False, "error": str(exc)}

    def get_my_today(
        self,
        device_token: str,
        organisation_id: str,
        user_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetches today's attendance status and active work metrics."""
        url = f"{self.base_url}/attendance/my-today"
        headers = {
            "X-Device-Token": device_token,
            "X-Organisation-Id": organisation_id,
        }
        params = {}
        if user_id:
            params["userId"] = user_id

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.get(url, headers=headers, params=params)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Fetch my today attendance failed: {exc}")
            return {"success": False, "error": str(exc)}


