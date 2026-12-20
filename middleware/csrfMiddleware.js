const crypto = require('crypto');
const { parseCookies, appendSetCookie, getSessionSecret } = require('./statelessSession');

const CSRF_COOKIE_NAME = 'cb_csrf';

function signNonce(nonce) {
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(nonce).digest('base64url');
  return `${nonce}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [nonce, sig] = parts;
  if (!nonce || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(nonce).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return nonce;
}

function issueCsrfToken(req, res) {
  const cookies = req.cookiesMap || parseCookies(req);
  let token = cookies[CSRF_COOKIE_NAME];
  if (!verifySignedToken(token)) {
    const nonce = crypto.randomBytes(24).toString('base64url');
    token = signNonce(nonce);
    const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
    const opts = [
      `${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'Max-Age=7200',
      'SameSite=Lax'
    ];
    if (isProduction) opts.push('Secure');
    appendSetCookie(res, opts.join('; '));
  }
  return token;
}

function csrfTokenHandler(req, res) {
  const token = issueCsrfToken(req, res);
  res.json({ success: true, csrfToken: token });
}

function requireCsrf(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method.toUpperCase())) {
    return next();
  }

  const cookies = req.cookiesMap || parseCookies(req);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'] || (req.body && req.body._csrf);

  const cookieNonce = verifySignedToken(cookieToken);
  const headerNonce = verifySignedToken(headerToken);

  if (!cookieNonce || !headerNonce || cookieNonce !== headerNonce) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_INVALID',
      message: 'Security token expired or missing. Please refresh the page and try again.'
    });
  }

  next();
}

module.exports = {
  csrfTokenHandler,
  requireCsrf,
  issueCsrfToken
};
