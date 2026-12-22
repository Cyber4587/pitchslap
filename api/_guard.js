// Lightweight in-memory rate limiter, payload size guard, and security headers.
// Zero dependencies; works identically on Vercel serverless and local node server.js.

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

/**
 * Sliding-window per-IP rate limiter.
 * Returns { ok: true, remaining } or { ok: false, retryAfter }.
 */
export function checkRateLimit(req, { bucket = 'default', max = 15, windowMs = 60000 } = {}) {
  const now = Date.now();
  const key = `${bucket}:${clientIp(req)}`;
  let hits = buckets.get(key) || [];
  hits = hits.filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    const oldest = hits[0];
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(key, hits);
    return { ok: false, retryAfter, remaining: 0 };
  }
  hits.push(now);
  buckets.set(key, hits);
  // Periodic pruning so memory never grows unbounded
  if (buckets.size > 1000) {
    for (const [k, arr] of buckets) {
      if (!arr.length || now - arr[arr.length - 1] > windowMs) buckets.delete(k);
    }
  }
  return { ok: true, remaining: max - hits.length };
}

/** Verify Content-Length or serialized body size does not exceed maxBytes. */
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

/** Guard helper for API routes: sets headers, enforces rate limit & payload cap. */
export function guardApi(req, res, { bucket, max = 15, windowMs = 60000, maxBytes = 64 * 1024 } = {}) {
  setSecurityHeaders(res);
  if (!checkPayloadSize(req, maxBytes)) {
    res.status(413).json({ error: `Request is too large (limit ${Math.round(maxBytes / 1024)} KB).` });
    return false;
  }
  const rl = checkRateLimit(req, { bucket, max, windowMs });
  if (!rl.ok) {
    if (res.setHeader) res.setHeader('Retry-After', String(rl.retryAfter));
    res.status(429).json({ error: `Too many requests. Please wait ${rl.retryAfter}s and try again.`, retryAfter: rl.retryAfter });
    return false;
  }
  return true;
}

export function resetRateLimits() {
  buckets.clear();
}
