const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const { requireAdmin } = require('../middleware/authMiddleware');
const AdminModel = require('../models/adminModel');

function resolveViewPath(filename) {
  const possiblePaths = [
    path.join(__dirname, '..', 'views', filename),
    path.join(process.cwd(), 'views', filename)
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function sendView(res, filename) {
  const p = resolveViewPath(filename);
  if (p) return res.sendFile(p);
  return res.status(404).send('View file not found');
}

async function loadExtraContactNumbers() {
  try {
    const contacts = await Promise.race([
      AdminModel.getPublicContactNumbers(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB timeout')), 5000))
    ]);
    return (Array.isArray(contacts) ? contacts : [])
      .map(n => String(n).replace(/\D/g, ''))
      .filter(clean => /^[6-9]\d{9}$/.test(clean));
  } catch (err) {
    console.error('[ViewRoutes] Failed to load extra admin contact lines:', err.message);
    return [];
  }
}

router.get('/', async (req, res) => {
  const viewPath = resolveViewPath('index.html');
  if (!viewPath) return res.status(404).send('View file not found');

  const contacts = await loadExtraContactNumbers();
  const extraLinesHtml = contacts.map((clean, idx) => `
        <div class="admin-line" data-extra-line="${clean}">
          <h3><i class="fab fa-whatsapp"></i> Admin Line ${idx + 3}</h3>
          <p class="admin-number">+91 ${clean}</p>
          <div class="admin-line-actions">
            <a href="tel:${clean}" class="btn btn-sm btn-outline-red"><i class="fas fa-phone"></i> Call</a>
            <a href="https://wa.me/91${clean}?text=Hello%20Admin,%20I%20need%20blood%20donor%20assistance." target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-wa"><i class="fab fa-whatsapp"></i> WhatsApp</a>
          </div>
        </div>`).join('');

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  try {
    const rawHtml = fs.readFileSync(viewPath, 'utf8');
    const html = rawHtml.replace('<!-- EXTRA_ADMIN_LINES -->', extraLinesHtml);
    return res.type('html').send(html);
  } catch (err) {
    return res.sendFile(viewPath);
  }
});

router.get('/register', (req, res) => {
  sendView(res, 'register.html');
});

router.get('/update-donation', (req, res) => {
  sendView(res, 'update-donation.html');
});

router.get('/search', async (req, res) => {
  const viewPath = resolveViewPath('search.html');
  if (!viewPath) return res.status(404).send('View file not found');

  const contacts = await loadExtraContactNumbers();
  const extraWaHtml = contacts.map((clean, idx) => `
          <a id="btnWaAdmin${idx + 3}" data-extra-wa="${clean}" data-wa-phone="${clean}" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-wa btn-wa-alt disabled" style="opacity:0.5; pointer-events:none;">
            <i class="fab fa-whatsapp"></i> Send to Admin ${idx + 3} (${clean})
          </a>`).join('');

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  try {
    const rawHtml = fs.readFileSync(viewPath, 'utf8');
    const html = rawHtml.replace('<!-- EXTRA_WA_BUTTONS -->', extraWaHtml);
    return res.type('html').send(html);
  } catch (err) {
    return res.sendFile(viewPath);
  }
});

// Admin Login Route
router.get('/adminLogin', (req, res) => {
  if (req.session && req.session.admin) {
    return res.redirect('/admin/dashboard');
  }
  sendView(res, 'admin-login.html');
});

// Admin Dashboard Route (Requires Authentication - unauthenticated requests are redirected to /404)
router.get('/admin/dashboard', requireAdmin, (req, res) => {
  sendView(res, 'admin-dashboard.html');
});

// Catch-all for /admin and any sub-routes under /admin: redirect directly to /404
router.all('/admin*', (req, res) => {
  return res.redirect('/404');
});

// 404 Not Found Route
router.get('/404', (req, res) => {
  res.status(404);
  sendView(res, '404.html');
});

// Dev-only Component Gallery Route
router.get('/dev/gallery', (req, res) => {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEV_GALLERY !== 'true') {
    res.status(404);
    return sendView(res, '404.html');
  }
  return sendView(res, 'dev-gallery.html');
});

router.get(['/favicon.ico', '/favicon.png'], (req, res) => {
  const possibleFavicons = [
    path.join(__dirname, '..', 'public', 'images', 'pu-blood-diary-favicon.png'),
    path.join(process.cwd(), 'public', 'images', 'pu-blood-diary-favicon.png')
  ];
  for (const p of possibleFavicons) {
    if (fs.existsSync(p)) return res.sendFile(p);
  }
  return res.status(204).end();
});

module.exports = router;
