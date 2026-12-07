import ctypes
from ctypes import c_ulong, byref
import platform
import re
import time
import psutil
from typing import Dict, Any, Optional, Tuple
from ..sync.api_client import ApiClient
from ..utils.logger import setup_logger

logger = setup_logger("BrowserTracker")

# Mapping of browser process names to display names
SUPPORTED_BROWSERS: Dict[str, str] = {
    "chrome.exe": "Google Chrome",
    "msedge.exe": "Microsoft Edge",
    "firefox.exe": "Mozilla Firefox",
    "brave.exe": "Brave",
}

# Domain classification rules
DOMAIN_CATEGORIES: Dict[str, Dict[str, Any]] = {
    # Productivity / Development / Cloud
    "github.com": {"category": "productivity", "isProductive": True},
    "gitlab.com": {"category": "productivity", "isProductive": True},
    "stackoverflow.com": {"category": "productivity", "isProductive": True},
    "jira.atlassian.net": {"category": "productivity", "isProductive": True},
    "atlassian.net": {"category": "productivity", "isProductive": True},
    "confluence.atlassian.net": {"category": "productivity", "isProductive": True},
    "notion.so": {"category": "productivity", "isProductive": True},
    "figma.com": {"category": "productivity", "isProductive": True},
    "linear.app": {"category": "productivity", "isProductive": True},
    "trello.com": {"category": "productivity", "isProductive": True},
    "docs.google.com": {"category": "productivity", "isProductive": True},
    "drive.google.com": {"category": "productivity", "isProductive": True},
    "aws.amazon.com": {"category": "productivity", "isProductive": True},
    "portal.azure.com": {"category": "productivity", "isProductive": True},
    "cloud.google.com": {"category": "productivity", "isProductive": True},
    
    # Communication
    "mail.google.com": {"category": "communication", "isProductive": True},
    "gmail.com": {"category": "communication", "isProductive": True},
    "outlook.office.com": {"category": "communication", "isProductive": True},
    "outlook.live.com": {"category": "communication", "isProductive": True},
    "slack.com": {"category": "communication", "isProductive": True},
    "teams.microsoft.com": {"category": "communication", "isProductive": True},
    "zoom.us": {"category": "communication", "isProductive": True},
    "meet.google.com": {"category": "communication", "isProductive": True},
    
    # Entertainment / Non-work
    "youtube.com": {"category": "entertainment", "isProductive": False},
    "netflix.com": {"category": "entertainment", "isProductive": False},
    "twitch.tv": {"category": "entertainment", "isProductive": False},
    "reddit.com": {"category": "entertainment", "isProductive": False},
    "twitter.com": {"category": "entertainment", "isProductive": False},
    "x.com": {"category": "entertainment", "isProductive": False},
    "facebook.com": {"category": "entertainment", "isProductive": False},
    "instagram.com": {"category": "entertainment", "isProductive": False},
    "tiktok.com": {"category": "entertainment", "isProductive": False},
    "primevideo.com": {"category": "entertainment", "isProductive": False},
    "disneyplus.com": {"category": "entertainment", "isProductive": False},
    "spotify.com": {"category": "entertainment", "isProductive": False},

    # General Browsing
    "google.com": {"category": "browsing", "isProductive": True},
    "bing.com": {"category": "browsing", "isProductive": True},
    "duckduckgo.com": {"category": "browsing", "isProductive": True},
    "wikipedia.org": {"category": "browsing", "isProductive": True},
}

# Title indicator mapping when title contains popular web app names
TITLE_BRAND_KEYWORDS: Dict[str, Tuple[str, str, bool]] = {
    "github": ("github.com", "productivity", True),
    "gitlab": ("gitlab.com", "productivity", True),
    "stack overflow": ("stackoverflow.com", "productivity", True),
    "jira": ("jira.atlassian.net", "productivity", True),
    "confluence": ("confluence.atlassian.net", "productivity", True),
    "notion": ("notion.so", "productivity", True),
    "figma": ("figma.com", "productivity", True),
    "linear": ("linear.app", "productivity", True),
    "trello": ("trello.com", "productivity", True),
    "google docs": ("docs.google.com", "productivity", True),
    "google sheets": ("docs.google.com", "productivity", True),
    "google slides": ("docs.google.com", "productivity", True),
    "google drive": ("drive.google.com", "productivity", True),
    "gmail": ("mail.google.com", "communication", True),
    "google meet": ("meet.google.com", "communication", True),
    "outlook": ("outlook.office.com", "communication", True),
    "slack": ("slack.com", "communication", True),
    "microsoft teams": ("teams.microsoft.com", "communication", True),
    "zoom": ("zoom.us", "communication", True),
    "youtube": ("youtube.com", "entertainment", False),
    "netflix": ("netflix.com", "entertainment", False),
    "twitch": ("twitch.tv", "entertainment", False),
    "reddit": ("reddit.com", "entertainment", False),
    "twitter": ("twitter.com", "entertainment", False),
    "facebook": ("facebook.com", "entertainment", False),
    "instagram": ("instagram.com", "entertainment", False),
    "amazon": ("amazon.com", "browsing", True),
    "google search": ("google.com", "browsing", True),
    "bing": ("bing.com", "browsing", True),
    "wikipedia": ("wikipedia.org", "browsing", True),
}

def clean_browser_title(raw_title: str, browser_name: str) -> str:
    """Removes standard browser branding suffixes from the active window title."""
    title = raw_title.strip()
    
    if browser_name == "Google Chrome":
        # Remove " - Google Chrome (Incognito)" or " - Google Chrome"
        title = re.sub(r"\s*-\s*Google Chrome.*$", "", title, flags=re.IGNORECASE)
    elif browser_name == "Microsoft Edge":
        # Remove Edge patterns like " and 2 more pages - Work - Microsoft Edge"
        title = re.sub(r"\s*and\s+\d+\s+more pages.*$", "", title, flags=re.IGNORECASE)
        title = re.sub(r"\s*-\s*(Work|Personal|Profile \d+|InPrivate)?\s*-\s*Microsoft[\u200b\s]*Edge.*$", "", title, flags=re.IGNORECASE)
        title = re.sub(r"\s*-\s*Microsoft[\u200b\s]*Edge.*$", "", title, flags=re.IGNORECASE)
    elif browser_name == "Mozilla Firefox":
        title = re.sub(r"\s*[-—]\s*Mozilla Firefox.*$", "", title, flags=re.IGNORECASE)
    elif browser_name == "Brave":
        title = re.sub(r"\s*-\s*Brave.*$", "", title, flags=re.IGNORECASE)

    return title.strip() or "Untitled Tab"

def extract_domain_from_title(title: str) -> Tuple[str, str, bool]:
    """
    Infers domain, category, and productivity rating from sanitized tab title.
    Enforces privacy by stripping any query tokens or personal URLs.
    """
    lower_title = title.lower()

    # 1. Look for explicit domain in title (e.g. "www.example.com" or "example.org")
    domain_match = re.search(r"\b([a-zA-Z0-9-]+\.(?:com|org|net|io|dev|app|ai|co|gov|edu|so|tv|us|me))\b", lower_title)
    if domain_match:
        matched_domain = domain_match.group(1).lower()
        if matched_domain in DOMAIN_CATEGORIES:
            cat_info = DOMAIN_CATEGORIES[matched_domain]
            return matched_domain, cat_info["category"], cat_info["isProductive"]
        return matched_domain, "browsing", True

    # 2. Check title brand keywords
    for keyword, (inferred_domain, category, is_productive) in TITLE_BRAND_KEYWORDS.items():
        if keyword in lower_title:
            return inferred_domain, category, is_productive

    # 3. Default fallback
    return "general-web.com", "browsing", True

def get_active_browser_info() -> Optional[Dict[str, Any]]:
    """
    Checks if the active foreground window belongs to Google Chrome or Microsoft Edge.
    Returns structured browser metadata if active, or None if another application is in focus.
    """
    if platform.system() != "Windows":
        return None

    try:
        user32 = ctypes.windll.user32
        h_wnd = user32.GetForegroundWindow()
        if not h_wnd:
            return None

        pid = c_ulong()
        user32.GetWindowThreadProcessId(h_wnd, byref(pid))
        if pid.value == 0:
            return None

        try:
            proc = psutil.Process(pid.value)
            process_name = proc.name().lower()
        except Exception:
            return None

        if process_name not in SUPPORTED_BROWSERS:
            return None

        browser_name = SUPPORTED_BROWSERS[process_name]

        # Read window title
        length = user32.GetWindowTextLengthW(h_wnd)
        if length <= 0:
            return None

        buff = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(h_wnd, buff, length + 1)
        raw_title = buff.value or ""

        if not raw_title:
            return None

        # Clean title
        clean_title = clean_browser_title(raw_title, browser_name)
        domain, category, is_productive = extract_domain_from_title(clean_title)

        return {
            "browserName": browser_name,
            "domain": domain,
            "pageTitle": clean_title,
            "category": category,
            "isProductive": is_productive,
        }
    except Exception as exc:
        logger.debug(f"Error querying active browser window: {exc}")
        return None

MAX_SLICE_SECONDS = 60.0

class BrowserActivityTracker:
    def __init__(self, api_client: ApiClient, device_token: str, organisation_id: str):
        self.client = api_client
        self.device_token = device_token
        self.organisation_id = organisation_id
        self.last_check_time = time.monotonic()
        self.accumulated_seconds = 0.0
        self.last_browser_info: Optional[Dict[str, Any]] = None

    def sample_and_sync(self) -> Optional[Dict[str, Any]]:
        """
        Samples the active window. If it is Chrome or Edge, accumulates active duration
        and pushes telemetry slices to the server.
        """
        now = time.monotonic()
        raw_delta = max(0.0, now - self.last_check_time)
        self.last_check_time = now
        # Do not count sleep/wake gaps as active browser time
        delta = 0.0 if raw_delta > MAX_SLICE_SECONDS else max(1.0, raw_delta)

        info = get_active_browser_info()

        if not info:
            # Not in browser
            return None

        logger.info(
            f"Browser Active: [{info['browserName']}] Domain: '{info['domain']}' | "
            f"Tab: '{info['pageTitle'][:45]}...' | Category: {info['category']} | Active: {delta:.1f}s"
        )

        res = self.client.sync_browser_activity(
            device_token=self.device_token,
            organisation_id=self.organisation_id,
            activities=[
                {
                    "browserName": info["browserName"],
                    "domain": info["domain"],
                    "pageTitle": info["pageTitle"],
                    "durationSeconds": round(delta, 1),
                    "category": info["category"],
                    "isProductive": info["isProductive"],
                }
            ],
        )

        return res
