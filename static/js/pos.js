/* POS Terminal logic */

const cart = [];
let products = [];
let categories = [];
let currentCategory = 'all';
let currentPaymentMethod = 'cash';
let lastSale = null;

const SYM = (window.SHOP_CFG && window.SHOP_CFG.currency) || '$';
const TAX_RATE = (window.SHOP_CFG && window.SHOP_CFG.tax_rate) || 0;

// ============= Init =============
(async function init() {
    await loadCategories();
    await loadProducts();
    await loadCustomers();

    document.getElementById('productSearch').addEventListener('input', debounce(handleSearch, 200));
    document.getElementById('productSearch').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const q = e.target.value.trim();
            if (q && products.length === 1) {
                addToCart(products[0]);
                e.target.value = '';
                handleSearch();
            } else if (q) {
                // Try barcode exact match
                const match = products.find(p => p.barcode === q);
                if (match) {
                    addToCart(match);
                    e.target.value = '';
                    handleSearch();
                }
            }
        }
    });

    document.querySelectorAll('.pay-method').forEach(b => {
        b.addEventListener('click', () => {
            document.querySelectorAll('.pay-method').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
            currentPaymentMethod = b.dataset.method;
        });
    });

    document.querySelectorAll('.quick-cash button').forEach(b => {
        b.addEventListener('click', () => {
            const amt = b.dataset.amt;
            const input = document.getElementById('paidAmount');
            const total = computeTotal();
            if (amt === 'exact') {
                input.value = total.toFixed(2);
            } else {
                input.value = (parseFloat(input.value || 0) + parseFloat(amt)).toFixed(2);
            }
            updateChange();
        });
    });
    document.getElementById('paidAmount').addEventListener('input', updateChange);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'F2') { e.preventDefault(); document.getElementById('productSearch').focus(); }
        if (e.key === 'F12') { e.preventDefault(); openCheckout(); }
    });
})();

function debounce(fn, wait) {
    let t;
    return function(...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), wait); };
}

// ============= Loaders =============

async function loadCategories() {
    categories = await api('/api/pos/categories') || [];
    const bar = document.getElementById('categoriesBar');
    bar.innerHTML = '<button class="cat-pill active" data-cat="all">All</button>' +
        categories.map(c => `<button class="cat-pill" data-cat="${c.id}" style="border-color:${c.color}">${escapeHtml(c.name)}</button>`).join('');
    bar.querySelectorAll('.cat-pill').forEach(b => {
        b.addEventListener('click', () => {
            bar.querySelectorAll('.cat-pill').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
            currentCategory = b.dataset.cat;
            renderProducts();
        });
    });
}

async function loadProducts() {
    products = await api('/api/pos/products/search') || [];
    renderProducts();
}

async function handleSearch() {
    const q = document.getElementById('productSearch').value.trim();
    products = await api('/api/pos/products/search?q=' + encodeURIComponent(q)) || [];
    renderProducts();
}

function renderProducts() {
    const grid = document.getElementById('productGrid');
    let list = products;
    if (currentCategory !== 'all') {
        list = list.filter(p => String(p.category_id) === String(currentCategory));
    }
    if (!list.length) {
        grid.innerHTML = '<div class="empty-state-small" style="grid-column:1/-1">No products found</div>';
        return;
    }
    grid.innerHTML = list.map(p => {
        const lowStock = p.track_stock && p.stock_quantity <= p.low_stock_threshold;
        const outOfStock = p.track_stock && p.stock_quantity <= 0;
        const catColor = p.category_color || 'var(--accent)';
        return `
        <div class="product-tile ${lowStock ? 'low-stock' : ''} ${outOfStock ? 'out-of-stock' : ''}"
             style="--cat-color:${catColor}" data-id="${p.id}">
            ${p.category_name ? `<div class="cat-tag">${escapeHtml(p.category_name)}</div>` : ''}
            <div class="name">${escapeHtml(p.name)}</div>
            <div class="price">${fmtMoney(p.selling_price, SYM)}</div>
            ${p.track_stock ? `<div class="stock">${p.stock_quantity} ${escapeHtml(p.unit || 'pcs')}</div>` : '<div class="stock">Service</div>'}
        </div>`;
    }).join('');
    grid.querySelectorAll('.product-tile').forEach(tile => {
        tile.addEventListener('click', () => {
            const id = parseInt(tile.dataset.id);
            const p = products.find(x => x.id === id);
            if (p && !tile.classList.contains('out-of-stock')) addToCart(p);
        });
    });
}

async function loadCustomers() {
    const list = await api('/api/customers') || [];
    const sel = document.getElementById('customerSelect');
    sel.innerHTML = '<option value="">Walk-in customer</option>' +
        list.map(c => `<option value="${c.id}">${escapeHtml(c.name)} ${c.phone ? '• ' + escapeHtml(c.phone) : ''}</option>`).join('');
}

// ============= Cart =============

function addToCart(product) {
    const existing = cart.find(it => it.product_id === product.id);
    if (existing) {
        existing.quantity += 1;
    } else {
        cart.push({
            product_id: product.id,
            name: product.name,
            unit_price: parseFloat(product.selling_price),
            quantity: 1,
            tax_rate: parseFloat(product.tax_rate || 0),
        });
    }
    renderCart();
}

function changeQty(idx, delta) {
    cart[idx].quantity = Math.max(0.001, cart[idx].quantity + delta);
    renderCart();
}
function setQty(idx, value) {
    const v = parseFloat(value);
    if (isNaN(v) || v <= 0) { cart.splice(idx, 1); }
    else cart[idx].quantity = v;
    renderCart();
}
function removeItem(idx) {
    cart.splice(idx, 1);
    renderCart();
}
function clearCart() {
    if (cart.length === 0) return;
    if (!confirm('Clear all items?')) return;
    cart.length = 0;
    renderCart();
}

function renderCart() {
    const el = document.getElementById('cartItems');
    if (cart.length === 0) {
        el.innerHTML = `
            <div class="cart-empty">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3">
                    <path d="M9 2L7 7H2l5 4-2 7 7-5 7 5-2-7 5-4h-5l-2-5z"/>
                </svg>
                <p>Cart is empty</p>
                <small>Click products to add them</small>
            </div>`;
    } else {
        el.innerHTML = cart.map((it, idx) => `
            <div class="cart-item">
                <div>
                    <div class="item-name">${escapeHtml(it.name)}</div>
                    <div class="item-price">${fmtMoney(it.unit_price, SYM)} each</div>
                </div>
                <button class="remove-btn" onclick="removeItem(${idx})">×</button>
                <div class="cart-item-row-2">
                    <div class="qty-controls">
                        <button class="qty-btn" onclick="changeQty(${idx}, -1)">−</button>
                        <input class="qty-input" type="number" step="any" min="0" value="${it.quantity}" onchange="setQty(${idx}, this.value)">
                        <button class="qty-btn" onclick="changeQty(${idx}, 1)">+</button>
                    </div>
                    <div class="line-total">${fmtMoney(it.quantity * it.unit_price, SYM)}</div>
                </div>
            </div>
        `).join('');
    }
    updateTotals();
}

function computeSubtotal() {
    return cart.reduce((s, it) => s + (it.quantity * it.unit_price), 0);
}

function computeDiscount(subtotal) {
    const v = parseFloat(document.getElementById('discountInput').value || 0);
    const type = document.getElementById('discountType').value;
    if (type === 'percent') return subtotal * (v / 100);
    return Math.min(v, subtotal);
}

function computeTotal() {
    const sub = computeSubtotal();
    const disc = computeDiscount(sub);
    const afterDisc = Math.max(sub - disc, 0);
    const tax = afterDisc * (TAX_RATE / 100);
    return Math.round((afterDisc + tax) * 100) / 100;
}

function updateTotals() {
    const sub = computeSubtotal();
    const disc = computeDiscount(sub);
    const afterDisc = Math.max(sub - disc, 0);
    const tax = afterDisc * (TAX_RATE / 100);
    const total = afterDisc + tax;
    document.getElementById('subTotal').textContent = fmtMoney(sub, SYM);
    document.getElementById('taxAmt').textContent = fmtMoney(tax, SYM);
    document.getElementById('totalAmt').textContent = fmtMoney(total, SYM);
    document.getElementById('checkoutAmt').textContent = fmtMoney(total, SYM);
    document.getElementById('checkoutBtn').disabled = cart.length === 0;
}

// ============= Checkout =============

function openCheckout() {
    if (cart.length === 0) return;
    const total = computeTotal();
    document.getElementById('payTotal').textContent = fmtMoney(total, SYM);
    document.getElementById('paidAmount').value = total.toFixed(2);
    updateChange();
    openModal('checkoutModal');
    setTimeout(() => document.getElementById('paidAmount').select(), 100);
}
function closeCheckout() { closeModal('checkoutModal'); }

function updateChange() {
    const total = computeTotal();
    const paid = parseFloat(document.getElementById('paidAmount').value || 0);
    const change = Math.max(paid - total, 0);
    document.getElementById('changeAmt').textContent = fmtMoney(change, SYM);
}

async function completeSale() {
    const total = computeTotal();
    const paid = parseFloat(document.getElementById('paidAmount').value || 0);
    if (currentPaymentMethod === 'cash' && paid < total) {
        toast('Paid amount is less than total', 'error');
        return;
    }
    const customerId = document.getElementById('customerSelect').value || null;
    const discountInput = document.getElementById('discountInput');
    const discountType = document.getElementById('discountType').value;

    const payload = {
        items: cart.map(it => ({
            product_id: it.product_id, name: it.name,
            quantity: it.quantity, unit_price: it.unit_price,
            tax_rate: it.tax_rate || 0
        })),
        customer_id: customerId,
        payment_method: currentPaymentMethod,
        paid_amount: paid,
        tax_rate: TAX_RATE,
    };
    if (discountType === 'percent') payload.discount_percent = parseFloat(discountInput.value || 0);
    else payload.discount_amount = parseFloat(discountInput.value || 0);

    const result = await api('/api/pos/checkout', {method: 'POST', body: payload});
    if (result && result.success) {
        lastSale = result;
        closeCheckout();
        showReceipt(result);
        cart.length = 0;
        document.getElementById('discountInput').value = 0;
        renderCart();
        loadProducts();
        toast('Sale completed!', 'success');
    } else {
        toast((result && result.error) || 'Checkout failed', 'error');
    }
}

// ============= Receipt =============

function showReceipt(saleData) {
    const sale = saleData.sale;
    const items = saleData.items;
    const c = window.SHOP_CFG;
    const html = `
        <div class="receipt">
            <div class="receipt-header">
                <h2>${escapeHtml(c.shop_name)}</h2>
                ${c.address ? `<p>${escapeHtml(c.address)}</p>` : ''}
                ${c.phone ? `<p>Tel: ${escapeHtml(c.phone)}</p>` : ''}
            </div>
            <div class="receipt-info">
                <div><span>Invoice:</span><span>${escapeHtml(sale.invoice_no)}</span></div>
                <div><span>Date:</span><span>${fmtDate(sale.created_at)}</span></div>
                <div><span>Payment:</span><span>${escapeHtml(sale.payment_method)}</span></div>
            </div>
            <div class="receipt-items">
                ${items.map(it => `
                    <div class="receipt-item">
                        <div class="iname">${escapeHtml(it.product_name)}</div>
                        <div class="qp">${it.quantity} × ${fmtMoney(it.unit_price, SYM)}</div>
                        <div>${fmtMoney(it.line_total, SYM)}</div>
                    </div>
                `).join('')}
            </div>
            <div class="receipt-totals">
                <div class="row"><span>Subtotal</span><span>${fmtMoney(sale.subtotal, SYM)}</span></div>
                ${sale.discount_amount > 0 ? `<div class="row"><span>Discount</span><span>-${fmtMoney(sale.discount_amount, SYM)}</span></div>` : ''}
                ${sale.tax_amount > 0 ? `<div class="row"><span>Tax</span><span>${fmtMoney(sale.tax_amount, SYM)}</span></div>` : ''}
                <div class="row total"><span>TOTAL</span><span>${fmtMoney(sale.total, SYM)}</span></div>
                <div class="row"><span>Paid</span><span>${fmtMoney(sale.paid_amount, SYM)}</span></div>
                ${sale.change_amount > 0 ? `<div class="row"><span>Change</span><span>${fmtMoney(sale.change_amount, SYM)}</span></div>` : ''}
            </div>
            <div class="receipt-footer">
                ${escapeHtml(c.receipt_footer || 'Thank you!')}
            </div>
        </div>
    `;
    document.getElementById('receiptContent').innerHTML = html;
    openModal('receiptModal');
}

function closeReceipt() { closeModal('receiptModal'); }
function printReceipt() { window.print(); }

// ============= Custom item / new customer =============

document.getElementById('quickItemBtn').addEventListener('click', () => openModal('customItemModal'));
function closeCustomItem() { closeModal('customItemModal'); }
function addCustomItem() {
    const name = document.getElementById('customName').value.trim();
    const qty = parseFloat(document.getElementById('customQty').value);
    const price = parseFloat(document.getElementById('customPrice').value);
    if (!name || qty <= 0 || price < 0) return toast('Please fill all fields', 'error');
    cart.push({product_id: null, name, quantity: qty, unit_price: price, tax_rate: 0});
    renderCart();
    document.getElementById('customName').value = '';
    document.getElementById('customQty').value = 1;
    document.getElementById('customPrice').value = 0;
    closeCustomItem();
}

async function newCustomerQuick() {
    const name = prompt('Customer name:');
    if (!name) return;
    const phone = prompt('Phone (optional):') || '';
    const r = await api('/api/customers', {method: 'POST', body: {name, phone}});
    if (r && r.success) {
        toast('Customer added', 'success');
        await loadCustomers();
        document.getElementById('customerSelect').value = r.id;
    }
}

window.changeQty = changeQty;
window.setQty = setQty;
window.removeItem = removeItem;
window.clearCart = clearCart;
window.openCheckout = openCheckout;
window.closeCheckout = closeCheckout;
window.completeSale = completeSale;
window.closeReceipt = closeReceipt;
window.printReceipt = printReceipt;
window.closeCustomItem = closeCustomItem;
window.addCustomItem = addCustomItem;
window.newCustomerQuick = newCustomerQuick;
window.updateTotals = updateTotals;
