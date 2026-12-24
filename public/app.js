(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DEMOS = window.PITCHSLAP_DEMOS || [];
  const REGIONS = ['Global', 'Vietnam (HCM)', 'Singapore', 'United States', 'United Kingdom', 'European Union', 'Nigeria', 'India', 'Canada', 'Australia', 'South Africa', 'Kenya', 'Ghana', 'UAE', 'Brazil', 'Japan', 'Custom'];

  const AVATARS = {
    shark: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 26c6-2 10-12 14-18 2 6 6 14 14 18"/><path d="M8 30h24"/><rect x="11" y="18" width="7" height="4" rx="1.5"/><rect x="22" y="18" width="7" height="4" rx="1.5"/><path d="M18 20h4"/></svg>',
    engineer: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="20" r="13"/><rect x="11" y="16" width="7" height="6" rx="1"/><rect x="22" y="16" width="7" height="6" rx="1"/><path d="M18 19h4M15 28h10"/></svg>',
    user: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="20" r="13"/><circle cx="15" cy="17" r="1.5" fill="currentColor"/><circle cx="25" cy="17" r="1.5" fill="currentColor"/><path d="M13 24c2 4 12 4 14 0"/></svg>',
    chair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="#i-gavel"/></svg>',
  };

  const state = { result: null, pitch: '', deck: null, track: 'edtech', intensity: 'savage', live: false, busy: false, playing: false, tour: false, gen: 0 };
  const HISTORY_KEY = 'pitchslap_history_v1';

  // ---------- Setup ----------
  const pitchEl = $('#pitch');
  const regionEl = $('#region');
  const customEl = $('#customRegion');
  regionEl.innerHTML = REGIONS.map((r) => `<option value="${esc(r)}">${r === 'Custom' ? 'Custom (type your own)' : esc(r)}</option>`).join('');
  regionEl.addEventListener('change', () => customEl.classList.toggle('hidden', regionEl.value !== 'Custom'));

  $('#presets').innerHTML = DEMOS.map((d) => `<button type="button" class="chip" role="listitem" data-id="${d.id}">${esc(d.label)}</button>`).join('');
  $('#presets').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    loadPreset(b.dataset.id);
  });
  function loadPreset(id) {
    const d = DEMOS.find((x) => x.id === id);
    if (!d) return;
    pitchEl.value = d.pitch;
    $$('.chip').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
    if (d.result.meta.region && REGIONS.includes(d.result.meta.region)) regionEl.value = d.result.meta.region;
    updateCount();
  }

  const updateCount = () => { $('#count').textContent = `${pitchEl.value.length} / 2000`; };
  pitchEl.addEventListener('input', () => { updateCount(); $$('.chip').forEach((c) => c.classList.remove('on')); });
  pitchEl.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); unlockAudio(); roast(); }
  });
  document.addEventListener('paste', (e) => {
    if (state.busy) return;
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type === 'application/pdf' || /^image\//.test(x.type));
    if (f) { e.preventDefault(); handleDeckFile(f); }
  });

  $('#intensity').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.intensity = b.dataset.v;
    $$('#intensity button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
  });

  $('#track').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.track = b.dataset.v;
    $$('#track button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
  });

  // Drag-and-drop PDF or slide photo right onto the pitch card
  const pitchCard = $('#pitchCard');
  ['dragenter', 'dragover'].forEach((ev) => pitchCard.addEventListener(ev, (e) => { e.preventDefault(); pitchCard.classList.add('drag-over'); }));
  ['dragleave', 'drop'].forEach((ev) => pitchCard.addEventListener(ev, (e) => { e.preventDefault(); pitchCard.classList.remove('drag-over'); }));
  pitchCard.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) handleDeckFile(f);
  });

  // Live Mic Pitching (Web Speech API)
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let listening = false;
  function stopMic(autoJudge = false) {
    const was = listening;
    listening = false;
    try { rec?.stop(); } catch { /* ignore */ }
    $('#micBtn').classList.remove('recording');
    $('#micLabel').textContent = 'Speak pitch';
    if (was && autoJudge && pitchEl.value.trim().length >= 12 && !state.busy) {
      toast('Got your pitch — judging automatically...');
      unlockAudio();
      setTimeout(() => roast(), 350);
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
      rec.onerror = () => { stopMic(); toast('Mic stopped. Check browser microphone permission.'); };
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
  const DECK_MAX_BYTES = 3 * 1024 * 1024;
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
    if (!isPdf && !isImg) { toast('Upload a PDF, PNG, JPG or WEBP slide.'); return; }
    if (isPdf && file.size > DECK_MAX_BYTES) { toast('PDF is over 3 MB. Export a smaller PDF.'); return; }
    try {
      const encoded = isImg ? await downscaleImage(file) : await readFileBase64(file);
      state.deck = { name: file.name || 'slide.jpg', ...encoded };
      const kb = Math.max(1, Math.round(encoded.bytes / 1024));
      $('#deckName').textContent = `${state.deck.name} (${kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`})`;
      $('#deckChip').classList.remove('hidden');
      if (!state.busy) {
        toast('Deck attached — judging automatically...', 2000);
        unlockAudio();
        setTimeout(() => { if (state.deck && !state.busy) roast(); }, 450);
      }
    } catch (e) {
      toast(e.message || 'Could not load that file.');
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
      note.textContent = 'Run a roast (or Auto-Fix & Re-Roast) to track your score climb.';
      bars.innerHTML = '';
      return;
    }
    const first = items[0].avg;
    const latest = items[items.length - 1].avg;
    const diff = Math.round((latest - first) * 10) / 10;
    note.textContent = items.length > 1
      ? `${items.length} versions · ${diff >= 0 ? '+' : ''}${diff} pts since v1`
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
    const items = loadHistory();
    if (!items.length) return;
    items[items.length - 1].avg = chair.average;
    items[items.length - 1].decision = chair.decision;
    items[items.length - 1].larpMeter = chair.larpMeter;
    saveHistory(items);
    renderHistory();
  }

  // ---------- Health ----------
  fetch('/api/health').then((r) => r.json()).then((h) => {
    state.live = !!h.ai;
    const pill = $('#statusPill');
    pill.classList.toggle('live', state.live);
    $('#statusText').textContent = state.live ? 'Live AI' : 'Demo mode';
    pill.title = state.live ? `Verified Gemini API (${h.activeModel || 'ready'})` : `Offline: ${h.reason || 'API unavailable'}`;
  }).catch(() => { $('#statusText').textContent = 'Demo mode'; });

  // ---------- Roast ----------
  const toast = (msg, ms = 2600) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    if (ms) toast._t = setTimeout(() => t.classList.add('hidden'), ms);
  };

  let hudTimer;
  function hud(on) {
    const h = $('#hud');
    if (on) {
      h.classList.remove('hidden');
      const t0 = performance.now();
      setStep(0);
      hudTimer = setInterval(() => {
        const s = (performance.now() - t0) / 1000;
        $('#hudTime').textContent = s.toFixed(1);
        if (s > 2.5) setStep(1);
        if (s > 4.5) setStep(2);
      }, 100);
    } else {
      clearInterval(hudTimer);
      h.classList.add('hidden');
    }
  }
  function setStep(n) {
    $$('#hudSteps li').forEach((li) => {
      const s = Number(li.dataset.s);
      li.classList.toggle('done', s < n);
      li.classList.toggle('active', s === n);
    });
  }

  async function roast(pitchOverride) {
    if (state.busy) return;
    if (listening) stopMic(false);
    const pitch = (pitchOverride ?? pitchEl.value).trim();
    const deckPayload = pitchOverride ? null : state.deck;
    if (!deckPayload && pitch.length < 12) { toast('Give the panel at least one real sentence, or attach a pitch deck.'); pitchEl.focus(); return; }
    stopAudio();
    state.busy = true;
    $('#roastBtn').disabled = true;
    $('#autoFixBtn').disabled = true;
    $('#autoFixBtnTop').disabled = true;
    hud(true);
    let result;
    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), deckPayload ? 65000 : 45000);
      const r = await fetch('/api/roast', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({
          pitch,
          deck: deckPayload ? { mimeType: deckPayload.mimeType, data: deckPayload.data } : undefined,
          region: regionEl.value,
          customRegion: customEl.value,
          intensity: state.intensity,
          track: state.track,
        }),
      });
      clearTimeout(to);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = new Error(data.error || `HTTP ${r.status}`);
        err.status = r.status;
        throw err;
      }
      result = data;
    } catch (err) {
      if (err.status === 400 || err.status === 413 || err.status === 429) {
        hud(false);
        state.busy = false;
        $('#roastBtn').disabled = false;
        $('#autoFixBtn').disabled = false;
        $('#autoFixBtnTop').disabled = false;
        toast(err.message, 3600);
        return;
      }
      const demo = DEMOS.find((d) => d.pitch.trim() === pitch);
      result = demo ? structuredClone(demo.result) : localRoast(pitch || deckPayload?.name || 'Uploaded pitch deck');
      result.meta.mode = demo ? 'cached demo (AI offline)' : 'offline heuristic (AI offline)';
      toast(err.message || 'Live AI unavailable, showing the offline demo panel.', 3200);
    }
    setStep(3);
    hud(false);
    state.busy = false;
    $('#roastBtn').disabled = false;
    $('#autoFixBtn').disabled = false;
    $('#autoFixBtnTop').disabled = false;
    state.pitch = result.pitch || pitch || deckPayload?.name || '';
    render(result, true);
  }

  // Simple heuristic fallback so the app never dead-ends if the AI is down.
  function localRoast(pitch) {
    const p = pitch.toLowerCase();
    const buzz = ['blockchain', 'nft', 'quantum', 'web3', 'metaverse', 'revolutionary', 'disrupt', 'synergy', 'ai-powered', 'uber for', 'world'].filter((w) => p.includes(w)).length;
    const traction = /(\d+)\s*(users|customers|traders|paying|pilot|revenue|mrr)/.test(p) ? 2 : 0;
    const money = /(\$|n|£|€|₹)\s?\d|per month|subscription|fee|pricing/.test(p) ? 1 : 0;
    const base = Math.max(1, Math.min(9, 5 + traction + money - buzz * 1.5));
    const mk = (id, name, role, voice, d, roastLine, flag, fix, q) => {
      const score = Math.max(1, Math.min(10, Math.round(base + d)));
      return { id, name, role, voice, score, vote: score >= 6 ? 'IN' : 'OUT', roast: roastLine, strengths: traction ? ['You mention real traction'] : [], redFlags: [flag], fix, question: q };
    };
    const judges = [
      mk('shark', 'Vex Moneta', 'The Shark VC', 'Charon', 0, money ? 'At least you know how you make money. Now make more of it.' : 'I searched this pitch for a business model. Still searching.', money ? 'Unclear market size' : 'No business model mentioned', 'State who pays, how much, and how often.', 'How big can this get in three years?'),
      mk('engineer', 'Ada Kernel', 'The Principal Engineer', 'Kore', -0.5, buzz ? `I counted ${buzz} buzzwords and zero architecture.` : 'Sounds buildable. Suspiciously reasonable.', buzz ? 'Buzzwords hide the real tech' : 'Defensibility unclear', 'Describe the one technical thing that makes this hard to copy.', 'What is the hardest technical risk?'),
      mk('user', 'Mo Everyday', 'The Real User', 'Puck', 0.5, pitch.length > 400 ? 'I lost interest halfway through. So will your customers.' : 'I get it. Do I need it? Convince me.', 'Value is not obvious in 5 seconds', 'Lead with the pain the user feels today.', 'Why would I switch from what I use now?'),
    ];
    const avg = judges.reduce((a, j) => a + j.score, 0) / 3;
    const ins = judges.filter((j) => j.vote === 'IN').length;
    const larpMeter = Math.max(0, Math.min(100, Math.round(100 - avg * 10 + (3 - ins) * 4 - 6)));
    const decision = avg >= 7 && ins >= 2 ? 'FUND' : avg < 4.5 || ins === 0 ? 'LARP' : 'PIVOT';
    return {
      judges,
      chair: { headline: `${decision}: the panel has questions.`, summary: 'This is an offline quick read. Reconnect the AI for a full, specific roast.', topFixes: judges.map((j) => j.fix), betterPitch: 'We help [specific user] solve [painful problem] by [unique approach], and they pay [price].', elevator: 'Name the user, the pain, your unique approach, proof that people want it, and how you make money, in that order.', average: Math.round(avg * 10) / 10, ins, larpMeter, decision },
      meta: { mode: 'offline heuristic', models: ['local rules'], ms: 0, region: regionEl.value, intensity: state.intensity },
    };
  }

  // ---------- Render ----------
  function ring(score) {
    const C = 2 * Math.PI * 24;
    return `<div class="ring" aria-label="Score ${score} out of 10"><svg viewBox="0 0 58 58"><circle class="track" cx="29" cy="29" r="24" fill="none" stroke-width="6"/><circle class="bar" cx="29" cy="29" r="24" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-target="${C * (1 - score / 10)}"/></svg><span class="score-num">${score}</span></div>`;
  }

  function quickRepliesFor(j) {
    if (j.id === 'shark') return [
      { label: 'Paying pilots', text: 'We already have paying pilot customers and a clear recurring B2B monthly plan.' },
      { label: '85% margin', text: 'Our lightweight AI pipeline delivers 85%+ gross margin with organic campus growth.' },
    ];
    if (j.id === 'engineer') return [
      { label: 'Real tech moat', text: 'We combine structured JSON schemas with deterministic verification, not a single prompt.' },
      { label: 'Benchmarked', text: 'We benchmarked accuracy on real test cases with fast automatic fallback handling.' },
    ];
    return [
      { label: '10-sec zero setup', text: 'Users get value in under 10 seconds with zero account setup or friction.' },
      { label: 'Weekly habit', text: 'Students use it every week before oral exams, classes, and demo days.' },
    ];
  }

  function judgeCard(j) {
    const qrs = quickRepliesFor(j).map((q) => `<button type="button" class="qr-btn" data-reply="${esc(q.text)}">${esc(q.label)}</button>`).join('');
    return `<article class="judge ${esc(j.id)}" data-id="${esc(j.id)}">
      <div class="j-head">
        <div class="avatar">${AVATARS[j.id] || ''}</div>
        <div><p class="j-name">${esc(j.name)}</p><p class="j-role">${esc(j.role)}</p></div>
        ${ring(j.score)}
      </div>
      <div class="j-meta-row">
        <span class="vote ${j.vote}">${icon(j.vote === 'IN' ? 'check' : 'alert')}${j.vote === 'IN' ? "I'M IN" : "I'M OUT"}</span>
        <button type="button" class="btn ghost sm speak-one" aria-label="Hear ${esc(j.name)}" title="Hear this judge">${icon('play')}<span>Hear</span></button>
      </div>
      <p class="roast">"${esc(j.roast)}"</p>
      ${j.strengths?.length ? `<ul class="j-list good">${j.strengths.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('')}</ul>` : ''}
      ${j.redFlags?.length ? `<ul class="j-list">${j.redFlags.map((s) => `<li>${icon('alert')}<span>${esc(s)}</span></li>`).join('')}</ul>` : ''}
      ${j.fix ? `<p class="j-fix"><b>Fix:</b> ${esc(j.fix)}</p>` : ''}
      <div class="clap">
        <p class="q">${icon('message')}<span>${esc(j.question || 'Anything to add?')}</span></p>
        <div class="quick-replies">${qrs}</div>
        <div class="clap-row">
          <input type="text" maxlength="600" placeholder="Clap back (or tap a quick reply)" aria-label="Answer ${esc(j.name)}" />
          <button type="button" class="btn sm clap-btn" aria-label="Send answer to ${esc(j.name)}">${icon('send')}</button>
        </div>
      </div>
    </article>`;
  }

  function render(result, fresh) {
    state.result = result;
    const { judges, chair, meta, deck } = result;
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
    $('#judges').innerHTML = judges.map(judgeCard).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.ring .bar').forEach((b) => { b.style.strokeDashoffset = b.dataset.target; })));

    const d = chair.decision;
    const sp = $('#spotlight');
    sp.className = `spotlight ${d}`;
    $('#spotStamp').textContent = d;
    $('#spotKicker').textContent = `Panel verdict, ${chair.average}/10 average, ${chair.ins}/3 judges in`;
    $('#spotHeadline').textContent = chair.headline;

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
    animateNum($('#larpNum'), chair.larpMeter);
    $('#avgNum').textContent = chair.average;
    $('#insNum').textContent = chair.ins;
    $('#needle').style.transform = `rotate(${-90 + (chair.larpMeter / 100) * 180}deg)`;

    $('#meta').innerHTML = [
      ['Mode', meta.mode], ['Models', (meta.models || []).join(', ')], ['Latency', meta.ms ? `${(meta.ms / 1000).toFixed(1)}s` : 'instant'], ['Market / heat', `${meta.region || 'Global'} / ${meta.intensity || state.intensity}`],
    ].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

    if (fresh) {
      recordHistory(chair, deck?.company || state.pitch.slice(0, 48));
      sp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      renderHistory();
    }
  }

  function animateNum(el, to) {
    const from = Number(el.textContent) || 0;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 1000);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- Rebuttal ----------
  $('#judges').addEventListener('click', async (e) => {
    const card = e.target.closest('.judge');
    if (!card) return;
    const j = state.result.judges.find((x) => x.id === card.dataset.id);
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
      const reply = e.target.closest('.qr-btn').dataset.reply || '';
      const inp = $('.clap-row input', card);
      if (inp) inp.value = reply;
      clapBack(card, j);
    }
  });
  $('#judges').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.clap-row input')) {
      const card = e.target.closest('.judge');
      clapBack(card, state.result.judges.find((x) => x.id === card.dataset.id));
    }
  });

  async function clapBack(card, j) {
    const input = $('.clap-row input', card);
    const btn = $('.clap-btn', card);
    const answer = input.value.trim();
    if (answer.length < 3) { toast('Type an answer first.'); input.focus(); return; }
    btn.disabled = true;
    input.disabled = true;
    let reply, newScore;
    try {
      const r = await fetch('/api/rebut', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ judgeId: j.id, pitch: state.pitch, question: j.question, answer, score: j.score, intensity: state.intensity }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      reply = data.reply; newScore = data.newScore;
    } catch {
      const specific = /\d/.test(answer) && answer.length > 40;
      newScore = Math.max(1, Math.min(10, j.score + (specific ? 1 : answer.length < 20 ? -1 : 0)));
      reply = specific ? 'Numbers. I respect numbers. Fine, one point.' : 'That was a lot of words for no answer.';
    }
    const delta = newScore - j.score;
    j.score = newScore;
    j.vote = newScore >= 6 ? 'IN' : 'OUT';
    const voteEl = $('.vote', card);
    if (voteEl) {
      voteEl.className = `vote ${j.vote}`;
      voteEl.innerHTML = `${icon(j.vote === 'IN' ? 'check' : 'alert')}${j.vote === 'IN' ? "I'M IN" : "I'M OUT"}`;
    }
    let rep = $('.reply', card);
    if (!rep) { rep = document.createElement('p'); rep.className = 'reply'; $('.clap', card).appendChild(rep); }
    rep.innerHTML = `${esc(reply)} <span class="delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}">${delta > 0 ? '+' : ''}${delta} → ${newScore}/10</span>`;
    const bar = $('.ring .bar', card);
    const C = 2 * Math.PI * 24;
    bar.style.strokeDashoffset = C * (1 - newScore / 10);
    $('.score-num', card).textContent = newScore;
    recomputePanel();
    btn.disabled = false;
    input.disabled = false;
    input.value = '';
    unlockAudio();
    say(reply, j.voice);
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
    animateNum($('#larpNum'), c.larpMeter);
    $('#needle').style.transform = `rotate(${-90 + (c.larpMeter / 100) * 180}deg)`;
    const st = $('#stamp');
    if (st.textContent !== c.decision) {
      st.textContent = c.decision; st.className = `stamp ${c.decision}`; void st.offsetWidth; st.classList.add('slam');
      $('#spotlight').className = `spotlight ${c.decision}`;
      $('#spotStamp').textContent = c.decision;
      toast(`Verdict changed to ${c.decision}!`);
    }
    $('#spotKicker').textContent = `Panel verdict, ${c.average}/10 average, ${ins}/3 judges in`;
    updateLatestHistory(c);
  }

  // ---------- Voice (Gemini TTS with bulletproof unlock + browser fallback) ----------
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
      const guard = setTimeout(finish, Math.max(8000, text.length * 90));
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      u.pitch = { Charon: 0.75, Kore: 1, Puck: 1.3, Despina: 1.08 }[voice] || 1;
      u.onend = finish; u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }
  async function say(text, voice) {
    if (!text) return;
    const gen = state.gen;
    try {
      if (!actx) throw new Error('no ctx');
      const buf = await Promise.race([fetchVoice(text, voice), sleep(12000).then(() => { throw new Error('slow'); })]);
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
    $('#playPanelBtn').innerHTML = on ? `${icon('stop')}<span>Stop</span>` : `${icon('play')}<span>Hear the Panel</span>`;
  }

  async function playPanel() {
    if (state.playing) { stopAudio(); return; }
    unlockAudio(); // synchronous, inside the click, before any await
    stopAudio();
    state._stopped = false;
    state.playing = true;
    setPlayBtn(true);
    const { judges, chair } = state.result;
    const lines = [
      ...judges.map((j) => ({ id: j.id, voice: j.voice, text: `${j.name}. ${j.score} out of 10. ${j.roast}` })),
      { id: 'chair', voice: 'Despina', text: `The verdict... ${chair.decision}. ${chair.headline} ${chair.summary}` },
    ];
    lines.forEach((l) => fetchVoice(l.text, l.voice).catch(() => {})); // prefetch in parallel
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
  $('#playPanelBtn').addEventListener('click', playPanel);
  $('#hearVerdictBtn').addEventListener('click', async () => {
    unlockAudio(); stopAudio(); state._stopped = false; state.playing = true;
    const c = state.result.chair;
    await say(`The verdict... ${c.decision}. ${c.headline} ${c.summary} Here is your better pitch. ${c.betterPitch}`, 'Despina');
    state.playing = false;
  });
  const autoFix = () => {
    if (state.busy || !state.result) return;
    const c = state.result.chair;
    const fixed = c.elevator || c.betterPitch;
    if (!fixed) return;
    clearDeck();
    pitchEl.value = fixed;
    updateCount();
    $$('.chip').forEach((x) => x.classList.remove('on'));
    $('#pitchCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Pitch rewritten by the Gavel. Re-roasting...', 2000);
    roast(fixed);
  };
  $('#autoFixBtn').addEventListener('click', () => { unlockAudio(); autoFix(); });
  $('#autoFixBtnTop').addEventListener('click', () => { unlockAudio(); autoFix(); });
  $('#jumpVerdictBtn').addEventListener('click', () => $('#verdict').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#printBtn').addEventListener('click', () => window.print());
  $('#toTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  $('#copyBtn').addEventListener('click', async () => {
    const { judges, chair } = state.result;
    const txt = `PitchSlap verdict: ${chair.decision} (${chair.average}/10, LARP meter ${chair.larpMeter}%)\n${chair.headline}\n\n${judges.map((j) => `${j.name} (${j.score}/10): "${j.roast}"`).join('\n')}\n\nBetter pitch: ${chair.betterPitch}\n${location.origin}`;
    try { await navigator.clipboard.writeText(txt); toast('Roast copied. Go share it.'); } catch { toast('Copy failed, select the text manually.'); }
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
    const email = emailEl.value.trim();
    const plan = $('#wlPlan').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      msgEl.className = 'muted wl-msg err';
      msgEl.textContent = 'Enter a valid email address.';
      emailEl.focus();
      return;
    }
    const btn = $('button[type="submit"]', $('#waitlist'));
    btn.disabled = true;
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
    }
  });

  // ---------- Auto-Pilot Tour ----------
  async function focusOn(el, msg, ms = 2400) {
    if (!el || state.tourAbort) return;
    $$('.tour-focus').forEach((x) => x.classList.remove('tour-focus'));
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('tour-focus');
    toast(msg, 0);
    await sleep(ms);
    el.classList.remove('tour-focus');
  }
  async function tour() {
    if (state.tour) { state.tourAbort = true; return; }
    if (state.busy) return;
    state.tour = true;
    state.tourAbort = false;
    $('#tourBtn').innerHTML = `${icon('stop')}<span>Stop Tour</span>`;
    unlockAudio();
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Auto-Pilot: hands-free demo. Click Stop Tour anytime.', 0);
      await sleep(1800);
      if (state.tourAbort) return;
      await focusOn($('#presets'), 'Step 1: pick any pitch, paste your own, or drop a PDF.', 1800);
      if (state.tourAbort) return;
      loadPreset('blockpaws');
      await focusOn($('#pitch'), 'A classic LARP: NFT dog walking with quantum AI.', 2000);
      await focusOn($('#intensity'), 'Step 2: set the heat. Savage, obviously.', 1500);
      if (state.tourAbort) return;
      $('#roastBtn').classList.add('tour-focus');
      toast('Step 3: slap the pitch.', 0);
      await sleep(800);
      $('#roastBtn').classList.remove('tour-focus');
      if (state.tourAbort) return;
      await roast();
      if (state.tourAbort) return;
      await focusOn($('#spotlight'), 'The verdict lands instantly, impossible to miss.', 2200);
      const row = $('#judges');
      await focusOn(row, 'Three independent AI judge agents, each with their own lens.', 2000);
      if (row.scrollWidth > row.clientWidth && !state.tourAbort) {
        for (const c of $$('.judge', row)) { if (state.tourAbort) break; c.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); await sleep(1200); }
        row.scrollTo({ left: 0, behavior: 'smooth' });
      }
      await focusOn($('.clap', row), 'Clap back with 1-click replies and change their score live.', 2200);
      await focusOn($('.metrics'), 'The LARP Meter: deterministic, explainable panel math.', 2200);
      await focusOn($('.rewrite'), 'The Gavel rewrites your pitch so you actually win.', 2400);
      await focusOn($('#inspector'), 'Under the hood: a multi-agent Gemini pipeline.', 2200);
      if (!state.tourAbort) {
        toast('Tour done. Now roast your own pitch.', 2600);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      $$('.tour-focus').forEach((x) => x.classList.remove('tour-focus'));
      state.tour = false;
      state.tourAbort = false;
      $('#tourBtn').innerHTML = `${icon('compass')}<span>Auto-Pilot</span>`;
    }
  }
  $('#tourBtn').addEventListener('click', tour);

  // ---------- First load: instant value (EdTech flagship preset) ----------
  loadPreset('lingobridge');
  state.pitch = DEMOS[0]?.pitch || '';
  if (DEMOS[0]) render(structuredClone(DEMOS[0].result), false);
  $('#spotlight').classList.remove('hidden');
  pitchEl.value = '';
  updateCount();
  $$('.chip').forEach((c) => c.classList.remove('on'));
  $('#panelNote').textContent = 'Sample ruling shown below. Each judge is an independent AI agent with its own lens and voice. Answer their question to change their score.';
  if (new URLSearchParams(location.search).get('tour') === '1') setTimeout(tour, 800);
})();
