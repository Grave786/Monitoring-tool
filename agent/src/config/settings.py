import os
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class AgentSettings(BaseSettings):
    agent_name: str = Field(default="WindowsMonitoringAgent", alias="AGENT_NAME")
    agent_version: str = Field(default="1.0.0", alias="AGENT_VERSION")
    api_base_url: str = Field(default="http://localhost:5000/api/v1", alias="API_BASE_URL")
    organisation_id: str = Field(default="", alias="ORGANISATION_ID")
    device_token: str = Field(default="", alias="DEVICE_TOKEN")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    heartbeat_interval: int = Field(default=30, alias="HEARTBEAT_INTERVAL")
    sqlite_db_path: str = Field(default="data/agent_storage.db", alias="SQLITE_DB_PATH")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

IDLE_WARNING_FIRST_RATIO = 0.5
IDLE_WARNING_SECOND_RATIO = 0.8

def get_settings() -> AgentSettings:
    return AgentSettings()
