import os
import sqlite3
from typing import Optional
from contextlib import contextmanager

REMEMBER_ME_KEY = "remember_me"
REMEMBERED_EMAIL_KEY = "remembered_email"
REMEMBERED_PASSWORD_ENC_KEY = "remembered_password_enc"


class LocalStorage:
    def __init__(self, db_path: str = "data/agent_storage.db"):
        self.db_path = db_path
        db_dir = os.path.dirname(self.db_path)
        if db_dir:
            os.makedirs(db_dir, exist_ok=True)
        self._init_db()

    @contextmanager
    def connection(self):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_db(self):
        with self.connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS event_queue (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_type TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    retry_count INTEGER DEFAULT 0,
                    status TEXT DEFAULT 'PENDING',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS agent_metadata (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
            """)

    def set_metadata(self, key: str, value: str):
        with self.connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT OR REPLACE INTO agent_metadata (key, value)
                VALUES (?, ?)
            """, (key, value))

    def get_metadata(self, key: str) -> Optional[str]:
        with self.connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT value FROM agent_metadata WHERE key = ?
            """, (key,))
            row = cursor.fetchone()
            return row["value"] if row else None

    def delete_metadata(self, key: str):
        with self.connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                DELETE FROM agent_metadata WHERE key = ?
            """, (key,))

    def clear_cached_session(self):
        """Clears cached user/org/access_token while preserving device_token and preferences."""
        for key in ("cached_user_profile", "cached_org_profile", "access_token"):
            self.delete_metadata(key)

    def save_remembered_credentials(self, email: str, encrypted_password: str):
        """Stores Remember me flag, email, and DPAPI-encrypted password token."""
        self.set_metadata(REMEMBER_ME_KEY, "1")
        self.set_metadata(REMEMBERED_EMAIL_KEY, email)
        if encrypted_password:
            self.set_metadata(REMEMBERED_PASSWORD_ENC_KEY, encrypted_password)
        else:
            self.delete_metadata(REMEMBERED_PASSWORD_ENC_KEY)

    def clear_remembered_credentials(self):
        """Clears Remember me email and encrypted password token."""
        self.set_metadata(REMEMBER_ME_KEY, "0")
        self.delete_metadata(REMEMBERED_EMAIL_KEY)
        self.delete_metadata(REMEMBERED_PASSWORD_ENC_KEY)
