/* Hotel rooms */
let SYM = '$';
let allRooms = [];

(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    await loadStats();
    await loadRooms();
})();

async function loadStats() {
    const s = await api('/api/hotel/dashboard');
    if (!s) return;
    document.getElementById('hotelStats').innerHTML = `
        <div class="stat-card"><div class="stat-icon" style="background:#10b981"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21V7l9-4 9 4v14"/></svg></div><div class="stat-body"><div class="stat-label">Total Rooms</div><div class="stat-value">${s.total_rooms}</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#ef4444"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 00-4-4H9a4 4 0 00-4 4v2"/></svg></div><div class="stat-body"><div class="stat-label">Occupied</div><div class="stat-value">${s.occupied}</div><div class="stat-sub">${s.occupancy_pct}% occupancy</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#10b981"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg></div><div class="stat-body"><div class="stat-label">Available</div><div class="stat-value">${s.available}</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#0ea5e9"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M3 7h18M3 3h18M5 7v14M19 7v14"/></svg></div><div class="stat-body"><div class="stat-label">Today</div><div class="stat-value">${s.today_checkins} ↓ ${s.today_checkouts} ↑</div><div class="stat-sub">in / out</div></div></div>
    `;
}

async function loadRooms() {
    allRooms = await api('/api/hotel/rooms') || [];
    const grid = document.getElementById('roomsGrid');
    if (!allRooms.length) { grid.innerHTML = '<div class="empty-state-small">No rooms yet. Click "Add Room".</div>'; return; }
    grid.innerHTML = allRooms.map(r => {
        const statusClass = r.is_occupied ? 'occupied' : (r.status === 'maintenance' ? 'maintenance' : 'available');
        const statusText = r.is_occupied ? 'Occupied' : (r.status || 'Available');
        return `
        <div class="room-card ${statusClass}" onclick="openRoomModal(${r.id})">
            <div class="room-no">${escapeHtml(r.room_number)}</div>
            <div class="room-type">${escapeHtml(r.room_type)} • Cap: ${r.capacity}</div>
            <div class="room-status">${statusText}</div>
            <div class="room-rate">${fmtMoney(r.rate_per_night, SYM)} / night</div>
        </div>`;
    }).join('');
}

function openRoomModal(id) {
    document.getElementById('room_delete').style.display = id ? '' : 'none';
    document.getElementById('roomModalTitle').textContent = id ? 'Edit Room' : 'New Room';
    if (id) {
        const r = allRooms.find(x => x.id === id);
        if (!r) return;
        document.getElementById('room_id').value = r.id;
        document.getElementById('room_number').value = r.room_number;
        document.getElementById('room_type').value = r.room_type;
        document.getElementById('room_floor').value = r.floor || '';
        document.getElementById('room_capacity').value = r.capacity || 2;
        document.getElementById('room_rate').value = r.rate_per_night || 0;
        document.getElementById('room_status').value = r.status || 'available';
        document.getElementById('room_amenities').value = r.amenities || '';
        document.getElementById('room_description').value = r.description || '';
    } else {
        ['room_id','room_number','room_floor','room_amenities','room_description']
            .forEach(f => document.getElementById(f).value = '');
        document.getElementById('room_capacity').value = 2;
        document.getElementById('room_rate').value = 0;
        document.getElementById('room_status').value = 'available';
    }
    openModal('roomModal');
}

function closeRoomModal() { closeModal('roomModal'); }

async function saveRoom() {
    const id = document.getElementById('room_id').value;
    const payload = {
        room_number: document.getElementById('room_number').value.trim(),
        room_type: document.getElementById('room_type').value,
        floor: document.getElementById('room_floor').value || null,
        capacity: parseInt(document.getElementById('room_capacity').value || 2),
        rate_per_night: parseFloat(document.getElementById('room_rate').value || 0),
        status: document.getElementById('room_status').value,
        amenities: document.getElementById('room_amenities').value || null,
        description: document.getElementById('room_description').value || null,
    };
    if (!payload.room_number) return toast('Room number required', 'error');
    const r = id
        ? await api('/api/hotel/rooms/' + id, {method: 'PUT', body: payload})
        : await api('/api/hotel/rooms', {method: 'POST', body: payload});
    if (r && r.success) { toast('Saved', 'success'); closeRoomModal(); loadRooms(); loadStats(); }
}

async function deleteRoom() {
    const id = document.getElementById('room_id').value;
    if (!confirm('Delete this room?')) return;
    const r = await api('/api/hotel/rooms/' + id, {method: 'DELETE'});
    if (r && r.success) { toast('Deleted', 'success'); closeRoomModal(); loadRooms(); }
}

window.openRoomModal = openRoomModal;
window.closeRoomModal = closeRoomModal;
window.saveRoom = saveRoom;
window.deleteRoom = deleteRoom;
