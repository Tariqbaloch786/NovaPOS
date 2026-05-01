/* Dashboard logic */

(async function init() {
    const cfg = await api('/api/config');
    const sym = (cfg && cfg.currency_symbol) || '$';
    window.SHOP_CFG = window.SHOP_CFG || {currency: sym};

    const data = await api('/api/pos/dashboard-stats');
    if (!data) return;

    document.getElementById('todayTotal').textContent = fmtMoney(data.today.total, sym);
    document.getElementById('todayCount').textContent = `${data.today.count} transactions`;
    document.getElementById('monthTotal').textContent = fmtMoney(data.month.total, sym);
    document.getElementById('monthCount').textContent = `${data.month.count} transactions`;
    document.getElementById('productsCount').textContent = data.products_count;
    document.getElementById('customersCount').textContent = data.customers_count;

    // Trend chart
    const trendData = (data.trend || []).map(r => ({label: r.d.slice(5), value: r.total}));
    // Pad to 7 days
    while (trendData.length < 7) trendData.unshift({label: '', value: 0});
    drawLineChart(document.getElementById('trendChart'), trendData);

    // Top products
    const tp = document.getElementById('topProducts');
    if (!data.top_products.length) {
        tp.innerHTML = '<div class="empty-state-small">No sales yet</div>';
    } else {
        tp.innerHTML = data.top_products.map(p => `
            <div class="list-row">
                <div class="info">
                    <div class="name">${escapeHtml(p.name)}</div>
                    <div class="meta">${p.qty} sold</div>
                </div>
                <div class="amount">${fmtMoney(p.revenue, sym)}</div>
            </div>
        `).join('');
    }

    // Recent sales
    const rs = document.getElementById('recentSales');
    if (!data.recent_sales.length) {
        rs.innerHTML = '<div class="empty-state-small">No sales yet</div>';
    } else {
        rs.innerHTML = data.recent_sales.map(s => `
            <div class="list-row">
                <div class="info">
                    <div class="name">${escapeHtml(s.invoice_no)}</div>
                    <div class="meta">${escapeHtml(s.customer_name || 'Walk-in')} • ${fmtDate(s.created_at)}</div>
                </div>
                <div class="amount">${fmtMoney(s.total, sym)}</div>
            </div>
        `).join('');
    }

    // Low stock
    const ls = document.getElementById('lowStock');
    if (!data.low_stock.length) {
        ls.innerHTML = '<div class="empty-state-small">All stock levels are healthy ✓</div>';
    } else {
        ls.innerHTML = data.low_stock.map(p => `
            <div class="list-row">
                <div class="info">
                    <div class="name">${escapeHtml(p.name)}</div>
                    <div class="meta">Threshold: ${p.low_stock_threshold}</div>
                </div>
                <span class="badge badge-warning">${p.stock_quantity} left</span>
            </div>
        `).join('');
    }
})();
