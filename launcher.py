"""NovaPOS desktop launcher — used as the PyInstaller entry point.

Boots the Flask app on a free local port in a background thread, then opens
a real native window pointing at it (via pywebview / WebView2). When the
window closes, the process exits.

A simple TCP-bind lockfile prevents two app instances fighting over the
same SQLite database.
"""
import os
import socket
import sys
import threading
import time
import urllib.request

# When frozen, PyInstaller has already injected sys._MEIPASS into sys.path,
# but make sure imports resolve cleanly either way.
if getattr(sys, 'frozen', False):
    sys.path.insert(0, sys._MEIPASS)

import webview  # noqa: E402

from app import app as flask_app  # noqa: E402  (app.py registers all routes)


SINGLE_INSTANCE_PORT = 47823  # arbitrary high port used as a process-wide mutex


def _try_acquire_single_instance():
    """Returns the bound socket if we're the only instance, else None.
    Hold the socket open for the lifetime of the process."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        # SO_EXCLUSIVEADDRUSE is Windows-only; harmless elsewhere.
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        s.bind(('127.0.0.1', SINGLE_INSTANCE_PORT))
        s.listen(1)
        return s
    except OSError:
        s.close()
        return None


def _find_free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _run_flask(port):
    flask_app.run(host='127.0.0.1', port=port,
                  debug=False, use_reloader=False, threaded=True)


def _wait_for_server(port, timeout_s=20):
    url = f'http://127.0.0.1:{port}/api/license-status'
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            urllib.request.urlopen(url, timeout=0.5)
            return True
        except Exception:
            time.sleep(0.1)
    return False


def main():
    lock = _try_acquire_single_instance()
    if lock is None:
        # Already running — surface a brief message and bail.
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(
                0, 'NovaPOS is already running.', 'NovaPOS', 0x40)
        except Exception:
            pass
        sys.exit(0)

    port = _find_free_port()
    server_thread = threading.Thread(target=_run_flask, args=(port,), daemon=True)
    server_thread.start()

    if not _wait_for_server(port):
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(
                0,
                'NovaPOS could not start its internal service. '
                'Please reinstall the application or contact support.',
                'NovaPOS — startup error', 0x10)
        except Exception:
            pass
        sys.exit(1)

    webview.create_window(
        title='NovaPOS',
        url=f'http://127.0.0.1:{port}/',
        width=1280,
        height=820,
        min_size=(960, 640),
        confirm_close=False,
    )
    webview.start(debug=False)


if __name__ == '__main__':
    main()
