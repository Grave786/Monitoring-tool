import base64
import ctypes
import platform
from ctypes import wintypes
from typing import Optional
from ..utils.logger import setup_logger

logger = setup_logger("SecureStore")

# App-specific optional entropy bound to DPAPI current-user encryption
_DPAPI_ENTROPY = b"RequinAgent.DPAPI.RememberMe.v1"


class _DATA_BLOB(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_ubyte)),
    ]


def _bytes_to_blob(data: bytes) -> tuple[_DATA_BLOB, ctypes.Array]:
    buf = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    blob = _DATA_BLOB(len(data), buf)
    return blob, buf


def encrypt_text(plain: str) -> str:
    """
    Encrypts text using Windows DPAPI (CryptProtectData) in current-user scope
    and returns a base64-encoded string. Returns '' on failure or non-Windows.
    """
    if not plain:
        return ""
    if platform.system() != "Windows":
        logger.warning("DPAPI encryption is only supported on Windows.")
        return ""

    out_blob = _DATA_BLOB()
    try:
        crypt32 = ctypes.windll.crypt32
        kernel32 = ctypes.windll.kernel32

        raw_bytes = plain.encode("utf-8")
        in_blob, _in_buf = _bytes_to_blob(raw_bytes)
        entropy_blob, _ent_buf = _bytes_to_blob(_DPAPI_ENTROPY)

        # dwFlags = 0 -> current-user scope (NOT CRYPTPROTECT_LOCAL_MACHINE)
        ok = crypt32.CryptProtectData(
            ctypes.byref(in_blob),
            None,
            ctypes.byref(entropy_blob),
            None,
            None,
            0,
            ctypes.byref(out_blob),
        )
        if not ok:
            logger.warning("DPAPI CryptProtectData failed.")
            return ""

        encrypted_bytes = ctypes.string_at(out_blob.pbData, out_blob.cbData)
        return base64.b64encode(encrypted_bytes).decode("ascii")
    except Exception as exc:
        logger.warning(f"Failed to encrypt credential with DPAPI: {type(exc).__name__}")
        return ""
    finally:
        try:
            if out_blob.pbData:
                ctypes.windll.kernel32.LocalFree(out_blob.pbData)
        except Exception:
            pass


def decrypt_text(token: str) -> Optional[str]:
    """
    Decrypts a base64-encoded DPAPI token using CryptUnprotectData (current-user scope).
    Returns None if decryption fails or on non-Windows; never raises.
    """
    if not token:
        return None
    if platform.system() != "Windows":
        logger.warning("DPAPI decryption is only supported on Windows.")
        return None

    out_blob = _DATA_BLOB()
    try:
        encrypted_bytes = base64.b64decode(token.encode("ascii"), validate=True)
        if not encrypted_bytes:
            return None

        crypt32 = ctypes.windll.crypt32
        in_blob, _in_buf = _bytes_to_blob(encrypted_bytes)
        entropy_blob, _ent_buf = _bytes_to_blob(_DPAPI_ENTROPY)

        ok = crypt32.CryptUnprotectData(
            ctypes.byref(in_blob),
            None,
            ctypes.byref(entropy_blob),
            None,
            None,
            0,
            ctypes.byref(out_blob),
        )
        if not ok:
            logger.warning("DPAPI CryptUnprotectData failed (different user or corrupted data).")
            return None

        plain_bytes = ctypes.string_at(out_blob.pbData, out_blob.cbData)
        return plain_bytes.decode("utf-8")
    except Exception as exc:
        logger.warning(f"Failed to decrypt credential with DPAPI: {type(exc).__name__}")
        return None
    finally:
        try:
            if out_blob.pbData:
                ctypes.windll.kernel32.LocalFree(out_blob.pbData)
        except Exception:
            pass
