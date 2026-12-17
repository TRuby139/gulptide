/* 全部用 Web Audio 实时合成，没有音频文件。配乐由种子生成，每个海域有自己的音阶和速度。 */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {});
  const ZONE = {
    shoal: { root: 57, scale: [0, 2, 4, 7, 9], bpm: 96 },
    kelp: { root: 55, scale: [0, 2, 3, 7, 10], bpm: 88 },
    arch: { root: 52, scale: [0, 3, 5, 7, 10], bpm: 104 },
    abyss: { root: 50, scale: [0, 1, 5, 7, 8], bpm: 76 }
  };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  GT.Audio = class {
    constructor() { this.ctx = null; this.sfxOn = true; this.musicOn = true; this.heat = 0; this.song = null; }
    unlock() { // 浏览器要求用户操作后才能发声
      if (!this.ctx) {
        const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
        const c = (this.ctx = new AC());
        this.master = c.createDynamicsCompressor(); this.master.connect(c.destination);
        this.sfx = c.createGain(); this.sfx.gain.value = this.sfxOn ? 0.55 : 0; this.sfx.connect(this.master);
        this.mus = c.createGain(); this.mus.gain.value = this.musicOn ? 0.3 : 0;
        this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 5200; this.mus.connect(this.lp); this.lp.connect(this.master);
        const len = c.sampleRate, b = (this.noiseBuf = c.createBuffer(1, len, c.sampleRate)), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        if (GT.BITE_WAV) { // 解码失败时退回合成音效
          const raw = Uint8Array.from(atob(GT.BITE_WAV), (ch) => ch.charCodeAt(0));
          c.decodeAudioData(raw.buffer).then((buf) => { this.biteBuf = buf; }, () => {});
        }
        this.timer = setInterval(() => this.tick(), 50);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }
    setSfx(on) { this.sfxOn = on; if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02); }
    setMusic(on) { this.musicOn = on; if (this.ctx) this.mus.gain.setTargetAtTime(on ? 0.3 : 0, this.ctx.currentTime, 0.05); }

    tone(f0, f1, dur, o = {}) {
      const c = this.ctx; if (!c) return;
      const t = o.at || c.currentTime + (o.delay || 0), osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f0, t); if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain || 0.3, t + (o.attack || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(o.out || this.sfx); osc.start(t); osc.stop(t + dur + 0.03);
    }
    noise(f0, f1, dur, o = {}) {
      const c = this.ctx; if (!c) return;
      const t = o.at || c.currentTime + (o.delay || 0), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noiseBuf; s.loop = true; fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 1.2;
      fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain || 0.3, t + (o.attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl); fl.connect(g); g.connect(o.out || this.sfx); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.03);
    }
    bite(e) { // 采样咬合声：小鱼高一点、大鱼沉一点，每口略有变化
      const c = this.ctx, t = c.currentTime, rel = e.rel || 0, s = c.createBufferSource(), g = c.createGain();
      if (this.lastBite) this.lastBite.gain.setTargetAtTime(0, t, 0.012); // 连着吃时收掉上一口，避免糊成一片
      s.buffer = this.biteBuf; s.playbackRate.value = [1.3, 1.14, 0.96][rel] * (0.95 + Math.random() * 0.1);
      g.gain.value = [0.85, 1, 1.2][rel]; s.connect(g); g.connect(this.sfx); s.start(t); this.lastBite = g;
    }
    play(name, e = {}) {
      if (!this.ctx) return;
      switch (name) {
        case 'eat': { // 张口一咬：“咔”牙齿咬断 → “嚓”合嘴压碎。干声、无尾音，每口随机
          if (this.biteBuf) { this.bite(e); break; }
          const rel = e.rel || 0, rnd = (a, b) => a + Math.random() * (b - a);
          const tune = [1.18, 1, 0.84][rel] * rnd(0.92, 1.08) * (1 + Math.min(e.chain || 1, 30) / 200);
          // 一粒碎裂：窄带短噪声，听起来像脆壳断开，而不是沙沙声
          const crack = (delay, f, gain, len) => this.noise(f * tune, f * tune * 0.72, len, { delay, gain, attack: 0.0006, q: rnd(2.2, 4.5) });
          // 咔
          this.noise(3600 * tune, 2400 * tune, 0.009, { gain: 0.8, attack: 0.0004, q: 0.7 });
          crack(0, 1500, 1.5, 0.026); crack(0.003, 2500, 1.1, 0.018);
          this.tone(240 * tune, 120 * tune, 0.03, { type: 'triangle', gain: 0.22 + rel * 0.08, attack: 0.001 });
          // 嚓
          const start = 0.034 + rel * 0.006, n = 5 + rel * 2;
          let at = start;
          for (let k = 0; k < n; k++) {
            crack(at, rnd(1100, 3300), rnd(1.5, 2.5) * (1 - (k / n) * 0.55), rnd(0.009, 0.02));
            at += rnd(0.005, 0.013);
          }
          this.noise(4200 * tune, 3000 * tune, 0.012, { delay: start, gain: 0.6, attack: 0.0006, q: 0.8 });
          break;
        }
        case 'mult': [0, 4, 7].forEach((n, i) => this.tone(hz(72 + n + (e.mult || 2) * 2), hz(72 + n + (e.mult || 2) * 2), 0.16, { type: 'triangle', gain: 0.18, delay: i * 0.045 })); break;
        case 'tier': [0, 5, 7, 12, 17].forEach((n, i) => this.tone(hz(60 + n), hz(60 + n), 0.34, { type: 'triangle', gain: 0.26, delay: i * 0.065 })); this.noise(300, 2600, 0.45, { gain: 0.16, attack: 0.2 }); break;
        case 'dash': this.noise(420, 2400, 0.2, { gain: 0.26, attack: 0.02, q: 0.8 }); break;
        case 'inhale': this.noise(500, 1500, 0.34, { gain: 0.18, attack: 0.1, q: 2 }); break;
        case 'alert': this.tone(196, 185, 0.13, { type: 'square', gain: 0.07 }); this.tone(277, 262, 0.17, { type: 'square', gain: 0.07, delay: 0.12 }); break;
        case 'lunge': this.noise(180, 620, 0.28, { gain: 0.26, q: 0.7, attack: 0.04 }); break;
        case 'death': this.noise(1500, 200, 0.16, { gain: 0.55 }); this.tone(330, 60, 0.6, { type: 'triangle', gain: 0.4 }); break;
        case 'sting': for (let i = 0; i < 5; i++) this.tone(900 - i * 90, 420, 0.05, { type: 'sawtooth', gain: 0.12, delay: i * 0.045 }); break;
        case 'power': [0, 7, 12].forEach((n, i) => this.tone(hz(76 + n), hz(76 + n), 0.22, { gain: 0.2, delay: i * 0.06 })); break;
        case 'shield': this.noise(3200, 900, 0.2, { gain: 0.36 }); this.tone(520, 200, 0.22, { type: 'triangle', gain: 0.28 }); break;
        case 'tide': this.noise(160, 900, 1.5, { gain: 0.3, attack: 0.9, q: 0.6, type: 'lowpass' }); break;
        case 'win': [0, 4, 7, 9, 12, 16].forEach((n, i) => this.tone(hz(64 + n), hz(64 + n), 0.5, { type: 'triangle', gain: 0.24, delay: i * 0.1 })); break;
        case 'lost': [7, 5, 3, 0].forEach((n, i) => this.tone(hz(52 + n), hz(51 + n), 0.5, { type: 'triangle', gain: 0.26, delay: i * 0.18 })); break;
        case 'click': this.tone(620, 420, 0.05, { type: 'triangle', gain: 0.18 }); break;
      }
    }
    start(zone, seed) {
      const z = ZONE[zone], r = GT.rng(seed * 31 + 7); let k = 2;
      const phrase = () => Array.from({ length: 16 }, (_, i) => { if (r() > (i % 4 === 0 ? 0.85 : 0.46)) return null; k = Math.max(0, Math.min(9, k + Math.floor(r() * 5) - 2)); return k; });
      const a = phrase(), b = phrase();
      this.song = { z, bars: [a, a, b, a], bass: [0, 0, 3, 2], step: 0, next: 0 };
    }
    stop() { this.song = null; }
    tick() {
      const s = this.song, c = this.ctx; if (!s || !c || c.state !== 'running') return;
      if (s.next < c.currentTime) s.next = c.currentTime + 0.06;
      const len = 60 / s.z.bpm / 4, note = (d) => s.z.root + s.z.scale[d % 5] + 12 * Math.floor(d / 5);
      while (s.next < c.currentTime + 0.16) {
        const i = s.step % 16, bar = Math.floor(s.step / 16) % 4, t = s.next + (i % 2 ? len * 0.14 : 0), n = s.bars[bar][i], out = this.mus;
        if (n !== null) { const f = hz(note(n) + 12); this.tone(f, f, 0.5, { at: t, gain: 0.34, out }); this.tone(f * 3.01, f * 3, 0.1, { at: t, gain: 0.08, out }); if (this.heat >= 3) this.tone(f * 2, f * 2, 0.22, { at: t + len, gain: 0.12, out }); }
        if (i % 8 === 0 || i === 6) { const f = hz(note(s.bass[bar]) - 24); this.tone(f, f, 0.42, { at: t, gain: 0.55, type: 'triangle', out }); }
        if (i === 0) for (const d of [0, 2, 4]) { const f = hz(note(s.bass[bar] + d)); this.tone(f, f, len * 15, { at: t, gain: 0.07, attack: len * 5, type: 'triangle', out }); }
        if (this.heat >= 2 && i % 2 === 0) this.noise(6200, 5200, 0.04, { at: t, gain: i % 4 ? 0.1 : 0.2, out });
        if (this.heat >= 4 && i % 4 === 0) this.tone(120, 48, 0.12, { at: t, gain: 0.6, out });
        s.next += len; s.step++;
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
