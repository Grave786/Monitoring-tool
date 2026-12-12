import os
import sys
import pathlib
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def is_frozen() -> bool:
    """Returns True when running from a PyInstaller-bundled executable."""
    return bool(getattr(sys, "frozen", False))


def get_app_dir() -> pathlib.Path:
    """Returns the executable's directory when frozen, or the agent project root otherwise."""
    if is_frozen():
        return pathlib.Path(sys.executable).resolve().parent
    return pathlib.Path(__file__).resolve().parent.parent.parent


def get_resource_path(relative_path: str) -> pathlib.Path:
    """Resolves bundled read-only assets via sys._MEIPASS when frozen, or app dir from source."""
    if is_frozen() and hasattr(sys, "_MEIPASS"):
        return pathlib.Path(getattr(sys, "_MEIPASS")) / relative_path
    return get_app_dir() / relative_path


def resource_path(relative: str) -> str:
    """Returns absolute path string for bundled assets (sys._MEIPASS when frozen)."""
    return str(get_resource_path(relative))


def get_runtime_data_dir() -> pathlib.Path:
    """Returns %LOCALAPPDATA%\\WorkforceIQ when frozen, or the agent project root from source."""
    if is_frozen():
        local_app_data = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        return pathlib.Path(local_app_data) / "WorkforceIQ"
    return get_app_dir()


def get_default_db_path() -> str:
    if is_frozen():
        return str(get_runtime_data_dir() / "data" / "agent_storage.db")
    return "data/agent_storage.db"


def get_default_log_path() -> str:
    if is_frozen():
        return str(get_runtime_data_dir() / "logs" / "agent.log")
    return "logs/agent.log"


class AgentSettings(BaseSettings):
    agent_name: str = Field(default="WindowsMonitoringAgent", alias="AGENT_NAME")
    agent_version: str = Field(default="1.0.3", alias="AGENT_VERSION")
    api_base_url: str = Field(
        default="https://monitoring-tool-hy1x.onrender.com/api/v1",
        alias="API_BASE_URL",
    )
    organisation_id: str = Field(default="", alias="ORGANISATION_ID")
    device_token: str = Field(default="", alias="DEVICE_TOKEN")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    heartbeat_interval: int = Field(default=30, alias="HEARTBEAT_INTERVAL")
    sqlite_db_path: str = Field(default_factory=get_default_db_path, alias="SQLITE_DB_PATH")

    model_config = SettingsConfigDict(
        env_file=str(get_app_dir() / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


APP_NAME = "Requin"
APP_WINDOW_TITLE = f"{APP_NAME} Monitoring Agent"

IDLE_WARNING_FIRST_RATIO = 0.5
IDLE_WARNING_SECOND_RATIO = 0.8


def get_settings() -> AgentSettings:
    return AgentSettings()
