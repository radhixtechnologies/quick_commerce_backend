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
