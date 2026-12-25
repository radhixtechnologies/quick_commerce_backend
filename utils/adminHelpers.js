const db = require('../config/db');

function sanitizeErrorMessage(err) {
  if (!err) return 'Something went wrong. Please try again.';
  const code = err.code || '';
  const msg = String(err.message || '');

  if (code === 'ER_NO_REFERENCED_ROW_2' || code === 'ER_NO_REFERENCED_ROW' || msg.includes('foreign key constraint')) {
    return 'Selected vendor, category, or related record does not exist.';
  }
  if (code === 'ER_DUP_ENTRY' || msg.includes('Duplicate entry')) {
    return 'A record with these details already exists.';
  }
  if (code === 'ER_DATA_TOO_LONG' || msg.includes('Data too long')) {
    return 'One of the entered fields exceeds the maximum allowed length.';
  }
  if (code === 'ER_BAD_NULL_ERROR' || msg.includes('cannot be null')) {
    return 'Please fill in all required fields.';
  }
  if (
    code.startsWith('ER_') ||
    msg.includes('SQL') ||
    msg.includes('mysql') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('Unknown column') ||
    msg.includes('Table ')
  ) {
    return 'Something went wrong while saving your request. Please try again.';
  }
  return msg || 'Something went wrong. Please try again.';
}

function maskEmail(email) {
  if (!email || typeof email !== 'string') return '—';
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const local = parts[0];
  const domain = parts[1];
  const visible = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return '—';
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

async function recordAuditLog(req, action, entityType, entityId = null, details = '') {
  const adminId = req.user?.id || null;
  const adminName = req.user?.name || 'System';
  const adminRole = req.user?.role || 'system';
  const ip =
    (req.headers['x-forwarded-for'] && String(req.headers['x-forwarded-for']).split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'unknown';
  const detailStr = typeof details === 'string' ? details : JSON.stringify(details);

  const entry = {
    id: Date.now(),
    admin_id: adminId,
    admin_name: adminName,
    admin_role: adminRole,
    action,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : null,
    details: detailStr,
    ip_address: ip,
    created_at: new Date().toISOString()
  };

  if (Array.isArray(db.memoryStore.audit_logs)) {
    db.memoryStore.audit_logs.unshift(entry);
    if (db.memoryStore.audit_logs.length > 500) {
      db.memoryStore.audit_logs.length = 500;
    }
  }

  if (db.isConnected()) {
    try {
      await db.query(
        `INSERT INTO audit_logs (admin_id, admin_name, admin_role, action, entity_type, entity_id, details, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [adminId, adminName, adminRole, action, entityType, entry.entity_id, detailStr, ip]
      );
    } catch (e) {
      // Non-blocking audit log write
    }
  }
  return entry;
}

module.exports = {
  sanitizeErrorMessage,
  maskEmail,
  maskPhone,
  recordAuditLog
};
