const crypto = require('crypto');

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    console.warn('[Security] SESSION_SECRET is not set in environment; using ephemeral per-instance secret.');
  }
  return EPHEMERAL_DEV_SECRET;
}

function appendSetCookie(res, cookieValue) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieValue);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [existing, cookieValue]);
  }
}

function signToken(data) {
  const payloadStr = Buffer.from(JSON.stringify(data)).toString('base64url');
  const hmac = crypto.createHmac('sha256', getSessionSecret()).update(payloadStr).digest('base64url');
  return `${payloadStr}.${hmac}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadStr, hmacStr] = parts;
  try {
    const expectedHmac = crypto.createHmac('sha256', getSessionSecret()).update(payloadStr).digest('base64url');
    const a = Buffer.from(hmacStr);
    const b = Buffer.from(expectedHmac);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const data = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
      if (data.exp && Date.now() > data.exp) return null;
      return data;
    }
  } catch (e) {
    return null;
  }
  return null;
}

function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (rc) {
    rc.split(';').forEach(cookie => {
      const parts = cookie.split('=');
      const key = parts.shift()?.trim();
      if (key) {
        const rawVal = parts.join('=');
        try {
          list[key] = decodeURIComponent(rawVal);
        } catch (e) {
          list[key] = rawVal;
        }
      }
    });
  }
  return list;
}

const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

function statelessSessionMiddleware(req, res, next) {
  const cookies = parseCookies(req);
  const token = cookies.admin_session;
  const verified = verifyToken(token);

  let sessionData = {};
  if (verified && verified.lastActivity) {
    const isExpired = (Date.now() - verified.lastActivity) > SESSION_TIMEOUT_MS;
    if (!isExpired) {
      sessionData = verified;
    }
  } else if (verified) {
    sessionData = verified;
  }

  req.session = sessionData;
  req.cookiesMap = cookies;

  req.session.destroy = (cb) => {
    const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
    const cookieOptions = [
      'admin_session=',
      'Path=/',
      'HttpOnly',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      'SameSite=Lax'
    ];
    if (isProduction) cookieOptions.push('Secure');
    appendSetCookie(res, cookieOptions.join('; '));
    req.session = {};
    if (cb) cb();
  };

  let sessionWritten = false;
  const setSessionCookie = () => {
    if (sessionWritten) return;
    if (req.session && req.session.admin && !res.headersSent) {
      sessionWritten = true;
      const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
      const now = Date.now();
      const tokenPayload = {
        admin: req.session.admin,
        lastActivity: now,
        exp: now + SESSION_TIMEOUT_MS
      };
      const signed = signToken(tokenPayload);
      const cookieOptions = [
        `admin_session=${encodeURIComponent(signed)}`,
        'Path=/',
        'HttpOnly',
        'Max-Age=1800',
        'SameSite=Lax'
      ];
      if (isProduction) {
        cookieOptions.push('Secure');
      }
      appendSetCookie(res, cookieOptions.join('; '));
    }
  };

  const origWriteHead = res.writeHead;
  res.writeHead = function (...args) {
    setSessionCookie();
    return origWriteHead.apply(this, args);
  };

  const origJson = res.json;
  res.json = function (body) {
    setSessionCookie();
    return origJson.call(this, body);
  };

  const origSend = res.send;
  res.send = function (body) {
    setSessionCookie();
    return origSend.call(this, body);
  };

  next();
}

module.exports = {
  signToken,
  verifyToken,
  parseCookies,
  appendSetCookie,
  getSessionSecret,
  statelessSessionMiddleware
};
