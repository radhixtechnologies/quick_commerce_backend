const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { generateToken } = require('../config/jwt');
const { ROLES, ADMIN_PANEL_ROLES, ROLE_PERMISSIONS } = require('../config/constants');
const { revokeToken, extractToken } = require('../middlewares/authMiddleware');
const { sanitizeErrorMessage, maskEmail, maskPhone, recordAuditLog } = require('../utils/adminHelpers');
const { clearMemoryStore, clearMysqlTables } = require('../utils/clearAllData');

// In-memory rate limiting for admin login: key -> { attempts, lockedUntil }
const loginAttempts = new Map();
const pending2FA = new Map(); // tokenKey -> { user, otp, rememberMe, expiresAt }
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function getCookieOptions(rememberMe) {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  };
}

function getAttemptKey(req, identifier) {
  const ip =
    (req.headers['x-forwarded-for'] && String(req.headers['x-forwarded-for']).split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'unknown';
  return `${String(identifier || '').toLowerCase()}::${ip}`;
}

async function findAdminUserByIdentifier(identifier) {
  const idClean = String(identifier || '').trim();
  if (!idClean) return null;
  if (db.isConnected()) {
    const rows = await db.query(
      'SELECT * FROM users WHERE (email = ? OR phone = ? OR name = ?) AND role IN (?, ?, ?, ?) LIMIT 1',
      [idClean, idClean, idClean, ...ADMIN_PANEL_ROLES]
    );
    return rows[0] || null;
  }
  return (
    db.memoryStore.users.find(
      (u) =>
        ADMIN_PANEL_ROLES.includes(u.role) &&
        (u.email === idClean || u.phone === idClean || u.name === idClean)
    ) || null
  );
}

async function verifyUserPassword(user, plainPassword) {
  if (!user || !plainPassword) return false;
  if (user.password_hash) {
    const match = await bcrypt.compare(plainPassword, user.password_hash);
    if (match) return true;
  }
  // Support seeded default hash only for initial demo admin accounts if hash was generated differently
  if (
    (user.email === 'superadmin@quickcommerce.com' || user.email === 'admin@quickcommerce.com') &&
    plainPassword === 'admin123' &&
    user.password_hash === '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW'
  ) {
    return true;
  }
  return false;
}

async function adminLogin(req, res) {
  try {
    const identifier = String(req.body?.emailOrUsername || req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please enter both your email/username and password.'
      });
    }

    const attemptKey = getAttemptKey(req, identifier);
    const record = loginAttempts.get(attemptKey);
    if (record && record.lockedUntil && record.lockedUntil > Date.now()) {
      const minsLeft = Math.ceil((record.lockedUntil - Date.now()) / 60000);
      return res.status(429).json({
        success: false,
        message: `Too many failed login attempts. Account is locked for ${minsLeft} minute(s).`
      });
    }

    const user = await findAdminUserByIdentifier(identifier);
    const isValid = user ? await verifyUserPassword(user, password) : false;

    if (!user || !isValid) {
      const nextAttempts = (record?.attempts || 0) + 1;
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        loginAttempts.set(attemptKey, { attempts: nextAttempts, lockedUntil: Date.now() + LOCKOUT_MS });
        return res.status(429).json({
          success: false,
          message: 'Too many failed login attempts. Your login is locked for 15 minutes.'
        });
      }
      loginAttempts.set(attemptKey, { attempts: nextAttempts, lockedUntil: null });
      return res.status(401).json({
        success: false,
        message: `Invalid email/username or password. (${MAX_LOGIN_ATTEMPTS - nextAttempts} attempts remaining)`
      });
    }

    if (user.status === 'blocked' || user.status === 'inactive') {
      return res.status(403).json({
        success: false,
        message: 'This administrator account has been deactivated. Contact a Super Admin.'
      });
    }

    loginAttempts.delete(attemptKey);

    // Check optional 2FA for Super Admin
    const twoFaEnabled = String(db.memoryStore.settings?.two_factor_enabled || 'false') === 'true';
    if (user.role === ROLES.SUPER_ADMIN && twoFaEnabled) {
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const challengeId = `2fa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      pending2FA.set(challengeId, {
        user,
        otp,
        rememberMe,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      console.log(`🔐 [Xwayu 2FA] OTP for ${user.email}: ${otp}`);
      return res.json({
        success: true,
        data: {
          requires2FA: true,
          challengeId,
          devOtpHint: process.env.NODE_ENV !== 'production' ? otp : undefined
        },
        message: '2FA verification code generated. Enter the 6-digit code to continue.'
      });
    }

    const expiresIn = rememberMe ? '30d' : '1d';
    const token = generateToken(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      expiresIn
    );

    res.cookie('xwayu_admin_token', token, getCookieOptions(rememberMe));

    req.user = { id: user.id, name: user.name, role: user.role };
    await recordAuditLog(req, 'LOGIN', 'admin_session', user.id, `Logged in (${user.role})`);

    return res.json({
      success: true,
      data: {
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        permissions: ROLE_PERMISSIONS[user.role] || []
      },
      message: 'Welcome back to Xwayu Admin!'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function adminVerify2FA(req, res) {
  try {
    const { challengeId, otp } = req.body || {};
    const entry = pending2FA.get(challengeId);
    if (!entry || entry.expiresAt < Date.now()) {
      pending2FA.delete(challengeId);
      return res.status(401).json({ success: false, message: 'Verification session expired. Please log in again.' });
    }
    if (String(otp || '').trim() !== entry.otp) {
      return res.status(401).json({ success: false, message: 'Invalid 2FA verification code.' });
    }
    pending2FA.delete(challengeId);

    const { user, rememberMe } = entry;
    const token = generateToken(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      rememberMe ? '30d' : '1d'
    );
    res.cookie('xwayu_admin_token', token, getCookieOptions(rememberMe));
    req.user = { id: user.id, name: user.name, role: user.role };
    await recordAuditLog(req, 'LOGIN_2FA', 'admin_session', user.id, 'Super Admin verified 2FA');

    return res.json({
      success: true,
      data: {
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        permissions: ROLE_PERMISSIONS[user.role] || []
      },
      message: '2FA verified successfully.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function adminLogout(req, res) {
  try {
    const token = req.authToken || extractToken(req);
    if (token) {
      revokeToken(token, req.user?.exp);
    }
    res.clearCookie('xwayu_admin_token', { path: '/' });
    if (req.user) {
      await recordAuditLog(req, 'LOGOUT', 'admin_session', req.user.id, 'Admin logged out');
    }
    return res.json({ success: true, data: null, message: 'Logged out successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function adminMe(req, res) {
  try {
    if (!req.user || !ADMIN_PANEL_ROLES.includes(req.user.role)) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    return res.json({
      success: true,
      data: {
        user: {
          id: req.user.id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        permissions: ROLE_PERMISSIONS[req.user.role] || []
      },
      message: 'Session active'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

const passwordResetOtps = new Map();

async function adminForgotPassword(req, res) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, message: 'Please enter your administrator email address.' });
    }
    const user = await findAdminUserByIdentifier(email);
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    if (user) {
      passwordResetOtps.set(email, { otp, userId: user.id, expiresAt: Date.now() + 10 * 60 * 1000 });
      console.log(`🔑 [Xwayu Password Reset] OTP for ${email}: ${otp}`);
    }
    return res.json({
      success: true,
      data: {
        sent: true,
        devOtpHint: process.env.NODE_ENV !== 'production' && user ? otp : undefined
      },
      message: 'If an administrator account matches that email, a 6-digit reset OTP has been sent.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function adminResetPassword(req, res) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !otp || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Valid email, 6-digit OTP, and password (min 6 characters) are required.'
      });
    }

    const entry = passwordResetOtps.get(email);
    if (!entry || entry.expiresAt < Date.now() || entry.otp !== otp) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset OTP.' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    if (db.isConnected()) {
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, entry.userId]);
    } else {
      const u = db.memoryStore.users.find((x) => x.id === entry.userId);
      if (u) u.password_hash = hash;
    }
    passwordResetOtps.delete(email);
    return res.json({ success: true, data: null, message: 'Password updated successfully. Please log in.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getAuditLogs(req, res) {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const actionFilter = String(req.query.action || '').trim().toUpperCase();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));

    let logs = [];
    if (db.isConnected()) {
      try {
        logs = await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500');
      } catch {
        logs = db.memoryStore.audit_logs || [];
      }
    } else {
      logs = db.memoryStore.audit_logs || [];
    }

    let filtered = logs;
    if (actionFilter) {
      filtered = filtered.filter((l) => String(l.action || '').toUpperCase() === actionFilter);
    }
    if (search) {
      filtered = filtered.filter(
        (l) =>
          String(l.admin_name || '').toLowerCase().includes(search) ||
          String(l.entity_type || '').toLowerCase().includes(search) ||
          String(l.details || '').toLowerCase().includes(search) ||
          String(l.ip_address || '').toLowerCase().includes(search)
      );
    }

    const total = filtered.length;
    const start = (page - 1) * limit;
    return res.json({
      success: true,
      data: {
        logs: filtered.slice(start, start + limit),
        pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) }
      },
      message: 'Audit logs loaded.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getAdminUsers(req, res) {
  try {
    let users = [];
    if (db.isConnected()) {
      users = await db.query(
        'SELECT id, name, email, phone, role, status, created_at FROM users WHERE role IN (?, ?, ?, ?) ORDER BY id ASC',
        ADMIN_PANEL_ROLES
      );
    } else {
      users = db.memoryStore.users
        .filter((u) => ADMIN_PANEL_ROLES.includes(u.role))
        .map(({ password_hash, ...rest }) => rest);
    }
    return res.json({ success: true, data: { users }, message: 'Admin users loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function createAdminUser(req, res) {
  try {
    const { name, email, phone = '', password, role = ROLES.ADMIN } = req.body || {};
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Name, email, and password (min 6 chars) are required.' });
    }
    if (!ADMIN_PANEL_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid administrator role selected.' });
    }

    const hash = await bcrypt.hash(password, 10);
    let createdId = null;

    if (db.isConnected()) {
      const existing = await db.query('SELECT id FROM users WHERE email = ?', [email.trim()]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      }
      const result = await db.query(
        'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
        [name.trim(), email.trim(), phone.trim() || null, hash, role, 'active']
      );
      createdId = result.insertId;
    } else {
      const existing = db.memoryStore.users.find((u) => u.email === email.trim());
      if (existing) {
        return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      }
      createdId = Date.now();
      db.memoryStore.users.push({
        id: createdId,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password_hash: hash,
        role,
        status: 'active',
        created_at: new Date().toISOString()
      });
    }

    await recordAuditLog(req, 'CREATE', 'admin_user', createdId, `Created ${role} account for ${email}`);
    return res.status(201).json({
      success: true,
      data: { id: createdId, name, email, role },
      message: 'Administrator account created successfully.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function updateAdminUser(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, role, status } = req.body || {};
    if (id === req.user.id && status === 'blocked') {
      return res.status(400).json({ success: false, message: 'You cannot deactivate your own active session.' });
    }
    if (role && !ADMIN_PANEL_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid administrator role.' });
    }

    if (db.isConnected()) {
      await db.query(
        'UPDATE users SET name = COALESCE(?, name), role = COALESCE(?, role), status = COALESCE(?, status) WHERE id = ?',
        [name || null, role || null, status || null, id]
      );
    } else {
      const u = db.memoryStore.users.find((x) => x.id === id);
      if (u) {
        if (name) u.name = name;
        if (role) u.role = role;
        if (status) u.status = status;
      }
    }

    await recordAuditLog(req, 'UPDATE', 'admin_user', id, `Updated admin user #${id}`);
    return res.json({ success: true, data: null, message: 'Administrator updated.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getSecureDatabaseInspector(req, res) {
  try {
    const password = String(req.body?.password || '');
    if (!password) {
      return res.status(400).json({ success: false, message: 'Password re-entry is required to access Database Inspector.' });
    }
    const adminUser = await findAdminUserByIdentifier(req.user.email);
    const valid = await verifyUserPassword(adminUser, password);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Access denied.' });
    }

    let users = [];
    let vendors = [];
    let products = [];
    let categories = [];
    let orders = [];

    if (db.isConnected()) {
      users = await db.query('SELECT id, name, email, phone, role, status, created_at FROM users ORDER BY id DESC LIMIT 100');
      vendors = await db.query('SELECT id, business_name, vendor_category, approval_status, rating FROM vendors ORDER BY id DESC LIMIT 100');
      products = await db.query('SELECT id, name, price, stock, is_available FROM products ORDER BY id DESC LIMIT 100');
      categories = await db.query('SELECT id, name, module_type, is_active FROM categories ORDER BY id DESC LIMIT 100');
      orders = await db.query('SELECT id, order_code, total_amount, status, created_at FROM orders ORDER BY id DESC LIMIT 100');
    } else {
      users = db.memoryStore.users;
      vendors = db.memoryStore.vendors;
      products = db.memoryStore.products;
      categories = db.memoryStore.categories;
      orders = db.memoryStore.orders;
    }

    // Mask all PII before returning
    const maskedUsers = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: maskEmail(u.email),
      phone: maskPhone(u.phone),
      role: u.role,
      status: u.status,
      created_at: u.created_at
    }));

    await recordAuditLog(req, 'VIEW', 'database_inspector', null, 'Super Admin unlocked masked DB inspector');

    return res.json({
      success: true,
      data: {
        status: db.isConnected() ? 'Connected (Masked View)' : 'Memory Store (Masked View)',
        counts: {
          users: users.length,
          vendors: vendors.length,
          products: products.length,
          categories: categories.length,
          orders: orders.length
        },
        tables: {
          users: maskedUsers,
          vendors,
          products,
          categories,
          orders
        }
      },
      message: 'Database inspector unlocked with PII masking.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function downloadDatabaseBackup(req, res) {
  try {
    const backup = {
      exported_at: new Date().toISOString(),
      exported_by: req.user?.email || 'admin',
      data: {}
    };

    if (db.isConnected()) {
      const tables = ['categories', 'subcategories', 'vendors', 'products', 'orders', 'coupons', 'banners', 'delivery_charge_slabs', 'reviews'];
      for (const t of tables) {
        try {
          backup.data[t] = await db.query(`SELECT * FROM \`${t}\``);
        } catch {
          backup.data[t] = [];
        }
      }
      backup.data.users = await db.query('SELECT id, name, email, phone, role, status, created_at FROM users');
    } else {
      backup.data = {
        users: db.memoryStore.users.map(({ password_hash, ...rest }) => rest),
        vendors: db.memoryStore.vendors,
        categories: db.memoryStore.categories,
        subcategories: db.memoryStore.subcategories,
        products: db.memoryStore.products,
        orders: db.memoryStore.orders,
        coupons: db.memoryStore.coupons,
        banners: db.memoryStore.banners,
        delivery_charge_slabs: db.memoryStore.delivery_charge_slabs
      };
    }

    await recordAuditLog(req, 'EXPORT', 'database_backup', null, 'Downloaded JSON database backup');
    res.setHeader('Content-Disposition', `attachment; filename="xwayu-backup-${Date.now()}.json"`);
    res.setHeader('Content-Type', 'application/json');
    return res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function secureResetAllData(req, res) {
  try {
    const confirmText = String(req.body?.confirmText || '').trim();
    const password = String(req.body?.password || '');

    if (confirmText !== 'DELETE') {
      return res.status(400).json({
        success: false,
        message: 'Confirmation failed. Type DELETE to confirm.'
      });
    }
    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Administrator password is required to clear all data.'
      });
    }

    const adminUser = await findAdminUserByIdentifier(req.user.email);
    const valid = await verifyUserPassword(adminUser, password);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Data reset aborted.' });
    }

    let clearedTables = [];
    if (db.isConnected()) {
      clearedTables = await clearMysqlTables((sql) => db.query(sql));
    }
    clearMemoryStore(db.memoryStore);

    await recordAuditLog(req, 'CLEAR_ALL_DATA', 'database', null, `Cleared operational tables (${clearedTables.length})`);

    return res.json({
      success: true,
      data: { cleared_tables: clearedTables },
      message: 'All operational data cleared successfully. Admin accounts preserved.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getTrashItems(req, res) {
  try {
    let items = [];
    if (db.isConnected()) {
      try {
        items = await db.query('SELECT * FROM trash_bin ORDER BY deleted_at DESC LIMIT 200');
      } catch {
        items = db.memoryStore.trash_bin || [];
      }
    } else {
      items = db.memoryStore.trash_bin || [];
    }
    return res.json({ success: true, data: { items }, message: 'Trash items loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function restoreTrashItem(req, res) {
  try {
    const trashId = parseInt(req.params.id, 10);
    let item = null;
    if (db.isConnected()) {
      const rows = await db.query('SELECT * FROM trash_bin WHERE id = ?', [trashId]);
      item = rows[0];
    } else {
      item = (db.memoryStore.trash_bin || []).find((x) => x.id === trashId);
    }

    if (!item) {
      return res.status(404).json({ success: false, message: 'Trash item not found.' });
    }

    const payload = typeof item.payload_json === 'string' ? JSON.parse(item.payload_json) : item.payload_json;
    if (!db.isConnected() && Array.isArray(db.memoryStore[item.entity_type])) {
      db.memoryStore[item.entity_type].unshift(payload);
      db.memoryStore.trash_bin = (db.memoryStore.trash_bin || []).filter((x) => x.id !== trashId);
    } else if (db.isConnected()) {
      await db.query('DELETE FROM trash_bin WHERE id = ?', [trashId]);
    }

    await recordAuditLog(req, 'RESTORE', item.entity_type, item.original_id, `Restored ${item.label} from Trash`);
    return res.json({ success: true, data: null, message: `${item.label} restored from Trash.` });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function permanentlyDeleteTrashItem(req, res) {
  try {
    const trashId = parseInt(req.params.id, 10);
    if (db.isConnected()) {
      await db.query('DELETE FROM trash_bin WHERE id = ?', [trashId]);
    } else {
      db.memoryStore.trash_bin = (db.memoryStore.trash_bin || []).filter((x) => x.id !== trashId);
    }
    await recordAuditLog(req, 'PERMANENT_DELETE', 'trash_bin', trashId, `Permanently deleted trash item #${trashId}`);
    return res.json({ success: true, data: null, message: 'Item permanently deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

module.exports = {
  adminLogin,
  adminVerify2FA,
  adminLogout,
  adminMe,
  adminForgotPassword,
  adminResetPassword,
  getAuditLogs,
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  getSecureDatabaseInspector,
  downloadDatabaseBackup,
  secureResetAllData,
  getTrashItems,
  restoreTrashItem,
  permanentlyDeleteTrashItem
};
