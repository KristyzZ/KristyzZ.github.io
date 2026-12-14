// Interactive PCB background: traces light up near the pointer and carry signal pulses.
(() => {
  const hero = document.querySelector('.hero');
  const canvas = hero && hero.querySelector('canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const probe = hero.querySelector('.probe');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const GRID = 28, REACH = 190;
  let chips = [], phase = 0, w = 0, h = 0, traces = [], pulses = [], color = {}, visible = true, frame = 0, last = 0;
  const mouse = { x: -999, y: -999, on: false };

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    color = { line: css.getPropertyValue('--line').trim(), accent: css.getPropertyValue('--accent').trim(), bg: css.getPropertyValue('--bg').trim(), muted: css.getPropertyValue('--muted').trim() };
  }

  // Route like a PCB: only horizontal, vertical and 45-degree segments.
  function route() {
    const dirs = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
    const count = Math.round((w * h) / 9000);
    traces = [];
    for (let i = 0; i < count; i++) {
      let x = Math.round(Math.random() * w / GRID) * GRID;
      let y = Math.round(Math.random() * h / GRID) * GRID;
      let d = Math.floor(Math.random() * 4) * 2;
      const pts = [[x, y]];
      for (let s = 0; s < 3; s++) {
        const len = GRID * (1 + Math.floor(Math.random() * 4));
        x += dirs[d][0] * len; y += dirs[d][1] * len;
        pts.push([x, y]);
        d = (d + (Math.random() < 0.5 ? 1 : 7)) % 8;
      }
      let total = 0;
      const seg = pts.slice(1).map((p, j) => { const l = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]); total += l; return l; });
      traces.push({ pts, seg, total });
    }
  }

  // IC packages sitting on the board (right-hand side, clear of the text).
  function placeChips() {
    chips = w < 800 ? [] : [['STM32F427', .80, .22, 96, 96], ['LM386', .70, .55, 84, 48], ['OPAMP', .88, .60, 68, 68], ['FPGA', .62, .14, 72, 72]]
      .map(([name, fx, fy, cw, ch]) => ({ name, x: Math.round(w * fx), y: Math.round(h * fy), w: cw, h: ch }));
  }

  function drawChips() {
    for (const c of chips) {
      const near = mouse.on ? Math.max(0, 1 - Math.hypot(c.x - mouse.x, c.y - mouse.y) / REACH) : 0;
      const x = c.x - c.w / 2, y = c.y - c.h / 2;
      for (const [color_, alpha] of [[color.line, 1], [color.accent, near]]) {
        if (!alpha) continue;
        ctx.globalAlpha = alpha; ctx.strokeStyle = color_; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let px = x + 10; px <= x + c.w - 8; px += 12) { ctx.moveTo(px, y); ctx.lineTo(px, y - 9); ctx.moveTo(px, y + c.h); ctx.lineTo(px, y + c.h + 9); }
        for (let py = y + 10; py <= y + c.h - 8; py += 12) { ctx.moveTo(x, py); ctx.lineTo(x - 9, py); ctx.moveTo(x + c.w, py); ctx.lineTo(x + c.w + 9, py); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.fillStyle = color.bg; ctx.fillRect(x, y, c.w, c.h);
      ctx.strokeStyle = near > 0.3 ? color.accent : color.line; ctx.strokeRect(x, y, c.w, c.h);
      ctx.beginPath(); ctx.arc(x + 9, y + 9, 2.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = near > 0.3 ? color.accent : color.muted;
      ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.name, c.x, c.y);
    }
  }

  // Scope strip: a noisy square wave and the same signal through a first-order low-pass.
  // Moving the pointer left to right raises the cutoff.
  function drawScope() {
    const mid = h - 55, amp = 26;
    const alpha = mouse.on ? 0.02 + 0.5 * Math.pow(Math.min(Math.max(mouse.x / w, 0), 1), 2) : 0.08;
    const raw = [], out = [];
    let y = 0;
    for (let x = -200; x <= w; x += 2) {
      const t = x + phase;
      const v = (Math.sin(t / 38) >= 0 ? 1 : -1) + 0.45 * Math.sin(t * 0.9) * Math.sin(t * 0.37);
      y += alpha * (v - y);
      if (x >= 0) { raw.push([x, mid - v * amp]); out.push([x, mid - y * amp]); }
    }
    for (const [pts, stroke, a, lw] of [[raw, color.muted, 0.4, 1], [out, color.accent, 0.95, 2]]) {
      ctx.globalAlpha = a; ctx.strokeStyle = stroke; ctx.lineWidth = lw; path({ pts });
    }
    ctx.globalAlpha = 1;
  }

  const distance = t => Math.min(...t.pts.map(p => Math.hypot(p[0] - mouse.x, p[1] - mouse.y)));

  function pointAt(t, d) {
    for (let i = 0; i < t.seg.length; i++) {
      if (d <= t.seg[i]) {
        const a = t.pts[i], b = t.pts[i + 1], k = d / t.seg[i];
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      }
      d -= t.seg[i];
    }
    return t.pts[t.pts.length - 1];
  }

  function path(t) {
    ctx.beginPath();
    t.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
  }

  function via(p, r) {
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = color.bg; ctx.fill(); ctx.stroke();
  }

  function draw(dt) {
    ctx.clearRect(0, 0, w, h);
    const near = [];
    for (const t of traces) {
      const glow = mouse.on ? Math.max(0, 1 - distance(t) / REACH) : 0;
      if (glow > 0.15) near.push(t);
      ctx.lineWidth = 1.5; ctx.globalAlpha = 1; ctx.strokeStyle = color.line;
      path(t); via(t.pts[0], 3); via(t.pts[t.pts.length - 1], 3);
      if (glow) {
        ctx.globalAlpha = glow; ctx.strokeStyle = color.accent; ctx.lineWidth = 2;
        path(t); via(t.pts[0], 3 + glow * 2); via(t.pts[t.pts.length - 1], 3 + glow * 2);
      }
    }
    // Signals: many around the pointer, an occasional one elsewhere.
    if (dt) {
      if (near.length && pulses.length < 60 && Math.random() < 0.45) pulses.push({ t: near[Math.random() * near.length | 0], d: 0 });
      else if (traces.length && Math.random() < 0.04) pulses.push({ t: traces[Math.random() * traces.length | 0], d: 0 });
    }
    ctx.fillStyle = ctx.shadowColor = color.accent; ctx.shadowBlur = 12;
    pulses = pulses.filter(p => (p.d += dt * 0.22) < p.t.total);
    for (const p of pulses) {
      for (let i = 0; i < 6; i++) {
        const d = p.d - i * 5;
        if (d < 0) break;
        const [x, y] = pointAt(p.t, d);
        ctx.globalAlpha = 1 - i / 6;
        ctx.beginPath(); ctx.arc(x, y, 2.6 - i * 0.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    drawChips();
    phase += dt * 0.04;
    drawScope();
  }

  function tick(now) {
    draw(Math.min(now - last, 50)); last = now;
    frame = requestAnimationFrame(tick);
  }
  function run() {
    cancelAnimationFrame(frame);
    if (still.matches) { pulses = []; draw(0); return; }
    if (visible) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = hero.clientWidth; h = hero.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pulses = []; route(); placeChips(); draw(0);
  }

  function move(e) {
    const r = hero.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true;
    hero.style.setProperty('--x', mouse.x + 'px');
    hero.style.setProperty('--y', mouse.y + 'px');
    if (probe) probe.textContent = `probe x:${Math.round(mouse.x)} y:${Math.round(mouse.y)}`;
    if (still.matches) draw(0);
  }
  function leave() { mouse.on = false; if (probe) probe.textContent = 'move to probe the board'; if (still.matches) draw(0); }

  hero.addEventListener('pointermove', move);
  hero.addEventListener('pointerdown', e => { move(e); traces.filter(t => distance(t) < REACH).forEach(t => pulses.push({ t, d: 0 })); });
  hero.addEventListener('pointerleave', leave);
  hero.addEventListener('pointercancel', leave);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); draw(0); });
  still.addEventListener('change', run);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(hero);
  let timer;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (hero.clientWidth !== w || hero.clientHeight !== h) resize(); }, 150); });
  readColors(); resize(); run();
})();
