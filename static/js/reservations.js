/* Reservations page */
let SYM = '$';
let allReservations = [];
let allRooms = [];
let currentStatus = '';

(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    allRooms = await api('/api/hotel/rooms') || [];
    document.querySelectorAll('.filter-tab').forEach(t => {
        t.addEventListener('click', () => {
            document.querySelectorAll('.filter-tab').forEach(x => x.classList.remove('active'));
            t.classList.add('active');
            currentStatus = t.dataset.status;
            load();
        });
    });
    populateRoomSelect();
    load();
})();

function populateRoomSelect() {
    const sel = document.getElementById('res_room');
    sel.innerHTML = allRooms.map(r => `<option value="${r.id}" data-rate="${r.rate_per_night}">${escapeHtml(r.room_number)} • ${escapeHtml(r.room_type)} • ${fmtMoney(r.rate_per_night, SYM)}/n</option>`).join('');
}

function updateRate() {
    const sel = document.getElementById('res_room');
    const opt = sel.options[sel.selectedIndex];
    if (opt) document.getElementById('res_rate').value = opt.dataset.rate;
}

async function load() {
    let url = '/api/hotel/reservations';
    if (currentStatus) url += '?status=' + currentStatus;
    allReservations = await api(url) || [];
    const tb = document.getElementById('reservationTable');
    if (!allReservations.length) { tb.innerHTML = '<tr><td colspan="8" class="empty">No reservations.</td></tr>'; return; }
    tb.innerHTML = allReservations.map(r => `
        <tr onclick="openResDetail(${r.id})" style="cursor:pointer">
            <td><strong>${escapeHtml(r.booking_no)}</strong></td>
            <td>${escapeHtml(r.guest_name)}<div class="meta" style="font-size:11px;color:var(--text-muted)">${escapeHtml(r.guest_phone || '')}</div></td>
            <td>${escapeHtml(r.room_number)} <span class="muted">${escapeHtml(r.room_type)}</span></td>
            <td>${fmtDateOnly(r.check_in)}</td>
            <td>${fmtDateOnly(r.check_out)}</td>
            <td><span class="badge ${badgeFor(r.status)}">${escapeHtml(r.status)}</span></td>
            <td class="num">${fmtMoney(r.total, SYM)}</td>
            <td><button class="btn-icon" onclick="event.stopPropagation();openResDetail(${r.id})">👁️</button></td>
        </tr>`).join('');
}

function badgeFor(status) {
    if (status === 'booked') return 'badge-info';
    if (status === 'checked_in') return 'badge-success';
    if (status === 'checked_out') return 'badge-muted';
    if (status === 'cancelled') return 'badge-danger';
    return 'badge-muted';
}

function openReservationModal() {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    const fmt = d => d.toISOString().slice(0, 16);
    document.getElementById('res_check_in').value = fmt(now);
    document.getElementById('res_check_out').value = fmt(tomorrow);
    populateRoomSelect();
    updateRate();
    ['res_guest_name','res_guest_phone','res_guest_email','res_id_proof','res_notes']
        .forEach(f => document.getElementById(f).value = '');
    document.getElementById('res_adults').value = 1;
    document.getElementById('res_children').value = 0;
    document.getElementById('res_discount').value = 0;
    document.getElementById('res_paid').value = 0;
    openModal('reservationModal');
}

function closeReservationModal() { closeModal('reservationModal'); }

async function saveReservation() {
    const payload = {
        guest_name: document.getElementById('res_guest_name').value.trim(),
        guest_phone: document.getElementById('res_guest_phone').value.trim() || null,
        guest_email: document.getElementById('res_guest_email').value.trim() || null,
        guest_id_proof: document.getElementById('res_id_proof').value.trim() || null,
        room_id: parseInt(document.getElementById('res_room').value),
        check_in: document.getElementById('res_check_in').value,
        check_out: document.getElementById('res_check_out').value,
        adults: parseInt(document.getElementById('res_adults').value || 1),
        children: parseInt(document.getElementById('res_children').value || 0),
        rate_per_night: parseFloat(document.getElementById('res_rate').value || 0),
        discount: parseFloat(document.getElementById('res_discount').value || 0),
        tax_rate: parseFloat(document.getElementById('res_tax_rate').value || 0),
        paid: parseFloat(document.getElementById('res_paid').value || 0),
        notes: document.getElementById('res_notes').value || null,
    };
    if (!payload.guest_name) return toast('Guest name required', 'error');
    const r = await api('/api/hotel/reservations', {method: 'POST', body: payload});
    if (r && r.success) { toast(`Booking ${r.booking_no} created`, 'success'); closeReservationModal(); load(); }
    else toast((r && r.error) || 'Failed', 'error');
}

async function openResDetail(id) {
    const data = await api('/api/hotel/reservations/' + id);
    if (!data) return;
    const r = data.reservation;
    const balance = (r.total - r.paid).toFixed(2);
    const html = `
        <div class="modal-header"><h3>Booking ${escapeHtml(r.booking_no)}</h3><button class="btn-icon" onclick="closeResDetail()">×</button></div>
        <div class="modal-body">
            <div class="grid-2">
                <div><label class="muted">Guest</label><div><strong>${escapeHtml(r.guest_name)}</strong></div><div class="muted">${escapeHtml(r.guest_phone || '')}</div></div>
                <div><label class="muted">Room</label><div><strong>${escapeHtml(r.room_number)}</strong> ${escapeHtml(r.room_type)}</div></div>
                <div><label class="muted">Check-in</label><div>${fmtDate(r.check_in)}</div></div>
                <div><label class="muted">Check-out</label><div>${fmtDate(r.check_out)}</div></div>
                <div><label class="muted">Nights</label><div>${r.nights}</div></div>
                <div><label class="muted">Status</label><div><span class="badge ${badgeFor(r.status)}">${escapeHtml(r.status)}</span></div></div>
                <div><label class="muted">Rate / night</label><div>${fmtMoney(r.rate_per_night, SYM)}</div></div>
                <div><label class="muted">Extras</label><div>${fmtMoney(r.extra_charges, SYM)}</div></div>
                <div><label class="muted">Discount</label><div>${fmtMoney(r.discount, SYM)}</div></div>
                <div><label class="muted">Tax</label><div>${fmtMoney(r.tax, SYM)}</div></div>
                <div><label class="muted">Total</label><div><strong>${fmtMoney(r.total, SYM)}</strong></div></div>
                <div><label class="muted">Paid</label><div>${fmtMoney(r.paid, SYM)}</div></div>
                <div><label class="muted">Balance Due</label><div><strong style="color:var(--accent)">${fmtMoney(balance, SYM)}</strong></div></div>
            </div>
        </div>
        <div class="modal-footer">
            ${r.status === 'booked' ? `<button class="btn btn-success" onclick="checkInRes(${r.id})">Check-in</button>` : ''}
            ${r.status === 'checked_in' ? `<button class="btn btn-primary" onclick="checkOutRes(${r.id}, ${balance})">Check-out</button>` : ''}
            ${r.status === 'booked' ? `<button class="btn btn-danger" onclick="cancelRes(${r.id})">Cancel</button>` : ''}
            <button class="btn btn-ghost" onclick="closeResDetail()">Close</button>
        </div>`;
    document.getElementById('resDetailContent').innerHTML = html;
    openModal('resDetailModal');
}

function closeResDetail() { closeModal('resDetailModal'); }

async function checkInRes(id) {
    if (!confirm('Check in this guest?')) return;
    const r = await api(`/api/hotel/reservations/${id}/check-in`, {method: 'POST'});
    if (r && r.success) { toast('Checked in', 'success'); closeResDetail(); load(); }
}
async function checkOutRes(id, balance) {
    const paid = prompt(`Balance due: ${balance}\nAmount being paid now (or 0 if already paid):`, balance);
    if (paid === null) return;
    const r = await api(`/api/hotel/reservations/${id}/check-out`, {method: 'POST', body: {paid: parseFloat(paid) || 0}});
    if (r && r.success) { toast('Checked out', 'success'); closeResDetail(); load(); }
}
async function cancelRes(id) {
    if (!confirm('Cancel this booking?')) return;
    const r = await api(`/api/hotel/reservations/${id}/cancel`, {method: 'POST'});
    if (r && r.success) { toast('Cancelled', 'success'); closeResDetail(); load(); }
}

window.openReservationModal = openReservationModal;
window.closeReservationModal = closeReservationModal;
window.saveReservation = saveReservation;
window.openResDetail = openResDetail;
window.closeResDetail = closeResDetail;
window.checkInRes = checkInRes;
window.checkOutRes = checkOutRes;
window.cancelRes = cancelRes;
window.updateRate = updateRate;
