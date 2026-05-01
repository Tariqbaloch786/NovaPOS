"""
NovaPOS - Modern Point of Sale System
Main Application Entry Point
"""
import os
import sys
import json
import sqlite3
import hashlib
import hmac
import secrets
import platform
import subprocess
import uuid
from datetime import datetime, timedelta
from functools import wraps
from flask import Flask, render_template, request, jsonify, session, redirect, url_for, send_file, abort

from modules.database import init_db, get_db
from modules.license import LicenseManager
from modules.license_client import LicenseActivationError
from modules.paths import data_dir, resource_dir
from modules import pos_api, inventory_api, hotel_api, reports_api, admin_api, customer_api

DATA_DIR = data_dir()
RESOURCE_DIR = resource_dir()

CONFIG_PATH = os.path.join(DATA_DIR, 'config.json')
SECRET_PATH = os.path.join(DATA_DIR, '.secret_key')

DEFAULT_CONFIG = {
    "shop_name": "My Shop",
    "shop_type": "mart",
    "currency": "USD",
    "currency_symbol": "$",
    "tax_rate": 0.0,
    "tax_name": "Tax",
    "address": "",
    "phone": "",
    "email": "",
    "logo": "",
    "theme": "light",
    "accent_color": "#4f46e5",
    "receipt_footer": "Thank you for your purchase!",
    "first_run": True,
    "language": "en",
    "date_format": "%Y-%m-%d",
    "time_format": "%H:%M:%S"
}


def load_config():
    if not os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, 'w', encoding='utf-8') as f:
            json.dump(DEFAULT_CONFIG, f, indent=2)
        return DEFAULT_CONFIG.copy()
    with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
        cfg = json.load(f)
    for k, v in DEFAULT_CONFIG.items():
        if k not in cfg:
            cfg[k] = v
    return cfg


def save_config(cfg):
    with open(CONFIG_PATH, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, indent=2)


app = Flask(
    __name__,
    static_folder=os.path.join(RESOURCE_DIR, 'static'),
    template_folder=os.path.join(RESOURCE_DIR, 'templates'),
)


def _load_or_create_secret():
    """Persist the Flask session key so logins survive across app restarts."""
    if os.path.exists(SECRET_PATH):
        try:
            with open(SECRET_PATH, 'rb') as f:
                key = f.read()
                if len(key) >= 32:
                    return key
        except Exception:
            pass
    key = secrets.token_bytes(48)
    try:
        with open(SECRET_PATH, 'wb') as f:
            f.write(key)
    except Exception:
        pass
    return key


app.secret_key = _load_or_create_secret()
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0

init_db()
license_manager = LicenseManager(DATA_DIR)


@app.context_processor
def inject_config():
    cfg = load_config()
    return {
        'shop_config': cfg,
        'app_name': 'NovaPOS',
        'app_version': '1.0.0',
        'current_user': session.get('user'),
        'current_year': datetime.now().year,
    }


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user' not in session:
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Unauthorized'}), 401
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        u = session.get('user')
        if not u or u.get('role') != 'admin':
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Admin access required'}), 403
            return redirect(url_for('dashboard'))
        return f(*args, **kwargs)
    return decorated


def license_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        status = license_manager.check_status()
        if not status['valid']:
            if request.path.startswith('/api/'):
                return jsonify({'error': 'License invalid', 'reason': status.get('reason')}), 402
            return redirect(url_for('activate'))
        return f(*args, **kwargs)
    return decorated


# ----------------- LICENSE / ACTIVATION -----------------

@app.route('/activate', methods=['GET'])
def activate():
    status = license_manager.check_status()
    if status['valid']:
        return redirect(url_for('login'))
    return render_template('activate.html',
                           device_id=license_manager.device_id,
                           status=status)


@app.route('/api/activate', methods=['POST'])
def api_activate():
    data = request.get_json() or {}
    key = (data.get('license_key') or '').strip()
    if not key:
        return jsonify({'success': False, 'error': 'License key required'}), 400

    try:
        record = license_manager.activate(key)
    except LicenseActivationError as e:
        return jsonify({'success': False, 'error': str(e)}), 400

    return jsonify({'success': True, 'license': {
        'license_key': record['license_key'],
        'device_id': record['device_id'],
        'activated_at': record['activated_at'],
    }})


@app.route('/api/license-status')
def api_license_status():
    return jsonify(license_manager.check_status())


# ----------------- AUTHENTICATION -----------------

@app.route('/')
def index():
    status = license_manager.check_status()
    if not status['valid']:
        return redirect(url_for('activate'))
    if 'user' not in session:
        return redirect(url_for('login'))
    return redirect(url_for('dashboard'))


@app.route('/login', methods=['GET'])
def login():
    status = license_manager.check_status()
    if not status['valid']:
        return redirect(url_for('activate'))
    db = get_db()
    has_users = db.execute('SELECT COUNT(*) c FROM users').fetchone()['c'] > 0
    if not has_users:
        return redirect(url_for('first_setup'))
    return render_template('login.html')


@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.get_json() or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''

    db = get_db()
    user = db.execute('SELECT * FROM users WHERE username = ? AND active = 1',
                      (username,)).fetchone()
    if not user:
        return jsonify({'success': False, 'error': 'Invalid credentials'}), 401

    if not _verify_password(password, user['password_hash']):
        return jsonify({'success': False, 'error': 'Invalid credentials'}), 401

    session.permanent = True
    session['user'] = {
        'id': user['id'],
        'username': user['username'],
        'full_name': user['full_name'],
        'role': user['role'],
    }
    db.execute('UPDATE users SET last_login = ? WHERE id = ?',
               (datetime.now().isoformat(), user['id']))
    db.commit()
    return jsonify({'success': True, 'redirect': url_for('dashboard')})


@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))


@app.route('/setup', methods=['GET'])
def first_setup():
    db = get_db()
    has_users = db.execute('SELECT COUNT(*) c FROM users').fetchone()['c'] > 0
    if has_users:
        return redirect(url_for('login'))
    return render_template('setup.html')


@app.route('/api/setup', methods=['POST'])
def api_first_setup():
    db = get_db()
    has_users = db.execute('SELECT COUNT(*) c FROM users').fetchone()['c'] > 0
    if has_users:
        return jsonify({'success': False, 'error': 'Setup already completed'}), 400

    data = request.get_json() or {}
    shop = data.get('shop', {})
    admin = data.get('admin', {})

    cfg = load_config()
    cfg['shop_name'] = shop.get('shop_name') or cfg['shop_name']
    cfg['shop_type'] = shop.get('shop_type') or cfg['shop_type']
    cfg['currency'] = shop.get('currency') or cfg['currency']
    cfg['currency_symbol'] = shop.get('currency_symbol') or cfg['currency_symbol']
    cfg['address'] = shop.get('address', '')
    cfg['phone'] = shop.get('phone', '')
    cfg['email'] = shop.get('email', '')
    cfg['tax_rate'] = float(shop.get('tax_rate') or 0)
    cfg['first_run'] = False
    save_config(cfg)

    username = (admin.get('username') or '').strip()
    password = admin.get('password') or ''
    if not username or len(password) < 4:
        return jsonify({'success': False, 'error': 'Username required, password min 4 chars'}), 400

    pwd_hash = _hash_password(password)
    db.execute('''INSERT INTO users (username, password_hash, full_name, role, active, created_at)
                  VALUES (?, ?, ?, 'admin', 1, ?)''',
               (username, pwd_hash, admin.get('full_name', username), datetime.now().isoformat()))
    db.commit()

    return jsonify({'success': True, 'redirect': url_for('login')})


# ----------------- MAIN PAGES -----------------

@app.route('/dashboard')
@license_required
@login_required
def dashboard():
    return render_template('dashboard.html')


@app.route('/pos')
@license_required
@login_required
def pos():
    return render_template('pos.html')


@app.route('/inventory')
@license_required
@login_required
def inventory():
    return render_template('inventory.html')


@app.route('/customers')
@license_required
@login_required
def customers():
    return render_template('customers.html')


@app.route('/suppliers')
@license_required
@login_required
def suppliers():
    return render_template('suppliers.html')


@app.route('/sales')
@license_required
@login_required
def sales():
    return render_template('sales.html')


@app.route('/hotel/rooms')
@license_required
@login_required
def hotel_rooms():
    return render_template('hotel_rooms.html')


@app.route('/hotel/reservations')
@license_required
@login_required
def hotel_reservations():
    return render_template('hotel_reservations.html')


@app.route('/reports')
@license_required
@login_required
def reports():
    return render_template('reports.html')


@app.route('/settings')
@license_required
@login_required
@admin_required
def settings():
    return render_template('settings.html')


@app.route('/users')
@license_required
@login_required
@admin_required
def users():
    return render_template('users.html')


# ----------------- SETTINGS API -----------------

@app.route('/api/config', methods=['GET'])
@login_required
def api_get_config():
    cfg = load_config()
    cfg.pop('license_server', None)
    return jsonify(cfg)


@app.route('/api/config', methods=['POST'])
@login_required
@admin_required
def api_save_config():
    data = request.get_json() or {}
    cfg = load_config()
    allowed = ['shop_name', 'shop_type', 'currency', 'currency_symbol',
               'tax_rate', 'tax_name', 'address', 'phone', 'email',
               'theme', 'accent_color', 'receipt_footer', 'language',
               'date_format', 'time_format']
    for k in allowed:
        if k in data:
            cfg[k] = data[k]
    save_config(cfg)
    return jsonify({'success': True})


# ----------------- REGISTER MODULE BLUEPRINTS -----------------
app.register_blueprint(pos_api.bp)
app.register_blueprint(inventory_api.bp)
app.register_blueprint(customer_api.bp)
app.register_blueprint(hotel_api.bp)
app.register_blueprint(reports_api.bp)
app.register_blueprint(admin_api.bp)


# ----------------- HELPERS -----------------

def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 120000)
    return f"pbkdf2$120000${salt}${h.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters, salt, hex_hash = stored.split('$')
        h = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), int(iters))
        return hmac.compare_digest(h.hex(), hex_hash)
    except Exception:
        return False


@app.errorhandler(404)
def not_found(e):
    if request.path.startswith('/api/'):
        return jsonify({'error': 'Not found'}), 404
    return render_template('error.html', code=404, message='Page not found'), 404


@app.errorhandler(500)
def server_error(e):
    if request.path.startswith('/api/'):
        return jsonify({'error': 'Server error'}), 500
    return render_template('error.html', code=500, message='Server error'), 500


if __name__ == '__main__':
    print("\n" + "=" * 50)
    print("  NovaPOS is running!")
    print("  Open http://127.0.0.1:5000 in your browser")
    print("=" * 50 + "\n")
    app.run(host='127.0.0.1', port=5000, debug=False, use_reloader=False)
