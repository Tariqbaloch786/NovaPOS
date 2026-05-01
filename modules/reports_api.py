"""Reports & analytics API."""
from datetime import datetime, timedelta
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('reports_api', __name__, url_prefix='/api/reports')


def _check():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return None


@bp.route('/sales-summary')
def sales_summary():
    err = _check()
    if err:
        return err
    db = get_db()
    date_from = request.args.get('from') or (datetime.now() - timedelta(days=30)).strftime('%Y-%m-%d')
    date_to = request.args.get('to') or datetime.now().strftime('%Y-%m-%d')

    summary = db.execute("""
        SELECT COUNT(*) as count,
               COALESCE(SUM(total),0) as total,
               COALESCE(SUM(subtotal),0) as subtotal,
               COALESCE(SUM(tax_amount),0) as tax,
               COALESCE(SUM(discount_amount),0) as discount,
               COALESCE(AVG(total),0) as avg_sale
        FROM sales WHERE status='completed' AND DATE(sale_date) BETWEEN ? AND ?
    """, (date_from, date_to)).fetchone()

    daily = db.execute("""
        SELECT DATE(sale_date) as d, SUM(total) as total, COUNT(*) as count
        FROM sales WHERE status='completed' AND DATE(sale_date) BETWEEN ? AND ?
        GROUP BY DATE(sale_date) ORDER BY d
    """, (date_from, date_to)).fetchall()

    by_payment = db.execute("""
        SELECT payment_method, SUM(total) as total, COUNT(*) as count
        FROM sales WHERE status='completed' AND DATE(sale_date) BETWEEN ? AND ?
        GROUP BY payment_method
    """, (date_from, date_to)).fetchall()

    top_products = db.execute("""
        SELECT si.product_name, SUM(si.quantity) as qty, SUM(si.line_total) as revenue
        FROM sale_items si JOIN sales s ON si.sale_id = s.id
        WHERE s.status='completed' AND DATE(s.sale_date) BETWEEN ? AND ?
        GROUP BY si.product_name ORDER BY revenue DESC LIMIT 20
    """, (date_from, date_to)).fetchall()

    by_user = db.execute("""
        SELECT u.username, COUNT(s.id) as count, SUM(s.total) as total
        FROM sales s JOIN users u ON s.user_id = u.id
        WHERE s.status='completed' AND DATE(s.sale_date) BETWEEN ? AND ?
        GROUP BY u.id ORDER BY total DESC
    """, (date_from, date_to)).fetchall()

    return jsonify({
        'summary': dict(summary),
        'daily': [dict(r) for r in daily],
        'by_payment': [dict(r) for r in by_payment],
        'top_products': [dict(r) for r in top_products],
        'by_user': [dict(r) for r in by_user],
        'from': date_from, 'to': date_to,
    })


@bp.route('/inventory-report')
def inventory_report():
    err = _check()
    if err:
        return err
    db = get_db()
    products = db.execute("""
        SELECT p.*, c.name as category_name,
               (p.stock_quantity * p.cost_price) as stock_value
        FROM products p LEFT JOIN categories c ON p.category_id=c.id
        WHERE p.active=1 ORDER BY stock_value DESC
    """).fetchall()
    total_value = sum(r['stock_value'] or 0 for r in products)
    return jsonify({
        'products': [dict(r) for r in products],
        'total_stock_value': total_value,
        'product_count': len(products),
    })
