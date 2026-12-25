const { verifyToken } = require('../config/jwt');
const { ROLE_PERMISSIONS } = require('../config/constants');

// In-memory revoked token store (clears expired entries periodically)
const revokedTokens = new Map();

function parseCookies(req) {
  const header = req.headers['cookie'];
  if (!header) return {};
  const cookies = {};
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  });
  return cookies;
}

function extractToken(req) {
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer' && parts[1]) {
      return parts[1];
    }
  }
  const cookies = parseCookies(req);
  if (cookies.xwayu_admin_token) {
    return cookies.xwayu_admin_token;
  }
  return null;
}

function revokeToken(token, expTimestampSec) {
  if (!token) return;
  const expiresAt = expTimestampSec ? expTimestampSec * 1000 : Date.now() + 30 * 24 * 60 * 60 * 1000;
  revokedTokens.set(token, expiresAt);
  // Cleanup expired tokens
  const now = Date.now();
  for (const [t, exp] of revokedTokens.entries()) {
    if (exp < now) revokedTokens.delete(t);
  }
}

function isTokenRevoked(token) {
  if (!token) return false;
  const exp = revokedTokens.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    revokedTokens.delete(token);
    return false;
  }
  return true;
}

function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
  }

  if (isTokenRevoked(token)) {
    return res.status(401).json({ success: false, message: 'Session has been logged out. Please log in again.' });
  }

  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    req.authToken = token;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Session expired or invalid. Please log in again.' });
  }
}

function optionalAuthenticate(req, res, next) {
  const token = extractToken(req);
  if (!token || isTokenRevoked(token)) return next();

  try {
    req.user = verifyToken(token);
    req.authToken = token;
  } catch (e) {
    // Ignore optional token decode errors
  }
  next();
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized. Please login.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. You do not have permission to perform this action.'
      });
    }

    next();
  };
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized. Please login.' });
    }
    const perms = ROLE_PERMISSIONS[req.user.role] || [];
    if (perms.includes('*') || perms.includes(permission)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Access denied. Your role (${req.user.role}) does not have '${permission}' permission.`
    });
  };
}

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  requirePermission,
  revokeToken,
  isTokenRevoked,
  extractToken
};
