"""Hotel module: rooms, reservations, check-in/out."""
from datetime import datetime, date
from flask import Blueprint, request, jsonify, session
from .database import get_db

bp = Blueprint('hotel_api', __name__, url_prefix='/api/hotel')


def _check():
    if 'user' not in session:
        return jsonify({'error': 'Unauthorized'}), 401
    return None


def _gen_booking_no(db):
    today = datetime.now().strftime('%Y%m%d')
    c = db.execute("SELECT COUNT(*) c FROM reservations WHERE booking_no LIKE ?",
                   (f'BK-{today}-%',)).fetchone()['c']
    return f"BK-{today}-{c+1:03d}"


# ---------- Rooms ----------

@bp.route('/rooms', methods=['GET'])
def list_rooms():
    err = _check()
    if err:
        return err
    db = get_db()
    rows = db.execute("""
        SELECT r.*,
               (SELECT COUNT(*) FROM reservations
                WHERE room_id = r.id AND status IN ('checked_in','booked')
                AND DATE(check_in) <= DATE('now') AND DATE(check_out) > DATE('now')) as is_occupied
        FROM rooms r WHERE r.active = 1
        ORDER BY r.room_number
    """).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/rooms', methods=['POST'])
def create_room():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    cur = db.execute("""
        INSERT INTO rooms (room_number, room_type, floor, capacity, rate_per_night,
                          description, amenities, status, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'available', 1, ?)
    """, (data['room_number'], data['room_type'], data.get('floor'),
          int(data.get('capacity') or 2), float(data['rate_per_night']),
          data.get('description'), data.get('amenities'),
          datetime.now().isoformat()))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid})


@bp.route('/rooms/<int:rid>', methods=['PUT'])
def update_room(rid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""
        UPDATE rooms SET room_number=?, room_type=?, floor=?, capacity=?,
                         rate_per_night=?, description=?, amenities=?, status=?
        WHERE id=?
    """, (data['room_number'], data['room_type'], data.get('floor'),
          int(data.get('capacity') or 2), float(data['rate_per_night']),
          data.get('description'), data.get('amenities'),
          data.get('status', 'available'), rid))
    db.commit()
    return jsonify({'success': True})


@bp.route('/rooms/<int:rid>', methods=['DELETE'])
def delete_room(rid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute('UPDATE rooms SET active=0 WHERE id=?', (rid,))
    db.commit()
    return jsonify({'success': True})


# ---------- Reservations ----------

@bp.route('/reservations', methods=['GET'])
def list_reservations():
    err = _check()
    if err:
        return err
    db = get_db()
    status = request.args.get('status')
    sql = """SELECT r.*, rm.room_number, rm.room_type FROM reservations r
             JOIN rooms rm ON r.room_id = rm.id WHERE 1=1"""
    params = []
    if status:
        sql += ' AND r.status = ?'
        params.append(status)
    sql += ' ORDER BY r.check_in DESC LIMIT 500'
    rows = db.execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.route('/reservations/<int:rid>', methods=['GET'])
def get_reservation(rid):
    err = _check()
    if err:
        return err
    db = get_db()
    res = db.execute("""SELECT r.*, rm.room_number, rm.room_type FROM reservations r
                        JOIN rooms rm ON r.room_id = rm.id WHERE r.id=?""", (rid,)).fetchone()
    if not res:
        return jsonify({'error': 'Not found'}), 404
    charges = db.execute('SELECT * FROM reservation_charges WHERE reservation_id=?',
                         (rid,)).fetchall()
    return jsonify({'reservation': dict(res), 'charges': [dict(c) for c in charges]})


@bp.route('/reservations', methods=['POST'])
def create_reservation():
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()

    check_in = data['check_in']
    check_out = data['check_out']
    room_id = int(data['room_id'])

    # Conflict check
    conflict = db.execute("""
        SELECT id FROM reservations WHERE room_id=? AND status IN ('booked','checked_in')
        AND NOT (DATE(check_out) <= DATE(?) OR DATE(check_in) >= DATE(?))
    """, (room_id, check_in, check_out)).fetchone()
    if conflict:
        return jsonify({'success': False, 'error': 'Room already booked for these dates'}), 400

    d_in = datetime.fromisoformat(check_in.replace('Z', ''))
    d_out = datetime.fromisoformat(check_out.replace('Z', ''))
    nights = max((d_out.date() - d_in.date()).days, 1)
    rate = float(data['rate_per_night'])
    extra = float(data.get('extra_charges') or 0)
    discount = float(data.get('discount') or 0)
    tax_rate = float(data.get('tax_rate') or 0)
    subtotal = rate * nights + extra
    after_disc = max(subtotal - discount, 0)
    tax = round(after_disc * tax_rate / 100.0, 2)
    total = round(after_disc + tax, 2)

    booking_no = _gen_booking_no(db)
    now = datetime.now().isoformat()
    cur = db.execute("""
        INSERT INTO reservations (booking_no, room_id, customer_id, guest_name,
            guest_phone, guest_email, guest_id_proof, check_in, check_out,
            adults, children, nights, rate_per_night, extra_charges, discount,
            tax, total, paid, status, notes, user_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?)
    """, (booking_no, room_id, data.get('customer_id'),
          data['guest_name'], data.get('guest_phone'), data.get('guest_email'),
          data.get('guest_id_proof'), check_in, check_out,
          int(data.get('adults') or 1), int(data.get('children') or 0),
          nights, rate, extra, discount, tax, total,
          float(data.get('paid') or 0), data.get('notes'),
          session['user']['id'], now))
    db.commit()
    return jsonify({'success': True, 'id': cur.lastrowid, 'booking_no': booking_no, 'total': total})


@bp.route('/reservations/<int:rid>/check-in', methods=['POST'])
def check_in_reservation(rid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute("""UPDATE reservations SET status='checked_in', actual_check_in=?
                  WHERE id=?""", (datetime.now().isoformat(), rid))
    res = db.execute('SELECT room_id FROM reservations WHERE id=?', (rid,)).fetchone()
    if res:
        db.execute("UPDATE rooms SET status='occupied' WHERE id=?", (res['room_id'],))
    db.commit()
    return jsonify({'success': True})


@bp.route('/reservations/<int:rid>/check-out', methods=['POST'])
def check_out_reservation(rid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    paid = float(data.get('paid') or 0)
    if paid > 0:
        db.execute('UPDATE reservations SET paid = paid + ? WHERE id=?', (paid, rid))
    db.execute("""UPDATE reservations SET status='checked_out', actual_check_out=?
                  WHERE id=?""", (datetime.now().isoformat(), rid))
    res = db.execute('SELECT room_id FROM reservations WHERE id=?', (rid,)).fetchone()
    if res:
        db.execute("UPDATE rooms SET status='available' WHERE id=?", (res['room_id'],))
    db.commit()
    return jsonify({'success': True})


@bp.route('/reservations/<int:rid>/cancel', methods=['POST'])
def cancel_reservation(rid):
    err = _check()
    if err:
        return err
    db = get_db()
    db.execute("UPDATE reservations SET status='cancelled' WHERE id=?", (rid,))
    db.commit()
    return jsonify({'success': True})


@bp.route('/reservations/<int:rid>/charge', methods=['POST'])
def add_charge(rid):
    err = _check()
    if err:
        return err
    data = request.get_json() or {}
    db = get_db()
    db.execute("""INSERT INTO reservation_charges (reservation_id, description, amount, charge_date)
                  VALUES (?, ?, ?, ?)""",
               (rid, data['description'], float(data['amount']),
                datetime.now().isoformat()))
    db.execute('UPDATE reservations SET extra_charges = extra_charges + ?, total = total + ? WHERE id=?',
               (float(data['amount']), float(data['amount']), rid))
    db.commit()
    return jsonify({'success': True})


@bp.route('/dashboard')
def hotel_dashboard():
    err = _check()
    if err:
        return err
    db = get_db()
    total_rooms = db.execute('SELECT COUNT(*) c FROM rooms WHERE active=1').fetchone()['c']
    occupied = db.execute("""SELECT COUNT(DISTINCT room_id) c FROM reservations
        WHERE status='checked_in'""").fetchone()['c']
    today_checkins = db.execute("""SELECT COUNT(*) c FROM reservations
        WHERE DATE(check_in)=DATE('now') AND status='booked'""").fetchone()['c']
    today_checkouts = db.execute("""SELECT COUNT(*) c FROM reservations
        WHERE DATE(check_out)=DATE('now') AND status='checked_in'""").fetchone()['c']
    return jsonify({
        'total_rooms': total_rooms,
        'occupied': occupied,
        'available': total_rooms - occupied,
        'occupancy_pct': round(100.0 * occupied / total_rooms, 1) if total_rooms else 0,
        'today_checkins': today_checkins,
        'today_checkouts': today_checkouts,
    })
