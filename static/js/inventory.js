/* Inventory page logic */

let allProducts = [];
let allCategories = [];
let SYM = '$';

(async function init() {
    const cfg = await api('/api/config');
    if (cfg) SYM = cfg.currency_symbol || '$';
    await loadCategories();
    await loadProducts();
    document.getElementById('invSearch').addEventListener('input', debounce(loadProducts, 300));
    document.getElementById('invCategory').addEventListener('change', loadProducts);
})();

function debounce(fn, w) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), w); }; }

async function loadCategories() {
    allCategories = await api('/api/inventory/categories') || [];
    const sel = document.getElementById('invCategory');
    sel.innerHTML = '<option value="all">All Categories</option>' +
        allCategories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    const psel = document.getElementById('prod_category');
    if (psel) psel.innerHTML = '<option value="">— None —</option>' +
        allCategories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
}

async function loadProducts() {
    const q = document.getElementById('invSearch').value.trim();
    const cat = document.getElementById('invCategory').value;
    let url = '/api/inventory/products?';
    if (q) url += 'q=' + encodeURIComponent(q) + '&';
    if (cat && cat !== 'all') url += 'category=' + cat;
    allProducts = await api(url) || [];
    renderTable();
}

function renderTable() {
    const tbody = document.getElementById('productTable');
    if (!allProducts.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty">No products yet. Click "New Product" to add your first item.</td></tr>';
        return;
    }
    tbody.innerHTML = allProducts.map(p => {
        const lowStock = p.track_stock && p.stock_quantity <= p.low_stock_threshold;
        const stockBadge = !p.track_stock ? '<span class="badge badge-info">Service</span>' :
            lowStock ? `<span class="badge badge-warning">${p.stock_quantity}</span>` :
            `<span>${p.stock_quantity}</span>`;
        return `
            <tr onclick="openProductModal(${p.id})" style="cursor:pointer">
                <td><strong>${escapeHtml(p.name)}</strong>${p.category_name ? `<div class="meta" style="font-size:11px;color:var(--text-muted)">${escapeHtml(p.category_name)}</div>` : ''}</td>
                <td>${escapeHtml(p.sku || '')}${p.barcode ? ` <span class="muted">/ ${escapeHtml(p.barcode)}</span>` : ''}</td>
                <td>${escapeHtml(p.category_name || '—')}</td>
                <td class="num">${fmtMoney(p.cost_price, SYM)}</td>
                <td class="num">${fmtMoney(p.selling_price, SYM)}</td>
                <td class="num">${stockBadge} <span class="muted" style="font-size:11px">${escapeHtml(p.unit || '')}</span></td>
                <td><button class="btn-icon" onclick="event.stopPropagation();openProductModal(${p.id})">✏️</button></td>
            </tr>`;
    }).join('');
}

async function openProductModal(id) {
    document.getElementById('prod_delete').style.display = id ? '' : 'none';
    document.getElementById('productModalTitle').textContent = id ? 'Edit Product' : 'New Product';
    if (id) {
        const p = await api('/api/inventory/products/' + id);
        if (!p) return;
        document.getElementById('prod_id').value = p.id;
        document.getElementById('prod_name').value = p.name;
        document.getElementById('prod_sku').value = p.sku || '';
        document.getElementById('prod_barcode').value = p.barcode || '';
        document.getElementById('prod_category').value = p.category_id || '';
        document.getElementById('prod_unit').value = p.unit || 'pcs';
        document.getElementById('prod_cost').value = p.cost_price || 0;
        document.getElementById('prod_price').value = p.selling_price || 0;
        document.getElementById('prod_tax').value = p.tax_rate || 0;
        document.getElementById('prod_stock').value = p.stock_quantity || 0;
        document.getElementById('prod_threshold').value = p.low_stock_threshold || 5;
        document.getElementById('prod_service').checked = !!p.is_service;
        document.getElementById('prod_description').value = p.description || '';
    } else {
        ['prod_id','prod_name','prod_sku','prod_barcode','prod_description'].forEach(f => document.getElementById(f).value = '');
        document.getElementById('prod_unit').value = 'pcs';
        document.getElementById('prod_cost').value = 0;
        document.getElementById('prod_price').value = 0;
        document.getElementById('prod_tax').value = 0;
        document.getElementById('prod_stock').value = 0;
        document.getElementById('prod_threshold').value = 5;
        document.getElementById('prod_service').checked = false;
    }
    openModal('productModal');
}
function closeProductModal() { closeModal('productModal'); }

async function saveProduct() {
    const id = document.getElementById('prod_id').value;
    const payload = {
        name: document.getElementById('prod_name').value.trim(),
        sku: document.getElementById('prod_sku').value.trim() || null,
        barcode: document.getElementById('prod_barcode').value.trim() || null,
        category_id: document.getElementById('prod_category').value || null,
        unit: document.getElementById('prod_unit').value || 'pcs',
        cost_price: parseFloat(document.getElementById('prod_cost').value || 0),
        selling_price: parseFloat(document.getElementById('prod_price').value || 0),
        tax_rate: parseFloat(document.getElementById('prod_tax').value || 0),
        stock_quantity: parseFloat(document.getElementById('prod_stock').value || 0),
        low_stock_threshold: parseFloat(document.getElementById('prod_threshold').value || 0),
        is_service: document.getElementById('prod_service').checked,
        description: document.getElementById('prod_description').value,
    };
    if (!payload.name) return toast('Name is required', 'error');
    let r;
    if (id) r = await api('/api/inventory/products/' + id, {method: 'PUT', body: payload});
    else r = await api('/api/inventory/products', {method: 'POST', body: payload});
    if (r && r.success) {
        toast('Saved', 'success');
        closeProductModal();
        loadProducts();
    } else {
        toast((r && r.error) || 'Save failed', 'error');
    }
}

async function deleteProduct() {
    const id = document.getElementById('prod_id').value;
    if (!confirm('Delete this product?')) return;
    const r = await api('/api/inventory/products/' + id, {method: 'DELETE'});
    if (r && r.success) {
        toast('Deleted', 'success');
        closeProductModal();
        loadProducts();
    }
}

// ===== Categories =====

function openCategoryModal() {
    renderCategoryList();
    openModal('categoryModal');
}
function closeCategoryModal() { closeModal('categoryModal'); }

function renderCategoryList() {
    const el = document.getElementById('categoryList');
    if (!allCategories.length) {
        el.innerHTML = '<div class="empty-state-small">No categories yet</div>';
        return;
    }
    el.innerHTML = allCategories.map(c => `
        <div class="list-row">
            <div style="width:14px;height:14px;border-radius:4px;background:${c.color}"></div>
            <div class="info">
                <div class="name">${escapeHtml(c.name)}</div>
                <div class="meta">${c.product_count || 0} products</div>
            </div>
            <button class="btn-icon" onclick="deleteCategory(${c.id})">🗑</button>
        </div>`).join('');
}

async function saveCategory() {
    const name = document.getElementById('cat_name').value.trim();
    if (!name) return toast('Name required', 'error');
    const r = await api('/api/inventory/categories', {
        method: 'POST',
        body: {name, color: document.getElementById('cat_color').value}
    });
    if (r && r.success) {
        document.getElementById('cat_name').value = '';
        await loadCategories();
        renderCategoryList();
        toast('Category added', 'success');
    }
}

async function deleteCategory(id) {
    if (!confirm('Delete this category?')) return;
    const r = await api('/api/inventory/categories/' + id, {method: 'DELETE'});
    if (r && r.success) { await loadCategories(); renderCategoryList(); }
}

window.openProductModal = openProductModal;
window.closeProductModal = closeProductModal;
window.saveProduct = saveProduct;
window.deleteProduct = deleteProduct;
window.openCategoryModal = openCategoryModal;
window.closeCategoryModal = closeCategoryModal;
window.saveCategory = saveCategory;
window.deleteCategory = deleteCategory;
