/* NovaPOS — main shared JS */

// ============= Sidebar toggle =============
function toggleSidebar() {
    document.body.classList.toggle('sidebar-open');
}

// ============= Theme =============
function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    fetch('/api/config', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({theme: next})
    }).catch(() => {});
}
(function applyStoredTheme() {
    const stored = localStorage.getItem('theme');
    if (stored) document.documentElement.setAttribute('data-theme', stored);
})();

// ============= Toast =============
function toast(message, type = 'info', duration = 3500) {
    const host = document.getElementById('toastHost');
    if (!host) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    host.appendChild(el);
    setTimeout(() => {
        el.style.transition = 'opacity 200ms, transform 200ms';
        el.style.opacity = '0';
        el.style.transform = 'translateX(20px)';
        setTimeout(() => el.remove(), 220);
    }, duration);
}

// ============= API helper =============
async function api(path, options = {}) {
    const opts = {
        headers: {'Content-Type': 'application/json'},
        ...options
    };
    if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
    try {
        const res = await fetch(path, opts);
        if (res.status === 401) {
            location.href = '/login';
            return null;
        }
        const data = await res.json();
        return data;
    } catch (err) {
        toast('Network error: ' + err.message, 'error');
        return null;
    }
}

// ============= Format helpers =============
function fmtMoney(amount, symbol) {
    symbol = symbol || (window.SHOP_CFG ? window.SHOP_CFG.currency : '$');
    const n = parseFloat(amount || 0);
    return symbol + n.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

function fmtDate(iso) {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        return d.toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
    } catch (e) {
        return iso;
    }
}

function fmtDateOnly(iso) {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        return d.toLocaleDateString();
    } catch (e) {
        return iso;
    }
}

function escapeHtml(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ============= Datetime badge =============
(function initDateTime() {
    const el = document.getElementById('datetimeBadge');
    if (!el) return;
    function tick() {
        const now = new Date();
        el.textContent = now.toLocaleString(undefined, {weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
    }
    tick(); setInterval(tick, 30000);
})();

// ============= Modal helpers =============
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
}

// Close modal on Escape
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    }
});

// Close sidebar on nav-click in mobile
document.addEventListener('click', (e) => {
    if (window.innerWidth <= 1024 && e.target.closest('.nav-item')) {
        document.body.classList.remove('sidebar-open');
    }
});

// ============= Tiny chart (line chart) =============
function drawLineChart(canvas, data, opts = {}) {
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    if (data.length === 0) {
        ctx.fillStyle = '#999';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('No data', w/2, h/2);
        return;
    }

    const padding = {top: 20, right: 20, bottom: 30, left: 50};
    const cw = w - padding.left - padding.right;
    const ch = h - padding.top - padding.bottom;
    const max = Math.max(...data.map(d => d.value)) || 1;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f46e5';

    // Grid
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#e5e7eb';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const y = padding.top + (ch / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(w - padding.right, y);
        ctx.stroke();
    }

    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#9ca3af';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
        const y = padding.top + (ch / 4) * i;
        ctx.fillText(((max * (4-i) / 4) | 0).toLocaleString(), padding.left - 8, y + 4);
    }

    // Line
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.fillStyle = accent + '20';
    ctx.beginPath();
    data.forEach((d, i) => {
        const x = padding.left + (cw / Math.max(data.length - 1, 1)) * i;
        const y = padding.top + ch - (d.value / max) * ch;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    // Fill below
    const lastX = padding.left + (cw / Math.max(data.length - 1, 1)) * (data.length - 1);
    ctx.lineTo(lastX, padding.top + ch);
    ctx.lineTo(padding.left, padding.top + ch);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    data.forEach((d, i) => {
        const x = padding.left + (cw / Math.max(data.length - 1, 1)) * i;
        const y = padding.top + ch - (d.value / max) * ch;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points & labels
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    data.forEach((d, i) => {
        const x = padding.left + (cw / Math.max(data.length - 1, 1)) * i;
        const y = padding.top + ch - (d.value / max) * ch;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#9ca3af';
        ctx.fillText(d.label, x, h - 8);
        ctx.restore();
    });
}
