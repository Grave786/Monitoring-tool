import unittest
import os
import shutil
from src.config.settings import AgentSettings
from src.storage.sqlite import LocalStorage
from src.config.policy import MonitoringPolicy

class TestAgentStartup(unittest.TestCase):
    def setUp(self):
        self.test_dir = "test_data"
        os.makedirs(self.test_dir, exist_ok=True)
        self.test_db = os.path.join(self.test_dir, "test_agent.db")

    def tearDown(self):
        if os.path.exists(self.test_dir):
            shutil.rmtree(self.test_dir)

    def test_settings_load(self):
        settings = AgentSettings()
        self.assertEqual(settings.agent_name, "WindowsMonitoringAgent")
        self.assertEqual(settings.agent_version, "1.0.0")

    def test_policy_defaults(self):
        policy = MonitoringPolicy()
        self.assertEqual(policy.monitoring_level, 1)
        self.assertTrue(policy.attendance_enabled)
        self.assertFalse(policy.screenshots_enabled)

    def test_sqlite_storage_initialization(self):
        storage = LocalStorage(self.test_db)
        with storage.connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='event_queue'")
            table = cursor.fetchone()
            self.assertIsNotNone(table)
            self.assertEqual(table[0], "event_queue")

if __name__ == "__main__":
    unittest.main()
