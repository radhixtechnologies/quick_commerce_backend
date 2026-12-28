/**
 * Xwayu Admin Enterprise Extensions (P0 Auth/RBAC, P1 Forms, P2 Reports/PDF, P3 New Modules & UI Polish)
 */

let pending2FAChallengeId = null;
let confirmResolver = null;
let confirmOptions = null;
let adminNotificationsList = [];

// -----------------------------------------------------------------------------
// 1. P0 AUTHENTICATION GATE & RBAC
// -----------------------------------------------------------------------------
function showAdminLoginScreen(errorMessage = '') {
  const loginScreen = document.getElementById('adminLoginScreen');
  const appShell = document.getElementById('adminAppShell');
  if (appShell) appShell.style.display = 'none';
  if (loginScreen) loginScreen.style.display = 'flex';
  resetLoginView();
  if (errorMessage) {
    showLoginError(errorMessage);
  }
  if (window.lucide) window.lucide.createIcons();
}

function showAdminAppShell(user, permissions) {
  currentAdminUser = user;
  currentAdminPermissions = permissions || [];
  const loginScreen = document.getElementById('adminLoginScreen');
  const appShell = document.getElementById('adminAppShell');
  if (loginScreen) loginScreen.style.display = 'none';
  if (appShell) appShell.style.display = 'flex';

  const initials = (user?.name || 'A')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const roleLabel = String(user?.role || 'admin').replace('_', ' ').toUpperCase();

  const elName = document.getElementById('sidebarUserName');
  const elRole = document.getElementById('sidebarUserRole');
  const elBadge = document.getElementById('sidebarRoleBadge');
  const elInit = document.getElementById('sidebarUserInitials');
  const topName = document.getElementById('topbarUserName');
  const topInit = document.getElementById('topbarUserInitials');

  if (elName) elName.textContent = user?.name || 'Administrator';
  if (elRole) elRole.textContent = roleLabel;
  if (elBadge) elBadge.textContent = roleLabel;
  if (elInit) elInit.textContent = initials;
  if (topName) topName.textContent = user?.name || 'Admin';
  if (topInit) topInit.textContent = initials;

  applyRbacToSidebar(currentAdminPermissions);
  initSocket();
  loadModule('dashboard');
  if (window.lucide) window.lucide.createIcons();
}

function applyRbacToSidebar(permissions) {
  const isWildcard = permissions.includes('*');
  document.querySelectorAll('.sidebar-nav .nav-item[data-perm]').forEach((el) => {
    const perm = el.getAttribute('data-perm');
    const allowed = isWildcard || permissions.includes(perm);
    el.style.display = allowed ? '' : 'none';
    if (el.id === 'categoriesNavToggle') {
      const sub = document.getElementById('categoriesSubmenu');
      if (sub && !allowed) sub.style.display = 'none';
    }
  });
}

async function verifyAdminSession() {
  try {
    const headers = authToken ? { 'Authorization': `Bearer ${authToken}` } : {};
    const res = await fetch(`${API_BASE}/admin/auth/me`, {
      headers,
      credentials: 'include'
    });
    if (!res.ok) {
      localStorage.removeItem('admin_token');
      authToken = null;
      showAdminLoginScreen('');
      return;
    }
    const json = await res.json();
    const payload = json.data || {};
    if (!payload.user) {
      showAdminLoginScreen('');
      return;
    }
    showAdminAppShell(payload.user, payload.permissions || []);
  } catch (err) {
    showAdminLoginScreen('');
  }
}

function showLoginError(msg) {
  const box = document.getElementById('loginErrorBox');
  if (!box) return;
  if (!msg) {
    box.style.display = 'none';
    box.textContent = '';
    return;
  }
  box.textContent = msg;
  box.style.display = 'block';
}

function toggleLoginPassword() {
  const inp = document.getElementById('loginPassword');
  if (!inp) return;
  inp.type = inp.type === 'password' ? 'text' : 'password';
}

function resetLoginView() {
  const f1 = document.getElementById('adminLoginForm');
  const f2 = document.getElementById('admin2FAForm');
  const f3 = document.getElementById('forgotPasswordPanel');
  if (f1) f1.style.display = 'block';
  if (f2) f2.style.display = 'none';
  if (f3) f3.style.display = 'none';
  showLoginError('');
}

function showForgotPasswordPanel(show) {
  const f1 = document.getElementById('adminLoginForm');
  const f3 = document.getElementById('forgotPasswordPanel');
  if (f1) f1.style.display = show ? 'none' : 'block';
  if (f3) f3.style.display = show ? 'block' : 'none';
  showLoginError('');
}

async function submitAdminLogin(e) {
  e.preventDefault();
  showLoginError('');
  const emailOrUsername = document.getElementById('loginIdentifier')?.value.trim();
  const password = document.getElementById('loginPassword')?.value || '';
  const rememberMe = Boolean(document.getElementById('loginRememberMe')?.checked);
  const btn = document.getElementById('loginSubmitBtn');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Signing in...';
  }
  try {
    const res = await fetch(`${API_BASE}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ emailOrUsername, password, rememberMe })
    });
    const json = await res.json();
    if (!res.ok) {
      showLoginError(json.message || 'Invalid credentials.');
      return;
    }

    const data = json.data || {};
    if (data.requires2FA) {
      pending2FAChallengeId = data.challengeId;
      document.getElementById('adminLoginForm').style.display = 'none';
      document.getElementById('admin2FAForm').style.display = 'block';
      if (data.devOtpHint) {
        showToast(`2FA OTP (dev): ${data.devOtpHint}`);
      }
      return;
    }

    authToken = data.token;
    if (authToken) localStorage.setItem('admin_token', authToken);
    showAdminAppShell(data.user, data.permissions || []);
  } catch (err) {
    showLoginError('Unable to reach authentication server. Please try again.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="lock"></i> Sign In to Xwayu Admin';
      if (window.lucide) window.lucide.createIcons();
    }
  }
}

async function submitAdmin2FA(e) {
  e.preventDefault();
  const otp = document.getElementById('login2FAInput')?.value.trim();
  try {
    const res = await fetch(`${API_BASE}/admin/auth/verify-2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ challengeId: pending2FAChallengeId, otp })
    });
    const json = await res.json();
    if (!res.ok) return showLoginError(json.message || 'Invalid 2FA code.');
    const data = json.data || {};
    authToken = data.token;
    if (authToken) localStorage.setItem('admin_token', authToken);
    showAdminAppShell(data.user, data.permissions || []);
  } catch (err) {
    showLoginError('2FA verification failed.');
  }
}

async function requestPasswordResetOtp() {
  const email = document.getElementById('forgotEmailInput')?.value.trim();
  if (!email) return showLoginError('Please enter your administrator email.');
  const res = await fetch(`${API_BASE}/admin/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const json = await res.json();
  document.getElementById('resetOtpFields').style.display = 'block';
  showToast(json.message || 'Reset OTP sent.');
  if (json.data?.devOtpHint) {
    showToast(`Reset OTP (dev): ${json.data.devOtpHint}`);
  }
}

async function submitPasswordReset() {
  const email = document.getElementById('forgotEmailInput')?.value.trim();
  const otp = document.getElementById('resetOtpInput')?.value.trim();
  const newPassword = document.getElementById('resetNewPasswordInput')?.value || '';
  const res = await fetch(`${API_BASE}/admin/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp, newPassword })
  });
  const json = await res.json();
  if (!res.ok) return showLoginError(json.message || 'Failed to reset password.');
  showToast('Password updated! Please sign in.');
  showForgotPasswordPanel(false);
}

// -----------------------------------------------------------------------------
// 2. BRANDED CONFIRMATION MODAL (Replaces native alert/confirm/prompt)
// -----------------------------------------------------------------------------
function xwayuConfirm(opts = {}) {
  confirmOptions = opts;
  const modal = document.getElementById('xwayuConfirmModal');
  if (!modal) return Promise.resolve(false);

  document.getElementById('xwayuConfirmTitle').textContent = opts.title || 'Confirm Action';
  document.getElementById('xwayuConfirmMessage').textContent = opts.message || 'Are you sure?';

  const inputWrap = document.getElementById('xwayuConfirmInputWrap');
  const inputEl = document.getElementById('xwayuConfirmInput');
  const pwdWrap = document.getElementById('xwayuConfirmPasswordWrap');
  const pwdEl = document.getElementById('xwayuConfirmPassword');
  const okBtn = document.getElementById('xwayuConfirmOkBtn');

  if (opts.expectedInput) {
    inputWrap.style.display = 'block';
    document.getElementById('xwayuConfirmInputLabel').textContent = opts.inputLabel || `Type ${opts.expectedInput} to confirm`;
    inputEl.value = '';
  } else {
    inputWrap.style.display = 'none';
  }

  if (opts.requirePassword) {
    pwdWrap.style.display = 'block';
    pwdEl.value = '';
  } else {
    pwdWrap.style.display = 'none';
  }

  okBtn.textContent = opts.confirmText || 'Confirm';
  okBtn.style.background = opts.danger ? '#DC2626' : '';

  modal.classList.add('open');
  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function resolveXwayuConfirm(ok) {
  const modal = document.getElementById('xwayuConfirmModal');
  if (!ok) {
    if (modal) modal.classList.remove('open');
    if (confirmResolver) confirmResolver(false);
    confirmResolver = null;
    return;
  }

  const opts = confirmOptions || {};
  const inputVal = document.getElementById('xwayuConfirmInput')?.value.trim() || '';
  const pwdVal = document.getElementById('xwayuConfirmPassword')?.value || '';

  if (opts.expectedInput && inputVal !== opts.expectedInput) {
    showToast(`Please type ${opts.expectedInput} exactly to confirm.`);
    return;
  }
  if (opts.requirePassword && !pwdVal) {
    showToast('Please enter your administrator password.');
    return;
  }

  if (modal) modal.classList.remove('open');
  if (confirmResolver) {
    confirmResolver(opts.requirePassword || opts.expectedInput ? { confirmed: true, input: inputVal, password: pwdVal } : true);
  }
  confirmResolver = null;
}

// -----------------------------------------------------------------------------
// 3. P1 FORMS: ADD CUSTOMER, INVITE VENDOR, ADD RIDER
// -----------------------------------------------------------------------------
async function submitAddCustomer() {
  const name = document.getElementById('custFullName')?.value.trim();
  const phone = document.getElementById('custPhone')?.value.trim();
  const email = document.getElementById('custEmail')?.value.trim();
  const address = document.getElementById('custAddress')?.value.trim();
  if (!name || !phone) return showToast('Full name and phone number are required.');

  try {
    await apiRequest('/admin/customers', {
      method: 'POST',
      body: JSON.stringify({ name, phone, email, address })
    });
    showToast('Customer added successfully!');
    closeModal('addCustomerModal');
    ['custFullName', 'custPhone', 'custEmail', 'custAddress'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    loadModule('customers');
  } catch (err) {
    showToast(err.message);
  }
}

async function submitInviteVendor() {
  const business_name = document.getElementById('invVendorBusiness')?.value.trim();
  const owner_name = document.getElementById('invVendorOwner')?.value.trim();
  const phone = document.getElementById('invVendorPhone')?.value.trim();
  const email = document.getElementById('invVendorEmail')?.value.trim();
  const vendor_category = document.getElementById('invVendorCategory')?.value || 'food';
  const commission_rate = Number(document.getElementById('invVendorCommission')?.value || 15);

  if (!business_name || !owner_name || !phone || !email) {
    return showToast('Business name, owner name, phone, and email are required.');
  }
  try {
    await apiRequest('/admin/vendors/invite', {
      method: 'POST',
      body: JSON.stringify({ business_name, owner_name, phone, email, vendor_category, commission_rate })
    });
    showToast('Vendor invitation created successfully!');
    closeModal('inviteVendorModal');
    ['invVendorBusiness', 'invVendorOwner', 'invVendorPhone', 'invVendorEmail'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    loadModule('vendors');
  } catch (err) {
    showToast(err.message);
  }
}

async function submitAddRider() {
  const full_name = document.getElementById('riderFullName')?.value.trim();
  const phone = document.getElementById('riderPhone')?.value.trim();
  const vehicle_type = document.getElementById('riderVehicleType')?.value || 'bike';
  const vehicle_number = document.getElementById('riderVehicleNumber')?.value.trim();
  const city = document.getElementById('riderCity')?.value.trim();

  if (!full_name || !phone || !vehicle_number) {
    return showToast('Rider name, phone, and vehicle number are required.');
  }
  try {
    await apiRequest('/admin/delivery-boys', {
      method: 'POST',
      body: JSON.stringify({ full_name, phone, vehicle_type, vehicle_number, city })
    });
    showToast('Rider added successfully!');
    closeModal('addRiderModal');
    ['riderFullName', 'riderPhone', 'riderVehicleNumber', 'riderCity'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    loadModule('delivery-boys');
  } catch (err) {
    showToast(err.message);
  }
}

// -----------------------------------------------------------------------------
// 4. TOPBAR: GLOBAL SEARCH (Ctrl+K), DARK MODE, NOTIFICATION DROPDOWN
// -----------------------------------------------------------------------------
function toggleDarkMode() {
  const enabled = document.body.classList.toggle('dark-mode');
  localStorage.setItem('xwayu_dark_mode', enabled ? '1' : '0');
}

if (localStorage.getItem('xwayu_dark_mode') === '1') {
  document.body.classList.add('dark-mode');
}

function openGlobalSearchModal() {
  openModal('globalSearchModal');
  setTimeout(() => document.getElementById('globalSearchInput')?.focus(), 80);
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openGlobalSearchModal();
  }
});

let searchDebounce = null;
function runGlobalSearch(q) {
  clearTimeout(searchDebounce);
  const box = document.getElementById('globalSearchResults');
  if (!box) return;
  if (!q || q.trim().length < 2) {
    box.innerHTML = '<p style="font-size:12.5px; color:var(--text-muted);">Type at least 2 characters to search orders, customers, vendors, or products.</p>';
    return;
  }
  searchDebounce = setTimeout(async () => {
    try {
      const res = await apiRequest(`/admin/global-search?q=${encodeURIComponent(q.trim())}`);
      const d = res.data || {};
      const sections = [
        { label: 'Orders', items: (d.orders || []).map((o) => ({ title: o.order_code, sub: `₹${o.total_amount} • ${o.status}`, mod: 'orders' })) },
        { label: 'Customers', items: (d.customers || []).map((c) => ({ title: c.name, sub: c.phone, mod: 'customers' })) },
        { label: 'Vendors', items: (d.vendors || []).map((v) => ({ title: v.business_name, sub: v.vendor_category, mod: 'vendors' })) },
        { label: 'Products', items: (d.products || []).map((p) => ({ title: p.name, sub: `₹${p.price} • Stock ${p.stock}`, mod: 'products' })) }
      ];
      const total = sections.reduce((acc, s) => acc + s.items.length, 0);
      if (!total) {
        box.innerHTML = '<p style="font-size:13px; color:var(--text-muted); text-align:center; padding:16px;">No matching records found.</p>';
        return;
      }
      box.innerHTML = sections
        .filter((s) => s.items.length > 0)
        .map(
          (s) => `
          <div style="margin-bottom:12px;">
            <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:var(--text-muted); margin-bottom:6px;">${s.label}</div>
            ${s.items
              .map(
                (it) => `
              <div onclick="closeModal('globalSearchModal'); loadModule('${it.mod}')" style="padding:8px 10px; border-radius:8px; border:1px solid var(--border-color); margin-bottom:6px; cursor:pointer; display:flex; justify-content:space-between;">
                <strong style="font-size:13px;">${it.title}</strong>
                <span style="font-size:12px; color:var(--text-muted);">${it.sub || ''}</span>
              </div>`
              )
              .join('')}
          </div>`
        )
        .join('');
    } catch (err) {
      box.innerHTML = `<p style="color:#DC2626; font-size:12.5px;">${err.message}</p>`;
    }
  }, 220);
}

function toggleNotificationDropdown(e, forceState) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('notifDropdown');
  if (!dd) return;
  const open = typeof forceState === 'boolean' ? forceState : !dd.classList.contains('open');
  dd.classList.toggle('open', open);
  if (open) renderNotifDropdown();
}

function pushAdminNotification(title, body, targetMod = 'dashboard') {
  adminNotificationsList.unshift({
    id: Date.now(),
    title,
    body,
    targetMod,
    read: false,
    time: new Date().toLocaleTimeString()
  });
  if (adminNotificationsList.length > 20) adminNotificationsList.length = 20;
  renderNotifDropdown();
}

function renderNotifDropdown() {
  const unread = adminNotificationsList.filter((n) => !n.read).length;
  const dot = document.getElementById('notifBadgeDot');
  const cnt = document.getElementById('notifUnreadCount');
  const list = document.getElementById('notifDropdownList');
  if (dot) dot.style.display = unread > 0 ? 'block' : 'none';
  if (cnt) cnt.textContent = `(${unread})`;
  if (!list) return;
  if (!adminNotificationsList.length) {
    list.innerHTML = '<p style="text-align:center; padding:18px; font-size:12.5px; color:var(--text-muted);">No recent notifications.</p>';
    return;
  }
  list.innerHTML = adminNotificationsList
    .map(
      (n) => `
    <div onclick="toggleNotificationDropdown(null, false); loadModule('${n.targetMod}')" style="padding:8px 10px; border-radius:8px; cursor:pointer; margin-bottom:4px; background:${n.read ? 'transparent' : 'var(--orange-soft)'};">
      <div style="font-size:12.5px; font-weight:700;">${n.title}</div>
      <div style="font-size:11.5px; color:var(--text-muted);">${n.body} &bull; ${n.time}</div>
    </div>`
    )
    .join('');
}

function markAllNotificationsRead() {
  adminNotificationsList.forEach((n) => (n.read = true));
  renderNotifDropdown();
}

document.addEventListener('click', (e) => {
  const dd = document.getElementById('notifDropdown');
  if (dd && dd.classList.contains('open') && !e.target.closest('.notif-wrapper')) {
    dd.classList.remove('open');
  }
});

// -----------------------------------------------------------------------------
// 5. P2 REPORTS PREVIEW MODAL & PDF EXPORT
// -----------------------------------------------------------------------------
function showReportPreviewModal(key, data) {
  const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.data) ? data.data : [];
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const container = document.getElementById('moduleContainer');
  if (!container) return;

  const previewHtml = `
    <div class="card-panel" style="margin-top:18px;">
      <div class="panel-header">
        <div>
          <h3 style="margin:0;">Report Preview: ${key.toUpperCase()}</h3>
          <p style="margin:3px 0 0; font-size:12px; color:var(--text-muted);">${rows.length} record(s) found</p>
        </div>
        <button class="btn-primary" onclick='exportReportToPDF("${key}", ${JSON.stringify(data).replace(/'/g, "&#39;")})'>Download PDF</button>
      </div>
      <div class="custom-table-wrapper">
        ${
          rows.length === 0
            ? '<p style="padding:20px; text-align:center; color:var(--text-muted);">No records available for this report yet.</p>'
            : `<table class="custom-table"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows
                .slice(0, 50)
                .map((r) => `<tr>${cols.map((c) => `<td>${r[c] ?? '—'}</td>`).join('')}</tr>`)
                .join('')}</tbody></table>`
        }
      </div>
    </div>
  `;
  const existing = document.getElementById('reportPreviewBox');
  if (existing) existing.remove();
  const wrapper = document.createElement('div');
  wrapper.id = 'reportPreviewBox';
  wrapper.innerHTML = previewHtml;
  container.appendChild(wrapper);
}

function exportReportToPDF(key, data) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    return showToast('PDF library is still loading. Please try again.');
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(`Xwayu Admin - ${key.toUpperCase()} Report`, 14, 18);
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 25);

  const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.data) ? data.data : [];
  let y = 35;
  if (!rows.length) {
    doc.text('No records available for this report.', 14, y);
  } else {
    rows.slice(0, 35).forEach((r, idx) => {
      const line = `${idx + 1}. ` + Object.entries(r).slice(0, 4).map(([k, v]) => `${k}: ${v}`).join(' | ');
      doc.text(line.slice(0, 95), 14, y);
      y += 7;
      if (y > 280) {
        doc.addPage();
        y = 20;
      }
    });
  }
  doc.save(`xwayu-${key}-report.pdf`);
  showToast(`Downloaded ${key} PDF report!`);
}

// -----------------------------------------------------------------------------
// 6. P3 NEW MODULES & HOOK INTO loadModule
// -----------------------------------------------------------------------------
const originalLoadModule = window.loadModule;
window.loadModule = function (mod, keepDrawerOpen = false) {
  const bc = document.getElementById('breadcrumbCurrent');
  if (bc) bc.textContent = mod.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

  const customModules = ['audit-logs', 'admin-users', 'trash', 'refunds', 'support-tickets', 'service-zones', 'tax-gst'];
  if (customModules.includes(mod)) {
    currentModule = mod;
    if (window.innerWidth <= 960 && !keepDrawerOpen && typeof window.toggleAdminDrawer === 'function') {
      window.toggleAdminDrawer(false);
    }
    const container = document.getElementById('moduleContainer');
    const titleEl = document.getElementById('pageTitle');
    const descEl = document.getElementById('pageDesc');
    const metaMap = {
      'audit-logs': ['Audit & Activity Logs', 'Track every administrative action with timestamps and IP addresses'],
      'admin-users': ['Admin Users & RBAC', 'Manage administrator accounts and role-based permissions'],
      'trash': ['Trash & Restore', 'Recover soft-deleted records or permanently remove them'],
      'refunds': ['Refunds & Disputes', 'Review and process customer refund requests'],
      'support-tickets': ['Support Tickets', 'Manage customer and vendor support inquiries'],
      'service-zones': ['Service Zones & Cities', 'Configure serviceable cities, pincodes, and zone charges'],
      'tax-gst': ['Tax & GST Rules', 'Configure category-wise GST percentages']
    };
    if (titleEl && metaMap[mod]) titleEl.textContent = metaMap[mod][0];
    if (descEl && metaMap[mod]) descEl.textContent = metaMap[mod][1];
    renderEnterpriseModule(mod, container);
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  originalLoadModule(mod, keepDrawerOpen);
  setTimeout(() => {
    if (window.lucide) window.lucide.createIcons();
  }, 60);
};

async function renderEnterpriseModule(mod, container) {
  container.innerHTML = `<div class="card-panel"><div class="skeleton" style="height:28px; width:40%; margin-bottom:14px;"></div><div class="skeleton" style="height:140px; width:100%;"></div></div>`;
  try {
    if (mod === 'audit-logs') {
      const res = await apiRequest('/admin/audit-logs');
      const logs = res.data?.logs || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Audit &amp; Activity Logs (${logs.length})</h3></div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>Time</th><th>Admin</th><th>Role</th><th>Action</th><th>Entity</th><th>Details</th><th>IP</th></tr></thead>
              <tbody>
                ${logs.length ? logs.map((l) => `<tr><td>${new Date(l.created_at).toLocaleString()}</td><td><b>${l.admin_name}</b></td><td>${l.admin_role}</td><td><span class="status-badge badge-active">${l.action}</span></td><td>${l.entity_type}</td><td>${l.details || '—'}</td><td>${l.ip_address || '—'}</td></tr>`).join('') : '<tr><td colspan="7" style="text-align:center; padding:24px;">No audit logs recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'admin-users') {
      const res = await apiRequest('/admin/admin-users');
      const users = res.data?.users || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Administrator Accounts (${users.length})</h3></div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px,1fr)); gap:10px; margin-bottom:16px; padding:14px; background:var(--bg-canvas); border-radius:10px;">
            <input id="newAdmName" class="form-control" placeholder="Full Name" />
            <input id="newAdmEmail" class="form-control" placeholder="Email" />
            <input id="newAdmPwd" type="password" class="form-control" placeholder="Password (min 6)" />
            <select id="newAdmRole" class="form-control"><option value="admin">Admin</option><option value="manager">Manager</option><option value="support">Support</option><option value="super_admin">Super Admin</option></select>
            <button class="btn-primary" onclick="createEnterpriseAdminUser()">+ Add Admin</button>
          </div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${users.map((u) => `<tr><td>#${u.id}</td><td><b>${u.name}</b></td><td>${u.email}</td><td><span class="status-badge badge-active">${u.role}</span></td><td>${u.status}</td><td><button class="btn-outline" style="padding:4px 10px; font-size:12px;" onclick="toggleEnterpriseAdminStatus(${u.id}, '${u.status === 'active' ? 'blocked' : 'active'}')">${u.status === 'active' ? 'Deactivate' : 'Activate'}</button></td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'trash') {
      const res = await apiRequest('/admin/trash');
      const items = res.data?.items || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Trash &amp; Restore (${items.length})</h3></div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>Item</th><th>Type</th><th>Deleted By</th><th>Deleted At</th><th>Actions</th></tr></thead>
              <tbody>
                ${items.length ? items.map((t) => `<tr><td><b>${t.label}</b></td><td>${t.entity_type}</td><td>${t.deleted_by}</td><td>${new Date(t.deleted_at).toLocaleString()}</td><td style="display:flex; gap:6px;"><button class="btn-primary" style="padding:4px 10px; font-size:12px;" onclick="restoreEnterpriseTrash(${t.id})">Restore</button><button class="btn-outline" style="padding:4px 10px; font-size:12px; color:#DC2626;" onclick="deleteEnterpriseTrash(${t.id})">Delete Forever</button></td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center; padding:24px;">Trash is empty.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'refunds') {
      const res = await apiRequest('/admin/refunds');
      const refunds = res.data?.refunds || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Refund Requests (${refunds.length})</h3></div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${refunds.length ? refunds.map((r) => `<tr><td><b>${r.order_code}</b></td><td>${r.customer_name || '—'}</td><td>₹${r.amount}</td><td>${r.reason || '—'}</td><td><span class="status-badge">${r.status}</span></td><td style="display:flex; gap:6px;"><button class="btn-primary" style="padding:4px 10px; font-size:12px;" onclick="updateEnterpriseRefund(${r.id}, 'approved')">Approve</button><button class="btn-outline" style="padding:4px 10px; font-size:12px;" onclick="updateEnterpriseRefund(${r.id}, 'rejected')">Reject</button></td></tr>`).join('') : '<tr><td colspan="6" style="text-align:center; padding:24px;">No refund requests found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'support-tickets') {
      const res = await apiRequest('/admin/support-tickets');
      const tickets = res.data?.tickets || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Support Tickets (${tickets.length})</h3></div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>ID</th><th>Subject</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${tickets.length ? tickets.map((t) => `<tr><td>#${t.id}</td><td><b>${t.subject || 'Support Inquiry'}</b></td><td>${t.priority || 'normal'}</td><td>${t.status || 'open'}</td><td><button class="btn-primary" style="padding:4px 10px; font-size:12px;" onclick="resolveEnterpriseTicket(${t.id})">Mark Resolved</button></td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center; padding:24px;">No support tickets found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'service-zones') {
      const res = await apiRequest('/admin/service-zones');
      const zones = res.data?.zones || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Service Zones &amp; Cities (${zones.length})</h3></div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px,1fr)); gap:10px; margin-bottom:16px; padding:14px; background:var(--bg-canvas); border-radius:10px;">
            <input id="newZoneName" class="form-control" placeholder="Zone Name" />
            <input id="newZoneCity" class="form-control" placeholder="City" />
            <input id="newZonePincodes" class="form-control" placeholder="Pincodes (comma separated)" />
            <input id="newZoneFee" type="number" class="form-control" placeholder="Base Fee (₹)" value="25" />
            <button class="btn-primary" onclick="createEnterpriseZone()">+ Add Zone</button>
          </div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>Zone</th><th>City</th><th>Pincodes</th><th>Base Fee</th><th>Action</th></tr></thead>
              <tbody>
                ${zones.map((z) => `<tr><td><b>${z.name}</b></td><td>${z.city}</td><td>${z.pincodes || 'All'}</td><td>₹${z.base_delivery_charge}</td><td><button class="btn-outline" style="padding:4px 10px; font-size:12px; color:#DC2626;" onclick="deleteEnterpriseZone(${z.id})">Delete</button></td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (mod === 'tax-gst') {
      const res = await apiRequest('/admin/tax-rules');
      const rules = res.data?.rules || [];
      container.innerHTML = `
        <div class="card-panel">
          <div class="panel-header"><h3>Tax &amp; GST Rules (${rules.length})</h3></div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px,1fr)); gap:10px; margin-bottom:16px; padding:14px; background:var(--bg-canvas); border-radius:10px;">
            <select id="newTaxCat" class="form-control"><option value="food">Food</option><option value="grocery">Grocery</option><option value="ecommerce">E-Commerce</option><option value="services">Services</option></select>
            <input id="newTaxName" class="form-control" placeholder="Rule Name" />
            <input id="newTaxPct" type="number" step="0.5" class="form-control" placeholder="GST %" value="5" />
            <button class="btn-primary" onclick="createEnterpriseTax()">+ Add GST Rule</button>
          </div>
          <div class="custom-table-wrapper">
            <table class="custom-table">
              <thead><tr><th>Category</th><th>Rule Name</th><th>GST %</th><th>Action</th></tr></thead>
              <tbody>
                ${rules.map((r) => `<tr><td><b>${r.category_type.toUpperCase()}</b></td><td>${r.name}</td><td>${r.gst_percentage}%</td><td><button class="btn-outline" style="padding:4px 10px; font-size:12px; color:#DC2626;" onclick="deleteEnterpriseTax(${r.id})">Delete</button></td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="card-panel" style="color:#DC2626;">${err.message}</div>`;
  }
}

async function createEnterpriseAdminUser() {
  try {
    await apiRequest('/admin/admin-users', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('newAdmName')?.value.trim(),
        email: document.getElementById('newAdmEmail')?.value.trim(),
        password: document.getElementById('newAdmPwd')?.value || '',
        role: document.getElementById('newAdmRole')?.value
      })
    });
    showToast('Administrator created!');
    loadModule('admin-users');
  } catch (err) {
    showToast(err.message);
  }
}

async function toggleEnterpriseAdminStatus(id, status) {
  try {
    await apiRequest(`/admin/admin-users/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast('Administrator updated.');
    loadModule('admin-users');
  } catch (err) {
    showToast(err.message);
  }
}

async function restoreEnterpriseTrash(id) {
  try {
    await apiRequest(`/admin/trash/${id}/restore`, { method: 'POST' });
    showToast('Item restored from Trash!');
    loadModule('trash');
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteEnterpriseTrash(id) {
  const ok = await xwayuConfirm({ title: 'Permanent Delete', message: 'Permanently delete this item from Trash? This cannot be undone.', confirmText: 'Delete Forever', danger: true });
  if (!ok) return;
  try {
    await apiRequest(`/admin/trash/${id}`, { method: 'DELETE' });
    showToast('Item permanently deleted.');
    loadModule('trash');
  } catch (err) {
    showToast(err.message);
  }
}

async function updateEnterpriseRefund(id, status) {
  try {
    await apiRequest(`/admin/refunds/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast(`Refund ${status}!`);
    loadModule('refunds');
  } catch (err) {
    showToast(err.message);
  }
}

async function resolveEnterpriseTicket(id) {
  try {
    await apiRequest(`/admin/support-tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) });
    showToast('Ticket marked resolved.');
    loadModule('support-tickets');
  } catch (err) {
    showToast(err.message);
  }
}

async function createEnterpriseZone() {
  try {
    await apiRequest('/admin/service-zones', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('newZoneName')?.value.trim(),
        city: document.getElementById('newZoneCity')?.value.trim(),
        pincodes: document.getElementById('newZonePincodes')?.value.trim(),
        base_delivery_charge: document.getElementById('newZoneFee')?.value
      })
    });
    showToast('Service zone added!');
    loadModule('service-zones');
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteEnterpriseZone(id) {
  try {
    await apiRequest(`/admin/service-zones/${id}`, { method: 'DELETE' });
    showToast('Service zone deleted.');
    loadModule('service-zones');
  } catch (err) {
    showToast(err.message);
  }
}

async function createEnterpriseTax() {
  try {
    await apiRequest('/admin/tax-rules', {
      method: 'POST',
      body: JSON.stringify({
        category_type: document.getElementById('newTaxCat')?.value,
        name: document.getElementById('newTaxName')?.value.trim(),
        gst_percentage: document.getElementById('newTaxPct')?.value
      })
    });
    showToast('Tax rule added!');
    loadModule('tax-gst');
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteEnterpriseTax(id) {
  try {
    await apiRequest(`/admin/tax-rules/${id}`, { method: 'DELETE' });
    showToast('Tax rule deleted.');
    loadModule('tax-gst');
  } catch (err) {
    showToast(err.message);
  }
}

// Hook openModal('addProductModal') to dynamically populate real vendors & categories from DB
const originalOpenModal = window.openModal;
window.openModal = async function (modalId) {
  if (typeof originalOpenModal === 'function') {
    originalOpenModal(modalId);
  }
  if (modalId === 'addProductModal') {
    const vSel = document.getElementById('newProductVendor');
    const cSel = document.getElementById('newProductCategory');
    try {
      const [vRes, cRes] = await Promise.all([
        apiRequest('/admin/vendors'),
        apiRequest('/admin/categories')
      ]);
      const vendors = vRes.vendors || [];
      const cats = cRes.categories || [];
      if (vSel) {
        vSel.innerHTML = vendors.length
          ? vendors.map((v) => `<option value="${v.id}">${v.business_name} (${v.vendor_category || 'store'})</option>`).join('')
          : '<option value="">No active vendors found — add a vendor first</option>';
      }
      if (cSel) {
        cSel.innerHTML = cats.length
          ? cats.map((c) => `<option value="${c.id}">${c.name} (${c.module_type || 'general'})</option>`).join('')
          : '<option value="">No categories found</option>';
      }
    } catch (err) {
      if (vSel) vSel.innerHTML = '<option value="">Unable to load vendors</option>';
    }
  }
};

// -----------------------------------------------------------------------------
// 7. PER-SECTION OVERVIEW KPI CARDS (Every section gets its own 4-card Overview)
// -----------------------------------------------------------------------------
function countDomRows(container, predicateFn) {
  const rows = Array.from(container.querySelectorAll('tbody tr')).filter(
    (tr) => !tr.textContent.includes('No ') && tr.querySelectorAll('td').length > 1
  );
  if (!predicateFn) return rows.length;
  return rows.filter(predicateFn).length;
}

function buildSectionKPICards(mod, container) {
  const txt = (el) => (el ? el.textContent.toLowerCase() : '');
  const k = adminState?.kpis || {};

  switch (mod) {
    case 'customers': {
      const total = countDomRows(container);
      const active = countDomRows(container, (r) => txt(r).includes('active') && !txt(r).includes('inactive'));
      const blocked = countDomRows(container, (r) => txt(r).includes('blocked') || txt(r).includes('inactive'));
      const withPhone = countDomRows(container, (r) => /\d{7,}/.test(r.textContent));
      return [
        { label: 'Total Customers', value: total, icon: 'users', color: 'kpi-blue' },
        { label: 'Active Customers', value: active, icon: 'user-check', color: 'kpi-green' },
        { label: 'Blocked / Inactive', value: blocked, icon: 'user-x', color: 'kpi-red' },
        { label: 'Verified Phone', value: withPhone, icon: 'phone', color: 'kpi-purple' }
      ];
    }
    case 'vendors': {
      const list = Array.isArray(allLoadedVendors) ? allLoadedVendors : [];
      const total = list.length || countDomRows(container);
      const approved = list.length ? list.filter((v) => v.approval_status === 'approved').length : countDomRows(container, (r) => txt(r).includes('approved'));
      const pending = list.length ? list.filter((v) => v.approval_status === 'pending').length : countDomRows(container, (r) => txt(r).includes('pending'));
      const suspended = list.length ? list.filter((v) => ['rejected', 'suspended'].includes(v.approval_status)).length : 0;
      return [
        { label: 'Total Vendors', value: total, icon: 'store', color: 'kpi-blue' },
        { label: 'Approved Partners', value: approved, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Pending KYC', value: pending, icon: 'clock', color: 'kpi-amber' },
        { label: 'Rejected / Suspended', value: suspended, icon: 'shield-alert', color: 'kpi-red' }
      ];
    }
    case 'delivery-boys': {
      const list = Array.isArray(window._loadedDeliveryBoys) ? window._loadedDeliveryBoys : [];
      const total = list.length || countDomRows(container);
      const online = list.filter((d) => Number(d.is_online) === 1).length;
      const approved = list.filter((d) => d.approval_status === 'approved').length;
      const pending = list.filter((d) => d.approval_status === 'pending').length;
      return [
        { label: 'Total Riders', value: total, icon: 'bike', color: 'kpi-blue' },
        { label: 'Online Now', value: online, icon: 'radio', color: 'kpi-green' },
        { label: 'Approved Fleet', value: approved, icon: 'badge-check', color: 'kpi-teal' },
        { label: 'Pending KYC', value: pending, icon: 'clock', color: 'kpi-amber' }
      ];
    }
    case 'categories': {
      const cats = Array.isArray(allLoadedCategories) ? allLoadedCategories : [];
      const subs = Array.isArray(allLoadedSubcategories) ? allLoadedSubcategories : [];
      const active = cats.filter((c) => Number(c.is_active) === 1).length;
      const verticals = new Set(cats.map((c) => c.module_type).filter(Boolean)).size;
      return [
        { label: 'Total Categories', value: cats.length, icon: 'folder-tree', color: 'kpi-blue' },
        { label: 'Active Categories', value: active, icon: 'check-circle', color: 'kpi-green' },
        { label: 'Subcategories', value: subs.length, icon: 'layers', color: 'kpi-purple' },
        { label: 'Active Verticals', value: verticals, icon: 'grid', color: 'kpi-amber' }
      ];
    }
    case 'products': {
      const total = countDomRows(container);
      const approved = countDomRows(container, (r) => txt(r).includes('approved'));
      const veg = countDomRows(container, (r) => txt(r).includes('veg') && !txt(r).includes('non-veg'));
      const lowStock = countDomRows(container, (r) => {
        const tds = r.querySelectorAll('td');
        const stock = tds[6] ? parseInt(tds[6].textContent, 10) : 99;
        return Number.isFinite(stock) && stock <= 10;
      });
      return [
        { label: 'Total Products', value: total, icon: 'package', color: 'kpi-blue' },
        { label: 'Approved Catalog', value: approved, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Low Stock (<=10)', value: lowStock, icon: 'alert-triangle', color: 'kpi-amber' },
        { label: 'Veg Items', value: veg, icon: 'leaf', color: 'kpi-teal' }
      ];
    }
    case 'orders': {
      const total = countDomRows(container);
      const pending = countDomRows(container, (r) => /placed|accepted|preparing|ready/.test(txt(r)));
      const delivered = countDomRows(container, (r) => txt(r).includes('delivered'));
      const cancelled = countDomRows(container, (r) => txt(r).includes('cancelled'));
      return [
        { label: 'Total Orders', value: total || k.totalOrders || 0, icon: 'shopping-bag', color: 'kpi-blue' },
        { label: 'Pending / Active', value: pending || k.pendingOrders || 0, icon: 'clock', color: 'kpi-amber' },
        { label: 'Delivered', value: delivered || k.completedOrders || 0, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Cancelled', value: cancelled || k.cancelledOrders || 0, icon: 'x-circle', color: 'kpi-red' }
      ];
    }
    case 'refunds': {
      const total = countDomRows(container);
      const pending = countDomRows(container, (r) => txt(r).includes('pending'));
      const approved = countDomRows(container, (r) => txt(r).includes('approved') || txt(r).includes('processed'));
      const rejected = countDomRows(container, (r) => txt(r).includes('rejected'));
      return [
        { label: 'Total Requests', value: total, icon: 'rotate-ccw', color: 'kpi-blue' },
        { label: 'Pending Review', value: pending, icon: 'clock', color: 'kpi-amber' },
        { label: 'Approved', value: approved, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Rejected', value: rejected, icon: 'x-circle', color: 'kpi-red' }
      ];
    }
    case 'support-tickets': {
      const total = countDomRows(container);
      const open = countDomRows(container, (r) => txt(r).includes('open'));
      const resolved = countDomRows(container, (r) => txt(r).includes('resolved') || txt(r).includes('closed'));
      const high = countDomRows(container, (r) => txt(r).includes('high') || txt(r).includes('urgent'));
      return [
        { label: 'Total Tickets', value: total, icon: 'life-buoy', color: 'kpi-blue' },
        { label: 'Open Tickets', value: open, icon: 'message-square', color: 'kpi-amber' },
        { label: 'Resolved', value: resolved, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'High Priority', value: high, icon: 'alert-circle', color: 'kpi-red' }
      ];
    }
    case 'delivery-management': {
      const slabs = Array.isArray(adminState?.slabs) ? adminState.slabs : [];
      const active = slabs.filter((s) => Number(s.is_available) === 1).length;
      const freeThresh = adminState?.settings?.free_delivery_threshold || 299;
      const maxRad = adminState?.settings?.max_delivery_radius_km || 10;
      return [
        { label: 'Total Slabs', value: slabs.length, icon: 'map-pin', color: 'kpi-blue' },
        { label: 'Active Slabs', value: active, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Max Radius (KM)', value: `${maxRad} km`, icon: 'navigation', color: 'kpi-purple' },
        { label: 'Free Delivery Above', value: `₹${freeThresh}`, icon: 'truck', color: 'kpi-amber' }
      ];
    }
    case 'service-zones': {
      const total = countDomRows(container);
      const cities = new Set(Array.from(container.querySelectorAll('tbody tr td:nth-child(2)')).map((td) => td.textContent.trim()).filter(Boolean)).size;
      return [
        { label: 'Service Zones', value: total, icon: 'globe', color: 'kpi-blue' },
        { label: 'Cities Covered', value: cities, icon: 'building-2', color: 'kpi-green' },
        { label: 'Active Zones', value: total, icon: 'check-circle-2', color: 'kpi-teal' },
        { label: 'Pincode Coverage', value: total ? 'Active' : 'None', icon: 'map', color: 'kpi-amber' }
      ];
    }
    case 'commission': {
      const rate = adminState?.settings?.default_commission_rate || 15;
      return [
        { label: 'Global Commission', value: `${rate}%`, icon: 'percent', color: 'kpi-blue' },
        { label: 'Admin Commission', value: `₹${Number(k.commission || 0).toFixed(0)}`, icon: 'wallet', color: 'kpi-green' },
        { label: 'Vendor Earnings', value: `₹${Number(k.vendorEarnings || 0).toFixed(0)}`, icon: 'store', color: 'kpi-purple' },
        { label: 'Platform Fee', value: `₹${adminState?.settings?.platform_fee || 5}`, icon: 'coins', color: 'kpi-amber' }
      ];
    }
    case 'tax-gst': {
      const total = countDomRows(container);
      return [
        { label: 'Tax & GST Rules', value: total, icon: 'receipt', color: 'kpi-blue' },
        { label: 'Default GST Rate', value: `${adminState?.settings?.tax_percentage || 5}%`, icon: 'percent', color: 'kpi-green' },
        { label: 'Active Rules', value: total, icon: 'check-circle-2', color: 'kpi-teal' },
        { label: 'Invoice Tax Mode', value: 'GST', icon: 'file-text', color: 'kpi-amber' }
      ];
    }
    case 'payments': {
      const total = countDomRows(container);
      return [
        { label: 'Total Sales', value: `₹${Number(k.totalSales || 0).toFixed(0)}`, icon: 'credit-card', color: 'kpi-blue' },
        { label: 'COD Records', value: total, icon: 'banknote', color: 'kpi-amber' },
        { label: 'Delivery Charges', value: `₹${Number(k.deliveryCharges || 0).toFixed(0)}`, icon: 'truck', color: 'kpi-green' },
        { label: 'Rider Payouts', value: `₹${Number(k.deliveryBoyEarnings || 0).toFixed(0)}`, icon: 'bike', color: 'kpi-purple' }
      ];
    }
    case 'coupons': {
      const total = countDomRows(container);
      const active = countDomRows(container, (r) => txt(r).includes('active') && !txt(r).includes('inactive'));
      return [
        { label: 'Total Coupons', value: total, icon: 'ticket', color: 'kpi-blue' },
        { label: 'Active Offers', value: active, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Inactive / Expired', value: Math.max(0, total - active), icon: 'clock', color: 'kpi-amber' },
        { label: 'Promo Engine', value: 'Live', icon: 'sparkles', color: 'kpi-purple' }
      ];
    }
    case 'banners': {
      const list = Array.isArray(window.__adminBannersList) ? window.__adminBannersList : [];
      const total = list.length;
      const active = list.filter((b) => Number(b.is_active) === 1).length;
      const inactive = Math.max(0, total - active);
      const placements = new Set(list.map((b) => b.placement || 'home_top')).size;
      return [
        { label: 'Total Banners', value: total, icon: 'image', color: 'kpi-blue' },
        { label: 'Active Banners', value: active, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Draft / Paused', value: inactive, icon: 'pause-circle', color: 'kpi-amber' },
        { label: 'Placements', value: placements, icon: 'layout', color: 'kpi-purple' }
      ];
    }
    case 'hero-videos': {
      const list = Array.isArray(window.__adminHeroVideosList) ? window.__adminHeroVideosList : [];
      const total = list.length;
      const active = list.filter((v) => Number(v.is_active) === 1).length;
      return [
        { label: 'Header Videos', value: total, icon: 'film', color: 'kpi-blue' },
        { label: 'Active Videos', value: active, icon: 'play-circle', color: 'kpi-green' },
        { label: 'Paused Videos', value: Math.max(0, total - active), icon: 'pause-circle', color: 'kpi-amber' },
        { label: 'Auto Sequence', value: 'Enabled', icon: 'list-ordered', color: 'kpi-purple' }
      ];
    }
    case 'reviews': {
      const total = countDomRows(container);
      const approved = countDomRows(container, (r) => txt(r).includes('approved'));
      return [
        { label: 'Total Reviews', value: total, icon: 'star', color: 'kpi-amber' },
        { label: 'Approved', value: approved, icon: 'check-circle-2', color: 'kpi-green' },
        { label: 'Pending / Flagged', value: Math.max(0, total - approved), icon: 'flag', color: 'kpi-red' },
        { label: 'Moderation', value: 'Active', icon: 'shield-check', color: 'kpi-blue' }
      ];
    }
    case 'audit-logs': {
      const total = countDomRows(container);
      const logins = countDomRows(container, (r) => txt(r).includes('login'));
      const creates = countDomRows(container, (r) => txt(r).includes('create') || txt(r).includes('update'));
      const deletes = countDomRows(container, (r) => txt(r).includes('delete') || txt(r).includes('clear'));
      return [
        { label: 'Total Events', value: total, icon: 'shield-check', color: 'kpi-blue' },
        { label: 'Auth Logins', value: logins, icon: 'log-in', color: 'kpi-green' },
        { label: 'Creates / Updates', value: creates, icon: 'edit-3', color: 'kpi-purple' },
        { label: 'Deletions / Resets', value: deletes, icon: 'trash-2', color: 'kpi-red' }
      ];
    }
    case 'admin-users': {
      const total = countDomRows(container);
      const active = countDomRows(container, (r) => txt(r).includes('active'));
      const superAdmins = countDomRows(container, (r) => txt(r).includes('super_admin'));
      return [
        { label: 'Admin Accounts', value: total, icon: 'user-cog', color: 'kpi-blue' },
        { label: 'Active Admins', value: active, icon: 'user-check', color: 'kpi-green' },
        { label: 'Super Admins', value: superAdmins, icon: 'shield', color: 'kpi-amber' },
        { label: 'RBAC Roles', value: 4, icon: 'key', color: 'kpi-purple' }
      ];
    }
    case 'trash': {
      const total = countDomRows(container);
      return [
        { label: 'Items in Trash', value: total, icon: 'trash-2', color: 'kpi-red' },
        { label: 'Recoverable', value: total, icon: 'rotate-ccw', color: 'kpi-green' },
        { label: 'Soft Delete', value: 'Enabled', icon: 'shield-check', color: 'kpi-blue' },
        { label: 'Retention', value: 'Manual', icon: 'archive', color: 'kpi-amber' }
      ];
    }
    default:
      return null;
  }
}

function injectSectionKPIs(forceRefresh = false) {
  const container = document.getElementById('moduleContainer');
  if (!container || currentModule === 'dashboard') return;
  const existing = container.querySelector('.section-kpi-grid');
  if (existing && !forceRefresh) return;
  const panel = container.querySelector('.card-panel');
  if (!panel || panel.textContent.trim() === 'Loading...') return; // wait until async content finishes rendering

  const cards = buildSectionKPICards(currentModule, container);
  if (!cards || !cards.length) return;

  const grid = existing || document.createElement('div');
  grid.className = 'kpi-grid section-kpi-grid';
  grid.style.marginBottom = '20px';
  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="kpi-card">
        <div class="kpi-info">
          <p>${c.label}</p>
          <h3>${typeof c.value === 'number' ? c.value.toLocaleString() : c.value}</h3>
        </div>
        <div class="kpi-icon-wrap ${c.color}"><i data-lucide="${c.icon}"></i></div>
      </div>`
    )
    .join('');

  if (!existing) {
    container.insertBefore(grid, container.firstChild);
  }
  if (window.lucide) window.lucide.createIcons();
}

// -----------------------------------------------------------------------------
// 8. UNIVERSAL SEARCH & FILTER TOOLBAR FOR ALL SECTIONS
// -----------------------------------------------------------------------------
const SECTION_FILTER_CONFIG = {
  customers: [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['blocked', 'Blocked']] }
  ],
  vendors: [
    { id: 'cat', label: 'Category', options: [['', 'All Categories'], ['food', 'Food'], ['grocery', 'Grocery'], ['ecommerce', 'E-Commerce'], ['service', 'Service Based']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['approved', 'Approved'], ['pending', 'Pending'], ['rejected', 'Rejected']] }
  ],
  'delivery-boys': [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['online', 'Online'], ['approved', 'Approved'], ['pending', 'Pending']] },
    { id: 'vehicle', label: 'Vehicle', options: [['', 'All Vehicles'], ['bike', 'Bike'], ['scooter', 'Scooter'], ['ev', 'EV'], ['cycle', 'Cycle']] }
  ],
  categories: [
    { id: 'cat', label: 'Vertical', options: [['', 'All Verticals'], ['food', 'Food'], ['grocery', 'Grocery'], ['ecommerce', 'E-Commerce'], ['service', 'Service Based']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['inactive', 'Inactive']] }
  ],
  products: [
    { id: 'type', label: 'Type', options: [['', 'All Types'], ['veg', 'Veg'], ['non-veg', 'Non-Veg'], ['service', 'Service']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['approved', 'Approved'], ['pending', 'Pending']] }
  ],
  orders: [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['placed', 'Placed'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']] }
  ],
  banners: [
    { id: 'cat', label: 'Vertical', options: [['', 'All Verticals'], ['all', 'All'], ['food', 'Food'], ['grocery', 'Grocery'], ['ecommerce', 'E-Commerce'], ['services', 'Services']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['inactive', 'Inactive']] }
  ],
  'hero-videos': [
    { id: 'cat', label: 'Vertical', options: [['', 'All Verticals'], ['all', 'All'], ['food', 'Food'], ['grocery', 'Grocery'], ['ecommerce', 'E-Commerce'], ['services', 'Services']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['inactive', 'Inactive']] }
  ],
  coupons: [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['inactive', 'Inactive']] }
  ],
  reviews: [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['approved', 'Approved'], ['pending', 'Pending'], ['flagged', 'Flagged']] }
  ],
  refunds: [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']] }
  ],
  'support-tickets': [
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['open', 'Open'], ['resolved', 'Resolved']] },
    { id: 'priority', label: 'Priority', options: [['', 'All Priority'], ['high', 'High'], ['normal', 'Normal']] }
  ],
  'audit-logs': [
    { id: 'action', label: 'Action', options: [['', 'All Actions'], ['login', 'Login'], ['create', 'Create'], ['update', 'Update'], ['delete', 'Delete'], ['clear_all_data', 'Clear All']] }
  ],
  'admin-users': [
    { id: 'role', label: 'Role', options: [['', 'All Roles'], ['super_admin', 'Super Admin'], ['admin', 'Admin'], ['manager', 'Manager'], ['support', 'Support']] },
    { id: 'status', label: 'Status', options: [['', 'All Status'], ['active', 'Active'], ['blocked', 'Blocked']] }
  ],
  'service-zones': [],
  'tax-gst': [],
  payments: [],
  trash: []
};

function getFilterableItems(container, mod) {
  if (mod === 'banners') {
    const grid = container.querySelector('.card-panel > div[style*="grid-template-columns"]');
    return grid ? Array.from(grid.children) : [];
  }
  if (mod === 'hero-videos') {
    const body = document.getElementById('heroVideosBody');
    const grid = body ? body.querySelector('div[style*="grid-template-columns"]') : null;
    return grid ? Array.from(grid.children) : [];
  }
  if (mod === 'categories') {
    const grid = container.querySelector('.card-panel div[style*="minmax(360px"]');
    if (grid) return Array.from(grid.children);
  }
  return Array.from(container.querySelectorAll('tbody tr')).filter(
    (tr) => !tr.textContent.includes('No ') && tr.querySelectorAll('td').length > 1
  );
}

function applySectionFilters() {
  const container = document.getElementById('moduleContainer');
  if (!container) return;
  const searchVal = (document.getElementById('secFilterSearch')?.value || '').trim().toLowerCase();
  const selects = Array.from(document.querySelectorAll('.sec-filter-select'));
  const activeSelects = selects.map((s) => s.value.trim().toLowerCase()).filter(Boolean);
  const sortVal = document.getElementById('secSortSelect')?.value || '';

  const items = getFilterableItems(container, currentModule);

  // Sort table rows if a Sort By option is chosen
  if (sortVal && items.length && items[0].tagName === 'TR' && items[0].parentElement) {
    const tbody = items[0].parentElement;
    const sorted = [...items].sort((a, b) => {
      if (currentModule === 'products') {
        const getCell = (tr, idx) => (tr.querySelectorAll('td')[idx]?.textContent || '').trim();
        const num = (s) => parseFloat(s.replace(/[^0-9.-]/g, '')) || 0;
        if (sortVal === 'name_asc') return getCell(a, 2).localeCompare(getCell(b, 2));
        if (sortVal === 'name_desc') return getCell(b, 2).localeCompare(getCell(a, 2));
        if (sortVal === 'price_asc') return num(getCell(a, 5)) - num(getCell(b, 5));
        if (sortVal === 'price_desc') return num(getCell(b, 5)) - num(getCell(a, 5));
        if (sortVal === 'stock_asc') return num(getCell(a, 6)) - num(getCell(b, 6));
        if (sortVal === 'stock_desc') return num(getCell(b, 6)) - num(getCell(a, 6));
      } else {
        const ta = (a.textContent || '').trim();
        const tb = (b.textContent || '').trim();
        if (sortVal === 'name_asc') return ta.localeCompare(tb);
        if (sortVal === 'name_desc') return tb.localeCompare(ta);
      }
      return 0;
    });
    isMutatingEnterpriseUI = true;
    try {
      sorted.forEach((tr) => tbody.appendChild(tr));
    } finally {
      isMutatingEnterpriseUI = false;
    }
  }

  let visible = 0;

  items.forEach((el) => {
    const text = (el.textContent || '').toLowerCase();
    const matchSearch = !searchVal || text.includes(searchVal);
    const matchSelects = activeSelects.every((val) => {
      if (val === 'active') return /\bactive\b/.test(text);
      if (val === 'inactive') return /\binactive\b|\bpaused\b/.test(text);
      if (val === 'non-veg') return text.includes('non-veg');
      if (val === 'veg') return /\bveg\b/.test(text) && !text.includes('non-veg');
      return text.includes(val);
    });
    const show = matchSearch && matchSelects;
    el.style.display = show ? '' : 'none';
    if (show) visible++;
  });

  const countEl = document.getElementById('secFilterCount');
  if (countEl) {
    const nextText = `Showing ${visible} of ${items.length}`;
    if (countEl.textContent !== nextText) {
      countEl.textContent = nextText;
    }
  }
}

function resetSectionFilters() {
  const searchEl = document.getElementById('secFilterSearch');
  if (searchEl) searchEl.value = '';
  document.querySelectorAll('.sec-filter-select').forEach((s) => (s.value = ''));
  const sortEl = document.getElementById('secSortSelect');
  if (sortEl) sortEl.value = '';
  applySectionFilters();
}

function getDynamicSectionFilters(mod) {
  const base = [...(SECTION_FILTER_CONFIG[mod] || [])];
  if (mod === 'products' && Array.isArray(window._loadedProducts)) {
    const cats = [...new Set(window._loadedProducts.map((p) => (p.category_name || p.category || '').trim()).filter(Boolean))].sort();
    if (cats.length) {
      base.unshift({
        id: 'category',
        label: 'Category',
        options: [['', 'All Categories'], ...cats.map((c) => [c.toLowerCase(), c])]
      });
    }
  }
  return base;
}

function injectSectionFilterBar(forceRefresh = false) {
  const container = document.getElementById('moduleContainer');
  if (!container || currentModule === 'dashboard') return;
  if (!(currentModule in SECTION_FILTER_CONFIG)) return;
  const panel = container.querySelector('.card-panel');
  if (!panel || panel.textContent.trim() === 'Loading...') return;

  const existing = container.querySelector('.section-filter-bar');
  if (existing && !forceRefresh) {
    applySectionFilters();
    return;
  }
  if (existing) existing.remove();

  const filters = getDynamicSectionFilters(currentModule);
  const sortOptions =
    currentModule === 'products'
      ? [
          ['', 'Sort By: Default'],
          ['name_asc', 'Name (A - Z)'],
          ['name_desc', 'Name (Z - A)'],
          ['price_asc', 'Price: Low to High'],
          ['price_desc', 'Price: High to Low'],
          ['stock_asc', 'Stock: Low to High'],
          ['stock_desc', 'Stock: High to Low']
        ]
      : [
          ['', 'Sort By: Default'],
          ['name_asc', 'Name (A - Z)'],
          ['name_desc', 'Name (Z - A)']
        ];

  const bar = document.createElement('div');
  bar.className = 'section-filter-bar';
  bar.style.cssText =
    'display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:12px 14px; margin-bottom:14px; background:var(--bg-canvas); border:1px solid var(--border-color); border-radius:10px;';

  bar.innerHTML = `
    <div style="flex:1; min-width:200px; position:relative;">
      <input type="text" id="secFilterSearch" class="form-control" placeholder="Search in ${currentModule.replace(/-/g, ' ')}..." oninput="applySectionFilters()" style="padding-left:12px; min-height:38px;" />
    </div>
    ${filters
      .map(
        (f) => `
      <select class="form-control sec-filter-select" data-filter-id="${f.id}" onchange="applySectionFilters()" style="width:auto; min-width:140px; min-height:38px;">
        ${f.options.map(([val, label]) => `<option value="${val}">${label}</option>`).join('')}
      </select>`
      )
      .join('')}
    <select id="secSortSelect" class="form-control" onchange="applySectionFilters()" style="width:auto; min-width:155px; min-height:38px;">
      ${sortOptions.map(([val, label]) => `<option value="${val}">${label}</option>`).join('')}
    </select>
    <span id="secFilterCount" style="font-size:12px; font-weight:600; color:var(--text-muted); white-space:nowrap;"></span>
    <button type="button" class="btn-outline" onclick="resetSectionFilters()" style="min-height:38px; padding:6px 12px; font-size:12px;">Reset</button>
  `;

  const panelHeader = panel.querySelector('.panel-header');
  if (panelHeader && panelHeader.nextSibling) {
    panel.insertBefore(bar, panelHeader.nextSibling);
  } else {
    panel.insertBefore(bar, panel.firstChild);
  }
  applySectionFilters();
}

let isMutatingEnterpriseUI = false;
document.addEventListener('DOMContentLoaded', () => {
  const mc = document.getElementById('moduleContainer');
  if (!mc) return;
  const unifiedObserver = new MutationObserver((mutations) => {
    if (isMutatingEnterpriseUI) return;
    const touchedBody = mutations.some((m) => m.target && m.target.id === 'heroVideosBody');
    isMutatingEnterpriseUI = true;
    try {
      injectSectionKPIs(touchedBody);
      injectSectionFilterBar(touchedBody);
    } finally {
      isMutatingEnterpriseUI = false;
    }
  });
  unifiedObserver.observe(mc, { childList: true, subtree: true });
});

// -----------------------------------------------------------------------------
// 9. PRODUCT VIEW MODAL & VENDOR INVENTORY INSIDE VENDOR DETAILS
// -----------------------------------------------------------------------------
async function openProductViewModal(productId) {
  let products = Array.isArray(window._loadedProducts) ? window._loadedProducts : [];
  let prod = products.find((p) => String(p.id) === String(productId));
  if (!prod) {
    try {
      const res = await apiRequest('/admin/products');
      products = res.products || [];
      window._loadedProducts = products;
      prod = products.find((p) => String(p.id) === String(productId));
    } catch (_) {}
  }
  if (!prod) {
    return showToast('Product details not found.');
  }

  const titleEl = document.getElementById('pvModalTitle');
  const bodyEl = document.getElementById('pvModalBody');
  if (titleEl) titleEl.textContent = prod.name || 'Product Details';

  const displayImg =
    prod.ai_generated_image_url ||
    prod.image_url ||
    prod.raw_image_url ||
    'https://placehold.co/240x240/F8FAFC/64748B?text=Product';

  let variations = prod.variations;
  if (typeof variations === 'string') {
    try { variations = JSON.parse(variations); } catch { variations = null; }
  }
  let addons = prod.addons;
  if (typeof addons === 'string') {
    try { addons = JSON.parse(addons); } catch { addons = null; }
  }

  if (bodyEl) {
    bodyEl.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; gap:18px; margin-bottom:18px;">
        <img src="${displayImg}" onerror="this.onerror=null; this.src='https://placehold.co/240x240/F8FAFC/64748B?text=Product';"
             style="width:140px; height:140px; object-fit:cover; border-radius:12px; border:1px solid var(--border-color); flex-shrink:0;" />
        <div style="flex:1; min-width:220px;">
          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <span class="status-badge badge-${prod.approval_status || 'approved'}">${(prod.approval_status || 'approved').toUpperCase()}</span>
            <span class="status-badge" style="background:var(--bg-canvas); color:var(--text-dark);">${prod.food_type === 'veg' ? 'Veg' : prod.food_type === 'non_veg' ? 'Non-Veg' : 'Service / Item'}</span>
            ${prod.ai_generated_image_url ? '<span class="status-badge" style="background:#FEF3C7; color:#D97706;">AI Image</span>' : ''}
          </div>
          <h3 style="margin:0 0 6px; font-size:18px;">${prod.name}</h3>
          <p style="margin:0 0 10px; font-size:13px; color:var(--text-muted); line-height:1.45;">${prod.description || 'No description provided.'}</p>
          <div style="display:flex; flex-wrap:wrap; gap:16px; font-size:13.5px;">
            <div><strong>Selling Price:</strong> <span style="color:#16A34A; font-weight:800;">₹${prod.price}</span></div>
            ${prod.discount_price ? `<div><strong>Discount / Offer:</strong> ₹${prod.discount_price}</div>` : ''}
            <div><strong>Stock:</strong> <span style="font-weight:700; color:${Number(prod.stock) <= 10 ? '#DC2626' : 'var(--text-dark)'};">${prod.stock ?? 0} ${prod.unit || ''}</span></div>
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:12px; padding:14px; background:var(--bg-canvas); border-radius:10px; border:1px solid var(--border-color); margin-bottom:14px;">
        <div><div style="font-size:11px; color:var(--text-muted);">VENDOR</div><strong>${prod.vendor_name || prod.vendor || `Vendor #${prod.vendor_id}`}</strong></div>
        <div><div style="font-size:11px; color:var(--text-muted);">CATEGORY</div><strong>${prod.category_name || prod.category || `Category #${prod.category_id}`}</strong></div>
        <div><div style="font-size:11px; color:var(--text-muted);">PRODUCT ID</div><strong>#${prod.id}</strong></div>
        <div><div style="font-size:11px; color:var(--text-muted);">AVAILABILITY</div><strong>${Number(prod.is_available) === 0 ? 'Unavailable' : 'Available'}</strong></div>
      </div>

      ${Array.isArray(variations) && variations.length ? `
        <div style="margin-bottom:12px;">
          <strong style="font-size:12.5px; display:block; margin-bottom:6px;">Variations</strong>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${variations.map((v) => `<span style="padding:4px 10px; border-radius:8px; border:1px solid var(--border-color); font-size:12px;">${v.name || v.label || 'Option'}: ₹${v.price || prod.price}</span>`).join('')}
          </div>
        </div>` : ''}

      ${Array.isArray(addons) && addons.length ? `
        <div style="margin-bottom:12px;">
          <strong style="font-size:12.5px; display:block; margin-bottom:6px;">Add-ons</strong>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${addons.map((a) => `<span style="padding:4px 10px; border-radius:8px; border:1px solid var(--border-color); font-size:12px;">${a.name || 'Add-on'}: +₹${a.price || 0}</span>`).join('')}
          </div>
        </div>` : ''}

      ${prod.ai_generated_video_url ? `
        <div style="margin-top:10px;">
          <a href="${prod.ai_generated_video_url}" target="_blank" class="btn-outline" style="font-size:12px;">Watch Product AI Video</a>
        </div>` : ''}
    `;
  }
  openModal('productViewModal');
}

const originalInspectVendorKyc = window.inspectVendorKyc;
window.inspectVendorKyc = async function (vendorId) {
  if (typeof originalInspectVendorKyc === 'function') {
    originalInspectVendorKyc(vendorId);
  }
  const bodyEl = document.getElementById('kycModalBody');
  if (!bodyEl) return;

  const invWrapper = document.createElement('div');
  invWrapper.id = 'vendorInventorySection';
  invWrapper.style.cssText = 'margin-top:20px; padding-top:16px; border-top:1px solid var(--border-color);';
  invWrapper.innerHTML = '<div style="font-size:12.5px; color:var(--text-muted);">Loading vendor product inventory...</div>';
  bodyEl.appendChild(invWrapper);

  try {
    let products = Array.isArray(window._loadedProducts) ? window._loadedProducts : [];
    if (!products.length) {
      const res = await apiRequest('/admin/products');
      products = res.products || [];
      window._loadedProducts = products;
    }
    const vProducts = products.filter((p) => String(p.vendor_id) === String(vendorId));
    const inStock = vProducts.filter((p) => Number(p.stock) > 10).length;
    const lowStock = vProducts.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 10).length;
    const outStock = vProducts.filter((p) => Number(p.stock) <= 0).length;

    invWrapper.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
        <h4 style="margin:0; font-size:14.5px; color:var(--text-dark);">Vendor Inventory (${vProducts.length} Products)</h4>
        <div style="display:flex; flex-wrap:wrap; gap:6px; font-size:11.5px; font-weight:700;">
          <span style="padding:3px 9px; border-radius:10px; background:#EFF6FF; color:#2563EB;">Total: ${vProducts.length}</span>
          <span style="padding:3px 9px; border-radius:10px; background:#DCFCE7; color:#15803D;">In Stock: ${inStock}</span>
          <span style="padding:3px 9px; border-radius:10px; background:#FEF3C7; color:#B45309;">Low Stock: ${lowStock}</span>
          <span style="padding:3px 9px; border-radius:10px; background:#FEE2E2; color:#B91C1C;">Out: ${outStock}</span>
        </div>
      </div>
      ${
        vProducts.length === 0
          ? '<div style="padding:18px; text-align:center; background:var(--bg-canvas); border-radius:10px; font-size:12.5px; color:var(--text-muted);">This vendor has not added any products yet.</div>'
          : `<div class="custom-table-wrapper" style="max-height:260px; overflow-y:auto;">
              <table class="custom-table">
                <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  ${vProducts
                    .map(
                      (p) => `
                    <tr>
                      <td><b>${p.name}</b></td>
                      <td>${p.category_name || p.category || 'General'}</td>
                      <td>₹${p.price}</td>
                      <td style="font-weight:700; color:${Number(p.stock) <= 10 ? '#DC2626' : '#15803D'};">${p.stock ?? 0}</td>
                      <td><span class="status-badge badge-${p.approval_status || 'approved'}">${(p.approval_status || 'approved').toUpperCase()}</span></td>
                      <td><button class="btn-outline" style="padding:3px 8px; font-size:11px;" onclick="openProductViewModal(${p.id})">View</button></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    `;
  } catch (err) {
    invWrapper.innerHTML = `<div style="font-size:12.5px; color:#DC2626;">Could not load vendor inventory.</div>`;
  }
};

async function openVendorInventoryModal(vendorId) {
  const vendor = (Array.isArray(allLoadedVendors) ? allLoadedVendors : []).find((v) => String(v.id) === String(vendorId));
  if (!vendor) return showToast('Vendor not found.');

  const titleEl = document.getElementById('viModalTitle');
  const subEl = document.getElementById('viModalSub');
  const bodyEl = document.getElementById('viModalBody');

  if (titleEl) titleEl.textContent = `${vendor.business_name || 'Vendor'} — Details & Inventory`;
  if (subEl) subEl.textContent = `${(vendor.vendor_category || 'food').toUpperCase()} • ${vendor.phone || '—'} • ${vendor.email || '—'}`;
  if (bodyEl) bodyEl.innerHTML = '<div style="padding:24px; text-align:center; color:var(--text-muted);">Loading vendor inventory...</div>';

  openModal('vendorInventoryModal');

  try {
    let products = Array.isArray(window._loadedProducts) ? window._loadedProducts : [];
    if (!products.length) {
      const res = await apiRequest('/admin/products');
      products = res.products || [];
      window._loadedProducts = products;
    }
    const vProducts = products.filter((p) => String(p.vendor_id) === String(vendorId));
    const inStock = vProducts.filter((p) => Number(p.stock) > 10).length;
    const lowStock = vProducts.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 10).length;
    const outStock = vProducts.filter((p) => Number(p.stock) <= 0).length;

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px; padding:12px; background:var(--bg-canvas); border-radius:10px; border:1px solid var(--border-color); margin-bottom:16px;">
          <div><div style="font-size:11px; color:var(--text-muted);">OWNER / LEGAL</div><strong>${vendor.legal_name || vendor.owner_name || vendor.business_name}</strong></div>
          <div><div style="font-size:11px; color:var(--text-muted);">COMMISSION</div><strong>${vendor.commission_rate || 15}%</strong></div>
          <div><div style="font-size:11px; color:var(--text-muted);">STORE STATUS</div><strong>${vendor.is_open ? 'OPEN' : 'CLOSED'}</strong></div>
          <div><div style="font-size:11px; color:var(--text-muted);">APPROVAL</div><strong>${(vendor.approval_status || 'pending').toUpperCase()}</strong></div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <h4 style="margin:0; font-size:15px;">Products &amp; Inventory (${vProducts.length})</h4>
          <div style="display:flex; flex-wrap:wrap; gap:6px; font-size:11.5px; font-weight:700;">
            <span style="padding:3px 9px; border-radius:10px; background:#EFF6FF; color:#2563EB;">Total: ${vProducts.length}</span>
            <span style="padding:3px 9px; border-radius:10px; background:#DCFCE7; color:#15803D;">In Stock: ${inStock}</span>
            <span style="padding:3px 9px; border-radius:10px; background:#FEF3C7; color:#B45309;">Low Stock: ${lowStock}</span>
            <span style="padding:3px 9px; border-radius:10px; background:#FEE2E2; color:#B91C1C;">Out: ${outStock}</span>
          </div>
        </div>

        ${
          vProducts.length === 0
            ? '<div style="padding:24px; text-align:center; background:var(--bg-canvas); border-radius:10px; font-size:13px; color:var(--text-muted);">This vendor has not added any products yet.</div>'
            : `<div class="custom-table-wrapper" style="max-height:360px; overflow-y:auto;">
                <table class="custom-table">
                  <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    ${vProducts
                      .map(
                        (p) => `
                      <tr>
                        <td><b>${p.name}</b></td>
                        <td>${p.category_name || p.category || 'General'}</td>
                        <td>₹${p.price}</td>
                        <td style="font-weight:700; color:${Number(p.stock) <= 10 ? '#DC2626' : '#15803D'};">${p.stock ?? 0}</td>
                        <td><span class="status-badge badge-${p.approval_status || 'approved'}">${(p.approval_status || 'approved').toUpperCase()}</span></td>
                        <td><button class="btn-outline" style="padding:3px 8px; font-size:11px;" onclick="openProductViewModal(${p.id})">View</button></td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      `;
    }
  } catch (err) {
    if (bodyEl) bodyEl.innerHTML = `<div style="color:#DC2626; font-size:13px;">Could not load vendor inventory.</div>`;
  }
}
