require('dotenv').config();
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/database');
const errorHandler = require('./middleware/errorHandler');

// Rate limiting configuration (generous limits for high-throughput enterprise SPA)
const isDev = process.env.NODE_ENV === 'development';
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isDev ? 5000 : 3000, // 3000 requests per 15 mins (5000 in dev) to support rapid infinite scroll catalog audits
  message: {
    success: false,
    message: 'Too many requests, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Slightly stricter for auth routes to prevent brute force
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50, // 50 auth attempts per 15 minutes (more lenient for development)
  message: {
    success: false,
    message: 'Too many requests, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Validate required cryptographic environment variables in production
if (process.env.NODE_ENV === 'production') {
  const { isShareSecretConfigured } = require('./utils/shareCrypto');
  if (!isShareSecretConfigured()) {
    console.error('[FATAL STARTUP ERROR] SHARE_TOKEN_SECRET environment variable is mandatory in production.');
    process.exit(1);
  }
  if (!process.env.PLATFORM_JWT_SECRET) {
    console.error('[FATAL STARTUP ERROR] PLATFORM_JWT_SECRET environment variable is mandatory in production.');
    process.exit(1);
  }
}

// Connect to database and initialize Change Stream
connectDB().then(() => {
  const stockChangeStream = require('./services/stockChangeStream');
  stockChangeStream.initialize();
});

const app = express();

// Configure proxy trust for accurate client IP resolution behind reverse proxies (Render / Cloudflare / Nginx)
const trustProxySetting = process.env.TRUST_PROXY !== undefined
  ? (isNaN(Number(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : Number(process.env.TRUST_PROXY))
  : (isDev ? false : 1);
app.set('trust proxy', trustProxySetting);

// Razorpay webhooks must receive the raw body for signature validation.
app.post(
  '/api/saas/subscription/webhook',
  express.raw({ type: 'application/json' }),
  require('./saas/controllers/subscriptionController').handleRazorpayWebhook
);

// Body parser with 1MB limit to prevent memory exhaustion DoS
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Cookie parser
app.use(cookieParser());

// Gzip/Deflate response compression (skip SSE stream so real-time events flush immediately)
app.use(compression({
  filter: (req, res) => {
    if (req.path && req.path.startsWith('/api/stock-events')) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// Enable CORS with 24-hour preflight cache (supports tenant billing frontend and platform control plane frontend)
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  process.env.PLATFORM_FRONTEND_URL || 'http://localhost:5174',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174'
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  maxAge: 86400
}));

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:", "https://*.razorpay.com"],
      connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
      frameSrc: ["'self'", "https://checkout.razorpay.com"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  crossOriginEmbedderPolicy: false, // Allow loading Google Fonts cross-origin
  permittedCrossDomainPolicies: { permittedPolicies: 'none' }
}));

// Permissions-Policy header (not set by Helmet by default)
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  next();
});

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// CSRF & Request Origin Protection for state-changing operations
const verifyRequestOrigin = require('./middleware/csrfProtection');
app.use(verifyRequestOrigin);

// Enforce diagnostic support session bounds across business plane (anti-impersonation & read-only gating)
const { enforceSupportSessionBounds } = require('../admin/backend/middleware/supportSessionMiddleware');
app.use('/api', (req, res, next) => {
  if (
    req.supportSession ||
    req.headers['x-support-session-code'] ||
    req.headers['x-support-session-id'] ||
    req.query?.supportSessionCode ||
    req.query?.supportSessionId ||
    req.body?.supportSessionCode ||
    req.body?.supportSessionId
  ) {
    return enforceSupportSessionBounds(req, res, next);
  }
  next();
});

// Mount routes with rate limiting
app.use('/api/auth', authLimiter, require('./routes/auth'));
app.use('/api/employees', generalLimiter, require('./routes/employees'));
app.use('/api/analytics', generalLimiter, require('./routes/analytics'));
app.use('/api/products', generalLimiter, require('./routes/products'));
app.use('/api/batches', generalLimiter, require('./routes/batches'));
app.use('/api/customers', generalLimiter, require('./routes/customers'));
app.use('/api/invoices', generalLimiter, require('./routes/invoices'));
app.use('/api/dashboard', generalLimiter, require('./routes/dashboard'));
app.use('/api/notes', generalLimiter, require('./routes/notes'));
app.use('/api/payments', generalLimiter, require('./routes/payments'));
app.use('/api/reports', generalLimiter, require('./routes/reports'));
app.use('/api/sales-analytics', generalLimiter, require('./src/modules/salesAnalytics/routes/index'));
app.use('/api/manual-entries', generalLimiter, require('./routes/manualEntries'));
app.use('/api/credit-notes', generalLimiter, require('./routes/creditNotes'));
app.use('/api/saas', generalLimiter, require('./saas/routes'));
app.use('/api/platform', generalLimiter, require('../admin/backend/routes').default || require('../admin/backend/routes'));
app.use('/api/suppliers', generalLimiter, require('./routes/suppliers'));
app.use('/api/purchases', generalLimiter, require('./routes/purchases'));
app.use('/api/debit-notes', generalLimiter, require('./routes/debitNotes'));
app.use('/api/stock-movements', generalLimiter, require('./routes/stockMovements'));
app.use('/api/reports/purchases', generalLimiter, require('./routes/purchaseReports'));
app.use('/api/analytics/inventory', generalLimiter, require('./routes/inventoryAnalytics'));
app.use('/api/shares', generalLimiter, require('./routes/shares'));
app.use('/api/public/shares', require('./routes/publicShares'));

// SSE route — no rate limiter (long-lived connection, protected by auth + per-user limit)
app.use('/api/stock-events', require('./routes/stockEvents'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Bharat Enterprise Billing API is running' });
});

// Error handler
app.use(errorHandler);

// Handle 404
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err, promise) => {
  console.log(`Error: ${err.message}`);
  // Close server & exit process
  server.close(() => process.exit(1));
});
