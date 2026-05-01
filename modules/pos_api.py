"""POS sales API endpoints."""
from datetime import datetime
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('pos_api', __name__, url_prefix='/api/pos')


def _require_login():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return None


def _generate_invoice_no(db):
    today = datetime.now().strftime('%Y%m%d')
    row = db.execute(
        "SELECT COUNT(*) c FROM sales WHERE invoice_no LIKE ?",
        (f'INV-{today}-%',)
    ).fetchone()
    return f"INV-{today}-{row['c'] + 1:04d}"


@bp.route('/products/search')
def search_products():
    """Quick product search by name, SKU, or barcode for the POS terminal."""
    err = _require_login()
    if err:
        return err
    q = (request.args.get('q') or '').strip()
    db = get_db()
    if not q:
        rows = db.execute("""
            SELECT p.*, c.name as category_name, c.color as category_color
            FROM products p LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.active = 1 ORDER BY p.name LIMIT 50
        """).fetchall()
    else:
        like = f'%{q}%'
        rows = db.execute("""
            SELECT p.*, c.name as category_name, c.color as category_color
            FROM products p LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.active = 1 AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode = ?)
            ORDER BY (p.barcode = ?) DESC, p.name LIMIT 50
        """, (like, like, q, q)).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/products/by-category/<int:category_id>')
def by_category(category_id):
    err = _require_login()
    if err:
        return err
    db = get_db()
    rows = db.execute("""
        SELECT p.*, c.name as category_name FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        WHERE p.active = 1 AND p.category_id = ? ORDER BY p.name
    """, (category_id,)).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/categories')
def categories():
    err = _require_login()
    if err:
        return err
    db = get_db()
    rows = db.execute(
        'SELECT * FROM categories WHERE active = 1 ORDER BY sort_order, name'
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/checkout', methods=['POST'])
def checkout():
    err = _require_login()
    if err:
        return err
    data = request.get_json() or {}
    items = data.get('items') or []
    if not items:
        return jsonify({'error': 'No items'}), 400

    db = get_db()
    user_id = session['user']['id']
    now = datetime.now().isoformat()

    subtotal = sum(float(i['quantity']) * float(i['unit_price']) for i in items)
    discount_amount = float(data.get('discount_amount') or 0)
    discount_percent = float(data.get('discount_percent') or 0)
    if discount_percent:
        discount_amount += subtotal * (discount_percent / 100.0)
    after_discount = max(subtotal - discount_amount, 0)
    tax_rate = float(data.get('tax_rate') or 0)
    tax_amount = round(after_discount * (tax_rate / 100.0), 2)
    total = round(after_discount + tax_amount, 2)
    paid = float(data.get('paid_amount') or total)
    change = round(max(paid - total, 0), 2)

    invoice_no = _generate_invoice_no(db)
    cur = db.execute("""
        INSERT INTO sales (invoice_no, customer_id, user_id, sale_type,
                          subtotal, discount_amount, discount_percent,
                          tax_amount, total, paid_amount, change_amount,
                          payment_method, status, notes, sale_date, created_at)
        VALUES (?, ?, ?, 'pos', ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)
    """, (
        invoice_no, data.get('customer_id'), user_id,
        round(subtotal, 2), round(discount_amount, 2), discount_percent,
        tax_amount, total, paid, change,
        data.get('payment_method', 'cash'),
        data.get('notes'), now, now
    ))
    sale_id = cur.lastrowid

    for it in items:
        qty = float(it['quantity'])
        unit_price = float(it['unit_price'])
        line_total = round(qty * unit_price, 2)
        db.execute("""
            INSERT INTO sale_items (sale_id, product_id, product_name,
                                    quantity, unit_price, discount, tax_rate, line_total)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (sale_id, it.get('product_id'), it.get('name'),
              qty, unit_price, float(it.get('discount') or 0),
              float(it.get('tax_rate') or 0), line_total))

        # Reduce stock
        if it.get('product_id'):
            db.execute("""
                UPDATE products SET stock_quantity = stock_quantity - ?
                WHERE id = ? AND track_stock = 1
            """, (qty, it['product_id']))
            db.execute("""
                INSERT INTO stock_movements (product_id, movement_type, quantity,
                                             reference_type, reference_id, user_id, created_at)
                VALUES (?, 'sale', ?, 'sale', ?, ?, ?)
            """, (it['product_id'], -qty, sale_id, user_id, now))

    db.execute("""
        INSERT INTO payments (sale_id, method, amount, paid_at)
        VALUES (?, ?, ?, ?)
    """, (sale_id, data.get('payment_method', 'cash'), paid, now))

    if data.get('customer_id'):
        db.execute("""
            UPDATE customers SET total_spent = total_spent + ?,
                                 visits = visits + 1,
                                 last_visit = ?
            WHERE id = ?
        """, (total, now, data['customer_id']))

    db.commit()

    sale = dict(db.execute('SELECT * FROM sales WHERE id = ?', (sale_id,)).fetchone())
    sale_items = [dict(r) for r in db.execute(
        'SELECT * FROM sale_items WHERE sale_id = ?', (sale_id,)).fetchall()]
    return jsonify({'success': True, 'sale': sale, 'items': sale_items})


@bp.route('/sales')
def list_sales():
    err = _require_login()
    if err:
        return err
    db = get_db()
    date_from = request.args.get('from')
    date_to = request.args.get('to')
    sql = """SELECT s.*, c.name as customer_name, u.username as user_name
             FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
             LEFT JOIN users u ON s.user_id = u.id WHERE 1=1"""
    params = []
    if date_from:
        sql += ' AND s.sale_date >= ?'
        params.append(date_from)
    if date_to:
        sql += ' AND s.sale_date <= ?'
        params.append(date_to + 'T23:59:59')
    sql += ' ORDER BY s.sale_date DESC LIMIT 500'
    rows = db.execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/sale/<int:sale_id>')
def get_sale(sale_id):
    err = _require_login()
    if err:
        return err
    db = get_db()
    sale = db.execute("""
        SELECT s.*, c.name as customer_name, c.phone as customer_phone, u.username as user_name
        FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
        LEFT JOIN users u ON s.user_id = u.id WHERE s.id = ?
    """, (sale_id,)).fetchone()
    if not sale:
        return jsonify({'error': 'Not found'}), 404
    items = db.execute('SELECT * FROM sale_items WHERE sale_id = ?', (sale_id,)).fetchall()
    payments = db.execute('SELECT * FROM payments WHERE sale_id = ?', (sale_id,)).fetchall()
    return jsonify({
        'sale': dict(sale),
        'items': [dict(i) for i in items],
        'payments': [dict(p) for p in payments]
    })


@bp.route('/dashboard-stats')
def dashboard_stats():
    err = _require_login()
    if err:
        return err
    db = get_db()
    today = datetime.now().strftime('%Y-%m-%d')

    today_sales = db.execute("""
        SELECT COALESCE(SUM(total), 0) as total, COUNT(*) as count
        FROM sales WHERE sale_date LIKE ? AND status = 'completed'
    """, (f'{today}%',)).fetchone()

    month_start = datetime.now().strftime('%Y-%m-01')
    month_sales = db.execute("""
        SELECT COALESCE(SUM(total), 0) as total, COUNT(*) as count
        FROM sales WHERE sale_date >= ? AND status = 'completed'
    """, (month_start,)).fetchone()

    products_count = db.execute(
        'SELECT COUNT(*) c FROM products WHERE active = 1').fetchone()['c']
    customers_count = db.execute('SELECT COUNT(*) c FROM customers').fetchone()['c']

    low_stock = db.execute("""
        SELECT id, name, stock_quantity, low_stock_threshold FROM products
        WHERE active = 1 AND track_stock = 1 AND stock_quantity <= low_stock_threshold
        ORDER BY stock_quantity ASC LIMIT 10
    """).fetchall()

    recent_sales = db.execute("""
        SELECT s.*, c.name as customer_name FROM sales s
        LEFT JOIN customers c ON s.customer_id = c.id
        WHERE s.status = 'completed' ORDER BY s.created_at DESC LIMIT 8
    """).fetchall()

    # 7-day trend
    trend = db.execute("""
        SELECT DATE(sale_date) as d, COALESCE(SUM(total),0) as total, COUNT(*) as count
        FROM sales WHERE sale_date >= DATE('now', '-6 days') AND status = 'completed'
        GROUP BY DATE(sale_date) ORDER BY d
    """).fetchall()

    top_products = db.execute("""
        SELECT si.product_name as name, SUM(si.quantity) as qty, SUM(si.line_total) as revenue
        FROM sale_items si JOIN sales s ON si.sale_id = s.id
        WHERE s.sale_date >= DATE('now', '-30 days') AND s.status = 'completed'
        GROUP BY si.product_name ORDER BY revenue DESC LIMIT 5
    """).fetchall()

    return jsonify({
        'today': {'total': today_sales['total'], 'count': today_sales['count']},
        'month': {'total': month_sales['total'], 'count': month_sales['count']},
        'products_count': products_count,
        'customers_count': customers_count,
        'low_stock': [dict(r) for r in low_stock],
        'recent_sales': [dict(r) for r in recent_sales],
        'trend': [dict(r) for r in trend],
        'top_products': [dict(r) for r in top_products],
    })
