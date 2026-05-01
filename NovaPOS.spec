# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for NovaPOS.

Build:   python -m PyInstaller --clean --noconfirm NovaPOS.spec
Output:  dist/NovaPOS/NovaPOS.exe + supporting files
"""

block_cipher = None


a = Analysis(
    ['launcher.py'],
    pathex=[],
    binaries=[],
    datas=[
        ('templates', 'templates'),
        ('static', 'static'),
        ('icon.ico', '.'),
    ],
    hiddenimports=[
        # Flask blueprints — PyInstaller can miss these because they're
        # imported lazily through app.register_blueprint.
        'modules.database',
        'modules.license',
        'modules.license_client',
        'modules.system_info',
        'modules.paths',
        'modules.pos_api',
        'modules.inventory_api',
        'modules.customer_api',
        'modules.hotel_api',
        'modules.reports_api',
        'modules.admin_api',
        # pywebview Windows backend
        'webview.platforms.winforms',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        # Trim heavy stdlib modules we don't need to keep the bundle small.
        'tkinter', 'unittest', 'pydoc',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='NovaPOS',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,            # UPX often trips antivirus heuristics — keep off
    console=False,        # GUI app, no console window
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon='icon.ico',
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='NovaPOS',
)
