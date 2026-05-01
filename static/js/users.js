/* Users page */
let allUsers = [];
(async function init() { load(); })();

async function load() {
    allUsers = await api('/api/admin/users') || [];
    const tb = document.getElementById('userTable');
    if (!allUsers.length) { tb.innerHTML = '<tr><td colspan="7" class="empty">No users.</td></tr>'; return; }
    tb.innerHTML = allUsers.map(u => `
        <tr onclick="openUserModal(${u.id})" style="cursor:pointer">
            <td><strong>${escapeHtml(u.username)}</strong></td>
            <td>${escapeHtml(u.full_name || '')}</td>
            <td><span class="badge badge-info">${escapeHtml(u.role)}</span></td>
            <td>${escapeHtml(u.email || '')}</td>
            <td>${u.last_login ? fmtDate(u.last_login) : 'Never'}</td>
            <td>${u.active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-muted">Inactive</span>'}</td>
            <td><button class="btn-icon" onclick="event.stopPropagation();openUserModal(${u.id})">✏️</button></td>
        </tr>`).join('');
}

function openUserModal(id) {
    document.getElementById('usr_delete').style.display = id ? '' : 'none';
    document.getElementById('userModalTitle').textContent = id ? 'Edit User' : 'New User';
    document.getElementById('passwordLabel').textContent = id ? 'New password (leave blank to keep current)' : 'Password * (min 4 chars)';
    document.getElementById('usr_password').required = !id;
    if (id) {
        const u = allUsers.find(x => x.id === id);
        if (!u) return;
        document.getElementById('usr_id').value = u.id;
        document.getElementById('usr_username').value = u.username;
        document.getElementById('usr_username').disabled = true;
        document.getElementById('usr_full_name').value = u.full_name || '';
        document.getElementById('usr_email').value = u.email || '';
        document.getElementById('usr_phone').value = u.phone || '';
        document.getElementById('usr_role').value = u.role;
        document.getElementById('usr_active').value = u.active ? '1' : '0';
        document.getElementById('usr_password').value = '';
    } else {
        ['usr_id','usr_username','usr_full_name','usr_email','usr_phone','usr_password']
            .forEach(f => document.getElementById(f).value = '');
        document.getElementById('usr_username').disabled = false;
        document.getElementById('usr_role').value = 'cashier';
        document.getElementById('usr_active').value = '1';
    }
    openModal('userModal');
}

function closeUserModal() { closeModal('userModal'); }

async function saveUser() {
    const id = document.getElementById('usr_id').value;
    const payload = {
        username: document.getElementById('usr_username').value.trim(),
        full_name: document.getElementById('usr_full_name').value,
        email: document.getElementById('usr_email').value || null,
        phone: document.getElementById('usr_phone').value || null,
        role: document.getElementById('usr_role').value,
        active: document.getElementById('usr_active').value === '1',
    };
    const password = document.getElementById('usr_password').value;
    if (password) payload.password = password;
    if (!id && !password) return toast('Password required for new user', 'error');

    const r = id
        ? await api('/api/admin/users/' + id, {method: 'PUT', body: payload})
        : await api('/api/admin/users', {method: 'POST', body: payload});
    if (r && r.success) { toast('Saved', 'success'); closeUserModal(); load(); }
    else toast((r && r.error) || 'Save failed', 'error');
}

async function deleteUser() {
    const id = document.getElementById('usr_id').value;
    if (!confirm('Deactivate this user?')) return;
    const r = await api('/api/admin/users/' + id, {method: 'DELETE'});
    if (r && r.success) { toast('Deactivated', 'success'); closeUserModal(); load(); }
}

window.openUserModal = openUserModal;
window.closeUserModal = closeUserModal;
window.saveUser = saveUser;
window.deleteUser = deleteUser;
