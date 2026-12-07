from pydantic import BaseModel, Field

class MonitoringPolicy(BaseModel):
    monitoring_level: int = Field(default=1, description="1: Non-screenshot, 2: Full with screenshots")
    attendance_enabled: bool = Field(default=True)
    screenshots_enabled: bool = Field(default=False)
    screenshot_interval_seconds: int = Field(default=300)
    system_events_enabled: bool = Field(default=True)
    application_activity_enabled: bool = Field(default=True)
    browser_activity_enabled: bool = Field(default=True)
