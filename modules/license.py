"""License manager — wraps license_client + local persistence.

Flow:
  - First launch: no local file → caller shows activation dialog → user enters key
    → activate() POSTs to server → on success we persist {key, device fingerprint,
    timestamps} to data/license.json.
  - Every launch: check_status() re-validates online once per REVALIDATE_HOURS
    (calls /activate again, which the server treats as a re-validation when key+
    device_id match). On 403 / mismatch we wipe the local file so the dialog
    re-appears.
  - Hardware swap (different device_id than what's stored) → wipe & re-activate.
"""
import json
import os
from datetime import datetime, timedelta

from .license_client import activate as remote_activate, LicenseActivationError
from .system_info import collect_system_info


# How long an offline session is trusted before we insist on a fresh online check.
REVALIDATE_HOURS = 12

# How long we keep operating offline once /activate becomes unreachable
# (network outage etc). After this we force the activation gate again.
OFFLINE_GRACE_HOURS = 14 * 24  # 14 days


class LicenseManager:
    def __init__(self, data_dir):
        self.data_dir = data_dir
        self.license_path = os.path.join(data_dir, 'license.json')
        self.system_info = collect_system_info()

    # ---------------- Local file ----------------

    def _load(self):
        if not os.path.exists(self.license_path):
            return None
        try:
            with open(self.license_path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            return None

    def _save(self, data):
        os.makedirs(self.data_dir, exist_ok=True)
        with open(self.license_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)

    def _wipe(self):
        try:
            if os.path.exists(self.license_path):
                os.remove(self.license_path)
        except Exception:
            pass

    # ---------------- Public API ----------------

    @property
    def device_id(self):
        return self.system_info['device_id']

    def activate(self, license_key):
        """Activate a fresh key. Returns dict on success, raises on failure."""
        license_key = (license_key or '').strip().upper()
        try:
            server = remote_activate(license_key, self.system_info)
        except LicenseActivationError:
            raise

        now = datetime.utcnow().isoformat()
        record = {
            'license_key': license_key,
            'device_id': self.system_info['device_id'],
            'machine_name': self.system_info['machine_name'],
            'os_name': self.system_info['os_name'],
            'os_version': self.system_info['os_version'],
            'mac_address': self.system_info['mac_address'],
            'cpu': self.system_info['cpu'],
            'activated_at': now,
            'last_validated_at': now,
            'server_message': server.get('message', ''),
        }
        self._save(record)
        return record

    def check_status(self):
        """Returns {'valid': bool, 'reason': ..., 'license': ...} for the gate.

        - No local file → invalid (reason='no_license').
        - device_id changed since activation → wipe + invalid ('hardware_changed').
        - Cached validation still fresh → valid without hitting the network.
        - Otherwise re-POST /activate; 403/etc → wipe + invalid; 200 → refresh cache.
        - Network down past OFFLINE_GRACE_HOURS → invalid ('offline_too_long').
        """
        record = self._load()
        if not record:
            return {'valid': False, 'reason': 'no_license',
                    'message': 'No license activated for this computer.'}

        # Hardware fingerprint check — replaced motherboard/disk/etc.
        if record.get('device_id') != self.system_info['device_id']:
            self._wipe()
            return {'valid': False, 'reason': 'hardware_changed',
                    'message': 'This computer has changed since activation. Please re-activate.'}

        now = datetime.utcnow()
        last = record.get('last_validated_at') or record.get('activated_at')
        try:
            last_dt = datetime.fromisoformat(last)
        except Exception:
            last_dt = now - timedelta(days=999)

        # Trust the cache window so we work offline.
        if now - last_dt < timedelta(hours=REVALIDATE_HOURS):
            return {'valid': True, 'license': record, 'source': 'cache'}

        # Cache stale — re-validate online.
        try:
            server = remote_activate(record['license_key'], self.system_info)
        except LicenseActivationError as e:
            msg = str(e).lower()
            # Server explicitly rejected (revoked / wrong device / expired).
            if any(s in msg for s in ('revoked', 'expired', 'another device', 'invalid')):
                self._wipe()
                return {'valid': False, 'reason': 'rejected',
                        'message': str(e), 'license': record}
            # Otherwise treat as transient (network) — extend grace window.
            if now - last_dt < timedelta(hours=OFFLINE_GRACE_HOURS):
                return {'valid': True, 'license': record, 'source': 'offline_grace',
                        'warning': f'Offline: {e}'}
            return {'valid': False, 'reason': 'offline_too_long',
                    'message': 'Please connect to the internet to verify your license.',
                    'license': record}

        # Re-validation succeeded — refresh the cache.
        record['last_validated_at'] = now.isoformat()
        record['server_message'] = server.get('message', record.get('server_message', ''))
        self._save(record)
        return {'valid': True, 'license': record, 'source': 'verified'}

    def deactivate_local(self):
        """Local-only wipe (for debugging / transferring machines via admin reset)."""
        self._wipe()
