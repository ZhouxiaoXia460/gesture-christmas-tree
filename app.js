/* ============================================================
   手势魔法圣诞树 · Gesture Christmas Magic
   - Canvas 2D 渲染：夜空 / 极光 / 圣诞树生长(约5.2s) / 灯串 / 雪花 / 倒影
   - MediaPipe HandLandmarker 手势：捏合抓照片、剪刀手换主题、握拳烟花、张手掌礼物
   - 右下角摄像头预览：红色骨架线描绘手部（含手背捕获区域）
   ============================================================ */
(function () {
'use strict';

/* ---------------- 小工具 ---------------- */
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c = 1.9, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgb2hue(c) {
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return 0;
  const d = mx - mn; let h;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}
function hsl2rgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
function rgb2hsl(c) {
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return [rgb2hue(c), s * 100, l * 100];
}
const rgbCss = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
function hueLerp(a, b, t) { const d = ((b - a + 540) % 360) - 180; return (a + d * t + 360) % 360; }
const mixRGB = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function partialPoly(pts, frac) {
  if (frac >= 1) return pts;
  if (frac <= 0) return [pts[0]];
  let total = 0; const seg = [];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    seg.push(d); total += d;
  }
  const target = total * frac; let acc = 0;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (acc + seg[i - 1] >= target) {
      const t = seg[i - 1] > 0 ? (target - acc) / seg[i - 1] : 0;
      out.push({ x: lerp(pts[i - 1].x, pts[i].x, t), y: lerp(pts[i - 1].y, pts[i].y, t) });
      break;
    }
    acc += seg[i - 1]; out.push(pts[i]);
  }
  return out;
}

/* ---------------- DOM ---------------- */
const stage = $('#stage'), ctx = stage.getContext('2d');
const videoEl = $('#cam'), camOv = $('#camOverlay'), oc = camOv.getContext('2d');
const startOverlay = $('#startOverlay'), startBtn = $('#startBtn');
const titleEl = $('#title');
const stText = $('#stText'), stFps = $('#stFps'), stDot = $('#stDot');
const camStatus = $('#camStatus'), camPts = $('#camPts'), camCard = $('#camCard');
const trayEl = $('#tray'), trayItemsEl = $('#trayItems'), trayEmptyEl = $('#trayEmpty');
const fileInput = $('#fileInput');
const themeNameEl = $('#themeName');
const toastsEl = $('#toasts');

/* ---------------- 主题 ---------------- */
const THEMES = [
  { name: '经典红金', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#b0413e', '#d4a24e', '#7f5539', '#5c6b57'] },
  { name: '冬夜静谧', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#8f5d3b', '#5c6b57', '#b0413e', '#d4a24e'] },
  { name: '炉火暖冬', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#a34a2a', '#d4a24e', '#6d4c33', '#b0413e'] },
  { name: '雪夜松林', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#5c6b57', '#d4a24e', '#b0413e', '#8f5d3b'] },
  { name: '鎏金之夜', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#d4a24e', '#7f5539', '#b0413e', '#5c6b57'] },
  { name: '星辉银白', lights: [[44, 92], [40, 88], [48, 85], [38, 90], [50, 80], [42, 95]], baubles: ['#b0413e', '#c9c9d4', '#d4a24e', '#a63d40', '#e8e6e1', '#c2872b'], sky: ['#000000', '#000000', '#030303'], aurora: [44, 42, 46], star: '#fff4d6', garland: '#e3b552', gifts: ['#c9c9d4', '#b0413e', '#d4a24e', '#8f5d3b'] }
];
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
THEMES.forEach((t) => {
  t.skyRGB = t.sky.map(hex2rgb);
  t.starRGB = hex2rgb(t.star);
  t.garlandRGB = hex2rgb(t.garland);
  t.baubRGB = (t.baubles || []).map(hex2rgb);
  t.giftRGB = (t.gifts || []).map(hex2rgb);
  t.starHue = rgb2hue(t.starRGB);
});
let themeIdx = 0;

/* ---------------- 全局状态 ---------------- */
let W = 0, H = 0, dpr = 1;
let groundY = 0, cx = 0, treeTopY = 0, treeBottomY = 0, treeH = 0, maxR = 0;
let time = 0, lastFrame = performance.now();
let started = false, buildT0 = -1, buildDone = false, titleShown = false;
const BUILD_MS = 6800; /* 缓慢匀速的汇聚节奏 */
let flashA = 0;
let lowFX = false, fpsAvg = 60, fpsShown = 60, fpsAcc = 0, fpsCnt2 = 0, fpsT0 = performance.now(), slowCnt = 0;
let wind = 0;

let skyCur = THEMES[0].skyRGB.map((c) => c.slice());
let starCur = THEMES[0].starRGB.slice();
let garlandCur = THEMES[0].garlandRGB.slice();
let auroraCur = THEMES[0].aurora.slice();
let starHueCur = THEMES[0].starHue;

let starsSky = [], flakes = [];
let trunkPath = null, barkPath = null, conePath = null;
/* 3D 粒子树 */
let yaw = 0, yawVel = 0, bendCur = 0, handYawTarget = 0, handYawCur = 0, dragRef = null, lastInteract = -9;
let foliageP = [], lightP = [], garlandStrands = [], dustP = [], starP = [], baubles3 = [];
const drawPool = [], drawOrder = [];
/* ===== 绿叶离散粒子层参数（近乎隐形的暗底衬托，集中在此微调） ===== */
const LEAF_N = 480;                                    /* 极少量稀疏绿叶，只留暗底呼吸感 */
const LEAF_COLORS = ['#1f2a24', '#243529', '#2c4033']; /* 低饱和灰绿/暗橄榄/墨灰绿 */
const LEAF_A = [0.08, 0.2];                            /* 全局透明度 0.08-0.2：边缘偏上、内部偏下 */
const LEAF_D = [1.0, 2.0];                             /* 粒子直径范围 px（均匀小点，不放大） */
const LEAF_MIN_GAP = 8;                                /* 粒子间最小世界距离 px（间距拉大） */
const LEAF_EDGE_BIAS = 0.6;                            /* 边缘略多于内部，整体弱到几乎不可察 */
const FOLIAGE_N = LEAF_N, LIGHT_N = 420, GARLAND_PTS = 30, DUST_N = 150, STAR_N = 60, BAUBLE_N = 6;
/* ===== 树面精致化参数（灯珠三层光 / 相框细金边 / 顶星双层光晕，集中微调） ===== */
const BEAD_D = 2.7;          /* 灯珠基准直径 px（透视后约 2~3px，大小统一无随机差） */
const BEAD_HALO = 3.0;       /* 灯珠柔光晕直径倍率（光晕半径 = 1.5 × 灯珠直径） */
const BEAD_CORE = '#ffe6a6'; /* 灯芯亮金 */
const BEAD_MID = '#f5b942';  /* 中层暖金 */
const PHOTO_RING = 1.1;      /* 圆形相框细暖金边宽 px */
const STAR_GLOW_IN = 54;     /* 顶星内层亮白光晕直径 */
const STAR_GLOW_OUT = 112;   /* 顶星外层暖金光晕直径 */
/* 华丽度（粒子密度）：0 奇妙 / 1 华丽 / 2 奢华 */
const LUX_F = [0.55, 0.78, 1.0];
let luxUser = 2, luxAuto = 2, luxShown = -1;
let rings = [], noteIdx = 0, phaseIdx = -1, phaseTimer = 0;
const PHASES = [[0.02, '✦ 星 尘 汇 聚'], [0.30, '✦ 万 灯 初 上'], [0.52, '✦ 银 河 缎 带'], [0.68, '✦ 珍 宝 加 身'], [0.84, '✦ 巨 星 加 冕']];
function luxF() { return LUX_F[Math.min(luxUser, luxAuto)]; }
let pjYaw = 0, pjF = 1000, pjPivotY = 0, pjPivotUp = 0;

/* ============ 形态 / 炸裂 / 运镜 扩展状态 ============ */
const FORMS = [
  { id: 'tree', name: '圣诞树', tag: '🎄' },
  { id: 'wreath', name: '圣诞花环', tag: '🎅' },
  { id: 'heart', name: '漂浮爱心', tag: '💗' },
  { id: 'ring', name: '记忆星环', tag: '🪐' },
  { id: 'snow', name: '雪花星图', tag: '❄️' }
];
const FORM_PAL = { /* 各形态的粒子色相（主,副,辅）与混色强度 */
  wreath: { hues: [138, 45, 8], mix: 0.6 },
  heart: { hues: [348, 320, 45], mix: 0.85 },
  ring: { hues: [45, 200, 320], mix: 0.8 },
  snow: { hues: [205, 190, 225], mix: 0.9 }
};
let formIdx = 0, formFrom = 0, morphT0 = -9;
const MORPH_MS = 1900;
let treeVis = 1;                 /* 树专属装饰（树干/剪影/缎带/巨星）可见度 */
let burstPhase = 0;              /* 0 稳定 / 1 炸裂漂浮 / 2 磁吸归位 */
let burstT0 = -9, regatherT0 = -9, nextRingT = -9;
let shakeA = 0, shX = 0, shY = 0, camZoom = 1, camDx = 0, camDy = 0;
let frameTick = 0;
let pressCand = null;            /* 按压照片候选：轻点=回忆卡，按住拖动=摘下 */
let photoMgrOpen = false;        /* 回忆管理面板打开时，树上照片显示编号徽标 */
const debrisP = [];              /* 炸裂飞散的照片卡片 */
let camCardShown = false, buildDoneAt = 0;
const isMobile = (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) ||
  /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
let grainPats = null, grainIdx2 = 0;
/* 快速挥手检测 */
let lastLX = -1, lastLXT = 0, vxDir = 0, flipT = -9, flips = 0, lastFormT = -9, lastPalmT = -9;

let ornaments = [], gifts = [], rockets = [], sparks = [], trail = [], ghosts = [];
let burstFlags = { star: false };

const mouse = { x: innerWidth / 2, y: innerHeight * 0.45 };
const cursor = { x: mouse.x, y: mouse.y };
let handCursor = null, handSeenAt = -9, palmC = null;
let pinch = false, pinchSrc = 'none', handPinchOn = false;
let gClass = 'none', gFrames = 0, palmHold = 0;
let lastThemeT = -9, lastFistT = -9, lastGiftT = -9;

let trayItems = [], trayRects = [], trayElRect = null, carrying = null, lastHot = -1;

let camOK = false, landmarker = null, handsRaw = null, handsScreen = null;
let lastVT = -1, lastHandT = -9, activeIdx = 0;

const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

/* ---- 手部关键点平滑（One-Euro：静止强滤噪、快速移动低延迟） ---- */
function OneEuro(minCutoff, beta) {
  this.mc = minCutoff; this.beta = beta; this.dc = 1.0;
  this.xp = null; this.dxp = 0; this.tp = null;
}
OneEuro.prototype.f = function (x, tMs) {
  if (this.xp === null) { this.xp = x; this.tp = tMs; return x; }
  const dt = Math.max(0.004, (tMs - this.tp) / 1000);
  this.tp = tMs;
  const dx = (x - this.xp) / dt;
  const aD = 1 / (1 + (1 / (2 * Math.PI * this.dc)) / dt);
  this.dxp += aD * (dx - this.dxp);
  const cutoff = this.mc + this.beta * Math.abs(this.dxp);
  const a = 1 / (1 + (1 / (2 * Math.PI * cutoff)) / dt);
  const out = this.xp + a * (x - this.xp);
  this.xp = out;
  return out;
};
const lmFilters = new Map();   /* 每只手 × 每个关键点 × x/y 的滤波器组 */
let lastHandCount = 0, pnSmooth = -1;

/* ---------------- 发光贴图缓存 ---------------- */
const spriteCache = new Map();
function glowSprite(h, s) {
  const hh = ((Math.round(h / 6) * 6) % 360 + 360) % 360;
  const key = hh + '_' + Math.round(s / 20);
  let sp = spriteCache.get(key);
  if (sp) return sp;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)');
  rg.addColorStop(0.22, 'hsla(' + hh + ',' + Math.round(s) + '%,72%,0.9)');
  rg.addColorStop(0.5, 'hsla(' + hh + ',' + Math.round(s) + '%,55%,0.34)');
  rg.addColorStop(1, 'hsla(0,0%,0%,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  spriteCache.set(key, c);
  return c;
}

/* ---------------- 手绘肌理贴图（哑光磨砂 / 纸纹 / 松针湿点） ---------------- */
let mattePat = null, paperPat = null;
const leafSprCache = new Map();
function speckTile(alphaMax) {
  /* 细腻噪点瓦片：磨砂颗粒 / 纸张纤维 */
  const c = document.createElement('canvas');
  c.width = c.height = 72;
  const g = c.getContext('2d');
  for (let k = 0; k < 360; k++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (Math.random() * alphaMax).toFixed(3) + ')';
    g.fillRect(Math.random() * 72, Math.random() * 72, 1.3, 1.3);
  }
  return ctx.createPattern(c, 'repeat');
}
function leafSprite(h, s, l) {
  /* 松针湿点贴图：柔和渐变主体 + 手绘毛边 + 细笔触，替代光滑 CG 圆点 */
  const H = ((((h / 18) | 0) * 18) % 360 + 360) % 360;
  const S = Math.min(96, ((s / 24) | 0) * 24);
  const L = Math.max(6, ((l / 9) | 0) * 9);
  const key = H + '_' + S + '_' + L;
  let sp = leafSprCache.get(key);
  if (sp) return sp;
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d');
  const C = 24;
  const rg = g.createRadialGradient(C, C, 2, C, C, C * 0.78);
  rg.addColorStop(0, 'hsla(' + H + ',' + Math.min(96, S + 8) + '%,' + Math.min(72, L + 9) + '%,0.92)');
  rg.addColorStop(0.45, 'hsla(' + H + ',' + S + '%,' + L + '%,0.86)');
  rg.addColorStop(0.75, 'hsla(' + H + ',' + S + '%,' + Math.max(4, L - 5) + '%,0.48)');
  rg.addColorStop(1, 'hsla(' + H + ',' + S + '%,' + Math.max(3, L - 8) + '%,0)');
  g.fillStyle = rg;
  g.beginPath(); g.arc(C, C, C * 0.78, 0, TAU); g.fill();
  /* 手绘毛边：环绕的偏移湿点，明暗交替 */
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + k * 1.7;
    const rd = C * (0.4 + (k % 3) * 0.09);
    const x = C + Math.cos(a) * rd, y = C + Math.sin(a) * rd;
    const rg2 = g.createRadialGradient(x, y, 0, x, y, C * 0.3);
    rg2.addColorStop(0, 'hsla(' + H + ',' + S + '%,' + (L + (k % 2 ? 7 : -7)) + '%,0.45)');
    rg2.addColorStop(1, 'hsla(' + H + ',' + S + '%,' + L + '%,0)');
    g.fillStyle = rg2;
    g.beginPath(); g.arc(x, y, C * 0.3, 0, TAU); g.fill();
  }
  /* 松针细笔触 */
  g.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const a = Math.random() * TAU, r0 = Math.random() * C * 0.48;
    const len = C * (0.2 + Math.random() * 0.2);
    g.strokeStyle = 'hsla(' + H + ',' + S + '%,' + (L + (k % 2 ? 11 : -11)) + '%,0.32)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
    g.lineTo(C + Math.cos(a) * (r0 + len), C + Math.sin(a) * (r0 + len));
    g.stroke();
  }
  leafSprCache.set(key, c);
  return c;
}

/* ---------------- 尺寸与静态布局 ---------------- */
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  stage.width = Math.round(W * dpr); stage.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  groundY = H * 0.855;
  cx = W * 0.5;
  treeTopY = H * 0.13;
  treeBottomY = groundY - H * 0.05;
  treeH = treeBottomY - treeTopY;
  maxR = Math.min(W * 0.24, treeH * 0.46);
  vignetteGrad = null; skyGrad = null; skyKey = '';
  grainPats = null;
  shapeCache.clear();
  for (let pi = 0; pi < 5; pi++) { lastLocArr[pi] = null; prevLocArr[pi] = null; }
  buildStatic();
  layoutSky();
}
let lastW = 0, lastH = 0, lastDpr = 0, sizeChk = 0;
function checkSize() {
  if (innerWidth !== lastW || innerHeight !== lastH || Math.min(2, window.devicePixelRatio || 1) !== lastDpr) {
    lastW = innerWidth; lastH = innerHeight; lastDpr = Math.min(2, window.devicePixelRatio || 1);
    resize();
    if (trayItems.length) renderTray();
  }
}

function layoutSky() {
  /* 稀疏白星（30-50 颗，缓慢明暗 + 极慢漂移） */
  starsSky = [];
  for (let i = 0; i < 44; i++) {
    starsSky.push({ x: rand(0, W), y: rand(0, groundY * 0.7), r: rand(0.4, 1.1), ph: rand(0, TAU), sp: rand(0.25, 0.7), big: false });
  }
  /* 细雪（少量、缓慢、低存在感） */
  flakes = [];
  const n = lowFX ? 50 : 90;
  for (let i = 0; i < n; i++) {
    flakes.push({ x: rand(0, W), y: rand(0, H), vy: rand(8, 26), r: rand(0.6, 1.6), ph: rand(0, TAU), depth: rand(0.35, 1) });
  }
}

function coneR(u) { return maxR * Math.pow(1 - clamp(u, 0, 1), 0.95); }

function buildStatic() {
  const rng = mulberry32(20261225);
  /* 树干 */
  const tw = Math.max(10, maxR * 0.13);
  const trunkTop = treeBottomY - treeH * 0.045;
  trunkPath = new Path2D();
  trunkPath.moveTo(cx - tw * 0.5, trunkTop);
  trunkPath.lineTo(cx + tw * 0.5, trunkTop);
  trunkPath.lineTo(cx + tw * 0.95, groundY + 8);
  trunkPath.quadraticCurveTo(cx, groundY + 18, cx - tw * 0.95, groundY + 8);
  trunkPath.closePath();
  barkPath = new Path2D();
  barkPath.moveTo(cx - tw * 0.18, trunkTop + 6); barkPath.lineTo(cx - tw * 0.3, groundY);
  barkPath.moveTo(cx + tw * 0.16, trunkTop + 10); barkPath.lineTo(cx + tw * 0.26, groundY);
  /* 圆锥剪影（旋转对称，作粒子树体） */
  conePath = new Path2D();
  conePath.moveTo(cx - maxR * 0.99, treeBottomY + 2);
  conePath.quadraticCurveTo(cx - maxR * 0.60, treeBottomY - treeH * 0.44, cx, treeTopY - 4);
  conePath.quadraticCurveTo(cx + maxR * 0.60, treeBottomY - treeH * 0.44, cx + maxR * 0.99, treeBottomY + 2);
  conePath.closePath();
  buildParticles(rng);
}

function buildParticles(rng) {
  const cur = THEMES[themeIdx];
  shapeCache.clear();
  for (let pi = 0; pi < 5; pi++) { if (boffA[pi]) boffA[pi].fill(0); lastLocArr[pi] = null; prevLocArr[pi] = null; }
  /* 绿叶离散粒子层：纯圆点、带最小间隙（不粘连不重叠）、边缘略密内部略疏 */
  foliageP = [];
  let leafGuard = 0;
  while (foliageP.length < FOLIAGE_N && leafGuard < FOLIAGE_N * 80) {
    leafGuard++;
    const u = rng();
    const edge = rng() < LEAF_EDGE_BIAS;
    const q = edge ? 0.88 + rng() * 0.12 : 0.45 + rng() * 0.42;
    const phi = rng() * TAU;
    /* 世界坐标用于最小间距检测 */
    const r = coneR(u) * q;
    const wx = Math.sin(phi) * r, wz = Math.cos(phi) * r, wy = -u * treeH;
    let ok = true;
    for (let k = foliageP.length - 1; k >= 0; k--) {
      const P = foliageP[k];
      const dx = P.wx - wx, dy = P.wy - wy, dz = P.wz - wz;
      if (dx * dx + dy * dy + dz * dz < LEAF_MIN_GAP * LEAF_MIN_GAP) { ok = false; break; }
    }
    if (!ok) continue;
    const base = hex2rgb(LEAF_COLORS[foliageP.length % LEAF_COLORS.length]);
    const j = 1 + (rng() - 0.5) * 0.16; /* 轻微明度抖动，避免多色硬分界 */
    const hsl = rgb2hsl([base[0] * j, base[1] * j, base[2] * j]);
    const aMid = (LEAF_A[0] + LEAF_A[1]) / 2;
    foliageP.push({
      u, phi, q, wx, wy, wz,
      sz: (LEAF_D[0] + rng() * (LEAF_D[1] - LEAF_D[0])) / 2,
      a: edge ? aMid + rng() * (LEAF_A[1] - aMid)   /* 边缘取区间上半 */
              : LEAF_A[0] + rng() * (aMid - LEAF_A[0]), /* 内部取区间下半 */
      hs: hsl[0], ss: hsl[1], ll: hsl[2], fi: foliageP.length % 3,
      s1: rng(), s2: rng(),
      d: 0.06 + u * 0.42
    });
  }
  /* 灯串：双螺旋沿锥面排布，统一暖金，粒径 ≤4px，自下而上点亮 */
  lightP = [];
  for (let k = 0; k < LIGHT_N; k++) {
    const u = k / (LIGHT_N - 1);
    const h = 36 + rng() * 12, s = 86 + rng() * 9;
    const helix = rng() < 0.72;
    const phi = helix
      ? u * TAU * 5.2 + (k % 2) * Math.PI + (rng() - 0.5) * 0.3
      : rng() * TAU;
    lightP.push({
      u, phi, q: 0.9 + rng() * 0.1,
      sz: 1.5 + u * 0.9, ph: rng() * TAU,
      fs: 0.55 + rng() * 0.85, /* 每颗灯珠独立的闪烁频率（错位微闪） */
      ignite: 0.30 + 0.42 * u, d: 0.30 + 0.42 * u, popped: false,
      gem: rng() < 0.06,
      fi: k % 3, s1: rng(), s2: rng(),
      h, s, baseH: h, h0: h, s0: s, hT: h, sT: s, mix: 1, delay: 0, rainbow: false
    });
  }
  /* 缎带（3D 螺旋折线 × 4） */
  garlandStrands = [];
  for (let s = 0; s < 4; s++) {
    const pts = [];
    for (let j = 0; j < GARLAND_PTS; j++) {
      const u = j / (GARLAND_PTS - 1);
      pts.push({ u, phi: u * TAU * 1.35 + s * TAU / 4, d: 0.52 + u * 0.14 });
    }
    garlandStrands.push(pts);
  }
  /* 环绕星尘（统一暖金微尘） */
  dustP = [];
  for (let i = 0; i < DUST_N; i++) {
    dustP.push({
      u: rng() * 0.98, phi: rng() * TAU, q: 0.62 + rng() * 0.6,
      om: (0.05 + rng() * 0.14) * (rng() < 0.5 ? 1 : -1),
      sz: 1.0 + rng() * 1.2, ph: rng() * TAU,
      fi: i % 3, s1: rng(), s2: rng(),
      hue: 40 + rng() * 14, d: 0.3 + rng() * 0.5
    });
  }
  /* 顶部星群粒子（随树顶星最先点亮） */
  starP = [];
  for (let i = 0; i < STAR_N; i++) {
    const a = rng() * TAU, rr = Math.sqrt(rng()) * 16;
    starP.push({
      lx: Math.cos(a) * rr, lz: Math.sin(a) * rr * 0.6,
      ly: -treeH - 16 + (rng() - 0.5) * 26,
      hue: 44 + rng() * 10, sz: 1.1 + rng() * 1.7, ph: rng() * TAU, d: 0.05 + rng() * 0.1,
      s1: rng(), s2: rng()
    });
  }
  /* 装饰球 + 红蝴蝶结（低饱和红 / 银白 / 哑金）：数量减半，树顶下 / 中层 / 底层少量点缀，全程不抢照片 */
  baubles3 = [];
  let guard = 0;
  const bSlot = [0.24, 0.42, 0.60, 0.76, 0.52, 0.34];
  while (baubles3.length < BAUBLE_N && guard < 700) {
    guard++;
    const i = baubles3.length;
    const u = bSlot[i % bSlot.length] + (rng() - 0.5) * 0.08;
    const phi = rng() * TAU;
    let ok = true;
    for (const b of baubles3) {
      if (Math.abs(b.u - u) < 0.06 && Math.abs(((b.phi - phi + Math.PI * 3) % TAU) - Math.PI) < 0.6) { ok = false; break; }
    }
    if (!ok) continue;
    const c0 = cur.baubRGB[i % cur.baubRGB.length].slice();
    baubles3.push({
      u, phi, size: 6.5 + rng() * 3, idx: i,
      bow: i % 2 === 0, /* 约半数为红色蝴蝶结 */
      c: c0.slice(), c0: c0.slice(), tT: c0.slice(), rainbow: false, mix: 1, delay: 0,
      ph: rng() * TAU, at: 0.74 + 0.16 * (i / BAUBLE_N), popped: false, s1: rng(), s2: rng()
    });
  }
}

/* ---------------- 音效（WebAudio 合成，无外部素材） ---------------- */
let AC = null, master = null;
function initAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.2; master.connect(AC.destination);
    /* 浏览器自动播放策略：任何首次交互时恢复音频上下文 */
    const rs = () => { if (AC && AC.state === 'suspended') AC.resume(); };
    addEventListener('mousedown', rs); addEventListener('keydown', rs); addEventListener('touchstart', rs);
  } catch (e) { AC = null; }
}
function tone(f, dur, vol, when, type) {
  if (!AC) return;
  const t = AC.currentTime + (when || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}
function bell(f, d, v, when) {
  tone(f, (d || 1.2) * 0.9, 0.32 * (v || 1), when || 0);
  tone(f * 2.756, (d || 1.2) * 0.6, 0.09 * (v || 1), when || 0);
  tone(f * 1.5, (d || 1.2) * 0.4, 0.06 * (v || 1), when || 0);
}
function chime() { bell(660, 0.7, 0.8, 0); bell(880, 0.9, 0.7, 0.09); }
function noiseBuf(dur) {
  const n = (AC.sampleRate * dur) | 0;
  const b = AC.createBuffer(1, n, AC.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function boom(v, when) {
  if (!AC) return;
  const t = AC.currentTime + (when || 0);
  const src = AC.createBufferSource(); src.buffer = noiseBuf(0.5);
  const f = AC.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(120, t + 0.4);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.5 * (v || 1), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
  tone(90, 0.4, 0.25 * (v || 1), 0, 'sine');
}
function popSfx(v) {
  if (!AC) return;
  const t = AC.currentTime;
  const src = AC.createBufferSource(); src.buffer = noiseBuf(0.09);
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 2;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.2 * (v || 1), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
/* 炸裂：上升呼啸 + 低频爆点（boom 延迟半拍配合画面炸开） */
function riserSfx(v) {
  if (!AC) return;
  const t = AC.currentTime;
  const o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(160, t);
  o.frequency.exponentialRampToValueAtTime(820, t + 0.65);
  f.type = 'lowpass'; f.frequency.value = 1400;
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.15 * (v || 1), t + 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  o.connect(f); f.connect(g); g.connect(master);
  o.start(t); o.stop(t + 0.8);
  const src = AC.createBufferSource(); src.buffer = noiseBuf(0.72);
  const f2 = AC.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 1.2;
  f2.frequency.setValueAtTime(500, t);
  f2.frequency.exponentialRampToValueAtTime(3800, t + 0.6);
  const g2 = AC.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.09 * (v || 1), t + 0.55);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
  src.connect(f2); f2.connect(g2); g2.connect(master); src.start(t);
}
/* 磁吸回收：下滑音 + 倒吸气流 */
function suckSfx(v) {
  if (!AC) return;
  const t = AC.currentTime;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(980, t);
  o.frequency.exponentialRampToValueAtTime(170, t + 0.85);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.14 * (v || 1), t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + 1);
  const src = AC.createBufferSource(); src.buffer = noiseBuf(0.9);
  const f2 = AC.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 1;
  f2.frequency.setValueAtTime(3200, t);
  f2.frequency.exponentialRampToValueAtTime(300, t + 0.85);
  const g2 = AC.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.08 * (v || 1), t + 0.2);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  src.connect(f2); f2.connect(g2); g2.connect(master); src.start(t);
}
/* 照片弹出：清脆双音 */
function sparkleSfx() { bell(1318.5, 0.5, 0.5, 0); bell(1760, 0.6, 0.4, 0.08); }

/* ---------------- 背景音乐（生成式：温柔钢琴 + 音乐盒铃铛 + 雪橇铃） ---------------- */
let musicOn = true, musicGain = null, musicTimer = null, musicNext = 0, musicBar = 0;
const CHORDS = [
  [110.0, 220.0, 261.63, 329.63, 440.0],   /* Am */
  [87.31, 174.61, 220.0, 261.63, 349.23],  /* F  */
  [130.81, 196.0, 261.63, 329.63, 392.0],  /* C  */
  [98.0, 196.0, 246.94, 293.66, 392.0]     /* G  */
];
const MELO = [ /* 每小节 8 个八分音符旋律（-1 休止，其余为和弦音索引） */
  [3, -1, 2, 3, 4, -1, 3, 2],
  [2, -1, 1, 2, 3, -1, 2, 1],
  [3, -1, 2, 1, 2, -1, 3, 4],
  [2, -1, 3, -1, 4, 3, 2, 1]
];
function pianoNote(f, t, v, dur) {
  if (!AC || !musicGain) return;
  const o = AC.createOscillator(), g = AC.createGain(), fl = AC.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = f;
  fl.type = 'lowpass'; fl.frequency.value = 2400;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, v), t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t + dur + 0.1);
}
function sleigh(t0, barLen) {
  if (!AC || !musicGain) return;
  for (let i = 0; i < 8; i++) {
    const t = t0 + i * barLen / 8;
    const src = AC.createBufferSource(); src.buffer = noiseBuf(0.05);
    const f = AC.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500;
    const g = AC.createGain();
    g.gain.setValueAtTime(i % 2 ? 0.014 : 0.028, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(f); f.connect(g); g.connect(musicGain);
    src.start(t);
  }
}
function musicTickSched() {
  if (!AC || !musicGain) return;
  if (AC.state !== 'running') { musicNext = AC.currentTime + 0.3; return; }
  const barLen = 2.67;
  while (musicNext < AC.currentTime + 0.6) {
    const t0 = Math.max(musicNext, AC.currentTime + 0.05), ch = CHORDS[musicBar % 4];
    pianoNote(ch[0], t0, 0.16, 2.5);
    pianoNote(ch[1], t0, 0.085, 2.2);
    pianoNote(ch[0], t0 + barLen * 0.5, 0.11, 1.6);
    const arp = [2, 3, 4, 3, 2, 3, 4, 3];
    for (let i = 0; i < 8; i++) pianoNote(ch[arp[i]], t0 + i * barLen / 8, 0.05, 0.8);
    const mel = MELO[musicBar % 4];
    for (let i = 0; i < 8; i++) if (mel[i] >= 0) pianoNote(ch[mel[i]] * 2, t0 + i * barLen / 8, 0.1, 1.1);
    if (musicBar % 2 === 1) bell(ch[4] * 2, 1.8, 0.1, t0 - AC.currentTime + barLen * 0.25);
    sleigh(t0, barLen);
    musicBar++; musicNext += barLen;
  }
}
function startMusic() {
  if (!AC || musicTimer) return;
  musicGain = AC.createGain();
  musicGain.gain.value = musicOn ? 1.5 : 0;
  musicGain.connect(master);
  musicNext = AC.currentTime + 0.2;
  musicTimer = setInterval(musicTickSched, 150);
}
function toggleMusic() {
  musicOn = !musicOn;
  if (musicGain && AC) musicGain.gain.linearRampToValueAtTime(musicOn ? 1.5 : 0, AC.currentTime + 0.4);
  const b = $('#btnMusic');
  if (b) b.textContent = musicOn ? '🔊 音乐' : '🔇 静音';
  toast(musicOn ? '🔊 背景音乐已开启' : '🔇 背景音乐已关闭');
}

/* ---------------- Toast ---------------- */
function toast(msg) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  toastsEl.appendChild(d);
  setTimeout(() => d.classList.add('out'), 2200);
  setTimeout(() => d.remove(), 2750);
  while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
}

/* ---------------- 主题切换 ---------------- */
function buildPalette() {
  const bar = $('#paletteBar');
  if (!bar) return;
  bar.innerHTML = '';
  THEMES.forEach((t, i) => {
    const d = document.createElement('div');
    d.className = 'tdot' + (i === themeIdx ? ' active' : '');
    d.title = t.name;
    const cols = t.rainbow ? ['#f72585', '#ffd60a', '#4cc9f0'] : t.baubles.slice(0, 3);
    d.style.background = 'linear-gradient(135deg,' + cols.join(',') + ')';
    d.addEventListener('click', () => setTheme(i));
    bar.appendChild(d);
  });
}
function setTheme(i, silent) {
  themeIdx = ((i % THEMES.length) + THEMES.length) % THEMES.length;
  const th = THEMES[themeIdx];
  themeNameEl.textContent = th.name;
  buildPalette();
  lightP.forEach((L, k) => {
    if (th.rainbow) { L.rainbow = true; }
    else {
      L.rainbow = false;
      L.h0 = L.h; L.s0 = L.s;
      L.hT = th.lights[k % th.lights.length][0];
      L.sT = th.lights[k % th.lights.length][1];
      L.delay = Math.random() * 0.9; L.mix = 0;
    }
  });
  baubles3.forEach((b, k) => {
    b.rainbow = !!th.rainbow;
    if (!th.rainbow) { b.c0 = b.c.slice(); b.tT = th.baubRGB[k % th.baubRGB.length].slice(); b.delay = Math.random() * 0.8; b.mix = 0; }
  });
  if (!silent) {
    toast('配色 · ' + th.name);
    chime();
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), r = rand(8, 60);
      sparks.push({ x: cursor.x, y: cursor.y, vx: Math.cos(a) * r * 2.2, vy: Math.sin(a) * r * 2.2 - 30, t: 0, life: rand(0.4, 0.9), hue: rand(0, 360), sz: rand(1, 2.2) });
    }
  }
}

/* ================= 形态 / 炸裂 / 相机 / 记忆照片 系统 ================= */
const POOL_N = [FOLIAGE_N, LIGHT_N, DUST_N, BAUBLE_N, STAR_N];
const lastLocArr = [], prevLocArr = [], boffA = [], bstartA = [], bdlA = [];
function locArr(pool) {
  if (!lastLocArr[pool]) {
    lastLocArr[pool] = new Float32Array(POOL_N[pool] * 3).fill(1e9);
    prevLocArr[pool] = new Float32Array(POOL_N[pool] * 3).fill(1e9);
  }
  return lastLocArr[pool];
}
function boffArr(pool) { if (!boffA[pool]) boffA[pool] = new Float32Array(POOL_N[pool] * 6); return boffA[pool]; }
function bstartArr(pool) { if (!bstartA[pool]) bstartA[pool] = new Float32Array(POOL_N[pool] * 3); return bstartA[pool]; }
function bdlArr(pool) { if (!bdlA[pool]) bdlA[pool] = new Float32Array(POOL_N[pool]); return bdlA[pool]; }

function bendU(ly) { return clamp(-ly / treeH, 0, 1); }
function coneLocal(u, phi, q, swirl) {
  const r = coneR(u) * q;
  const a = phi + (swirl || 0);
  return [Math.sin(a) * r, -u * treeH, Math.cos(a) * r];
}
function cyForm() { return -treeH * 0.52; }
function formPal() { return FORM_PAL[FORMS[formIdx].id] || null; }

/* 每种形态的目标点云（确定性，按粒子索引缓存） */
const shapeCache = new Map();
function buildShape(id, pool, i, p) {
  const S1 = p.s1 !== undefined ? p.s1 : (p.phi || 0) / TAU;
  const S2 = p.s2 !== undefined ? p.s2 : (((p.ph || 0) / TAU) % 1 + 1) % 1;
  const Q = p.q !== undefined ? p.q : 0.7;
  const cy = cyForm();
  if (id === 'wreath') {
    const R = maxR * 1.04;
    const r = maxR * (pool === 1 ? 0.34 : pool === 2 ? 0.5 : 0.3);
    if (pool === 3) { const a = (i / BAUBLE_N) * TAU; return [Math.sin(a) * R, cy + Math.cos(a) * R, r * 0.55 * Math.sin(a * 3)]; }
    if (pool === 4) { const a = p.ph; return [Math.sin(a) * R * 1.07, cy + Math.cos(a) * R, 18 * Math.sin(a * 3)]; }
    const a = S1 * TAU, v = S2 * TAU;
    const Rv = R + r * Math.cos(v);
    return [Math.sin(a) * Rv, cy + Math.cos(a) * Rv * 0.97, Math.sin(v) * r * 0.85];
  }
  if (id === 'heart') {
    if (pool === 3) {
      const t = (i / BAUBLE_N) * TAU;
      const hxh = 16 * Math.pow(Math.sin(t), 3);
      const hyh = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const sc = treeH * 0.034;
      return [hxh * sc, cy - (hyh + 2.5) * sc, maxR * 0.3];
    }
    if (pool === 4) { const side = i % 2 ? 1 : -1; return [side * maxR * 0.36, cy - treeH * 0.34, (i % 3 - 1) * 16]; }
    const t = S1 * TAU;
    const hxh = 16 * Math.pow(Math.sin(t), 3);
    const hyh = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const sc = treeH * 0.026 * (pool === 2 ? 1.16 : 0.62 + 0.38 * Q);
    return [hxh * sc, cy - (hyh + 2.5) * sc, (S2 - 0.5) * maxR * (pool === 2 ? 0.5 : 0.62) * (0.35 + 0.65 * Q)];
  }
  if (id === 'ring') {
    if (pool === 3) { const a = (i / BAUBLE_N) * TAU, rad = maxR * 1.42; return [Math.sin(a) * rad, cy - Math.cos(a) * rad * 0.16 + ((i % 3) - 1) * 10, Math.cos(a) * rad]; }
    if (pool === 4) { const a = p.ph, rad = maxR * 0.2; return [Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.8, Math.sin(a * 2) * 10]; }
    if (Q < 0.42 && pool !== 2) { /* 核心星球 */
      const th = S1 * TAU, ph2 = Math.acos(2 * S2 - 1), rad = maxR * 0.34 * (0.55 + 0.45 * Q * 2.2);
      return [Math.sin(ph2) * Math.cos(th) * rad, cy + Math.cos(ph2) * rad * 0.92, Math.sin(ph2) * Math.sin(th) * rad];
    }
    const a = S1 * TAU;
    const rad = pool === 2 ? maxR * (1.35 + 0.55 * S2) : maxR * (0.58 + 0.82 * Q) * (pool === 1 ? 1.06 : 1);
    return [Math.sin(a) * rad, cy - Math.cos(a) * rad * 0.17 + (S2 - 0.5) * maxR * 0.07, Math.cos(a) * rad];
  }
  if (id === 'snow') {
    if (pool === 3) { const k = i % 6, ang = k * Math.PI / 3 - Math.PI / 2, len = treeH * 0.53; return [Math.cos(ang) * len, cy + Math.sin(ang) * len, 10]; }
    if (pool === 4) { const a = p.ph, rad = maxR * (0.14 + 0.08 * (i % 3)); return [Math.cos(a) * rad, cy + Math.sin(a) * rad, 6]; }
    if (Q < 0.2 && pool !== 2) { const a = S1 * TAU, rad = maxR * 0.13 * (0.6 + S2); return [Math.cos(a) * rad, cy + Math.sin(a) * rad, 4]; }
    const b = Math.floor(S1 * 6) % 6, ang = b * Math.PI / 3 - Math.PI / 2;
    const unit = treeH * 0.545;
    if (S2 < 0.34) { /* 侧枝 */
      const tm = 0.32 + 0.5 * ((S1 * 7.3) % 1);
      const mx = Math.cos(ang) * unit * tm, my = Math.sin(ang) * unit * tm;
      const sa = ang + (S2 < 0.17 ? 1 : -1) * (Math.PI / 5.2);
      const tl = unit * tm * (0.28 + 0.32 * S2);
      return [mx + Math.cos(sa) * tl, cy + my + Math.sin(sa) * tl, (S2 - 0.5) * 22];
    }
    const len = unit * Q;
    return [Math.cos(ang) * len, cy + Math.sin(ang) * len, (S2 - 0.5) * 20];
  }
  return [0, 0, 0];
}
function shapeLocal(pool, i, p) {
  const id = FORMS[formIdx].id;
  const key = id + '|' + pool;
  let c = shapeCache.get(key);
  if (!c) { c = []; shapeCache.set(key, c); }
  let s = c[i];
  if (!s) { s = buildShape(id, pool, i, p); c[i] = s; }
  return s;
}
/* 最终本地坐标：稳定态 = 当前形态；过渡态 = 上一形态快照 → 新形态插值 */
function formLocal(pool, i, cone, p) {
  if (morphT0 < 0) {
    if (formIdx === 0) return cone;
    return shapeLocal(pool, i, p);
  }
  const e = easeInOut(clamp((time - morphT0) / (MORPH_MS / 1000), 0, 1));
  const tgt = formIdx === 0 ? cone : shapeLocal(pool, i, p);
  const PL = prevLocArr[pool];
  let bx = cone[0], by = cone[1], bz = cone[2];
  if (formFrom !== 0 && PL && PL[i * 3] < 1e8) { bx = PL[i * 3]; by = PL[i * 3 + 1]; bz = PL[i * 3 + 2]; }
  return [lerp(bx, tgt[0], e), lerp(by, tgt[1], e), lerp(bz, tgt[2], e)];
}
/* 炸裂/回收叠加：phase1 = 自由漂浮坐标；phase2 = 起点→家的磁吸插值（带回旋与过冲） */
function burstLocal(pool, i, home) {
  const B = boffArr(pool);
  const j = i * 6;
  if (burstPhase === 1) return [B[j], B[j + 1], B[j + 2]];
  const S = bstartArr(pool);
  const bd = bdlArr(pool);
  const t = clamp((time - regatherT0 - bd[i]) / 0.8, 0, 1);
  if (t >= 1) return home;
  const e = easeOutBack(t);
  const swa = Math.sin(Math.max(0, 1 - t) * 2.2) * 0.55;
  return [
    lerp(S[i * 3], home[0], e) - (S[i * 3 + 2] - home[2]) * swa,
    lerp(S[i * 3 + 1], home[1], e),
    lerp(S[i * 3 + 2], home[2], e) + (S[i * 3] - home[0]) * swa
  ];
}

/* ---------------- 电影运镜与镜头震动 ---------------- */
function updateCam(dt) {
  let zt = 1 + 0.028 * Math.sin(time * 0.1);
  if (burstPhase === 1) zt = 1.13;
  else if (burstPhase === 2) zt = 1.06;
  camZoom += (zt - camZoom) * Math.min(1, dt * 1.8);
  camDx = Math.sin(time * 0.05) * 12;
  camDy = Math.cos(time * 0.041) * 7;
  shakeA *= Math.exp(-2.6 * dt);
  shX = (Math.sin(time * 43.7) + Math.sin(time * 29.3) * 0.6) * shakeA;
  shY = (Math.cos(time * 37.1) + Math.sin(time * 23.7) * 0.6) * shakeA;
}
function toWorld(px, py) {
  return [(px - (W / 2 + camDx + shX)) / camZoom + W / 2, (py - (H / 2 + camDy + shY)) / camZoom + H / 2];
}
function w2s(px, py) {
  return [(px - W / 2) * camZoom + W / 2 + camDx + shX, (py - H / 2) * camZoom + H / 2 + camDy + shY];
}

/* ---------------- 形态切换 ---------------- */
function setForm(i, silent) {
  if (!started) return;
  if (!buildDone) { toast('圣诞树还在生长中…'); return; }
  if (burstPhase !== 0) { toast('先握拳 ✊ 把星光收回来'); return; }
  const ni = ((i % FORMS.length) + FORMS.length) % FORMS.length;
  if (ni === formIdx && morphT0 < 0) return;
  for (let pool = 0; pool < 5; pool++) {
    const L = lastLocArr[pool], P = prevLocArr[pool];
    if (L && P) P.set(L);
  }
  for (const o of ornaments) {
    if (o.lx !== undefined) { o.hx = o.lx; o.hy = o.ly; o.hz = o.lz; }
    else { const c = coneLocal(o.u, o.phi, 1.0, 0); o.hx = c[0]; o.hy = c[1]; o.hz = c[2]; }
  }
  formFrom = formIdx; formIdx = ni;
  morphT0 = time;
  yawVel += (Math.random() < 0.5 ? -1 : 1) * 2.3; /* 空间旋转拖尾 */
  flashA = Math.max(flashA, 0.32);
  riserSfx(0.45);
  if (!silent) toast('🪄 形态 · ' + FORMS[ni].tag + ' ' + FORMS[ni].name);
}
function cycleForm() { setForm(formIdx + 1); }

/* ---------------- 炸裂 / 磁吸聚合 ---------------- */
function initBurst() {
  const cy = cyForm();
  for (let pool = 0; pool < 5; pool++) {
    const B = boffArr(pool);
    const L = lastLocArr[pool];
    const n = POOL_N[pool];
    for (let i = 0; i < n; i++) {
      const j = i * 6;
      let x = 0, y = cy, z = 0;
      if (L && L[i * 3] < 1e8) { x = L[i * 3]; y = L[i * 3 + 1]; z = L[i * 3 + 2]; }
      const dx = x, dy = y - cy, dz = z;
      const dl = Math.max(14, Math.hypot(dx, dy, dz));
      const sp = rand(130, 470) * (0.7 + 0.6 * Math.random());
      B[j] = x; B[j + 1] = y; B[j + 2] = z;
      B[j + 3] = (dx / dl) * sp + rand(-80, 80);
      B[j + 4] = (dy / dl) * sp + rand(-70, 90);
      B[j + 5] = (dz / dl) * sp + rand(-80, 80);
    }
  }
}
function explodeBurst() {
  if (!started || !buildDone || burstPhase !== 0 || morphT0 >= 0) return;
  burstPhase = 1; burstT0 = time; nextRingT = time + 0.2;
  initBurst();
  flashA = 0.75; shakeA = 8;
  riserSfx(1); boom(0.85, 0.5);
  sparkleBurst(cx, treeTopY + treeH * 0.42, 45, 190, 300);
  sparkleBurst(cx, treeTopY + treeH * 0.42, 200, 110, 230);
  rings.push({ x: cx, y: treeTopY + treeH * 0.42, r: 16, v: 720, a: 0.85 });
  rings.push({ x: cx, y: treeTopY + treeH * 0.42, r: 8, v: 480, a: 0.7 });
  showPhase('💥 回忆散作满天星');
  toast('🖐 张开手 · 回忆炸开');
  /* 照片 → 从镜头前飞过的卡片碎片 */
  debrisP.length = 0;
  for (const o of ornaments) {
    const c = (o.lx !== undefined) ? [o.lx, o.ly, o.lz] : coneLocal(o.u, o.phi, 1.0, 0);
    debrisP.push({
      img: o.full, cap: o,
      x: c[0], y: c[1], z: c[2],
      vx: rand(-220, 220), vy: rand(-90, 170), vz: rand(-720, -300),
      rot: rand(-0.5, 0.5), vr: rand(-2.2, 2.2),
      s: 74, t: 0, fl: false
    });
  }
}
function regatherBurst() {
  if (burstPhase !== 1) return;
  burstPhase = 2; regatherT0 = time;
  suckSfx(1); shakeA = 5;
  const n = ornaments.length;
  debrisP.forEach((d) => {
    const k = n > 0 ? Math.max(0, ornaments.indexOf(d.cap)) : 0;
    const tg = photoTargetLocal(d.cap, k, n);
    d.tx = tg[0]; d.ty = tg[1]; d.tz = tg[2];
    d.sx = d.x; d.sy = d.y; d.sz2 = d.z;
    d.retT = time + rand(0, 0.35);
    d.arr = false;
  });
  /* 粒子起点快照 + 自下而上的归位时序 */
  for (let pool = 0; pool < 5; pool++) {
    const B = boffArr(pool), S = bstartArr(pool), bd = bdlArr(pool);
    const m = POOL_N[pool];
    const src = pool === 0 ? foliageP : pool === 1 ? lightP : pool === 2 ? dustP : pool === 3 ? baubles3 : null;
    for (let i = 0; i < m; i++) {
      S[i * 3] = B[i * 6]; S[i * 3 + 1] = B[i * 6 + 1]; S[i * 3 + 2] = B[i * 6 + 2];
      const uu = src ? (src[i] && src[i].u !== undefined ? src[i].u : 1) : 1;
      bd[i] = clamp(uu, 0, 1) * 1.0 + (pool === 4 ? 0.22 : 0) + Math.random() * 0.12;
    }
  }
  showPhase('✨ 星光归来 · 磁吸重组');
  toast('✊ 握拳 · 星光归来');
}

/* ---------------- 照片：记忆花环编排 / 回忆卡 ---------------- */
function photoFormTarget(k, n, id) {
  const cy = cyForm();
  if (id === 'wreath') {
    const a = (k / n) * TAU + time * 0.06, R = maxR * 1.18;
    return [Math.sin(a) * R, cy + Math.cos(a) * R * 0.95, maxR * 0.34 * Math.sin(a * 2 + k)];
  }
  if (id === 'heart') {
    const t = (k / n) * TAU + time * 0.05, sc = treeH * 0.034;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [hx * sc, cy - (hy + 2.5) * sc, maxR * 0.42];
  }
  if (id === 'ring') {
    const a = (k / n) * TAU + time * 0.14, rad = maxR * 1.5;
    return [Math.sin(a) * rad, cy - Math.cos(a) * rad * 0.15 + Math.sin(time * 0.7 + k * 1.3) * 10, Math.cos(a) * rad];
  }
  if (id === 'snow') {
    const kk = k % 7;
    if (kk === 6) return [0, cy, 12];
    const ang = kk * Math.PI / 3 - Math.PI / 2, len = treeH * 0.5;
    return [Math.cos(ang) * len, cy + Math.sin(ang) * len, 14];
  }
  return null;
}
function photoTargetLocal(o, k, n) {
  const id = FORMS[formIdx].id;
  if (id === 'tree') return coneLocal(o.u, o.phi, 1.0, 0);
  const t = photoFormTarget(k, n, id);
  return t || coneLocal(o.u, o.phi, 1.0, 0);
}
function arrangeOrnaments() {
  /* 三层记忆花环：圆金框相片挂树身中下部；随高度近大远小（树底略大、向上逐级缩小），
     位置与角度轻微错开，避免等距网格感 */
  const ringsU = [0.40, 0.57, 0.72];
  const perLayer = Math.max(1, Math.ceil(ornaments.length / 3));
  ornaments.forEach((o, i) => {
    const layer = i % 3;
    const idxIn = Math.floor(i / 3);
    o.u = ringsU[layer] + rand(-0.015, 0.015);
    o.phi = (idxIn / perLayer) * TAU + layer * 0.35 + rand(-0.07, 0.07);
    o.size = 72 - layer * 9 + rand(-2.5, 2.5);
  });
}
function gatherPhotos() {
  if (!started) return;
  if (burstPhase !== 0) { toast('星光重组中…稍等一下'); return; }
  const free = [];
  for (let i = trayItems.length - 1; i >= 0; i--) if (!trayItems[i].taken) { free.push(trayItems[i]); trayItems.splice(i, 1); }
  if (!free.length) { toast('托盘里没有照片了 · 点「🖼 照片」导入'); return; }
  const dateLabel = '回忆 · ' + new Date().toLocaleDateString('zh-CN');
  free.forEach((it, i) => {
    ornaments.push({ u: 0, phi: 0, thumb: it.thumb, full: it.full, size: 84, t0: time, ph: rand(0, TAU), label: dateLabel, born: performance.now() + i * 130 });
  });
  arrangeOrnaments();
  renderTray();
  chime(); bell(880, 1, 0.8, 0.1);
  sparkleBurst(cx, treeTopY + treeH * 0.5, 45, 40, 140);
  toast('🌌 已聚合 ' + free.length + ' 张回忆 · 记忆花环');
}
function makeMemoryCards() {
  /* 树上只挂真实回忆照片（hero-photo.js 注入 photos/），不再生成程序演示卡 */
}
function hangPhoto(full, thumb, label, delayMs, quiet) {
  /* 供外部功能文件调用：把一张照片直接挂上树组成记忆花环 */
  if (!full || !thumb) return -1;
  if (ornaments.length >= 40) { ornaments.shift(); toast('照片较多，最早的一张已被替换'); }
  ornaments.push({
    u: 0, phi: 0, thumb, full, size: 84, t0: time, ph: rand(0, TAU),
    label: label || ('回忆 · ' + new Date().toLocaleDateString('zh-CN')),
    born: performance.now() + (delayMs || 0)
  });
  arrangeOrnaments();
  if (!quiet) {
    chime();
    sparkleBurst(cx, treeTopY + treeH * 0.5, 45, 22, 130);
    toast('📸 已挂上圣诞树 · ' + (label || '回忆'));
  }
  return ornaments.length;
}
function openPhotoCard(o, textOverride) {
  const card = $('#photoCard'), cv = $('#pcCanvas');
  if (!card || !cv) return;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 320, 320);
  g.drawImage(o.full, 0, 0);
  const txt = textOverride !== undefined ? String(textOverride) : (o.label || '来自冬天的回忆');
  const pt = $('#pcText');
  if (txt) { pt.textContent = '❄ ' + txt + ' ❄'; pt.style.display = ''; }
  else { pt.textContent = ''; pt.style.display = 'none'; }
  card.classList.remove('hidden');
  sparkleSfx();
  sparkleBurst(W / 2, H * 0.42, 45, 30, 160);
}
function closePhotoCard() {
  const card = $('#photoCard');
  if (!card || card.classList.contains('hidden')) return;
  card.classList.add('hidden');
  chime();
  sparkleBurst(W / 2, H * 0.42, 45, 14, 100);
}
function showPhase(msg) {
  const el = $('#phase');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  phaseTimer = 1.9;
}

/* ---------------- 特效 ---------------- */
function sparkleBurst(x, y, hue, n, spd) {
  spd = spd || 130;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(0.2, 1) * spd;
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0, life: rand(0.5, 1.1), hue: hue + rand(-24, 24), sz: rand(1.2, 2.6) });
  }
  if (sparks.length > 620) sparks.splice(0, sparks.length - 620);
}
function volley() {
  for (let i = 0; i < 3; i++) {
    rockets.push({ delay: i * 0.22, x: rand(W * 0.15, W * 0.85), y: groundY, vy: 0, ty: rand(H * 0.10, H * 0.32), hue: rand(0, 360), live: false });
  }
}
function explodeRocket(r) {
  boom(0.9);
  const n = 72;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(40, 330);
    sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rand(0.7, 1.5), hue: r.hue + rand(-22, 22), sz: rand(1.4, 2.8) });
  }
  flashA = Math.max(flashA, 0.14);
}
function spawnGifts() {
  const th = THEMES[themeIdx];
  for (let i = 0; i < 3; i++) {
    const gx = cx + rand(-1, 1) * maxR * 0.62;
    const g = { x: gx, y: groundY - 6, w: rand(26, 42), h: rand(20, 34), c: th.giftRGB[(Math.random() * th.giftRGB.length) | 0].slice(), rot: rand(-0.12, 0.12), t0: time };
    gifts.push(g);
    sparkleBurst(g.x, g.y - g.h / 2, rgb2hue(g.c), 10, 90);
    if (gifts.length > 6) gifts.shift();
  }
  popSfx(1); bell(520, 0.9, 0.9, 0.05);
  toast('🎁 礼物出现在树下！');
}

/* ---------------- 照片与托盘 ---------------- */
function makeThumb(img, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  const s = Math.min(sw, sh);
  g.drawImage(img, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, size, size);
  return c;
}
function addPhotos(files) {
  const list = Array.from(files).filter((f) => f.type && f.type.startsWith('image/'));
  if (!list.length) { toast('没有识别到图片文件'); return; }
  let added = 0;
  list.forEach((f) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (trayItems.length >= 12) { trayItems.shift(); toast('托盘最多 12 张，最早的已被替换'); }
      trayItems.push({ thumb: makeThumb(img, 96), full: makeThumb(img, 320), taken: false });
      added++; renderTray();
      if (added === list.length) { toast('已导入 ' + added + ' 张照片 📷'); chime(); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); };
    img.src = url;
  });
}
function renderTray() {
  trayItemsEl.innerHTML = '';
  trayEmptyEl.style.display = trayItems.length ? 'none' : 'block';
  trayItems.forEach((it, idx) => {
    const d = document.createElement('div');
    d.className = 'thumb' + (it.taken ? ' taken' : '');
    d.appendChild(it.thumb);
    d.title = '点击移除';
    d.addEventListener('click', () => {
      if (it.taken) return;
      trayItems.splice(idx, 1); renderTray(); toast('已从托盘移除照片');
    });
    trayItemsEl.appendChild(d);
  });
  trayRects = Array.from(trayItemsEl.children).map((el) => el.getBoundingClientRect());
  trayElRect = trayEl.getBoundingClientRect();
  lastHot = -1;
}
function hitTray(p) {
  for (let i = 0; i < trayRects.length; i++) {
    const r = trayRects[i];
    if (p.x > r.left - 8 && p.x < r.right + 8 && p.y > r.top - 8 && p.y < r.bottom + 8) return i;
  }
  return -1;
}
function overTray(p) {
  if (!trayElRect) return false;
  return p.x > trayElRect.left && p.x < trayElRect.right && p.y > trayElRect.top - 20 && p.y < trayElRect.bottom + 20;
}
function inTree(p) {
  if (formIdx !== 0 || burstPhase !== 0) return false;
  if (p.y < treeTopY - 40 || p.y > treeBottomY + 16) return false;
  const u = clamp((treeBottomY - p.y) / treeH, 0, 1);
  return Math.abs(p.x - cx) < coneR(u) * 1.04 + 16;
}

/* ---------------- 捏合：抓取 / 悬挂 ---------------- */
function clampToTree(x, y) {
  let u = (treeBottomY - y) / treeH;
  u = clamp(u, 0.04, 0.92);
  const r = coneR(u);
  /* 反解正面半球角度，使照片落在松手位置的树面上 */
  const phi = Math.asin(clamp((x - cx) / r, -0.85, 0.85)) - (yaw + handYawCur);
  return { u, phi };
}
function onPinchDown() {
  if (!started) return;
  const wpt = toWorld(cursor.x, cursor.y);
  const hover = hitTray(cursor);
  if (hover >= 0 && !trayItems[hover].taken) {
    carrying = { item: trayItems[hover], from: hover, rehang: false };
    trayItems[hover].taken = true;
    renderTray();
    popSfx(0.8);
    return;
  }
  let best = null, bd = 1e9;
  const ss2 = (morphT0 < 0 && formIdx !== 0) ? time * 0.05 : 0;
  for (const o of ornaments) {
    if (o.lx === undefined) continue;
    const P = projAng(o.lx, o.ly, o.lz, pjYaw + bendCur * bendU(o.ly) + ss2, pjF, pjPivotY, pjPivotUp);
    const d = Math.hypot(P[0] - wpt[0], P[1] - wpt[1]);
    if (d < 56 && d < bd) { bd = d; best = o; }
  }
  if (best && burstPhase === 0) {
    /* 记录按压：轻点 = 打开回忆卡；按住拖动 = 摘下抓取（在 update 中转换） */
    pressCand = { o: best, t: time, x: cursor.x, y: cursor.y, grabbed: false };
  } else {
    /* 空白处捏合 → 拖动旋转树体 */
    dragRef = { yaw0: yaw, x0: cursor.x };
    lastInteract = time;
  }
}
function onPinchUp() {
  if (pressCand && !pressCand.grabbed) {
    const o = pressCand.o;
    pressCand = null;
    dragRef = null;
    openPhotoCard(o);
    return;
  }
  pressCand = null;
  if (!carrying) { dragRef = null; return; }
  const c = carrying; carrying = null;
  dragRef = null;
  const wpt2 = toWorld(cursor.x, cursor.y);
  if (inTree(wpt2) && buildDone) {
    const pos = clampToTree(wpt2[0], wpt2[1]);
    /* 手动悬挂的照片同样遵循近大远小的尺寸分层（与 arrangeOrnaments 一致） */
    ornaments.push({ u: pos.u, phi: pos.phi, thumb: c.item.thumb, full: c.item.full, size: Math.max(48, 75.6 - (pos.u - 0.40) * 56) + rand(-2.5, 2.5), t0: time, ph: rand(0, TAU), label: '回忆 · ' + new Date().toLocaleDateString('zh-CN') });
    if (c.from >= 0) { trayItems.splice(c.from, 1); renderTray(); }
    bell(740 + rand(-40, 120), 1.1, 0.9);
    sparkleBurst(cursor.x, cursor.y, 45, 16, 110);
  } else if (overTray(cursor)) {
    if (c.from >= 0) { trayItems[c.from].taken = false; renderTray(); }
    else { trayItems.push({ thumb: c.item.thumb, full: c.item.full, taken: false }); renderTray(); }
    chime();
  } else if (c.from >= 0) {
    trayItems[c.from].taken = false; renderTray();
    ghosts.push({ thumb: c.item.thumb, x: cursor.x, y: cursor.y, t: 0 });
    toast('照片掉落了，已放回托盘');
  } else {
    trayItems.push({ thumb: c.item.thumb, full: c.item.full, taken: false }); renderTray();
    toast('照片已放回托盘');
  }
}
function setPinch(v, src) {
  if (v && !pinch) { pinch = true; pinchSrc = src; onPinchDown(); }
  else if (!v && pinch) { pinch = false; pinchSrc = 'none'; onPinchUp(); }
  else if (v) pinchSrc = src;
}

/* ---------------- 输入：鼠标 / 触屏 / 键盘 ---------------- */
function onUI(e) {
  const t = e.target;
  if (!t || !t.closest) return false;
  return !!(t.closest('button') || t.closest('.thumb') || t.closest('#camCard') || t.closest('#startOverlay') || t.closest('#photoCard'));
}
addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('mousedown', (e) => {
  if (onUI(e)) return;
  mouse.x = e.clientX; mouse.y = e.clientY;
  setPinch(true, 'mouse');
});
addEventListener('mouseup', () => { if (pinchSrc === 'mouse') setPinch(false, 'mouse'); });
addEventListener('touchstart', (e) => {
  if (onUI(e)) return;
  const t = e.touches[0]; mouse.x = t.clientX; mouse.y = t.clientY;
  setPinch(true, 'touch');
}, { passive: true });
addEventListener('touchmove', (e) => {
  const t = e.touches[0]; if (t) { mouse.x = t.clientX; mouse.y = t.clientY; }
}, { passive: true });
addEventListener('touchend', () => { if (pinchSrc === 'touch') setPinch(false, 'touch'); }, { passive: true });

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '6') setTheme(+k - 1);
  else if (k === 'r') rebuild();
  else if (k === 'f') volley();
  else if (k === 'g') { if (started) spawnGifts(); }
  else if (k === 's') screenshot();
  else if (k === 'c') cycleForm();
  else if (k === 'e') explodeBurst();
  else if (k === 'q') regatherBurst();
  else if (k === 'm') toggleMusic();
});

function screenshot() {
  stage.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = '圣诞魔法-' + Date.now() + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('📸 已保存截图');
  }, 'image/png');
}
function resetCeremony() {
  noteIdx = 0; phaseIdx = -1; phaseTimer = 0;
  rings.length = 0;
  const ph2 = $('#phase');
  if (ph2) ph2.classList.remove('show');
}
function rebuild() {
  buildT0 = performance.now();
  buildDone = false;
  buildDoneAt = 0;
  camCardShown = true; /* 摄像头窗已出现过，保持显示 */
  titleShown = false;
  titleEl.classList.remove('show');
  burstFlags.star = false;
  resetCeremony();
  lightP.forEach((L) => { L.popped = false; });
  baubles3.forEach((b) => { b.popped = false; });
  formIdx = 0; formFrom = 0; morphT0 = -9; treeVis = 1;
  burstPhase = 0; debrisP.length = 0;
  for (let pi = 0; pi < 5; pi++) if (boffA[pi]) boffA[pi].fill(0);
  toast('🔁 圣诞树重新生长…');
}

/* 按钮 */
$('#btnImport').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { addPhotos(fileInput.files); fileInput.value = ''; });
$('#btnTheme').addEventListener('click', () => setTheme(themeIdx + 1));
$('#btnRebuild').addEventListener('click', rebuild);
$('#btnFirework').addEventListener('click', () => { if (started) volley(); });
$('#btnGift').addEventListener('click', () => { if (started) spawnGifts(); });
$('#btnShot').addEventListener('click', screenshot);
$('#btnLux').addEventListener('click', () => {
  luxUser = (luxUser + 2) % 3;
  const names = ['奇妙', '华丽', '奢华'];
  $('#btnLux').textContent = '✨ ' + names[luxUser];
  toast('粒子密度 · ' + names[luxUser] + (luxAuto < luxUser ? '（当前帧率限制：' + names[luxAuto] + '）' : ''));
  chime();
});
$('#btnSeed').addEventListener('click', () => {
  buildParticles(mulberry32((Math.random() * 1e9) | 0));
  rebuild();
  toast('🔀 已生成新的随机树形');
});
$('#btnForm').addEventListener('click', cycleForm);
$('#btnBurst').addEventListener('click', explodeBurst);
$('#btnBack').addEventListener('click', regatherBurst);
$('#btnGather').addEventListener('click', gatherPhotos);
$('#btnMusic').addEventListener('click', toggleMusic);
$('#photoCard').addEventListener('click', closePhotoCard);

/* ---------------- 面板收起 / 手机自适应引导 ---------------- */
/* 右上「手势指南」与右下「摄像头」点标题即可收起/展开（桌面与手机通用） */
(function initPanelCollapse() {
  const help = $('#help');
  const helpHead = help ? help.querySelector('h3') : null;
  if (helpHead) {
    helpHead.title = '点击收起 / 展开手势指南';
    helpHead.addEventListener('click', () => help.classList.toggle('collapsed'));
  }
  const camHead = camCard.querySelector('.camHead');
  if (camHead) {
    camHead.title = '点击收起 / 展开摄像头画面';
    camHead.addEventListener('click', () => camCard.classList.toggle('collapsed'));
  }
  /* 手机 / 触屏设备：默认收起指南，摄像头窗等树生成后才出现 */
  if (isMobile && help) help.classList.add('collapsed');
  /* 开始界面里的手机引导一行 */
  if (isMobile) {
    const tip = document.querySelector('#startOverlay .tip');
    if (tip && !document.getElementById('mobTip')) {
      const d = document.createElement('div');
      d.id = 'mobTip';
      d.style.cssText = 'margin-top:6px;font-size:12px;color:#f3cf8a;letter-spacing:1px;line-height:1.8';
      d.textContent = '📱 手机模式已开启：右上「🖐 手势指南」与右下「📷 摄像头」面板，点标题即可收起 / 展开';
      tip.parentNode.insertBefore(d, tip.nextSibling);
    }
  }
})();
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) addPhotos(e.dataTransfer.files); });
addEventListener('paste', (e) => {
  if (e.clipboardData && e.clipboardData.files.length) addPhotos(e.clipboardData.files);
});

/* ---------------- 摄像头与手势模型 ---------------- */
/* 加速策略：
   1. 页面一打开就开始预载（用户读开始界面期间完成下载），点开始时通常已就绪
   2. 所有大文件走带进度的 fetch + 浏览器持久缓存（第二次打开不再下载）
   3. 线上环境优先 jsdelivr 加速 CDN，本地环境优先 libs/ 离线文件
   4. 全程显示百分比，避免“一直卡在加载”的感觉 */
const NPM_MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const GH_MP = 'https://cdn.jsdelivr.net/gh/ZhouxiaoXia460/gesture-christmas-tree@main/libs';
const MP_CACHE = 'xmas-mp-v1';
let mpReadyPromise = null;

function mpIsLocal() {
  return location.protocol === 'file:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}
function mpSources() {
  /* 每个大文件给出多个镜像：线上 jsdelivr(npm/gh) 与站点同源(./libs) 并发竞速，谁先下完用谁 */
  const local = {
    label: '本地离线',
    bundle: ['./libs/vision_bundle.mjs'],
    wasmJs: ['./libs/wasm/vision_wasm_internal.js'],
    wasmBin: ['./libs/wasm/vision_wasm_internal.wasm'],
    model: ['./libs/hand_landmarker.task']
  };
  const cdn = {
    label: '在线加速',
    bundle: [NPM_MP + '/vision_bundle.mjs'],
    wasmJs: [NPM_MP + '/wasm/vision_wasm_internal.js', './libs/wasm/vision_wasm_internal.js'],
    wasmBin: [NPM_MP + '/wasm/vision_wasm_internal.wasm', './libs/wasm/vision_wasm_internal.wasm'],
    model: [GH_MP + '/hand_landmarker.task', './libs/hand_landmarker.task']
  };
  return mpIsLocal()
    ? [local, cdn]
    : [cdn, local, { label: '经典加载', classic: true, bundle: NPM_MP + '/vision_bundle.mjs', wasmBase: NPM_MP + '/wasm', model: GH_MP + '/hand_landmarker.task' }];
}
function mpStage(msg) {
  camStatus.textContent = msg;
  const pre = document.getElementById('mpPre');
  if (pre) pre.textContent = '🫳 ' + msg;
}
/* 缓存优先：任一镜像缓存命中即秒回 */
async function mpCacheHit(urls) {
  if (!(window.caches && location.protocol === 'https:')) return null;
  try {
    const c = await caches.open(MP_CACHE);
    for (const u of urls) {
      const hit = await c.match(u, { ignoreVary: true });
      if (hit) return { blob: await hit.blob(), url: u };
    }
  } catch (e) { /* 缓存不可用就直连 */ }
  return null;
}
/* 单个来源的流式下载（可选并发竞速：只显示进度最快的那一路） */
async function mpFetchOne(url, label, opt) {
  const resp = await fetch(url, opt ? { mode: 'cors', signal: opt.ctrl.signal } : { mode: 'cors' });
  if (!resp.ok) throw new Error(label + ' HTTP ' + resp.status);
  const total = +(resp.headers.get('content-length') || 0);
  const ctype = resp.headers.get('content-type') || '';
  let blob;
  if (resp.body && total > 0) {
    const reader = resp.body.getReader();
    const chunks = [];
    let got = 0, lastTxt = '';
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      chunks.push(r.value);
      got += r.value.length;
      /* CDN 可能 gzip 传输：content-length 是压缩值，收到字节数会超过它 → 届时只显示已下载 MB */
      const txt = (got > total)
        ? (label + ' ' + (got / 1048576).toFixed(1) + 'MB')
        : (label + ' ' + Math.round((got / total) * 100) + '% (' + (got / 1048576).toFixed(1) + '/' + (total / 1048576).toFixed(1) + 'MB)');
      if (txt !== lastTxt && (!opt || got > opt.race.got)) {
        if (opt) opt.race.got = got;
        lastTxt = txt;
        mpStage(txt);
      }
    }
    blob = new Blob(chunks, { type: ctype }); /* 保留 MIME：blob 模块导入要求正确类型 */
  } else {
    blob = await resp.blob();
    mpStage(label + ' 100%');
  }
  try {
    if (window.caches && location.protocol === 'https:') {
      const c = await caches.open(MP_CACHE);
      await c.put(url, new Response(blob, { headers: { 'content-type': ctype || 'application/octet-stream' } }));
    }
  } catch (e) { /* 缓存失败不影响使用 */ }
  return blob;
}
/* 多镜像竞速下载：全部并发，谁先完成用谁，其余中止 */
async function mpFetch(urls, label) {
  const list = Array.isArray(urls) ? urls : [urls];
  const hit = await mpCacheHit(list);
  if (hit) { mpStage(label + ' 已缓存 ✓'); return hit.blob; }
  if (list.length === 1) return mpFetchOne(list[0], label, null);
  const ctrls = list.map(() => new AbortController());
  const race = { got: 0 };
  const attempts = list.map((u, i) => mpFetchOne(u, label, { ctrl: ctrls[i], race }));
  attempts.forEach((p) => p.catch(() => { /* 败者静默 */ }));
  let blob;
  try {
    blob = await Promise.any(attempts);
  } finally {
    ctrls.forEach((c) => { try { c.abort(); } catch (e) { /* 已结束则无效 */ } });
  }
  return blob;
}
/* 给每个加载阶段加超时，避免 GPU 初始化等环节“永远卡住” */
function withTimeout(p, ms, label) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(label + ' 超时(' + Math.round(ms / 1000) + 's)')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
async function buildHandModel() {
  const hasWebGL = (() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  })();
  window.__mpLog = [];
  const mpWarn = (m) => { window.__mpLog.push(String(m && m.message ? m.message : m)); console.warn(m); };
  for (const s of mpSources()) {
    try {
      let mod, fileset, modelUrl;
      if (s.classic) {
        mpStage('加载手势模块 (' + s.label + ')…');
        mod = await withTimeout(import(s.bundle), 15000, s.label + ' 模块');
        fileset = await withTimeout(mod.FilesetResolver.forVisionTasks(s.wasmBase), 20000, s.label + ' wasm');
        modelUrl = s.model;
      } else {
        const bb = await mpFetch(s.bundle, '手势模块');
        mod = await import(URL.createObjectURL(bb));
        const bj = await mpFetch(s.wasmJs, '推理引擎');
        const bw = await mpFetch(s.wasmBin, '推理内核');
        const bm = await mpFetch(s.model, '手势模型');
        fileset = { wasmLoaderPath: URL.createObjectURL(bj), wasmBinaryPath: URL.createObjectURL(bw) };
        modelUrl = URL.createObjectURL(bm);
      }
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: modelUrl, delegate: delegate },
        runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      for (const dg of hasWebGL ? ['GPU', 'CPU'] : ['CPU']) {
        try {
          mpStage('初始化手势模型 (' + s.label + ' · ' + dg + ' 加速)…');
          landmarker = await withTimeout(
            mod.HandLandmarker.createFromOptions(fileset, opts(dg)),
            dg === 'GPU' ? 15000 : 20000,
            dg + ' 初始化'
          );
          mpStage('手势追踪已就绪 (' + s.label + ' · ' + dg + ')');
          toast('🫳 手势识别已就绪 (' + s.label + ' · ' + dg + ')');
          return;
        } catch (e) {
          mpWarn('landmarker init failed: ' + dg + ' — ' + (e && e.message ? e.message : e));
          if (dg === 'GPU') mpStage('GPU 加速不可用，切换 CPU 模式…');
        }
      }
    } catch (e) {
      mpWarn('mediapipe source failed: ' + s.label + ' — ' + (e && e.message ? e.message : e));
      mpStage(s.label + ' 加载失败，尝试下一来源…');
    }
  }
  mpStage('手势模型不可用 · 鼠标/触控模式');
  toast('手势模型加载失败，已启用鼠标模拟模式');
}
/* 页面打开即开始预载（不等待点击开始 / 摄像头授权） */
mpReadyPromise = buildHandModel().catch((e) => console.warn('model preload:', e));
(function mpPreLine() {
  const tip = document.querySelector('#startOverlay .tip');
  if (tip && !document.getElementById('mpPre')) {
    const d = document.createElement('div');
    d.id = 'mpPre';
    d.style.cssText = 'margin-top:8px;font-size:12.5px;color:#f3cf8a;letter-spacing:1px';
    tip.parentNode.insertBefore(d, tip.nextSibling);
  }
})();
async function initCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false
    });
    videoEl.srcObject = stream;
    await videoEl.play();
    camOK = true;
    if (!landmarker) mpStage('摄像头已连接 · 等待手势模型预载…');
    await mpReadyPromise;
  } catch (e) {
    console.warn('camera failed', e);
    demoMode();
  }
}
function demoMode() {
  camOK = false;
  camCard.classList.add('demo');
  camStatus.textContent = '模拟模式 · 鼠标/触控代替手势';
  stText.textContent = '模拟模式（无摄像头）';
  toast('未获取摄像头，已切换为鼠标模拟模式');
}
function detect(now) {
  if (!landmarker || !camOK || videoEl.readyState < 2 || !videoEl.videoWidth) return;
  if (videoEl.currentTime === lastVT) return;
  lastVT = videoEl.currentTime;
  let res;
  try { res = landmarker.detectForVideo(videoEl, now); } catch (e) { return; }
  if (res && res.landmarks && res.landmarks.length) {
    handsRaw = res.landmarks;
    /* 手数变化时重置滤波器组，避免换手/丢手时跳变 */
    if (handsRaw.length !== lastHandCount) { lmFilters.clear(); pnSmooth = -1; }
    lastHandCount = handsRaw.length;
    handsScreen = handsRaw.map((lms, hi) => {
      let bank = lmFilters.get(hi);
      if (!bank || bank.length !== lms.length * 2) {
        bank = [];
        for (let k = 0; k < lms.length * 2; k++) bank.push(new OneEuro(1.5, 0.02));
        lmFilters.set(hi, bank);
      }
      return lms.map((p, li) => ({
        x: bank[li * 2].f((1 - p.x) * W, now),
        y: bank[li * 2 + 1].f(p.y * H, now)
      }));
    });
    lastHandT = time;
    chooseActive();
    handleHandGestures();
  }
}
function chooseActive() {
  let best = 0, bs = -1;
  for (let i = 0; i < handsScreen.length; i++) {
    const l = handsScreen[i];
    const scale = Math.hypot(l[0].x - l[9].x, l[0].y - l[9].y);
    const pn = Math.hypot(l[4].x - l[8].x, l[4].y - l[8].y) / Math.max(1, scale);
    if (pn < 0.3) { activeIdx = i; return; }
    if (scale > bs) { bs = scale; best = i; }
  }
  activeIdx = best;
}
function handleHandGestures() {
  const l = handsScreen[activeIdx];
  if (!l) return;
  const wrist = l[0];
  const scale = Math.max(1, Math.hypot(l[9].x - wrist.x, l[9].y - wrist.y));
  const pnRaw = Math.hypot(l[4].x - l[8].x, l[4].y - l[8].y) / scale;
  /* 捏合距离轻量平滑，配合滞回阈值消除临界抖动 */
  if (pnSmooth < 0) pnSmooth = pnRaw; else pnSmooth += (pnRaw - pnSmooth) * 0.55;
  const pn = pnSmooth;
  /* 捏合（滞回） */
  if (!handPinchOn && pn < 0.30) { handPinchOn = true; setPinch(true, 'hand'); }
  else if (handPinchOn && pn > 0.44) { handPinchOn = false; setPinch(false, 'hand'); }
  /* 手指伸直判定 */
  const ext = (tip, pip) => Math.hypot(l[tip].x - wrist.x, l[tip].y - wrist.y) > Math.hypot(l[pip].x - wrist.x, l[pip].y - wrist.y) * 1.12;
  const e8 = ext(8, 6), e12 = ext(12, 10), e16 = ext(16, 14), e20 = ext(20, 18);
  let cls = 'none';
  if (e8 && e12 && !e16 && !e20 && pn > 0.5) cls = 'v';
  else if (!e8 && !e12 && !e16 && !e20) cls = 'fist';
  else if (e8 && e12 && e16 && e20 && pn > 0.45) cls = 'palm';
  if (cls === gClass) gFrames++;
  else { gClass = cls; gFrames = 0; if (cls !== 'palm') palmHold = 0; }
  if (cls === 'palm') {
    palmC = { x: (l[0].x + l[5].x + l[9].x + l[13].x + l[17].x) / 5, y: (l[0].y + l[5].y + l[9].y + l[13].y + l[17].y) / 5 };
    if (gFrames > 4) palmHold += dtGlobal;
    if (palmHold > 0.45 && time - lastPalmT > 3.2) { lastPalmT = time; palmHold = 0; explodeBurst(); }
  } else palmC = null;
  if (cls === 'v' && gFrames === 4 && time - lastThemeT > 1.2) { lastThemeT = time; setTheme(themeIdx + 1); }
  if (cls === 'fist' && gFrames === 7 && time - lastFistT > 1.8) {
    lastFistT = time;
    if (burstPhase === 1) regatherBurst(); else volley();
  }
  /* 快速左右挥手 → 切换形态 */
  const ix = l[8].x;
  if (lastLX >= 0) {
    const vx = (ix - lastLX) / Math.max(0.016, time - lastLXT);
    if (Math.abs(vx) > W * 0.9) {
      const d = vx > 0 ? 1 : -1;
      if (d !== vxDir) {
        flips = (time - flipT < 1.5) ? flips + 1 : 1;
        vxDir = d; flipT = time;
        if (flips >= 2 && time - lastFormT > 2.2) { lastFormT = time; flips = 0; cycleForm(); }
      }
    }
  }
  lastLX = ix; lastLXT = time;
  /* 手部光标 */
  const mid = { x: (l[4].x + l[8].x) / 2, y: (l[4].y + l[8].y) / 2 };
  handCursor = handPinchOn ? mid : l[8];
  /* 手掌左右位置 → 树体旋转跟随 */
  handYawTarget = ((l[8].x / W) - 0.5) * 1.15;
}

/* ---------------- 更新 ---------------- */
let dtGlobal = 0.016;
function update(dt) {
  dtGlobal = dt;
  /* 颜色向目标主题过渡 */
  const th = THEMES[themeIdx];
  const k = Math.min(1, dt * 2.2);
  for (let i = 0; i < 3; i++) skyCur[i] = mixRGB(skyCur[i], th.skyRGB[i], k);
  starCur = mixRGB(starCur, th.starRGB, k);
  garlandCur = mixRGB(garlandCur, th.garlandRGB, k);
  for (let i = 0; i < 3; i++) auroraCur[i] = hueLerp(auroraCur[i], th.aurora[i], k);
  starHueCur = hueLerp(starHueCur, th.rainbow ? (time * 26) % 360 : th.starHue, k);

  lightP.forEach((L) => {
    if (L.rainbow) { L.h = (L.baseH + time * 26) % 360; L.s = 100; return; }
    if (L.mix < 1) {
      if (L.delay > 0) { L.delay -= dt; return; }
      L.mix = Math.min(1, L.mix + dt * 1.7);
      const e = easeInOut(L.mix);
      L.h = hueLerp(L.h0, L.hT, e);
      L.s = lerp(L.s0, L.sT, e);
    }
  });
  baubles3.forEach((b) => {
    if (b.rainbow) { b.c = hsl2rgb((b.idx * 31 + time * 26) % 360, 88, 62); return; }
    if (b.mix < 1) {
      if (b.delay > 0) { b.delay -= dt; return; }
      b.mix = Math.min(1, b.mix + dt * 1.8);
      b.c = mixRGB(b.c0, b.tT, easeInOut(b.mix));
    }
  });

  /* 旋转：捏合拖动（带速度采样）→ 惯性甩动 → 弹性弯枝 */
  if (!handsScreen || time - lastHandT > 0.6) handYawTarget = 0;
  if (pinch && dragRef && !carrying) {
    const targetYaw = dragRef.yaw0 + (cursor.x - dragRef.x0) * 0.009;
    yawVel = ((targetYaw - yaw) / Math.max(dt, 0.001)) * 0.4 + yawVel * 0.6;
    yawVel = clamp(yawVel, -7, 7);
    yaw = targetYaw;
    lastInteract = time;
  } else {
    if (Math.abs(yawVel) > 0.02) {
      yaw += yawVel * dt;
      yawVel *= Math.exp(-1.05 * dt);
      lastInteract = time;
    } else yawVel = 0;
    if (buildT0 >= 0 && !buildDone) yaw += 0.22 * dt;
    else if (time - lastInteract > 2.5) yaw += 0.14 * dt;
  }
  handYawCur += (handYawTarget - handYawCur) * Math.min(1, dt * 3);
  /* 弯枝弹簧：快转时树梢滞后，松手后阻尼回弹 */
  const bendTarget = clamp(-yawVel * 0.045, -0.3, 0.3);
  bendCur += (bendTarget - bendCur) * Math.min(1, dt * 4.5);

  /* ---- 形态可见度 / 炸裂 / 运镜 状态机 ---- */
  frameTick++;
  const tvT = (formIdx === 0 && burstPhase === 0) ? 1 : 0;
  treeVis += (tvT - treeVis) * Math.min(1, dt * 3.4);
  if (morphT0 >= 0 && time - morphT0 > MORPH_MS / 1000 + 0.05) morphT0 = -9;
  if (burstPhase === 1) {
    /* 粒子在星空中自由漂浮（阻尼 + 柔流场 + 软边界） */
    for (let pool = 0; pool < 5; pool++) {
      const B = boffArr(pool);
      const n = POOL_N[pool];
      for (let i = 0; i < n; i++) {
        const j = i * 6;
        const dr = Math.exp(-0.5 * dt);
        B[j + 3] *= dr; B[j + 4] *= dr; B[j + 5] *= dr;
        B[j + 3] += Math.sin(B[j + 1] * 0.012 + time * 0.8 + i * 0.37) * 34 * dt;
        B[j + 4] += (Math.cos(B[j] * 0.01 + time * 0.6 + i * 0.21) * 26 - 14) * dt;
        B[j + 5] += Math.sin(B[j] * 0.009 - time * 0.5 + i * 0.11) * 30 * dt;
        B[j] += B[j + 3] * dt; B[j + 1] += B[j + 4] * dt; B[j + 2] += B[j + 5] * dt;
        const ddx = B[j], ddy = B[j + 1] + treeH * 0.52, ddz = B[j + 2];
        const dd = Math.hypot(ddx, ddy, ddz);
        const lim = maxR * 3.3;
        if (dd > lim) {
          const f2 = (1 - lim / dd) * 0.6;
          B[j] -= ddx * f2; B[j + 1] -= ddy * f2; B[j + 2] -= ddz * f2;
        }
      }
    }
    /* 爱心轨迹（金色 + 玫粉双 emitter）与环形光带 */
    if (time < burstT0 + 2.6) {
      const scH = maxR * 0.05;
      for (let e2 = 0; e2 < 2; e2++) {
        const tH = ((time * 0.85 + e2 * 0.5) % 1) * TAU;
        const hxH = 16 * Math.pow(Math.sin(tH), 3);
        const hyH = 13 * Math.cos(tH) - 5 * Math.cos(2 * tH) - 2 * Math.cos(3 * tH) - Math.cos(4 * tH);
        sparks.push({ x: cx + hxH * scH + rand(-8, 8), y: treeTopY + treeH * 0.42 - hyH * scH + rand(-8, 8), vx: rand(-14, 14), vy: rand(-24, 4), t: 0, life: rand(0.5, 0.95), hue: e2 ? 320 : 45, sz: rand(1.2, 2.4) });
      }
    }
    if (time >= nextRingT) {
      nextRingT = time + 0.85;
      rings.push({ x: cx, y: treeTopY + treeH * 0.42, r: 26, v: rand(300, 540), a: 0.4 });
    }
  }
  /* 炸裂的照片卡片：飞向镜头 / 磁吸归位 */
  for (let i = debrisP.length - 1; i >= 0; i--) {
    const d = debrisP[i];
    d.t += dt;
    if (burstPhase === 1) {
      d.rot += d.vr * dt;
      const dr2 = Math.exp(-0.45 * dt);
      d.vx *= dr2; d.vy *= dr2; d.vz *= dr2;
      d.vx += Math.sin(d.y * 0.01 + time + i) * 30 * dt;
      d.vy += (Math.cos(d.x * 0.008 + time * 0.7 + i) * 24 - 8) * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.z < -pjF * 0.75) debrisP.splice(i, 1);
    } else {
      const e3 = easeInOut(clamp((time - d.retT) / 0.7, 0, 1));
      d.x = lerp(d.sx, d.tx, e3); d.y = lerp(d.sy, d.ty, e3); d.z = lerp(d.sz2, d.tz, e3);
      if (e3 >= 1 && !d.arr) {
        d.arr = true;
        const pr2 = pjF / (pjF + d.tz);
        sparkleBurst(cx + d.tx * pr2, pjPivotY + (d.ty + pjPivotUp) * pr2, 45, 9, 80);
        popSfx(0.35);
        debrisP.splice(i, 1);
      }
    }
  }
  /* 磁吸聚合完成 → 巨星重新点亮 */
  if (burstPhase === 2 && time > regatherT0 + 2.1) {
    burstPhase = 0;
    for (let pool = 0; pool < 5; pool++) if (boffA[pool]) boffA[pool].fill(0);
    debrisP.length = 0;
    const Ps = projAng(0, -treeH - 16, 0, pjYaw, pjF, pjPivotY, pjPivotUp);
    sparkleBurst(Ps[0], Ps[1], starHueCur, 90, 250);
    rings.push({ x: Ps[0], y: Ps[1], r: 10, v: 640, a: 0.9 });
    rings.push({ x: Ps[0], y: Ps[1], r: 4, v: 400, a: 0.8 });
    flashA = 0.85; shakeA = 9; boom(0.7);
    bell(523, 1.2, 0.8, 0); bell(659, 1.1, 0.7, 0.1); bell(784, 1.1, 0.7, 0.2); bell(1046, 1.5, 0.9, 0.32);
    showPhase('⭐ 巨星重新点亮');
    toast('✨ 星光归来 · 圣诞树重组完成');
  }
  updateCam(dt);
  /* 按住照片拖动 → 转为抓取；轻点则打开回忆卡 */
  if (pressCand && !pressCand.grabbed && (Math.hypot(cursor.x - pressCand.x, cursor.y - pressCand.y) > 16 || time - pressCand.t > 0.55)) {
    pressCand.grabbed = true;
    const oi = ornaments.indexOf(pressCand.o);
    if (oi >= 0) ornaments.splice(oi, 1);
    carrying = { item: { thumb: pressCand.o.thumb, full: pressCand.o.full, taken: true }, from: -1, rehang: true };
    popSfx(0.8);
    pressCand = null;
  }
  /* 底部诗句（固定文案，不再轮播任何个人信息） */
  if (sparks.length > 900) sparks.splice(0, sparks.length - 900);

  /* 冲击波光环 */
  for (let i = rings.length - 1; i >= 0; i--) {
    const rg = rings[i];
    rg.r += rg.v * dt;
    rg.a -= dt * 1.4;
    if (rg.a <= 0) rings.splice(i, 1);
  }

  /* 生长仪式分幕字幕 */
  if (buildT0 >= 0 && !buildDone) {
    const p = buildP();
    let idx = -1;
    for (let i = 0; i < PHASES.length; i++) if (p >= PHASES[i][0]) idx = i;
    if (idx !== phaseIdx && idx >= 0) {
      phaseIdx = idx;
      phaseTimer = 1.9;
      const el = $('#phase');
      el.textContent = PHASES[idx][1];
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }
  }
  if (phaseTimer > 0) {
    phaseTimer -= dt;
    if (phaseTimer <= 0) $('#phase').classList.remove('show');
  }

  /* 雪 */
  wind = Math.sin(time * 0.35) * 14;
  for (const f of flakes) {
    f.y += f.vy * f.depth * dt;
    f.x += (wind * f.depth + Math.sin(time * 0.8 + f.ph) * 10) * dt;
    if (f.y > groundY + 30) { f.y = -10; f.x = rand(0, W); }
    if (f.x > W + 12) f.x = -12; else if (f.x < -12) f.x = W + 12;
  }
  /* 火花 */
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.t += dt;
    if (s.t >= s.life) { sparks.splice(i, 1); continue; }
    s.vy += 260 * dt;
    const dr = Math.exp(-1.1 * dt);
    s.vx *= dr; s.vy *= dr;
    s.x += s.vx * dt; s.y += s.vy * dt;
  }
  /* 火箭 */
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    if (r.delay > 0) { r.delay -= dt; continue; }
    if (!r.live) { r.live = true; r.vy = -rand(H * 0.62, H * 0.8); }
    r.y += r.vy * dt;
    r.vy += H * 0.5 * dt;
    if (Math.random() < 0.6) sparks.push({ x: r.x + rand(-2, 2), y: r.y, vx: rand(-15, 15), vy: rand(0, 40), t: 0, life: rand(0.2, 0.4), hue: r.hue, sz: rand(0.8, 1.4) });
    if (r.vy >= -40 || r.y <= r.ty) { explodeRocket(r); rockets.splice(i, 1); }
  }
  /* 掉落照片 */
  for (let i = ghosts.length - 1; i >= 0; i--) {
    ghosts[i].t += dt; ghosts[i].y += 210 * dt;
    if (ghosts[i].t > 0.8) ghosts.splice(i, 1);
  }
  /* 光标轨迹 */
  const tgt = handCursor || mouse;
  const kk = 1 - Math.exp(-13 * dt);
  cursor.x += (tgt.x - cursor.x) * kk;
  cursor.y += (tgt.y - cursor.y) * kk;
  trail.push({ x: cursor.x, y: cursor.y, t: time });
  while (trail.length && time - trail[0].t > 0.45) trail.shift();

  /* 托盘悬停高亮 */
  let hot = -1;
  if (!carrying && started) {
    hot = hitTray(cursor);
    if (hot >= 0 && trayItems[hot] && trayItems[hot].taken) hot = -1;
  }
  if (hot !== lastHot) {
    Array.from(trayItemsEl.children).forEach((el, i) => el.classList.toggle('hot', i === hot));
    lastHot = hot;
  }

  /* 构建进度 */
  const p = buildP();
  if (buildT0 >= 0) {
    buildDone = p >= 1;
    if (p >= 0.97 && !titleShown) { titleShown = true; titleEl.classList.add('show'); }
    /* 圣诞树生成完毕后，摄像头小窗才登场 */
    if (buildDone && !camCardShown) {
      camCardShown = true;
      buildDoneAt = performance.now();
      camCard.classList.add('show');
      if (isMobile) toast('📱 手机模式：右上 🖐 与右下 📷 面板，点标题可收起/展开');
    }
  }
  if (flashA > 0.001) flashA *= Math.exp(-3.2 * dt);

  /* FPS 与降级 */
  fpsAcc += dt; fpsCnt2++;
  if (performance.now() - fpsT0 > 500) {
    checkSize();
    const winMs = performance.now() - fpsT0;
    fpsShown = winMs > 50 ? Math.round(fpsCnt2 * 1000 / winMs) : fpsShown;
    fpsAcc = 0; fpsCnt2 = 0; fpsT0 = performance.now();
    stFps.textContent = fpsShown + ' FPS';
    /* 自动华丽度调节 */
    if (fpsShown < 33 && time > 8) {
      slowCnt++;
      if (slowCnt > 4) {
        slowCnt = 0;
        if (luxAuto > 0) { luxAuto--; toast('粒子密度已自动调至 ' + ['奇妙', '华丽', '奢华'][luxAuto]); }
        else if (!lowFX) { lowFX = true; layoutSky(); }
      }
    } else if (fpsShown > 54) {
      slowCnt = 0;
      if (luxAuto < 2) luxAuto++;
    }
  }
  if (buildT0 >= 0) {
    stText.textContent = p < 1 ? ('魔法生成中 ' + (p * BUILD_MS / 1000).toFixed(1) + 's / ' + (BUILD_MS / 1000).toFixed(1) + 's') : '圣诞快乐 · 手势已激活';
  }
}
function buildP() {
  if (buildT0 < 0) return 0;
  return clamp((performance.now() - buildT0) / BUILD_MS, 0, 1);
}
function ph(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }

/* ---------------- 绘制：天空（纯黑 + 稀疏白星） ---------------- */
function drawSky() {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);
  /* 白色细星：缓慢明暗 + 极慢漂移 */
  for (const s of starsSky) {
    const a = 0.22 + 0.5 * Math.abs(Math.sin(time * s.sp + s.ph));
    const px2 = s.x + Math.sin(time * 0.018 + s.ph) * 5;
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(px2, s.y, s.r, 0, TAU); ctx.fill();
  }
}

/* ---------------- 绘制：3D 粒子圣诞树 ---------------- */
function projAng(lx, ly, lz, ang, fLen, pivotY, pivotUp) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const wx = lx * c + lz * s;
  const wz = -lx * s + lz * c;
  const pr = fLen / (fLen + wz);
  return [cx + wx * pr, pivotY + (ly + pivotUp) * pr, wz, pr];
}
function pPos(u, phi, q, yawBase, fLen, pivotY, pivotUp, swirl) {
  const r = coneR(u) * q;
  const a = phi + (swirl || 0);
  return projAng(Math.sin(a) * r, -u * treeH, Math.cos(a) * r, yawBase + bendCur * u, fLen, pivotY, pivotUp);
}
function fogOf(z) { return clamp(1.12 - z / (maxR * 1.5), 0.22, 1); }

function drawTree(p) {
  if (p <= 0) return;
  const sway = Math.sin(time * 0.55) * 0.01;
  const par = (cursor.x / W - 0.5) * -10;
  const treeBreathe = 0.95 + 0.05 * Math.sin(time * 0.5); /* 整树统一缓慢呼吸，亮度波动 ≤10% */
  ctx.save();
  ctx.translate(cx + par, treeBottomY);
  ctx.rotate(sway * 0.7);
  ctx.translate(-cx, -treeBottomY);

  /* 环境光晕（克制，随整树呼吸） */
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.08 * treeBreathe;
  const hspr = glowSprite(starHueCur, 60);
  ctx.drawImage(hspr, cx - maxR * 1.7, treeTopY + treeH * 0.42 - maxR * 1.7, maxR * 3.4, maxR * 3.4);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  /* 树干 */
  const trunkP = ph(p, 0, 0.10);
  if (trunkP > 0 && treeVis > 0.02) {
    ctx.save();
    ctx.globalAlpha = treeVis;
    ctx.translate(cx, groundY + 18);
    ctx.scale(1, easeOutCubic(trunkP));
    ctx.translate(-cx, -(groundY + 18));
    const tg = ctx.createLinearGradient(cx - maxR * 0.1, 0, cx + maxR * 0.1, 0);
    tg.addColorStop(0, '#24160b'); tg.addColorStop(0.5, '#4a2c17'); tg.addColorStop(1, '#24160b');
    ctx.fillStyle = tg;
    ctx.fill(trunkPath);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.4;
    ctx.stroke(barkPath);
    ctx.restore();
  }
  /* 树影 */
  ctx.globalAlpha = treeVis;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 4, maxR * 0.8 * easeOutCubic(trunkP), 12, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  /* ---- 3D 投影参数（弯枝按高度逐粒子生效） ---- */
  const yawBase = yaw + handYawCur;
  const fLen = treeH * 2.2, pivotY = treeBottomY - treeH * 0.42, pivotUp = treeH * 0.42;
  pjYaw = yawBase; pjF = fLen; pjPivotY = pivotY; pjPivotUp = pivotUp;
  const lux = luxF();
  const slowSpin = ((morphT0 < 0 && formIdx !== 0) || burstPhase !== 0) ? time * 0.05 : 0;
  const flow = ((time * 0.15) % 1.3) - 0.05;

  let n = 0;
  const push = (z, kind, ref, sx, sy, pr, pop) => {
    let e = drawPool[n];
    if (!e) { e = { z: 0, kind: 0, ref: null, sx: 0, sy: 0, pr: 1, pop: 1 }; drawPool[n] = e; }
    e.z = z; e.kind = kind; e.ref = ref; e.sx = sx; e.sy = sy; e.pr = pr; e.pop = pop;
    n++;
  };

  /* 缎带（分段深度透明） */
  if (treeVis > 0.02) drawGarlands3D(p, yawBase, fLen, pivotY, pivotUp);

  /* 树冠粒子（螺旋汇聚 → 可变换为花环/爱心/星环/雪花形态） */
  const foliCap = (FOLIAGE_N * lux) | 0;
  const LL0 = locArr(0);
  const morphing = morphT0 >= 0;
  for (let i = 0; i < foliCap; i++) {
    const F = foliageP[i];
    const tt = p >= 1 ? 1 : ph(p, F.d, F.d + 0.30);
    if (tt <= 0) continue;
    const q = F.q * (1 + (1 - tt) * 1.1);
    const cone = coneLocal(F.u, F.phi, q, (1 - tt) * 1.2);
    let loc = formLocal(0, i, cone, F);
    if (burstPhase !== 0) loc = burstLocal(0, i, loc);
    LL0[i * 3] = loc[0]; LL0[i * 3 + 1] = loc[1]; LL0[i * 3 + 2] = loc[2];
    const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
    if (lowFX && P[2] > maxR * 0.25 && (i & 1)) continue;
    push(P[2], 0, F, P[0], P[1], P[3], tt);
    if (morphing && (i % 37) === (frameTick % 37)) {
      sparks.push({ x: P[0], y: P[1], vx: rand(-20, 20), vy: rand(-30, 10), t: 0, life: 0.35, hue: 45, sz: 1.4 });
    }
    if (burstPhase === 2 && (i % 53) === (frameTick % 53)) {
      sparks.push({ x: P[0], y: P[1], vx: rand(-14, 14), vy: rand(-18, 8), t: 0, life: 0.4, hue: 45, sz: 1.2 });
    }
  }
  /* 彩灯粒子（双螺旋 + 星散，暖金光流自下而上，点亮时奏响音阶） */
  const lightCap = (LIGHT_N * Math.max(lux, 0.6)) | 0;
  const LL1 = locArr(1);
  for (let i = 0; i < lightCap; i++) {
    const L = lightP[i];
    const tt = p >= 1 ? 1 : ph(p, L.d, L.d + 0.10);
    if (tt <= 0) continue;
    const q = L.q * (1 + (1 - tt) * 1.0);
    const cone = coneLocal(L.u, L.phi, q, (1 - tt) * 1.4);
    let loc = formLocal(1, i, cone, L);
    if (burstPhase !== 0) loc = burstLocal(1, i, loc);
    LL1[i * 3] = loc[0]; LL1[i * 3 + 1] = loc[1]; LL1[i * 3 + 2] = loc[2];
    const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
    if (!L.popped && tt >= 1) {
      L.popped = true;
      sparkleBurst(P[0], P[1], L.h, 4, 50);
      if (i % 18 === 0) popSfx(0.2);
      if (i % 60 === 0) { tone(PENTA[noteIdx % PENTA.length], 0.6, 0.09); noteIdx++; }
    }
    const du2 = Math.abs(L.u - flow);
    L._fb = du2 < 0.12 ? 1 - du2 / 0.12 : 0;
    push(P[2], 1, L, P[0], P[1], P[3], easeOutCubic(tt));
  }
  /* 星尘 */
  const dustCap = (DUST_N * lux) | 0;
  const LL2 = locArr(2);
  for (let i = 0; i < dustCap; i++) {
    const D = dustP[i];
    const tt = p >= 1 ? 1 : ph(p, D.d, D.d + 0.5);
    if (tt <= 0) continue;
    const phi = D.phi + time * D.om;
    const ly = -D.u * treeH + Math.sin(time * 0.7 + D.ph) * 7;
    const r = coneR(D.u) * D.q;
    const cone = [Math.sin(phi) * r, ly, Math.cos(phi) * r];
    let loc = formLocal(2, i, cone, D);
    if (burstPhase !== 0) loc = burstLocal(2, i, loc);
    LL2[i * 3] = loc[0]; LL2[i * 3 + 1] = loc[1]; LL2[i * 3 + 2] = loc[2];
    const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
    push(P[2], 2, D, P[0], P[1], P[3], tt);
  }
  /* 星群粒子 */
  const LL4 = locArr(4);
  for (let i = 0; i < starP.length; i++) {
    const S = starP[i];
    const tt = p >= 1 ? 1 : ph(p, S.d, S.d + 0.12);
    if (tt <= 0) continue;
    const cone = [S.lx * (1 + (1 - tt) * 2.5), S.ly + (1 - tt) * treeH * 0.2, S.lz * (1 + (1 - tt) * 2.5)];
    let loc = formLocal(4, i, cone, S);
    if (burstPhase !== 0) loc = burstLocal(4, i, loc);
    LL4[i * 3] = loc[0]; LL4[i * 3 + 1] = loc[1]; LL4[i * 3 + 2] = loc[2];
    const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
    push(P[2], 5, S, P[0], P[1], P[3], easeOutCubic(tt));
  }
  /* 装饰球 */
  const LL3 = locArr(3);
  for (let i = 0; i < baubles3.length; i++) {
    const b = baubles3[i];
    const tt = p >= 1 ? 1 : ph(p, b.at, b.at + 0.10);
    if (tt <= 0) continue;
    const cone = coneLocal(b.u, b.phi, 0.98, (1 - tt) * 1.4);
    let loc = formLocal(3, i, cone, b);
    if (burstPhase !== 0) loc = burstLocal(3, i, loc);
    LL3[i * 3] = loc[0]; LL3[i * 3 + 1] = loc[1]; LL3[i * 3 + 2] = loc[2];
    const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
    if (!b.popped && tt >= 1) {
      b.popped = true;
      sparkleBurst(P[0], P[1], rgb2hue(b.c), 5, 60);
    }
    push(P[2], 3, b, P[0], P[1], P[3], easeOutCubic(tt));
  }
  /* 照片挂饰（树点亮后依次浮现；记忆花环 / 各形态下重新编排） */
  if (p >= 1 && burstPhase === 0) {
    const nO = ornaments.length;
    const eM = morphing ? easeInOut(clamp((time - morphT0) / (MORPH_MS / 1000), 0, 1)) : 1;
    for (let i = 0; i < nO; i++) {
      const o = ornaments[i];
      o.idx = i; /* 管理模式编号 */
      const bornAt = buildDoneAt + 300 + i * 110;
      const scO = easeOutCubic(clamp((performance.now() - bornAt) / 420, 0, 1));
      if (scO <= 0) continue;
      const cone = coneLocal(o.u, o.phi, 1.0, 0);
      let base = cone;
      if (o.hx !== undefined && (formFrom !== 0 || morphing)) base = [o.hx, o.hy, o.hz];
      const tg = FORMS[formIdx].id === 'tree' ? cone : (photoFormTarget(i, nO, FORMS[formIdx].id) || cone);
      let loc;
      if (!morphing) loc = tg;
      else loc = [lerp(base[0], tg[0], eM), lerp(base[1], tg[1], eM), lerp(base[2], tg[2], eM)];
      o.lx = loc[0]; o.ly = loc[1]; o.lz = loc[2];
      const P = projAng(loc[0], loc[1], loc[2], yawBase + bendCur * bendU(loc[1]) + slowSpin, fLen, pivotY, pivotUp);
      push(P[2], 4, o, P[0], P[1], P[3], scO);
    }
  }

  /* 深度排序（远→近）绘制；逐元素捕获异常——单个元素出错只跳过它自己，绝不中断整帧 */
  drawOrder.length = n;
  for (let i = 0; i < n; i++) drawOrder[i] = i;
  drawOrder.sort((a, b) => drawPool[b].z - drawPool[a].z);
  for (let oi = 0; oi < n; oi++) {
    const e = drawPool[drawOrder[oi]];
    try {
      switch (e.kind) {
      case 0: { /* 绿叶离散粒子层：独立圆点、无填充无光斑，lighter 但发光范围极小 */
        const F = e.ref;
        const fog = fogOf(e.z);
        const pal = formPal();
        let fc;
        if (pal && treeVis < 0.98) {
          const m2 = (1 - treeVis) * pal.mix;
          fc = hsl2rgb(hueLerp(F.hs, pal.hues[F.fi], m2), lerp(F.ss, 40, m2), lerp(F.ll, 32, m2 * 0.8));
        } else {
          fc = hsl2rgb(F.hs, F.ss, F.ll);
        }
        const breathe = 0.9 + 0.1 * Math.sin(time * 0.8 + F.s1 * TAU);
        const floatY = Math.sin(time * 0.7 + F.s2 * TAU) * 1.0;
        const r = Math.min(1.2, F.sz * e.pr);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fog * F.a * breathe;
        ctx.fillStyle = rgbCss(fc);
        ctx.beginPath(); ctx.arc(e.sx, e.sy + floatY, r, 0, TAU); ctx.fill();
        /* 极轻微柔边（透明度已极低，视觉上几乎不可察） */
        ctx.globalAlpha = fog * F.a * 0.18 * breathe;
        ctx.beginPath(); ctx.arc(e.sx, e.sy + floatY, r + 0.8, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 1: { /* 暖金灯珠串：离散灯珠、黑底留隙连成树形；三层亮度（亮金灯芯/暖金中层/极窄柔光晕），随机错位舒缓微闪 */
        const L = e.ref;
        const fa = fogOf(e.z);
        const fbv = L._fb || 0;
        /* 每颗灯珠独立频率与相位的轻微明暗闪烁（不同步频闪） */
        const puls = 0.88 + 0.12 * Math.sin(time * L.fs + L.ph);
        /* 近大远小：底部略大、树梢略小；顶端锥面汇聚处进一步减淡，防止叠成一团亮斑 */
        const taper = 1.12 - 0.35 * L.u;
        const topDim = L.u > 0.6 ? 1 - ((L.u - 0.6) / 0.4) * 0.55 : 1;
        const d = BEAD_D * taper * e.pr * e.pop * (1 + fbv * 0.18);
        const A = fa * puls * treeBreathe * topDim;
        /* 外层一圈极窄柔光晕：半径不超过灯珠直径 1.5 倍；
           树梢 28% 高度内省去光晕，避免锥面汇聚处的光晕联合体（保持黑底空隙） */
        if (L.u <= 0.72) {
          const halo = d * BEAD_HALO;
          ctx.globalAlpha = A * 0.28;
          ctx.drawImage(glowSprite(44, 88), e.sx - halo / 2, e.sy - halo / 2, halo, halo);
        }
        /* 中层暖金 */
        ctx.fillStyle = BEAD_MID;
        ctx.globalAlpha = A * 0.5;
        ctx.beginPath(); ctx.arc(e.sx, e.sy, d * 0.72, 0, TAU); ctx.fill();
        /* 灯芯亮金 */
        ctx.fillStyle = BEAD_CORE;
        ctx.globalAlpha = Math.min(1, A * 1.1);
        ctx.beginPath(); ctx.arc(e.sx, e.sy, d * 0.42, 0, TAU); ctx.fill();
        break;
      }
      case 2: { /* 暖金微尘 */
        const D = e.ref;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.4 + D.ph));
        const s = D.sz * 2.2 * e.pr;
        ctx.globalAlpha = fogOf(e.z) * tw * 0.4 * e.pop * treeBreathe;
        ctx.drawImage(glowSprite(44, 80), e.sx - s / 2, e.sy - s / 2, s, s);
        break;
      }
      case 3:
        drawBauble3D(e, fogOf(e.z));
        break;
      case 4: /* 照片是画面主体：雾化削弱，背面照片也保持可读 */
        drawOrnament3D(e, 0.42 + 0.58 * fogOf(e.z));
        break;
      case 5: { /* 星群（暖白微光，随整树呼吸） */
        const S = e.ref;
        const s = S.sz * 2.2 * e.pop * e.pr;
        ctx.globalAlpha = (0.16 + 0.2 * Math.sin(time * 1.2 + S.ph)) * fogOf(e.z) * treeBreathe;
        ctx.drawImage(glowSprite(46, 70), e.sx - s / 2, e.sy - s / 2, s, s);
        break;
      }
      }
    } catch (err) { /* 跳过出错的元素，保证本帧其余内容照常绘制 */ }
  }
  ctx.globalAlpha = 1;

  /* 暖金光流带（灯带自下而上流动的体积光，克制） */
  if (treeVis > 0.35 && p >= 1) {
    const flY = treeBottomY - flow * treeH;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.08 * treeBreathe;
    ctx.drawImage(glowSprite(44, 65), cx - maxR * 1.2, flY - maxR * 0.5, maxR * 2.4, maxR * 1.0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* 炸裂的照片卡片（放大掠过镜头） */
  if (burstPhase !== 0 && debrisP.length) {
    for (const d of debrisP) {
      const pr = clamp(pjF / (pjF + d.z), 0.3, 3.0);
      const px = cx + d.x * pr, py = pjPivotY + (d.y + pjPivotUp) * pr;
      const s = d.s * pr * (1 + Math.max(0, pr - 1) * 0.9);
      let a = 1;
      if (d.z < -pjF * 0.4) a = clamp(1 - (-d.z - pjF * 0.4) / (pjF * 0.3), 0, 1);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(d.rot);
      if (pr > 1.12) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.45;
        ctx.drawImage(glowSprite(45, 80), -s, -s, s * 2, s * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = a;
      ctx.drawImage(d.img, -s / 2, -s / 2, s, s);
      ctx.strokeStyle = pr > 1.2 ? 'rgba(255,222,150,0.95)' : 'rgba(255,236,205,0.7)';
      ctx.lineWidth = 2.5;
      rr(ctx, -s / 2, -s / 2, s, s, 9);
      ctx.stroke();
      if (pr > 1.3 && !d.fl) {
        d.fl = true;
        sparkleBurst(px, py, 45, 12, 90);
        bell(1150 + rand(-150, 250), 0.5, 0.35);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /* 礼物 */
  if (p >= 1 && treeVis > 0.25) gifts.forEach(drawGift);

  /* 树顶星最先点亮（柔和光晕 + 极细十字光纹 + 呼吸） */
  const spT = ph(p, 0.08, 0.18);
  if (spT > 0) {
    const Ps = projAng(0, -treeH - 16, 0, yawBase + bendCur, fLen, pivotY, pivotUp);
    drawStarBillboard(Ps[0], Ps[1], Ps[3], easeOutCubic(spT), spT >= 1);
  }
  if (!burstFlags.star && spT >= 1 && p < 1) {
    burstFlags.star = true;
    const Ps = projAng(0, -treeH - 16, 0, yawBase + bendCur, fLen, pivotY, pivotUp);
    sparkleBurst(Ps[0], Ps[1], starHueCur, 40, 180);
    rings.push({ x: Ps[0], y: Ps[1], r: 10, v: 420, a: 0.6 });
    flashA = 0.35;
    bell(523, 1.3, 0.9, 0); bell(659, 1.2, 0.8, 0.1); bell(784, 1.2, 0.8, 0.2); bell(1046, 1.6, 1, 0.32);
  }

  ctx.restore();
}
function drawGarlands3D(p, yawBase, fLen, pivotY, pivotUp) {
  const breathe = 0.95 + 0.05 * Math.sin(time * 0.5); /* 与整树同步的缓慢呼吸 */
  /* 缎带同样离散化：沿轨迹的细小金点串，点间留黑底空隙，杜绝连续线条感 */
  for (let s = 0; s < garlandStrands.length; s++) {
    const pts = garlandStrands[s];
    let prev = null;
    for (let j = 0; j < pts.length; j++) {
      const g = pts[j];
      const seg = p >= 1 ? 1 : ph(p, g.d, g.d + 0.10);
      if (seg <= 0) { prev = null; continue; }
      const P = pPos(g.u, g.phi, 0.97, yawBase, fLen, pivotY, pivotUp, 0);
      if (prev) {
        const fa = fogOf((P[2] + prev[2]) / 2) * breathe * treeVis;
        const n = 3; /* 段内插值小金点，保持“串”的节奏 */
        for (let k = 0; k < n; k++) {
          const t2 = ((k + 0.5) / n) * seg;
          const x = lerp(prev[0], P[0], t2), y = lerp(prev[1], P[1], t2);
          const prj = lerp(prev[3], P[3], t2);
          const r = 1.1 * prj;
          ctx.fillStyle = 'rgba(227,181,82,0.9)';
          ctx.globalAlpha = 0.42 * fa;
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          /* 极窄柔边 */
          ctx.globalAlpha = 0.12 * fa;
          ctx.beginPath(); ctx.arc(x, y, r + 1.7, 0, TAU); ctx.fill();
        }
      }
      prev = P;
    }
  }
  ctx.globalAlpha = 1;
}
function drawBauble3D(e, a) {
  const b = e.ref;
  const size = b.size * e.pop * e.pr;
  ctx.save();
  ctx.translate(e.sx, e.sy);
  ctx.globalAlpha = a;
  /* 挂线（柔和暖色） */
  ctx.strokeStyle = 'rgba(255,224,180,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -size - 8); ctx.lineTo(0, -size - 1); ctx.stroke();
  /* 红色蝴蝶结：两条缎带环 + 中心结 + 垂尾（颜色压暗、边缘柔化，不做鲜艳平面色块） */
  if (b.bow) {
    const s = size * 0.78;
    ctx.shadowColor = 'rgba(88,30,28,0.5)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = 'rgba(158,56,52,0.93)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-s * 1.15, -s * 0.85, -s * 1.25, -s * 0.1);
    ctx.quadraticCurveTo(-s * 0.6, s * 0.15, 0, s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 1.15, -s * 0.85, s * 1.25, -s * 0.1);
    ctx.quadraticCurveTo(s * 0.6, s * 0.15, 0, s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(108,38,36,0.95)';
    ctx.beginPath(); ctx.arc(0, s * 0.02, s * 0.24, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(132,46,43,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, s * 0.12); ctx.quadraticCurveTo(-s * 0.46, s * 0.85, -s * 0.28, s * 1.2);
    ctx.moveTo(s * 0.16, s * 0.12); ctx.quadraticCurveTo(s * 0.46, s * 0.85, s * 0.3, s * 1.15);
    ctx.stroke();
    /* 哑光高光（极弱） */
    ctx.fillStyle = 'rgba(255,220,215,0.10)';
    ctx.beginPath(); ctx.ellipse(-s * 0.55, -s * 0.4, s * 0.42, s * 0.2, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    return;
  }
  /* 哑光磨砂烤漆：宽域柔和漫反射，无尖锐高光点 */
  const g = ctx.createRadialGradient(-size * 0.3, -size * 0.32, size * 0.1, 0, 0, size * 1.04);
  g.addColorStop(0, rgbCss(mixRGB(b.c, [255, 244, 224], 0.38)));
  g.addColorStop(0.42, rgbCss(mixRGB(b.c, [255, 255, 255], 0.06)));
  g.addColorStop(0.78, rgbCss(b.c));
  g.addColorStop(1, rgbCss(mixRGB(b.c, [26, 16, 34], 0.4)));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, size, 0, TAU); ctx.fill();
  /* 磨砂颗粒（细微噪点，哑光质感） */
  if (mattePat === null) mattePat = speckTile(0.14);
  ctx.globalAlpha = a * 0.4;
  ctx.fillStyle = mattePat;
  ctx.beginPath(); ctx.arc(0, 0, size, 0, TAU); ctx.fill();
  ctx.globalAlpha = a;
  /* 磨砂漫反射柔光：边缘羽化的宽亮区（替代镜面椭圆） */
  const sh = ctx.createRadialGradient(-size * 0.34, -size * 0.36, 0, -size * 0.34, -size * 0.36, size * 0.62);
  sh.addColorStop(0, 'rgba(255,244,224,0.16)');
  sh.addColorStop(0.55, 'rgba(255,244,224,0.05)');
  sh.addColorStop(1, 'rgba(255,244,224,0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.arc(0, 0, size, 0, TAU); ctx.fill();
  /* 底部暖色环境反光（弥散光氛围） */
  const rl = ctx.createRadialGradient(size * 0.16, size * 0.44, 0, size * 0.16, size * 0.44, size * 0.62);
  rl.addColorStop(0, 'rgba(255,212,148,0.09)');
  rl.addColorStop(1, 'rgba(255,212,148,0)');
  ctx.fillStyle = rl;
  ctx.beginPath(); ctx.arc(0, 0, size, 0, TAU); ctx.fill();
  /* 极弱发光边（哑光球体轮廓的暖金柔边；弹出初期 size 过小则跳过，arc 负半径会抛异常毁掉整帧） */
  if (size > 1.2) {
    ctx.strokeStyle = 'rgba(242,208,150,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, size - 0.5, 0, TAU); ctx.stroke();
  }
  /* 哑光金挂扣 */
  ctx.fillStyle = 'rgba(212,176,118,0.95)';
  rr(ctx, -2.6, -size - 6, 5.2, 6, 1.6); ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawOrnament3D(e, a) {
  const o = e.ref;
  const popV = e.pop === undefined ? 1 : e.pop;
  const s = o.size * popV * e.pr;
  const age = time - o.t0;
  /* 落定后极缓慢左右微摆（幅度小、周期长）+ 轻微上下浮动 */
  const sw = 0.20 * Math.exp(-1.6 * age) * Math.cos(6.5 * age) + Math.sin(time * 0.55 + o.ph) * 0.028;
  const bob = Math.sin(time * 0.5 + o.ph * 1.7) * s * 0.022;
  const attachY = e.sy - s * 0.55;
  ctx.save();
  ctx.translate(e.sx, attachY);
  ctx.rotate(sw);
  ctx.globalAlpha = a;
  /* 外围淡金色柔光晕（极弱：照片像嵌在光里） */
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * (0.10 + 0.03 * Math.sin(time * 1.3 + o.ph));
  const gspr = glowSprite(45, 75);
  const gw = s * 1.35;
  ctx.drawImage(gspr, -gw / 2, s + 6 + bob - gw / 2, gw, gw);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = a;
  /* 细金色单线挂绳 + 哑光挂扣 */
  ctx.strokeStyle = 'rgba(232,196,140,0.62)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, s * 0.5 + bob); ctx.stroke();
  ctx.fillStyle = 'rgba(224,190,124,0.95)';
  rr(ctx, -3.5, s * 0.5 + bob - 2, 7, 6, 2); ctx.fill();
  /* 照片（圆形金边相框：圆裁 + 纸纹 + 内侧柔和压暗） */
  const py = s * 0.5 + 6 + bob;
  const cr = s / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(0, py + cr, cr, 0, TAU);
  ctx.clip();
  ctx.drawImage(o.full, -cr, py, s, s);
  if (paperPat === null) paperPat = speckTile(0.1);
  ctx.globalAlpha = a * 0.4;
  ctx.fillStyle = paperPat;
  ctx.fillRect(-cr, py, s, s);
  ctx.globalAlpha = a;
  const iv = ctx.createRadialGradient(0, py + cr, cr * 0.45, 0, py + cr, cr);
  iv.addColorStop(0, 'rgba(28,18,6,0)');
  iv.addColorStop(1, 'rgba(28,18,6,0.16)');
  ctx.fillStyle = iv;
  ctx.fillRect(-cr, py, s, s);
  ctx.restore();
  /* 1px 细暖金边框 + 内侧极细亮环（无硬边贴图感，照片嵌在光里）；
     弹出初期 cr 很小，内环半径会变负导致 arc 抛异常毁掉整帧，故按尺寸跳过 */
  ctx.strokeStyle = 'rgba(238,208,152,0.88)';
  ctx.lineWidth = PHOTO_RING;
  ctx.beginPath(); ctx.arc(0, py + cr, cr, 0, TAU); ctx.stroke();
  if (cr > 3.2) {
    ctx.strokeStyle = 'rgba(255,240,214,0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, py + cr, cr - 2.4, 0, TAU); ctx.stroke();
  }
  /* 微光小星（柔和闪烁） */
  const tw = 0.5 + 0.5 * Math.sin(time * 3 + o.ph);
  ctx.fillStyle = 'rgba(255,250,236,' + (0.3 * tw).toFixed(2) + ')';
  ctx.beginPath(); ctx.arc(-cr * 0.55, py + cr * 0.45, 1.2, 0, TAU); ctx.fill();
  /* 管理模式 / 定位高亮：金色描边 + 编号徽标（注明是哪一张） */
  const flashing = o.flashHold || (o.flashUntil !== undefined && o.flashUntil > time);
  if (photoMgrOpen || flashing) {
    if (flashing) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * (0.45 + 0.35 * Math.sin(time * 9));
      ctx.drawImage(glowSprite(45, 90), -s * 0.9, py - s * 0.4, s * 1.8, s * 1.8);
      ctx.restore();
      ctx.globalAlpha = a;
      ctx.strokeStyle = 'rgba(255,222,140,0.95)';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(0, py + s / 2, s / 2, 0, TAU);
      ctx.stroke();
    }
    const num = (o.idx !== undefined ? o.idx : 0) + 1;
    ctx.fillStyle = 'rgba(20,26,52,0.9)';
    ctx.beginPath(); ctx.arc(s / 2 - 13, py + 13, 11, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(245,199,106,0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(s / 2 - 13, py + 13, 11, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffe9b8';
    ctx.font = 'bold 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), s / 2 - 13, py + 13.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawGift(g) {
  const age = time - g.t0;
  const sc = easeOutBack(clamp(age / 0.45, 0, 1));
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(g.rot);
  ctx.scale(sc, sc);
  const w = g.w, h = g.h;
  const g2 = ctx.createLinearGradient(0, -h, 0, 0);
  g2.addColorStop(0, rgbCss(mixRGB(g.c, [255, 255, 255], 0.35)));
  g2.addColorStop(1, rgbCss(mixRGB(g.c, [0, 0, 0], 0.3)));
  ctx.fillStyle = g2;
  rr(ctx, -w / 2, -h, w, h, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,235,190,0.9)';
  ctx.fillRect(-w * 0.09, -h, w * 0.18, h);
  ctx.fillRect(-w / 2, -h * 0.62, w, h * 0.14);
  ctx.strokeStyle = 'rgba(255,235,190,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(-w * 0.1, -h - 4, 4, 0, TAU);
  ctx.arc(w * 0.1, -h - 4, 4, 0, TAU);
  ctx.stroke();
  ctx.restore();
}
let starPath5 = null;
let reflCv = null, reflCtx = null; /* 落地倒影离屏快照（避免画布自拷贝脏区） */
function drawStarBillboard(sx, sy, pr, sc, alive) {
  const TA = Math.max(0, treeVis);
  if (TA <= 0.02) return;
  if (!starPath5) {
    starPath5 = new Path2D();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 ? 7.4 : 18;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) starPath5.moveTo(x, y); else starPath5.lineTo(x, y);
    }
    starPath5.closePath();
  }
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(pr * sc, pr * sc);
  /* 缓慢呼吸明灭（幅度克制 ≤10%，全树最亮元素） */
  ctx.globalCompositeOperation = 'lighter';
  const br = 0.9 + 0.1 * Math.sin(time * 0.8);
  /* 外层暖金柔光晕（过渡层） */
  const gOut = STAR_GLOW_OUT * br;
  ctx.globalAlpha = 0.30 * TA * br;
  ctx.drawImage(glowSprite(starHueCur, 70), -gOut / 2, -gOut / 2, gOut, gOut);
  /* 内层亮白光晕 */
  const gIn = STAR_GLOW_IN * br;
  ctx.globalAlpha = 0.48 * TA * br;
  ctx.drawImage(glowSprite(48, 55), -gIn / 2, -gIn / 2, gIn, gIn);
  /* 极细十字星芒（仅两条，细而不抢） */
  ctx.globalAlpha = (0.13 + 0.05 * Math.sin(time * 0.8)) * TA;
  ctx.strokeStyle = 'rgba(255,248,226,0.9)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-26, 0); ctx.lineTo(26, 0);
  ctx.moveTo(0, -26); ctx.lineTo(0, 26);
  ctx.stroke();
  /* 高亮暖白星体（核心最亮，轮廓清晰锐利） */
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = TA;
  const sg = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(0.45, rgbCss(starCur));
  sg.addColorStop(1, rgbCss(mixRGB(starCur, [110, 82, 36], 0.5)));
  ctx.fillStyle = sg;
  ctx.fill(starPath5);
  /* 锐利轮廓极细亮边 */
  ctx.strokeStyle = 'rgba(255,252,240,0.45)';
  ctx.lineWidth = 0.7;
  ctx.stroke(starPath5);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/* ---------------- 绘制：地面 / 落地光 / 雪 ---------------- */
function drawReflectionAndGround(p) {
  /* 树根落地光：扁椭圆暖金柔光（模拟地面反光，给树“落地感”） */
  const pool = ctx.createRadialGradient(cx, groundY + 22, 8, cx, groundY + 22, maxR * 1.9);
  pool.addColorStop(0, 'hsla(44,88%,64%,0.12)');
  pool.addColorStop(0.55, 'hsla(42,85%,55%,0.05)');
  pool.addColorStop(1, 'hsla(42,85%,55%,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 22, maxR * 1.9, 34, 0, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  if (p > 0.5) {
    const sy = treeTopY - 70, sh = groundY - sy;
    const sx = cx - maxR - 60, sw = maxR * 2 + 120;
    /* 画布自拷贝会令 GPU 表面出现脏区（黑块/错位重影，还会盖掉照片）：
       先快照到离屏画布，再从快照镜像回主画布 */
    if (!reflCv) { reflCv = document.createElement('canvas'); reflCtx = reflCv.getContext('2d'); }
    const rw = Math.max(1, Math.round(sw * dpr)), rh = Math.max(1, Math.round(sh * dpr));
    if (reflCv.width !== rw || reflCv.height !== rh) { reflCv.width = rw; reflCv.height = rh; }
    reflCtx.clearRect(0, 0, rw, rh);
    reflCtx.drawImage(stage, sx * dpr, sy * dpr, sw * dpr, sh * dpr, 0, 0, rw, rh);
    ctx.save();
    ctx.globalAlpha = 0.09;
    ctx.translate(0, groundY);
    ctx.scale(1, -1);
    ctx.drawImage(reflCv, 0, 0, rw, rh, sx, -sh, sw, sh);
    ctx.restore();
    const fg = ctx.createLinearGradient(0, groundY, 0, groundY + 150);
    fg.addColorStop(0, 'rgba(0,0,0,0)');
    fg.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = fg;
    ctx.fillRect(sx, groundY, sw, 150);
  }
  /* 地面暖金微光星 */
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    const a2 = 0.3 + 0.7 * Math.abs(Math.sin(time * 1.2 + i * 1.7));
    ctx.fillStyle = 'rgba(255,222,160,' + (a2 * 0.32).toFixed(2) + ')';
    const gx = cx + Math.sin(i * 37.7) * maxR * 1.8;
    const gy = groundY + 12 + Math.cos(i * 21.3) * 18;
    ctx.beginPath(); ctx.arc(gx, gy, 1.1, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawSnow() {
  for (const f of flakes) {
    ctx.fillStyle = 'rgba(240,244,255,' + (0.12 + f.depth * 0.3).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * f.depth + 0.2, 0, TAU); ctx.fill();
  }
}
function drawSparksAndRockets() {
  ctx.globalCompositeOperation = 'lighter';
  for (const r of rockets) {
    if (r.delay > 0 || !r.live) continue;
    const spr = glowSprite(r.hue, 90);
    ctx.drawImage(spr, r.x - 9, r.y - 9, 18, 18);
  }
  for (const s of sparks) {
    const a = 1 - s.t / s.life;
    const size = s.sz * (5 + 4 * a);
    ctx.globalAlpha = Math.max(0, a) * 0.9;
    ctx.drawImage(glowSprite(s.hue, 90), s.x - size / 2, s.y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------------- 绘制：光标 / 手势 ---------------- */
function drawCursor() {
  if (!started) return;
  ctx.globalCompositeOperation = 'lighter';
  /* 轨迹 */
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i], b = trail[i - 1];
    const age = (time - a.t) / 0.45;
    ctx.strokeStyle = 'hsla(45,100%,65%,' + ((1 - age) * 0.4).toFixed(2) + ')';
    ctx.lineWidth = Math.max(0.5, 3.2 * (1 - age));
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
  }
  /* 光标光环 */
  ctx.globalAlpha = 0.55;
  ctx.drawImage(glowSprite(45, 90), cursor.x - 34, cursor.y - 34, 68, 68);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 2;
  const r0 = (pinch ? 12 : 17) + Math.sin(time * 6) * 1.2;
  ctx.setLineDash([6, 7]);
  ctx.lineDashOffset = -time * 30;
  ctx.beginPath(); ctx.arc(cursor.x, cursor.y, r0, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(cursor.x, cursor.y, 2.6, 0, TAU); ctx.fill();
  if (pinch) {
    ctx.strokeStyle = 'rgba(255,217,138,0.7)';
    ctx.beginPath();
    ctx.moveTo(cursor.x - 7, cursor.y); ctx.lineTo(cursor.x + 7, cursor.y);
    ctx.moveTo(cursor.x, cursor.y - 7); ctx.lineTo(cursor.x, cursor.y + 7);
    ctx.stroke();
  }
  /* 手势提示文字 */
  ctx.font = '12px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  if (gClass === 'v' && handsScreen) ctx.fillText('✌ 换配色', cursor.x, cursor.y - 30);
  else if (gClass === 'fist' && handsScreen) ctx.fillText(burstPhase === 1 ? '✊ 星光归来' : '✊ 烟花', cursor.x, cursor.y - 30);
  else if (gClass === 'palm' && handsScreen) ctx.fillText('🖐 回忆炸开…', cursor.x, cursor.y - 30);
  else if (pinch && dragRef && !carrying) ctx.fillText('🔄 旋转圣诞树', cursor.x, cursor.y - 30);
  else if (pinch) ctx.fillText(carrying ? '🤏 松手悬挂' : '🤏 捏合抓取', cursor.x, cursor.y - 30);
  /* 张掌进度环 */
  if (palmC && palmHold > 0.05) {
    const prog = clamp(palmHold / 0.45, 0, 1);
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(palmC.x, palmC.y, 44, -Math.PI / 2, -Math.PI / 2 + prog * TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.3;
    ctx.beginPath(); ctx.arc(palmC.x, palmC.y, 44, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText('💥 ' + Math.round(prog * 100) + '%', palmC.x, palmC.y - 56);
  }
  /* 悬挂落点预览（定制感：所见即所得） */
  const wptC = toWorld(cursor.x, cursor.y);
  if (carrying && buildDone && formIdx === 0 && burstPhase === 0 && inTree(wptC)) {
    const pos = clampToTree(wptC[0], wptC[1]);
    const P = pPos(pos.u, pos.phi, 1.0, pjYaw, pjF, pjPivotY, pjPivotUp, 0);
    const Ps2 = w2s(P[0], P[1]);
    const rp = 44 * P[3] * camZoom;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,215,130,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath(); ctx.arc(Ps2[0], Ps2[1], rp, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,233,184,0.95)';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✓ 松手悬挂', Ps2[0], Ps2[1] - rp - 10);
    ctx.textAlign = 'left';
    ctx.restore();
  }
  /* 携带中的照片 */
  if (carrying) {
    const s = 78;
    const tilt = Math.sin(time * 2.6) * 0.06;
    ctx.save();
    ctx.translate(cursor.x, cursor.y);
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(glowSprite(45, 90), -s * 1.1, -s * 1.1, s * 2.2, s * 2.2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    rr(ctx, -s / 2, -s / 2, s, s, 9);
    ctx.clip();
    ctx.drawImage(carrying.item.full, -s / 2, -s / 2, s, s);
    ctx.restore();
    ctx.save();
    ctx.translate(cursor.x, cursor.y);
    ctx.rotate(tilt);
    ctx.strokeStyle = '#f5c76a';
    ctx.lineWidth = 3;
    rr(ctx, -s / 2, -s / 2, s, s, 9);
    ctx.stroke();
    ctx.restore();
  }
  ctx.textAlign = 'left';
}
function drawGhosts() {
  for (const g of ghosts) {
    const a = 1 - g.t / 0.8;
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.translate(g.x, g.y);
    ctx.rotate(g.t * 1.2);
    ctx.drawImage(g.thumb, -28, -28, 56, 56);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ---------------- 右下角摄像头画面（红线骨架） ---------------- */
function drawCamOverlay() {
  oc.clearRect(0, 0, 320, 240);
  if (!camOK) return;
  if (!handsRaw || time - lastHandT > 0.6) {
    oc.fillStyle = 'rgba(255,255,255,0.35)';
    oc.font = '11px Consolas,monospace';
    oc.fillText('SEARCHING HAND ...', 12, 228);
    camPts.textContent = '';
    return;
  }
  /* 画平滑后的骨架（与实际控制光标同一套坐标，红线更稳不抖） */
  const lm = handsScreen[activeIdx] || handsScreen[0];
  const P = lm.map((p) => ({ x: (p.x / W) * 320, y: (p.y / H) * 240 }));
  oc.save();
  /* 手背捕获区域（手腕-四个掌指关节围成的五边形） */
  const q = [0, 5, 9, 13, 17].map((i) => P[i]);
  oc.beginPath();
  oc.moveTo(q[0].x, q[0].y);
  for (let i = 1; i < q.length; i++) oc.lineTo(q[i].x, q[i].y);
  oc.closePath();
  oc.fillStyle = 'rgba(255,45,70,0.16)';
  oc.fill();
  oc.setLineDash([5, 4]);
  oc.strokeStyle = 'rgba(255,80,100,0.85)';
  oc.lineWidth = 1.4;
  oc.stroke();
  oc.setLineDash([]);
  /* 扫描线 */
  let yMin = 1e9, yMax = -1e9, xMin = 1e9, xMax = -1e9;
  for (const p of P) {
    yMin = Math.min(yMin, p.y); yMax = Math.max(yMax, p.y);
    xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x);
  }
  const sy = yMin - 14 + ((time * 0.45) % 1) * ((yMax + 14) - (yMin - 14));
  const grad = oc.createLinearGradient(0, sy - 10, 0, sy + 10);
  grad.addColorStop(0, 'rgba(255,60,80,0)');
  grad.addColorStop(0.5, 'rgba(255,60,80,0.38)');
  grad.addColorStop(1, 'rgba(255,60,80,0)');
  oc.globalCompositeOperation = 'lighter';
  oc.fillStyle = grad;
  oc.fillRect(0, sy - 10, 320, 20);
  oc.globalCompositeOperation = 'source-over';
  /* 红色骨架连线 */
  oc.strokeStyle = '#ff2d46';
  oc.lineWidth = 2;
  oc.shadowColor = 'rgba(255,45,70,0.9)';
  oc.shadowBlur = 7;
  for (const seg of HAND_LINKS) {
    oc.beginPath();
    oc.moveTo(P[seg[0]].x, P[seg[0]].y);
    oc.lineTo(P[seg[1]].x, P[seg[1]].y);
    oc.stroke();
  }
  oc.shadowBlur = 0;
  /* 关节点 */
  for (let i = 0; i < P.length; i++) {
    const tip = (i === 4 || i === 8 || i === 12 || i === 16 || i === 20);
    oc.beginPath();
    oc.arc(P[i].x, P[i].y, tip ? 3.4 : 2.2, 0, TAU);
    oc.fillStyle = tip ? '#ff9aa6' : '#ff4d5e';
    oc.fill();
    if (tip) {
      oc.beginPath(); oc.arc(P[i].x, P[i].y, 1.3, 0, TAU);
      oc.fillStyle = '#fff'; oc.fill();
    }
  }
  /* 锁定框四角 */
  const x0 = xMin - 10, x1 = xMax + 10, y0 = yMin - 10, y1 = yMax + 10;
  const Lk = 10;
  oc.strokeStyle = 'rgba(255,70,90,0.85)';
  oc.lineWidth = 1.6;
  const corner = (cxp, cyp, dx, dy) => {
    oc.beginPath();
    oc.moveTo(cxp + dx * Lk, cyp);
    oc.lineTo(cxp, cyp);
    oc.lineTo(cxp, cyp + dy * Lk);
    oc.stroke();
  };
  corner(x0, y0, 1, 1); corner(x1, y0, -1, 1); corner(x0, y1, 1, -1); corner(x1, y1, -1, -1);
  oc.fillStyle = 'rgba(255,120,135,0.95)';
  oc.font = '10px Consolas,monospace';
  oc.fillText('● LOCKED · 21 PTS', x0, y0 - 5);
  oc.restore();
  camPts.textContent = fpsShown + ' FPS · ' + (handsRaw.length * 21) + ' PTS';
}

/* ---------------- 主循环 ---------------- */
let vignetteGrad = null, skyGrad = null, skyKey = '';

function render() {
  const p = buildP();
  /* 电影运镜：缓慢环绕 + 靠近 + 炸裂/聚合镜头震动 */
  ctx.save();
  ctx.translate(W / 2 + camDx + shX, H / 2 + camDy + shY);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-W / 2, -H / 2);
  drawSky();
  drawTree(p);
  drawReflectionAndGround(p);
  /* 加冕冲击波光环 */
  if (rings.length) {
    ctx.globalCompositeOperation = 'lighter';
    for (const rg of rings) {
      const a = Math.max(0, rg.a);
      ctx.strokeStyle = 'hsla(45,100%,75%,' + a.toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'hsla(45,100%,95%,' + (a * 0.6).toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r * 0.86, 0, TAU); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  drawSparksAndRockets();
  ctx.restore();
  drawSnow();
  /* 暗角（缓存渐变，柔和不抢戏） */
  if (!vignetteGrad) {
    vignetteGrad = ctx.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.42, W / 2, H * 0.42, Math.hypot(W, H) * 0.62);
    vignetteGrad.addColorStop(0, 'rgba(2,3,9,0)');
    vignetteGrad.addColorStop(1, 'rgba(2,3,9,0.42)');
  }
  ctx.fillStyle = vignetteGrad;
  ctx.fillRect(0, 0, W, H);
  /* 胶片颗粒（overlay 混合的动态噪点，细腻低存在感） */
  if (!grainPats) {
    grainPats = [];
    for (let g = 0; g < 3; g++) {
      const c = document.createElement('canvas');
      c.width = c.height = 140;
      const gg = c.getContext('2d');
      const id = gg.createImageData(140, 140);
      for (let ii = 0; ii < id.data.length; ii += 4) {
        const v = (110 + Math.random() * 60) | 0;
        id.data[ii] = id.data[ii + 1] = id.data[ii + 2] = v;
        id.data[ii + 3] = 255;
      }
      gg.putImageData(id, 0, 0);
      grainPats.push(ctx.createPattern(c, 'repeat'));
    }
  }
  grainIdx2 = (grainIdx2 + 1) % 3;
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = grainPats[grainIdx2];
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  /* 金色圣诞胶片边框 + 角落雪花 */
  ctx.strokeStyle = 'rgba(245,199,106,0.18)';
  ctx.lineWidth = 1.2;
  rr(ctx, 12.5, 12.5, W - 25, H - 25, 16);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,233,184,0.34)';
  ctx.font = '13px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('❄', 30, 30); ctx.fillText('❄', W - 30, 30);
  ctx.fillText('❄', 30, H - 30); ctx.fillText('❄', W - 30, H - 30);
  ctx.fillStyle = 'rgba(255,233,184,0.22)';
  ctx.fillText('✦', W / 2, 24);
  ctx.fillText('✦', W / 2, H - 24);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  /* 星点点亮时的闪光 */
  if (flashA > 0.01) {
    ctx.fillStyle = 'rgba(255,244,214,' + (flashA * 0.5).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  drawGhosts();
  drawCursor();
}

let lastLoopAt = 0;
function loop(now) {
  lastLoopAt = now;
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  time += dt;
  detect(now);
  update(dt);
  render();
  drawCamOverlay();
}
/* 页面被切到后台时 rAF 会暂停：用低频定时器兜底，保证状态持续更新 */
setInterval(function () {
  if (document.hidden && performance.now() - lastLoopAt > 300) loop(performance.now());
}, 250);

/* ---------------- 启动 ---------------- */
startBtn.addEventListener('click', () => {
  if (started) return;
  started = true;
  initAudio();
  startMusic();
  makeMemoryCards();
  document.body.classList.add('started');
  startOverlay.classList.add('hide');
  buildT0 = performance.now();
  burstFlags.star = false;
  resetCeremony();
  toast('✨ 圣诞树生成中，请欣赏 5 秒点亮仪式…');
  initCamera();
});

resize();
addEventListener('resize', () => {
  resize();
  if (trayItems.length) renderTray();
  ornaments.forEach((o) => { /* 位置按 u/fx 存储，天然自适应 */ });
});
setTheme(0, true);
stText.textContent = '等待开始…';
requestAnimationFrame(loop);

/* 只读调试句柄（供诊断用，不影响运行） */
window.__xmas = {
  state: function () {
    return {
      started: started, buildDone: buildDone,
      cursor: { x: Math.round(cursor.x), y: Math.round(cursor.y) },
      mouse: { x: Math.round(mouse.x), y: Math.round(mouse.y) },
      pinch: pinch, carrying: !!carrying,
      trayCount: trayItems.length,
      trayTaken: trayItems.map(function (t) { return !!t.taken; }),
      trayRects: trayRects.map(function (r) { return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; }),
      ornaments: ornaments.length,
      yaw: +yaw.toFixed(2),
      particles: foliageP.length + lightP.length + dustP.length + starP.length,
      theme: THEMES[themeIdx].name,
      form: FORMS[formIdx].id, formName: FORMS[formIdx].name,
      morphing: morphT0 >= 0, treeVis: +treeVis.toFixed(2),
      burstPhase: burstPhase, debris: debrisP.length,
      musicOn: musicOn,
      fps: fpsShown, hidden: document.hidden
    };
  },
  nextForm: function () { cycleForm(); },
  setForm: function (i) { setForm(i); },
  doExplode: function () { explodeBurst(); },
  doRegather: function () { regatherBurst(); },
  doGather: function () { gatherPhotos(); },
  toggleMusic: function () { toggleMusic(); },
  audio: function () { return AC ? AC.state : 'none'; },
  retryCam: function () { initCamera(); },
  /* 插件 API：供外部功能文件（如 quick-photos.js / photo-manager.js）调用 */
  api: {
    hangPhoto: function (full, thumb, label, delayMs, quiet) { return hangPhoto(full, thumb, label, delayMs, quiet); },
    /* 开屏专属回忆：插到第 1 张（hero-photo.js 用） */
    prependPhoto: function (full, thumb, label) {
      if (!full || !thumb) return -1;
      if (ornaments.length >= 40) { ornaments.pop(); toast('照片较多，最早的一张已被替换'); }
      ornaments.unshift({
        u: 0, phi: 0, thumb, full, size: 84, t0: time, ph: rand(0, TAU),
        label: label === undefined || label === null ? '遇见你 ❤️' : String(label).slice(0, 16),
        born: 0
      });
      arrangeOrnaments();
      return ornaments.length;
    },
    /* 打开第 i 张照片的回忆卡片弹窗（textOverride 只影响弹窗文案，传空字符串 = 不显示文字） */
    openPhotoCard: function (i, textOverride) {
      const o = ornaments[i];
      if (!o || !started) return false;
      openPhotoCard(o, textOverride === undefined ? undefined : String(textOverride).slice(0, 40));
      return true;
    },
    toast: function (m) { toast(m); },
    celebrate: function () { chime(); bell(880, 1, 0.8, 0.1); sparkleBurst(cx, treeTopY + treeH * 0.5, 45, 34, 150); },
    photoCount: function () { return ornaments.length; },
    /* 回忆管理：替换 / 改名 / 摘下 / 列表 / 定位 */
    replacePhoto: function (i, full, thumb, label) {
      const o = ornaments[i];
      if (!o || !full || !thumb) return false;
      o.full = full; o.thumb = thumb;
      if (label !== undefined && label !== null && label !== '') o.label = String(label);
      o.born = performance.now();
      if (o.lx !== undefined) {
        const P = projAng(o.lx, o.ly, o.lz, pjYaw + bendCur * bendU(o.ly), pjF, pjPivotY, pjPivotUp);
        sparkleBurst(P[0], P[1], 45, 14, 100);
      }
      chime();
      return true;
    },
    renamePhoto: function (i, label) {
      const o = ornaments[i];
      if (!o || !label) return false;
      o.label = String(label).slice(0, 16);
      return true;
    },
    removePhoto: function (i) {
      if (i < 0 || i >= ornaments.length) return false;
      const o = ornaments[i];
      if (o.lx !== undefined) {
        const P = projAng(o.lx, o.ly, o.lz, pjYaw + bendCur * bendU(o.ly), pjF, pjPivotY, pjPivotUp);
        sparkleBurst(P[0], P[1], 200, 12, 90);
      }
      ornaments.splice(i, 1);
      arrangeOrnaments();
      popSfx(0.7);
      return true;
    },
    listPhotos: function () { return ornaments.map(function (o) { return { label: o.label || '' }; }); },
    getPhoto: function (i) { const o = ornaments[i]; return o ? { label: o.label, thumb: o.thumb, full: o.full } : null; },
    flashPhoto: function (i, hold) { const o = ornaments[i]; if (!o) return; o.flashUntil = time + 1.6; o.flashHold = !!hold; },
    unflash: function () { ornaments.forEach(function (o) { o.flashHold = false; }); },
    setManagerOpen: function (v) { photoMgrOpen = !!v; }
  },
  hitTest: function (x, y) {
    const wpt = toWorld(x, y);
    const ss2 = (morphT0 < 0 && formIdx !== 0) ? time * 0.05 : 0;
    let bd = 1e9, bi = -1;
    ornaments.forEach(function (o, i) {
      if (o.lx === undefined) return;
      const P = projAng(o.lx, o.ly, o.lz, pjYaw + bendCur * bendU(o.ly) + ss2, pjF, pjPivotY, pjPivotUp);
      const d = Math.hypot(P[0] - wpt[0], P[1] - wpt[1]);
      if (d < bd) { bd = d; bi = i; }
    });
    return { dist: Math.round(bd), idx: bi, orn: ornaments.length };
  },
  ornScreens: function () {
    const ss2 = (morphT0 < 0 && formIdx !== 0) ? time * 0.05 : 0;
    return ornaments.map(function (o) {
      if (o.lx === undefined) return null;
      const P = projAng(o.lx, o.ly, o.lz, pjYaw + bendCur * bendU(o.ly) + ss2, pjF, pjPivotY, pjPivotUp);
      const S = w2s(P[0], P[1]);
      return { x: Math.round(S[0]), y: Math.round(S[1]) };
    });
  }
};

})();
