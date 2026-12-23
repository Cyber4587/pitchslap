// Lightweight in-memory rate limiter, payload size guard, and security headers.
const buckets = new Map();

export function clientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  const real = req.headers?.['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim();
  return req.socket?.remoteAddress || 'local';
}

export function setSecurityHeaders(res) {
  if (!res?.setHeader) return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
}

export function checkRateLimit(req, { bucket = 'default', max = 15, windowMs = 60000 } = {}) {
  const now = Date.now();
  const key = `${bucket}:${clientIp(req)}`;
  let hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
    buckets.set(key, hits);
    return { ok: false, retryAfter };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 1000) {
    for (const [k, arr] of buckets) {
      if (!arr.length || now - arr[arr.length - 1] > windowMs) buckets.delete(k);
    }
  }
  return { ok: true };
}

export function checkPayloadSize(req, maxBytes) {
  const cl = Number(req.headers?.['content-length']);
  if (Number.isFinite(cl) && cl > maxBytes) return false;
  if (req.body) {
    const approx = typeof req.body === 'string'
      ? Buffer.byteLength(req.body, 'utf8')
      : Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (approx > maxBytes) return false;
  }
  return true;
}

export function guardApi(req, res, { bucket, max = 15, windowMs = 60000, maxBytes = 64 * 1024 } = {}) {
  setSecurityHeaders(res);
  if (!checkPayloadSize(req, maxBytes)) {
    res.status(413).json({ error: `Request too large (limit ${Math.round(maxBytes / 1024)} KB).` });
    return false;
  }
  const rl = checkRateLimit(req, { bucket, max, windowMs });
  if (!rl.ok) {
    if (res.setHeader) res.setHeader('Retry-After', String(rl.retryAfter));
    res.status(429).json({ error: `Too many requests. Wait ${rl.retryAfter}s and try again.` });
    return false;
  }
  return true;
}
