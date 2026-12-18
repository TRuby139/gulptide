/* 主循环、镜头、吞噬反馈、HUD、菜单。 */
(function () {
  'use strict';
  const GT = window.GT, TAU = Math.PI * 2, $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
  const cv = $('#sea'), c = cv.getContext('2d', { alpha: false }), audio = new GT.Audio();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = '"STXinwei","华文新魏","KaiTi","楷体","Kaiti SC","Songti SC",serif', NUM = '"Trebuchet MS","Microsoft YaHei",sans-serif';
  const TIPS = [
    '滑鼠带着鱼游。只吃比你小的，大的会吃你。', '左键冲刺，右键按住吸气。两者都消耗光标外圈的气息。', '潮水每隔一阵会推走所有鱼，看箭头提前顶住。',
    '追你的鱼转向很慢，绕到它背后就甩掉了。', '水母会麻痹你，连吃也会断。', '梭影张嘴后会直线突刺，上下躲开。',
    '这里能长到第四阶段，连石斑都能吞。', '刺球会扎掉你的成长。', '铁犁鲨吃不掉，只能躲。潮水两个方向都会来。',
    '光只照得到你身边。远处的绿灯不是出口。', '巨口的灯越近，越该掉头。', '所有麻烦都在这一关。'
  ];

  const TOUCH_TIPS = ['按住屏幕任意处推动摇杆，鱼会一直往那边游，放手就停。只吃比你小的。', '点「冲」冲刺，按住「吸」吸气。两者都消耗光标外圈的气息。'];

  // ---------- 存档 ----------
  const KEY = 'gulptide.v1';
  const save = { stars: [], best: [], sfx: true, music: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 存档不可用时照常玩 */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } };
  audio.setSfx(save.sfx); audio.setMusic(save.music);

  // ---------- 状态 ----------
  let cw = 0, ch = 0, dpr = 1, sim, scene, mode = 'title', clock = 0, last = 0, demo = true, showHit = false, endT = 0;
  const m = { x: 0.5, y: 0.5 }, keys = {}, inp = { x: 0, y: 0, dash: false, inhale: false };
  const cam = { x: 0, y: 0, w: 1, h: 1, px: 0, py: 0, vh: 690 };
  let parts = [], ghosts = [], texts = [], shake = 0, gulp = -1, squash = 0, banner = null, dark = null, flash = 0, shownScore = 0, gaugeK = 0, tideMsg = 0;

  let quality = 1, locked = false, dirty = true, touch = false, upright = false, ui = 1, swim = 0, full = 1;
  const safe = { l: 0, t: 0, r: 0, b: 0 }, portrait = matchMedia('(orientation: portrait)');

  function resize() {
    cw = Math.max(1, innerWidth); ch = Math.max(1, innerHeight);
    full = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.7e6 / (cw * ch))); dpr = full * quality; // 超大屏限制总像素
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); dark = null; dirty = true;
    ui = clamp(Math.min(cw, ch * 1.6) / 1200, 0.66, 1.15);
    const s = getComputedStyle($('#safe')); safe.l = parseFloat(s.paddingLeft) || 0; safe.t = parseFloat(s.paddingTop) || 0; safe.r = parseFloat(s.paddingRight) || 0; safe.b = parseFloat(s.paddingBottom) || 0;
    if (sim) { prepare(); view(); } turn();
  }
  // 手机屏幕小，镜头推近一点；窄窗口则拉远，免得同样的鱼速看起来快很多
  const viewW = (vh) => { const asp = cw / ch; return Math.min(vh * (Math.min(cw, ch) < 480 ? 0.85 : 1) * Math.max(asp, 1.35), GT.WORLD.w, GT.WORLD.h * asp); };
  function view() { cam.w = viewW(cam.vh); cam.h = (cam.w * ch) / cw; cam.x = (cam.px / sim.W) * (sim.W - cam.w); cam.y = (cam.py / sim.H) * (sim.H - cam.h); }
  function prepare() { const s = (cw * full) / viewW(GT.PLAYER.viewH[0]); GT.Sprites.setScale(s); scene.bake(s); GT.Sprites.warm(sim.level); }
  // 标题页空闲时分批准备其他关卡的鱼，进关就不用等
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 120));
  function preload(i) { if (i >= GT.LEVELS.length || mode === 'play') return; idle(() => { if (mode === 'play') return; GT.Sprites.warm(GT.LEVELS[i]); preload(i + 1); }); }
  function setTouch(v) { touch = v; document.body.classList.toggle('touch', v); turn(); }
  function turn() { const ask = touch && portrait.matches && !upright; $('#turn').hidden = !ask; if (ask) pause(); }
  function goFull() { // 手机：全屏并锁定横屏；不支持的浏览器（如 iPhone Safari）照常玩
    const e = document.documentElement; if (!touch || document.fullscreenElement || !e.requestFullscreen) return;
    e.requestFullscreen({ navigationUI: 'hidden' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));

  // ---------- 流程 ----------
  function show(id) { document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== id; }); document.body.classList.toggle('playing', !id); }
  function setup(i, isDemo) {
    demo = !!isDemo; sim = new GT.Sim(i); if (!scene || scene.seed !== i + 1) { if (scene) scene.free(); scene = new GT.Scene(sim.level.zone, i + 1); } prepare();
    parts = []; ghosts = []; texts = []; shake = 0; gulp = -1; squash = 0; banner = null; flash = 0; shownScore = 0; gaugeK = 0; endT = 0; tideMsg = 0;
    cam.px = sim.player.x; cam.py = sim.player.y; cam.vh = GT.PLAYER.viewH[0]; inp.dash = inp.inhale = false;
    if (demo) { sim.player.alive = false; sim.player.deadT = 1e9; cam.vh = 860; }
    view(); last = performance.now();
  }
  function startLevel(i) {
    audio.unlock(); goFull(); setup(i); mode = 'play'; m.x = touch ? 0.5 : m.x; m.y = touch ? 0.5 : m.y; show(null); audio.heat = 0; audio.start(sim.level.zone, i + 1);
    banner = { big: sim.level.name, small: `第 ${i + 1} 关　${(touch && TOUCH_TIPS[i]) || TIPS[i]}`, t: 0, life: 4.2 };
  }
  // 所有关卡都开放；“继续”指向第一个还没过的关
  const nextLevel = () => { const i = GT.LEVELS.findIndex((_, k) => !save.stars[k]); return i < 0 ? GT.LEVELS.length - 1 : i; };
  function title() { mode = 'title'; audio.stop(); setup(nextLevel(), true); show('title'); $('#btn-start').textContent = save.stars.length ? `继续：第 ${nextLevel() + 1} 关` : '下水'; }
  function pause() { if (mode !== 'play') return; mode = 'pause'; inp.inhale = false; dirty = true; show('pause'); if (audio.ctx) audio.ctx.suspend(); }
  function resume() { mode = 'play'; show(null); last = performance.now(); audio.unlock(); }
  function finish() {
    mode = 'result'; audio.stop(); const i = sim.levelIndex, won = sim.state === 'won', st = won ? sim.stars() : 0;
    if (won) { save.stars[i] = Math.max(save.stars[i] || 0, st); save.best[i] = Math.max(save.best[i] || 0, sim.score); store(); }
    $('#res-title').textContent = won ? (i === GT.LEVELS.length - 1 ? '整片海都吞下了' : `${sim.level.name}，过关`) : '被吞了';
    $('#res-stars').innerHTML = won ? [1, 2, 3].map((n) => `<span class="${n <= st ? 'on' : ''}">★</span>`).join('') : '';
    $('#res-note').textContent = won ? `第二颗星：最多死一次。第三颗星：${sim.level.par} 秒内。` : `离下一阶段还差 ${Math.ceil(sim.tierSpan(sim.player.tier)[1] - sim.growth)} 点成长。`;
    $('#res-score').textContent = sim.score; $('#res-eaten').textContent = sim.eaten; $('#res-chain').textContent = sim.bestChain; $('#res-time').textContent = `${sim.time.toFixed(1)} 秒`;
    const next = $('#btn-next'); next.hidden = !won || i === GT.LEVELS.length - 1; next.onclick = () => startLevel(i + 1); $('#btn-retry').textContent = won ? '再玩一次' : '再来'; $('#btn-retry').classList.toggle('main', next.hidden);
    show('result'); (next.hidden ? $('#btn-retry') : next).focus();
  }
  function levels() {
    const box = $('#level-list'); box.innerHTML = '';
    for (const z in GT.ZONES) {
      const row = document.createElement('section'); row.className = `zone ${z}`; row.innerHTML = `<h3>${GT.ZONES[z]}</h3>`;
      GT.LEVELS.forEach((lv, i) => {
        if (lv.zone !== z) return; const b = document.createElement('button'), st = save.stars[i] || 0;
        b.className = 'level'; b.innerHTML = `<b>${i + 1}</b><span>${lv.name}</span><i aria-label="${st} 颗星">${'★'.repeat(st) + '☆'.repeat(3 - st)}</i>`;
        b.onclick = () => startLevel(i); row.append(b);
      });
      box.append(row);
    }
    show('levels');
  }
  function syncAudio() { document.querySelectorAll('[data-toggle]').forEach((b) => { const on = save[b.dataset.toggle]; b.setAttribute('aria-pressed', on); b.textContent = (b.dataset.toggle === 'sfx' ? '音效 ' : '配乐 ') + (on ? '开' : '关'); }); }
  document.querySelectorAll('[data-toggle]').forEach((b) => { b.onclick = () => { const k = b.dataset.toggle; save[k] = !save[k]; store(); k === 'sfx' ? audio.setSfx(save[k]) : audio.setMusic(save[k]); syncAudio(); }; }); syncAudio();
  document.addEventListener('click', (e) => { if (e.target.closest('button')) { audio.unlock(); audio.play('click'); if (mode === 'pause' && audio.ctx) audio.ctx.suspend(); } });
  $('#btn-start').onclick = () => startLevel(nextLevel());
  $('#btn-levels').onclick = levels; $('#btn-help').onclick = () => show('help');
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = title; });
  $('#btn-resume').onclick = resume; $('#btn-restart').onclick = () => startLevel(sim.levelIndex); $('#btn-retry').onclick = () => startLevel(sim.levelIndex); $('#btn-res-levels').onclick = () => { title(); levels(); };

  // ---------- 输入 ----------
  const aim = (e) => { m.x = clamp(e.clientX / cw, 0, 1); m.y = clamp(e.clientY / ch, 0, 1); };
  // 触控：浮动摇杆。在屏幕任意处按下就是摇杆中心，推多远决定游多快，放手就停
  const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, R: 58, lx: 1, ly: 0 };
  const stickVec = () => { // 返回 [x, y, 力度]，带死区
    if (joy.id === null) return [0, 0, 0];
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy), k = clamp((d / joy.R - 0.12) / 0.88, 0, 1);
    return d > 0 ? [dx / d, dy / d, k] : [0, 0, 0];
  };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return aim(e);
    if (e.pointerId !== joy.id) return;
    joy.x = e.clientX; joy.y = e.clientY;
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy);
    if (d > joy.R * 1.6) { joy.ox = joy.x - (dx / d) * joy.R * 1.6; joy.oy = joy.y - (dy / d) * joy.R * 1.6; } // 手指拖太远时摇杆跟过去
  });
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') { if (!touch) setTouch(true); if (joy.id === null) { joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY; } if (mode === 'play') audio.unlock(); return; }
    aim(e); if (mode !== 'play') return; audio.unlock();
    if (e.button === 0) inp.dash = true; if (e.button === 2) inp.inhale = true;
  });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerId === joy.id) joy.id = null; });
  $('#btn-upright').onclick = () => { upright = true; turn(); };
  addEventListener('pointerup', (e) => { if (e.button === 2) inp.inhale = false; });
  addEventListener('contextmenu', (e) => { if (mode === 'play') e.preventDefault(); });
  addEventListener('blur', pause); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); }
    if (mode !== 'play' || e.repeat) return;
    if (e.code === 'Space') { inp.inhale = true; e.preventDefault(); }
    if (e.code.startsWith('Shift')) inp.dash = true;
    if (e.code === 'KeyH') showHit = !showHit;
    if (e.code === 'KeyM') { const on = !(save.sfx || save.music); save.sfx = save.music = on; audio.setSfx(on); audio.setMusic(on); store(); syncAudio(); }
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') inp.inhale = false; });
  $('#pad-dash').addEventListener('pointerdown', (e) => { e.preventDefault(); inp.dash = true; });
  $('#pad-inhale').addEventListener('pointerdown', (e) => { e.preventDefault(); inp.inhale = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#pad-inhale').addEventListener(ev, () => { inp.inhale = false; });
  $('#pad-pause').onclick = pause;

  // ---------- 反馈 ----------
  const bubble = (x, y, n, s) => { for (let i = 0; i < n; i++) parts.push({ k: 0, x: x + rnd(-s, s), y: y + rnd(-s, s), vx: rnd(-40, 40), vy: rnd(-120, -40), r: rnd(2, 6), t: 0, life: rnd(0.6, 1.3) }); };
  const scraps = (x, y, n, col, v) => { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), s = rnd(0.3, 1) * v; parts.push({ k: 1, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rnd(3, 8), a, w: rnd(-9, 9), col: col[i % col.length], t: 0, life: rnd(0.35, 0.8) }); } };
  const ring = (x, y, r, col, life) => parts.push({ k: 2, x, y, vx: 0, vy: 0, r, col, t: 0, life: life || 0.35 });
  const jolt = (v) => { if (!calm) shake = Math.max(shake, v); };
  const say = (big, small, life) => { banner = { big, small, t: 0, life: life || 1.7 }; };

  function react(e) {
    const p = sim.player, A = GT.ART;
    if (demo) return;
    switch (e.type) {
      case 'eat': {
        const f = e.fish, art = A[e.kind], mo = GT.geom.playerMouth(p);
        ghosts.push({ kind: e.kind, x: f.x, y: f.y, L: f.sp.L, H: f.sp.H, flip: f.flip, tilt: f.tilt, ft: f.swim, t: 0 });
        gulp = 0; squash = 0.55 + e.rel * 0.3;
        scraps(mo.x, mo.y, 4 + e.rel * 5, [art.body, art.belly, art.fin], 130 + e.rel * 110); bubble(mo.x, mo.y, 2 + e.rel * 2, 8);
        if (e.rel > 0) ring(mo.x, mo.y, p.H * (0.6 + e.rel * 0.3), '#fff6dc');
        jolt(e.rel * 1.4); texts.push({ x: mo.x, y: mo.y - p.H * 0.6, s: `+${e.points}`, size: 17 + e.rel * 5 + e.mult * 2, t: 0, hot: e.mult > 1 });
        audio.play('eat', e); if (e.multUp) { audio.play('mult', e); texts.push({ x: p.x, y: p.y - p.H, s: `连吞 ×${e.mult}`, size: 34, t: 0, hot: true, slow: true }); }
        break;
      }
      case 'tier': say(`第 ${e.tier} 阶段`, e.tier === sim.maxTier ? '整片海都能吃了' : '菜单变长了', 1.6); ring(p.x, p.y, 240, '#fbeed3', 0.6); ring(p.x, p.y, 340, '#e88f8a', 0.8); scraps(p.x, p.y, 26, ['#a82c62', '#e88f8a', '#fbeed3'], 420); squash = 1.5; flash = 0.35; jolt(7); audio.play('tier'); break;
      case 'dash': bubble(e.x, e.y, 9, 14); squash = -0.9; audio.play('dash'); break;
      case 'inhale': audio.play('inhale'); break;
      case 'alert': audio.play('alert'); texts.push({ follow: e.id, x: e.x, y: e.y, s: '！', size: 40, t: 0, warn: true }); break;
      case 'lunge': audio.play('lunge'); break;
      case 'npcEat': bubble(e.x, e.y, 4, 8); scraps(e.x, e.y, 4, ['#f7e3b0', '#c98f43'], 110); break;
      case 'death': scraps(e.x, e.y, 30, ['#a82c62', '#e88f8a', '#fbeed3', '#6d1f54'], 380); bubble(e.x, e.y, 16, 20); jolt(15); flash = -0.5; audio.play('death'); break;
      case 'respawn': ring(e.x, e.y, 150, '#fbeed3', 0.6); bubble(e.x, e.y, 14, 30); break;
      case 'sting': audio.play('sting'); jolt(8); ring(e.x, e.y, 90, '#fff6b0'); if (e.kind === 'urchin') texts.push({ x: p.x, y: p.y - p.H, s: '成长 −', size: 24, t: 0, warn: true }); break;
      case 'shieldBreak': audio.play('shield'); scraps(e.x, e.y, 18, ['#e59a5b', '#fff0d2'], 360); jolt(9); break;
      case 'power': audio.play('power'); ring(e.x, e.y, 80, '#ffffff'); bubble(e.x, e.y, 10, 16); texts.push({ x: e.x, y: e.y - 30, s: GT.POWER[e.kind].name, size: 26, t: 0, slow: true, hot: true }); break;
      case 'tideWarn': tideMsg = 2.6; audio.play('tide'); break;
      case 'won': audio.play('win'); ring(p.x, p.y, 500, '#fbeed3', 1); scraps(p.x, p.y, 50, ['#a82c62', '#e8a25c', '#fbeed3', '#8ff0d0'], 620); endT = 1.5; break;
      case 'lost': audio.play('lost'); endT = 1.5; break;
    }
  }

  // 摇杆 → 目标点：目标始终放在鱼前方固定距离，鱼就会一直往前游；松手时目标就是鱼自己，靠水阻停下。
  // 弹簧的稳态速度 = ω·距离 / (2ζ)，所以按最高速反推距离，推满正好到最高速。
  function steer() {
    const p = sim.player, F = GT.FEEL, i = p.tier - 1, [jx, jy, k] = stickVec(), lead = ((2 * F.zeta * F.maxSpeed[i]) / F.omega[i]) * 1.12 * k;
    if (k > 0) { joy.lx = jx; joy.ly = jy; }
    inp.x = p.x + jx * lead; inp.y = p.y + jy * lead;
  }

  // 原地删除，避免每帧产生垃圾触发回收停顿
  const keep = (a, ok) => { let n = 0; for (let i = 0; i < a.length; i++) if (ok(a[i])) a[n++] = a[i]; a.length = n; };

  // ---------- 更新 ----------
  function update(dt) {
    clock += dt;
    if (mode === 'play' || mode === 'title') {
      if (!demo) {
        const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), ky = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
        if (kx || ky) { m.x = clamp(m.x + kx * dt * 0.55, 0, 1); m.y = clamp(m.y + ky * dt * 0.8, 0, 1); }
        // 镜头位置 = 鱼在世界中的比例，所以光标比例 × 世界尺寸就是目标点：鱼在屏幕上会准确停在光标处
        inp.x = m.x * sim.W; inp.y = m.y * sim.H;
      }
      // 把这一帧均分成若干步：每帧走过的时间正好等于画面间隔，不会忽多忽少
      for (let n = Math.max(1, Math.ceil(dt / GT.FEEL.step - 0.05)), i = 0; i < n; i++) { if (touch && !demo) steer(); const held = sim.hitstop > 0; sim.step(dt / n, inp); if (!held) inp.dash = false; }
      for (const e of sim.drain()) react(e);
      audio.heat = sim.multiplier - 1;
      if (endT > 0 && (endT -= dt) <= 0) { finish(); return; }
    }
    const p = sim.player;
    if (demo) { cam.px = sim.W * (0.5 + Math.sin(clock * 0.07) * 0.3); cam.py = sim.H * 0.55; }
    else { const k = 1 - Math.exp(-(p.alive ? 16 : 3) * dt); cam.px = lerp(cam.px, p.x, k); cam.py = lerp(cam.py, p.y, k); cam.vh = lerp(cam.vh, GT.PLAYER.viewH[p.tier - 1], 1 - Math.exp(-2.6 * dt)); }
    view(); swim += dt * (0.8 + Math.hypot(p.vx, p.vy) / 420);
    GT.tideLean = lerp(GT.tideLean || 0, sim.tideV, 1 - Math.exp(-2 * dt)); GT.tideDrift = (GT.tideDrift || 0) + sim.tideV * dt;

    for (const q of parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 1) { const d = Math.exp(-4 * dt); q.vx *= d; q.vy = q.vy * d + 60 * dt; q.a += q.w * dt; } }
    for (const g of ghosts) g.t += dt; for (const t of texts) t.t += dt;
    keep(parts, (q) => q.t < q.life); keep(ghosts, (g) => g.t < 0.12); keep(texts, (t) => t.t < (t.slow ? 1.2 : 0.8));
    if (p.inhaling && !demo && Math.random() < dt * 60) { const mo = GT.geom.playerMouth(p), R = GT.FEEL.inhaleRange[p.tier - 1], a = rnd(-0.55, 0.55), r = rnd(0.5, 1) * R; parts.push({ k: 3, x: mo.x + Math.cos(a) * r * p.dir, y: mo.y + Math.sin(a) * r, vx: -Math.cos(a) * p.dir * r * 3 + p.vx, vy: -Math.sin(a) * r * 3 + p.vy, r: 2.5, t: 0, life: 0.3 }); }
    if (p.alive && !demo && (p.dashT > 0 || Math.hypot(p.vx, p.vy) > 330) && Math.random() < dt * 40) bubble(p.x - p.dir * p.L * 0.4, p.y, 1, 6);
    if (gulp >= 0 && (gulp += dt / 0.34) > 1) gulp = -1;
    squash *= Math.exp(-9 * dt); shake *= Math.exp(-8 * dt); flash *= Math.exp(-5 * dt); tideMsg = Math.max(0, tideMsg - dt);
    shownScore = lerp(shownScore, sim.score, 1 - Math.exp(-12 * dt));
    const [a, b] = sim.tierSpan(p.tier); gaugeK = lerp(gaugeK, (sim.growth - a) / (b - a), 1 - Math.exp(-8 * dt));
    if (banner && (banner.t += dt) > banner.life) banner = null;
  }

  // ---------- 绘制 ----------
  // 世界坐标 → 画布像素：x' = x * S + ox
  const M = { S: 1, ox: 0, oy: 0 }, SP = GT.Sprites;
  const world = () => c.setTransform(M.S, 0, 0, M.S, M.ox, M.oy), flat = () => c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ORDER = Object.keys(GT.SPECIES).sort((a, b) => GT.SPECIES[b].L - GT.SPECIES[a].L); // 大的先画，小的在上层

  function draw() {
    const p = sim.player; M.S = (cw * dpr) / cam.w;
    M.ox = (shake * Math.sin(clock * 71) - cam.x) * M.S; M.oy = (shake * Math.cos(clock * 57) - cam.y) * M.S;
    c.globalAlpha = 1; scene.back(c, M, cam, clock);
    const x0 = cam.x, x1 = cam.x + cam.w, y0 = cam.y, y1 = cam.y + cam.h, seen = (o, r) => o.x > x0 - r && o.x < x1 + r && o.y > y0 - r && o.y < y1 + r;
    for (const h of sim.hazards) if (seen(h, 150)) { SP.hazard(c, M, h); if (h.kind === 'jelly' && h.hitT > 1.2) { world(); zap(h); } }
    for (const kind of ORDER) {
      if (!sim.level.pop[kind]) continue; const r = GT.SPECIES[kind].L * 0.8;
      for (const f of sim.fish) if (f.kind === kind && seen(f, r)) SP.fish(c, M, kind, f.x, f.y, 1, f.flip, f.tilt, f.swim, f.mouth, f.pulled * -0.8);
    }
    for (const w of sim.powers) if (seen(w, 60)) SP.power(c, M, w);
    world(); if (p.alive && !demo) player(p);
    if (ghosts.length) { const mo = GT.geom.playerMouth(p); for (const g of ghosts) { const k = clamp(g.t / 0.11, 0, 1), e = k * k; SP.fish(c, M, g.kind, lerp(g.x, mo.x, e), lerp(g.y, mo.y, e), 1 - e * 0.8, g.flip, g.tilt, g.ft, 0, 0); } }
    scene.front(c, M, cam, clock);
    world(); particles(); if (showHit && !demo) hitboxes();
    if (sim.level.dark) darkness(p);
    flat();
    if (Math.abs(flash) > 0.01) { c.fillStyle = flash > 0 ? `rgba(255,246,220,${flash})` : `rgba(60,10,40,${-flash})`; c.fillRect(0, 0, cw, ch); }
    if (!demo && mode !== 'result') { worldTexts(); hud(p); }
  }
  function zap(h) { const R = GT.HAZARDS.jelly.r; c.strokeStyle = '#fff6b0'; c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = Math.cos(a) * R, y = Math.sin(a) * R; c.moveTo(h.x + x, h.y + y); c.lineTo(h.x + x * 1.6, h.y + y * 1.6); } c.stroke(); }
  function player(p) { // 主角保留矢量：嘴、肚子鼓起都是连续变化的
    const blink = p.inv > 0 && p.inv < 5 && Math.floor(clock * 12) % 2 && sim.time > 2, speed = Math.hypot(p.vx, p.vy), jit = p.stun > 0 ? Math.sin(clock * 90) * 3 : 0;
    if (p.rush > 0) for (let i = 3; i > 0; i--) GT.drawFish(c, 'player', { x: p.x - p.vx * 0.022 * i, y: p.y - p.vy * 0.022 * i, L: p.L, H: p.H, flip: p.flip, tilt: p.tilt, t: swim, alpha: 0.13, shadow: false });
    GT.drawFish(c, 'player', { x: p.x + jit, y: p.y, L: p.L, H: p.H, flip: p.flip, tilt: p.tilt, t: swim, mouth: p.mouth, gulp, squash: squash - Math.min(0.35, speed / 1500), alpha: blink ? 0.45 : 1, tint: p.stun > 0 ? ['#fff6b0', 0.35] : null });
    if (p.shield) { c.strokeStyle = '#ffdca0'; c.lineWidth = 5; c.setLineDash([16, 9]); c.lineDashOffset = -clock * 40; c.beginPath(); c.ellipse(p.x, p.y, p.L * 0.68, p.H * 0.86, 0, 0, TAU); c.stroke(); c.setLineDash([]); }
  }
  function particles() {
    const bub = SP.bubble();
    for (const q of parts) {
      const k = q.t / q.life; c.globalAlpha = 1 - k * k;
      if (q.k === 0) { const r = q.r * (1 + k * 0.4) * 1.2; c.drawImage(bub, q.x - r, q.y - r, r * 2, r * 2); }
      else if (q.k === 1) { const a = Math.cos(q.a) * q.r, b = Math.sin(q.a) * q.r; c.fillStyle = q.col; c.beginPath(); c.moveTo(q.x - a + b * 0.5, q.y - b - a * 0.5); c.lineTo(q.x + a + b * 0.2, q.y + b - a * 0.2); c.lineTo(q.x - a * 0.2 - b * 0.8, q.y - b * 0.2 + a * 0.8); c.fill(); }
      else if (q.k === 2) { c.strokeStyle = q.col; c.lineWidth = 10 * (1 - k) + 1; c.beginPath(); c.arc(q.x, q.y, q.r * (1 - Math.pow(1 - k, 3)), 0, TAU); c.stroke(); }
      else { c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.045, q.y - q.vy * 0.045); c.stroke(); }
    }
    c.globalAlpha = 1;
  }
  function hitboxes() {
    const G = GT.geom, cap = (k, col) => { c.strokeStyle = col; c.lineWidth = k.r * 2; c.lineCap = 'round'; c.globalAlpha = 0.42; c.beginPath(); c.moveTo(k.x1, k.y1); c.lineTo(k.x2 + 0.01, k.y2); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt'; };
    const cir = (k, col) => { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.arc(k.x, k.y, k.r, 0, TAU); c.stroke(); };
    const box = (f, L, H) => { c.save(); c.translate(f.x, f.y); c.rotate((f.tilt || 0) * f.dir); c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 1.5; c.setLineDash([6, 5]); c.strokeRect(-L / 2, -H / 2, L, H); c.restore(); };
    const p = sim.player; if (p.alive) { box(p, p.L, p.H); cap(G.playerHurt(p), '#39d0ff'); G.playerEat(p).forEach((b) => cir(b, '#fff04a')); }
    for (const f of sim.fish) { box(f, f.sp.L, f.sp.H); if (f.sp.rank <= p.tier) cap(G.preyBody(f), '#58f08a'); else cir(G.enemyMouth(f), '#ff3b3b'); }
    for (const h of sim.hazards) cir({ x: h.x, y: h.y, r: GT.HAZARDS[h.kind].r * GT.HIT.hazard }, '#ff3b3b');
  }
  function darkness(p) { // 低分辨率遮罩，光斑用同一张贴图挖出来
    const q = 0.16; if (!dark) dark = SP.canvas(cv.width * q, cv.height * q);
    const d = dark.getContext('2d'), k = M.S * q, img = SP.light(); d.globalCompositeOperation = 'copy'; d.globalAlpha = 1; d.fillStyle = `rgba(8,10,32,${sim.level.dark + 0.28})`; d.fillRect(0, 0, dark.width, dark.height); d.globalCompositeOperation = 'destination-out';
    const light = (x, y, r, a) => { if (x + r < cam.x || x - r > cam.x + cam.w || y + r < cam.y || y - r > cam.y + cam.h) return; d.globalAlpha = a; d.drawImage(img, (x - cam.x - r) * k, (y - cam.y - r) * k, r * 2 * k, r * 2 * k); };
    if (demo) light(cam.x + cam.w / 2, cam.y + cam.h / 2, 900, 0.8); else if (p.alive) light(p.x, p.y, 330 + p.L * 1.5, 1);
    for (const f of sim.fish) { if (f.kind === 'maw') light(f.x + f.flip * f.sp.L * 0.6, f.y - f.sp.H * 0.5, 190, 0.85); else if (f.state === 'alert' || f.state === 'chase') light(f.x, f.y, f.sp.L * 0.9, 0.6); else if (f.kind === 'shrimp') light(f.x, f.y, 70, 0.7); }
    for (const h of sim.hazards) light(h.x, h.y, h.kind === 'jelly' ? 150 : 80, 0.75); for (const w of sim.powers) light(w.x, w.y, 110, 0.9);
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(dark, 0, 0, cv.width, cv.height);
  }

  // ---------- 文字：每个字只描一次，存进字图 ----------
  const atlas = { w: 2048, h: 1024, cv: null, map: new Map(), x: 0, y: 0, row: 0 };
  function glyph(s, size, fill, font) {
    const key = `${s}|${size}|${fill}|${font ? 1 : 0}`; let g = atlas.map.get(key); if (g) return g;
    if (!atlas.cv) atlas.cv = SP.canvas(atlas.w, atlas.h);
    const x = atlas.cv.getContext('2d'), lw = Math.max(4, size * 0.2), face = `${font ? 400 : 700} ${size * dpr}px ${font || NUM}`; x.font = face;
    const adv = x.measureText(s).width / dpr, w = Math.ceil((adv + lw * 2 + 2) * dpr), h = Math.ceil((size * 1.45 + lw) * dpr); g = { adv, blank: !s.trim(), w, h, pad: lw + 1, base: size * 1.12 + lw / 2 };
    if (!g.blank) {
      if (atlas.x + w * 2 > atlas.w) { atlas.x = 0; atlas.y += atlas.row; atlas.row = 0; }
      if (atlas.y + h > atlas.h) { x.clearRect(0, 0, atlas.w, atlas.h); atlas.map.clear(); atlas.x = atlas.y = atlas.row = 0; }
      g.x = atlas.x; g.y = atlas.y; atlas.x += w * 2; atlas.row = Math.max(atlas.row, h);
      x.save(); x.beginPath(); x.rect(g.x, g.y, w, h); x.clip(); x.lineJoin = 'round'; x.lineWidth = lw * dpr; x.strokeStyle = 'rgba(32,33,58,.9)'; x.strokeText(s, g.x + g.pad * dpr, g.y + g.base * dpr); x.restore();
      x.fillStyle = fill; x.fillText(s, g.x + w + g.pad * dpr, g.y + g.base * dpr);
    }
    atlas.map.set(key, g); return g;
  }
  function label(s, x, y, size, fill, align, font, pop) { // 纸片字：先铺深色厚底，再贴字面
    size = Math.round(size); s = String(s); const k = pop || 1; let w = 0; for (const t of s) w += glyph(t, size, fill, font).adv;
    const from = align === 'center' ? x - (w * k) / 2 : align === 'right' ? x - w * k : x;
    for (let pass = 0; pass < 2; pass++) { let at = from; for (const t of s) { const g = glyph(t, size, fill, font); if (!g.blank) c.drawImage(atlas.cv, g.x + pass * g.w, g.y, g.w, g.h, at - g.pad * k, y - g.base * k, (g.w / dpr) * k, (g.h / dpr) * k); at += g.adv * k; } }
    return w * k;
  }
  const scr = (x, y) => [((x - cam.x) / cam.w) * cw, ((y - cam.y) / cam.h) * ch];
  function worldTexts() {
    for (const t of texts) {
      if (t.follow) { const f = sim.fish.find((q) => q.id === t.follow); if (f) { t.x = f.x; t.y = f.y - f.sp.H * 0.7; } }
      const [x, y] = scr(t.x, t.y), life = t.slow ? 1.2 : 0.8, k = t.t / life;
      c.globalAlpha = 1 - k * k * k; label(t.s, clamp(x, 40 + safe.l, cw - 40 - safe.r), clamp(y - k * 34, 70, ch - 20), t.size * ui, t.warn ? '#ff8d6b' : t.hot ? '#ffe08a' : '#fff6dc', 'center', null, 1 + 0.5 * Math.exp(-t.t * 14));
    }
    c.globalAlpha = 1;
  }

  // ---------- HUD：固定部分只在阶段或尺寸变化时重画 ----------
  let H = null;
  function hudArt(p, u) {
    const key = [u, dpr, p.tier, sim.levelIndex].join(); if (H && H.key === key) return H;
    const make = (w, h, fn) => { const k = SP.canvas(w * dpr, h * dpr), x = k.getContext('2d'); x.scale(dpr, dpr); fn(x); return { k, w, h }; };
    const icon = (x, kind, X, Y, w, o) => { const sp = kind === 'player' ? { L: 1, H: GT.PLAYER.aspect } : GT.SPECIES[kind], s = Math.min(w / sp.L, (w * 0.72) / sp.H); GT.drawFish(x, kind, Object.assign({ x: X, y: Y, L: sp.L * s, H: sp.H * s, flip: 1, tilt: 0, t: 0, shadow: false, px: 3 }, o)); };
    const kinds = Object.keys(sim.level.pop).sort((a, b) => GT.SPECIES[a].rank - GT.SPECIES[b].rank || GT.SPECIES[a].L - GT.SPECIES[b].L), step = 50 * u, bw = kinds.length * step + step * 0.16, R = 48 * u;
    return (H = {
      key, R,
      life: make(54 * u, 44 * u, (x) => icon(x, 'player', 27 * u, 22 * u, 36 * u)),
      dial: make((R + 10) * 2, (R + 10) * 2, (x) => { const m0 = R + 10; for (const [o, r, col] of [[4, R + 5, 'rgba(16,22,44,.3)'], [0, R + 5, '#fbeed3'], [0, R, '#25304f']]) { x.fillStyle = col; x.beginPath(); x.arc(m0 + o, m0 + o, r, 0, TAU); x.fill(); } }),
      self: make(R * 2, R * 2, (x) => icon(x, 'player', R, R, Math.min(R * 1.55, (30 + p.tier * 11) * u))),
      menu: make(bw + 10, 62 * u, (x) => { // 菜单：亮的能吃，暗的带红点的会吃你
        for (const [o, col] of [[5, 'rgba(16,22,44,.28)'], [0, '#fbeed3']]) { x.fillStyle = col; x.beginPath(); x.moveTo(o, 3 * u + o); x.lineTo(bw + o, o); x.lineTo(bw - 4 + o, 51 * u + o); x.lineTo(3 + o, 54 * u + o); x.fill(); }
        kinds.forEach((k, i) => { const X = step * (0.58 + i), ok = GT.SPECIES[k].rank <= p.tier; icon(x, k, X, 28 * u, 36 * u, ok ? {} : { alpha: 0.42, tint: ['#3a3b55', 0.9] }); if (!ok) { x.fillStyle = '#d8452f'; x.beginPath(); x.arc(X + 15 * u, 15 * u, 4 * u, 0, TAU); x.fill(); } });
      })
    });
  }
  const stick = (q, x, y) => c.drawImage(q.k, x, y, q.w, q.h);
  function hud(p) {
    const u = ui, A = hudArt(p, u), L = safe.l + 24 * u, T = safe.t, Rt = cw - safe.r - (touch ? 64 : 18 * u), B = ch - safe.b, fs = (n, min) => Math.max(min, n * u);
    // 左上：分数与连吞
    label(Math.round(shownScore), L, T + 48 * u, 34 * u, '#fff6dc');
    if (sim.chain > 1) {
      const y = T + 50 * u + fs(26, 19), s = fs(19, 14), k = clamp(sim.chainT / GT.FEEL.comboWindow, 0, 1); let x = L; x += label('连吞', x, y, s, '#ffe08a') + s * 0.4; x += label(sim.chain, x, y, s, '#ffe08a') + s * 0.7; label(`×${sim.multiplier}`, x, y, s, '#ffe08a');
      c.fillStyle = 'rgba(32,33,58,.6)'; c.fillRect(L, y + 9 * u, 130 * u, 6 * u); c.fillStyle = '#ffe08a'; c.fillRect(L, y + 9 * u, 130 * u * k, 6 * u);
    }
    // 右上：命数、关卡、时间
    for (let i = 0; i < sim.lives; i++) stick(A.life, Rt - A.life.w - i * 46 * u, T + 12 * u);
    const ts = fs(17, 13), ty = T + 60 * u + ts * 1.15, sec = Math.floor(sim.time), tw = label(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, Rt, ty, ts, '#fff6dc', 'right'); label(sim.level.name, Rt - tw - ts * 0.8, ty, ts, '#fff6dc', 'right');
    // 左下：潮位圆盘，水涨满就长大
    const R = A.R, gx = safe.l + 22 * u + R, gy = B - 30 * u - R; stick(A.dial, gx - R - 10, gy - R - 10);
    for (const [o, col] of [[-5 * u, '#e88f8a'], [2 * u, '#c9456f']]) {
      const d = clamp(R - gaugeK * R * 2 + o, -R, R), hc = Math.sqrt(R * R - d * d); if (hc < 1 && d > 0) continue;
      c.fillStyle = col; c.beginPath(); for (let i = 0; i <= 12; i++) { const x = -hc + (hc * 2 * i) / 12; c.lineTo(gx + x, gy + d + Math.sin(x * 0.09 + clock * 3 + o) * 3.5 * u * (1 - Math.abs(i / 6 - 1))); } const a = Math.atan2(d, hc); c.arc(gx, gy, R, a, Math.PI - a); c.fill();
    }
    stick(A.self, gx - R, gy - R); label(`${p.tier}/${sim.maxTier}`, gx, gy + R + 10 * u, fs(17, 13), '#fff6dc', 'center');
    stick(A.menu, gx + R + 12 * u, B - 72 * u);
    // 屏幕外来袭提示
    for (const f of sim.fish) if ((f.state === 'alert' || f.state === 'chase') && p.tier < f.sp.rank) {
      const [fx, fy] = scr(f.x, f.y); if (fx > 0 && fx < cw && fy > 0 && fy < ch) continue;
      const ex = clamp(fx, 34 + safe.l, cw - 34 - safe.r), ey = clamp(fy, ch * 0.2, ch * 0.72), a = Math.atan2(fy - ey, fx - ex), cs = Math.cos(a), sn = Math.sin(a), q = (x, y) => c.lineTo(ex + x * cs - y * sn, ey + x * sn + y * cs);
      // 闪烁：前摇时 4 次/秒，扑过来时 7 次/秒；闪的时候放大、发白光
      const on = Math.sin(clock * TAU * (f.state === 'chase' ? 7 : 4)) > 0, z = (on ? 1.75 : 1.35) * Math.max(1, u), tri = (k) => { c.beginPath(); q(18 * z * k, 0); q(-10 * z * k, -14 * z * k); q(-10 * z * k, 14 * z * k); c.closePath(); };
      if (on) { c.globalAlpha = 0.45; c.fillStyle = '#fff3c4'; tri(1.45); c.fill(); }
      c.globalAlpha = on ? 1 : 0.55; c.fillStyle = on ? '#ff3b2f' : '#b8432f'; tri(1); c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff6dc'; c.stroke(); c.globalAlpha = 1;
    }
    if (tideMsg > 0) {
      const d = sim.tideDir, Y = T + ch * 0.16, al = Math.min(1, tideMsg); c.fillStyle = '#fbeed3';
      for (let i = 0; i < 3; i++) { const k = (clock * 1.4 + i / 3) % 1, X = cw / 2 + d * (k - 0.5) * 220; c.globalAlpha = al * Math.sin(k * Math.PI); c.beginPath(); c.moveTo(X + d * 24, Y); c.lineTo(X - d * 12, Y - 22); c.lineTo(X - d * 3, Y); c.lineTo(X - d * 12, Y + 22); c.fill(); }
      c.globalAlpha = al; label('涨潮', cw / 2, Y + 50, fs(24, 18), '#fbeed3', 'center'); c.globalAlpha = 1;
    }
    if (banner) {
      const inn = Math.min(1, banner.t * 5), y = ch * 0.32 + (1 - inn) * 18, big = 62 * u; c.globalAlpha = clamp(Math.min(inn, (banner.life - banner.t) * 3), 0, 1);
      label(banner.big, cw / 2, y, big, '#fbeed3', 'center', FONT); label(banner.small, cw / 2, y + big * 0.7, Math.min(fs(20, 15), (cw - 44 - safe.l - safe.r) / banner.small.length), '#fff6dc', 'center'); c.globalAlpha = 1;
    }
    // 光标：圆环 = 气息
    if (mode === 'play' && touch) { // 摇杆底座 + 鱼身边的方向圈（外圈 = 气息）
      const [jx, jy, f] = stickVec(), k = p.breath / 100;
      if (joy.id !== null) {
        c.globalAlpha = 0.5; c.lineWidth = 3; c.strokeStyle = '#fbeed3'; c.beginPath(); c.arc(joy.ox, joy.oy, joy.R, 0, TAU); c.stroke();
        const kx = joy.ox + jx * Math.min(joy.R, Math.hypot(joy.x - joy.ox, joy.y - joy.oy)), ky = joy.oy + jy * Math.min(joy.R, Math.hypot(joy.x - joy.ox, joy.y - joy.oy));
        c.globalAlpha = 0.7; c.fillStyle = '#fbeed3'; c.beginPath(); c.arc(kx, ky, 22, 0, TAU); c.fill(); c.globalAlpha = 1;
      }
      if (p.alive) {
        const [qx, qy] = scr(p.x, p.y), d = (p.L * 0.5 * cw) / cam.w + 26, X = qx + joy.lx * d, Y = qy + joy.ly * d;
        c.globalAlpha = f > 0 ? 1 : 0.45; c.lineWidth = 3; c.strokeStyle = 'rgba(32,33,58,.45)'; c.beginPath(); c.arc(X, Y, 15, 0, TAU); c.stroke();
        c.strokeStyle = c.fillStyle = p.rush > 0 ? '#8ff0ff' : p.winded ? '#ff6f52' : '#fff6dc'; c.beginPath(); c.arc(X, Y, 15, -Math.PI / 2, -Math.PI / 2 + TAU * (p.rush > 0 ? 1 : k)); c.stroke(); c.beginPath(); c.arc(X, Y, 2.6, 0, TAU); c.fill(); c.globalAlpha = 1;
      }
    } else if (mode === 'play') {
      const X = m.x * cw, Y = m.y * ch, k = p.breath / 100, [qx, qy] = scr(p.x, p.y), over = p.alive && Math.hypot(qx - X, qy - Y) < (p.L * 0.45 * cw) / cam.w; c.globalAlpha = over && k > 0.98 ? 0.3 : 1;
      c.lineWidth = 3; c.strokeStyle = 'rgba(32,33,58,.45)'; c.beginPath(); c.arc(X, Y, 15, 0, TAU); c.stroke();
      c.strokeStyle = c.fillStyle = p.rush > 0 ? '#8ff0ff' : p.winded ? '#ff6f52' : '#fff6dc'; c.beginPath(); c.arc(X, Y, 15, -Math.PI / 2, -Math.PI / 2 + TAU * (p.rush > 0 ? 1 : k)); c.stroke(); c.beginPath(); c.arc(X, Y, 2.6, 0, TAU); c.fill(); c.globalAlpha = 1;
    }
  }

  // ---------- 主循环 ----------
  let avg = 1 / 60, slow = 0, trial = null;
  function governor(raw) { // 设备跟不上时降低渲染清晰度；降了也没变快就还原（例如省电模式锁 30 帧）
    if (mode !== 'play' || raw > 0.2) { slow = 0; return; }
    if (trial) { trial.n++; trial.sum += raw; if (trial.n < 60) return; if (trial.sum / trial.n > trial.before * 0.92) { quality = trial.q; locked = true; resize(); } trial = null; slow = 0; return; }
    slow = avg > 0.0205 ? slow + raw : 0;
    if (slow > 1.2 && !locked && quality > 0.55) { trial = { q: quality, before: avg, n: 0, sum: 0 }; quality *= 0.8; resize(); }
  }
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (!(raw > 0)) return;
    if (mode === 'pause') { if (dirty) { dirty = false; draw(); } return; } // 暂停时画面不变，不耗电
    if (raw < 0.1) avg = lerp(avg, raw, 0.08);
    governor(raw); update(Math.abs(raw - avg) < avg * 0.35 ? avg : Math.min(raw, 0.05)); draw(); // 抹平计时抖动
  }
  GT.app = { get sim() { return sim; }, get mode() { return mode; }, get quality() { return quality; }, startLevel, update, draw, m, inp, joy, save, setTouch, resize, set hit(v) { showHit = v; } };
  resize(); setTouch(matchMedia('(pointer: coarse)').matches); title(); requestAnimationFrame(frame); setTimeout(() => preload(0), 600);
})();
