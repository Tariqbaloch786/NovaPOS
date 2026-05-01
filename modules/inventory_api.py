"""Inventory management API: products, categories, stock."""
from datetime import datetime
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('inventory_api', __name__, url_prefix='/api/inventory')


def _check():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return None


# ---------- Categories ----------

@bp.route('/categories', methods=['GET'])
def list_categories():
    err = _check()
    if err:
        return err
    db = get_db()
    rows = db.execute("""
        SELECT c.*, (SELECT COUNT(*) FROM products WHERE category_id=c.id AND active=1) as product_count
        FROM categories c WHERE c.active = 1 ORDER BY c.sort_order, c.name
    """).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/categories', methods=['POST'])
def create_category():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    cur = db.execute("""
        INSERT INTO categories (name, description, color, icon, sort_order, active)
        VALUES (?, ?, ?, ?, ?, 1)
    """, (data['name'], data.get('description'), data.get('color', '#6366f1'),
          data.get('icon', 'box'), data.get('sort_order', 0)))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid})


@bp.route('/categories/<int:cid>', methods=['PUT'])
def update_category(cid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""
        UPDATE categories SET name=?, description=?, color=?, icon=?, sort_order=?
        WHERE id=?
    """, (data['name'], data.get('description'), data.get('color'),
          data.get('icon'), data.get('sort_order', 0), cid))
    db.commit()
    return jsonify({'success': True})


@bp.route('/categories/<int:cid>', methods=['DELETE'])
def delete_category(cid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute('UPDATE categories SET active=0 WHERE id=?', (cid,))
    db.commit()
    return jsonify({'success': True})


# ---------- Products ----------

@bp.route('/products', methods=['GET'])
def list_products():
    err = _check()
    if err:
        return err
    db = get_db()
    q = (request.args.get('q') or '').strip()
    cat = request.args.get('category')
    sql = """SELECT p.*, c.name as category_name, c.color as category_color
             FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.active=1"""
    params = []
    if q:
        sql += ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)'
        like = f'%{q}%'
        params.extend([like, like, like])
    if cat and cat != 'all':
        sql += ' AND p.category_id = ?'
        params.append(cat)
    sql += ' ORDER BY p.name LIMIT 1000'
    rows = db.execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/products/<int:pid>', methods=['GET'])
def get_product(pid):
    err = _check()
    if err:
        return err
    db = get_db()
    row = db.execute('SELECT * FROM products WHERE id=?', (pid,)).fetchone()
    if not row:
        return jsonify({'error': 'Not found'}), 404
    return jsonify(dict(row))


@bp.route('/products', methods=['POST'])
def create_product():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    now = datetime.now().isoformat()
    cur = db.execute("""
        INSERT INTO products (sku, barcode, name, description, category_id,
                              cost_price, selling_price, tax_rate,
                              stock_quantity, low_stock_threshold, unit,
                              is_service, track_stock, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    """, (
        data.get('sku'), data.get('barcode'), data['name'], data.get('description'),
        data.get('category_id'),
        float(data.get('cost_price') or 0), float(data.get('selling_price') or 0),
        float(data.get('tax_rate') or 0),
        float(data.get('stock_quantity') or 0), float(data.get('low_stock_threshold') or 5),
        data.get('unit', 'pcs'),
        1 if data.get('is_service') else 0,
        0 if data.get('is_service') else 1,
        now
    ))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid})


@bp.route('/products/<int:pid>', methods=['PUT'])
def update_product(pid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""
        UPDATE products SET sku=?, barcode=?, name=?, description=?, category_id=?,
                            cost_price=?, selling_price=?, tax_rate=?,
                            stock_quantity=?, low_stock_threshold=?, unit=?,
                            is_service=?, track_stock=?, updated_at=?
        WHERE id=?
    """, (
        data.get('sku'), data.get('barcode'), data['name'], data.get('description'),
        data.get('category_id'),
        float(data.get('cost_price') or 0), float(data.get('selling_price') or 0),
        float(data.get('tax_rate') or 0),
        float(data.get('stock_quantity') or 0), float(data.get('low_stock_threshold') or 5),
        data.get('unit', 'pcs'),
        1 if data.get('is_service') else 0,
        0 if data.get('is_service') else 1,
        datetime.now().isoformat(), pid
    ))
    db.commit()
    return jsonify({'success': True})


@bp.route('/products/<int:pid>', methods=['DELETE'])
def delete_product(pid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute('UPDATE products SET active=0 WHERE id=?', (pid,))
    db.commit()
    return jsonify({'success': True})


@bp.route('/stock-adjust', methods=['POST'])
def stock_adjust():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    pid = int(data['product_id'])
    qty = float(data['quantity'])
    movement_type = data.get('movement_type', 'adjustment')
    notes = data.get('notes', '')
    now = datetime.now().isoformat()

    db.execute('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id=?',
               (qty, pid))
    db.execute("""
        INSERT INTO stock_movements (product_id, movement_type, quantity, notes, user_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (pid, movement_type, qty, notes, session['user']['id'], now))
    db.commit()
    return jsonify({'success': True})
