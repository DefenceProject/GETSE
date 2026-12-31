const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

// Trust first reverse proxy (Railway / Render / Nginx) so rate limiting uses the real client IP
app.set('trust proxy', 1);

// ── CORS ─────────────────────────────────────────────────────────────────────
// Must come BEFORE helmet so preflight OPTIONS requests are handled first.
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (mobile app, curl, server-to-server) with no Origin header
    if (!origin) return callback(null, true);
    if (allowedOrigins.length > 0) {
      return callback(null, allowedOrigins.includes(origin));
    }
    if (!isProduction) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS policy'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
app.use(cors(corsOptions));
app.options('/{*path}', cors(corsOptions)); // handle all preflight requests (Express 5 wildcard)

// ── Security & logging ───────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
})); // CSP disabled in dev; allow cross-origin <img> loading from Web/Mobile
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  },
}));
app.use(morgan('dev'));

// Swagger API Documentation Route (disabled in production to avoid exposing full API map)
if (!isProduction) {
  const swaggerUi = require('swagger-ui-express');
  const YAML = require('yamljs');
  const swaggerDocument = YAML.load('./swagger.yaml');
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

const { auditRequestMiddleware } = require('./services/auditService');
app.use(auditRequestMiddleware);

const path = require('path');
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/books', require('./routes/bookRoutes'));
app.use('/api/purchases', require('./routes/purchaseRoutes'));
app.use('/api/recommendations', require('./routes/recommendationRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/author', require('./routes/authorRoutes'));
app.use('/api/fayda', require('./routes/faydaRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));

// Guard direct static PDF access for paid books (only free books can be downloaded directly; paid books must use /api/books/:id/read)
const db = require('./config/db');
app.use('/uploads/pdfs', async (req, res, next) => {
  try {
    const requestedFile = path.basename(req.path || '');
    if (!requestedFile) return next();
    const { rows } = await db.query(
      'SELECT is_free, price FROM books WHERE file_url LIKE $1 LIMIT 1',
      [`%/uploads/pdfs/${requestedFile}%`]
    );
    if (rows.length > 0) {
      const b = rows[0];
      const isFreeBook = Boolean(b.is_free) || parseFloat(b.price || 0) <= 0;
      if (!isFreeBook) {
        return res.status(403).json({
          message: 'Direct downloading is disabled for paid books. Please read inside the protected GETSE reader.',
        });
      }
    }
  } catch (_) {}
  next();
});

// Serve uploaded files as static assets
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Root Route
app.get('/', (req, res) => {
  res.json({ message: 'Welcome to GETSE API' });
});

// Error Handling Middleware
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
app.use(notFound);
app.use(errorHandler);

// Wait for idempotent schema bootstrap, then start server
(async () => {
  try {
    if (db.ready) await db.ready;
    console.log('Database schema initialized');
  } catch (err) {
    console.error('Database initialization warning:', err.message);
  }
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
})();
