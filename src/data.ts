export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const damp = (a: number, b: number, k: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-dt * k))
export const wrap = (x: number, n: number) => ((x % n) + n) % n
export const angle = (x: number) => wrap(x + Math.PI, Math.PI * 2) - Math.PI
export function rng(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function clock(v: number) {
  const ms = Math.round(v * 1000)
  return (
    [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export const paints = [
  '#ff4517',
  '#f2f5fa',
  '#14a5d8',
  '#ffe137',
  '#58dcb8',
  '#886bff',
  '#222938',
  '#ca143f',
  '#ebb554',
]
export const tires = ['街道', '排水', '雪地', '全地形', '拉力']
export const views = ['驾驶舱', '引擎盖', '近追尾', '远追尾', '赛道镜头']
export const weather = ['晴天', '小雨', '薄雾', '降雪', '阵风', '暴雨', '阴天', '雨后湿地', '大雾']
export const hours = ['清晨', '午后', '黄昏', '夜间']
export const MODE_FREE = 4
export const MODE_KING = 5
export const MODE_ACADEMY = 6
// 0–6 are persisted by existing saves. Academy keeps its dedicated entry.
export const MODE_KNOCKOUT = 7
export const MODE_CLOCK = 8
export const MODE_DRIFT = 9
export const MODE_ESCAPE = 10
export const MODE_STUNT = 11
export const MODE_ITEMS = 12
export const MODE_DUEL = 13
export const MODE_STORM = 14
export const MODE_CARGO = 15
export const MODE_LEAGUE = 16
export const stormInterval = 45
export const modes = [
  '计时挑战',
  '地形拉力',
  '分岔巡回',
  '能量耐力',
  '自由探索',
  '王者追击赛',
  '驾驶学院',
  '末位淘汰赛',
  '极限续时赛',
  '漂移大师',
  '极速逃亡',
  '特技挑战',
  '道具争夺赛',
  '宿敌对决',
  '极端天气生存',
  '极限运输',
  '五境冠军联赛',
]
export const raceModes = modes.map((_, id) => id).filter(id => id !== MODE_ACADEMY && id !== MODE_LEAGUE)
export const difficulty = ['新手', '标准', '专业']
export const cars = [
  {
    name: 'Aster S1',
    kind: '均衡轿跑',
    drive: 'RWD',
    mass: 1320,
    tq: 338,
    hp: 310,
    red: 7400,
    bias: 0.52,
    wb: 2.66,
    cg: 0.48,
    travel: 0.16,
    final: 3.8,
    len: 4.48,
    width: 1.92,
    roof: 1.32,
    paint: 0,
    tire: 0,
    xp: 0,
    stats: [85, 77, 84, 70, 52],
  },
  {
    name: 'Boreal R4',
    kind: '拉力掀背',
    drive: 'AWD',
    mass: 1400,
    tq: 413,
    hp: 342,
    red: 6900,
    bias: 0.57,
    wb: 2.52,
    cg: 0.57,
    travel: 0.23,
    final: 4.45,
    len: 4.08,
    width: 1.86,
    roof: 1.5,
    paint: 2,
    tire: 4,
    xp: 0,
    stats: [72, 91, 75, 82, 87],
  },
  {
    name: 'Dune T6',
    kind: '越野皮卡',
    drive: 'AWD',
    mass: 2030,
    tq: 537,
    hp: 358,
    red: 5750,
    bias: 0.58,
    wb: 3.06,
    cg: 0.71,
    travel: 0.32,
    final: 4.16,
    len: 5.18,
    width: 2.06,
    roof: 1.82,
    paint: 3,
    tire: 3,
    xp: 180,
    stats: [64, 69, 53, 74, 99],
  },
  {
    name: 'Vela F2',
    kind: '轻量掀背',
    drive: 'FWD',
    mass: 1010,
    tq: 245,
    hp: 225,
    red: 7800,
    bias: 0.61,
    wb: 2.41,
    cg: 0.49,
    travel: 0.155,
    final: 4.18,
    len: 3.97,
    width: 1.76,
    roof: 1.43,
    paint: 4,
    tire: 0,
    xp: 360,
    stats: [77, 73, 96, 78, 53],
  },
  {
    name: 'Lumen E1',
    kind: '纯电旅行车',
    drive: 'AWD',
    mass: 1775,
    tq: 569,
    hp: 409,
    red: 16100,
    bias: 0.48,
    wb: 2.9,
    cg: 0.36,
    travel: 0.18,
    final: 1,
    len: 4.88,
    width: 1.99,
    roof: 1.49,
    paint: 1,
    tire: 1,
    xp: 650,
    stats: [88, 98, 81, 95, 57],
  },
  {
    name: 'Nova C8',
    kind: '经典跑车',
    drive: 'RWD',
    mass: 1110,
    tq: 352,
    hp: 327,
    red: 8150,
    bias: 0.45,
    wb: 2.49,
    cg: 0.43,
    travel: 0.135,
    final: 3.98,
    len: 4.32,
    width: 1.86,
    roof: 1.24,
    paint: 7,
    tire: 0,
    xp: 930,
    stats: [96, 84, 91, 64, 41],
  },
]
export type Car = (typeof cars)[number]
export function defaultTune(c: Car) {
  return {
    tire: c.tire,
    height: 0,
    spring: 50,
    damping: 50,
    brake: 60,
    ratio: 100,
    aero: 45,
    abs: 2,
    tcs: 2,
    esc: 2,
    paint: c.paint,
    sticker: 0,
    rim: 0,
    light: 0,
  }
}
export type Tune = ReturnType<typeof defaultTune>
export const maps = [
  {
    name: '潮汐海岸',
    tag: 'TIDAL COAST',
    weathers: [0, 1, 2, 6, 5, 7, 8],
    hour: 1,
    desc: '沿海岬爬坡，可下潜 8 米穿越海湾。',
    width: 7,
    points: [
      [0, 0],
      [0, -135],
      [58, -226],
      [191, -246],
      [314, -199],
      [337, -102],
      [242, 3],
      [274, 104],
      [188, 206],
      [68, 198],
      [0, 120],
    ],
  },
  {
    name: '霜岭雪原',
    tag: 'FROST RIDGE',
    weathers: [3, 0, 2, 6, 1, 5, 7, 8],
    hour: 2,
    desc: '冰湖上方是高架，出湖后当心黑冰。',
    width: 7,
    points: [
      [0, 0],
      [0, -150],
      [84, -229],
      [226, -248],
      [314, -199],
      [290, -146],
      [112, -138],
      [78, -93],
      [121, -47],
      [277, -37],
      [334, 45],
      [245, 134],
      [108, 176],
      [0, 116],
    ],
  },
  {
    name: '赤岩峡谷',
    tag: 'EMBER RIFT',
    weathers: [4, 0, 2, 6, 1, 5, 7, 8],
    hour: 2,
    desc: '从盐碱湖底上岸，留心赤岩坡后的横风。',
    width: 7.6,
    points: [
      [0, 0],
      [0, -115],
      [82, -161],
      [187, -227],
      [294, -180],
      [354, -66],
      [286, 32],
      [166, 22],
      [131, 88],
      [171, 216],
      [92, 266],
      [0, 165],
    ],
  },
  {
    name: '雨林山道',
    tag: 'CANOPY RUN',
    weathers: [1, 5, 2, 0, 6, 7, 8],
    hour: 0,
    desc: '沿峡谷潜入林间湖泊，上坡留心湿滑的木桥。',
    width: 6.8,
    points: [
      [0, 0],
      [0, -133],
      [72, -210],
      [173, -176],
      [255, -237],
      [348, -171],
      [333, -49],
      [234, 16],
      [214, 125],
      [108, 203],
      [0, 163],
    ],
  },
  {
    name: '镜湖盐原',
    tag: 'MIRROR SALT',
    weathers: [0, 2, 4, 6, 1, 5, 7, 8],
    hour: 3,
    desc: '沿青色灯带潜至湖下 9 米，出水后进入盐壳长弯。',
    width: 9,
    points: [
      [0, 0],
      [0, -211],
      [151, -318],
      [379, -273],
      [461, -109],
      [386, 64],
      [315, 228],
      [146, 275],
      [0, 201],
    ],
  },
]
export const routes = ['正向', '反向']
export const descriptions = [
  '单圈冲刺，挑战分段与个人最佳幽灵。',
  '点到点混合赛段，按路书适应天气变化。',
  '两圈竞速，每圈可重新选择潜航道或高架。',
  '三圈有限能源，跟车节能，注意剩余续航。',
  '没有计时压力，发现三处观景点，开启摄影模式。',
  '两圈王者竞逐，第一名会成为全场追击目标。',
  '三段练习，依次掌握刹车、过弯和路面变化。',
  '4 车同场，第 30、55、80 秒淘汰末位。坚持到最后夺冠。',
  '起步 30 秒。过门 +8 秒，水底 +12、高架 +10，捷径 +5、稳落 +3。每圈奖励递减 20%。',
  '单圈积分。时速 ≥25 km/h，侧滑 7°–55°，反向漂移提倍率，2.5 秒后入账。碰撞或失控断连。',
  '甩开三辆追击车 90 米并保持 5 秒，或撑到终点。近距离受困会累积围堵值。',
  '飞跃稳落、漂移和贴身超车串成连击。2.5 秒后入账，撞击或失控会丢掉当前连击。',
  '两圈竞速。补给门左侧护盾、中间干扰、右侧超级氮气。只能携带一件，尽快使用。',
  '1 对 1，三局两胜。每局一圈，先过线者胜。对手逐局切换过弯、直线和全能策略。',
  `每 ${stormInterval} 秒风暴升级。车况持续下降，碰撞扣 12%，重置扣 5%。行驶至少 100 米，按距离排名。`,
  '限时交付，按货物完好度排名。急转、颠簸、重碰、跳台落地都会损坏货物，重置扣 5%。',
  '征战五站，累计积分争夺年度冠军。',
]
export const lessons = ['精准制动', '循线过弯', '路面过渡']
export const goals = [
  '加速至 55 km/h，在 85–123 m 标记区停稳。',
  '通过首个弯道，保持在路面内，避免碰墙。',
  '驶过浅水，保持车头稳定，出水时速度至少 30 km/h。',
]
export const parts = [0, 0, 110, 180, 0]
export const championshipPaint = 8
export const liveryXP = [0, 0, 0, 90, 180, 310, 420, 600, Infinity]
export const actions = {
  gas: '加速',
  brake: '制动 / 倒车',
  left: '左转',
  right: '右转',
  hand: '手刹',
  cam: '切换镜头',
  reset: '重置车辆',
  tele: '遥测',
  flow: '行云节奏',
  nitro: '氮气加速',
  service: '轮胎策略',
  item: '使用道具',
  pause: '暂停',
  photo: '摄影',
  up: '升挡',
  down: '降挡',
  manual: '自动 / 手动',
}
export type Action = keyof typeof actions
export const defaults = {
  gas: 'KeyW',
  brake: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  hand: 'Space',
  cam: 'KeyC',
  reset: 'KeyR',
  tele: 'KeyT',
  flow: 'KeyQ',
  nitro: 'ShiftLeft',
  service: 'KeyF',
  item: 'KeyB',
  pause: 'Escape',
  photo: 'KeyP',
  up: 'KeyE',
  down: 'KeyZ',
  manual: 'KeyM',
}
export const settings = {
  quality: 1,
  adaptive: true,
  cues: false,
  captions: false,
  volume: 45,
  brightness: 100,
  cockpit: 65,
  chase: 65,
  shake: 35,
  sensitivity: 115,
  motion: 0,
  colors: false,
  scale: 100,
  reduce: false,
  rhythm: true,
  ghost: true,
  demo: false,
  view: 2,
  manual: false,
  mute: false,
  keys: { ...defaults },
}
export type Settings = typeof settings
