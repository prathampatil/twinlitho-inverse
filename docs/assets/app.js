/* Page behaviour: hero stack, playground, results table, tabs, video. */
(function () {
  'use strict';
  const N = 80, CAP = 4;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------------------------------------------------------------- colours
  const STOPS = [[0, [5, 8, 10]], [0.25, [45, 78, 82]], [0.5, [112, 147, 144]], [0.78, [249, 157, 27]], [1, [251, 240, 220]]];
  function cmap(v) {
    v = Math.max(0, Math.min(1, v));
    for (let i = 1; i < STOPS.length; i++) {
      if (v <= STOPS[i][0]) {
        const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (v - a) / (b - a);
        return [0, 1, 2].map(k => Math.round(ca[k] + t * (cb[k] - ca[k])));
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  const LUT = Array.from({ length: 256 }, (_, i) => cmap(i / 255));
  const C = { teal: [140, 195, 189], orange: [249, 157, 27], red: [239, 106, 106], bg: [5, 8, 10], ink: [244, 241, 234] };

  // Render an 80x80 field into a canvas scaled by s, then optionally outline the target.
  function paint(canvas, colorAt, outline) {
    const s = canvas.width / N, ctx = canvas.getContext('2d');
    const img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const c = colorAt(i); img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255; }
    if (s === 1) { ctx.putImageData(img, 0, 0); return; }
    const off = paint.off || (paint.off = Object.assign(document.createElement('canvas'), { width: N, height: N }));
    off.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
    if (outline) {
      ctx.strokeStyle = 'rgba(244,241,234,0.85)'; ctx.lineWidth = Math.max(1, s / 3); ctx.beginPath();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const v = outline[y * N + x] > 0.5;
        if (x < N - 1 && v !== (outline[y * N + x + 1] > 0.5)) { ctx.moveTo((x + 1) * s, y * s); ctx.lineTo((x + 1) * s, (y + 1) * s); }
        if (y < N - 1 && v !== (outline[(y + 1) * N + x] > 0.5)) { ctx.moveTo(x * s, (y + 1) * s); ctx.lineTo((x + 1) * s, (y + 1) * s); }
      }
      ctx.stroke();
    }
  }
  const drawDose = (cv, dose, outline) => paint(cv, i => LUT[Math.min(255, Math.round(dose[i] / CAP * 255))], outline);
  const drawExposure = (cv, e) => paint(cv, i => LUT[Math.min(255, Math.round(Math.min(e[i], 2) / 2 * 255))]);
  const drawTarget = (cv, t) => paint(cv, i => t[i] > 0.5 ? C.ink : C.bg);
  function drawPrint(cv, print, target, withOutline = true) {
    paint(cv, i => {
      const p = print[i] > 0.5, t = target[i] > 0.5;
      return p && t ? C.teal : t ? C.orange : p ? C.red : C.bg;
    }, withOutline ? target : null);
  }

  // ---------------------------------------------------------------- planner
  let worker = null;
  try { worker = new Worker('assets/worker.js'); } catch (e) { worker = null; }
  const pending = new Map();
  let seq = 0;
  function plan(job, onMsg) {
    const id = ++seq;
    pending.set(id, onMsg);
    if (worker) { worker.postMessage(Object.assign({ id }, job)); return id; }
    // Fallback (for example when opened from file://): run on the main thread.
    setTimeout(() => runInline(Object.assign({ id }, job)), 20);
    return id;
  }
  function runInline({ id, target, preset, err }) {
    const p = TL.PRESETS[preset], sim = new TL.Twin(p);
    const lab = new TL.Twin(Object.assign({}, p, { gain: p.gain * (1 + (err.gain || 0)), core: p.core * (1 + (err.blur || 0)), dx: p.dx + (err.dx || 0), dy: p.dy + (err.dy || 0) }));
    const t = Float64Array.from(target);
    const ev = (dose, ms) => { const e = lab.forward(dose), pr = lab.develop(e); let s = 0; for (const v of dose) s += v; return { dose, exposure: e, print: pr, iou: TL.iou(pr, t), meanDose: s / dose.length, ms }; };
    let t0 = performance.now();
    const h = TL.hostPhysics(sim, t); deliver({ id, kind: 'host', ...ev(h, performance.now() - t0) });
    t0 = performance.now();
    const r = TL.marginSolve(sim, t); deliver({ id, kind: 'ours', iterations: r.iterations, ...ev(r.dose, performance.now() - t0) });
  }
  function deliver(m) { const cb = pending.get(m.id); if (cb) cb(m); if (m.kind === 'ours') pending.delete(m.id); }
  if (worker) worker.onmessage = ev => deliver(ev.data);

  // ---------------------------------------------------------------- hero stack
  const stack = $('#stack');
  const planes = $$('.plane', stack);
  const tags = $$('.tags span', stack);
  const GAP = 84, HERO_SEED = 11;
  const VIEWS = {
    layers: i => ({ t: `translateY(${(i - 1.5) * GAP - 30}px) rotateX(58deg) rotateZ(-45deg)`, o: 1 }),
    dose: i => (i === 1 ? { t: 'translateY(-30px) rotateX(0) rotateZ(0) scale(1.4)', o: 1 } : { t: `translateY(${(i - 1.5) * GAP - 30}px) rotateX(58deg) rotateZ(-45deg) scale(.8)`, o: 0 }),
    print: i => (i === 3 ? { t: 'translateY(-30px) rotateX(0) rotateZ(0) scale(1.4)', o: 1 } : { t: `translateY(${(i - 1.5) * GAP - 30}px) rotateX(58deg) rotateZ(-45deg) scale(.8)`, o: 0 }),
  };
  function setView(v) {
    planes.forEach((p, i) => { const s = VIEWS[v](i); p.style.transform = s.t; p.style.opacity = s.o; p.style.zIndex = 10 - i; });
    tags.forEach((t, i) => { t.style.transform = `translateY(calc(${(i - 1.5) * GAP - 30}px - 50%))`; t.style.opacity = v === 'layers' ? 1 : 0; });
    $$('.stack-fig .seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  }
  $$('.stack-fig .seg button').forEach(b => b.addEventListener('click', () => { heroAuto = false; setView(b.dataset.view); }));
  setView('layers');
  let heroAuto = true;
  (function heroCompute() {
    const target = TL.geometry('bowtie', HERO_SEED);
    planes.forEach(p => { const c = p.querySelector('canvas'); c.width = c.height = 240; });
    const cvs = planes.map(p => p.querySelector('canvas'));
    drawTarget(cvs[0], target);
    [1, 2, 3].forEach(i => paint(cvs[i], () => C.bg));
    plan({ target: Array.from(target), preset: 'SEM PMMA/Si', err: {} }, m => {
      if (m.kind === 'progress') drawDose(cvs[1], m.dose);
      if (m.kind === 'ours') { drawDose(cvs[1], m.dose); drawExposure(cvs[2], m.exposure); drawPrint(cvs[3], m.print, target); }
    });
    const order = ['layers', 'dose', 'print'];
    let k = 0;
    setInterval(() => { if (!heroAuto || document.hidden) return; k = (k + 1) % order.length; setView(order[k]); }, 4200);
  })();

  // ---------------------------------------------------------------- playground
  const pad = $('#pad'), padCtx = pad.getContext('2d');
  pad.width = pad.height = 400;
  let target = new Float64Array(N * N);
  const history = [];
  let tool = 'draw';
  const brush = $('#brush');
  brush.addEventListener('input', () => { $('#brush-out').textContent = brush.value; });

  function renderPad() {
    paint(pad, i => target[i] > 0.5 ? [244, 241, 234] : ((i % N) % 20 === 0 || Math.floor(i / N) % 20 === 0) ? [11, 17, 21] : C.bg);
    let c = 0; for (const v of target) c += v > 0.5; $('#px-count').textContent = `${c} px exposed`;
  }
  function pushHistory() { history.push(target.slice()); if (history.length > 40) history.shift(); }
  function setTarget(t, record = true) { if (record) pushHistory(); target = Float64Array.from(t); renderPad(); schedule(0); }

  function stamp(cx, cy) {
    const r = brush.value / 2, v = tool === 'draw' ? 1 : 0;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r + 0.25) target[y * N + x] = v;
    }
  }
  let drawing = false, last = null;
  function cell(ev) { const b = pad.getBoundingClientRect(); return [(ev.clientX - b.left) / b.width * N, (ev.clientY - b.top) / b.height * N]; }
  pad.addEventListener('pointerdown', ev => { drawing = true; pad.setPointerCapture(ev.pointerId); pushHistory(); last = cell(ev); stamp(...last); renderPad(); });
  pad.addEventListener('pointermove', ev => {
    if (!drawing) return;
    const p = cell(ev), d = Math.hypot(p[0] - last[0], p[1] - last[1]), steps = Math.max(1, Math.ceil(d * 2));
    for (let s = 1; s <= steps; s++) stamp(last[0] + (p[0] - last[0]) * s / steps, last[1] + (p[1] - last[1]) * s / steps);
    last = p; renderPad();
  });
  const end = () => { if (drawing) { drawing = false; schedule(150); } };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);

  $$('[data-tool]').forEach(b => b.addEventListener('click', () => { tool = b.dataset.tool; $$('[data-tool]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
  $('#clear').addEventListener('click', () => setTarget(new Float64Array(N * N)));
  $('#invert').addEventListener('click', () => setTarget(target.map(v => 1 - v)));
  $('#undo').addEventListener('click', () => { if (history.length) setTarget(history.pop(), false); });

  function extraShape(kind, seed) {
    const R = (() => { let s = seed * 2654435761 >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
    const m = new Float64Array(N * N), pitch = 0.5;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i - (N - 1) / 2) * pitch, y = (j - (N - 1) / 2) * pitch;
      let on = false;
      if (kind === 'spiral') {
        const r = Math.hypot(x, y), a = Math.atan2(y, x), pitchR = 4.2 + R() * 0;
        const turn = (r - 1.2 - pitchR * (a + Math.PI) / (2 * Math.PI)) / pitchR;
        on = r > 1.2 && r < 15 && Math.abs(turn - Math.round(turn)) < 0.28;
      } else if (kind === 'cross') {
        const P = 10, gx = Math.abs(x - P * Math.round(x / P)), gy = Math.abs(y - P * Math.round(y / P));
        on = (gx < 1.1 && gy < 3.6) || (gy < 1.1 && gx < 3.6);
        on = on && Math.abs(x) < 15.6 && Math.abs(y) < 15.6;
      }
      m[j * N + i] = on ? 1 : 0;
    }
    return m;
  }
  let presetSeed = 1;
  $$('#presets [data-preset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.preset; presetSeed++;
    setTarget(k === 'spiral' || k === 'cross' ? extraShape(k, presetSeed) : TL.geometry(k, presetSeed));
  }));

  function fromCanvas(src, invertIfMostlyWhite) {
    const ctx = src.getContext('2d'), d = ctx.getImageData(0, 0, N, N).data, t = new Float64Array(N * N);
    let on = 0;
    for (let i = 0; i < N * N; i++) { const a = d[4 * i + 3] / 255, l = (0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]) * a; t[i] = l > 128 ? 1 : 0; on += t[i]; }
    if (invertIfMostlyWhite && on > N * N / 2) for (let i = 0; i < t.length; i++) t[i] = 1 - t[i];
    return t;
  }
  function textShape(str) {
    const c = Object.assign(document.createElement('canvas'), { width: N, height: N }), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, N, N);
    let size = 40;
    ctx.font = `700 ${size}px Manrope, Inter, sans-serif`;
    const w = ctx.measureText(str).width;
    size = Math.min(40, Math.floor(size * 64 / Math.max(w, 1)));
    ctx.font = `700 ${size}px Manrope, Inter, sans-serif`;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(str, N / 2, N / 2 + 1);
    return fromCanvas(c, false);
  }
  const textGo = () => { const s = $('#text').value.trim(); if (s) setTarget(textShape(s)); };
  $('#text-go').addEventListener('click', textGo);
  $('#text').addEventListener('keydown', e => { if (e.key === 'Enter') textGo(); });
  $('#upload').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: N, height: N }), ctx = c.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, N, N);
      const s = Math.min(N / img.width, N / img.height), w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (N - w) / 2, (N - h) / 2, w, h);
      setTarget(fromCanvas(c, true));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
    e.target.value = '';
  });

  // lab errors
  const errInputs = { gain: $('#e-gain'), blur: $('#e-blur'), dx: $('#e-dx') };
  function errs() { return { gain: errInputs.gain.value / 100, blur: errInputs.blur.value / 100, dx: +errInputs.dx.value, dy: 0 }; }
  function errLabels() {
    const g = +errInputs.gain.value, b = +errInputs.blur.value, d = +errInputs.dx.value;
    errInputs.gain.nextElementSibling.textContent = `${g > 0 ? '+' : ''}${g} %`;
    errInputs.blur.nextElementSibling.textContent = `+${b} %`;
    errInputs.dx.nextElementSibling.textContent = `${d > 0 ? '+' : ''}${d} px`;
  }
  Object.values(errInputs).forEach(el => { el.addEventListener('input', errLabels); el.addEventListener('change', () => schedule(0)); });
  $('#e-reset').addEventListener('click', () => { errInputs.gain.value = 0; errInputs.blur.value = 0; errInputs.dx.value = 0; errLabels(); schedule(0); });
  $('#process').addEventListener('change', () => schedule(0));

  // results panels
  const panels = { host: $('#res-host'), ours: $('#res-ours') };
  Object.values(panels).forEach(p => $$('canvas', p).forEach(c => { c.width = c.height = 320; }));
  let lastOurs = null, currentId = 0, timer = null;
  function schedule(delay) { clearTimeout(timer); timer = setTimeout(run, delay); }
  function anyOn() { for (const v of target) if (v > 0.5) return true; return false; }
  function run() {
    if (!anyOn()) {
      Object.values(panels).forEach(p => { $$('canvas', p).forEach(c => paint(c, () => C.bg)); $('.iou', p).firstChild.textContent = '–'; $('.meta', p).textContent = 'Draw something to plan a dose.'; });
      return;
    }
    const t = target.slice(), err = errs(), lab = err.gain || err.blur || err.dx;
    Object.values(panels).forEach(p => p.classList.add('working'));
    currentId = plan({ target: Array.from(t), preset: $('#process').value, err }, m => {
      if (m.id !== currentId) return;
      const p = m.kind === 'progress' ? panels.ours : panels[m.kind];
      const [doseCv, printCv] = $$('canvas', p);
      drawDose(doseCv, m.dose, t);
      if (m.kind === 'progress') { $('.meta', p).textContent = `iteration ${m.it}…`; return; }
      drawPrint(printCv, m.print, t);
      p.classList.remove('working');
      $('.iou', p).firstChild.textContent = m.iou.toFixed(3);
      $('.meta', p).innerHTML = `mean dose ${m.meanDose.toFixed(2)}<br>${m.ms < 1000 ? Math.round(m.ms) + ' ms' : (m.ms / 1000).toFixed(1) + ' s'} in your browser${m.iterations ? ` · ${m.iterations} iterations` : ''}${lab ? '<br>printed with lab errors' : ''}`;
      if (m.kind === 'ours') lastOurs = m.dose;
    });
  }
  errLabels();
  setTarget(textShape('MIC'), false);

  function download(name, blob) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  $('#dl-csv').addEventListener('click', () => {
    if (!lastOurs) return;
    const rows = []; for (let y = 0; y < N; y++) rows.push(Array.from(lastOurs.slice(y * N, y * N + N), v => v.toFixed(4)).join(','));
    download('twinlitho_dose.csv', new Blob([rows.join('\n') + '\n'], { type: 'text/csv' }));
  });
  $('#dl-png').addEventListener('click', () => {
    const c = Object.assign(document.createElement('canvas'), { width: N, height: N });
    paint(c, i => target[i] > 0.5 ? [255, 255, 255] : [0, 0, 0]);
    c.toBlob(b => download('my_shape.png', b));
  });

  // ---------------------------------------------------------------- results table
  const METHODS = [
    ['Uniform dose', 'host', [0.129, 0.652, 0.003], '—'],
    ['Physics, 35 steps', 'host', [0.320, 0.795, 0.082], '52 ms'],
    ['Ridge ML', 'host', [0.207, 0.794, 0.097], '1.2 ms'],
    ['Ridge ML + 5 refinement steps', 'host', [0.240, 0.762, 0.069], '12 ms'],
    ['Margin solver', 'ours', [0.928, 0.979, 0.198], '45 ms'],
    ['Physics-loss U-Net', 'ours', [0.949, 0.935, 0.222], '13 ms'],
    ['U-Net + 20 margin-solver steps', 'ours', [0.954, 0.985, 0.223], '31 ms'],
    ['Margin solver + one calibration print', 'extra', [null, null, 0.818], '1 extra exposure'],
    ['Oracle: margin solver, true process', 'extra', [null, null, 0.830], 'reference'],
  ];
  const TITLES = [
    ['0.93 held-out IoU.', 'Twelve layouts of lines, dots and rings the planners never trained or tuned on. The host physics baseline misses 4 of the 12 contours entirely; ours miss none.'],
    ['0.98 on unseen bowties.', 'A shape family absent from training and tuning. The U-Net alone drops to 0.935; 20 solver steps from its output bring it to 0.985.'],
    ['0.82 after one test print.', 'The host shifts the beam by 1 nm, lowers gain and widens the core. With nominal inputs every planner stays near 0.2. One calibration print, fitted then replanned, reaches 0.818 against an oracle 0.830.'],
  ];
  const body = $('#bench-body');
  function renderTable(split) {
    const rows = METHODS.filter(m => m[2][split] !== null);
    let html = '', sep = false;
    for (const [name, who, v, time] of rows) {
      if (who === 'ours' && !sep) { html += '<tr class="sep"><td colspan="4">Ours, protocol-compliant</td></tr>'; sep = true; }
      if (who === 'extra' && sep !== 'x') { html += '<tr class="sep"><td colspan="4">Separate category: uses one extra exposure</td></tr>'; sep = 'x'; }
      if (who === 'host' && !html) html += '<tr class="sep"><td colspan="4">Host baselines</td></tr>';
      html += `<tr class="${who === 'host' ? '' : who}"><td>${name}</td><td class="dotcol" aria-hidden="true"><div class="dotbar"><span style="left:${(v[split] * 100).toFixed(1)}%"></span></div></td><td class="num iou">${v[split].toFixed(3)}</td><td class="num muted">${time}</td></tr>`;
    }
    body.innerHTML = html;
    $('#res-title').textContent = TITLES[split][0];
    $('#res-lede').textContent = TITLES[split][1];
    $$('#split-btns button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.split === split)));
  }
  $$('#split-btns button').forEach(b => b.addEventListener('click', () => renderTable(+b.dataset.split)));
  renderTable(0);

  // ---------------------------------------------------------------- tabs
  $$('[data-tabs]').forEach(group => {
    const tabs = $$('[role="tab"]', group);
    function select(tab) {
      tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
    }
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', e => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (d) { e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); select(n); }
      });
    });
  });
  $$('.copy').forEach(b => b.addEventListener('click', async () => {
    const pre = b.closest('.code').querySelector('pre');
    const text = pre.innerText.split('\n').map(l => l.replace(/\s+#.*$/, '')).join('\n').trim();
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Select and copy'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  }));

  // ---------------------------------------------------------------- video
  const vid = $('#vid'), player = $('#player');
  const src = vid.querySelector('source');
  const missing = () => { player.classList.add('missing'); const d = $('#dl-video'); if (d) d.hidden = true; };
  src.addEventListener('error', missing);
  vid.addEventListener('error', missing);
  // The source may have failed before this script ran.
  if (vid.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || vid.error) missing();
  $$('#chapters button').forEach(b => b.addEventListener('click', () => {
    if (player.classList.contains('missing')) return;
    vid.currentTime = +b.dataset.t; vid.play();
  }));
  vid.addEventListener('timeupdate', () => {
    const t = vid.currentTime; let on = null;
    $$('#chapters button').forEach(b => { if (t >= +b.dataset.t) on = b; });
    $$('#chapters button').forEach(b => b.classList.toggle('on', b === on));
  });

  // ---------------------------------------------------------------- nav highlight
  const links = $$('nav.toc a');
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); });
  }, { rootMargin: '-40% 0px -55% 0px' });
  $$('main section[id]').forEach(s => io.observe(s));
})();
