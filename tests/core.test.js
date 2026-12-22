import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJSON, computePanel, normalizeJudge, JUDGES, clamp, cleanText, normalizeRegion, normalizeTrack, pcmToWav, normalizeDeck, normalizeDeckSummary, isValidEmail } from '../api/_core.js';
import { checkRateLimit, checkPayloadSize, resetRateLimits } from '../api/_guard.js';

test('extractJSON handles fences and prose', () => {
  assert.deepEqual(extractJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJSON('Sure! {"b":2} hope that helps'), { b: 2 });
  assert.throws(() => extractJSON('nope'));
});

test('computePanel decisions', () => {
  const mk = (s, v) => ({ score: s, vote: v });
  assert.equal(computePanel([mk(8, 'IN'), mk(7, 'IN'), mk(8, 'OUT')]).decision, 'FUND');
  assert.equal(computePanel([mk(2, 'OUT'), mk(3, 'OUT'), mk(4, 'OUT')]).decision, 'LARP');
  assert.equal(computePanel([mk(6, 'IN'), mk(5, 'OUT'), mk(6, 'IN')]).decision, 'PIVOT');
  const p = computePanel([mk(10, 'IN'), mk(10, 'IN'), mk(10, 'IN')]);
  assert.ok(p.larpMeter >= 0 && p.larpMeter <= 100);
});

test('normalizeJudge clamps and fills defaults', () => {
  const j = normalizeJudge({ score: 99, vote: 'maybe', redFlags: 'one' }, JUDGES[0]);
  assert.equal(j.score, 10);
  assert.equal(j.vote, 'OUT');
  assert.deepEqual(j.redFlags, ['one']);
  assert.ok(j.roast.length > 0);
});

test('sanitizers', () => {
  assert.equal(clamp('x', 1, 10), 1);
  assert.equal(cleanText('a\u0000b', 10), 'ab');
  assert.equal(normalizeRegion('Mars', ''), 'Global');
  assert.equal(normalizeRegion('Custom', 'Lagos'), 'Lagos');
  assert.equal(normalizeRegion('Vietnam (HCM)', ''), 'Vietnam (HCM)');
  assert.equal(normalizeTrack('edtech'), 'edtech');
  assert.equal(normalizeTrack('startup'), 'startup');
  assert.equal(normalizeTrack('unknown'), 'edtech');
});

test('pcmToWav writes valid header', () => {
  const wav = pcmToWav(Buffer.alloc(100));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(40), 100);
  assert.equal(wav.length, 144);
});

test('normalizeDeck validates mime, base64, and size', () => {
  assert.equal(normalizeDeck(null), null);
  const ok = normalizeDeck({ mimeType: 'application/pdf', data: 'data:application/pdf;base64,JVBERi0xLjQ=' });
  assert.equal(ok.mimeType, 'application/pdf');
  assert.equal(ok.data, 'JVBERi0xLjQ=');
  assert.throws(() => normalizeDeck({ mimeType: 'text/plain', data: 'aGVsbG8=' }), /PDF, PNG, JPG or WEBP/);
  assert.throws(() => normalizeDeck({ mimeType: 'image/png', data: 'not valid base64!!!' }), /corrupted/);
});

test('normalizeDeckSummary and isValidEmail', () => {
  const s = normalizeDeckSummary({ company: 'Acme', slides: 500, missing: ['Traction', '', 'Ask'] });
  assert.equal(s.company, 'Acme');
  assert.equal(s.slides, 200);
  assert.deepEqual(s.missing, ['Traction', 'Ask']);
  assert.equal(isValidEmail('founder@startup.io'), true);
  assert.equal(isValidEmail('bad-email'), false);
});

test('rate limiter and payload size guard enforce limits', () => {
  resetRateLimits();
  const req = { headers: { 'x-forwarded-for': '203.0.113.5' }, body: { a: 'ok' } };
  assert.equal(checkRateLimit(req, { bucket: 't', max: 2, windowMs: 60000 }).ok, true);
  assert.equal(checkRateLimit(req, { bucket: 't', max: 2, windowMs: 60000 }).ok, true);
  const blocked = checkRateLimit(req, { bucket: 't', max: 2, windowMs: 60000 });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  assert.equal(checkPayloadSize({ headers: { 'content-length': '100' } }, 50), false);
  assert.equal(checkPayloadSize({ headers: {}, body: { x: 'a'.repeat(200) } }, 100), false);
  assert.equal(checkPayloadSize({ headers: {}, body: { x: 'hi' } }, 100), true);
});
