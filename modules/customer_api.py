"""Customer & supplier API endpoints."""
from datetime import datetime
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('customer_api', __name__, url_prefix='/api')


def _check():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return None


# ---------- Customers ----------

@bp.route('/customers', methods=['GET'])
def list_customers():
    err = _check()
    if err:
        return err
    db = get_db()
    q = (request.args.get('q') or '').strip()
    sql = 'SELECT * FROM customers WHERE 1=1'
    params = []
    if q:
        like = f'%{q}%'
        sql += ' AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)'
        params.extend([like, like, like])
    sql += ' ORDER BY name LIMIT 500'
    rows = db.execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/customers', methods=['POST'])
def create_customer():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    now = datetime.now().isoformat()
    cur = db.execute("""
        INSERT INTO customers (code, name, email, phone, address, city, notes,
                               loyalty_points, credit_balance, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    """, (data.get('code'), data['name'], data.get('email'),
          data.get('phone'), data.get('address'), data.get('city'),
          data.get('notes'), now))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid})


@bp.route('/customers/<int:cid>', methods=['PUT'])
def update_customer(cid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""
        UPDATE customers SET name=?, email=?, phone=?, address=?, city=?, notes=?
        WHERE id=?
    """, (data['name'], data.get('email'), data.get('phone'),
          data.get('address'), data.get('city'), data.get('notes'), cid))
    db.commit()
    return jsonify({'success': True})


@bp.route('/customers/<int:cid>', methods=['DELETE'])
def delete_customer(cid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute('DELETE FROM customers WHERE id=?', (cid,))
    db.commit()
    return jsonify({'success': True})


# ---------- Suppliers ----------

@bp.route('/suppliers', methods=['GET'])
def list_suppliers():
    err = _check()
    if err:
        return err
    db = get_db()
    rows = db.execute('SELECT * FROM suppliers ORDER BY name').fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/suppliers', methods=['POST'])
def create_supplier():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    now = datetime.now().isoformat()
    cur = db.execute("""
        INSERT INTO suppliers (name, contact_person, email, phone, address, notes, balance, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    """, (data['name'], data.get('contact_person'), data.get('email'),
          data.get('phone'), data.get('address'), data.get('notes'), now))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid})


@bp.route('/suppliers/<int:sid>', methods=['PUT'])
def update_supplier(sid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""
        UPDATE suppliers SET name=?, contact_person=?, email=?, phone=?, address=?, notes=?
        WHERE id=?
    """, (data['name'], data.get('contact_person'), data.get('email'),
          data.get('phone'), data.get('address'), data.get('notes'), sid))
    db.commit()
    return jsonify({'success': True})


@bp.route('/suppliers/<int:sid>', methods=['DELETE'])
def delete_supplier(sid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute('DELETE FROM suppliers WHERE id=?', (sid,))
    db.commit()
    return jsonify({'success': True})
