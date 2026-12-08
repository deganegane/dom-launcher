// Depth: the clock stands behind what is in front in the picture (mountains, trees, buildings).
// It finds where the sky ends in each column of the picture and cuts out everything below that line,
// so the cut-out can be laid over the clock. Pictures without a clear sky at the top are left alone.
(function () {
  var W = 320, H = 180;   // the picture is looked at in this size

  // the picture as the background shows it: covering the box, centred across, `align` down (0 top, 1 bottom)
  function cover(g, img, w, h, align) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;
    g.drawImage(img, (w - dw) / 2, (h - dh) * (align || 0), dw, dh);
  }

  // a few colours that stand for a set of pixels (k-means); f holds 4 numbers per pixel (r, g, b, height)
  function clusters(f, idx, k) {
    var c = [], n = idx.length, i, j, t;
    if (!n) return c;
    idx.sort(function (p, q) { return (f[p * 4] + f[p * 4 + 1] + f[p * 4 + 2]) - (f[q * 4] + f[q * 4 + 1] + f[q * 4 + 2]); });
    for (j = 0; j < k; j++) { t = idx[Math.floor((j + 0.5) / k * n)] * 4; c.push([f[t], f[t + 1], f[t + 2], f[t + 3]]); }
    for (var it = 0; it < 6; it++) {
      var sum = c.map(function () { return [0, 0, 0, 0, 0]; });
      for (i = 0; i < n; i += 2) {
        t = idx[i] * 4; var best = 0, bd = 1e9;
        for (j = 0; j < k; j++) { var d = dist(f, t, c[j]); if (d < bd) { bd = d; best = j; } }
        var s = sum[best]; s[0] += f[t]; s[1] += f[t + 1]; s[2] += f[t + 2]; s[3] += f[t + 3]; s[4]++;
      }
      for (j = 0; j < k; j++) if (sum[j][4]) c[j] = [sum[j][0] / sum[j][4], sum[j][1] / sum[j][4], sum[j][2] / sum[j][4], sum[j][3] / sum[j][4]];
    }
    return c;
  }
  function dist(f, t, c) {
    var a = f[t] - c[0], b = f[t + 1] - c[1], d = f[t + 2] - c[2], e = f[t + 3] - c[3];
    return Math.sqrt(a * a + b * b + d * d + e * e);
  }
  function near(f, t, cs) { var m = 1e9; for (var j = 0; j < cs.length; j++) { var d = dist(f, t, cs[j]); if (d < m) m = d; } return m; }

  // the line where the sky ends, one height per column (0 = top, 1 = bottom), and how sure it is (.q):
  // every pixel gets a chance of being sky (its colour against the sky's and the ground's colours, smooth or
  // not), and the line is the one that leaves the most sky above it and the least just below it, with few jumps
  // between neighbouring columns; the colours are then learned again from that line, twice
  function skyline(img, align) {
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    cover(g, img, W, H, align);
    var d = g.getImageData(0, 0, W, H).data, n = W * H, i, x, y;
    var lum = new Float32Array(n), f = new Float32Array(n * 4), tex = new Float32Array(n), sky = new Float32Array(n);
    for (i = 0; i < n; i++) {
      lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
      f[i * 4] = d[i * 4]; f[i * 4 + 1] = d[i * 4 + 1]; f[i * 4 + 2] = d[i * 4 + 2]; f[i * 4 + 3] = Math.floor(i / W) / H * 40;
    }
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      i = y * W + x;
      tex[i] = Math.abs(lum[i - 1] - lum[i + 1]) + Math.abs(lum[i - W] - lum[i + W]);
    }
    var line = new Int16Array(W), top = [], bot = [];
    for (i = 0; i < n; i++) { y = Math.floor(i / W); if (y < H * 0.1) top.push(i); else if (y > H * 0.75) bot.push(i); }
    var mid = 0, mt = 0, mb = 0;
    for (i = 0; i < top.length; i++) mt += lum[top[i]];
    for (i = 0; i < bot.length; i++) mb += lum[bot[i]];
    mid = (mt / Math.max(1, top.length) + mb / Math.max(1, bot.length)) / 2;
    var skyC = clusters(f, top, 3), grC = clusters(f, bot, 3), q = 0;
    var gamma = Math.exp(-1 / 12), lambda = 0.3;
    var back = new Int16Array(n), B = new Float32Array(H + 1), prev = new Float32Array(H), cur = new Float32Array(H), tmp = new Float32Array(H), tb = new Int16Array(H);
    for (var pass = 0; pass < 3; pass++) {
      for (i = 0; i < n; i++) {
        var ds = near(f, i * 4, skyC), dg = near(f, i * 4, grC);
        var p = dg / (ds + dg + 1e-3);
        // a sky is mostly brighter than what stands under it, and smooth
        var lit = Math.max(-1, Math.min(1, (lum[i] - mid) / 60));
        sky[i] = p * (1 - 0.5 * Math.min(1, tex[i] / 40)) - 0.5 + 0.15 * lit;   // above 0: sky, below 0: ground
      }
      // per column: cost of the line at y = minus the sky above it, plus the sky just below it (fading with depth)
      for (x = 0; x < W; x++) {
        B[H] = 0;
        for (y = H - 1; y >= 0; y--) B[y] = sky[y * W + x] + gamma * B[y + 1];
        var above = 0;
        for (y = 0; y < H; y++) { cur[y] = B[y] - above; above += sky[y * W + x]; }
        if (x === 0) { for (y = 0; y < H; y++) back[y * W] = y; }
        else {
          // coming from the column before: min over y' of prev[y'] + lambda*|y - y'|, forwards then backwards
          var best = 0, bi = 0;
          for (y = 0; y < H; y++) { if (y === 0 || prev[y] < best + lambda) { best = prev[y]; bi = y; } else best += lambda; tmp[y] = best; tb[y] = bi; }
          for (y = H - 1; y >= 0; y--) { if (y === H - 1 || prev[y] < best + lambda) { best = prev[y]; bi = y; } else best += lambda; if (best < tmp[y]) { tmp[y] = best; tb[y] = bi; } }
          for (y = 0; y < H; y++) { cur[y] += tmp[y]; back[y * W + x] = tb[y]; }
        }
        var sw = prev; prev = cur; cur = sw;
      }
      var by = 0; for (y = 1; y < H; y++) if (prev[y] < prev[by]) by = y;
      for (x = W - 1; x >= 0; x--) { line[x] = by; by = back[by * W + x]; }
      // learn the colours again from both sides of the line
      var up = [], dn = [];
      for (x = 0; x < W; x += 1) for (y = 0; y < H; y++) { if (y < line[x] - 2) up.push(y * W + x); else if (y > line[x] + 2) dn.push(y * W + x); }
      if (up.length < n * 0.05 || dn.length < n * 0.05) break;
      skyC = clusters(f, up, 4); grC = clusters(f, dn, 4);
    }
    // how sure: sky above the line against the band just below it
    var sa = 0, na = 0, sb = 0, nb = 0;
    for (x = 0; x < W; x++) for (y = 0; y < H; y++) {
      var v3 = sky[y * W + x];
      if (y < line[x]) { sa += v3; na++; } else if (y < line[x] + 16) { sb += v3; nb++; }
    }
    q = (na ? sa / na : 0) - (nb ? sb / nb : 1);
    var out = new Float32Array(W);
    for (x = 0; x < W; x++) out[x] = line[x] / H;
    out.q = q;
    return out;
  }

  // what stands in front: the picture below the sky line, drawn at w x h, transparent above it
  function cut(img, align, sky, w, h) {
    var m = document.createElement('canvas'); m.width = W; m.height = H;
    var g = m.getContext('2d');
    g.fillStyle = '#fff';
    for (var x = 0; x < W; x++) { var y = Math.round(sky[x] * H); if (y < H) g.fillRect(x, y, 1, H - y); }
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var o = c.getContext('2d');
    cover(o, img, w, h, align);
    o.globalCompositeOperation = 'destination-in';
    o.imageSmoothingEnabled = true;
    try { o.filter = 'blur(' + (w / W * 0.6).toFixed(1) + 'px)'; } catch (e) {}
    o.drawImage(m, 0, 0, w, h);
    return c;
  }

  // where to put a box of (bx..bx+bw, height bh) so the front covers about `part` of it, between top0 and top1;
  // null when the picture has no sky to hide behind there
  function place(sky, bx, bw, bh, W2, H2, top0, top1, part) {
    var a = Math.max(0, Math.floor(bx / W2 * W)), z = Math.min(W - 1, Math.ceil((bx + bw) / W2 * W));
    var col = [];
    for (var x = a; x <= z; x++) col.push(sky[x] * H2);
    col.sort(function (p, q) { return p - q; });
    var hi = col[Math.floor(col.length * 0.2)];          // the higher parts of the line under the clock
    var top = Math.round(hi - bh * (1 - part));
    if (top < top0) top = top0;
    if (top > top1) top = top1;
    // how much of the box ends up behind the front: too little is pointless, too much hides the time
    var cov = 0;
    for (var i = 0; i < col.length; i++) cov += Math.max(0, Math.min(bh, top + bh - col[i])) / bh;
    cov /= col.length;
    // how jagged the line is there (pixels of jump from column to column): a wild line is a wrong one
    var jag = 0;
    for (x = a + 1; x <= z; x++) jag += Math.abs(sky[x] - sky[x - 1]) * H2;
    jag /= Math.max(1, z - a);
    return { top: top, cover: cov, jag: jag };
  }

  // the same line from a picture of only what stands in front (a drawn landscape knows it exactly)
  function fromAlpha(front, align) {
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    cover(g, front, W, H, align);
    var d = g.getImageData(0, 0, W, H).data, out = new Float32Array(W);
    for (var x = 0; x < W; x++) {
      var y = 0;
      while (y < H && d[(y * W + x) * 4 + 3] < 128) y++;
      out[x] = y / H;
    }
    out.q = 1;
    return out;
  }

  // the colour of the sky just above the line, made pale: the clock takes it on at the bottom
  function tint(img, align, sky) {
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    cover(g, img, W, H, align);
    var d = g.getImageData(0, 0, W, H).data, r = 0, gg = 0, b = 0, k = 0;
    for (var x = W * 0.25 | 0; x < W * 0.75; x++) {
      var y1 = Math.round(sky[x] * H) - 3;
      for (var y = Math.max(0, y1 - 20); y < y1; y++) { var i = (y * W + x) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; k++; }
    }
    if (!k) return '';
    r /= k; gg /= k; b /= k;
    // keep its hue, lift it towards white
    var mx = Math.max(r, gg, b, 1), f = 255 / mx;
    r = r * f; gg = gg * f; b = b * f;
    var m = function (v) { return Math.round(v * 0.45 + 255 * 0.55); };
    return m(r) + ',' + m(gg) + ',' + m(b);   // r,g,b: the clock adds its own transparency
  }

  window.DOM_DEPTH = { skyline: skyline, cut: cut, place: place, fromAlpha: fromAlpha, tint: tint, cover: cover };
})();
