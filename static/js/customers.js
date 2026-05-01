/* Customers page */
let SYM = '$';
let allCustomers = [];

(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    document.getElementById('custSearch').addEventListener('input', debounce(load, 300));
    load();
})();

function debounce(fn, w) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), w); }; }

async function load() {
    const q = document.getElementById('custSearch').value.trim();
    allCustomers = await api('/api/customers' + (q ? '?q=' + encodeURIComponent(q) : '')) || [];
    const tb = document.getElementById('customerTable');
    if (!allCustomers.length) {
        tb.innerHTML = '<tr><td colspan="6" class="empty">No customers yet.</td></tr>';
        return;
    }
    tb.innerHTML = allCustomers.map(c => `
        <tr onclick="openCustomerModal(${c.id})" style="cursor:pointer">
            <td><strong>${escapeHtml(c.name)}</strong></td>
            <td>${escapeHtml(c.phone || '')}</td>
            <td>${escapeHtml(c.email || '')}</td>
            <td class="num">${c.visits || 0}</td>
            <td class="num">${fmtMoney(c.total_spent || 0, SYM)}</td>
            <td><button class="btn-icon" onclick="event.stopPropagation();openCustomerModal(${c.id})">✏️</button></td>
        </tr>`).join('');
}

function openCustomerModal(id) {
    document.getElementById('cust_delete').style.display = id ? '' : 'none';
    document.getElementById('custModalTitle').textContent = id ? 'Edit Customer' : 'New Customer';
    if (id) {
        const c = allCustomers.find(x => x.id === id);
        if (!c) return;
        document.getElementById('cust_id').value = c.id;
        document.getElementById('cust_name').value = c.name || '';
        document.getElementById('cust_phone').value = c.phone || '';
        document.getElementById('cust_email').value = c.email || '';
        document.getElementById('cust_city').value = c.city || '';
        document.getElementById('cust_code').value = c.code || '';
        document.getElementById('cust_address').value = c.address || '';
        document.getElementById('cust_notes').value = c.notes || '';
    } else {
        ['cust_id','cust_name','cust_phone','cust_email','cust_city','cust_code','cust_address','cust_notes']
            .forEach(f => document.getElementById(f).value = '');
    }
    openModal('customerModal');
}
function closeCustomerModal() { closeModal('customerModal'); }

async function saveCustomer() {
    const id = document.getElementById('cust_id').value;
    const payload = {
        name: document.getElementById('cust_name').value.trim(),
        phone: document.getElementById('cust_phone').value.trim() || null,
        email: document.getElementById('cust_email').value.trim() || null,
        city: document.getElementById('cust_city').value.trim() || null,
        code: document.getElementById('cust_code').value.trim() || null,
        address: document.getElementById('cust_address').value || null,
        notes: document.getElementById('cust_notes').value || null,
    };
    if (!payload.name) return toast('Name required', 'error');
    const r = id
        ? await api('/api/customers/' + id, {method: 'PUT', body: payload})
        : await api('/api/customers', {method: 'POST', body: payload});
    if (r && r.success) { toast('Saved', 'success'); closeCustomerModal(); load(); }
    else toast((r && r.error) || 'Save failed', 'error');
}

async function deleteCustomer() {
    const id = document.getElementById('cust_id').value;
    if (!confirm('Delete this customer?')) return;
    const r = await api('/api/customers/' + id, {method: 'DELETE'});
    if (r && r.success) { toast('Deleted', 'success'); closeCustomerModal(); load(); }
}

window.openCustomerModal = openCustomerModal;
window.closeCustomerModal = closeCustomerModal;
window.saveCustomer = saveCustomer;
window.deleteCustomer = deleteCustomer;
