/* Reports page */
let SYM = '$';

(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    const today = new Date().toISOString().slice(0, 10);
    const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    document.getElementById('rptFrom').value = monthAgo;
    document.getElementById('rptTo').value = today;
    loadReport();
})();

async function loadReport() {
    const from = document.getElementById('rptFrom').value;
    const to = document.getElementById('rptTo').value;
    const data = await api(`/api/reports/sales-summary?from=${from}&to=${to}`);
    if (!data) return;

    const s = data.summary;
    document.getElementById('rptStats').innerHTML = `
        <div class="stat-card"><div class="stat-icon" style="background:#10b981"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 100 7h5a3.5 3.5 0 110 7H6"/></svg></div><div class="stat-body"><div class="stat-label">Revenue</div><div class="stat-value">${fmtMoney(s.total, SYM)}</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#6366f1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/></svg></div><div class="stat-body"><div class="stat-label">Transactions</div><div class="stat-value">${s.count}</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#f59e0b"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div><div class="stat-body"><div class="stat-label">Avg Sale</div><div class="stat-value">${fmtMoney(s.avg_sale, SYM)}</div></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:#ec4899"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8L12 3 3 8v8l9 5 9-5V8z"/></svg></div><div class="stat-body"><div class="stat-label">Tax Collected</div><div class="stat-value">${fmtMoney(s.tax, SYM)}</div></div></div>
    `;

    const trend = (data.daily || []).map(r => ({label: r.d.slice(5), value: r.total}));
    drawLineChart(document.getElementById('dailyChart'), trend);

    const pb = document.getElementById('paymentBreakdown');
    pb.innerHTML = (data.by_payment || []).map(p => `
        <div class="list-row"><div class="info"><div class="name">${escapeHtml(p.payment_method)}</div><div class="meta">${p.count} sales</div></div><div class="amount">${fmtMoney(p.total, SYM)}</div></div>
    `).join('') || '<div class="empty-state-small">No data</div>';

    const tp = document.getElementById('rptTopProducts');
    tp.innerHTML = (data.top_products || []).map(p => `
        <div class="list-row"><div class="info"><div class="name">${escapeHtml(p.product_name)}</div><div class="meta">${p.qty} sold</div></div><div class="amount">${fmtMoney(p.revenue, SYM)}</div></div>
    `).join('') || '<div class="empty-state-small">No sales yet</div>';

    const bu = document.getElementById('rptByUser');
    bu.innerHTML = (data.by_user || []).map(u => `
        <div class="list-row"><div class="info"><div class="name">${escapeHtml(u.username)}</div><div class="meta">${u.count} sales</div></div><div class="amount">${fmtMoney(u.total, SYM)}</div></div>
    `).join('') || '<div class="empty-state-small">No data</div>';
}

window.loadReport = loadReport;
