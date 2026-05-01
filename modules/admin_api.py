"""Admin: user management, system info."""
import hashlib
import secrets
import hmac
from datetime import datetime
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('admin_api', __name__, url_prefix='/api/admin')


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 120000)
    return f"pbkdf2$120000${salt}${h.hex()}"


def _check_admin():
    u = session.get('user')
    if not u:
        return jsonify({'error': 'Unauthorized'}), 401
    if u.get('role') != 'admin':
        return jsonify({'error': 'Admin only'}), 403
    return None


@bp.route('/users', methods=['GET'])
def list_users():
    err = _check_admin()
    if err:
        return err
    db = get_db()
    rows = db.execute("""SELECT id, username, full_name, role, email, phone, active,
                         last_login, created_at FROM users ORDER BY created_at""").fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/users', methods=['POST'])
def create_user():
    err = _check_admin()
    if err:
        return err
    data = request.get_json() or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not username or len(password) < 4:
        return jsonify({'success': False, 'error': 'Username required, password ≥ 4 chars'}), 400

    db = get_db()
    if db.execute('SELECT id FROM users WHERE username=?', (username,)).fetchone():
        return jsonify({'success': False, 'error': 'Username already exists'}), 400

    db.execute("""INSERT INTO users (username, password_hash, full_name, role, email, phone, active, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, 1, ?)""",
               (username, _hash_password(password), data.get('full_name', username),
                data.get('role', 'cashier'), data.get('email'), data.get('phone'),
                datetime.now().isoformat()))
    db.commit()
    return jsonify({'success': True})


@bp.route('/users/<int:uid>', methods=['PUT'])
def update_user(uid):
    err = _check_admin()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    fields = []
    values = []
    for k in ['full_name', 'role', 'email', 'phone']:
        if k in data:
            fields.append(f'{k}=?')
            values.append(data[k])
    if 'active' in data:
        fields.append('active=?')
        values.append(1 if data['active'] else 0)
    if data.get('password'):
        fields.append('password_hash=?')
        values.append(_hash_password(data['password']))
    if not fields:
        return jsonify({'success': True})
    values.append(uid)
    db.execute(f'UPDATE users SET {", ".join(fields)} WHERE id=?', values)
    db.commit()
    return jsonify({'success': True})


@bp.route('/users/<int:uid>', methods=['DELETE'])
def delete_user(uid):
    err = _check_admin()
    if err:
        return err
    if session['user']['id'] == uid:
        return jsonify({'success': False, 'error': "Cannot delete yourself"}), 400
    db = get_db()
    db.execute('UPDATE users SET active=0 WHERE id=?', (uid,))
    db.commit()
    return jsonify({'success': True})


@bp.route('/change-password', methods=['POST'])
def change_password():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    data = request.get_json() or {}
    new_pwd = data.get('new_password') or ''
    if len(new_pwd) < 4:
        return jsonify({'success': False, 'error': 'Password ≥ 4 chars'}), 400
    db = get_db()
    db.execute('UPDATE users SET password_hash=? WHERE id=?',
               (_hash_password(new_pwd), session['user']['id']))
    db.commit()
    return jsonify({'success': True})
