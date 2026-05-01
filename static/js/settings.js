/* Settings page */

(async function init() {
    document.querySelectorAll('.set-tab').forEach(t => {
        t.addEventListener('click', () => {
            document.querySelectorAll('.set-tab').forEach(x => x.classList.remove('active'));
            t.classList.add('active');
            const tab = t.dataset.tab;
            document.querySelectorAll('.settings-panel').forEach(p => {
                p.style.display = p.dataset.panel === tab ? '' : 'none';
            });
            if (tab === 'license') loadLicense();
        });
    });

    const cfg = await api('/api/config') || {};
    document.getElementById('set_shop_name').value = cfg.shop_name || '';
    document.getElementById('set_shop_type').value = cfg.shop_type || 'mart';
    document.getElementById('set_currency').value = cfg.currency || 'USD';
    document.getElementById('set_currency_symbol').value = cfg.currency_symbol || '$';
    document.getElementById('set_tax_name').value = cfg.tax_name || 'Tax';
    document.getElementById('set_tax_rate').value = cfg.tax_rate || 0;
    document.getElementById('set_phone').value = cfg.phone || '';
    document.getElementById('set_email').value = cfg.email || '';
    document.getElementById('set_address').value = cfg.address || '';
    document.getElementById('set_receipt_footer').value = cfg.receipt_footer || '';
    document.getElementById('set_accent_color').value = cfg.accent_color || '#4f46e5';

    document.querySelectorAll('input[name="theme"]').forEach(r => {
        r.checked = (r.value === (cfg.theme || 'light'));
    });

    document.querySelectorAll('.color-preset').forEach(b => {
        if (b.dataset.color === cfg.accent_color) b.classList.add('active');
        b.addEventListener('click', () => {
            document.querySelectorAll('.color-preset').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
            document.getElementById('set_accent_color').value = b.dataset.color;
            document.documentElement.style.setProperty('--accent', b.dataset.color);
        });
    });

    document.getElementById('set_accent_color').addEventListener('input', e => {
        document.documentElement.style.setProperty('--accent', e.target.value);
        document.querySelectorAll('.color-preset').forEach(x => x.classList.remove('active'));
    });
})();

async function saveSettings() {
    const theme = document.querySelector('input[name="theme"]:checked')?.value || 'light';
    const payload = {
        shop_name: document.getElementById('set_shop_name').value,
        shop_type: document.getElementById('set_shop_type').value,
        currency: document.getElementById('set_currency').value,
        currency_symbol: document.getElementById('set_currency_symbol').value,
        tax_name: document.getElementById('set_tax_name').value,
        tax_rate: parseFloat(document.getElementById('set_tax_rate').value || 0),
        phone: document.getElementById('set_phone').value,
        email: document.getElementById('set_email').value,
        address: document.getElementById('set_address').value,
        receipt_footer: document.getElementById('set_receipt_footer').value,
        theme,
        accent_color: document.getElementById('set_accent_color').value,
    };
    const r = await api('/api/config', {method: 'POST', body: payload});
    if (r && r.success) {
        toast('Settings saved!', 'success');
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.style.setProperty('--accent', payload.accent_color);
        localStorage.setItem('theme', theme);
    } else toast('Save failed', 'error');
}

async function loadLicense() {
    const data = await api('/api/license-status');
    const el = document.getElementById('licenseInfo');
    if (!data) { el.innerHTML = '<div class="alert alert-error">Could not load license info</div>'; return; }
    if (!data.valid) {
        el.innerHTML = `<div class="alert alert-error">License invalid: ${escapeHtml(data.message || data.reason)}</div>`;
        return;
    }
    const lic = data.license || {};
    const sourceBadge = data.source === 'cache' ? 'badge-muted'
                      : data.source === 'verified' ? 'badge-success'
                      : 'badge-warning';
    el.innerHTML = `
        <div class="grid-2">
            <div><label class="muted">License Key</label><div><code>${escapeHtml(lic.license_key || '')}</code></div></div>
            <div><label class="muted">Status</label><div><span class="badge ${sourceBadge}">${escapeHtml(data.source || 'active')}</span></div></div>
            <div><label class="muted">Device Key</label><div><code style="font-size:11px">${escapeHtml(lic.device_id || '')}</code></div></div>
            <div><label class="muted">Machine</label><div>${escapeHtml(lic.machine_name || '')} <span class="muted">(${escapeHtml(lic.os_name || '')} ${escapeHtml(lic.os_version || '')})</span></div></div>
            <div><label class="muted">Activated</label><div>${fmtDate(lic.activated_at)}</div></div>
            <div><label class="muted">Last Verified</label><div>${fmtDate(lic.last_validated_at)}</div></div>
        </div>
        ${data.warning ? `<div class="alert alert-warning" style="margin-top:14px">${escapeHtml(data.warning)}</div>` : ''}
        <div class="alert alert-info" style="margin-top:14px">This license is bound to <strong>this computer</strong>. To move it to another machine, ask the vendor to reset the device on the license dashboard.</div>
    `;
}

async function changePassword() {
    const p1 = document.getElementById('newPassword').value;
    const p2 = document.getElementById('confirmPassword').value;
    if (p1 !== p2) return toast("Passwords don't match", 'error');
    if (p1.length < 4) return toast('Password too short (min 4 chars)', 'error');
    const r = await api('/api/admin/change-password', {method: 'POST', body: {new_password: p1}});
    if (r && r.success) {
        toast('Password updated', 'success');
        document.getElementById('newPassword').value = '';
        document.getElementById('confirmPassword').value = '';
    }
}

window.saveSettings = saveSettings;
window.changePassword = changePassword;
