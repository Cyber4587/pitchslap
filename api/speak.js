import { VOICES, cleanText, pcmToWav } from './_core.js';
import { callGemini, readBody, ttsModels } from './_gemini.js';
import { guardApi } from './_guard.js';

const STYLE = {
  Despina: 'Speak warmly and calmly like a trusted friend announcing a verdict. Pause gently at commas, take a full beat at periods and ellipses, emphasize numbers naturally, never rush',
  Charon: 'Speak like a smug, confident venture capitalist delivering a sharp one-liner, with a dramatic pause before the punchline',
  Kore: 'Speak in a dry, deadpan, unimpressed engineer tone, crisp and precise, with a slight sigh',
  Puck: 'Speak like a funny, friendly, brutally honest regular person reacting in real time, playful and expressive',
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!guardApi(req, res, { bucket: 'speak', max: 24, windowMs: 60000, maxBytes: 16 * 1024 })) return;
  const b = readBody(req);
  const text = cleanText(b.text, 700);
  const voice = VOICES.includes(b.voice) ? b.voice : 'Despina';
  if (!text) return res.status(400).json({ error: 'Nothing to say.' });
  try {
    const body = {
      contents: [{ parts: [{ text: `${STYLE[voice]}: ${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    };
    let part, lastErr;
    for (const model of ttsModels()) {
      try {
        const data = await callGemini(model, body, 30000);
        part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (part) break;
        lastErr = new Error(`${model}: no audio returned`);
      } catch (e) {
        lastErr = e;
        if (e.status === 401 || e.status === 403) break;
      }
    }
    if (!part) throw lastErr || new Error('No audio returned');
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || '')?.[1]) || 24000;
    const wav = pcmToWav(Buffer.from(part.inlineData.data, 'base64'), rate);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(wav);
  } catch (e) {
    console.error('[speak]', e.message);
    return res.status(502).json({ error: 'Voice unavailable', detail: e.message.slice(0, 200) });
  }
}
