/* Sales history page */
let SYM = '$';
(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    const today = new Date().toISOString().slice(0, 10);
    const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    document.getElementById('dateFrom').value = monthAgo;
    document.getElementById('dateTo').value = today;
    loadSales();
})();

async function loadSales() {
    const from = document.getElementById('dateFrom').value;
    const to = document.getElementById('dateTo').value;
    const url = `/api/pos/sales?from=${from}&to=${to}`;
    const sales = await api(url) || [];
    const tb = document.getElementById('salesTable');
    if (!sales.length) { tb.innerHTML = '<tr><td colspan="7" class="empty">No sales for this period.</td></tr>'; return; }
    tb.innerHTML = sales.map(s => `
        <tr onclick="openSaleDetail(${s.id})" style="cursor:pointer">
            <td><strong>${escapeHtml(s.invoice_no)}</strong></td>
            <td>${fmtDate(s.created_at)}</td>
            <td>${escapeHtml(s.customer_name || 'Walk-in')}</td>
            <td>${escapeHtml(s.user_name || '')}</td>
            <td><span class="badge badge-info">${escapeHtml(s.payment_method)}</span></td>
            <td class="num"><strong>${fmtMoney(s.total, SYM)}</strong></td>
            <td><button class="btn-icon" onclick="event.stopPropagation();openSaleDetail(${s.id})">👁️</button></td>
        </tr>`).join('');
}

async function openSaleDetail(id) {
    const data = await api('/api/pos/sale/' + id);
    if (!data) return;
    const s = data.sale, items = data.items;
    const cfg = window.SHOP_CFG || await api('/api/config');
    const html = `
        <div class="receipt">
            <div class="receipt-header">
                <h2>${escapeHtml(cfg.shop_name || 'Shop')}</h2>
                ${cfg.address ? `<p>${escapeHtml(cfg.address)}</p>` : ''}
                ${cfg.phone ? `<p>Tel: ${escapeHtml(cfg.phone)}</p>` : ''}
            </div>
            <div class="receipt-info">
                <div><span>Invoice:</span><span>${escapeHtml(s.invoice_no)}</span></div>
                <div><span>Date:</span><span>${fmtDate(s.created_at)}</span></div>
                <div><span>Cashier:</span><span>${escapeHtml(s.user_name || '')}</span></div>
                <div><span>Customer:</span><span>${escapeHtml(s.customer_name || 'Walk-in')}</span></div>
                <div><span>Payment:</span><span>${escapeHtml(s.payment_method)}</span></div>
            </div>
            <div class="receipt-items">
                ${items.map(it => `
                    <div class="receipt-item">
                        <div class="iname">${escapeHtml(it.product_name)}</div>
                        <div class="qp">${it.quantity} × ${fmtMoney(it.unit_price, SYM)}</div>
                        <div>${fmtMoney(it.line_total, SYM)}</div>
                    </div>`).join('')}
            </div>
            <div class="receipt-totals">
                <div class="row"><span>Subtotal</span><span>${fmtMoney(s.subtotal, SYM)}</span></div>
                ${s.discount_amount > 0 ? `<div class="row"><span>Discount</span><span>-${fmtMoney(s.discount_amount, SYM)}</span></div>` : ''}
                ${s.tax_amount > 0 ? `<div class="row"><span>Tax</span><span>${fmtMoney(s.tax_amount, SYM)}</span></div>` : ''}
                <div class="row total"><span>TOTAL</span><span>${fmtMoney(s.total, SYM)}</span></div>
                <div class="row"><span>Paid</span><span>${fmtMoney(s.paid_amount, SYM)}</span></div>
            </div>
        </div>`;
    document.getElementById('saleDetailContent').innerHTML = html;
    openModal('saleDetailModal');
}

function closeSaleDetail() { closeModal('saleDetailModal'); }

window.loadSales = loadSales;
window.openSaleDetail = openSaleDetail;
window.closeSaleDetail = closeSaleDetail;
