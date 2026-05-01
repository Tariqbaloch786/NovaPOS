"""Path resolution that works the same in dev and in a frozen PyInstaller build.

Two distinct concepts:
  - resource_dir(): where bundled read-only assets live (templates, static).
                    In dev: project root. In a frozen build: sys._MEIPASS.
  - data_dir():     where user-writable state lives (sqlite db, config.json,
                    license.json, secret key, etc.).
                    In dev: <project>/data. In a frozen build:
                    %LOCALAPPDATA%\\NovaPOS, because Program Files is
                    read-only for non-admin users.
"""
import os
import sys


APP_NAME = 'NovaPOS'


def is_frozen():
    return getattr(sys, 'frozen', False)


def resource_dir():
    if is_frozen():
        return sys._MEIPASS  # set by the PyInstaller bootloader
    # modules/paths.py -> project root is two dirs up from this file
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def data_dir():
    if is_frozen():
        base = os.environ.get('LOCALAPPDATA') or os.path.expanduser('~')
        path = os.path.join(base, APP_NAME)
    else:
        path = os.path.join(resource_dir(), 'data')
    os.makedirs(path, exist_ok=True)
    return path
