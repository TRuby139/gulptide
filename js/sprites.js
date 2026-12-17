/* 贴图缓存：鱼、障碍、道具和整个海景只在载入时用矢量画一次，之后每帧只贴图。
   这是流畅度的关键：矢量逐帧重画要几毫秒到几十毫秒，贴图不到一毫秒。 */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {}), TAU = Math.PI * 2;
  const canvas = (w, h) => { const k = document.createElement('canvas'); k.width = Math.max(1, Math.ceil(w)); k.height = Math.max(1, Math.ceil(h)); return k; };
  const COLS = 4, sheets = new Map();
  // 贴图第一次使用时浏览器才真正栅格化并送进显存，会卡一下；进关前先用一遍，把这一下提前付掉
  const fresh = new Set(); let probe = null;
  function upload() {
    if (!fresh.size) return; if (!probe) probe = canvas(8, 8).getContext('2d');
    for (const img of fresh) if (img.width) probe.drawImage(img, 0, 0, 8, 8);
    fresh.clear(); probe.getImageData(0, 0, 1, 1); // 读回一个像素，强制等显卡画完
  }
  let scale = 1;

  // 把 n 帧动画画进一张网格图
  function bake(box, s, n, paint) {
    const w = Math.ceil(box.w * s) + 2, h = Math.ceil(box.h * s) + 2, img = canvas(w * Math.min(n, COLS), h * Math.ceil(n / COLS)), c = img.getContext('2d');
    for (let i = 0; i < n; i++) {
      const X = (i % COLS) * w, Y = Math.floor(i / COLS) * h;
      c.save(); c.beginPath(); c.rect(X, Y, w, h); c.clip();
      c.translate(X + 1, Y + 1); c.scale(s, s); c.translate(-box.x, -box.y); paint(c, i / n); c.restore();
    }
    fresh.add(img); return { img, n, cw: w, ch: h, x: box.x - 1 / s, y: box.y - 1 / s, w: w / s, h: h / s };
  }
  function cached(key, make) { let q = sheets.get(key); if (!q) sheets.set(key, (q = make())); return q; }

  function fishSheet(kind, m) { // m：嘴型 0 闭 / 1 半开 / 2 全开
    return cached(kind + m, () => {
      const sp = GT.SPECIES[kind], L = sp.L, v = sp.H * 0.925 + 8, big = L >= 200, right = kind === 'maw' ? 0.84 : 0.64;
      return bake({ x: -0.64 * L, y: -v, w: (0.64 + right) * L, h: v * 2 }, Math.min(scale, big ? 1.2 : 2), big ? 12 : 16,
        (c, k) => GT.drawFish(c, kind, { x: 0, y: 0, L, H: sp.H, flip: 1, tilt: 0, t: (k * TAU) / 9, mouth: m / 2, loop: true }));
    });
  }
  function hazardSheet(kind) {
    return cached('hz' + kind, () => {
      const R = GT.HAZARDS[kind].r, jelly = kind === 'jelly';
      return bake({ x: -R * 1.4, y: -R * 1.4, w: R * 2.8, h: R * (jelly ? 3.2 : 2.8) }, scale, jelly ? 16 : 1,
        (c, k) => GT.drawHazard(c, { kind, x: 0, y: 0, t: (k * TAU) / 2.1, dir: 1, hitT: 0 }));
    });
  }
  function powerSheet(kind) {
    return cached('pw' + kind, () => { const R = GT.POWER[kind].r * 1.4; return bake({ x: -R, y: -R, w: R * 2, h: R * 2 }, scale, 1, (c) => GT.drawPower(c, { kind, t: 0 }, 0, 0)); });
  }
  const put = (c, q, i) => c.drawImage(q.img, (i % COLS) * q.cw, Math.floor(i / COLS) * q.ch, q.cw, q.ch, q.x, q.y, q.w, q.h);

  GT.Sprites = {
    canvas,
    setScale(s) { s = Math.min(2, Math.ceil(s * 4) / 4); if (s !== scale) { scale = s; sheets.clear(); } },
    warm(level) { // 进关前一次画完，游戏中途不再补画
      for (const k in level.pop) for (const m of GT.SPECIES[k].rank === 1 ? [0] : [0, 1, 2]) fishSheet(k, m);
      for (const k in level.hazards || {}) hazardSheet(k);
      for (const k in GT.POWER) powerSheet(k);
      fresh.add(this.bubble()); fresh.add(this.light()); upload();
    },
    // M = { S, ox, oy }：世界坐标到画布像素的变换
    fish(c, M, kind, x, y, k, flip, tilt, t, mouth, sq) {
      const q = fishSheet(kind, mouth < 0.22 ? 0 : mouth < 0.7 ? 1 : 2), f = Math.abs(flip) < 0.12 ? (flip < 0 ? -0.12 : 0.12) : flip;
      const a = M.S * k * f * (1 + sq * 0.16), d = M.S * k * (1 - sq * 0.14), cs = Math.cos(tilt), sn = Math.sin(tilt);
      c.setTransform(a * cs, d * sn, -a * sn, d * cs, M.S * x + M.ox, M.S * y + M.oy);
      put(c, q, Math.floor((((t * 9) / TAU) % 1) * q.n));
    },
    hazard(c, M, h) {
      const q = hazardSheet(h.kind), a = h.kind === 'urchin' ? h.t * 0.6 * h.dir : 0, cs = Math.cos(a) * M.S, sn = Math.sin(a) * M.S;
      c.setTransform(cs, sn, -sn, cs, M.S * h.x + M.ox, M.S * h.y + M.oy);
      put(c, q, Math.floor((((h.t * 2.1) / TAU) % 1) * q.n));
    },
    power(c, M, w) { c.setTransform(M.S, 0, 0, M.S, M.S * w.x + M.ox, M.S * w.y + M.oy); put(c, powerSheet(w.kind), 0); },
    bubble() {
      return cached('bubble', () => { const k = canvas(32, 32), c = k.getContext('2d'); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 4; c.beginPath(); c.arc(16, 16, 13, 0, TAU); c.stroke(); return k; });
    },
    light() {
      return cached('light', () => {
        const k = canvas(128, 128), c = k.getContext('2d'), g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); return k;
      });
    }
  };

  // ---------- 海景 ----------
  // 纸纹直接印在海景贴图里，不再每帧盖一层全屏纹理
  const grain = (() => {
    const g = canvas(192, 192), x = g.getContext('2d'), d = x.createImageData(192, 192), r = GT.rng(5);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = r() > 0.5 ? 255 : 0; d.data[i + 3] = r() * 17; }
    x.putImageData(d, 0, 0); x.strokeStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 46; i++) { const a = r() * 192, b = r() * 192; x.beginPath(); x.moveTo(a, b); x.lineTo(a + r() * 16 - 8, b + r() * 16 - 8); x.stroke(); }
    return g;
  })();

  GT.Scene = class {
    constructor(zone, seed) {
      const r = GT.rng(seed * 977 + 13), W = GT.WORLD.w, H = GT.WORLD.h;
      this.zone = zone; this.seed = seed; this.p = GT.PAL[zone]; this.W = W; this.H = H; this.res = 0;
      this.hills = [0, 1, 2].map((k) => {
        const pts = [], base = H * (0.66 + k * 0.09), amp = 150 - k * 28, a = r() * 9, b = r() * 9;
        for (let x = -300; x <= W + 300; x += 50) pts.push([x, base - amp * (0.6 * Math.sin(x * 0.0031 + a) + 0.4 * Math.sin(x * 0.0083 + b)) - (zone === 'arch' ? Math.max(0, Math.sin(x * 0.006 + a)) * 90 : 0)]);
        return pts;
      });
      this.arches = []; if (zone === 'arch') for (let i = 0; i < 4; i++) this.arches.push({ x: 200 + i * 620 + r() * 160, w: 260 + r() * 130, h: 520 + r() * 260, k: i % 2 });
      const kelp = zone === 'kelp'; this.plants = [];
      for (let i = 0; i < (kelp ? 34 : 20); i++) this.plants.push({ x: r() * W, h: (kelp ? 260 : 90) + r() * (kelp ? 560 : 170), v: i % 6, s: r() * 9, back: r() < 0.6 });
      this.stones = []; for (let i = 0; i < 16; i++) this.stones.push([r() * W, 26 + r() * 60, r() * 3]);
      this.motes = []; for (let i = 0; i < 46; i++) this.motes.push([r() * W, r() * H, 1.2 + r() * 2.6, r() * 9]);
    }
    layer(x, y, w, h, paint, textured) {
      const R = this.res, img = canvas(w * R, h * R), c = img.getContext('2d');
      c.scale(R, R); c.translate(-x, -y); paint(c);
      if (textured) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = c.createPattern(grain, 'repeat'); c.fillRect(0, 0, img.width, img.height); }
      fresh.add(img); return { img, x, y, w, h };
    }
    bake(scale) {
      const R = Math.min(1.25, Math.max(0.75, Math.ceil(scale * 4) / 4)); if (R === this.res) return; this.free(); this.res = R;
      const { p, W, H } = this;
      const paper = (c, path, col, dx, dy, a) => { c.save(); c.translate(dx, dy); c.fillStyle = `rgba(16,22,44,${a})`; c.fill(path); c.restore(); c.fillStyle = col; c.fill(path); };
      const hill = (c, k) => { const q = new Path2D(); q.moveTo(-300, H + 200); this.hills[k].forEach((v) => q.lineTo(v[0], v[1])); q.lineTo(W + 300, H + 200); q.closePath(); paper(c, q, p.hills[k], 0, -8, 0.1); };
      this.water = this.layer(-90, -40, W + 180, H + 80, (c) => {
        p.water.forEach((col, i) => {
          const y0 = i ? (H * i) / 5.4 : -90, q = new Path2D(); q.moveTo(-120, H + 80);
          for (let x = -120; x <= W + 140; x += 30) q.lineTo(x, y0 + Math.sin(x * 0.006 + i * 1.7) * 24 + Math.sin(x * 0.017 + i) * 8);
          q.lineTo(W + 140, H + 80); q.closePath(); paper(c, q, col, 0, -9, 0.07);
        });
        c.fillStyle = p.ray; for (let i = 0; i < 8; i++) { const x = i * 440 - 60; c.beginPath(); c.moveTo(x, -40); c.lineTo(x + 90 + i * 12, -40); c.lineTo(x - 260, H + 40); c.lineTo(x - 560, H + 40); c.fill(); }
      }, true);
      this.far = this.layer(-60, 440, W + 120, H - 400, (c) => { hill(c, 0); hill(c, 1); for (const a of this.arches) this.arch(c, a, paper); }, true);
      this.near = this.layer(-60, 920, W + 120, H - 880, (c) => hill(c, 2), true);
      this.floor = this.layer(-60, H - 170, W + 120, 210, (c) => {
        for (const [off, col] of [[0, p.floor2], [26, p.floor]]) { c.fillStyle = col; c.beginPath(); c.moveTo(-60, H + 60); for (let x = -60; x <= W + 60; x += 30) c.lineTo(x, H - 46 + off + Math.sin(x * 0.008 + off) * 12 + Math.sin(x * 0.021) * 5); c.lineTo(W + 60, H + 60); c.fill(); }
        c.fillStyle = p.floor2; for (const [x, r, k] of this.stones) { c.beginPath(); c.moveTo(x - r, H + 10); c.lineTo(x - r * 0.6, H - r * 0.5); c.lineTo(x + r * 0.2 * k, H - r * 0.7); c.lineTo(x + r, H + 10); c.fill(); }
      }, true);
      // 六种植物各画一张，摆动时只做斜切
      const kelp = this.zone === 'kelp', h = kelp ? 700 : 190;
      this.plantArt = [0, 1, 2, 3, 4, 5].map((i) => this.layer(-90, -h - 20, 180, h + 45, (c) => this.plant(c, h, kelp ? 13 + (i % 2) * 5 : 13, p.plant[i % 3], kelp ? 0 : i % 3, i)));
      this.plantH = h;
    }
    arch(c, a, paper) {
      const y = this.H + 40, q = new Path2D(), r = a.w * 0.5;
      q.moveTo(a.x - r - 70, y); q.lineTo(a.x - r - 46, y - a.h * 0.7); q.quadraticCurveTo(a.x, y - a.h * 1.25, a.x + r + 52, y - a.h * 0.68); q.lineTo(a.x + r + 84, y);
      q.lineTo(a.x + r - 8, y); q.lineTo(a.x + r - 24, y - a.h * 0.55); q.quadraticCurveTo(a.x, y - a.h * 0.96, a.x - r + 22, y - a.h * 0.56); q.lineTo(a.x - r + 10, y); q.closePath();
      paper(c, q, this.p.hills[a.k ? 1 : 2], 9, 9, 0.15);
    }
    plant(c, h, w, col, type, seed) { // 根部在 (0,0)，向上长
      c.fillStyle = c.strokeStyle = col;
      if (type === 2) { c.lineWidth = w * 0.7; c.lineCap = 'round'; for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(0, 20); c.quadraticCurveTo(i * 12, -h * 0.4, i * h * 0.13, -h * (0.95 - Math.abs(i) * 0.12)); c.stroke(); } return; }
      const n = 9, bend = (k) => Math.sin(seed * 2 + k * 2.6) * 12 * k;
      c.beginPath(); c.moveTo(-w, 20); for (let i = 0; i <= n; i++) { const k = i / n; c.lineTo(bend(k) - w * (1 - k), -h * k); } for (let i = n; i >= 0; i--) { const k = i / n; c.lineTo(bend(k) + w * (1 - k), -h * k); } c.lineTo(w, 20); c.fill();
      for (let i = 1; i < n; i++) { const k = i / n, x = bend(k), y = -h * k, d = i % 2 ? 1 : -1, l = (type ? 22 : 46) * (1.1 - k * 0.6); c.beginPath(); c.moveTo(x, y + 8); c.quadraticCurveTo(x + d * l * 0.6, y - 16, x + d * l, y - 12); c.quadraticCurveTo(x + d * l * 0.5, y + 10, x, y + 8); c.fill(); }
    }
    free() { for (const q of [this.water, this.far, this.near, this.floor, ...(this.plantArt || [])]) if (q) q.img.width = q.img.height = 0; } // 手机浏览器回收画布很慢，主动释放
    blit(c, M, q, dx) { c.setTransform(M.S, 0, 0, M.S, M.ox + dx * M.S, M.oy); c.drawImage(q.img, q.x, q.y, q.w, q.h); }
    grow(c, M, cam, t, back) {
      const lean = (GT.tideLean || 0) * 0.5;
      for (const s of this.plants) {
        if (s.back !== back || s.x < cam.x - 220 || s.x > cam.x + cam.w + 220) continue;
        const k = s.h / this.plantH, q = this.plantArt[s.v], sway = (Math.sin(t * 0.9 + s.s) * 24 + lean) / s.h;
        c.setTransform(M.S * k, 0, -M.S * k * sway, M.S * k, M.S * s.x + M.ox, M.S * (this.H - 30) + M.oy);
        c.drawImage(q.img, q.x, q.y, q.w, q.h);
      }
    }
    back(c, M, cam, t) {
      this.blit(c, M, this.water, cam.x * 0.7 + Math.sin(t * 0.15) * 20);
      this.blit(c, M, this.far, cam.x * 0.27); this.blit(c, M, this.near, cam.x * 0.1);
      this.grow(c, M, cam, t, true);
    }
    front(c, M, cam, t) {
      this.grow(c, M, cam, t, false); this.blit(c, M, this.floor, 0);
      c.fillStyle = this.zone === 'abyss' ? 'rgba(160,255,225,.5)' : 'rgba(255,255,240,.4)'; c.beginPath();
      const { W, H } = this, drift = (GT.tideDrift || 0) + W * 50;
      for (const m of this.motes) c.rect((m[0] + Math.sin(t * 0.4 + m[3]) * 30 + drift) % W, (m[1] - t * 9 + H * 900) % H, m[2], m[2]);
      c.fill();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
