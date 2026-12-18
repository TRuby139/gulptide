/* 吞潮 GULPTIDE —— 所有可调数值都在这里。长度是“世界单位”，时间是秒。 */
(function (root) {
  'use strict';
  const GT = (root.GT = root.GT || {});

  GT.WORLD = { w: 2400, h: 1350 };

  // ---------- 手感 ----------
  GT.FEEL = {
    step: 1 / 120,
    worldPace: 1, // 其他鱼和潮汐的总速度倍率
    // 弹簧-阻尼：omega 越小鱼越“重”，zeta < 1 会略微冲过鼠标再荡回来
    omega: [4.6, 4.3, 4.0, 3.7, 3.4],
    zeta: 0.74,
    maxSpeed: [480, 500, 520, 540, 560],
    maxAccel: 2900,
    coastDrag: 1.5, // 麻痹时只剩水阻
    dashImpulse: 600, dashTime: 0.28, dashMaxSpeed: 1040, dashCost: 34, dashCooldown: 0.42,
    inhaleCost: 46, inhaleRange: [210, 260, 320, 390, 470], inhaleHalfAngle: 0.62, inhalePull: 1500,
    breathMax: 100, breathRegen: 24,
    turnTime: 0.17, // 左右翻身时间
    hitstopBase: 0.004, hitstopPerRel: 0.009, // 猎物越接近自己体型，顿帧越长（rel 0/1/2）
    comboWindow: 1.45, comboSteps: [0, 6, 16, 30, 48, 70], // 连吃数 → ×1..×6
    respawnDelay: 1.25, invulnerable: 2.4, deathGrowthLoss: 0.25
  };

  // ---------- 判定 ----------
  // 贴图 = 100%。受击框明显更小，自己的嘴略大，敌人的嘴略小：擦边时偏向玩家。
  GT.HIT = {
    hurtLen: 0.62, hurtHeight: 0.48,     // 玩家受击胶囊：只有身体中心一块怕咬
    preyLen: 1, preyHeight: 0.95,        // 猎物被吃胶囊：几乎等于贴图
    eatX: [0.44, 0.2, -0.06], eatR: 0.5, eatMin: 21, // 玩家吃的范围：嘴到前半身三个圆，半径占身高比例，另有最小半径
    magnetRange: 0.85, magnetPad: 34, magnetPull: 1500, // 嘴前方自动吸附：范围 = 体长 × 0.85 + 34
    mouthX: 0.38,                        // 嘴中心：从身体中心向前，占体长比例
    playerMouth: 0.36, enemyMouth: 0.22, // 嘴半径，占身高比例
    hazard: 0.8                          // 水母、刺球判定半径占贴图比例
  };

  // 第 5 阶段只在“最后还有吃不了的鱼”的关卡出现：长到比铁犁鲨还大
  GT.PLAYER = { L: [72, 112, 162, 238, 430], aspect: 0.56, viewH: [690, 790, 920, 1080, 1350] };

  // rank：玩家体型阶段 tier >= rank 才能吃它
  const one = [1, 1];
  GT.SPECIES = {
    rice:    { name: '米粒鱼',   rank: 1, L: 43,  H: 21,  speed: 92,  growth: 1,   score: 10,  ai: 'school', group: [6, 10] },
    shrimp:  { name: '灯芯虾',   rank: 1, L: 49,  H: 23,  speed: 60,  growth: 1.4, score: 15,  ai: 'dart',   group: [2, 4] },
    coin:    { name: '铜钱鱼',   rank: 2, L: 90,  H: 66,  speed: 88,  growth: 2.6, score: 30,  ai: 'shy',    group: [1, 3] },
    ribbon:  { name: '飘带鳗',   rank: 2, L: 98,  H: 25,  speed: 128, growth: 3,   score: 35,  ai: 'shy',    group: one },
    box:     { name: '方灯鲀',   rank: 3, L: 130, H: 96,  speed: 62,  growth: 5.5, score: 70,  ai: 'cruise', group: one },
    scissor: { name: '剪尾鱼',   rank: 3, L: 142, H: 60,  speed: 150, growth: 6,   score: 80,  ai: 'shy',    group: [1, 2],
               chase: { sight: 270, windup: 0.5, time: 1.0, speed: 290, rest: 3.4 } },
    grouper: { name: '墨斑石斑', rank: 4, L: 206, H: 120, speed: 78,  growth: 10,  score: 220, ai: 'hunter', group: one,
               chase: { sight: 390, windup: 0.45, time: 1.7, speed: 300, rest: 3.0 } },
    needle:  { name: '梭影',     rank: 4, L: 222, H: 56,  speed: 118, growth: 11,  score: 250, ai: 'lancer', group: one,
               chase: { sight: 560, windup: 0.62, time: 0.62, speed: 900, rest: 3.6 } },
    maw:     { name: '提灯巨口', rank: 5, L: 330, H: 214, speed: 58,  growth: 20,  score: 450,   ai: 'hunter', group: one,
               chase: { sight: 430, windup: 0.55, time: 1.9, speed: 265, rest: 3.6 } },
    plough:  { name: '铁犁鲨',   rank: 5, L: 400, H: 150, speed: 132, growth: 24,  score: 550,   ai: 'hunter', group: one,
               chase: { sight: 520, windup: 0.5, time: 1.5, speed: 400, rest: 4.2 } }
  };

  GT.HAZARDS = {
    jelly:  { name: '伞灯水母', r: 44, stun: 0.95 },
    urchin: { name: '刺球',     r: 38, stun: 0.25, growthLoss: 0.10 }
  };

  GT.POWER = {
    pearl: { name: '珍珠',     r: 26, weight: 5 },
    shell: { name: '护壳',     r: 26, weight: 3 },
    rush:  { name: '急流',     r: 26, weight: 3, time: 7 },
    heart: { name: '多一条命', r: 26, weight: 1 }
  };

  GT.ZONES = { shoal: '浅湾', kelp: '藻林', arch: '石拱', abyss: '夜渊' };

  // goals：各体型阶段的累计成长值；长度 = 该关体型阶段数，达到最后一个即过关
  // 最后一个阶段总能吃下本关所有鱼（测试会检查）；为此多加的那个阶段很短，只用来痛快吃一轮
  // tide：周期潮汐 { v 推力速度, every 间隔, last 持续 }；pace 全体鱼速；bold 猎手视野倍率；dark 黑暗程度
  GT.LEVELS = [
    { name: '初潮', zone: 'shoal', goals: [24, 86, 180], par: 70, pace: 0.85, bold: 0.7,
      pop: { rice: 32, coin: 8, box: 2 } },
    { name: '碎金滩', zone: 'shoal', goals: [28, 100, 215], par: 80, pace: 0.92, bold: 0.8,
      pop: { rice: 30, shrimp: 8, coin: 9, box: 3, scissor: 1 } },
    { name: '回流口', zone: 'shoal', goals: [30, 108, 240, 315], par: 105, pace: 0.95, bold: 0.85, tide: { v: 130, every: 15, last: 4 },
      pop: { rice: 30, shrimp: 8, coin: 8, ribbon: 2, box: 3, grouper: 1 } },
    { name: '绿幕', zone: 'kelp', goals: [32, 115, 255, 330], par: 110, pace: 1.0, bold: 0.9,
      pop: { rice: 30, shrimp: 10, coin: 8, ribbon: 3, box: 3, scissor: 2, grouper: 1 } },
    { name: '水母灯会', zone: 'kelp', goals: [32, 118, 265, 340], par: 120, pace: 1.0, bold: 0.9, hazards: { jelly: 5 },
      pop: { rice: 30, shrimp: 11, coin: 9, ribbon: 2, scissor: 3, grouper: 1 } },
    { name: '剪影林', zone: 'kelp', goals: [33, 122, 275, 350], par: 120, pace: 1.04, bold: 0.95, hazards: { jelly: 3 },
      pop: { rice: 28, shrimp: 10, coin: 8, ribbon: 3, scissor: 3, box: 2, needle: 2 } },
    { name: '拱门阵', zone: 'arch', goals: [28, 100, 235, 420], par: 125, pace: 1.04, bold: 1.0,
      pop: { rice: 28, shrimp: 8, coin: 8, ribbon: 3, box: 4, scissor: 2, grouper: 3 } },
    { name: '刺球坡', zone: 'arch', goals: [26, 92, 212, 375], par: 135, pace: 1.06, bold: 1.0, hazards: { urchin: 5 },
      pop: { rice: 28, shrimp: 8, coin: 9, box: 3, scissor: 3, grouper: 2, needle: 1 } },
    { name: '双向潮', zone: 'arch', goals: [26, 92, 212, 375, 500], par: 150, pace: 1.08, bold: 0.85, hazards: { urchin: 3 }, tide: { v: 190, every: 11, last: 4.5 },
      pop: { rice: 28, shrimp: 10, coin: 8, ribbon: 3, box: 3, scissor: 3, grouper: 2, needle: 1, plough: 1 } },
    { name: '熄灯线', zone: 'abyss', goals: [28, 98, 230, 415, 540], par: 155, pace: 1.08, bold: 1.05, dark: 0.5,
      pop: { rice: 27, shrimp: 14, coin: 8, ribbon: 3, box: 3, scissor: 3, grouper: 3, maw: 1 } },
    { name: '灯下黑', zone: 'abyss', goals: [28, 98, 230, 415, 540], par: 165, pace: 1.08, bold: 0.9, dark: 0.6, hazards: { jelly: 4 },
      pop: { rice: 27, shrimp: 14, coin: 8, ribbon: 4, box: 3, scissor: 3, grouper: 2, needle: 1, maw: 1 } },
    { name: '大吞潮', zone: 'abyss', goals: [26, 90, 205, 360, 485], par: 160, pace: 1.04, bold: 0.85, dark: 0.5, hazards: { jelly: 2, urchin: 1 }, tide: { v: 185, every: 13, last: 5 },
      pop: { rice: 27, shrimp: 14, coin: 9, ribbon: 3, box: 3, scissor: 2, grouper: 2, needle: 1, maw: 1, plough: 1 } }
  ];
  GT.LIVES = 3;
  GT.FREE_DEATHS = 1; // 死这么多次以内不扣星
})(typeof window !== 'undefined' ? window : globalThis);
