/* 试玩机器人：追最近的可吃目标、躲威胁，带反应延迟和手抖。用来估算难度，不代表真人。
   用法：node test/bot.js 12 */
require('../js/config.js'); require('../js/sim.js');
const GT = globalThis.GT;

function play(level, seed, limit = 400) {
  const s = new GT.Sim(level, seed), r = GT.rng(seed + 99), dt = GT.FEEL.step, inp = { x: s.W / 2, y: s.H / 2 };
  let think = 0;
  while (s.state === 'play' && s.time < limit) {
    if ((think -= dt) <= 0) {
      think = 0.16 + r() * 0.1;
      const p = s.player; let best = null, bv = 1e9, ax = 0, ay = 0;
      const bad = s.fish.filter((f) => f.sp.rank > p.tier)
        .map((f) => [f.x, f.y, f.sp.L * 0.5 + p.L * 0.5 + (f.state === 'chase' ? 210 : 100), f.dir])
        .concat(s.hazards.map((h) => [h.x, h.y, 95 + p.L * 0.4, 0]));
      for (const [x, y, R, dir] of bad) {
        const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1, k = dir && dx * dir < 0 ? 0.65 : 1;
        if (d < R * k) { const w = 1 - d / (R * k); ax += (dx / d) * w; ay += (dy / d) * w * 1.5; }
      }
      const n = Math.hypot(ax, ay);
      if (n > 0.06) {
        inp.x = p.x + (ax / n) * 420; inp.y = p.y + (ay / n) * 420;
        if (p.x < 200 || p.x > s.W - 200) inp.y = p.y + (p.y < s.H / 2 ? 400 : -400);
      } else {
        for (const f of s.fish) {
          if (f.sp.rank > p.tier || f.x < 30 || f.x > s.W - 30) continue;
          let v = Math.hypot(f.x - p.x, f.y - p.y) / Math.sqrt(f.sp.growth);
          for (const [x, y, R] of bad) if (Math.hypot(f.x - x, f.y - y) < R) v += 900;
          if (v < bv) { bv = v; best = f; }
        }
        if (best) { inp.x = best.x + best.vx * 0.25 + (r() - 0.5) * 40; inp.y = best.y + (r() - 0.5) * 40; }
      }
    }
    s.step(dt, inp); s.drain();
  }
  return s;
}
module.exports = { play, GT };

if (require.main === module) {
  const N = +process.argv[2] || 12;
  GT.LEVELS.forEach((lv, l) => {
    let win = 0, t = 0, d = 0, e = 0, c = 0;
    for (let k = 0; k < N; k++) { const s = play(l, 1000 + k * 17); if (s.state === 'won') { win++; t += s.time; } d += s.deaths; e += s.eaten; c += s.bestChain; }
    console.log(`${l + 1}\twin ${win}/${N}\tclear ${(t / (win || 1)).toFixed(0)}s\tdeaths ${(d / N).toFixed(1)}\teaten ${(e / N).toFixed(0)}\tchain ${(c / N).toFixed(0)}\tpar ${lv.par}\t${lv.name}`);
  });
}
