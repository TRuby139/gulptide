/* 纯逻辑模拟：不碰 DOM，可在 Node 里直接测试。渲染和声音只读取状态与 events。 */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  GT.rng = function (seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // ---------- 判定几何 ----------
  function capsule(f, L, H, lenK, hK) {
    const r = (H * hK) / 2, half = Math.max(0, (L * lenK) / 2 - r);
    const c = Math.cos(f.tilt || 0) * f.dir, s = Math.sin(f.tilt || 0);
    return { x1: f.x - c * half, y1: f.y - s * half, x2: f.x + c * half, y2: f.y + s * half, r };
  }
  function mouthCircle(f, L, H, rK) {
    const d = L * GT.HIT.mouthX;
    return { x: f.x + Math.cos(f.tilt || 0) * f.dir * d, y: f.y + Math.sin(f.tilt || 0) * d, r: H * rK };
  }
  function circleHitsCapsule(c, k) {
    const dx = k.x2 - k.x1, dy = k.y2 - k.y1, len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((c.x - k.x1) * dx + (c.y - k.y1) * dy) / len2, 0, 1) : 0;
    const ex = c.x - (k.x1 + dx * t), ey = c.y - (k.y1 + dy * t), rr = c.r + k.r;
    return ex * ex + ey * ey <= rr * rr;
  }
  GT.geom = {
    circleHitsCapsule,
    playerHurt: (p) => capsule(p, p.L, p.H, GT.HIT.hurtLen, GT.HIT.hurtHeight),
    playerMouth: (p) => mouthCircle(p, p.L, p.H, GT.HIT.playerMouth),
    // 吃的范围比受击框大得多：嘴到前半身碰到就算吃到
    playerEat: (p) => GT.HIT.eatX.map((k) => ({ x: p.x + Math.cos(p.tilt || 0) * p.dir * p.L * k, y: p.y + Math.sin(p.tilt || 0) * p.L * k, r: Math.max(GT.HIT.eatMin, p.H * GT.HIT.eatR) })),
    preyBody: (f) => capsule(f, f.sp.L, f.sp.H, GT.HIT.preyLen, GT.HIT.preyHeight),
    enemyMouth: (f) => mouthCircle(f, f.sp.L, f.sp.H, GT.HIT.enemyMouth)
  };

  class Sim {
    constructor(levelIndex, seed) {
      this.level = GT.LEVELS[levelIndex];
      this.levelIndex = levelIndex;
      this.rand = GT.rng(seed === undefined ? (Math.random() * 1e9) | 0 : seed);
      this.W = GT.WORLD.w; this.H = GT.WORLD.h;
      this.time = 0; this.hitstop = 0; this.state = 'play';
      this.score = 0; this.eaten = 0; this.deaths = 0; this.bestChain = 0;
      this.lives = GT.LIVES; this.growth = 0; this.chain = 0; this.chainT = 0; this.lastMult = 1;
      this.fish = []; this.hazards = []; this.powers = []; this.events = [];
      this.nextId = 1; this.spawnT = 0; this.powerT = 9; this.heartGiven = false;
      this.tideV = 0; this.tideDir = 1; this.tideWarned = false;
      this.player = {
        x: this.W / 2, y: this.H / 2, vx: 0, vy: 0, dir: 1, flip: 1, tilt: 0, tier: 1,
        L: GT.PLAYER.L[0], H: GT.PLAYER.L[0] * GT.PLAYER.aspect,
        alive: true, deadT: 0, inv: 2, stun: 0, breath: 100, dashT: 0, dashCd: 0,
        inhaling: false, winded: false, shield: false, rush: 0, mouth: 0, snap: 0
      };
      this.prefill();
    }
    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    drain() { if (!this.events.length) return this.events; const e = this.events; this.events = []; return e; }
    get maxTier() { return this.level.goals.length; }
    tierSpan(t) { const g = this.level.goals; return [t > 1 ? g[t - 2] : 0, g[t - 1]]; }
    loseGrowth(k) { const [a, b] = this.tierSpan(this.player.tier); this.growth = Math.max(a, this.growth - (b - a) * k); }
    get multiplier() {
      const s = GT.FEEL.comboSteps; let m = 1;
      for (let i = 0; i < s.length; i++) if (this.chain >= s[i]) m = i + 1;
      return m;
    }

    // ---------- 生成 ----------
    wanted(id) {
      const base = this.level.pop[id] || 0, rel = GT.SPECIES[id].rank - this.player.tier;
      const k = rel <= -2 ? 0.65 : rel === -1 ? 1 : rel === 0 ? 1.15 : rel === 1 ? 1 : rel === 2 ? 0.8 : 0.6;
      return base ? Math.max(rel > 0 ? 1 : 2, Math.round(base * k)) : 0;
    }
    makeFish(kind, x, y, dir) {
      const sp = GT.SPECIES[kind], r = this.rand;
      return {
        id: this.nextId++, kind, sp, x, y, vx: dir * sp.speed, vy: 0, dir, flip: dir, tilt: 0,
        baseY: y, t: r() * 10, swim: 0, seed: r(), state: 'cruise', st: 0, tired: 0, ax: dir, ay: 0,
        mouth: 0, hunger: 1 + r() * 4, pulled: 0, speedK: 0.85 + r() * 0.3, gone: false
      };
    }
    spawnGroup(kind, anywhere) {
      const sp = GT.SPECIES[kind], r = this.rand, p = this.player;
      const n = sp.group[0] + Math.floor(r() * (sp.group[1] - sp.group[0] + 1));
      const danger = sp.rank > p.tier;
      let dir = r() < 0.5 ? 1 : -1;
      // 危险的鱼优先从离玩家远的一侧进场，避免贴脸刷出
      if (danger && r() < 0.85) dir = p.x < this.W / 2 ? -1 : 1;
      // 能吃的鱼多从离玩家近的一侧进场，少跑空路
      if (!danger && r() < 0.65) dir = p.x < this.W / 2 ? 1 : -1;
      const m = sp.H / 2 + 24, y = m + r() * (this.H - 2 * m - 60);
      let x = dir > 0 ? -sp.L * 0.6 - 30 : this.W + sp.L * 0.6 + 30;
      if (!anywhere && danger && Math.hypot(x - p.x, y - p.y) < 480) return;
      if (anywhere) {
        x = r() * this.W;
        if (danger && Math.hypot(x - p.x, y - p.y) < 620) x = x < p.x ? 60 : this.W - 60;
      }
      const phase = r() * 10;
      for (let i = 0; i < n; i++) {
        const gx = i ? (r() - 0.5) * sp.L * 3.4 - dir * i * 8 : 0, gy = i ? (r() - 0.5) * sp.H * 5.2 : 0;
        const f = this.makeFish(kind, x + gx, clamp(y + gy, m, this.H - m - 40), dir);
        if (sp.ai === 'school') { f.t = phase + i * 0.12; f.speedK = 1; }
        this.fish.push(f);
      }
    }
    prefill() {
      for (const id in this.level.pop) {
        let guard = 0;
        while (this.fish.filter((f) => f.kind === id).length < this.wanted(id) * 0.8 && guard++ < 30) this.spawnGroup(id, true);
      }
      const hz = this.level.hazards || {};
      for (const k in hz) for (let i = 0; i < hz[k]; i++) this.spawnHazard(k, true);
    }
    spawnHazard(kind, anywhere) {
      const r = this.rand, R = GT.HAZARDS[kind].r, p = this.player;
      let x = r() * this.W, y = r() * this.H;
      if (anywhere) { if (Math.hypot(x - p.x, y - p.y) < 380) x = x < p.x ? x * 0.4 : this.W - (this.W - x) * 0.4; }
      else if (kind === 'jelly') y = this.H + R * 2;
      else x = r() < 0.5 ? -R * 2 : this.W + R * 2;
      this.hazards.push({ id: this.nextId++, kind, x, y, t: r() * 10, seed: r(), dir: x > this.W / 2 ? -1 : 1, hitT: 0 });
    }
    spawner(dt) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.14;
        const count = {};
        for (const f of this.fish) count[f.kind] = (count[f.kind] || 0) + 1;
        let best = null, bestGap = 0;
        for (const id in this.level.pop) {
          const w = this.wanted(id), gap = (w - (count[id] || 0)) / w;
          if (gap > bestGap + 1e-6) { bestGap = gap; best = id; }
        }
        if (best) this.spawnGroup(best, false);
        const hz = this.level.hazards || {};
        for (const k in hz) if (this.hazards.filter((h) => h.kind === k).length < hz[k]) this.spawnHazard(k, false);
      }
      this.powerT -= dt;
      if (this.powerT <= 0) {
        this.powerT = 13 + this.rand() * 6;
        const pool = Object.keys(GT.POWER).filter((k) => k !== 'heart' || (!this.heartGiven && this.lives < GT.LIVES));
        let t = this.rand() * pool.reduce((a, k) => a + GT.POWER[k].weight, 0), kind = pool[0];
        for (const k of pool) { t -= GT.POWER[k].weight; if (t <= 0) { kind = k; break; } }
        if (kind === 'heart') this.heartGiven = true;
        this.powers.push({ id: this.nextId++, kind, x: 160 + this.rand() * (this.W - 320), y: this.H + 40, t: this.rand() * 9 });
      }
    }

    // ---------- 潮汐 ----------
    tide() {
      const td = this.level.tide; if (!td) return;
      const cyc = td.every + td.last, k = this.time % cyc, n = Math.floor(this.time / cyc);
      this.tideDir = n % 2 ? -1 : 1;
      if (k > td.every - 1.4 && !this.tideWarned) { this.tideWarned = true; this.emit('tideWarn', { dir: this.tideDir }); }
      if (k < 1) this.tideWarned = false;
      const a = k - td.every;
      this.tideV = a > 0 ? td.v * GT.FEEL.worldPace * this.tideDir * Math.sin(Math.PI * clamp(a / td.last, 0, 1)) : 0;
    }

    // ---------- 玩家 ----------
    movePlayer(dt, input) {
      const p = this.player, F = GT.FEEL, i = p.tier - 1;
      for (const k of ['inv', 'stun', 'dashT', 'dashCd', 'rush']) p[k] = Math.max(0, p[k] - dt);
      p.snap = Math.max(0, p.snap - dt * 5);

      const tx = clamp(input.x, 0, this.W), ty = clamp(input.y, 0, this.H);
      const dx = tx - p.x, dy = ty - p.y, boost = p.rush > 0 ? 1.18 : 1;
      if (p.stun > 0) {
        const k = Math.exp(-F.coastDrag * dt); p.vx *= k; p.vy = p.vy * k + 26 * dt;
      } else {
        const w = F.omega[i] * boost;
        let ax = w * w * dx - 2 * F.zeta * w * p.vx, ay = w * w * dy - 2 * F.zeta * w * p.vy;
        const a = Math.hypot(ax, ay), cap = F.maxAccel * boost;
        if (a > cap) { ax *= cap / a; ay *= cap / a; }
        if (p.dashT > 0) { ax *= 0.25; ay *= 0.25; }
        p.vx += ax * dt; p.vy += ay * dt;
        if (input.dash && p.dashCd <= 0 && (p.breath >= F.dashCost || p.rush > 0)) {
          const d = Math.hypot(dx, dy), ux = d < 24 ? p.dir : dx / d, uy = d < 24 ? 0 : dy / d;
          p.vx += ux * F.dashImpulse; p.vy += uy * F.dashImpulse;
          p.dashT = F.dashTime; p.dashCd = F.dashCooldown;
          if (p.rush <= 0) p.breath -= F.dashCost;
          this.emit('dash', { x: p.x, y: p.y, ux, uy });
        }
        // 最高速：冲刺时放宽，冲刺后平滑收回
        const lim = (p.dashT > 0 ? F.dashMaxSpeed : F.maxSpeed[i]) * boost, v = Math.hypot(p.vx, p.vy);
        if (v > lim) { const nv = Math.max(lim, v - 4500 * dt); p.vx *= nv / v; p.vy *= nv / v; }
      }
      p.x += (p.vx + this.tideV * 0.7) * dt; p.y += p.vy * dt;
      const mx = p.L * 0.42, my = p.H * 0.5;
      if (p.x < mx) { p.x = mx; p.vx = Math.max(0, p.vx); } else if (p.x > this.W - mx) { p.x = this.W - mx; p.vx = Math.min(0, p.vx); }
      if (p.y < my) { p.y = my; p.vy = Math.max(0, p.vy); } else if (p.y > this.H - my - 20) { p.y = this.H - my - 20; p.vy = Math.min(0, p.vy); }

      // 朝向带迟滞：鼠标停在身上时不会左右抖
      if (p.stun <= 0 && dx * p.dir < -Math.max(16, p.L * 0.16)) p.dir = -p.dir;
      p.flip = clamp(p.flip + Math.sign(p.dir - p.flip) * (2 / F.turnTime) * dt, -1, 1);
      p.tilt = lerp(p.tilt, clamp(Math.atan2(p.vy, Math.abs(p.vx) + 210), -0.6, 0.6), 1 - Math.exp(-11 * dt));

      // 吸气
      const was = p.inhaling;
      p.inhaling = !!input.inhale && p.stun <= 0 && !p.winded && (p.breath > 0 || p.rush > 0);
      if (p.inhaling && !was) this.emit('inhale', {});
      if (p.inhaling) {
        if (p.rush <= 0) p.breath -= F.inhaleCost * dt;
        if (p.breath <= 0) { p.breath = 0; p.winded = true; }
      } else p.breath = Math.min(F.breathMax, p.breath + F.breathRegen * dt);
      if (p.winded && p.breath > 22) p.winded = false;
    }

    // ---------- NPC ----------
    moveFish(f, dt) {
      const sp = f.sp, p = this.player, L = this.level, world = L.pace * GT.FEEL.worldPace, pace = world * f.speedK;
      f.t += dt; f.st -= dt; f.tired = Math.max(0, f.tired - dt); f.hunger -= dt;
      const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1;
      const edible = p.tier >= sp.rank, live = p.alive && p.inv <= 0;
      let wx = f.dir * sp.speed * pace, wy = Math.sin(f.t * 1.3 + f.seed * 6) * sp.speed * 0.2 + (f.baseY - f.y) * 0.25;
      let agility = 2.6, gape = 0;

      if (sp.ai === 'dart') { // 蓄力一弹，再滑行
        const k = (f.t * 0.75) % 1; wx *= k < 0.22 ? 3.4 : 0.35; agility = k < 0.22 ? 9 : 2.2;
      }
      const timid = sp.ai === 'shy' || sp.ai === 'hunter' || sp.ai === 'lancer';
      if (edible && p.alive && timid && d < 130 + p.L * 0.75 && f.tired <= 0 && f.state !== 'flee') { f.state = 'flee'; f.st = 0.75; }
      if (f.state === 'flee') {
        const s = sp.speed * 2.05 * pace; wx = (-dx / d) * s; wy = (-dy / d) * s; agility = 5;
        if (Math.abs(dx) > 20) f.dir = -Math.sign(dx);
        if (f.st <= 0) { f.state = 'cruise'; f.tired = 1.5; f.baseY = f.y; } // 会累，所以追得上
      } else if (sp.chase && !edible) {
        const c = sp.chase;
        if (f.state === 'cruise' && live && f.tired <= 0 && d < c.sight * L.bold + p.L * 0.3 && dx * f.dir > Math.abs(dy) * 0.45) {
          f.state = 'alert'; f.st = c.windup; this.emit('alert', { id: f.id, x: f.x, y: f.y, rank: sp.rank });
        }
        if (f.state === 'alert') { // 前摇：减速、张嘴，给玩家反应时间
          wx = f.dir * sp.speed * 0.15; wy = clamp(dy, -60, 60) * 0.8; agility = 6; gape = 0.45;
          if (f.st <= 0) { f.state = 'chase'; f.st = c.time; f.ax = dx / d; f.ay = clamp(dy / d, -0.75, 0.75); this.emit('lunge', { x: f.x, y: f.y, rank: sp.rank }); }
        } else if (f.state === 'chase') {
          const turn = sp.ai === 'lancer' ? 0.4 : 2.4; // 转向有限，能绕到背后甩掉
          if (dx * f.dir > -sp.L * 0.2) { f.ax += (dx / d - f.ax) * turn * dt; f.ay += (clamp(dy / d, -0.75, 0.75) - f.ay) * turn * dt; }
          const n = Math.hypot(f.ax, f.ay) || 1;
          wx = (f.ax / n) * c.speed * world; wy = (f.ay / n) * c.speed * world; agility = 5; gape = 0.75;
          if (f.st <= 0 || !live) { f.state = 'cruise'; f.tired = c.rest; f.baseY = f.y; }
        }
      } else f.state = 'cruise';
      // 靠近时张嘴，是最直观的“别过来”
      if (!edible && live && d < sp.L * 0.5 + p.L * 0.7 + 50 && dx * f.dir > 0) gape = Math.max(gape, 0.9);

      // 被吸住
      f.pulled = Math.max(0, f.pulled - dt * 4);
      if (p.inhaling && edible) {
        const m = GT.geom.playerMouth(p), mx = m.x - f.x, my = m.y - f.y, md = Math.hypot(mx, my) || 1, R = GT.FEEL.inhaleRange[p.tier - 1];
        if (md < R && Math.abs(Math.atan2(-my, -mx * p.dir)) < GT.FEEL.inhaleHalfAngle) {
          const k = ((1 - md / R) * 0.7 + 0.3) * (p.tier === sp.rank ? 0.6 : 1) * GT.FEEL.inhalePull * dt;
          f.vx += (mx / md) * k; f.vy += (my / md) * k; f.pulled = 1; agility *= 0.3;
        }
      }
      // 自动吸附：嘴前方很近的猎物会被轻轻带过来，不用对得很准
      if (edible && p.alive && p.stun <= 0) {
        const m = GT.geom.playerMouth(p), mx = m.x - f.x, my = m.y - f.y, md = Math.hypot(mx, my) || 1, R = p.L * GT.HIT.magnetRange + GT.HIT.magnetPad;
        if (md < R && (f.x - p.x) * p.dir > -p.L * 0.1) {
          const k = (1 - md / R) * 0.7 + 0.3; f.vx += (mx / md) * GT.HIT.magnetPull * k * dt; f.vy += (my / md) * GT.HIT.magnetPull * k * dt;
        }
      }
      const a = 1 - Math.exp(-agility * dt);
      f.vx += (wx - f.vx) * a; f.vy += (wy - f.vy) * a;
      f.x += (f.vx + this.tideV) * dt; f.y += f.vy * dt;
      const top = sp.H * 0.5 + 6, bot = this.H - top - 20;
      if (f.y < top || f.y > bot) { f.y = clamp(f.y, top, bot); f.baseY = clamp(f.baseY, top + 30, bot - 40); }
      f.flip = clamp(f.flip + Math.sign(f.dir - f.flip) * 9 * dt, -1, 1);
      f.tilt = lerp(f.tilt, clamp(Math.atan2(f.vy, Math.abs(f.vx) + 80), -0.5, 0.5), 1 - Math.exp(-7 * dt));
      f.mouth = lerp(f.mouth, gape, 1 - Math.exp(-13 * dt));
      f.swim += dt * (0.7 + Math.hypot(f.vx, f.vy) / 260); // 尾巴摆动相位累加，变速时不会跳
      const out = sp.L * 0.6 + 70;
      if (f.x < -out || f.x > this.W + out) f.gone = true;
    }

    addGrowth(v) {
      const p = this.player, g = this.level.goals;
      this.growth = Math.min(g[g.length - 1], this.growth + v);
      if (this.growth < g[p.tier - 1]) return;
      if (p.tier < this.maxTier) {
        p.tier++; p.inv = Math.max(p.inv, 0.7); p.breath = 100; this.hitstop = 0.06;
        this.emit('tier', { tier: p.tier, x: p.x, y: p.y });
      } else if (this.state === 'play') { this.state = 'won'; this.emit('won', {}); }
    }
    eat(f) {
      const p = this.player, F = GT.FEEL, ratio = f.sp.L / p.L, rel = ratio > 0.72 ? 2 : ratio > 0.36 ? 1 : 0;
      f.gone = true; this.eaten++; this.chain++; this.chainT = F.comboWindow;
      const before = this.lastMult, mult = this.multiplier; this.lastMult = mult;
      this.bestChain = Math.max(this.bestChain, this.chain);
      const points = f.sp.score * mult; this.score += points;
      this.hitstop = Math.max(this.hitstop, F.hitstopBase + F.hitstopPerRel * rel);
      p.snap = 1; p.mouth = 0; p.vx += p.dir * 40 * rel;
      this.emit('eat', { kind: f.kind, fish: f, x: f.x, y: f.y, points, rel, chain: this.chain, mult, multUp: mult > before });
      this.addGrowth(f.sp.growth);
    }
    breakChain() {
      if (this.multiplier > 1) this.emit('chainEnd', { chain: this.chain });
      this.chain = 0; this.lastMult = 1;
    }
    hurt(by) {
      const p = this.player;
      if (p.shield) { p.shield = false; p.inv = 1.4; this.hitstop = 0.06; this.emit('shieldBreak', { x: p.x, y: p.y }); return false; }
      p.alive = false; p.deadT = GT.FEEL.respawnDelay; p.inhaling = false; p.rush = 0;
      this.deaths++; this.lives--; this.breakChain(); this.loseGrowth(GT.FEEL.deathGrowthLoss);
      this.hitstop = 0.1;
      this.emit('death', { x: p.x, y: p.y, by: by.kind, fish: by });
      if (this.lives <= 0) { this.state = 'lost'; this.emit('lost', {}); }
      return true;
    }

    contacts(dt) {
      const p = this.player, g = GT.geom; if (!p.alive) return;
      const mouth = g.playerMouth(p), bite = g.playerEat(p), hurt = g.playerHurt(p); let open = p.inhaling ? 0.8 : 0;
      for (const f of this.fish) {
        if (f.gone) continue;
        const reach = (f.sp.L + p.L) * 0.5 + 90;
        if (Math.abs(f.x - p.x) > reach || Math.abs(f.y - p.y) > reach) continue;
        if (p.tier >= f.sp.rank) {
          if (p.stun > 0) continue;
          const body = g.preyBody(f);
          if (bite.some((b) => g.circleHitsCapsule(b, body))) { this.eat(f); if (this.state !== 'play') return; continue; }
          // 快咬到时提前张嘴
          if ((f.x - p.x) * p.dir > 0 && g.circleHitsCapsule({ x: mouth.x, y: mouth.y, r: mouth.r + 46 + p.L * 0.22 }, body)) open = 1;
        } else if (p.inv <= 0 && g.circleHitsCapsule(g.enemyMouth(f), hurt)) {
          f.mouth = 0; f.state = 'cruise'; f.tired = 2.5;
          if (this.hurt(f)) return;
        }
      }
      p.mouth = lerp(p.mouth, p.snap > 0.4 ? 0 : open, 1 - Math.exp(-21 * dt));
      for (const h of this.hazards) {
        if (h.hitT > 0 || p.inv > 0) continue;
        const H = GT.HAZARDS[h.kind];
        if (!g.circleHitsCapsule({ x: h.x, y: h.y, r: H.r * GT.HIT.hazard }, hurt)) continue;
        h.hitT = 1.6;
        if (p.shield) { this.hurt(h); continue; }
        const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, kick = h.kind === 'urchin' ? 620 : 240;
        p.vx = (dx / d) * kick; p.vy = (dy / d) * kick; p.stun = H.stun; p.inhaling = false; this.breakChain();
        if (H.growthLoss) this.loseGrowth(H.growthLoss);
        this.hitstop = 0.05; this.emit('sting', { kind: h.kind, x: h.x, y: h.y });
      }
      for (const w of this.powers) {
        if (Math.hypot(w.x - p.x, w.y - p.y) > GT.POWER[w.kind].r + p.H * 0.5 + 8) continue;
        w.gone = true; this.emit('power', { kind: w.kind, x: w.x, y: w.y });
        if (w.kind === 'pearl') { const [a, b] = this.tierSpan(p.tier); this.score += 300; this.addGrowth((b - a) * 0.06); }
        else if (w.kind === 'shell') p.shield = true;
        else if (w.kind === 'rush') { p.rush = GT.POWER.rush.time; p.breath = 100; }
        else if (w.kind === 'heart') this.lives++;
        if (this.state !== 'play') return;
      }
    }
    foodChain() { // 大鱼也吃小鱼
      const g = GT.geom;
      for (const a of this.fish) {
        if (a.gone || a.sp.rank < 3 || a.hunger > 0) continue;
        const m = g.enemyMouth(a);
        for (const b of this.fish) {
          if (b.gone || b.sp.rank > a.sp.rank - 2 || Math.abs(b.x - m.x) > 160 || Math.abs(b.y - m.y) > 110) continue;
          if ((b.x - a.x) * a.dir > 0) a.mouth = Math.max(a.mouth, 0.6);
          if (g.circleHitsCapsule(m, g.preyBody(b))) { b.gone = true; a.mouth = 0; a.hunger = 2.5 + this.rand() * 3; this.emit('npcEat', { x: b.x, y: b.y }); break; }
        }
      }
    }

    step(dt, input) {
      if (this.hitstop > 0) { this.hitstop -= dt; return; }
      if (this.state !== 'play') return;
      this.time += dt; this.tide();
      const p = this.player;
      if (p.alive) this.movePlayer(dt, input);
      else if ((p.deadT -= dt) <= 0) {
        Object.assign(p, { alive: true, x: this.W / 2, y: this.H * 0.45, vx: 0, vy: 0, stun: 0, breath: 100, winded: false, inv: GT.FEEL.invulnerable, mouth: 0, tilt: 0 });
        this.emit('respawn', { x: p.x, y: p.y });
      }
      p.L = lerp(p.L, GT.PLAYER.L[p.tier - 1], 1 - Math.exp(-9 * dt)); p.H = p.L * GT.PLAYER.aspect;
      for (const f of this.fish) this.moveFish(f, dt);
      for (const h of this.hazards) {
        h.t += dt; h.hitT = Math.max(0, h.hitT - dt);
        if (h.kind === 'jelly') {
          h.y -= (16 + 44 * Math.max(0, Math.sin(h.t * 2.1))) * dt;
          h.x += (Math.sin(h.t * 0.5 + h.seed * 6) * 14 + this.tideV * 0.6) * dt;
          if (h.y < -120) h.gone = true;
        } else {
          h.x += (h.dir * 34 + this.tideV * 0.8) * dt; h.y += Math.sin(h.t * 0.8 + h.seed * 6) * 20 * dt;
        }
        if (h.x < -110 || h.x > this.W + 110) h.gone = true;
      }
      for (const w of this.powers) {
        w.t += dt; w.y -= 74 * dt; w.x += (Math.sin(w.t * 1.8) * 30 + this.tideV * 0.5) * dt;
        if (w.y < -50) w.gone = true;
      }
      this.contacts(dt);
      if (this.state === 'play') { this.foodChain(); this.spawner(dt); }
      if (this.chain > 0 && p.alive && (this.chainT -= dt) <= 0) this.breakChain();
      for (const k of ['fish', 'hazards', 'powers']) if (this[k].some((o) => o.gone)) this[k] = this[k].filter((o) => !o.gone);
    }
    stars() { return 1 + (this.deaths <= GT.FREE_DEATHS ? 1 : 0) + (this.time <= this.level.par ? 1 : 0); }
  }
  GT.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
