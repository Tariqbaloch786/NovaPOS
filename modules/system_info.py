"""Device fingerprinting for license binding.

Produces a stable `device_id` (20 hex chars in 5 groups of 4) plus the
collateral fields the license server expects for activation.

The fingerprint mixes hostname + OS + MAC + machine/baseboard serial + CPU
description. We deliberately skip locally-administered MACs (the (mac >> 40) & 1
bit set), since those are usually virtual adapters that change.
"""
import hashlib
import os
import platform
import re
import subprocess
import uuid


# Hide the console window when shelling out on Windows so users don't see flashes.
_CREATE_NO_WINDOW = 0x08000000


def _run(cmd, timeout=5):
    try:
        kwargs = {'stderr': subprocess.DEVNULL, 'timeout': timeout}
        if platform.system() == 'Windows':
            kwargs['creationflags'] = _CREATE_NO_WINDOW
        out = subprocess.check_output(cmd, **kwargs)
        return out.decode('utf-8', errors='ignore').strip()
    except Exception:
        return ''


def _get_mac():
    try:
        mac = uuid.getnode()
        # Locally-administered bit set => virtual / random NIC, skip it.
        if (mac >> 40) & 1:
            return ''
        return ':'.join(f'{(mac >> i) & 0xff:02X}' for i in range(40, -1, -8))
    except Exception:
        return ''


def _ps(expr):
    """Run a PowerShell expression and return stripped stdout (Windows fallback for wmic)."""
    return _run(['powershell', '-NoProfile', '-NonInteractive', '-Command', expr])


def _get_baseboard_serial():
    sys = platform.system()
    if sys == 'Windows':
        out = _run(['wmic', 'baseboard', 'get', 'serialnumber'])
        for line in out.splitlines()[1:]:
            line = line.strip()
            if line and line.lower() != 'serialnumber':
                return line
        # wmic is deprecated on Windows 11+ — fall back to CIM/PowerShell.
        ps_out = _ps('(Get-CimInstance Win32_BaseBoard).SerialNumber')
        if ps_out:
            return ps_out
        # Last resort: the per-install Cryptography MachineGuid.
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                                r'SOFTWARE\Microsoft\Cryptography',
                                0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as k:
                guid, _ = winreg.QueryValueEx(k, 'MachineGuid')
                return guid
        except Exception:
            return ''
    if sys == 'Linux':
        try:
            with open('/etc/machine-id', 'r', encoding='utf-8') as f:
                return f.read().strip()
        except Exception:
            try:
                with open('/var/lib/dbus/machine-id', 'r', encoding='utf-8') as f:
                    return f.read().strip()
            except Exception:
                return ''
    if sys == 'Darwin':
        out = _run(['ioreg', '-rd1', '-c', 'IOPlatformExpertDevice'])
        m = re.search(r'IOPlatformUUID"\s*=\s*"([^"]+)"', out)
        return m.group(1) if m else ''
    return ''


def _get_cpu():
    sys = platform.system()
    if sys == 'Windows':
        out = _run(['wmic', 'cpu', 'get', 'name'])
        for line in out.splitlines()[1:]:
            line = line.strip()
            if line and line.lower() != 'name':
                return line
        ps_out = _ps('(Get-CimInstance Win32_Processor).Name')
        if ps_out:
            return ps_out
        return platform.processor() or ''
    if sys == 'Linux':
        try:
            with open('/proc/cpuinfo', 'r', encoding='utf-8') as f:
                for line in f:
                    if line.startswith('model name'):
                        return line.split(':', 1)[1].strip()
        except Exception:
            pass
        return platform.processor() or ''
    if sys == 'Darwin':
        return _run(['sysctl', '-n', 'machdep.cpu.brand_string']) or platform.processor() or ''
    return platform.processor() or ''


def _format_device_id(raw_hex):
    """Take a 20-hex-char string and format as XXXX-XXXX-XXXX-XXXX-XXXX."""
    return '-'.join(raw_hex[i:i+4] for i in range(0, 20, 4)).upper()


def collect_system_info():
    """Returns the dict the license server expects, plus device_id."""
    machine_name = platform.node() or 'unknown'
    os_name = platform.system() or 'unknown'
    os_version = platform.release() or ''
    mac = _get_mac()
    serial = _get_baseboard_serial()
    cpu = _get_cpu()

    seed = '||'.join([machine_name, os_name, os_version, mac, serial, cpu])
    digest = hashlib.sha256(seed.encode('utf-8')).hexdigest()
    device_id = _format_device_id(digest[:20])

    return {
        'device_id': device_id,
        'machine_name': machine_name,
        'os_name': os_name,
        'os_version': os_version,
        'mac_address': mac,
        'cpu': cpu,
    }


def get_device_id():
    """Convenience accessor used by the rest of the app."""
    return collect_system_info()['device_id']
