// Dom: rain and snow that land on the interface. window.DOM_FALL
//
// A canvas over the home screen (under Settings and pop-ups). Drops fall at the slant of the rain behind and
// burst into a few droplets where they hit the top of a tile, card or widget. Snowflakes settle there and
// build up slowly into a cap that follows its tile, follows its rounded corners (snow does not stay on the
// steep part), and partly falls off when the tile moves fast. The weather over the picture goes on under
// this layer as before, so the rain in the distance still falls behind everything.
//
// What things land on is asked for a few times a second (every other frame for a moment after a key press,
// while the tiles move): the app hands over the elements, this file reads their boxes and shapes (rounded
// corners, clip-path insets and circles) and, about once a second when nothing moves, checks with a hit test
// that nothing covers them. The snow on the tiles has its own canvas, drawn again only when it changes or
// the tiles move; what falls is drawn every frame (30 a second for rain, 25 for snow).
//   DOM_FALL.mount(box, targets)      box holds two canvases (the snow on the tiles, what falls);
//                                     targets() returns the elements things land on
//   DOM_FALL.set(kind)                '' | drizzle | rain | storm | snow | flurry (the light December snow)
//   DOM_FALL.poke()                   the screen is changing: follow the tiles every frame for a moment
//   DOM_FALL.pause(on)                nothing to draw (screensaver), the snow on the tiles is kept
//   DOM_FALL.reset()                  the layout changed: read the shapes again
//   DOM_FALL.grow(seconds)            lets that much snow settle at once (tests, screenshots)
//   DOM_FALL.stats()
(function () {
  'use strict';
  var W = 1920, H = 1080;
  var ctx = null, cctx = null, targets = null, stageEl = null;
  var S = { kind: '', paused: false, raf: 0, last: 0, t: 0, frame: 0, drops: [], bits: [], chunks: [], cols: [], busyUntil: 0, shapeKey: 1,
            hasCaps: false, drawn: false, capsDrawn: false, capsDirty: false, moved: false, wasQuick: false };
  // drizzle, rain and storm: how many drops at a time, speed, streak length, line width, alpha, droplets per hit
  var KINDS = {
    drizzle: { n: 24, v: [1100, 1400], len: [14, 24], w: 1.1, a: [0.16, 0.3], bits: [1, 2] },
    rain:    { n: 56, v: [1500, 1900], len: [28, 46], w: 1.5, a: [0.2, 0.4], bits: [2, 5] },
    storm:   { n: 90, v: [1900, 2400], len: [38, 62], w: 1.7, a: [0.24, 0.46], bits: [3, 6] },
    snow:    { n: 110, flakes: true, v: [46, 118], r: [1.3, 4.2], add: 1.4 },
    flurry:  { n: 56, flakes: true, v: [40, 96], r: [1.2, 3.6], add: 1 }
  };
  var SLANT = -0.14;    // the drops lean like the sheets of rain behind them (turned 8 degrees)
  // Things fall at all depths: about half of what crosses the top of a tile lands on it, the rest falls past
  // in front of it. So the cards up top do not keep all the snow off the apps below.
  var LAND = 0.5;
  var GRAV = 2200;
  function R() { return Math.random(); }
  function rr(a) { return a[0] + (a[1] - a[0]) * R(); }

  /* ---------------- what things land on ---------------- */
  // the shape of an element, read once per layout: corner radius, clip-path inset or circle
  function shapeOf(el) {
    var cs = getComputedStyle(el), cp = cs.clipPath || cs.webkitClipPath || '', m;
    var sh = { key: S.shapeKey, ow: el.offsetWidth || 1, oh: el.offsetHeight || 1, ins: [0, 0, 0, 0], r: 0, rPct: 0, circle: null };
    var br = cs.borderTopLeftRadius || '0';
    if (/%/.test(br)) sh.rPct = parseFloat(br) || 0; else sh.r = parseFloat(br) || 0;
    if ((m = /circle\(\s*([\d.]+)px(?:\s+at\s+([\d.]+)%\s+([\d.]+)%)?/.exec(cp))) {
      sh.circle = { r: +m[1], x: m[2] != null ? m[2] / 100 : 0.5, y: m[3] != null ? m[3] / 100 : 0.5 };
    } else if ((m = /inset\(([^)]*)\)/.exec(cp))) {
      var parts = m[1].split(/\s+round\s+/), v = parts[0].trim().split(/\s+/).map(function (s) { return parseFloat(s) || 0; });
      sh.ins = [v[0], v.length > 1 ? v[1] : v[0], v.length > 2 ? v[2] : v[0], v.length > 3 ? v[3] : (v.length > 1 ? v[1] : v[0])];
      if (parts[1]) { sh.r = parseFloat(parts[1]) || 0; sh.rPct = 0; }
    }
    return sh;
  }
  // the top of an element at x (in screen pixels), or NaN where it has no top
  function surf(c, x) {
    if (x < c.x0 || x > c.x1) return NaN;
    if (c.cr) { var dx = x - c.cx, q = c.cr * c.cr - dx * dx; return q > 0 ? c.cy - Math.sqrt(q) : NaN; }
    var d = Math.min(x - c.x0, c.x1 - x);
    if (d >= c.r) return c.top;
    var e = c.r - d;
    return c.top + c.r - Math.sqrt(c.r * c.r - e * e);
  }
  // how steep the top is at x: snow does not stay where it is steeper than about 50 degrees
  function grip(c, x) {
    var dx, q;
    if (c.cr) { dx = Math.abs(x - c.cx); q = c.cr * c.cr - dx * dx; if (q <= 1) return 0; return Math.max(0, 1 - Math.atan(dx / Math.sqrt(q)) / 0.87); }
    var d = Math.min(x - c.x0, c.x1 - x);
    if (d >= c.r) return 1;
    var e = c.r - d; q = c.r * c.r - e * e;
    if (q <= 1) return 0;
    return Math.max(0, 1 - Math.atan(e / Math.sqrt(q)) / 0.87);
  }
  function refresh(full) {
    var els = targets ? targets() : [], out = [];
    var sr = stageEl.getBoundingClientRect(), ss = sr.width / W || 1, now = S.t;
    S.hasCaps = false;
    for (var i = 0; i < els.length; i++) {
      var el = els[i], st = el.__fall || (el.__fall = { cap: null, vis: false, px: NaN, py: NaN, sh: null });
      if (!st.sh || st.sh.key !== S.shapeKey) st.sh = shapeOf(el);
      var b = el.getBoundingClientRect();
      if (b.width < 24 || b.height < 16) { st.vis = false; continue; }
      var sh = st.sh, bx = (b.left - sr.left) / ss, by = (b.top - sr.top) / ss, bw = b.width / ss, bh = b.height / ss, k = bw / sh.ow;
      var c = { el: el, st: st, k: k, h: bh, cr: 0, cx: 0, cy: 0, r: 0, x0: 0, x1: 0, top: 0 };
      if (sh.circle) {
        c.cr = sh.circle.r * k; c.cx = bx + sh.circle.x * bw; c.cy = by + sh.circle.y * bh;
        c.x0 = c.cx - c.cr; c.x1 = c.cx + c.cr; c.top = c.cy - c.cr;
      } else {
        c.x0 = bx + sh.ins[3] * k; c.x1 = bx + bw - sh.ins[1] * k; c.top = by + sh.ins[0] * k;
        c.r = Math.min(sh.rPct ? Math.min(bw, bh) * sh.rPct / 100 : sh.r * k, (c.x1 - c.x0) / 2, bh / 2);
      }
      if (c.x1 - c.x0 < 24 || c.top < 30 || c.top > H - 12 || c.x1 < 0 || c.x0 > W) { st.vis = false; continue; }
      // nothing in front of it (Settings, a pop-up), and not hidden: a hit test just under its top
      if (full) {
        var hx = (c.x0 + c.x1) / 2, hy = c.top + Math.min(20, Math.max(4, bh / 4));
        var hit = document.elementFromPoint(sr.left + hx * ss, sr.top + hy * ss);
        st.vis = !!hit && (hit === el || el.contains(hit));
      }
      if (!st.vis) { if (st.wasVis) { st.wasVis = false; S.moved = true; } continue; }
      // moved fast since the last look: part of the snow falls off
      var mx = (c.x0 + c.x1) / 2, my = c.top, sw = c.x1 - c.x0;
      if (st.cap && st.px === st.px) {
        var dx = mx - st.px, dy = my - st.py, d = Math.sqrt(dx * dx + dy * dy);
        // a fast move (the row scrolling): some of the snow falls off, the rest is not drawn until the
        // tile stands still again (a canvas cannot keep up with a tile in flight); a small one (the focus
        // growing) is simply followed
        var fast = d > 8;
        if (fast) shed(c, Math.min(0.1, (d - 8) / 500), dx, dy);
        if (d > 0.3 || Math.abs(sw - st.pw) > 0.3 || fast !== !!st.moving) S.moved = true;
        st.moving = fast;
      }
      st.px = mx; st.py = my; st.pw = sw; st.seen = now;
      if (st.cap) S.hasCaps = true;
      if (st.vis !== st.wasVis) { st.wasVis = st.vis; S.moved = true; }
      out.push(c);
    }
    // gone from the screen (the cards of another app, the apps drawn again): its snow falls
    for (i = 0; i < S.cols.length; i++) { var o = S.cols[i]; if (o.st.cap && !o.el.isConnected) { shed(o, 1, 0, 0, 0.35); o.st.cap = null; S.moved = true; } }
    S.cols = out;
  }

  /* ---------------- snow on the tiles ---------------- */
  function capOf(c) {
    var st = c.st;
    if (!st.cap) { var n = Math.max(12, Math.min(48, Math.round((c.x1 - c.x0) / 9))); st.cap = new Float32Array(n); st.max = new Float32Array(n); st.span = 0; st.seed = R() * 50; }
    var span = Math.round(c.x1 - c.x0);
    if (st.span !== span) {
      // how much snow each part of the top can hold: less towards the rounded corners, and a little uneven,
      // as if the wind had piled it, so a full cap is not a flat white lid
      st.span = span;
      var top = Math.max(6, Math.min(14, (c.x1 - c.x0) * 0.05)) / c.k, m = st.cap.length;
      for (var i = 0; i < m; i++) {
        var wave = 0.74 + 0.16 * Math.sin(i / m * 7.1 + st.seed) + 0.1 * Math.sin(i / m * 17.3 + st.seed * 1.7);
        st.max[i] = top * wave * Math.pow(grip(c, c.x0 + (i + 0.5) / m * (c.x1 - c.x0)), 0.7);
      }
    }
    return st.cap;
  }
  function settle(c, x, area) {
    var cap = capOf(c), n = cap.length, bw = (c.x1 - c.x0) / n, u = (x - c.x0) / bw - 0.5;
    var sig = Math.max(0.8, 11 / bw), lo = Math.max(0, Math.floor(u - sig * 2.5)), hi = Math.min(n - 1, Math.ceil(u + sig * 2.5)), sum = 0, i, w;
    for (i = lo; i <= hi; i++) sum += Math.exp(-(i - u) * (i - u) / (2 * sig * sig));
    if (!sum) return;
    for (i = lo; i <= hi; i++) {
      w = Math.exp(-(i - u) * (i - u) / (2 * sig * sig)) / sum;
      cap[i] = Math.min(c.st.max[i], cap[i] + area * w / (bw * c.k));
    }
    S.hasCaps = true; S.capsDirty = true;
  }
  // snow slumps: no step between neighbours steeper than it can hold, a little evening out
  function slump(cap, max) {
    for (var i = 0; i < cap.length - 1; i++) {
      var d = cap[i + 1] - cap[i], lim = 1.4;
      if (Math.abs(d) > lim) { var m = (Math.abs(d) - lim) / 2 * (d > 0 ? 1 : -1); cap[i] += m; cap[i + 1] -= m; }
    }
    for (i = 1; i < cap.length - 1; i++) cap[i] += (cap[i - 1] + cap[i + 1] - 2 * cap[i]) * 0.04;
    for (i = 0; i < cap.length; i++) cap[i] = Math.max(0, Math.min(max[i], cap[i]));
  }
  function shed(c, f, dx, dy, dens) {
    var cap = c.st.cap, n = cap.length, k = c.k;
    for (var i = 0; i < n; i++) {
      if (cap[i] < 0.4) continue;
      var x = c.x0 + (i + 0.5) / n * (c.x1 - c.x0), y = surf(c, x) - cap[i] * k * 0.5, lost = cap[i] * f;
      cap[i] -= lost; S.capsDirty = true;
      if (S.chunks.length < 360 && R() < Math.min(1, lost * 0.5 + 0.15) * (dens || 1)) {
        S.chunks.push({ x: x - dx, y: y - dy, vx: -dx * 2 + (R() - 0.5) * 90, vy: -dy * 2 - R() * 80, r: 1.4 + R() * 2.4 * Math.min(1, lost / 3 + 0.3), age: 0, life: 1.4 });
      }
    }
  }
  function melt(dt, rate) {
    var any = false;
    S.cols.forEach(function (c) {
      var cap = c.st.cap;
      if (!cap) return;
      var left = false;
      for (var i = 0; i < cap.length; i++) { cap[i] = Math.max(0, cap[i] - rate * dt); if (cap[i] > 0) left = true; }
      if (left) any = true; else c.st.cap = null;
    });
    S.hasCaps = any; S.capsDirty = true;
  }

  /* ---------------- what falls ---------------- */
  function newDrop(K, y) {
    var v = rr(K.v);
    return { x: -60 + R() * (W + 300), y: y, vx: v * SLANT, vy: v, len: rr(K.len), a: rr(K.a) };
  }
  function newFlake(K, y) {
    var s = R() * R(), r = K.r[0] + (K.r[1] - K.r[0]) * s;
    return { x0: -40 + R() * (W + 80), x: 0, y: y, vy: K.v[0] + (K.v[1] - K.v[0]) * (s * 0.7 + R() * 0.3), r: r, a: 0.45 + R() * 0.5,
             amp: 8 + R() * 26, w: 0.5 + R() * 1.1, ph: R() * 6.28, flake: true };
  }
  function fill(K, spread) {
    while (S.drops.length < K.n) S.drops.push(K.flakes ? newFlake(K, spread ? -40 + R() * (H + 40) : -20 - R() * 260) : newDrop(K, spread ? -200 + R() * (H + 200) : -80 - R() * 500));
    if (S.drops.length > K.n) S.drops.length = K.n;
  }
  // the first top in the way of something moving from (px, py) to (x, y)
  function hitOf(px, py, x, y) {
    var best = null, by = Infinity;
    for (var i = 0; i < S.cols.length; i++) {
      var c = S.cols[i], sy = surf(c, x);
      if (sy !== sy) continue;
      if (py <= sy && y >= sy && sy < by) { best = c; by = sy; }
    }
    return best ? { c: best, y: by } : null;
  }
  function splash(K, x, y, a) {
    var n = Math.round(rr(K.bits));
    for (var i = 0; i < n && S.bits.length < 420; i++) {
      var dir = R() < 0.5 ? -1 : 1;
      S.bits.push({ x: x, y: y - 1, y0: y, vx: dir * (40 + R() * 200), vy: -(140 + R() * 260), age: 0, life: 0.28 + R() * 0.32, a: Math.min(0.9, a * 1.8) });
    }
  }
  function step(dt) {
    var K = KINDS[S.kind];
    if (K) {
      for (var i = 0; i < S.drops.length; i++) {
        var d = S.drops[i], px, py;
        if (d.flake) {
          px = d.x; py = d.y;
          d.y += d.vy * dt;
          d.x0 -= 6 * dt;   // a light breeze
          if (d.x0 < -80) d.x0 += W + 160;
          d.x = d.x0 + Math.sin(S.t * d.w + d.ph) * d.amp;
          if (py === py && py > -10) {
            var h = hitOf(px, py, d.x, d.y);
            if (h && R() < LAND) {
              settle(h.c, d.x, K.add * d.r * d.r * 9);
              S.drops[i] = newFlake(K, -10 - R() * 60);
              continue;
            }
          }
          if (d.y > H + 10) S.drops[i] = newFlake(K, -10 - R() * 60);
        } else {
          px = d.x; py = d.y;
          d.x += d.vx * dt; d.y += d.vy * dt;
          if (py > -20) {
            var hr = hitOf(px, py, d.x, d.y);
            if (hr && R() < LAND) {
              splash(K, px + (d.x - px) * ((hr.y - py) / (d.y - py || 1)), hr.y, d.a);
              S.drops[i] = newDrop(K, -40 - R() * 200);
              continue;
            }
          }
          if (d.y - d.len > H) S.drops[i] = newDrop(K, -40 - R() * 200);
        }
      }
    }
    for (i = S.bits.length - 1; i >= 0; i--) {
      var b = S.bits[i];
      b.age += dt;
      b.vy += GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.age >= b.life || (b.vy > 0 && b.y > b.y0)) S.bits.splice(i, 1);   // back down on the top: gone
    }
    for (i = S.chunks.length - 1; i >= 0; i--) {
      var ch = S.chunks[i];
      ch.age += dt;
      if (ch.age >= ch.life || ch.y > H + 10) { S.chunks.splice(i, 1); continue; }
      ch.vy += 900 * dt; ch.vx *= 0.98; ch.x += ch.vx * dt; ch.y += ch.vy * dt;
    }
  }

  /* ---------------- drawing ---------------- */
  function draw() {
    ctx.clearRect(0, 0, W, H);
    var K = KINDS[S.kind], i, j;
    if (K && !K.flakes) {
      ctx.lineWidth = K.w; ctx.lineCap = 'round';
      for (j = 0; j < 3; j++) {   // three strengths: one path each
        ctx.beginPath();
        for (i = j; i < S.drops.length; i += 3) {
          var d = S.drops[i], f = d.len / d.vy;
          ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.vx * f, d.y - d.len);
        }
        ctx.strokeStyle = 'rgba(208,222,240,' + (K.a[0] + (K.a[1] - K.a[0]) * (j + 0.5) / 3).toFixed(3) + ')';
        ctx.stroke();
      }
    }
    if (S.bits.length) {
      ctx.lineWidth = 1.7; ctx.lineCap = 'round';
      for (j = 0; j < 3; j++) {
        ctx.beginPath();
        var al = 0;
        for (i = 0; i < S.bits.length; i++) {
          var b = S.bits[i], q = b.age / b.life;
          if (Math.min(2, Math.floor(q * 3)) !== j) continue;
          ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.012, b.y - b.vy * 0.012);
          al = b.a;
        }
        ctx.strokeStyle = 'rgba(225,235,250,' + (al * (1 - (j + 0.5) / 3)).toFixed(3) + ')';
        ctx.stroke();
      }
    }
    if (K && K.flakes) {
      for (j = 0; j < 3; j++) {
        ctx.beginPath();
        for (i = j; i < S.drops.length; i += 3) {
          var fl = S.drops[i];
          ctx.moveTo(fl.x + fl.r, fl.y); ctx.arc(fl.x, fl.y, fl.r, 0, 6.2832);
        }
        ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + j * 0.2).toFixed(2) + ')';
        ctx.fill();
      }
    }
    if (S.chunks.length) {
      ctx.beginPath();
      for (i = 0; i < S.chunks.length; i++) { var ch = S.chunks[i]; ctx.moveTo(ch.x + ch.r, ch.y); ctx.arc(ch.x, ch.y, ch.r, 0, 6.2832); }
      ctx.fillStyle = 'rgba(250,252,255,.9)';
      ctx.fill();
    }
    S.drawn = true;
  }
  function drawCaps() {
    var ctx = cctx;
    ctx.clearRect(0, 0, W, H);
    S.capsDrawn = S.hasCaps; S.capsDirty = false; S.moved = false;
    if (!S.hasCaps) return;
    for (var ci = 0; ci < S.cols.length; ci++) {
      var c = S.cols[ci], cap = c.st.cap;
      if (!cap || c.st.moving) continue;
      var n = cap.length, k = c.k, span = c.x1 - c.x0, any = false, i;
      for (i = 0; i < n; i++) if (cap[i] > 0.35) { any = true; break; }
      if (!any) continue;
      var xs = [], bs = [], ts = [];
      for (i = 0; i <= n + 1; i++) {   // the ends sit on the top itself, the middle points on the snow
        var u = i === 0 ? 0 : (i === n + 1 ? 1 : (i - 0.5) / n), x = c.x0 + u * span, base = surf(c, Math.min(c.x1 - 0.01, Math.max(c.x0 + 0.01, x)));
        var hh = i === 0 || i === n + 1 ? 0 : cap[i - 1] * k;
        xs.push(x); bs.push(base); ts.push(base - hh);
      }
      ctx.beginPath();
      ctx.moveTo(xs[0], ts[0]);
      for (i = 1; i < xs.length - 1; i++) ctx.quadraticCurveTo(xs[i], ts[i], (xs[i] + xs[i + 1]) / 2, (ts[i] + ts[i + 1]) / 2);
      ctx.lineTo(xs[xs.length - 1], ts[ts.length - 1]);
      for (i = xs.length - 1; i >= 0; i--) ctx.lineTo(xs[i], bs[i] + 1.2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(244,248,255,.96)';
      ctx.fill();
      // where the snow meets the tile: a thin shadow, so it sits on it rather than floats
      ctx.beginPath();
      for (i = 1; i < xs.length - 1; i++) {
        if (cap[i - 1] < 0.35) continue;
        ctx.moveTo(xs[i] - span / n / 2, bs[i] + 1.6); ctx.lineTo(xs[i] + span / n / 2, bs[i] + 1.6);
      }
      ctx.strokeStyle = 'rgba(40,52,70,.28)'; ctx.lineWidth = 1.6; ctx.lineCap = 'butt';
      ctx.stroke();
    }
  }

  /* ---------------- the loop ---------------- */
  function frame(now) {
    S.raf = 0;
    if (document.hidden || S.paused || !ctx) return;
    if (!S.kind && !S.hasCaps && !S.bits.length && !S.chunks.length) {
      if (S.drawn) { ctx.clearRect(0, 0, W, H); S.drawn = false; }
      if (S.capsDrawn) drawCaps();
      return;
    }
    S.raf = requestAnimationFrame(frame);
    var K = KINDS[S.kind];
    if (now - S.last < (K && K.flakes ? 38 : 30)) return;   // about 30 frames a second for rain, 25 for snow
    var dt = Math.min(0.05, S.last ? (now - S.last) / 1000 : 0.033);
    S.last = now; S.frame++;
    if (!S.t0) S.t0 = now;
    S.t = (now - S.t0) / 1000;
    // where the tiles are: every other frame while they move (no hit tests then), a few times a second
    // otherwise, with a hit test about once a second and once more when they have settled
    var quick = now < S.busyUntil;
    if (quick) { S.wasQuick = true; if (S.frame % 2 === 0) refresh(false); }
    else if (S.wasQuick) { S.wasQuick = false; refresh(true); }
    else if (S.frame % 28 === 0 || !S.cols.length) refresh(true);
    else if (S.frame % 6 === 0) refresh(false);
    // while the remote is used what falls holds still (like the rain on the glass), so the TV's graphics go
    // to the menu; only the snow on the tiles keeps up with them
    if (quick) { if (S.moved) drawCaps(); return; }
    if (K) fill(K, false);
    step(dt);
    if (S.hasCaps) {
      if (!K || !K.flakes) { if (S.frame % 3 === 0) melt(dt * 3, K ? 0.45 : 0.3); }   // rain washes the snow away faster than it melts on its own
      else if (S.frame % 15 === 0) S.cols.forEach(function (c) { if (c.st.cap) slump(c.st.cap, c.st.max); });
    }
    draw();
    // the snow on the tiles: again when the tiles moved, a few times a second while it grows or melts
    if (S.moved || (S.capsDirty && S.frame % 4 === 0) || (S.capsDrawn && !S.hasCaps)) drawCaps();
  }
  function kick() { if (!S.raf && ctx && !S.paused) { S.last = 0; S.raf = requestAnimationFrame(frame); } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) kick(); });

  window.DOM_FALL = {
    mount: function (box, fn) {
      if (ctx) return true;
      try {
        var cs = box.getElementsByTagName('canvas');
        cs[0].width = cs[1].width = W; cs[0].height = cs[1].height = H;
        cctx = cs[0].getContext('2d'); ctx = cs[1].getContext('2d');
        targets = fn; stageEl = box.parentNode;
        return !!(ctx && cctx);
      } catch (e) { ctx = null; return false; }
    },
    set: function (kind) {
      kind = KINDS[kind] ? kind : '';
      if (kind === S.kind) return;
      var was = KINDS[S.kind];
      S.kind = kind;
      S.drops = [];
      if (kind) fill(KINDS[kind], true);
      if (was && was.flakes && !(KINDS[kind] && KINDS[kind].flakes)) S.chunks = [];
      kick();
    },
    poke: function () { S.busyUntil = performance.now() + 1200; kick(); },
    pause: function (on) {
      S.paused = !!on;
      if (on && ctx) { ctx.clearRect(0, 0, W, H); cctx.clearRect(0, 0, W, H); S.drawn = S.capsDrawn = false; S.moved = true; } else kick();
    },
    reset: function () { S.shapeKey++; S.cols = []; kick(); },
    grow: function (sec) {
      var K = KINDS[S.kind] && KINDS[S.kind].flakes ? KINDS[S.kind] : KINDS.flurry;
      refresh(true);
      // as many flakes as come down in that time (the average flake takes this long to fall the height of the screen)
      var fall = (H + 60) / (K.v[0] + (K.v[1] - K.v[0]) * 0.325), n = Math.round(sec * K.n / fall);
      for (var i = 0; i < n; i++) {
        var x = R() * W, s = R() * R(), r = K.r[0] + (K.r[1] - K.r[0]) * s, y = -10, h;
        while ((h = hitOf(x, y, x, H + 10))) {
          if (R() < LAND) { settle(h.c, x, K.add * r * r * 9); break; }
          y = h.y + 0.5;
        }
        if (i % 200 === 0) S.cols.forEach(function (c) { if (c.st.cap) slump(c.st.cap, c.st.max); });
      }
      kick();
    },
    stats: function () {
      var caps = 0, top = 0;
      S.cols.forEach(function (c) { var cap = c.st.cap; if (!cap) return; var m = 0; for (var i = 0; i < cap.length; i++) m = Math.max(m, cap[i] * c.k); if (m > 0.35) caps++; top = Math.max(top, m); });
      return { kind: S.kind, falling: S.drops.length, bits: S.bits.length, chunks: S.chunks.length, targets: S.cols.length, caps: caps, deepest: Math.round(top * 10) / 10 };
    }
  };
})();
