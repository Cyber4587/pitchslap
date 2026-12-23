import { apiKey, textModels, ttsModels } from './_gemini.js';

export default function handler(req, res) {
  res.status(200).json({ ok: true, ai: Boolean(apiKey()), models: textModels(), tts: ttsModels() });
}
