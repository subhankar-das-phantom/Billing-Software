/**
 * CSRF & Custom Header Origin Protection Middleware
 * Protects state-changing API operations (POST, PUT, PATCH, DELETE) against cross-site request forgery.
 */
const normalizeOrigin = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed || null;
};

const getAllowedOrigins = () => {
  const configured = [
    ...(process.env.FRONTEND_URL || 'http://localhost:3000').split(','),
    ...(process.env.PLATFORM_FRONTEND_URL || 'http://localhost:5174').split(','),
    ...(process.env.CORS_ORIGIN || '').split(',')
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  return new Set([
    ...configured,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174'
  ]);
};

const verifyRequestOrigin = (req, res, next) => {
  const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
  if (SAFE_METHODS.includes(req.method)) {
    return next();
  }

  // Exempt Razorpay subscription webhook (signature is verified by Razorpay crypto)
  if (req.originalUrl && req.originalUrl.startsWith('/api/saas/subscription/webhook')) {
    return next();
  }

  // Extract explicit Origin (or Referer origin) first — never let custom headers bypass an untrusted explicit Origin
  const origin = normalizeOrigin(req.headers.origin) || (req.headers.referer ? (() => {
    try {
      return normalizeOrigin(new URL(req.headers.referer).origin);
    } catch (_) {
      return null;
    }
  })() : null);

  const allowedOrigins = getAllowedOrigins();

  if (origin) {
    if (allowedOrigins.has(origin)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: 'Cross-site request forgery protection: untrusted request origin.'
    });
  }

  // When no Origin/Referer is sent (e.g. non-browser API client or same-origin curl),
  // require an explicit custom non-simple header (except local development convenience)
  const hasCustomHeader = Boolean(req.headers['x-requested-with'] || req.headers['x-client-platform']);
  if (hasCustomHeader) {
    return next();
  }

  if (process.env.NODE_ENV === 'development') {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Cross-site request forgery protection: missing required custom header or untrusted request origin.'
  });
};

module.exports = verifyRequestOrigin;
