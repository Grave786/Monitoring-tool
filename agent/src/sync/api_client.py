import httpx
from typing import Dict, Any, Optional
from ..utils.logger import setup_logger

logger = setup_logger("AgentApiClient")

class ApiClient:
    def __init__(self, base_url: str, timeout: float = 30.0, connect_timeout: float = 60.0):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.connect_timeout = connect_timeout

    def _build_timeout(self, timeout_override: Optional[float] = None) -> httpx.Timeout:
        read_timeout = timeout_override if timeout_override is not None else self.timeout
        return httpx.Timeout(read_timeout, connect=self.connect_timeout)

    def _friendly_error(self, exc: Exception) -> str:
        if isinstance(exc, httpx.TimeoutException):
            return "Server timed out (it may be waking up). Please try again."
        if isinstance(exc, httpx.ConnectError):
            return "Unable to connect to server. Please check your internet connection."
        return str(exc)

    def check_health(self, timeout: float = 60.0) -> Dict[str, Any]:
        """Queries server health endpoint to verify connectivity (60s timeout for cold starts)."""
        url = f"{self.base_url}/health"
        try:
            with httpx.Client(timeout=self._build_timeout(timeout)) as client:
                response = client.get(url)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            msg = self._friendly_error(exc)
            logger.error(f"Error communicating with server at {url}: {exc}")
            return {"success": False, "error": msg}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Device pairing failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=telemetry, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Heartbeat transmission failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Attendance sync failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"System event dispatch failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=activities, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"App activity sync failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=activities, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Browser activity sync failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload, headers=headers)
                response.raise_for_status()
                return response.json()
        except Exception as exc:
            logger.error(f"Screenshot upload failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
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
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload, headers=headers)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Attendance clock-in failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.post(url, json=payload, headers=headers)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Attendance clock-out failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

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
            with httpx.Client(timeout=self._build_timeout()) as client:
                response = client.get(url, headers=headers, params=params)
                data = response.json()
                if response.status_code >= 400:
                    return {"success": False, "error": data.get("message", f"HTTP {response.status_code}")}
                return data
        except Exception as exc:
            logger.error(f"Fetch my today attendance failed: {exc}")
            return {"success": False, "error": self._friendly_error(exc)}

    def logout(
        self,
        device_token: str = "",
        organisation_id: str = "",
        access_token: Optional[str] = None,
        reason: str = "sign_out",
        timeout: float = 3.0,
    ) -> Dict[str, Any]:
        """Notifies backend of explicit app sign-out without blocking or raising."""
        url = f"{self.base_url}/auth/logout"
        headers: Dict[str, str] = {}
        if device_token:
            headers["X-Device-Token"] = str(device_token)
        if organisation_id:
            headers["X-Organisation-Id"] = str(organisation_id)
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"

        try:
            with httpx.Client(timeout=httpx.Timeout(timeout, connect=timeout)) as client:
                response = client.post(url, json={"reason": reason}, headers=headers)
                if response.status_code >= 400:
                    logger.info(f"Agent logout notification returned HTTP {response.status_code}")
                    return {"success": False, "error": f"HTTP {response.status_code}"}
                return response.json()
        except Exception as exc:
            logger.info(f"Agent logout notification skipped/failed: {type(exc).__name__}")
            return {"success": False, "error": self._friendly_error(exc)}


