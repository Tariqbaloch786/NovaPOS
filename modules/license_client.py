"""Thin client for the remote license server.

The server URL is obfuscated (XOR-with-0x5A then base64) so the plaintext
endpoint isn't sitting in compiled binaries. Override at runtime by setting
the LICENSE_SERVER_URL env var (useful for staging or self-hosting).
"""
import base64
import os
import re

import requests


# Encoded form of "https://license-server-p2on.onrender.com/activate"
# See _decode() for the trivial reversal.
_ENCODED_DEFAULT = 'Mi4uKilgdXU2Mzk/NCk/dyk/KCw/KHcqaDU0dDU0KD80Pj8odDk1N3U7OS4zLDsuPw=='

KEY_PATTERN = re.compile(r'^[A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){3}$')


class LicenseActivationError(Exception):
    """Raised on any failure path: bad input, network error, server rejection."""


def _decode(encoded):
    raw = base64.b64decode(encoded.encode('ascii'))
    return ''.join(chr(b ^ 0x5A) for b in raw)


def get_endpoint():
    """Resolve the activation endpoint, honouring the env-var override."""
    override = os.environ.get('LICENSE_SERVER_URL', '').strip()
    if override:
        return override.rstrip('/') if override.endswith('/activate') else override.rstrip('/') + '/activate'
    return _decode(_ENCODED_DEFAULT)


def validate_key_format(license_key):
    """Returns True if the key looks like XXXX-XXXX-XXXX-XXXX (alphanumeric)."""
    return bool(KEY_PATTERN.match(license_key or ''))


def activate(license_key, system_info, timeout=45):
    """Hit POST /activate. Raises LicenseActivationError on any failure.

    Default timeout is generous (45s) so that the first hit of a cold Render
    free-tier instance (which takes ~10-30s to wake) doesn't fail spuriously.

    On success returns the parsed server JSON (typically {"valid": true, "message": "..."}).
    """
    if not validate_key_format(license_key):
        raise LicenseActivationError(
            'Invalid license key format. Expected XXXX-XXXX-XXXX-XXXX.'
        )

    payload = {
        'license_key': license_key,
        'device_id': system_info['device_id'],
        'machine_name': system_info['machine_name'],
        'os_name': system_info['os_name'],
        'os_version': system_info['os_version'],
        'mac_address': system_info['mac_address'],
        'cpu': system_info['cpu'],
    }

    try:
        resp = requests.post(get_endpoint(), json=payload, timeout=timeout)
    except requests.exceptions.RequestException as e:
        raise LicenseActivationError(f'Could not reach license server: {e}') from e

    try:
        data = resp.json()
    except ValueError:
        raise LicenseActivationError(
            f'Unexpected server response (HTTP {resp.status_code}).'
        )

    if resp.status_code == 200 and data.get('valid') is True:
        return data

    # Server uses "detail" for errors, "message" for success — surface whichever exists.
    detail = data.get('detail') or data.get('message') or 'Activation failed.'
    raise LicenseActivationError(detail, )
