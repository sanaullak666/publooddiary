const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const viewRoutes = require('./routes/viewRoutes');
const donorRoutes = require('./routes/donorRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { apiLimiter } = require('./middleware/rateLimiter');
const { statelessSessionMiddleware } = require('./middleware/statelessSession');
const { csrfTokenHandler, requireCsrf } = require('./middleware/csrfMiddleware');

const app = express();

// Enable Trust Proxy for Vercel / Reverse Proxy
app.set('trust proxy', 1);

// Security Headers with Helmet
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
        fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"]
      }
    }
  })
);

// Same-origin / configured CORS
app.use(cors({ origin: true, credentials: true }));

// Body Parsers
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Stateless Session Middleware
app.use(statelessSessionMiddleware);

// Disable Caching for all requests
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

// Serve static assets from public/
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(process.cwd(), 'public')));

// Global API rate limit + CSRF protection for all mutating API calls
app.use('/api/', apiLimiter);
app.get('/api/csrf-token', csrfTokenHandler);
app.use('/api/', requireCsrf);

// Mount API Routes
app.get('/api/public/contacts', require('./controllers/adminController').getPublicContacts);
app.use('/api/donors', donorRoutes);
app.use('/api/admin', adminRoutes);

// Mount View Routes
app.use('/', viewRoutes);

// 404 Handler
app.use((req, res) => {
  if (req.xhr || req.headers.accept?.includes('json') || req.path.startsWith('/api/')) {
    return res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'API Endpoint Not Found' });
  }
  const notFoundPath = path.join(__dirname, 'views', '404.html');
  const altNotFoundPath = path.join(process.cwd(), 'views', '404.html');
  if (require('fs').existsSync(notFoundPath)) {
    return res.status(404).sendFile(notFoundPath);
  }
  if (require('fs').existsSync(altNotFoundPath)) {
    return res.status(404).sendFile(altNotFoundPath);
  }
  return res.status(404).send('404 - Page Not Found');
});

// Centralized Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('[App Error]', err.stack || err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(err.status || 500).json({
    success: false,
    code: 'SERVER_ERROR',
    message: 'An unexpected server error occurred.'
  });
});

module.exports = app;
