import os
import sqlite3
from typing import Optional
from contextlib import contextmanager

class LocalStorage:
    def __init__(self, db_path: str = "data/agent_storage.db"):
        self.db_path = db_path
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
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
