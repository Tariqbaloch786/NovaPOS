/* Suppliers page */
let allSuppliers = [];
(async function init() { load(); })();

async function load() {
    allSuppliers = await api('/api/suppliers') || [];
    const tb = document.getElementById('supplierTable');
    if (!allSuppliers.length) { tb.innerHTML = '<tr><td colspan="5" class="empty">No suppliers yet.</td></tr>'; return; }
    tb.innerHTML = allSuppliers.map(s => `
        <tr onclick="openSupplierModal(${s.id})" style="cursor:pointer">
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>${escapeHtml(s.contact_person || '')}</td>
            <td>${escapeHtml(s.phone || '')}</td>
            <td>${escapeHtml(s.email || '')}</td>
            <td><button class="btn-icon" onclick="event.stopPropagation();openSupplierModal(${s.id})">✏️</button></td>
        </tr>`).join('');
}

function openSupplierModal(id) {
    document.getElementById('sup_delete').style.display = id ? '' : 'none';
    document.getElementById('supModalTitle').textContent = id ? 'Edit Supplier' : 'New Supplier';
    if (id) {
        const s = allSuppliers.find(x => x.id === id);
        if (!s) return;
        document.getElementById('sup_id').value = s.id;
        document.getElementById('sup_name').value = s.name || '';
        document.getElementById('sup_contact').value = s.contact_person || '';
        document.getElementById('sup_phone').value = s.phone || '';
        document.getElementById('sup_email').value = s.email || '';
        document.getElementById('sup_address').value = s.address || '';
        document.getElementById('sup_notes').value = s.notes || '';
    } else {
        ['sup_id','sup_name','sup_contact','sup_phone','sup_email','sup_address','sup_notes']
            .forEach(f => document.getElementById(f).value = '');
    }
    openModal('supplierModal');
}
function closeSupplierModal() { closeModal('supplierModal'); }

async function saveSupplier() {
    const id = document.getElementById('sup_id').value;
    const payload = {
        name: document.getElementById('sup_name').value.trim(),
        contact_person: document.getElementById('sup_contact').value.trim() || null,
        phone: document.getElementById('sup_phone').value.trim() || null,
        email: document.getElementById('sup_email').value.trim() || null,
        address: document.getElementById('sup_address').value || null,
        notes: document.getElementById('sup_notes').value || null,
    };
    if (!payload.name) return toast('Name required', 'error');
    const r = id
        ? await api('/api/suppliers/' + id, {method: 'PUT', body: payload})
        : await api('/api/suppliers', {method: 'POST', body: payload});
    if (r && r.success) { toast('Saved', 'success'); closeSupplierModal(); load(); }
}
async function deleteSupplier() {
    const id = document.getElementById('sup_id').value;
    if (!confirm('Delete this supplier?')) return;
    const r = await api('/api/suppliers/' + id, {method: 'DELETE'});
    if (r && r.success) { toast('Deleted', 'success'); closeSupplierModal(); load(); }
}
window.openSupplierModal = openSupplierModal;
window.closeSupplierModal = closeSupplierModal;
window.saveSupplier = saveSupplier;
window.deleteSupplier = deleteSupplier;
