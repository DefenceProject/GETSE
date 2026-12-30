const db = require('../config/db');

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'token',
  'otp',
  'otp_code',
  'secret',
  'chapa_secret_key',
  'authorization',
]);

function sanitizeMetadata(input, depth = 0) {
  if (input === null || input === undefined) return input;
  if (depth > 4) return '[truncated]';
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (SENSITIVE_KEYS.has(String(k).toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeMetadata(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof input === 'string' && input.length > 500) {
    return `${input.slice(0, 500)}…`;
  }
  return input;
}

function extractClientIp(req) {
  if (!req) return null;
  const fwd = req.headers?.['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim().slice(0, 64);
  return String(req.ip || req.socket?.remoteAddress || '').slice(0, 64) || null;
}

function inferSectionFromPath(reqPath) {
  const p = String(reqPath || '').toLowerCase();
  if (p.startsWith('/api/auth')) return 'AUTH';
  if (p.startsWith('/api/payments')) return 'PAYMENTS';
  if (p.includes('/withdrawals')) return 'WITHDRAWALS';
  if (p.startsWith('/api/admin/copyright') || p.includes('/copyright') || p.includes('/report-copyright')) return 'MODERATION';
  if (p.startsWith('/api/admin')) return 'ADMIN';
  if (p.startsWith('/api/author')) return 'AUTHOR';
  if (p.includes('/reviews')) return 'REVIEWS';
  if (p.startsWith('/api/books') || p.startsWith('/api/purchases') || p.startsWith('/api/upload') || p.startsWith('/api/ai')) return 'BOOKS';
  return 'SYSTEM';
}

/**
 * Record an entry in the centralized audit_logs table.
 * Never throws so auditing cannot break application requests.
 */
async function logAudit({
  section = 'SYSTEM',
  action,
  status = 'SUCCESS',
  req = null,
  actor = null,
  targetType = null,
  targetId = null,
  summary,
  metadata = {},
}) {
  try {
    const resolvedActor = actor || req?.user || null;
    const actorId = resolvedActor?.id ? Number(resolvedActor.id) : null;
    const actorName = resolvedActor?.username || (req?.body?.email ? String(req.body.email).trim() : null) || 'Guest';
    const actorEmail = resolvedActor?.email || (req?.body?.email ? String(req.body.email).trim().toLowerCase() : null);
    const actorRole = resolvedActor?.role || 'PUBLIC';

    const method = req?.method ? String(req.method).slice(0, 10) : null;
    const reqPath = req ? String(req.originalUrl || req.path || '').split('?')[0].slice(0, 255) : null;
    const ipAddress = extractClientIp(req);
    const userAgent = req?.headers?.['user-agent'] ? String(req.headers['user-agent']).slice(0, 300) : null;
    const cleanMeta = sanitizeMetadata(metadata || {});

    if (req) req._auditLogged = true;

    await db.query(
      `INSERT INTO audit_logs
        (section, action, status, actor_id, actor_name, actor_email, actor_role,
         target_type, target_id, summary, metadata, ip_address, user_agent, method, path)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        String(section || 'SYSTEM').toUpperCase().slice(0, 40),
        String(action || 'API_ACTION').toUpperCase().slice(0, 80),
        String(status || 'SUCCESS').toUpperCase().slice(0, 20),
        actorId,
        actorName ? String(actorName).slice(0, 120) : null,
        actorEmail ? String(actorEmail).slice(0, 150) : null,
        String(actorRole).toUpperCase().slice(0, 30),
        targetType ? String(targetType).slice(0, 50) : null,
        targetId !== null && targetId !== undefined ? String(targetId).slice(0, 80) : null,
        String(summary || `${action || 'Action'} executed`),
        JSON.stringify(cleanMeta),
        ipAddress,
        userAgent,
        method,
        reqPath,
      ]
    );
  } catch (err) {
    console.warn('Audit log write warning:', err.message);
  }
}

/**
 * Global Express middleware so every mutating action (and DRM book reads/downloads)
 * is automatically tracked even if a route throws an error or lacks explicit logAudit().
 */
function auditRequestMiddleware(req, res, next) {
  const method = String(req.method || '').toUpperCase();
  const urlPath = String(req.originalUrl || req.path || '').split('?')[0];
  const isTrackedRead =
    method === 'GET' && /^\/api\/books\/\d+\/(read|download)$/.test(urlPath);
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  if (!isMutating && !isTrackedRead) {
    return next();
  }

  res.on('finish', () => {
    if (req._auditLogged) return;
    // Skip noisy notification mark-read polling unless failed
    if (urlPath.startsWith('/api/notifications/') && urlPath.endsWith('/read') && res.statusCode < 400) {
      return;
    }

    const status = res.statusCode >= 500 ? 'FAILED' : res.statusCode >= 400 ? 'WARNING' : 'SUCCESS';
    const section = inferSectionFromPath(urlPath);
    const cleanAction = `${method}_${urlPath.replace(/^\/api\//, '').replace(/\/\d+/g, '/ID').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase()}`.slice(0, 80);

    logAudit({
      section,
      action: cleanAction || `${method}_REQUEST`,
      status,
      req,
      summary: `${method} ${urlPath} → HTTP ${res.statusCode}`,
      metadata: {
        status_code: res.statusCode,
        query: req.query || {},
        body: req.body && typeof req.body === 'object' ? req.body : {},
      },
    });
  });

  next();
}

module.exports = {
  logAudit,
  auditRequestMiddleware,
};
