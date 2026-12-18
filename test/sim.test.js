const test = require('node:test'), assert = require('node:assert');
const { play, GT } = require('./bot.js');
const dt = GT.FEEL.step;
const empty = (lvl = 0) => { const s = new GT.Sim(lvl, 7); s.fish = []; s.hazards = []; s.powers = []; s.spawner = () => {}; s.player.inv = 0; return s; };
const put = (s, kind, x, y, dir = 1) => { const f = s.makeFish(kind, x, y, dir); s.fish.push(f); return f; };

test('判定框小于贴图，擦边偏向玩家', () => {
  const h = GT.geom.playerHurt({ x: 0, y: 0, dir: 1, tilt: 0, L: 100, H: 56 }), len = h.x2 - h.x1 + 2 * h.r;
  assert.ok(len < 70 && len > 50);
  assert.ok(2 * h.r < 56 * 0.7);
  for (const k in GT.SPECIES) {
    const sp = GT.SPECIES[k], b = GT.geom.preyBody({ x: 0, y: 0, dir: 1, tilt: 0, sp });
    assert.ok(b.x2 - b.x1 + 2 * b.r <= sp.L && 2 * b.r < sp.H, k);
  }
  assert.ok(GT.HIT.enemyMouth < GT.HIT.playerMouth);
});

test('吃的范围远大于受击范围，擦着身体也能吃到', () => {
  const s = empty(), p = s.player, e = GT.geom.playerEat(p), h = GT.geom.playerHurt(p);
  assert.ok(e.every((b) => b.r > h.r * 1.8));
  put(s, 'rice', p.x + 10, p.y + p.H * 0.5 + 8); s.step(dt, { x: p.x, y: p.y }); assert.equal(s.eaten, 1);
});

test('嘴前方的小鱼会被自动吸附', () => {
  const s = empty(), p = s.player, f = put(s, 'rice', p.x + 85, p.y + 34, 1);
  for (let i = 0; i < 60; i++) s.step(dt, { x: p.x, y: p.y }); assert.ok(f.gone);
});

test('惯性：冲过鼠标一点，再稳定停住', () => {
  for (let tier = 1; tier <= GT.PLAYER.L.length; tier++) {
    const s = empty(6), p = s.player; p.tier = tier; p.x = 800;
    let max = 0, t90 = 0;
    for (let i = 0; i < 720; i++) { s.step(dt, { x: 1200, y: 600 }); max = Math.max(max, p.x); if (!t90 && p.x > 1160) t90 = i * dt; }
    assert.ok(max > 1203 && max < 1260, `tier ${tier} overshoot ${max - 1200}`);
    assert.ok(t90 > 0.6 && t90 < 1.4, `tier ${tier} t90 ${t90}`);
    assert.ok(Math.abs(p.x - 1200) < 2);
  }
});

test('鼠标停下后继续滑行，不会瞬停', () => {
  const s = empty(), p = s.player; p.vx = 400; s.step(dt, { x: p.x, y: p.y }); assert.ok(p.vx > 340);
});

test('吃小鱼：加分、成长、顿帧', () => {
  const s = empty(), p = s.player; put(s, 'rice', p.x + 30, p.y); s.step(dt, { x: p.x + 60, y: p.y });
  assert.ok(s.drain().find((v) => v.type === 'eat'));
  assert.equal(s.score, 10); assert.equal(s.growth, 1); assert.ok(s.hitstop > 0);
});

test('体型不够会被吃；贴在大鱼背后是安全的', () => {
  let s = empty(); put(s, 'box', s.player.x - 70, s.player.y, 1); s.step(dt, s.player);
  assert.equal(s.player.alive, false); assert.equal(s.lives, 2);
  s = empty(); put(s, 'box', s.player.x - 85, s.player.y, -1); s.step(dt, s.player);
  assert.equal(s.player.alive, true);
});

test('护壳挡一次', () => {
  const s = empty(), p = s.player; p.shield = true; put(s, 'box', p.x - 70, p.y, 1); s.step(dt, p);
  assert.ok(p.alive && !p.shield && p.inv > 0);
});

test('看体型就能判断：可吃的都比自己短，不可吃的都更长', () => {
  for (const k in GT.SPECIES) GT.PLAYER.L.forEach((L, i) => {
    const sp = GT.SPECIES[k]; assert.equal(sp.L < L, i + 1 >= sp.rank, `${k} tier ${i + 1}`);
  });
});

test('每关最后一个阶段能吃下本关所有的鱼', () => {
  GT.LEVELS.forEach((lv, l) => {
    const top = Math.max(...Object.keys(lv.pop).map((k) => GT.SPECIES[k].rank));
    assert.ok(lv.goals.length >= top, `level ${l + 1}: ${lv.goals.length} 阶段 < rank ${top}`);
    assert.ok(lv.goals.length <= GT.PLAYER.L.length);
  });
});

test('吸气拉近前方小鱼并消耗气息', () => {
  const s = empty(), p = s.player, f = put(s, 'rice', p.x + 170, p.y, 1), x0 = f.x;
  for (let i = 0; i < 84; i++) s.step(dt, { x: p.x, y: p.y, inhale: true });
  assert.ok(f.gone || f.x < x0 - 20); assert.ok(p.breath < 100);
});

test('死一次不扣星，死两次才扣', () => {
  const s = empty(); s.time = 1; const full = s.stars();
  s.deaths = 1; assert.equal(s.stars(), full); s.deaths = 2; assert.equal(s.stars(), full - 1);
});

test('同一种子结果一致', () => {
  const a = play(2, 5, 30), b = play(2, 5, 30); assert.equal(a.score, b.score); assert.equal(a.fish.length, b.fish.length);
});

test('危险鱼不会贴脸刷出', () => {
  const s = new GT.Sim(8, 3), p = s.player; p.x = 60; let n = 0;
  for (let i = 0; i < 400; i++) {
    s.fish = []; s.spawnGroup('plough', false);
    for (const f of s.fish) { n++; assert.ok(Math.hypot(f.x - p.x, f.y - p.y) >= 480); }
  }
  assert.ok(n > 100);
});

test('12 关都能通关，数值不出现 NaN', () => {
  GT.LEVELS.forEach((_, l) => {
    let won = 0;
    for (let k = 0; k < 10 && !won; k++) { const s = play(l, 1000 + k * 17); won += s.state === 'won'; assert.ok(Number.isFinite(s.player.x + s.growth)); }
    assert.ok(won >= 1, `level ${l + 1}`);
  });
});
