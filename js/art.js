/* 剪纸风美术：全部用代码画，没有任何图片素材。
   鱼的局部坐标：x 从 -0.5（尾尖）到 0.5（吻端），y 以半身高为 1。 */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {});
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const INK = '#20213a', CREAM = '#fbeed3';

  // top / bot：从嘴角往后到尾柄的轮廓高度（等距站点）
  const ART = {
    player: {
      top: [0.42, 0.78, 0.94, 0.92, 0.78, 0.56, 0.36], bot: [0.4, 0.7, 0.82, 0.8, 0.66, 0.48, 0.34],
      body: '#a82c62', belly: '#e88f8a', fin: '#6d1f54', accent: CREAM, pattern: 'flecks', tail: 'tri', eye: [0.27, -0.3, 0.2], jaw: 0.15, wave: 0.022, lobes: true, spines: true, outline: CREAM
    },
    rice: { top: [0.5, 0.9, 1, 0.8, 0.5, 0.25], bot: [0.5, 0.9, 1, 0.8, 0.5, 0.25], body: '#f7e3b0', belly: '#fff7de', fin: '#dcae62', accent: '#c98f43', pattern: 'line', tail: 'fork', eye: [0.3, -0.15, 0.3], jaw: 0.08, wave: 0.05 },
    shrimp: { top: [0.35, 0.85, 1, 0.95, 0.7, 0.45], bot: [0.3, 0.45, 0.3, 0.15, 0.05, 0.1], body: '#f2907a', belly: '#ffc9ad', fin: '#c9574f', accent: '#c9574f', pattern: 'rings', tail: 'fan', eye: [0.34, -0.2, 0.24], jaw: 0.05, wave: 0.09, feelers: true },
    coin: { top: [0.35, 0.8, 1, 1, 0.8, 0.3], bot: [0.35, 0.8, 1, 1, 0.8, 0.3], body: '#d9a13b', belly: '#f2cd72', fin: '#8f5b24', accent: '#7a4a1c', pattern: 'coin', tail: 'fan', eye: [0.3, -0.22, 0.15], jaw: 0.08, wave: 0.015 },
    ribbon: { top: [0.6, 0.9, 1, 1, 0.95, 0.8, 0.6, 0.35], bot: [0.6, 0.9, 1, 1, 0.95, 0.8, 0.6, 0.35], body: '#3f9c86', belly: '#a7dcb8', fin: '#e6c94f', accent: '#e6c94f', pattern: 'line', tail: 'blade', eye: [0.4, -0.2, 0.36], jaw: 0.08, wave: 0.12, sail: true },
    box: { top: [0.5, 0.92, 1, 0.98, 0.92, 0.3], bot: [0.5, 0.92, 1, 0.98, 0.9, 0.3], body: '#4d78a8', belly: '#c5d9dd', fin: '#2c4a78', accent: '#f0e2b4', pattern: 'lattice', tail: 'fan', eye: [0.27, -0.3, 0.15], jaw: 0.08, wave: 0.008 },
    scissor: { top: [0.35, 0.7, 0.95, 0.9, 0.6, 0.25], bot: [0.3, 0.6, 0.8, 0.75, 0.5, 0.22], body: '#33506b', belly: '#9fc0c0', fin: '#e2603f', accent: '#e2603f', pattern: 'slash', tail: 'scissor', eye: [0.31, -0.2, 0.2], jaw: 0.14, wave: 0.03, teeth: 3 },
    grouper: { top: [0.5, 0.82, 0.96, 1, 0.85, 0.55, 0.36], bot: [0.62, 0.9, 1, 0.92, 0.72, 0.48, 0.34], body: '#5b5a3c', belly: '#b7a86c', fin: '#39402f', accent: '#2c2f26', pattern: 'blots', tail: 'fan', eye: [0.25, -0.42, 0.13], jaw: 0.2, wave: 0.016, teeth: 5, spines: true },
    needle: { top: [0.22, 0.42, 0.7, 0.85, 0.8, 0.5, 0.25], bot: [0.22, 0.4, 0.62, 0.78, 0.72, 0.45, 0.22], body: '#5a7f92', belly: '#dfe7d8', fin: '#2b3f5c', accent: '#2b3f5c', pattern: 'bars', tail: 'fork', eye: [0.22, -0.2, 0.2], jaw: 0.24, wave: 0.028, teeth: 8 },
    maw: { top: [0.66, 0.95, 1, 0.86, 0.58, 0.34, 0.2], bot: [0.8, 1, 0.98, 0.76, 0.46, 0.26, 0.16], body: '#3a2a52', belly: '#6d4a7c', fin: '#22183a', accent: '#8ff0d0', pattern: 'glow', tail: 'blade', eye: [0.2, -0.5, 0.08], jaw: 0.27, wave: 0.02, teeth: 7, lantern: true },
    plough: { top: [0.24, 0.52, 0.72, 0.74, 0.58, 0.36, 0.2], bot: [0.3, 0.5, 0.62, 0.58, 0.44, 0.28, 0.17], body: '#4a4d5c', belly: '#c9c4b8', fin: '#2f313f', accent: '#b4543a', pattern: 'rivets', tail: 'plough', eye: [0.27, -0.22, 0.08], jaw: 0.17, wave: 0.02, teeth: 7, dorsal: true }
  };
  GT.ART = ART;

  // 平滑折线：中点二次曲线
  function curve(c, pts) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
    const e = pts[pts.length - 1]; c.lineTo(e[0], e[1]);
  }

  const TAILS = { // 尾鳍：x 0→1 为尾柄→尾尖，y 以半身高为单位
    fork: [[0, 0.2], [0.6, 0.6], [1, 0.95], [0.62, 0], [1, -0.95], [0.6, -0.6], [0, -0.2]],
    fan: [[0, 0.22], [0.55, 0.62], [0.95, 0.62], [1, 0], [0.95, -0.62], [0.55, -0.62], [0, -0.22]],
    blade: [[0, 0.25], [0.5, 0.42], [1, 0.05], [0.5, -0.42], [0, -0.25]],
    tri: [[0, 0.3], [0.45, 0.85], [0.72, 0.55], [0.66, 0.2], [1.06, 0], [0.66, -0.2], [0.72, -0.55], [0.45, -0.85], [0, -0.3]],
    scissor: [[0, 0.16], [0.5, 0.55], [1.15, 1.25], [0.45, 0.02], [1.15, -1.25], [0.5, -0.55], [0, -0.16]],
    plough: [[0, 0.14], [0.45, 0.4], [0.8, 0.72], [0.5, 0], [1.1, -1.15], [0.5, -0.7], [0, -0.16]]
  };

  /* o: { x, y, L, H, flip(-1..1), tilt, t, mouth 0..1, gulp 0..1 | -1, squash, alpha, shadow, tint } */
  GT.drawFish = function (c, kind, o) {
    const loop = o.loop, A = ART[kind], L = o.L, h = o.H / 2, t = o.t || 0, mouth = clamp(o.mouth || 0, 0, 1);
    const small = L * (o.px || 1) < 30; // 很小时省略细节
    const flip = Math.abs(o.flip) < 0.12 ? 0.12 * (Math.sign(o.flip) || 1) : o.flip;
    const sq = o.squash || 0, gulp = o.gulp === undefined ? -1 : o.gulp;
    const tailX = -0.27, jawX = 0.5 - A.jaw * (0.55 + mouth * 0.45);
    const wave = (x) => Math.sin(t * 9 + x * 6) * A.wave * Math.pow(clamp(0.5 - x, 0, 1.2), 1.4) * L;
    const bulge = (x) => (gulp < 0 ? 1 : 1 + 0.3 * Math.exp(-Math.pow((x - (0.34 - gulp * 0.6)) / 0.11, 2)) * (1 - gulp * 0.5));
    const at = (x, y) => [x * L, y * h * bulge(x) + wave(x)];

    c.save();
    c.translate(o.x, o.y);
    c.scale(flip * (1 + sq * 0.16), 1 - sq * 0.14);
    c.rotate(o.tilt || 0);
    if (o.alpha !== undefined) c.globalAlpha *= o.alpha;

    const gape = mouth * (0.34 + A.jaw * 1.5);
    const n = A.top.length, sx = (i) => jawX - 0.02 - ((jawX - 0.02 - tailX) * i) / (n - 1);
    const body = new Path2D();
    const lipT = at(0.5 - mouth * 0.05, -0.05 - gape), lipB = at(0.485 - mouth * 0.07, 0.08 + gape * 1.05), corner = at(jawX, 0.03);
    body.moveTo(corner[0], corner[1]); body.lineTo(lipT[0], lipT[1]);
    const up = []; for (let i = 0; i < n; i++) up.push(at(sx(i), -Math.max(A.top[i], i === 0 ? gape * 0.95 + 0.1 : 0)));
    curve(body, up);
    const dn = []; for (let i = n - 1; i >= 0; i--) dn.push(at(sx(i), Math.max(A.bot[i], i === 0 ? gape + 0.12 : 0)));
    body.lineTo(dn[0][0], dn[0][1]); curve(body, dn);
    body.lineTo(lipB[0], lipB[1]); body.closePath();

    const tail = new Path2D(), sway = Math.sin(t * 9 - 1.6), tl = (0.5 + tailX) * (0.94 + sway * 0.1);
    TAILS[A.tail].forEach(([x, y], i) => {
      const px = tailX + 0.015 - x * tl, p = [px * L, y * h * 0.86 * (1 - sway * 0.06) + wave(px)];
      if (i) tail.lineTo(p[0], p[1]); else tail.moveTo(p[0], p[1]);
    });
    tail.closePath();

    const fins = new Path2D(), flap = Math.sin(t * (loop ? 9 : 7)) * 0.1;
    const rim = (arr, x) => { const k = clamp((sx(0) - x) / (sx(0) - tailX), 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(k)); return (arr[i] + (arr[i + 1] - arr[i]) * (k - i)) * 0.72; };
    const tri = (a, b, d) => { const p = at(...a), q = at(...b), r = at(...d); fins.moveTo(p[0], p[1]); fins.lineTo(q[0], q[1]); fins.lineTo(r[0], r[1]); fins.closePath(); };
    if (A.dorsal) { tri([0.12, -0.6], [-0.04, -1.25], [-0.05, -0.5]); tri([0.1, 0.45], [-0.02, 1 + flap], [-0.02, 0.4]); }
    else if (A.spines) { for (let i = 0; i < 5; i++) { const x = 0.14 - i * 0.075; tri([x, -0.78 + i * 0.05], [x - 0.07, -1.14 + i * 0.07], [x - 0.075, -0.7 + i * 0.07]); } tri([0.0, rim(A.bot, 0)], [-0.13, 1.06 + flap], [-0.12, rim(A.bot, -0.12)]); }
    else if (A.sail) tri([0.3, -0.9], [-0.05, -1.5 + flap * 2], [-0.26, -0.5]);
    else { tri([0.12, -rim(A.top, 0.12)], [-0.08, -1.16], [-0.13, -rim(A.top, -0.13)]); tri([0.04, rim(A.bot, 0.04)], [-0.1, rim(A.bot, -0.05) + 0.5 + flap], [-0.13, rim(A.bot, -0.13)]); }

    if (o.shadow !== false && !small) { // 纸片投影：硬边、固定向右下
      c.save(); c.translate(loop ? 0 : Math.sign(flip) * L * 0.03 + 2, h * 0.16 + 3); c.fillStyle = 'rgba(16,22,44,.2)';
      c.fill(tail); c.fill(fins); c.fill(body); c.restore();
    }
    if (A.outline) { c.lineJoin = 'round'; c.lineWidth = Math.max(4, L * 0.045); c.strokeStyle = A.outline; c.stroke(tail); c.stroke(fins); c.stroke(body); }
    if (A.feelers) {
      c.strokeStyle = A.accent; c.lineWidth = 1.6; c.beginPath();
      for (const k of [-0.5, 0.15]) { c.moveTo(0.46 * L, -0.1 * h); c.quadraticCurveTo(0.6 * L, k * h * 2.6, (0.36 - k * 0.2) * L, k * h * 3.4 + sway * 3); }
      c.stroke();
    }
    if (A.lantern) {
      const gx = 0.6 * L, gy = -1.02 * h + Math.sin(t * (loop ? 9 : 2)) * 7;
      c.strokeStyle = A.fin; c.lineWidth = L * 0.016; c.beginPath(); c.moveTo(0.2 * L, -0.85 * h); c.quadraticCurveTo(0.42 * L, -1.6 * h, gx, gy); c.stroke();
      const g = c.createRadialGradient(gx, gy, 2, gx, gy, L * 0.2); g.addColorStop(0, 'rgba(170,255,220,.75)'); g.addColorStop(1, 'rgba(120,240,200,0)');
      c.fillStyle = g; c.beginPath(); c.arc(gx, gy, L * 0.2, 0, TAU); c.fill();
      c.fillStyle = '#e4ffe9'; c.beginPath(); c.arc(gx, gy, L * 0.032, 0, TAU); c.fill();
    }
    c.fillStyle = A.fin; c.fill(tail); c.fill(fins);

    if (mouth > 0.04) { // 口腔在身体下层，从嘴缝露出来
      c.fillStyle = '#4a1230'; c.beginPath(); c.moveTo(corner[0] - L * 0.04, corner[1]); c.lineTo(lipT[0], lipT[1]); c.lineTo(lipB[0], lipB[1]); c.fill();
      if (A.teeth) {
        c.fillStyle = CREAM; c.beginPath();
        for (const [lip, s] of [[lipT, 1], [lipB, -1]]) for (let i = 0; i < A.teeth; i++) {
          const a = 0.25 + (i / A.teeth) * 0.74, b = a + 0.62 / A.teeth, q = (k) => [corner[0] + (lip[0] - corner[0]) * k, corner[1] + (lip[1] - corner[1]) * k];
          const p1 = q(a), p2 = q(b); c.moveTo(p1[0], p1[1]); c.lineTo((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2 + s * h * 0.17 * (0.4 + mouth * 0.6)); c.lineTo(p2[0], p2[1]);
        }
        c.fill();
      }
    }
    c.fillStyle = A.body; c.fill(body);

    if (!small) {
      c.save(); c.clip(body);
      // 腹部是叠上去的第二张纸
      c.fillStyle = A.belly; c.beginPath(); c.moveTo(0.6 * L, 0.22 * h);
      for (let x = 0.5; x >= -0.4; x -= 0.1) { const p = at(x, 0.3 + Math.sin(x * 9) * 0.07); c.lineTo(p[0], p[1]); }
      c.lineTo(-0.4 * L, 1.6 * h); c.lineTo(0.6 * L, 1.6 * h); c.fill();
      pattern(c, A, L, h, at, loop ? t * 3 : t);
      c.restore();
    } else if (A.pattern === 'line') { c.strokeStyle = A.accent; c.lineWidth = 2; c.beginPath(); c.moveTo(...at(0.16, 0)); c.lineTo(...at(-0.2, 0)); c.stroke(); }

    // 胸鳍：最上层的小纸片
    const pf = new Path2D(), fa = 0.5 + Math.sin(t * (loop ? 9 : 6)) * 0.22, P = (x, y) => at(x, y);
    if (A.lobes) { const a = P(0.12, 0.28), b = P(0.02, 0.62 + fa * 0.4), d = P(-0.1, 0.74 + fa * 0.5), e = P(-0.06, 0.36); pf.moveTo(...a); pf.quadraticCurveTo(a[0], b[1], b[0], b[1]); pf.lineTo(...d); pf.quadraticCurveTo(e[0] - L * 0.04, e[1], a[0], a[1]); }
    else { const a = P(0.14, 0.2), b = P(-0.03, 0.3 + fa * 0.62), d = P(0.0, 0.16); pf.moveTo(...a); pf.lineTo(...b); pf.lineTo(...d); pf.closePath(); }
    if (!small) { c.save(); c.translate(2, 3); c.fillStyle = 'rgba(16,22,44,.22)'; c.fill(pf); c.restore(); }
    c.fillStyle = A.fin; c.fill(pf);

    // 眼睛：三层圆纸片
    const [ex, ey, er] = A.eye, e = at(ex, ey - gape * 0.3), R = Math.max(1.6, er * h);
    c.fillStyle = CREAM; c.beginPath(); c.arc(e[0], e[1], R, 0, TAU); c.fill();
    c.fillStyle = INK; c.beginPath(); c.arc(e[0] + R * 0.22, e[1], R * 0.62, 0, TAU); c.fill();
    if (!small) { c.fillStyle = '#fff'; c.beginPath(); c.arc(e[0] + R * 0.4, e[1] - R * 0.24, R * 0.2, 0, TAU); c.fill(); }
    if (A.teeth && !small) { // 猎手有一道压低的眉
      c.fillStyle = A.fin; c.beginPath(); c.moveTo(e[0] - R * 1.3, e[1] - R * 1.35); c.lineTo(e[0] + R * 1.35, e[1] - R * 0.5); c.lineTo(e[0] + R * 1.1, e[1] - R * 1.5); c.fill();
    }
    if (o.tint) { c.globalAlpha *= o.tint[1]; c.fillStyle = o.tint[0]; c.fill(tail); c.fill(fins); c.fill(body); }
    c.restore();
  };

  function pattern(c, A, L, h, at, t) {
    c.fillStyle = A.accent; c.strokeStyle = A.accent;
    const dot = (x, y, r) => { const p = at(x, y); c.beginPath(); c.arc(p[0], p[1], r * h, 0, TAU); c.fill(); };
    const line = (pts, w) => { c.lineWidth = w; c.beginPath(); pts.forEach((q, i) => { const p = at(q[0], q[1]); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.stroke(); };
    switch (A.pattern) {
      case 'flecks':
        for (const [x, y, r] of [[0.08, -0.5, 0.1], [-0.02, -0.2, 0.08], [-0.1, -0.55, 0.09], [-0.17, -0.12, 0.07], [0.12, -0.05, 0.06], [-0.22, -0.36, 0.06], [0.0, -0.74, 0.06]]) {
          const p = at(x, y), k = r * h * 1.35; c.beginPath(); c.moveTo(p[0] + k, p[1]); c.lineTo(p[0], p[1] + k * 0.7); c.lineTo(p[0] - k, p[1]); c.lineTo(p[0], p[1] - k * 0.7); c.fill();
        }
        break;
      case 'line': line([[0.2, -0.05], [0, 0], [-0.26, 0]], Math.max(1.5, h * 0.16)); break;
      case 'rings': for (let x = 0.12; x > -0.26; x -= 0.09) line([[x, -1.1], [x - 0.03, 0.6]], Math.max(1.4, h * 0.14)); break;
      case 'coin': { // 方孔铜钱
        const p = at(0.02, 0), k = h * 0.24; c.lineWidth = h * 0.08; c.beginPath(); c.arc(p[0], p[1], h * 0.62, 0, TAU); c.stroke();
        c.fillRect(p[0] - k, p[1] - k, k * 2, k * 2); break;
      }
      case 'lattice': // 窗棂格
        c.globalAlpha *= 0.85;
        for (let x = 0.16; x > -0.28; x -= 0.12) line([[x, -0.85], [x, 0.25]], h * 0.06);
        for (const y of [-0.62, -0.2]) line([[0.18, y], [-0.28, y]], h * 0.06);
        break;
      case 'slash': for (const x of [0.14, 0.02, -0.1]) line([[x, -1], [x - 0.07, 0.35]], h * 0.13); break;
      case 'bars': c.globalAlpha *= 0.75; for (let x = 0.12; x > -0.28; x -= 0.07) line([[x, -1], [x - 0.02, -0.05]], h * 0.16); break;
      case 'blots': c.globalAlpha *= 0.8; for (const [x, y, r] of [[0.06, -0.6, 0.17], [-0.08, -0.3, 0.2], [-0.19, -0.62, 0.13], [0.1, -0.1, 0.11], [-0.22, -0.05, 0.12], [-0.02, 0.22, 0.1]]) dot(x, y, r); break;
      case 'glow': for (let i = 0; i < 7; i++) { c.globalAlpha = 0.45 + 0.4 * Math.sin(t * 3 - i); dot(0.12 - i * 0.06, 0.12 + Math.sin(i) * 0.08, 0.035); } break;
      case 'rivets': c.globalAlpha *= 0.9; line([[0.2, -0.02], [-0.3, 0.02]], h * 0.05); for (let i = 0; i < 4; i++) line([[0.13 - i * 0.03, -0.25], [0.11 - i * 0.03, 0.18]], h * 0.05); break;
    }
  }

  GT.drawHazard = function (c, h) {
    const R = GT.HAZARDS[h.kind].r;
    c.save(); c.translate(h.x, h.y);
    if (h.kind === 'jelly') { // 油纸伞水母
      const k = 1 + Math.sin(h.t * 2.1) * 0.12;
      c.strokeStyle = 'rgba(255,214,236,.8)'; c.lineWidth = 3;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * R * 0.32, 0); for (let j = 1; j <= 6; j++) c.lineTo(i * R * 0.32 + Math.sin(h.t * 2.1 + j * 0.9 + i) * 6, j * R * 0.26); c.stroke(); }
      const dome = (s, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(-R * s * k, 0); c.quadraticCurveTo(-R * s * k, -R * 1.05 * s / k, 0, -R * 1.08 * s / k); c.quadraticCurveTo(R * s * k, -R * 1.05 * s / k, R * s * k, 0); for (let i = 4; i > 0; i--) { const x = R * s * k * (i / 2 - 1); c.quadraticCurveTo(x - R * s * k * 0.25, R * 0.22, x - R * s * k * 0.5, 0); } c.fill(); };
      c.save(); c.translate(4, 8); dome(1, 'rgba(16,22,44,.18)'); c.restore();
      dome(1, '#e079a8'); dome(0.72, '#f5a9c4'); dome(0.4, '#ffe0e4');
      if (h.hitT > 1.2) { c.strokeStyle = '#fff6b0'; c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.moveTo(Math.cos(a) * R, Math.sin(a) * R); c.lineTo(Math.cos(a) * R * 1.6, Math.sin(a) * R * 1.6); } c.stroke(); }
    } else {
      c.rotate(h.t * 0.6 * h.dir);
      const star = (r1, r2, n, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = i % 2 ? r2 : r1; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); };
      c.save(); c.translate(5, 6); star(R, R * 0.6, 13, 'rgba(16,22,44,.2)'); c.restore();
      star(R, R * 0.58, 13, '#2d2440'); star(R * 0.72, R * 0.44, 13, '#6b3f6f'); star(R * 0.36, R * 0.2, 9, '#e8a06a');
    }
    c.restore();
  };

  GT.drawPower = function (c, w, x, y, s) {
    const R = GT.POWER[w.kind].r * (s || 1);
    c.save(); c.translate(x, y);
    c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(0, 0, R * 1.25, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2.5; c.stroke();
    c.beginPath(); c.arc(0, 0, R * 1.02, 3.6, 4.5); c.stroke();
    if (w.kind === 'pearl') { c.fillStyle = '#e9d9ee'; c.beginPath(); c.arc(0, 0, R * 0.58, 0, TAU); c.fill(); c.fillStyle = '#fffaf2'; c.beginPath(); c.arc(-R * 0.14, -R * 0.14, R * 0.36, 0, TAU); c.fill(); }
    else if (w.kind === 'shell') { c.fillStyle = '#e59a5b'; c.beginPath(); c.moveTo(0, R * 0.66); c.arc(0, 0, R * 0.74, 0.25, Math.PI - 0.25, true); c.fill(); c.strokeStyle = '#fff0d2'; c.lineWidth = 2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, R * 0.56); c.lineTo(i * R * 0.27, -R * 0.5 + Math.abs(i) * R * 0.13); c.stroke(); } }
    else if (w.kind === 'rush') { c.strokeStyle = '#2f8fa8'; c.lineCap = 'round'; c.lineWidth = R * 0.17; for (const k of [-0.34, 0, 0.34]) { c.beginPath(); c.moveTo(-R * 0.6, k * R); c.quadraticCurveTo(-R * 0.2, (k - 0.3) * R, R * 0.08, k * R); c.quadraticCurveTo(R * 0.35, (k + 0.3) * R, R * 0.6, k * R); c.stroke(); } }
    else GT.drawFish(c, 'player', { x: 0, y: 0, L: R * 1.5, H: R * 0.85, flip: 1, tilt: 0, t: w.t || 0, shadow: false });
    c.restore();
  };

  // ---------- 场景 ----------
  const PAL = {
    shoal: { water: ['#f4e3bd', '#bfe0cb', '#8cc9c2', '#62adb3', '#43899d'], hills: ['#5fa3a8', '#3f8092', '#2f6079'], floor: '#e2bd84', floor2: '#c99a62', plant: ['#d9694f', '#e8a25c', '#3f8577'], ray: 'rgba(255,250,220,.13)' },
    kelp: { water: ['#dfe9b4', '#a9d1a0', '#74b38e', '#4a8f7d', '#326b6a'], hills: ['#478a77', '#2f6a62', '#214c50'], floor: '#8f8f55', floor2: '#6a6c43', plant: ['#2d6b4c', '#5b9450', '#a3b550'], ray: 'rgba(250,255,200,.12)' },
    arch: { water: ['#f3cfa6', '#e2a58b', '#b98092', '#82658f', '#564d7d'], hills: ['#8b6a90', '#664f7d', '#463b66'], floor: '#b87a6a', floor2: '#8f5860', plant: ['#d98a5f', '#7a4b78', '#e6bd7c'], ray: 'rgba(255,226,190,.12)' },
    abyss: { water: ['#4c6a96', '#385384', '#2a3f70', '#1f2d59', '#161f44'], hills: ['#2b3c6c', '#202c57', '#151d40'], floor: '#2d2f58', floor2: '#1f2144', plant: ['#3f8f97', '#6b4d94', '#2f5f80'], ray: 'rgba(170,210,255,.06)' }
  };
  GT.PAL = PAL;
})(typeof window !== 'undefined' ? window : globalThis);
