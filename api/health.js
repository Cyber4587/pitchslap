import { apiKey, textModels } from './_gemini.js';

export default function handler(req, res) {
  res.status(200).json({ ok: true, ai: Boolean(apiKey()), models: textModels(), tts: process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts' });
}
