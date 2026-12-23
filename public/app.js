(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DEMOS = window.PITCHSLAP_DEMOS || [];
  const REGIONS = ['Global', 'Vietnam (HCM)', 'Singapore', 'United States', 'United Kingdom', 'European Union', 'Nigeria', 'India', 'Canada', 'Australia', 'South Africa', 'Kenya', 'Ghana', 'UAE', 'Brazil', 'Japan', 'Custom'];
  const MAX_CHARS = 2000;
  const MIN_CHARS = 12;
  const DECK_MAX_BYTES = 3 * 1024 * 1024;
  const HISTORY_KEY = 'pitchslap_history_v1';
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const AVATARS = {
    shark: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 26c6-2 10-12 14-18 2 6 6 14 14 18"/><path d="M8 30h24"/><rect x="11" y="18" width="7" height="4" rx="1.5"/><rect x="22" y="18" width="7" height="4" rx="1.5"/><path d="M18 20h4"/></svg>',
    engineer: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="20" r="13"/><rect x="11" y="16" width="7" height="6" rx="1"/><rect x="22" y="16" width="7" height="6" rx="1"/><path d="M18 19h4M15 28h10"/></svg>',
    user: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="20" r="13"/><circle cx="15" cy="17" r="1.5" fill="currentColor"/><circle cx="25" cy="17" r="1.5" fill="currentColor"/><path d="M13 24c2 4 12 4 14 0"/></svg>',
    chair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="#i-gavel"/></svg>',
  };

  const state = {
    result: null,
    pitch: '',
    deck: null,
    track: 'edtech',
    intensity: 'savage',
    autoMode: true,
    live: false,
    busy: false,
    playing: false,
    tour: false,
    tourAbort: false,
    gen: 0,
    isExample: false,
    lastFailedRequest: null,
    pendingComparison: null, // { avg, judges: { id: score } } set when user rewrites & re-judges
  };

  // ---------- Setup ----------
  const pitchEl = $('#pitch');
  const regionEl = $('#region');
  const customEl = $('#customRegion');
  const inputErrEl = $('#inputError');

  regionEl.innerHTML = REGIONS.map((r) => `<option value="${esc(r)}">${r === 'Custom' ? 'Custom (type your own)' : esc(r)}</option>`).join('');
  regionEl.value = 'Vietnam (HCM)';

  function updateSettingsSummary() {
    const tLabel = state.track === 'edtech' ? 'EdTech Sprint' : 'General VC';
    const rLabel = regionEl.value === 'Custom' && customEl.value.trim() ? customEl.value.trim() : regionEl.value;
    const hLabel = state.intensity.charAt(0).toUpperCase() + state.intensity.slice(1);
    const aLabel = state.autoMode ? 'Auto ON' : 'Manual';
    $('#settingsSummary').textContent = `${tLabel} · ${rLabel} · ${hLabel} · ${aLabel}`;
  }
  const autoSpeakChk = $('#autoSpeakChk');
  if (autoSpeakChk) {
    state.autoMode = autoSpeakChk.checked;
    autoSpeakChk.addEventListener('change', () => {
      state.autoMode = autoSpeakChk.checked;
      updateSettingsSummary();
      toast(state.autoMode ? 'Automation ON: uploads auto-judge and chair speaks verdicts.' : 'Manual mode: click buttons when ready.');
    });
  }

  regionEl.addEventListener('change', () => {
    customEl.classList.toggle('hidden', regionEl.value !== 'Custom');
    updateSettingsSummary();
  });
  customEl.addEventListener('input', updateSettingsSummary);

  $('#presets').innerHTML = DEMOS.map((d) => `<button type="button" class="chip" role="listitem" data-id="${d.id}">${esc(d.label)}</button>`).join('');
  $('#presets').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b || state.busy) return;
    loadPreset(b.dataset.id);
    toast('Sample loaded — click Slap My Pitch (or press Ctrl+Enter) to judge it.');
  });

  function loadPreset(id) {
    const d = DEMOS.find((x) => x.id === id);
    if (!d) return;
    pitchEl.value = d.pitch;
    $$('.chip').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
    if (d.result.meta.region && REGIONS.includes(d.result.meta.region)) {
      regionEl.value = d.result.meta.region;
      customEl.classList.add('hidden');
    }
    if (d.result.meta.track) {
      state.track = d.result.meta.track;
      $$('#track button').forEach((x) => {
        const on = x.dataset.v === state.track;
        x.classList.toggle('on', on);
        x.setAttribute('aria-checked', String(on));
      });
    }
    updateSettingsSummary();
    updateCount();
    clearInputError();
  }

  function showInputError(msg) {
    inputErrEl.textContent = msg;
    inputErrEl.classList.remove('hidden');
    pitchEl.classList.add('invalid');
  }
  function clearInputError() {
    inputErrEl.textContent = '';
    inputErrEl.classList.add('hidden');
    pitchEl.classList.remove('invalid');
  }

  function updateCount() {
    const len = pitchEl.value.length;
    const c = $('#count');
    c.textContent = `${len.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
    c.classList.toggle('over', len > MAX_CHARS);
    if (len > MAX_CHARS) {
      showInputError(`Pitch is ${len.toLocaleString()} characters — trim ${(len - MAX_CHARS).toLocaleString()} characters to stay under the 2,000-character limit.`);
    } else if (!inputErrEl.classList.contains('hidden')) {
      clearInputError();
    }
  }
  pitchEl.addEventListener('input', () => { updateCount(); $$('.chip').forEach((c) => c.classList.remove('on')); });
  pitchEl.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      unlockAudio();
      roast();
    }
  });

  // Global Ctrl+V paste anywhere: paste a slide image/PDF to auto-attach & judge!
  document.addEventListener('paste', (e) => {
    if (state.busy) return;
    const files = [...(e.clipboardData?.files || [])];
    const media = files.find((f) => f.type === 'application/pdf' || /^image\//.test(f.type));
    if (media) {
      e.preventDefault();
      handleDeckFile(media);
    }
  });

  $('#intensity').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.intensity = b.dataset.v;
    $$('#intensity button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    updateSettingsSummary();
  });

  $('#track').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.track = b.dataset.v;
    $$('#track button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    updateSettingsSummary();
  });

  // Drag-and-drop PDF or slide photo right onto the pitch card
  const pitchCard = $('#pitchCard');
  ['dragenter', 'dragover'].forEach((ev) => pitchCard.addEventListener(ev, (e) => { e.preventDefault(); pitchCard.classList.add('drag-over'); }));
  ['dragleave', 'drop'].forEach((ev) => pitchCard.addEventListener(ev, (e) => { e.preventDefault(); pitchCard.classList.remove('drag-over'); }));
  pitchCard.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) handleDeckFile(f);
  });

  // ---------- Live Mic Pitching (Web Speech API) ----------
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let listening = false;
  function stopMic(autoSubmit = false) {
    const wasListening = listening;
    listening = false;
    try { rec?.stop(); } catch { /* ignore */ }
    $('#micBtn').classList.remove('recording');
    $('#micLabel').textContent = 'Speak';
    if (wasListening && autoSubmit && state.autoMode && pitchEl.value.trim().length >= MIN_CHARS && !state.busy) {
      toast('Got your spoken pitch — judging automatically...');
      unlockAudio();
      setTimeout(() => roast(), 450);
    }
  }
  $('#micBtn').addEventListener('click', () => {
    if (state.busy) return;
    if (!SpeechRec) { toast('Live mic requires Chrome or Edge. You can still type or upload a PDF.'); return; }
    if (listening) { stopMic(true); return; }
    try {
      rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      const baseText = pitchEl.value.trim();
      rec.onresult = (ev) => {
        let spoken = '';
        for (let i = 0; i < ev.results.length; i++) spoken += ev.results[i][0].transcript;
        pitchEl.value = (baseText ? `${baseText} ` : '') + spoken.trim();
        updateCount();
      };
      rec.onerror = (ev) => {
        stopMic();
        const reason = ev?.error === 'not-allowed' ? 'Microphone permission denied.' : 'Microphone stopped.';
        toast(reason);
      };
      rec.onend = () => { if (listening) stopMic(); };
      rec.start();
      listening = true;
      $('#micBtn').classList.add('recording');
      $('#micLabel').textContent = 'Stop mic';
      toast('Listening... speak your pitch clearly.');
    } catch {
      stopMic();
      toast('Could not start microphone.');
    }
  });

  // ---------- Deck upload (PDF or slide photo) ----------
  function clearDeck() {
    state.deck = null;
    $('#deckFile').value = '';
    $('#deckCam').value = '';
    $('#deckChip').classList.add('hidden');
    $('#deckName').textContent = '';
  }
  function downscaleImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        const data = dataUrl.split(',')[1] || '';
        const bytes = Math.floor((data.length * 3) / 4);
        if (bytes > DECK_MAX_BYTES) return reject(new Error('Image is still over 3 MB. Try a tighter crop.'));
        resolve({ mimeType: 'image/jpeg', data, bytes });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
      img.src = url;
    });
  }
  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const res = String(fr.result || '');
        const data = res.includes(',') ? res.split(',')[1] : res;
        resolve({ mimeType: file.type || 'application/pdf', data, bytes: file.size });
      };
      fr.onerror = () => reject(new Error('Could not read that file.'));
      fr.readAsDataURL(file);
    });
  }
  async function handleDeckFile(file) {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImg = /^image\/(png|jpeg|jpg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isPdf && !isImg) { showInputError('Upload a PDF, PNG, JPG, or WEBP pitch slide.'); return; }
    if (isPdf && file.size > DECK_MAX_BYTES) { showInputError('PDF is over 3 MB. Export a smaller PDF and try again.'); return; }
    clearInputError();
    try {
      const encoded = isImg ? await downscaleImage(file) : await readFileBase64(file);
      state.deck = { name: file.name || 'slide.jpg', ...encoded };
      const kb = Math.max(1, Math.round(encoded.bytes / 1024));
      $('#deckName').textContent = `${state.deck.name} (${kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`})`;
      $('#deckChip').classList.remove('hidden');
      if (state.autoMode && !state.busy) {
        toast('Deck attached — judging automatically...', 2000);
        unlockAudio();
        setTimeout(() => { if (state.deck && !state.busy) roast(); }, 650);
      } else {
        toast('Deck attached. Click Slap My Pitch to judge it.');
      }
    } catch (e) {
      showInputError(e.message || 'Could not load that file.');
    }
  }
  $('#deckFile').addEventListener('change', (e) => handleDeckFile(e.target.files?.[0]));
  $('#deckCam').addEventListener('change', (e) => handleDeckFile(e.target.files?.[0]));
  $('#deckClear').addEventListener('click', clearDeck);

  // ---------- Score history ----------
  function loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(raw) ? raw.slice(-12) : [];
    } catch { return []; }
  }
  function saveHistory(items) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(-12))); } catch { /* private mode */ }
  }
  function renderHistory() {
    const items = loadHistory();
    const bars = $('#historyBars');
    const note = $('#historyNote');
    if (!items.length) {
      note.textContent = 'Run a live roast (or Auto-Fix & Re-Judge) to track your score climb.';
      bars.innerHTML = '';
      return;
    }
    const first = items[0].avg;
    const latest = items[items.length - 1].avg;
    const diff = Math.round((latest - first) * 10) / 10;
    note.textContent = items.length > 1
      ? `${items.length} versions · ${first} → ${latest} (${diff >= 0 ? '+' : ''}${diff})`
      : `v1 recorded · ${latest}/10`;
    bars.innerHTML = items.map((h, i) => {
      const pct = Math.max(8, Math.min(100, Math.round((h.avg / 10) * 100)));
      const cls = i === items.length - 1 ? 'bar-col latest' : 'bar-col';
      return `<div class="${cls}" title="${esc(h.label || `v${i + 1}`)} — ${h.avg}/10 (${esc(h.decision)})"><small>${h.avg}</small><div class="bar ${esc(h.decision)}" style="height:${pct}%"></div><small>v${i + 1}</small></div>`;
    }).join('');
  }
  function recordHistory(chair, label) {
    const items = loadHistory();
    items.push({ avg: chair.average, decision: chair.decision, larpMeter: chair.larpMeter, label: String(label || '').slice(0, 60), at: Date.now() });
    saveHistory(items);
    renderHistory();
  }
  function updateLatestHistory(chair) {
    if (state.isExample) return;
    const items = loadHistory();
    if (!items.length) return;
    items[items.length - 1].avg = chair.average;
    items[items.length - 1].decision = chair.decision;
    items[items.length - 1].larpMeter = chair.larpMeter;
    saveHistory(items);
    renderHistory();
  }

  // ---------- Health (only shows Live AI when Gemini actually responds) ----------
  function checkHealth() {
    fetch('/api/health').then((r) => r.json()).then((h) => {
      state.live = Boolean(h.ai);
      const pill = $('#statusPill');
      pill.classList.toggle('live', state.live);
      $('#statusText').textContent = state.live ? 'Live AI' : 'Offline / Demo';
      pill.title = state.live
        ? `Verified Gemini API (${h.activeModel || 'ready'})`
        : `Live AI unavailable: ${h.reason || 'check server config'}`;
    }).catch(() => {
      state.live = false;
      $('#statusPill').classList.remove('live');
      $('#statusText').textContent = 'Offline / Demo';
      $('#statusPill').title = 'Server health check failed';
    });
  }
  checkHealth();

  // ---------- Busy state & Error Banner ----------
  function setBusy(on) {
    state.busy = on;
    $('#roastBtn').disabled = on;
    $('#exampleBtn').disabled = on;
    $('#autoFixBtn').disabled = on;
    $('#autoFixBtnTop').disabled = on;
    $('#roastBtnText').textContent = on ? 'Judging your pitch...' : 'Slap My Pitch';
  }
  function showErrorBanner(title, detail) {
    $('#errorTitle').textContent = title;
    $('#errorDetail').textContent = detail;
    $('#errorBanner').classList.remove('hidden');
  }
  function hideErrorBanner() {
    $('#errorBanner').classList.add('hidden');
  }

  const toast = (msg, ms = 2600) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    if (ms) toast._t = setTimeout(() => t.classList.add('hidden'), ms);
  };

  function hud(on, msg) {
    const bar = $('#liveProgress');
    if (!bar) return;
    if (on) {
      $('#liveProgressText').textContent = msg || '3 judges + 1 chair are scoring your pitch...';
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  // ---------- Roast ----------
  async function roast(pitchOverride, opts = {}) {
    if (state.busy) return;
    if (listening) stopMic();
    const pitch = (pitchOverride ?? pitchEl.value).trim();
    const deckPayload = pitchOverride ? null : state.deck;

    if (pitch.length > MAX_CHARS) {
      showInputError(`Pitch is ${pitch.length.toLocaleString()} characters — trim ${(pitch.length - MAX_CHARS).toLocaleString()} characters to stay under the 2,000-character limit.`);
      pitchEl.focus();
      return;
    }
    if (!deckPayload && pitch.length < MIN_CHARS) {
      showInputError('Enter at least one real sentence (12+ characters), or attach a PDF/slide image.');
      pitchEl.focus();
      return;
    }

    clearInputError();
    hideErrorBanner();
    stopAudio();
    setBusy(true);
    hud(true, deckPayload ? 'Reading your deck & scoring with 3 judges + 1 chair...' : '3 judges + 1 chair are scoring your pitch...');
    const reqArgs = {
      pitch,
      deck: deckPayload ? { mimeType: deckPayload.mimeType, data: deckPayload.data } : undefined,
      region: regionEl.value,
      customRegion: customEl.value,
      intensity: state.intensity,
      track: state.track,
    };

    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), deckPayload ? 75000 : 55000);
      const r = await fetch('/api/roast', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify(reqArgs),
      });
      clearTimeout(to);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = data.error || `HTTP ${r.status}`;
        const err = new Error(msg);
        err.status = r.status;
        throw err;
      }
      hud(false);
      setBusy(false);
      state.isExample = false;
      state.lastFailedRequest = null;
      state.pitch = data.pitch || pitch || deckPayload?.name || '';
      await render(data, { animate: true, isExample: false, comparison: opts.comparison || null });
    } catch (err) {
      hud(false);
      setBusy(false);
      const detail = err.name === 'AbortError'
        ? 'The AI panel timed out. You can retry live AI or preview an offline quick panel.'
        : (err.message || 'Could not reach the AI panel.');
      state.lastFailedRequest = { pitchOverride, opts, pitch, deckPayload };
      showErrorBanner(err.status === 429 ? 'Rate limit reached' : 'Live AI unavailable', detail);
      $('#errorBanner').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  $('#retryBtn').addEventListener('click', () => {
    if (!state.lastFailedRequest || state.busy) return;
    const { pitchOverride, opts } = state.lastFailedRequest;
    roast(pitchOverride, opts);
  });
  $('#offlineBtn').addEventListener('click', async () => {
    if (!state.lastFailedRequest || state.busy) return;
    const { pitch, deckPayload, opts } = state.lastFailedRequest;
    hideErrorBanner();
    const demo = DEMOS.find((d) => d.pitch.trim() === pitch);
    const result = demo ? structuredClone(demo.result) : localRoast(pitch || deckPayload?.name || 'Uploaded pitch deck');
    result.meta.mode = demo ? 'cached demo (offline fallback)' : 'offline heuristic (AI offline)';
    state.isExample = Boolean(demo);
    state.pitch = pitch || deckPayload?.name || '';
    await render(result, { animate: true, isExample: false, comparison: opts?.comparison || null });
  });

  // Simple heuristic fallback so the app never dead-ends if the AI is down.
  function localRoast(pitch) {
    const p = pitch.toLowerCase();
    const buzz = ['blockchain', 'nft', 'quantum', 'web3', 'metaverse', 'revolutionary', 'disrupt', 'synergy', 'ai-powered', 'uber for', 'world'].filter((w) => p.includes(w)).length;
    const traction = /(\d+)\s*(users|customers|traders|students|schools|centers|paying|pilot|revenue|mrr)/.test(p) ? 2 : 0;
    const money = /(\$|n|£|€|₹)\s?\d|per month|subscription|fee|pricing/.test(p) ? 1 : 0;
    const base = Math.max(1, Math.min(9, 5 + traction + money - buzz * 1.5));
    const mk = (id, name, role, voice, d, roastLine, flag, fix, q) => {
      const score = Math.max(1, Math.min(10, Math.round(base + d)));
      return { id, name, role, voice, score, vote: score >= 6 ? 'IN' : 'OUT', roast: roastLine, strengths: traction ? ['You mention real traction'] : [], redFlags: [flag], fix, question: q };
    };
    const judges = [
      mk('shark', 'Vex Moneta', 'The Shark VC', 'Charon', 0, money ? 'At least you know how you make money. Now make more of it.' : 'I searched this pitch for a business model. Still searching.', money ? 'Unclear market size' : 'No business model mentioned', 'State who pays, how much, and how often.', 'How big can this get in three years?'),
      mk('engineer', 'Ada Kernel', 'The Principal Engineer', 'Kore', -1, buzz ? `I counted ${buzz} buzzwords and zero architecture.` : 'Sounds buildable. Suspiciously reasonable.', buzz ? 'Buzzwords hide the real tech' : 'Defensibility unclear', 'Describe the one technical thing that makes this hard to copy.', 'What is the hardest technical risk?'),
      mk('user', 'Mo Everyday', 'The Real User', 'Puck', 1, pitch.length > 400 ? 'I lost interest halfway through. So will your customers.' : 'I get it. Do I need it? Convince me.', 'Value is not obvious in 5 seconds', 'Lead with the pain the user feels today.', 'Why would I switch from what I use now?'),
    ];
    const avg = judges.reduce((a, j) => a + j.score, 0) / 3;
    const ins = judges.filter((j) => j.vote === 'IN').length;
    const larpMeter = Math.max(0, Math.min(100, Math.round(100 - avg * 10 + (3 - ins) * 4 - 6)));
    const decision = avg >= 7 && ins >= 2 ? 'FUND' : avg < 4.5 || ins === 0 ? 'LARP' : 'PIVOT';
    return {
      judges,
      chair: { headline: `${decision}: the panel has questions.`, summary: 'This is an offline quick read. Retry live AI for a full, specific roast.', topFixes: judges.map((j) => j.fix), betterPitch: 'We help [specific user] solve [painful problem] by [unique approach], and they pay [price].', elevator: 'Name the user, the pain, your unique approach, proof that people want it, and how you make money, in that order.', average: Math.round(avg * 10) / 10, ins, larpMeter, decision },
      meta: { mode: 'offline heuristic', models: ['local rules'], ms: 0, region: regionEl.value, intensity: state.intensity, track: state.track },
    };
  }

  // ---------- Render (Live Judging Room staged reveal) ----------
  function ring(score) {
    const C = 2 * Math.PI * 24;
    return `<div class="ring" aria-label="Score ${score} out of 10"><svg viewBox="0 0 58 58"><circle class="track" cx="29" cy="29" r="24" fill="none" stroke-width="6"/><circle class="bar" cx="29" cy="29" r="24" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-target="${C * (1 - score / 10)}"/></svg><span class="score-num" data-target="${score}">0</span></div>`;
  }

  function quickRepliesFor(j) {
    if (j.id === 'shark') return [
      { label: 'We have paying pilots', text: 'We already have paying pilot customers and a clear recurring B2B monthly plan.' },
      { label: '85%+ gross margin', text: 'Our lightweight AI pipeline gives 85%+ gross margin with organic campus growth.' },
    ];
    if (j.id === 'engineer') return [
      { label: 'Deterministic scoring', text: 'We combine structured JSON schemas with deterministic verification, not a single prompt.' },
      { label: 'Benchmarked + fallback', text: 'We benchmarked accuracy on real test cases and built fast automatic fallback handling.' },
    ];
    return [
      { label: '10-sec zero-setup UX', text: 'Users get real value in under 10 seconds with zero account setup or friction.' },
      { label: 'Weekly student habit', text: 'Students use it weekly before presentations, oral exams, and demo days.' },
    ];
  }

  function judgeCard(j, prevScore) {
    const deltaTag = Number.isFinite(prevScore)
      ? `<span class="j-delta ${j.score > prevScore ? 'up' : j.score < prevScore ? 'down' : ''}">${prevScore} → ${j.score}</span>`
      : '';
    const qrs = quickRepliesFor(j).map((q) => `<button type="button" class="qr-btn" data-reply="${esc(q.text)}">${esc(q.label)}</button>`).join('');
    return `<article class="judge ${esc(j.id)} judge-enter" data-id="${esc(j.id)}">
      <div class="j-head">
        <div class="avatar">${AVATARS[j.id] || ''}</div>
        <div><p class="j-name">${esc(j.name)}</p><p class="j-role">${esc(j.role)}</p></div>
        ${ring(j.score)}
      </div>
      <div class="j-meta-row">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="vote ${j.vote}">${icon(j.vote === 'IN' ? 'check' : 'alert')}${j.vote === 'IN' ? "I'M IN" : "I'M OUT"}</span>
          ${deltaTag}
        </div>
        <button type="button" class="btn ghost sm speak-one" aria-label="Hear ${esc(j.name)}" title="Hear this judge">${icon('play')}<span>Hear</span></button>
      </div>
      <p class="roast">"${esc(j.roast)}"</p>
      <details class="j-details">
        <summary>Strengths, risks &amp; fix</summary>
        ${j.strengths?.length ? `<ul class="j-list good">${j.strengths.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('')}</ul>` : ''}
        ${j.redFlags?.length ? `<ul class="j-list">${j.redFlags.map((s) => `<li>${icon('alert')}<span>${esc(s)}</span></li>`).join('')}</ul>` : ''}
        ${j.fix ? `<p class="j-fix"><b>Fix:</b> ${esc(j.fix)}</p>` : ''}
      </details>
      <div class="clap">
        <p class="q">${icon('message')}<span>${esc(j.question || 'Anything to add?')}</span></p>
        <div class="quick-replies" aria-label="1-click sample replies">${qrs}</div>
        <div class="clap-row">
          <input type="text" maxlength="600" placeholder="Clap back (or tap a quick reply above)" aria-label="Answer ${esc(j.name)}" />
          <button type="button" class="btn sm clap-btn" aria-label="Send answer to ${esc(j.name)}">${icon('send')}</button>
        </div>
      </div>
    </article>`;
  }

  function animateNum(el, to, ms = 700, decimals = 0) {
    const from = Number(el.textContent) || 0;
    if (reducedMotion()) { el.textContent = decimals ? to.toFixed(decimals) : String(Math.round(to)); return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const val = from + (to - from) * (1 - Math.pow(1 - k, 3));
      el.textContent = decimals ? val.toFixed(decimals) : String(Math.round(val));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function formatDelta(prevAvg, newAvg) {
    const diff = Math.round((newAvg - prevAvg) * 10) / 10;
    const sign = diff > 0 ? '+' : '';
    const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
    const label = diff === 0 ? 'no change' : `${sign}${diff}`;
    return { text: `Rewrite score change: ${prevAvg} → ${newAvg} (${label})`, cls };
  }

  async function render(result, { animate = true, isExample = false, comparison = null } = {}) {
    state.result = result;
    const { judges, chair, meta, deck } = result;

    $('#exampleBanner').classList.toggle('hidden', !isExample);

    const dr = $('#deckRead');
    if (deck) {
      dr.classList.remove('hidden');
      $('#deckMeta').textContent = `${deck.company} · ~${deck.slides} slide${deck.slides === 1 ? '' : 's'}`;
      $('#deckOneLiner').textContent = deck.oneLiner || '';
      $('#deckMissing').innerHTML = deck.missing?.length
        ? deck.missing.map((m) => `<span class="m">Missing: ${esc(m)}</span>`).join('')
        : '<span class="m ok">All standard investor-deck sections spotted</span>';
      $('#deckText').textContent = deck.extractedPitch || '';
    } else {
      dr.classList.add('hidden');
    }

    // Reveal the judging room first, then bring judges in one by one
    const panelSec = $('#panel');
    const judgesEl = $('#judges');
    panelSec.classList.remove('hidden');
    $('#spotlight').classList.add('hidden');
    $('#verdict').classList.add('hidden');
    judgesEl.innerHTML = '';

    if (animate) {
      (isExample ? $('#exampleBanner') : panelSec).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const stepDelay = animate && !reducedMotion() ? 380 : 0;
    for (const j of judges) {
      const prevScore = comparison?.judges?.[j.id];
      const wrap = document.createElement('div');
      wrap.innerHTML = judgeCard(j, prevScore);
      const card = wrap.firstElementChild;
      judgesEl.appendChild(card);
      requestAnimationFrame(() => {
        const bar = $('.ring .bar', card);
        const num = $('.score-num', card);
        if (bar) bar.style.strokeDashoffset = bar.dataset.target;
        if (num) animateNum(num, j.score, 650);
      });
      if (stepDelay) await sleep(stepDelay);
    }

    if (stepDelay) await sleep(260);

    // Now land the verdict stamp!
    const d = chair.decision;
    const sp = $('#spotlight');
    sp.className = `spotlight ${d}`;
    sp.classList.remove('hidden');
    $('#spotStamp').textContent = d;
    $('#spotKicker').textContent = `${isExample ? 'Example verdict' : 'Panel verdict'} · ${chair.average}/10 average · ${chair.ins}/3 judges IN`;
    $('#spotHeadline').textContent = chair.headline;
    $('#spotNext').innerHTML = d === 'FUND'
      ? 'Next: Click <b>Hear Panel</b> to play the voices, or <b>Print Scorecard</b> for demo day.'
      : 'Next: Click <b>Auto-Fix &amp; Re-Judge</b> to automatically rewrite &amp; re-score your pitch, or tap a 1-click reply on any judge below.';

    const deltaInfo = comparison ? formatDelta(comparison.avg, chair.average) : null;
    for (const id of ['#spotDelta', '#vDelta']) {
      const el = $(id);
      if (deltaInfo) {
        el.textContent = deltaInfo.text;
        el.className = `score-delta ${deltaInfo.cls}`;
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }

    $('#verdict').classList.remove('hidden');
    const st = $('#stamp');
    st.textContent = d;
    st.className = `stamp ${d}`;
    void st.offsetWidth;
    st.classList.add('slam');
    $('#chairAvatar').innerHTML = AVATARS.chair;
    $('#vHeadline').textContent = chair.headline;
    $('#vSummary').textContent = chair.summary;
    $('#vFixes').innerHTML = (chair.topFixes || []).map((f) => `<li>${esc(f)}</li>`).join('');
    $('#vBetter').textContent = chair.betterPitch ? `"${chair.betterPitch}"` : '';
    $('#vElevator').textContent = chair.elevator || '';
    animateNum($('#larpNum'), chair.larpMeter, 900);
    $('#avgNum').textContent = chair.average;
    $('#insNum').textContent = chair.ins;
    $('#needle').style.transform = `rotate(${-90 + (chair.larpMeter / 100) * 180}deg)`;

    $('#meta').innerHTML = [
      ['Mode', meta.mode],
      ['Models', (meta.models || []).join(', ')],
      ['Latency', meta.ms ? `${(meta.ms / 1000).toFixed(1)}s` : 'instant'],
      ['Track / Market / Heat', `${meta.track || state.track} / ${meta.region || 'Global'} / ${meta.intensity || state.intensity}`],
    ].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

    if (!isExample) {
      recordHistory(chair, deck?.company || state.pitch.slice(0, 48));
      if (state.autoMode && !state.tour && actx) {
        say(`The chair verdict... ${chair.decision}. ${chair.headline}`, 'Despina');
      }
    } else {
      renderHistory();
    }
  }

  // ---------- Rebuttal (Clap Back) ----------
  $('#judges').addEventListener('click', async (e) => {
    const card = e.target.closest('.judge');
    if (!card || !state.result) return;
    const j = state.result.judges.find((x) => x.id === card.dataset.id);
    if (!j) return;
    if (e.target.closest('.speak-one')) {
      unlockAudio();
      stopAudio();
      state.playing = true;
      card.classList.add('speaking');
      await say(j.roast, j.voice);
      card.classList.remove('speaking');
      state.playing = false;
      return;
    }
    if (e.target.closest('.clap-btn')) clapBack(card, j);
    if (e.target.closest('.qr-btn')) {
      const qr = e.target.closest('.qr-btn');
      const input = $('.clap-row input', card);
      if (input) input.value = qr.dataset.reply || '';
      clapBack(card, j, qr.dataset.reply);
    }
    if (e.target.closest('.clap-retry')) {
      const btn = e.target.closest('.clap-retry');
      clapBack(card, j, btn.dataset.answer);
    }
  });
  $('#judges').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.clap-row input')) {
      const card = e.target.closest('.judge');
      if (card && state.result) clapBack(card, state.result.judges.find((x) => x.id === card.dataset.id));
    }
  });

  async function clapBack(card, j, retryAnswer) {
    const input = $('.clap-row input', card);
    const btn = $('.clap-btn', card);
    if (btn.disabled) return;
    const answer = (retryAnswer ?? input.value).trim();
    if (answer.length < 3) { toast('Type an answer first (at least 3 characters).'); input.focus(); return; }
    if (answer.length > 600) { toast('Keep your answer under 600 characters.'); input.focus(); return; }
    btn.disabled = true;
    input.disabled = true;
    try {
      const r = await fetch('/api/rebut', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ judgeId: j.id, pitch: state.pitch, question: j.question, answer, score: j.score, intensity: state.intensity }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
      const prevScore = j.score;
      const newScore = data.newScore;
      const delta = newScore - prevScore;
      j.score = newScore;
      j.vote = newScore >= 6 ? 'IN' : 'OUT';

      let rep = $('.reply', card);
      if (!rep) { rep = document.createElement('p'); rep.className = 'reply'; $('.clap', card).appendChild(rep); }
      rep.innerHTML = `${esc(data.reply)} <span class="delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}">${prevScore} → ${newScore}/10</span>`;

      const voteEl = $('.vote', card);
      if (voteEl) {
        voteEl.className = `vote ${j.vote}`;
        voteEl.innerHTML = `${icon(j.vote === 'IN' ? 'check' : 'alert')}${j.vote === 'IN' ? "I'M IN" : "I'M OUT"}`;
      }
      const bar = $('.ring .bar', card);
      const C = 2 * Math.PI * 24;
      bar.style.strokeDashoffset = C * (1 - newScore / 10);
      animateNum($('.score-num', card), newScore, 500);
      recomputePanel();
      input.value = '';
      unlockAudio();
      say(data.reply, j.voice);
    } catch (err) {
      let rep = $('.reply', card);
      if (!rep) { rep = document.createElement('p'); rep.className = 'reply'; $('.clap', card).appendChild(rep); }
      rep.innerHTML = `${esc(err.message || 'Could not reach judge.')} <button type="button" class="btn ghost sm clap-retry" data-answer="${esc(answer)}" style="margin-left:8px;min-height:30px;padding:4px 10px;font-size:12px">Retry</button>`;
    } finally {
      btn.disabled = false;
      input.disabled = false;
    }
  }

  function recomputePanel() {
    const js = state.result.judges;
    const avg = js.reduce((a, j) => a + j.score, 0) / js.length;
    const ins = js.filter((j) => j.vote === 'IN').length;
    const c = state.result.chair;
    c.average = Math.round(avg * 10) / 10;
    c.ins = ins;
    c.larpMeter = Math.max(0, Math.min(100, Math.round(100 - avg * 10 + (3 - ins) * 4 - 6)));
    c.decision = avg >= 7 && ins >= 2 ? 'FUND' : avg < 4.5 || ins === 0 ? 'LARP' : 'PIVOT';
    $('#avgNum').textContent = c.average;
    $('#insNum').textContent = ins;
    animateNum($('#larpNum'), c.larpMeter, 700);
    $('#needle').style.transform = `rotate(${-90 + (c.larpMeter / 100) * 180}deg)`;
    const st = $('#stamp');
    if (st.textContent !== c.decision) {
      st.textContent = c.decision; st.className = `stamp ${c.decision}`; void st.offsetWidth; st.classList.add('slam');
      $('#spotlight').className = `spotlight ${c.decision}`;
      $('#spotStamp').textContent = c.decision;
      toast(`Verdict changed to ${c.decision}!`);
    }
    $('#spotKicker').textContent = `${state.isExample ? 'Example verdict' : 'Panel verdict'} · ${c.average}/10 average · ${ins}/3 judges IN`;
    updateLatestHistory(c);
  }

  // ---------- Voice (Gemini TTS with Web Audio unlock + browser fallback) ----------
  let actx = null;
  let currentSrc = null;
  const audioCache = new Map();
  function unlockAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch { /* no web audio */ }
    return actx;
  }
  function fetchVoice(text, voice) {
    const key = `${voice}|${text}`;
    if (!audioCache.has(key)) {
      const p = fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, voice }) })
        .then((r) => { if (!r.ok) throw new Error('tts'); return r.arrayBuffer(); });
      p.catch(() => audioCache.delete(key));
      audioCache.set(key, p);
    }
    return audioCache.get(key);
  }
  async function playBuffer(buf) {
    const ab = await actx.decodeAudioData(buf.slice(0));
    return new Promise((resolve) => {
      const src = actx.createBufferSource();
      src.buffer = ab;
      src.connect(actx.destination);
      src.onended = resolve;
      currentSrc = src;
      src.start();
    });
  }
  function browserSpeak(text, voice) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
      const guard = setTimeout(finish, Math.max(8000, text.length * 95));
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      u.pitch = { Charon: 0.78, Kore: 1, Puck: 1.25, Despina: 1.06 }[voice] || 1;
      u.onend = finish; u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }
  async function say(text, voice) {
    if (!text) return;
    const gen = state.gen;
    try {
      if (!actx) throw new Error('no ctx');
      const buf = await Promise.race([fetchVoice(text, voice), sleep(18000).then(() => { throw new Error('slow'); })]);
      if (gen !== state.gen) return;
      await playBuffer(buf);
    } catch {
      if (gen !== state.gen) return;
      await browserSpeak(text, voice);
    }
  }
  function stopAudio() {
    state.playing = false;
    state.gen = (state.gen || 0) + 1;
    try { currentSrc?.stop(); } catch { /* already stopped */ }
    currentSrc = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    $$('.judge.speaking').forEach((c) => c.classList.remove('speaking'));
    setPlayBtn(false);
  }
  function setPlayBtn(on) {
    $('#playPanelBtn').innerHTML = on ? `${icon('stop')}<span>Stop Voices</span>` : `${icon('play')}<span>Hear Panel (3 Judges + 1 Chair)</span>`;
  }

  async function playPanel() {
    if (!state.result) return;
    if (state.playing) { stopAudio(); return; }
    unlockAudio();
    stopAudio();
    state.playing = true;
    setPlayBtn(true);
    const { judges, chair } = state.result;
    const lines = [
      ...judges.map((j) => ({ id: j.id, voice: j.voice, text: `${j.name}. ${j.score} out of 10. ${j.roast}` })),
      { id: 'chair', voice: 'Despina', text: `The chair verdict... ${chair.decision}. ${chair.headline} ${chair.summary}` },
    ];
    lines.forEach((l) => fetchVoice(l.text, l.voice).catch(() => {}));
    for (const l of lines) {
      if (!state.playing) break;
      const card = $(`.judge[data-id="${l.id}"]`);
      if (card) { card.classList.add('speaking'); card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); }
      else $('#verdict').scrollIntoView({ behavior: 'smooth', block: 'center' });
      await say(l.text, l.voice);
      card?.classList.remove('speaking');
      await sleep(250);
    }
    state.playing = false;
    setPlayBtn(false);
  }

  // ---------- Actions ----------
  $('#roastBtn').addEventListener('click', () => { unlockAudio(); roast(); });
  $('#exampleBtn').addEventListener('click', async () => {
    if (state.busy || !DEMOS[0]) return;
    hideErrorBanner();
    clearInputError();
    loadPreset(DEMOS[0].id);
    state.isExample = true;
    state.pitch = DEMOS[0].pitch;
    await render(structuredClone(DEMOS[0].result), { animate: true, isExample: true });
  });
  $('#playPanelBtn').addEventListener('click', playPanel);
  $('#hearVerdictBtn').addEventListener('click', async () => {
    if (!state.result) return;
    unlockAudio(); stopAudio(); state.playing = true;
    const c = state.result.chair;
    await say(`The chair verdict... ${c.decision}. ${c.headline} ${c.summary} Here is your better pitch. ${c.betterPitch}`, 'Despina');
    state.playing = false;
  });

  function autoFix() {
    if (!state.result || state.busy) return;
    const c = state.result.chair;
    const fixed = c.elevator || c.betterPitch;
    if (!fixed) return;
    // Save real before-scores so the new ruling shows the real change (never faked)
    const comparison = {
      avg: c.average,
      judges: Object.fromEntries(state.result.judges.map((j) => [j.id, j.score])),
    };
    clearDeck();
    pitchEl.value = fixed;
    updateCount();
    $$('.chip').forEach((x) => x.classList.remove('on'));
    $('#pitchCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Loaded The Gavel rewrite. Re-judging to measure your real score change...', 2400);
    roast(fixed, { comparison });
  }
  $('#autoFixBtn').addEventListener('click', () => { unlockAudio(); autoFix(); });
  $('#autoFixBtnTop').addEventListener('click', () => { unlockAudio(); autoFix(); });
  $('#jumpVerdictBtn').addEventListener('click', () => ($('#fixesAnchor') || $('#verdict')).scrollIntoView({ behavior: 'smooth', block: 'center' }));
  $('#printBtn').addEventListener('click', () => window.print());
  $('#toTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  $('#copyBtn').addEventListener('click', async () => {
    if (!state.result) return;
    const { judges, chair } = state.result;
    const txt = `PitchSlap verdict: ${chair.decision} (${chair.average}/10, LARP meter ${chair.larpMeter}%)\n${chair.headline}\n\n${judges.map((j) => `${j.name} (${j.score}/10): "${j.roast}"`).join('\n')}\n\nBetter pitch: ${chair.betterPitch}\n${location.origin}`;
    try { await navigator.clipboard.writeText(txt); toast('Roast copied. Go share it.'); } catch { toast('Copy failed — select the text manually.'); }
  });

  // ---------- Pricing & Waitlist ----------
  $$('.plan-btn').forEach((b) => b.addEventListener('click', () => {
    const plan = b.dataset.plan;
    if (plan === 'free') {
      $('#pitchCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      pitchEl.focus();
      return;
    }
    $('#wlPlan').value = plan;
    $('#waitlist').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('#wlEmail').focus();
  }));
  $('#waitlist').addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailEl = $('#wlEmail');
    const msgEl = $('#wlMsg');
    const btn = $('#wlBtn');
    if (btn.disabled) return;
    const email = emailEl.value.trim();
    const plan = $('#wlPlan').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      msgEl.className = 'muted wl-msg err';
      msgEl.textContent = 'Enter a valid email address.';
      emailEl.focus();
      return;
    }
    btn.disabled = true;
    $('#wlBtnText').textContent = 'Saving...';
    try {
      const r = await fetch('/api/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, plan }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Could not save your spot.');
      msgEl.className = 'muted wl-msg ok';
      msgEl.textContent = `You're on the ${plan === 'cohort' ? 'Cohort pilot' : plan === 'founder' ? 'Founder Pro' : 'updates'} list (${email}). We'll reach out shortly.`;
      emailEl.value = '';
    } catch (err) {
      msgEl.className = 'muted wl-msg err';
      msgEl.textContent = err.message || 'Could not reach the server. Try again in a moment.';
    } finally {
      btn.disabled = false;
      $('#wlBtnText').textContent = 'Get early access';
    }
  });

  // ---------- Auto-Pilot Tour (hands-free guided demo) ----------
  async function focusOn(el, msg, ms = 2200) {
    if (!el || state.tourAbort) return;
    $$('.tour-focus').forEach((x) => x.classList.remove('tour-focus'));
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('tour-focus');
    toast(msg, 0);
    await sleep(ms);
    el.classList.remove('tour-focus');
  }
  async function tour() {
    if (state.tour) {
      state.tourAbort = true;
      return;
    }
    if (state.busy) return;
    state.tour = true;
    state.tourAbort = false;
    $('#tourLabel').textContent = 'Stop Tour';
    unlockAudio();
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Auto-Pilot: hands-free tour of the live judging room. Click Stop Tour anytime.', 0);
      await sleep(1800);
      if (state.tourAbort) return;
      await focusOn($('#presets'), 'Step 1: Pick any sample pitch, paste your own, or upload a PDF/slide.', 1800);
      loadPreset('blockpaws');
      await focusOn($('#pitch'), 'Loaded a classic LARP: NFT dog walking with quantum AI.', 1800);
      await focusOn($('#settingsBox'), 'Step 2: Track, Market, and Heat live cleanly inside Settings.', 1700);
      if (state.tourAbort) return;
      // Show the cached example if AI is offline, or run live AI if available
      if (state.live) {
        await roast();
      } else {
        const bp = DEMOS.find((d) => d.id === 'blockpaws');
        if (bp) {
          state.isExample = true;
          state.pitch = bp.pitch;
          await render(structuredClone(bp.result), { animate: true, isExample: true });
        }
      }
      if (state.tourAbort) return;
      await focusOn($('#spotlight'), 'Step 3: Judges enter one by one, scores count up, then the verdict stamp lands.', 2200);
      await focusOn($('#judges'), 'Tap "Strengths, risks & fix" on any judge, or clap back to change their score.', 2200);
      await focusOn($('#verdict'), 'Step 4: The Gavel (chair) computes the LARP Meter and rewrites your pitch.', 2200);
      toast('Tour complete! Now paste your own pitch and click Slap My Pitch.', 2800);
    } finally {
      $$('.tour-focus').forEach((x) => x.classList.remove('tour-focus'));
      state.tour = false;
      state.tourAbort = false;
      $('#tourLabel').textContent = 'Auto-Pilot';
    }
  }
  $('#tourBtn').addEventListener('click', tour);

  // ---------- Initial load (clean judging room, no sample verdict by default) ----------
  updateSettingsSummary();
  updateCount();
  renderHistory();
  if (new URLSearchParams(location.search).get('tour') === '1') setTimeout(tour, 800);
})();
