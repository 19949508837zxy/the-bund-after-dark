/* ============================================================
 * 外滩夜行 · The Bund After Dark
 * 单文件 3D 夜景：2D 扁平插画开场 → 3D 外滩霓虹漫游
 *
 * 想快速改造这个页面，优先看下面三块：
 *   ① PALETTE  —— 全局配色（夜空、霓虹、灯火、雾）
 *   ② CONFIG   —— 街景尺寸、镜头路径、漫游速度、转场时长、辉光
 *   ③ 2D 建筑/招牌清单（poster2d.js）与 3D 建筑/招牌清单（world3d.js）
 * ============================================================ */
(function () {
  'use strict';

  const BUNDLE = window.__THREE_BUNDLE__;
  if (!BUNDLE) {
    showFatal('渲染引擎没有加载成功，请刷新页面重试。');
    return;
  }
  const { THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = BUNDLE;

  /* ============================================================
   * 01 · 配色 PALETTE —— 改这里就能换整座外滩的夜色
   * ============================================================ */
  const PALETTE = {
    // 时段 / 昼夜入口：
    // 当前是「霓虹夜景」。想换黄昏或白天，先改下面 skyTop / skyMid / skyHorizon / fog，
    // 再把 CONFIG.bloom.strength 降到 0.15~0.25、CONFIG.render.exposure 调到 0.9~1.0，
    // 最后同步 styles.css 里的 --ink 与 #app 背景色即可。
    // 夜空与雾气
    skyTop: '#030417',
    skyMid: '#17104a',
    skyHorizon: '#ff6b78',
    fog: '#12123a',
    // 霓虹主色
    cyan: '#45f3ff',
    magenta: '#ff3d9a',
    amber: '#ffbf5a',
    jade: '#4dffc3',
    vermilion: '#ff5a4f',
    violet: '#8b6cff',
    // 暖光与建筑
    cream: '#fff4e2',
    warmWhite: '#ffe2b0',
    stone: '#c99a5e',
    stoneLight: '#e4bd82',
    stoneDark: '#8c6146',
    copper: '#2e8c82',
    roofDark: '#123e46',
    road: '#070a1c',
    sidewalk: '#171a3c',
    // 2D 插画专用
    posterWallA: '#c69862',
    posterWallB: '#d2ab73',
    posterWallC: '#b98558',
    posterSide: '#6f4a47',
    posterTree: ['#0c3438', '#12504d', '#1a6b5d', '#238069']
  };

  /* ============================================================
   * 02 · 场景与镜头参数 CONFIG —— 尺寸 / 镜头路径 / 动画速度
   * ============================================================ */
  const CONFIG = {
    // 页面文字（街景名称）
    brand: {
      title: '外滩夜行',
      english: 'THE BUND AFTER DARK',
      road: '中山东一路 · 外滩',
      roadEn: 'ZHONGSHAN E-1 RD · SHANGHAI',
      hint: '点击画面，走进外滩'
    },

    // 街道与建筑尺度（单位：米）
    scene: {
      facadeX: 10.8,        // 建筑立面到街道中轴的距离
      roadHalf: 7.4,        // 机动车道半宽
      sidewalkH: 0.18,      // 人行道高度
      streetStartZ: 78,     // 街道近端
      streetEndZ: -148,     // 街道远端（外滩滨江广场开始）
      promenadeEndZ: -176,  // 滨江栏杆位置
      skylineZ: -246,       // 陆家嘴天际线距离
      riverY: -0.9
    },

    // 镜头
    camera: {
      fov: 58,              // 漫游时的基础视角
      near: 0.1,
      far: 900,
      introPos: [0, 3.0, 94],        // 开场海报对应的长焦机位
      introTarget: [0, 11, -110],
      introFov: 37,
      startZ: 44,           // 漫游起点
      endZ: -132,           // 漫游折返点（黄浦江畔）
      baseX: 0.25,          // 中轴线附近
      baseY: 2.55,          // 人眼略高一点，能看清橱窗与天际线
      lift: 3.0,            // 视线比机位抬高多少
      lookAhead: 30,        // 视线看向前方多少米
      pitchBase: 0.075,     // 轻微仰视
      swayX: 0.58,          // 左右缓慢摆动幅度（米）
      swayY: 0.12,          // 上下轻微浮动幅度（米）
      swayYaw: 0.052,       // 左右摇头幅度（弧度）
      swayPitch: 0.013,     // 俯仰呼吸幅度（弧度）
      roll: 0.011           // 轻微电影感侧倾
    },

    // 自动漫游
    tour: {
      speed: 3.0,                       // 自动漫游平均速度（米/秒）
      speedSteps: [0.6, 1.0, 1.6],      // 「速度」按钮的三档倍率
      dragSlow: 0.16,                   // 拖拽环视时自动前进减速到 16%
      maxYaw: 1.38,                     // 手动左右环视上限（弧度）
      maxPitch: 0.34,                   // 手动上下环视上限（弧度）
      zoomMin: 0.72,
      zoomMax: 1.42,
      idleReturnDelay: 3.4,             // 松手后多久把视线温柔地还给街道（秒）
      idleReturnSpeed: 1.15
    },

    // 2D → 3D 转场
    transition: {
      enterDuration: 3.7,   // 走进 3D 的时长（秒）
      returnDuration: 1.55  // 回到 2D 海报的时长（秒）
    },

    // 后期辉光
    bloom: {
      strength: 0.6,        // 霓虹光晕强度（0 关闭，0.9 很梦幻；过高会让画面发白）
      radius: 0.55,
      threshold: 1.2        // 只有超过这个亮度的像素才参与辉光，抬高可避免整屏发雾
    },

    // 渲染
    render: {
      exposure: 1.08,
      maxDprDesktop: 1.6,      // 桌面渲染精度上限（卡顿可降到 1.0）
      maxDprMobile: 1.4
    },

    // 动画速度（所有动态元素在这里调速）
    speeds: {
      lampBreath: 1.25,
      signFlicker: 4.2,
      vehicle: 1.0,
      people: 1.0,
      particles: 0.55,
      clockTime: 21.47      // 海关大楼时钟停在 21:47，可改
    }
  };

  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ============================================================
   * 03 · 小工具 / 数学 / 状态
   * ============================================================ */
  const TAU = Math.PI * 2;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInCubic = (t) => t * t * t;
  const easeInOutQuint = (t) => (t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2);
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  const fract = (v) => v - Math.floor(v);
  const mod = (v, m) => ((v % m) + m) % m;

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /** 颜色混合：a、b 为 #rrggbb，t=0 返回 a */
  function mixHex(a, b, t) {
    const ca = parseHex(a);
    const cb = parseHex(b);
    const to = (i) => Math.round(lerp(ca[i], cb[i], t)).toString(16).padStart(2, '0');
    return `#${to(0)}${to(1)}${to(2)}`;
  }

  function parseHex(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /** #rrggbb + 透明度 → rgba() */
  function rgba(hex, alpha) {
    const c = parseHex(hex);
    return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
  }

  function shade(hex, amount) {
    return amount >= 0 ? mixHex(hex, '#ffffff', amount) : mixHex(hex, '#000000', -amount);
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function fillPoly(ctx, pts, fill, stroke, lineWidth) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function drawLine(ctx, x1, y1, x2, y2, color, width) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    ctx.stroke();
  }

  /** 在画布上画一团柔光（Canvas 2D 用） */
  function glow(ctx, x, y, r, color, alpha) {
    const c = parseHex(color);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${alpha == null ? 0.9 : alpha})`);
    g.addColorStop(0.38, `rgba(${c[0]},${c[1]},${c[2]},${(alpha == null ? 0.9 : alpha) * 0.34})`);
    g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    const prev = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = prev;
  }

  /** 水平光带 / 光晕椭圆 */
  function glowEllipse(ctx, x, y, rx, ry, color, alpha) {
    const c = parseHex(color);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);
    g.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},${alpha * 0.38})`);
    g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function showFatal(message) {
    const box = document.getElementById('fatal');
    const text = document.getElementById('fatalText');
    if (text && message) text.textContent = message;
    if (box) box.hidden = false;
    const loader = document.getElementById('loader');
    if (loader) loader.style.display = 'none';
  }

  /* ============================================================
   * 04 · 全局状态
   * ============================================================ */
  const State = {
    mode: 'loading',        // loading | poster | transition | explore | returning
    time: 0,                // 场景动画累计时间
    stageTime: 0,           // 从进入 3D 起算的时间
    transitionT: 0,
    returnT: 0,
    width: 1,
    height: 1,
    dpr: 1,
    dprScale: 1,            // 运行时自动降档系数（低帧率时 < 1）
    isMobile: window.matchMedia('(max-width: 720px), (pointer: coarse)').matches,
    // 漫游
    tourP: 0,               // 0 外滩源 → 0.5 黄浦江畔 → 1 回到起点（余弦往返）
    autoTour: true,
    speedStep: 1,           // CONFIG.tour.speedSteps 的索引
    zoom: 1,
    zoomTarget: 1,
    userYaw: 0,
    userPitch: 0,
    yawVel: 0,
    pitchVel: 0,
    dragging: false,
    dragPointerId: null,
    lastX: 0,
    lastY: 0,
    lastInteractAt: -99,
    pointerMoved: 0,
    gestureStartX: 0,
    gestureStartY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1,
    activePointers: new Map(),
    autoYaw: 0,             // 折返时平滑转身用的朝向角
    autoYawInit: false,
    camTarget: new THREE.Vector3(),
    dragSlowMix: 0,
    // 场景引用
    world: null
  };

  /** 读取当前镜头/车辆/UI 会用到的 DOM */
  const els = {
    gl: $('#gl'),
    poster: $('#poster'),
    warp: $('#warp'),
    flash: $('#flash'),
    toast: $('#toast'),
    loaderText: $('#loaderText'),
    btnTour: $('#btnTour'),
    btnTourLabel: $('#btnTourLabel'),
    btnSpeed: $('#btnSpeed'),
    btnSpeedLabel: $('#btnSpeedLabel'),
    btnPoster: $('#btnPoster'),
    btnFull: $('#btnFull'),
    progressFill: $('#progressFill'),
    progressDot: $('#progressDot'),
    tourState: $('#tourState'),
    controlHint: $('#controlHint'),
    posterHint: $('#posterHint')
  };
