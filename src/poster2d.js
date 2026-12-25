  /* ============================================================
   * 05 · 2D 开场插画 POSTER
   * 五层视差：sky 夜空 / far 陆家嘴天际线 / mid 街道与万国建筑
   *           street 车辆 · 行人 · 行道树 · 路灯 / front 灯串与光斑
   * 逻辑画布 1920×1080，实际显示按 cover 等比裁切，任意比例都不变形。
   * ============================================================ */
  const Poster = (() => {
    const W = 1920;
    const H = 1080;
    const FOCAL = 760;
    const CAM_Y = 3.2;
    const HORIZON = 560;
    const VPX = 960;

    const FONT_CN = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';
    const FONT_DISPLAY = '"Avenir Next Condensed","DIN Condensed","Arial Narrow","Helvetica Neue",Arial,sans-serif';
    const FONT_MONO = '"SF Mono","Menlo","Consolas","Liberation Mono",monospace';

    const layers = {};
    const layerList = [];
    let ctxPoster = null;
    let liveMotes = [];

    /** 2D 透视投影：x 横向（米），y 高度（米），z 离镜头的距离（米，越大越远） */
    function P(x, y, z) {
      const s = FOCAL / z;
      return [VPX + x * s, HORIZON + (CAM_Y - y) * s];
    }

    function q(ctx, x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4, fill, stroke, lw) {
      fillPoly(ctx, [P(x1, y1, z1), P(x2, y2, z2), P(x3, y3, z3), P(x4, y4, z4)], fill, stroke, lw);
    }

    function layer(name, zoom, fadeA, fadeB, draw) {
      const c = makeCanvas(W, H);
      const g = c.getContext('2d');
      draw(g);
      layers[name] = c;
      layerList.push({ canvas: c, zoom, fadeA, fadeB });
    }

    function spacedText(ctx, text, x, y, spacing, align) {
      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
      let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
      const old = ctx.textAlign;
      ctx.textAlign = 'left';
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cx, y);
        cx += widths[i] + spacing;
      }
      ctx.textAlign = old;
      return total;
    }

    function neonText(ctx, text, x, y, font, color, blur, align) {
      ctx.save();
      ctx.font = font;
      ctx.textAlign = align || 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      ctx.shadowBlur = blur * 0.5;
      ctx.fillStyle = shade(color, 0.72);
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    /* ------------------------------------------------------------
     * 5.1 SKY · 夜空、月亮、星与云
     * ------------------------------------------------------------ */
    function drawCloud(g, cx, cy, sc, top, bottom, alpha) {
      g.save();
      g.globalAlpha = alpha;
      const grad = g.createLinearGradient(0, cy - 70 * sc, 0, cy + 40 * sc);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
      g.fillStyle = grad;
      const blobs = [
        [-1.45, 0.12, 0.95, 0.34],
        [-0.7, -0.05, 0.8, 0.5],
        [0.05, -0.18, 0.86, 0.6],
        [0.8, -0.02, 0.72, 0.44],
        [1.45, 0.14, 0.82, 0.3],
        [0, 0.2, 2.2, 0.26]
      ];
      for (const [bx, by, bw, bh] of blobs) {
        g.beginPath();
        g.ellipse(cx + bx * 100 * sc, cy + by * 100 * sc, bw * 100 * sc, bh * 100 * sc, 0, 0, TAU);
        g.fill();
      }
      // 底部一线暖粉色的城市反光
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = rgba('#ff6a94', 0.16);
      g.beginPath();
      g.ellipse(cx, cy + 34 * sc, 210 * sc, 9 * sc, 0, 0, TAU);
      g.fill();
      g.restore();
    }

    function drawSky(g) {
      // 天空渐变读取 PALETTE.skyTop / skyMid / skyHorizon：改这三色即可整体换时段氛围
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0.0, PALETTE.skyTop);
      grad.addColorStop(0.18, mixHex(PALETTE.skyTop, PALETTE.skyMid, 0.35));
      grad.addColorStop(0.36, PALETTE.skyMid);
      grad.addColorStop(0.48, mixHex(PALETTE.skyMid, PALETTE.magenta, 0.32));
      grad.addColorStop(0.545, mixHex(PALETTE.skyMid, PALETTE.skyHorizon, 0.55));
      grad.addColorStop(0.62, PALETTE.skyHorizon);
      grad.addColorStop(0.78, mixHex(PALETTE.skyHorizon, PALETTE.amber, 0.55));
      grad.addColorStop(1.0, mixHex(PALETTE.skyHorizon, PALETTE.amber, 0.8));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);

      // 地平线光带
      glowEllipse(g, 960, 566, 820, 205, '#ff7e79', 0.5);
      glowEllipse(g, 760, 565, 380, 150, '#ff4f9f', 0.22);
      glowEllipse(g, 1200, 560, 420, 160, '#563fff', 0.22);
      glowEllipse(g, 260, 330, 430, 250, '#6237ff', 0.13);
      glowEllipse(g, 1700, 360, 380, 250, '#ff4a9a', 0.1);

      // 星星
      const rng = makeRng(20261225);
      for (let i = 0; i < 190; i++) {
        const x = rng() * W;
        const y = Math.pow(rng(), 1.25) * 560;
        const fade = 1 - smoothstep(280, 540, y);
        const r = 0.6 + rng() * 1.5;
        const colors = ['#fff6e6', '#ffe4bf', '#a9f4ff', '#ffc7e4'];
        g.globalAlpha = (0.22 + rng() * 0.7) * (0.25 + 0.75 * fade);
        g.fillStyle = colors[Math.floor(rng() * colors.length)];
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;

      // 几颗十字亮星
      for (let i = 0; i < 9; i++) {
        const x = 120 + rng() * 1680;
        const y = 50 + rng() * 300;
        const len = 4 + rng() * 7;
        glow(g, x, y, len * 2.6, '#cfeeff', 0.45);
        g.strokeStyle = 'rgba(255,248,232,.85)';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(x - len, y);
        g.lineTo(x + len, y);
        g.moveTo(x, y - len);
        g.lineTo(x, y + len);
        g.stroke();
      }

      // 流星
      const meteor = g.createLinearGradient(500, 86, 640, 150);
      meteor.addColorStop(0, 'rgba(255,255,255,0)');
      meteor.addColorStop(0.7, 'rgba(210,244,255,.75)');
      meteor.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = meteor;
      g.lineWidth = 2.2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(492, 82);
      g.lineTo(642, 151);
      g.stroke();

      // 月亮（放在右上，避开左侧标题）
      const mx = 1202;
      const my = 148;
      const mr = 40;
      glow(g, mx, my, 190, '#ff5fa6', 0.26);
      glow(g, mx, my, 115, '#ffd6a8', 0.28);
      g.save();
      g.strokeStyle = 'rgba(255,220,190,.16)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(mx, my, mr + 24, 0, TAU);
      g.stroke();
      g.beginPath();
      g.arc(mx, my, mr + 46, 0, TAU);
      g.strokeStyle = 'rgba(255,220,190,.07)';
      g.stroke();

      const moonGrad = g.createRadialGradient(mx - 14, my - 16, 3, mx, my, mr);
      moonGrad.addColorStop(0, '#fffaf0');
      moonGrad.addColorStop(0.55, '#ffe6bf');
      moonGrad.addColorStop(1, '#ffbb8c');
      g.fillStyle = moonGrad;
      g.beginPath();
      g.arc(mx, my, mr, 0, TAU);
      g.fill();

      // 月面环形山（扁平插画式）
      g.fillStyle = 'rgba(214,139,116,.26)';
      const craters = [[-13, -9, 8], [11, 7, 11], [-5, 17, 6], [17, -15, 5], [-21, 9, 4], [1, -21, 3.5]];
      for (const [dx, dy, r] of craters) {
        g.beginPath();
        g.ellipse(mx + dx, my + dy, r, r * 0.86, 0.3, 0, TAU);
        g.fill();
      }
      // 月缘暗部
      g.strokeStyle = 'rgba(202,116,104,.35)';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(mx, my, mr - 1.5, 0.25, 1.55);
      g.stroke();
      g.restore();

      // 云层
      drawCloud(g, 300, 258, 1.55, '#3b246f', '#6d2d7a', 0.62);
      drawCloud(g, 1090, 285, 1.15, '#3a1f70', '#6b2a7a', 0.5);
      drawCloud(g, 1715, 395, 1.36, '#512775', '#7d327c', 0.46);
      drawCloud(g, 690, 118, 0.95, '#231856', '#3c1d68', 0.48);
      drawCloud(g, 150, 442, 1.15, '#4a256e', '#8a377c', 0.36);
      drawCloud(g, 1390, 495, 1.5, '#8a367a', '#d4587d', 0.34);
      drawCloud(g, 880, 430, 1.35, '#742e78', '#c04c7a', 0.28);
    }

    /* ------------------------------------------------------------
     * 5.2 FAR · 陆家嘴天际线（东方明珠 / 上海中心 / 环球金融中心 / 金茂）
     * ------------------------------------------------------------ */
    function pearlSphere(g, cx, cy, r) {
      glow(g, cx, cy, r * 2.6, '#ff3f9f', 0.26);
      const sg = g.createRadialGradient(cx - r * 0.36, cy - r * 0.42, r * 0.08, cx, cy, r * 1.06);
      sg.addColorStop(0, '#ffe1f0');
      sg.addColorStop(0.26, '#ff8fc6');
      sg.addColorStop(0.62, '#ef3a9d');
      sg.addColorStop(1, '#981872');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
      // 高光弧 + 赤道灯环
      g.strokeStyle = 'rgba(255,236,246,.55)';
      g.lineWidth = Math.max(1.2, r * 0.075);
      g.beginPath();
      g.arc(cx, cy, r * 0.8, -2.6, -1.45);
      g.stroke();
      g.strokeStyle = 'rgba(105,246,255,.9)';
      g.lineWidth = Math.max(1.4, r * 0.085);
      g.beginPath();
      g.ellipse(cx, cy + r * 0.06, r * 0.98, r * 0.24, 0, 0, Math.PI);
      g.stroke();
      // 三角形切面（低多边形感）
      g.fillStyle = 'rgba(255,255,255,.12)';
      fillPoly(g, [[cx - r * 0.45, cy - r * 0.15], [cx + r * 0.1, cy - r * 0.65], [cx + r * 0.2, cy - r * 0.05]], 'rgba(255,255,255,.14)');
    }

    function drawOrientalPearl(g, cx) {
      const base = 558;
      const top = 250;
      glow(g, cx, 410, 150, '#ff3f9f', 0.14);
      // 三根斜撑
      fillPoly(g, [[cx - 38, base], [cx - 25, base], [cx - 3, base - 84], [cx - 13, base - 92]], '#8f217f');
      fillPoly(g, [[cx + 38, base], [cx + 25, base], [cx + 3, base - 84], [cx + 13, base - 92]], '#c32b8f');
      fillPoly(g, [[cx - 10, base], [cx + 10, base], [cx + 5, base - 88], [cx - 5, base - 88]], '#e13a9f');
      fillPoly(g, [[cx - 34, base], [cx - 27, base], [cx - 6, base - 80], [cx - 10, base - 86]], '#ff6aae');
      // 立柱
      const colGrad = g.createLinearGradient(cx - 6, 0, cx + 6, 0);
      colGrad.addColorStop(0, '#6e1e75');
      colGrad.addColorStop(0.45, '#ff78ba');
      colGrad.addColorStop(1, '#8d1f7e');
      g.fillStyle = colGrad;
      g.fillRect(cx - 5.5, 318, 11, 170);
      // 底部平台
      g.fillStyle = '#3d1c66';
      g.beginPath();
      g.ellipse(cx, 488, 34, 8, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(93,241,255,.8)';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(cx, 488, 34, 8, 0, 0, Math.PI);
      g.stroke();
      // 三个球体
      pearlSphere(g, cx, 470, 29);
      pearlSphere(g, cx, 388, 25);
      pearlSphere(g, cx, 314, 11);
      // 小球之间的细柱
      g.fillStyle = '#d53d9e';
      g.fillRect(cx - 2.5, 286, 5, 22);
      g.fillRect(cx - 3, 336, 6, 28);
      g.fillRect(cx - 3.5, 410, 7, 32);
      // 天线
      const antGrad = g.createLinearGradient(cx, 248, cx, 288);
      antGrad.addColorStop(0, '#bff8ff');
      antGrad.addColorStop(1, '#ff78ba');
      g.strokeStyle = antGrad;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, 286);
      g.lineTo(cx, top);
      g.stroke();
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(cx - 6, 264);
      g.lineTo(cx + 6, 264);
      g.moveTo(cx - 8, 274);
      g.lineTo(cx + 8, 274);
      g.stroke();
      glow(g, cx, top, 16, '#7df4ff', 0.95);
      g.fillStyle = '#e9fdff';
      g.beginPath();
      g.arc(cx, top, 3, 0, TAU);
      g.fill();
    }

    function drawJinMao(g, cx) {
      const base = 558;
      const widths = [23, 20, 17, 14, 11.5, 9, 6.5, 4.2];
      let y = base;
      glow(g, cx, 450, 95, '#ffb347', 0.16);
      for (let i = 0; i < widths.length; i++) {
        const w = widths[i];
        const h = i === 0 ? 24 : 21;
        const grad = g.createLinearGradient(cx - w, 0, cx + w, 0);
        grad.addColorStop(0, i % 2 ? '#c36a2c' : '#d67e35');
        grad.addColorStop(0.42, i % 2 ? '#ffd57e' : '#ffe19c');
        grad.addColorStop(1, '#b45c2b');
        g.fillStyle = grad;
        g.fillRect(cx - w, y - h, w * 2, h);
        // 檐口亮线
        g.fillStyle = 'rgba(255,243,198,.92)';
        g.fillRect(cx - w - 1.5, y - h, w * 2 + 3, 2.6);
        g.fillStyle = 'rgba(97,40,32,.35)';
        g.fillRect(cx - w, y - 2.5, w * 2, 2.5);
        // 竖向窗格
        const cols = Math.max(2, Math.round(w / 5));
        g.fillStyle = 'rgba(92,38,38,.32)';
        for (let c = 1; c < cols; c++) {
          g.fillRect(cx - w + (w * 2 * c) / cols - 0.8, y - h + 3.5, 1.6, h - 7);
        }
        g.fillStyle = 'rgba(255,247,214,.6)';
        for (let c = 0; c < cols; c += 2) {
          g.fillRect(cx - w + (w * 2 * (c + 0.5)) / cols - 0.9, y - h + h * 0.36, 1.8, h * 0.32);
        }
        y -= h;
      }
      const spireTop = y - 52;
      const sg = g.createLinearGradient(cx, y, cx, spireTop);
      sg.addColorStop(0, '#ffe3a0');
      sg.addColorStop(1, '#ff8a3d');
      g.strokeStyle = sg;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(cx, y);
      g.lineTo(cx, spireTop);
      g.stroke();
      glow(g, cx, spireTop, 14, '#ffd27a', 0.95);
      g.fillStyle = '#fff7dc';
      g.beginPath();
      g.arc(cx, spireTop, 2.8, 0, TAU);
      g.fill();
    }

    function drawSWFC(g, cx) {
      const outer = new Path2D();
      const pts = [
        [cx - 31, 558], [cx + 31, 558], [cx + 21.5, 360], [cx + 13.5, 322],
        [cx + 7, 304], [cx - 7, 304], [cx - 13.5, 322], [cx - 21.5, 360]
      ];
      outer.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) outer.lineTo(pts[i][0], pts[i][1]);
      outer.closePath();
      const hole = new Path2D();
      hole.moveTo(cx - 6, 314);
      hole.lineTo(cx + 6, 314);
      hole.lineTo(cx + 3, 344);
      hole.lineTo(cx - 3, 344);
      hole.closePath();
      const clip = new Path2D();
      clip.addPath(outer);
      clip.addPath(hole);

      const grad = g.createLinearGradient(0, 304, 0, 558);
      grad.addColorStop(0, '#8af0ff');
      grad.addColorStop(0.35, '#2e9cff');
      grad.addColorStop(1, '#1836b8');
      g.save();
      glow(g, cx, 430, 100, '#2ba4ff', 0.2);
      g.fillStyle = grad;
      g.fill(clip, 'evenodd');
      g.clip(clip, 'evenodd');
      // 玻璃幕墙横线
      g.strokeStyle = 'rgba(190,244,255,.24)';
      g.lineWidth = 1;
      for (let y = 326; y < 558; y += 14) {
        g.beginPath();
        g.moveTo(cx - 36, y);
        g.lineTo(cx + 36, y);
        g.stroke();
      }
      // 斜向反光
      fillPoly(g, [[cx - 22, 558], [cx - 8, 558], [cx + 10, 318], [cx + 2, 318]], 'rgba(208,248,255,.18)');
      fillPoly(g, [[cx + 6, 558], [cx + 12, 558], [cx + 17, 368], [cx + 12, 368]], 'rgba(208,248,255,.14)');
      g.restore();
      // 轮廓霓虹
      g.save();
      g.strokeStyle = '#7deaff';
      g.lineWidth = 2.2;
      g.shadowColor = '#39baff';
      g.shadowBlur = 14;
      g.stroke(outer);
      g.stroke(hole);
      g.restore();
      // 顶部航空灯
      glow(g, cx, 302, 13, '#9af5ff', 0.9);
    }

    function drawShanghaiTower(g, cx) {
      const path = new Path2D();
      path.moveTo(cx - 35, 558);
      path.bezierCurveTo(cx - 40, 474, cx - 35, 392, cx - 22, 332);
      path.bezierCurveTo(cx - 17, 302, cx - 11, 278, cx - 3, 250);
      path.bezierCurveTo(cx + 4, 276, cx + 9, 302, cx + 15, 334);
      path.bezierCurveTo(cx + 28, 396, cx + 34, 480, cx + 30, 558);
      path.closePath();
      const grad = g.createLinearGradient(cx - 30, 0, cx + 36, 0);
      grad.addColorStop(0, '#3642d8');
      grad.addColorStop(0.38, '#2d8dff');
      grad.addColorStop(0.7, '#4fe2ff');
      grad.addColorStop(1, '#8df5ff');
      const vgrad = g.createLinearGradient(0, 250, 0, 558);
      vgrad.addColorStop(0, 'rgba(180,250,255,.85)');
      vgrad.addColorStop(0.45, 'rgba(42,146,255,.25)');
      vgrad.addColorStop(1, 'rgba(22,38,155,.32)');
      g.save();
      glow(g, cx, 390, 130, '#2e8cff', 0.22);
      g.fillStyle = grad;
      g.fill(path);
      g.save();
      g.clip(path);
      g.fillStyle = vgrad;
      g.fillRect(cx - 50, 240, 100, 330);
      // 横向楼层线
      g.strokeStyle = 'rgba(200,248,255,.2)';
      g.lineWidth = 1;
      for (let y = 268; y < 558; y += 11) {
        g.beginPath();
        g.moveTo(cx - 48, y);
        g.lineTo(cx + 48, y + 3);
        g.stroke();
      }
      // 旋转上升的玻璃光带
      g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const off = k * 12;
        g.strokeStyle = k === 0 ? 'rgba(190,250,255,.42)' : 'rgba(120,225,255,.2)';
        g.lineWidth = k === 0 ? 5 : 3;
        g.beginPath();
        g.moveTo(cx - 34, 552 - off);
        g.bezierCurveTo(cx - 22, 480, cx + 26, 420 - off, cx + 18, 360 - off);
        g.bezierCurveTo(cx + 13, 326, cx - 6, 300 - off * 0.4, cx + 1, 264);
        g.stroke();
      }
      g.strokeStyle = 'rgba(12,38,150,.35)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx + 22, 556);
      g.bezierCurveTo(cx + 18, 470, cx + 6, 396, cx - 4, 320);
      g.stroke();
      g.restore();
      // 顶部切割感轮廓
      g.save();
      g.strokeStyle = 'rgba(170,248,255,.78)';
      g.lineWidth = 2;
      g.shadowColor = '#3ad6ff';
      g.shadowBlur = 12;
      g.stroke(path);
      g.restore();
      glow(g, cx - 3, 248, 16, '#a9f7ff', 0.95);
      g.fillStyle = '#f2feff';
      g.beginPath();
      g.arc(cx - 3, 248, 3, 0, TAU);
      g.fill();
    }

    function drawSkyline(g) {
      // 天际线底光
      glowEllipse(g, 960, 560, 700, 170, '#ff7f86', 0.45);
      glowEllipse(g, 1080, 554, 340, 138, '#57e6ff', 0.15);
      glowEllipse(g, 834, 548, 250, 120, '#ff4da6', 0.2);

      // 远排楼群剪影
      const rng = makeRng(8848);
      const palette = ['#181a4c', '#201b59', '#251e61', '#1b1b52'];
      let x = 500;
      while (x < 1430) {
        const w = 20 + rng() * 30;
        const h = 42 + rng() * 126 + (Math.abs(x - 960) > 250 ? 36 : 0);
        const top = 558 - h;
        g.fillStyle = palette[Math.floor(rng() * palette.length)];
        g.fillRect(x, top, w, h + 4);
        if (rng() > 0.55) {
          g.fillStyle = 'rgba(255,255,255,.08)';
          g.fillRect(x + w * 0.16, top, w * 0.12, h);
        }
        // 楼顶航空灯
        if (rng() > 0.62) {
          glow(g, x + w * 0.5, top, 7, rng() > 0.5 ? '#ff5a8e' : '#5feaff', 0.75);
          g.fillStyle = '#fff';
          g.fillRect(x + w * 0.5 - 1, top - 1, 2, 2);
        }
        // 零星光窗
        const cols = Math.floor(w / 8);
        const rows = Math.floor(h / 11);
        for (let i = 0; i < cols * rows * 0.14; i++) {
          const wx = x + 3 + Math.floor(rng() * cols) * 8;
          const wy = top + 5 + Math.floor(rng() * rows) * 11;
          const c = rng() > 0.6 ? '#7eeeff' : rng() > 0.4 ? '#ff83b8' : '#ffd17a';
          g.fillStyle = rgba(c, 0.28 + rng() * 0.5);
          g.fillRect(wx, wy, 3.2, 1.8);
        }
        x += w + 2 + rng() * 5;
      }

      // 两岸补楼
      const extra = [
        [688, 84, '#1b1f58'], [726, 108, '#231f62'], [760, 72, '#192052'],
        [872, 86, '#1e1e5c'], [1188, 102, '#1d2464'], [1226, 76, '#242067'], [1264, 94, '#19235a']
      ];
      for (const [ex, eh, ec] of extra) {
        g.fillStyle = ec;
        g.fillRect(ex, 558 - eh, 26, eh + 2);
        g.fillStyle = 'rgba(110,235,255,.36)';
        g.fillRect(ex + 4, 558 - eh + 8, 3, eh - 20);
        g.fillStyle = 'rgba(255,112,180,.3)';
        g.fillRect(ex + 17, 558 - eh + 18, 2, eh - 38);
      }

      // 四座地标
      drawOrientalPearl(g, 826);
      drawJinMao(g, 930);
      drawSWFC(g, 1008);
      drawShanghaiTower(g, 1122);

      // 前景塔：带 "SHANGHAI" 竖排灯牌
      const tx = 1186;
      g.fillStyle = '#1a2a78';
      g.fillRect(tx - 16, 380, 32, 180);
      const tg = g.createLinearGradient(0, 380, 0, 558);
      tg.addColorStop(0, 'rgba(95,239,255,.85)');
      tg.addColorStop(1, 'rgba(26,42,120,.2)');
      g.fillStyle = tg;
      g.fillRect(tx - 16, 380, 5, 178);
      g.fillStyle = 'rgba(255,255,255,.78)';
      g.font = `700 9px ${FONT_DISPLAY}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const letters = 'SHANGHAI';
      for (let i = 0; i < letters.length; i++) g.fillText(letters[i], tx + 2, 396 + i * 17);
      glow(g, tx, 378, 16, '#5beaff', 0.85);

      // 江面与倒影
      const water = g.createLinearGradient(0, 556, 0, 646);
      water.addColorStop(0, '#191b4d');
      water.addColorStop(0.5, '#0b0f32');
      water.addColorStop(1, '#070a24');
      g.fillStyle = water;
      g.fillRect(560, 556, 800, 104);

      g.save();
      g.globalCompositeOperation = 'lighter';
      const refl = [
        [826, '#ff4da6', 56, 0.34], [930, '#ffb347', 44, 0.32], [1008, '#39c6ff', 52, 0.34],
        [1122, '#57f1ff', 68, 0.38], [760, '#ff7a8a', 40, 0.18], [1190, '#7f8cff', 38, 0.22]
      ];
      for (const [rx, color, rw, ra] of refl) {
        for (let i = 0; i < 8; i++) {
          const yy = 562 + i * 6.4 + rng() * 2;
          const ww = rw * (1 - i * 0.055) * (0.55 + rng() * 0.65);
          g.fillStyle = rgba(color, ra * (1 - i * 0.085));
          roundRectPath(g, rx - ww / 2 + (rng() - 0.5) * 26, yy, ww, 2.1, 2);
          g.fill();
        }
      }
      // 江上观光船
      const bx = 1072;
      const by = 586;
      g.fillStyle = '#141539';
      fillRoundRect(g, bx - 28, by, 56, 10, 4, '#14173e');
      fillRoundRect(g, bx - 20, by - 6, 38, 8, 3, '#1f2a63');
      g.fillStyle = 'rgba(255,211,128,.9)';
      for (let i = 0; i < 6; i++) g.fillRect(bx - 16 + i * 6, by - 3.5, 3, 3);
      glow(g, bx - 24, by + 4, 12, '#7df4ff', 0.8);
      glow(g, bx + 24, by + 4, 12, '#ff5a9e', 0.8);
      g.restore();
    }

    /* ------------------------------------------------------------
     * 5.3 MID · 道路、人行道、万国建筑与霓虹招牌
     * ------------------------------------------------------------ */
    const RW = CONFIG.scene.roadHalf;
    const FX = CONFIG.scene.facadeX;
    const SW = CONFIG.scene.sidewalkH;

    function drawGround(g) {
      const zFar = 42;
      const zNear = 4.3;

      // 远端滨江步道
      fillPoly(g, [P(-14, SW, 44), P(14, SW, 44), P(14, SW, 40.5), P(-14, SW, 40.5)], '#1b1f49');
      drawLine(g, ...P(-12, SW + 0.1, 43.3), ...P(12, SW + 0.1, 43.3), 'rgba(110,160,235,.42)', 2);
      for (let rx = -12; rx <= 12; rx += 3) {
        const a = P(rx, SW, 43.3);
        const b = P(rx, SW + 1.15, 43.3);
        drawLine(g, a[0], a[1], b[0], b[1], 'rgba(15,20,54,.9)', Math.max(1, 30 / 43));
      }

      // 人行道
      const swNear = 4.35;
      const swL = g.createLinearGradient(0, P(0, 0, zFar)[1], 0, 1080);
      swL.addColorStop(0, '#212451');
      swL.addColorStop(0.45, '#151838');
      swL.addColorStop(1, '#0b0e26');
      fillPoly(g, [P(-FX, SW, zFar), P(-RW, 0, zFar), P(-RW, 0, swNear), P(-FX, SW, swNear)], swL);
      fillPoly(g, [P(FX, SW, zFar), P(RW, 0, zFar), P(RW, 0, swNear), P(FX, SW, swNear)], swL);

      // 人行道铺装透视线
      g.save();
      for (const side of [-1, 1]) {
        for (let z = 8; z < zFar; z += 3.2) {
          const a = P(side * RW, 0.01, z);
          const b = P(side * FX, SW + 0.01, z);
          drawLine(g, a[0], a[1], b[0], b[1], 'rgba(160,175,255,.09)', Math.max(0.6, 18 / z));
        }
      }
      g.restore();

      // 机动车道
      const roadGrad = g.createLinearGradient(0, P(0, 0, zFar)[1], 0, 1080);
      roadGrad.addColorStop(0, '#1e214f');
      roadGrad.addColorStop(0.3, '#121534');
      roadGrad.addColorStop(0.7, '#0a0d24');
      roadGrad.addColorStop(1, '#070919');
      fillPoly(g, [P(-RW, 0, zFar), P(RW, 0, zFar), P(RW, 0, swNear), P(-RW, 0, swNear)], roadGrad);

      // 路缘石
      for (const side of [-1, 1]) {
        const curb = g.createLinearGradient(0, 600, 0, 1080);
        curb.addColorStop(0, '#4e5899');
        curb.addColorStop(1, '#23284f');
        fillPoly(g, [P(side * RW, 0, zFar), P(side * (RW - 0.16), 0, zFar), P(side * (RW - 0.16), 0, swNear), P(side * RW, 0, swNear)], curb);
        const neon = g.createLinearGradient(0, 600, 0, 1080);
        neon.addColorStop(0, 'rgba(69,243,255,.18)');
        neon.addColorStop(0.45, side < 0 ? 'rgba(69,243,255,.55)' : 'rgba(255,61,154,.55)');
        neon.addColorStop(1, side < 0 ? 'rgba(69,243,255,.28)' : 'rgba(255,61,154,.28)');
        const a = P(side * (RW - 0.24), 0.012, zFar);
        const b = P(side * (RW - 0.24), 0.012, 5.2);
        g.save();
        g.strokeStyle = neon;
        g.shadowColor = side < 0 ? '#45f3ff' : '#ff3d9a';
        g.shadowBlur = 12;
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.stroke();
        g.restore();
      }

      // 地面光斑与湿地倒影
      for (const side of [-1, 1]) {
        for (const z of [10.5, 17, 25, 35]) {
          const c = P(side * 8.5, 0.2, z);
          glowEllipse(g, c[0], c[1] + 4, (2.3 * FOCAL) / z, (0.55 * FOCAL) / z, '#ffcf85', 0.24);
        }
      }
      drawReflections(g);

      // 车道标线
      const yellow = g.createLinearGradient(0, 600, 0, 1080);
      yellow.addColorStop(0, 'rgba(255,196,98,.78)');
      yellow.addColorStop(1, 'rgba(255,182,80,.32)');
      q(g, -0.3, 0.015, zFar, -0.12, 0.015, zFar, -0.12, 0.015, 5.0, -0.3, 0.015, 5.0, yellow);
      q(g, 0.12, 0.015, zFar, 0.3, 0.015, zFar, 0.3, 0.015, 5.0, 0.12, 0.015, 5.0, yellow);

      for (const laneX of [-3.7, 3.7]) {
        for (let z = 40.2; z > 5.6; z -= 4.1) {
          const z2 = z - 2.05;
          const alpha = clamp(1.15 - z / 52, 0.25, 0.8);
          q(g, laneX - 0.075, 0.016, z, laneX + 0.075, 0.016, z, laneX + 0.075, 0.016, z2, laneX - 0.075, 0.016, z2, rgba('#fff4e2', alpha * 0.65));
        }
      }
      // 道路边线
      for (const side of [-1, 1]) {
        q(g, side * 6.95 - 0.06, 0.014, zFar, side * 6.95 + 0.06, 0.014, zFar, side * 6.95 + 0.06, 0.014, 5.2, side * 6.95 - 0.06, 0.014, 5.2, 'rgba(255,244,226,.32)');
      }

      // 斑马线（近景）
      const zebra = g.createLinearGradient(0, 800, 0, 1080);
      zebra.addColorStop(0, 'rgba(255,244,226,.28)');
      zebra.addColorStop(1, 'rgba(255,244,226,.46)');
      let sx = -6.55;
      while (sx < 6.55) {
        q(g, sx, 0.018, 10.3, sx + 0.78, 0.018, 10.3, sx + 0.78, 0.018, 7.2, sx, 0.018, 7.2, zebra);
        sx += 1.34;
      }
    }

    function drawReflections(g) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const streaks = [
        [-4.7, 30, 5.4, 1.05, '#ffb347', 0.2],
        [-1.9, 28, 5.2, 1.25, '#45f3ff', 0.17],
        [0.5, 40, 10.5, 0.55, '#7c6cff', 0.2],
        [2.1, 33, 5.2, 1.5, '#ff3d9a', 0.2],
        [4.7, 26, 5.2, 1.15, '#ff7a59', 0.16],
        [-5.9, 38, 11, 0.5, '#4dffc3', 0.14]
      ];
      for (const [x, zA, zB, hw, color, alpha] of streaks) {
        const p1 = P(x - hw * 0.55, 0.02, zA);
        const p2 = P(x + hw * 0.55, 0.02, zA);
        const p3 = P(x + hw, 0.02, zB);
        const p4 = P(x - hw, 0.02, zB);
        const grad = g.createLinearGradient(0, p1[1], 0, p4[1]);
        grad.addColorStop(0, rgba(color, 0));
        grad.addColorStop(0.22, rgba(color, alpha * 0.65));
        grad.addColorStop(0.58, rgba(color, alpha));
        grad.addColorStop(1, rgba(color, 0));
        fillPoly(g, [p1, p2, p3, p4], grad);
        // 水纹横向断线，让倒影像被风吹皱
        const rng = makeRng(Math.round(x * 100 + zA));
        for (let i = 0; i < 4; i++) {
          const t = 0.18 + rng() * 0.62;
          const zz = lerp(zA, zB, t);
          const a = P(x - hw * (0.7 + rng() * 0.3), 0.022, zz);
          const b = P(x + hw * (0.7 + rng() * 0.3), 0.022, zz);
          drawLine(g, a[0], a[1], b[0], b[1], rgba(color, alpha * 0.9), Math.max(1.2, 60 / zz * 0.55));
        }
      }
      // 前景水洼
      glowEllipse(g, 1220, 956, 170, 24, '#ff4d9e', 0.22);
      glowEllipse(g, 770, 1010, 230, 28, '#3fd6ff', 0.17);
      glowEllipse(g, 1500, 1012, 140, 20, '#ffbf5a', 0.16);
      glowEllipse(g, 980, 990, 150, 18, '#7c6cff', 0.15);
      g.restore();
    }

    /** 绘制建筑立面招牌（贴合立面透视的霓虹灯箱） */
    function drawPlaneSign(g, side, zA, zB, yMid, worldH, main, sub, color, opts) {
      opts = opts || {};
      const zL = side < 0 ? Math.min(zA, zB) : Math.max(zA, zB);
      const zR = side < 0 ? Math.max(zA, zB) : Math.min(zA, zB);
      const xF = side * (FX - 0.07);
      const yT = yMid + worldH / 2;
      const yB = yMid - worldH / 2;
      const tl = P(xF, yT, zL);
      const tr = P(xF, yT, zR);
      const bl = P(xF, yB, zL);
      const br = P(xF, yB, zR);
      const lw = 300;
      const lh = Math.max(40, Math.round((lw * worldH) / Math.abs(zB - zA)));
      const a = (tr[0] - tl[0]) / lw;
      const b = (tr[1] - tl[1]) / lw;
      const c = (bl[0] - tl[0]) / lh;
      const d = (bl[1] - tl[1]) / lh;

      g.save();
      g.transform(a, b, c, d, tl[0], tl[1]);
      g.shadowColor = color;
      g.shadowBlur = 14;
      fillRoundRect(g, 3, 3, lw - 6, lh - 6, 12, 'rgba(6,8,26,.88)', color, 3);
      g.shadowBlur = 0;
      fillRoundRect(g, 9, 9, lw - 18, lh - 18, 8, null, rgba(color, 0.36), 1.2);
      const mainSize = Math.round(lh * (sub ? 0.42 : 0.55));
      g.font = `800 ${mainSize}px ${opts.mono ? FONT_DISPLAY : FONT_CN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = color;
      g.shadowBlur = 10;
      g.fillStyle = shade(color, 0.72);
      g.fillText(main, lw / 2, sub ? lh * 0.42 : lh * 0.52);
      if (sub) {
        g.shadowBlur = 6;
        g.font = `600 ${Math.round(lh * 0.2)}px ${FONT_DISPLAY}`;
        g.fillStyle = rgba('#fff4e2', 0.85);
        spacedText(g, sub, lw / 2, lh * 0.72, 3, 'center');
      }
      g.restore();

      // 立面外侧的柔光
      const cxp = (tl[0] + tr[0] + bl[0] + br[0]) / 4;
      const cyp = (tl[1] + tr[1] + bl[1] + br[1]) / 4;
      glowEllipse(g, cxp, cyp, Math.abs(tr[0] - tl[0]) * 0.9 + 30, Math.abs(bl[1] - tl[1]) * 1.4 + 22, color, 0.16);
    }

    /** 屋顶大招牌（面向镜头，像外滩真实楼顶霓虹） */
    function drawRoofSign(g, B) {
      const sg = B.sign;
      if (!sg) return;
      const z = sg.z || B.zFar - 1.2;
      const s = FOCAL / z;
      const wx = B.side * (sg.x == null ? 14.0 : sg.x);
      const pos = P(wx, sg.y, z);
      const color = sg.color;
      const fs = (sg.size || 1.5) * s;
      const subFs = Math.max(7.5, (sg.subSize || 0.48) * s);

      // 支撑杆
      const foot = P(wx, sg.y - (sg.size || 1.5) * 0.85, z + 0.1);
      drawLine(g, pos[0] - fs * 1.2, pos[1] + fs * 0.5, foot[0] - fs * 1.5, foot[1] + fs * 0.9, 'rgba(8,10,30,.8)', Math.max(1, s * 0.07));
      drawLine(g, pos[0] + fs * 1.2, pos[1] + fs * 0.5, foot[0] + fs * 1.5, foot[1] + fs * 0.9, 'rgba(8,10,30,.8)', Math.max(1, s * 0.07));

      glowEllipse(g, pos[0], pos[1], fs * (Array.from(sg.main).length * 0.62 + (sg.sub ? 1.8 : 0.6)), fs * 2.2, color, 0.2);
      g.save();
      g.font = `900 ${fs}px ${FONT_CN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = color;
      g.shadowBlur = fs * 1.05;
      g.fillStyle = color;
      g.fillText(sg.main, pos[0], pos[1]);
      g.shadowBlur = fs * 0.42;
      g.fillStyle = shade(color, 0.78);
      g.fillText(sg.main, pos[0], pos[1]);
      if (sg.sub) {
        g.font = `700 ${subFs}px ${FONT_DISPLAY}`;
        g.shadowColor = color;
        g.shadowBlur = subFs * 1.4;
        g.fillStyle = shade(color, 0.55);
        spacedText(g, sg.sub, pos[0], pos[1] + fs * 0.86, subFs * 0.3, 'center');
      }
      g.restore();
    }

    /** 垂直于立面的竖式霓虹招牌 */
    function drawBladeSign(g, B) {
      const b = B.blade;
      if (!b) return;
      const z = b.z;
      const s = FOCAL / z;
      const wx = B.side * (b.x == null ? 9.15 : b.x);
      const pos = P(wx, b.y, z);
      const h = b.height * s;
      const w = (b.width || 1.22) * s;
      const color = b.color;
      const chars = Array.from(b.text);
      const n = chars.length;
      const cell = Math.min(w * 0.8, (h - 18) / (n + 0.25));

      // 与立面的连接支架
      const wall = P(B.side * (FX - 0.05), b.y + b.height * 0.28, z);
      drawLine(g, pos[0] + (B.side < 0 ? w * 0.3 : -w * 0.3), pos[1] - h * 0.24, wall[0], wall[1], 'rgba(8,10,28,.92)', Math.max(1.5, s * 0.09));
      drawLine(g, pos[0] + (B.side < 0 ? w * 0.3 : -w * 0.3), pos[1] + h * 0.24, wall[0], wall[1], 'rgba(8,10,28,.92)', Math.max(1.5, s * 0.09));

      // 外发光
      glowEllipse(g, pos[0], pos[1], w * 2.1, h * 0.92, color, 0.2);

      g.save();
      g.shadowColor = color;
      g.shadowBlur = Math.min(34, s * 0.8);
      fillRoundRect(g, pos[0] - w / 2, pos[1] - h / 2, w, h, Math.min(10, w * 0.2), 'rgba(6,7,24,.93)', color, Math.max(1.5, s * 0.055));
      g.shadowBlur = 0;
      fillRoundRect(g, pos[0] - w / 2 + 3.5, pos[1] - h / 2 + 3.5, w - 7, h - 7, Math.min(7, w * 0.14), null, rgba(shade(color, 0.4), 0.35), 1);
      // 顶部与底部小灯珠
      for (const yy of [pos[1] - h / 2 + cell * 0.3, pos[1] + h / 2 - cell * 0.3]) {
        glow(g, pos[0], yy, cell * 0.38, color, 0.65);
      }
      g.font = `900 ${cell}px ${FONT_CN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const startY = pos[1] - (cell * (n - 1)) / 2 + 1;
      for (let i = 0; i < n; i++) {
        const cy = startY + i * cell;
        g.shadowBlur = cell * 0.55;
        g.fillStyle = color;
        g.fillText(chars[i], pos[0], cy);
        g.shadowBlur = cell * 0.22;
        g.fillStyle = shade(color, 0.76);
        g.fillText(chars[i], pos[0], cy);
      }
      // 侧面小字
      g.shadowBlur = 0;
      g.fillStyle = rgba('#fff4e2', 0.55);
      g.font = `600 ${Math.max(6, cell * 0.2)}px ${FONT_DISPLAY}`;
      g.save();
      g.translate(pos[0] + w / 2 - 4.2, pos[1]);
      g.rotate(Math.PI / 2);
      g.fillText(b.sub || 'THE BUND', 0, 0);
      g.restore();
      g.restore();
    }

    /** 南京东路口的巨幅 LED 海报屏 */
    function drawBillboard(g, cx, cy, w, h, rot) {
      g.save();
      g.translate(cx, cy);
      g.rotate(rot || -0.035);
      // 外框与立柱
      g.save();
      g.shadowColor = '#ff4d9e';
      g.shadowBlur = 28;
      fillRoundRect(g, -w / 2 - 9, -h / 2 - 9, w + 18, h + 18, 14, '#0a0b24', 'rgba(255,156,210,.65)', 2);
      g.restore();
      drawLine(g, -w * 0.26, h / 2 + 8, -w * 0.26, h / 2 + 58, '#18183a', 5);
      drawLine(g, w * 0.26, h / 2 + 8, w * 0.26, h / 2 + 58, '#18183a', 5);

      g.save();
      roundRectPath(g, -w / 2, -h / 2, w, h, 8);
      g.clip();
      const bg = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      bg.addColorStop(0, '#251260');
      bg.addColorStop(0.42, '#b21d86');
      bg.addColorStop(0.72, '#ff4f78');
      bg.addColorStop(1, '#ffb14d');
      g.fillStyle = bg;
      g.fillRect(-w / 2, -h / 2, w, h);

      // 落日圆环
      glow(g, w * 0.2, -h * 0.16, w * 0.42, '#ffd27a', 0.7);
      g.fillStyle = '#ffe2a1';
      g.beginPath();
      g.arc(w * 0.2, -h * 0.16, w * 0.2, 0, TAU);
      g.fill();
      // 竖向光条
      g.fillStyle = 'rgba(20,12,70,.62)';
      for (let i = 0; i < 6; i++) {
        const bw = w * 0.055;
        g.fillRect(-w * 0.36 + i * w * 0.085, -h * 0.02 + i * 5, bw, h * 0.6);
      }
      // 江面波纹
      g.strokeStyle = 'rgba(255,236,196,.6)';
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.ellipse(-w * 0.1 + i * w * 0.12, h * 0.2 + i * 9, w * 0.2, 5, 0, 0, Math.PI);
        g.stroke();
      }
      // 主标题
      g.fillStyle = '#fff7ea';
      g.shadowColor = '#ff3d9a';
      g.shadowBlur = 16;
      g.font = `900 ${w * 0.255}px ${FONT_CN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('夜上海', 0, -h * 0.16);
      g.shadowBlur = 6;
      g.font = `700 ${w * 0.085}px ${FONT_DISPLAY}`;
      g.fillStyle = '#ffe6b5';
      spacedText(g, 'SHANGHAI', 0, -h * 0.02, w * 0.045, 'center');
      // 底部胶囊
      fillRoundRect(g, -w * 0.33, h * 0.34, w * 0.66, h * 0.085, h * 0.043, 'rgba(8,8,32,.82)', 'rgba(255,240,210,.5)', 1.5);
      g.fillStyle = '#fff4e2';
      g.font = `700 ${w * 0.06}px ${FONT_DISPLAY}`;
      spacedText(g, 'THE BUND · AFTER DARK', 0, h * 0.385, 2.2, 'center');
      // 扫描线
      g.fillStyle = 'rgba(8,6,38,.15)';
      for (let y = -h / 2; y < h / 2; y += 5) g.fillRect(-w / 2, y, w, 1.5);
      g.restore();

      // 边框高光
      fillRoundRect(g, -w / 2, -h / 2, w, h, 8, null, 'rgba(255,196,228,.55)', 2);
      g.restore();
    }

    /** 生成一栋建筑的立面（含窗、柱、檐口、店面与屋顶） */
    function drawBuilding(g, B) {
      const side = B.side;
      const xF = side * FX;
      const zN = B.zNear;
      const zF = B.zFar;
      const y0 = SW;
      const yT = y0 + B.h;
      const rng = makeRng(B.seed || 1);
      const wall = B.wall;
      const accent = B.accent || PALETTE.amber;

      /* ---- 朝向镜头的侧墙 ---- */
      const xOut = side * 26;
      const sideGrad = g.createLinearGradient(P(xF, 0, zN)[0], 0, P(xOut, 0, zN)[0], 0);
      sideGrad.addColorStop(0, shade(B.sideWall || '#6f4a47', -0.1));
      sideGrad.addColorStop(1, shade(B.sideWall || '#6f4a47', -0.42));
      fillPoly(g, [P(xF, y0, zN), P(xF, yT, zN), P(xOut, yT, zN), P(xOut, y0, zN)], sideGrad);
      // 侧墙窗
      for (let row = 0; row < Math.floor((B.h - 2) / 3.5); row++) {
        const wy = y0 + 5.2 + row * 3.5;
        if (wy + 1.5 > yT) break;
        for (let col = 0; col < 4; col++) {
          const wx = side * (14.2 + col * 2.7);
          const lit = rng() > 0.42;
          const colr = rng() > 0.82 ? '#8fefff' : '#ffd182';
          q(g, wx - 0.55, wy, zN - 0.03, wx + 0.55, wy, zN - 0.03, wx + 0.55, wy + 1.5, zN - 0.03, wx - 0.55, wy + 1.5, zN - 0.03, lit ? rgba(colr, 0.72) : 'rgba(30,22,46,.55)');
          q(g, wx - 0.02, wy, zN - 0.04, wx + 0.02, wy, zN - 0.04, wx + 0.02, wy + 1.5, zN - 0.04, wx - 0.02, wy + 1.5, zN - 0.04, rgba(wall, 0.42));
        }
      }

      /* ---- 临街立面 ---- */
      const nearTop = P(xF, yT, zN);
      const farTop = P(xF, yT, zF);
      const nearBot = P(xF, y0, zN);
      const farBot = P(xF, y0, zF);
      const facPath = new Path2D();
      facPath.moveTo(nearBot[0], nearBot[1]);
      facPath.lineTo(nearTop[0], nearTop[1]);
      facPath.lineTo(farTop[0], farTop[1]);
      facPath.lineTo(farBot[0], farBot[1]);
      facPath.closePath();

      const wallGrad = g.createLinearGradient(nearTop[0], 0, farTop[0], 0);
      wallGrad.addColorStop(0, shade(wall, -0.14));
      wallGrad.addColorStop(0.45, shade(wall, 0.04));
      wallGrad.addColorStop(1, shade(wall, -0.3));

      g.save();
      g.clip(facPath);
      g.fillStyle = wallGrad;
      g.fill(facPath);

      // 暖色泛光（越靠近地面与招牌越亮）
      const flood = g.createLinearGradient(0, farTop[1], 0, P(xF, 1.0, (zN + zF) / 2)[1]);
      flood.addColorStop(0, 'rgba(255,196,128,.2)');
      flood.addColorStop(0.45, 'rgba(255,180,110,.04)');
      flood.addColorStop(1, 'rgba(24,12,44,.52)');
      g.fillStyle = flood;
      g.fillRect(Math.min(nearTop[0], farTop[0]), Math.min(nearTop[1], farTop[1]) - 10, Math.abs(nearTop[0] - farTop[0]) + 10, Math.abs(nearBot[1] - nearTop[1]) + 30);

      // 楼层与开间
      const bays = Math.max(3, Math.round((zF - zN) / 2.55));
      const bayW = (zF - zN) / bays;
      const upperStart = 4.5;
      const floorH = 2.95;
      const floors = Math.max(2, Math.floor((B.h - 4.8) / floorH));
      const litPalette = ['#ffd486', '#ffc46f', '#ffe3aa', '#ffb65e', '#ffdca0'];
      const coolPalette = ['#8deeff', '#b7e9ff'];
      const planeX = xF - side * 0.04;

      // 底层橱窗
      for (let c = 0; c < bays; c++) {
        const z0 = zN + c * bayW;
        const z1 = z0 + bayW;
        const zIn0 = z0 + bayW * 0.16;
        const zIn1 = z1 - bayW * 0.16;
        const shopColors = ['#ffd184', '#ffbd69', '#ffe4b2', '#ff9d64', '#8cecff', '#ffcf8a'];
        const shopCol = B.shopColor && c === Math.floor(bays / 2) ? B.shopColor : shopColors[Math.floor(rng() * shopColors.length)];
        q(g, xF - side * 0.03, 0.55, zIn0, xF - side * 0.03, 0.55, zIn1, xF - side * 0.03, 3.25, zIn1, xF - side * 0.03, 3.25, zIn0, rgba(shopCol, 0.88));
        // 橱窗内暖色渐变
        const sp0 = P(xF - side * 0.03, 0.55, zIn1);
        const sp1 = P(xF - side * 0.03, 3.25, zIn1);
        const shopGrad = g.createLinearGradient(0, sp1[1], 0, sp0[1]);
        shopGrad.addColorStop(0, 'rgba(255,247,220,.42)');
        shopGrad.addColorStop(1, 'rgba(255,159,90,.08)');
        q(g, xF - side * 0.03, 0.55, zIn0, xF - side * 0.03, 0.55, zIn1, xF - side * 0.03, 3.25, zIn1, xF - side * 0.03, 3.25, zIn0, shopGrad);
        // 橱窗竖框
        const midZ = (z0 + z1) / 2;
        q(g, xF - side * 0.04, 0.55, midZ - bayW * 0.03, xF - side * 0.04, 0.55, midZ + bayW * 0.03, xF - side * 0.04, 3.25, midZ + bayW * 0.03, xF - side * 0.04, 3.25, midZ - bayW * 0.03, rgba(shade(wall, -0.4), 0.92));
        // 雨棚
        q(g, xF - side * 0.5, 3.36, z0 + 0.15, xF - side * 0.5, 3.36, z1 - 0.15, xF - side * 0.5, 3.72, z1 - 0.15, xF - side * 0.5, 3.72, z0 + 0.15, B.awning || '#1a1d54');
        q(g, xF - side * 0.5, 3.72, z0 + 0.15, xF - side * 0.5, 3.72, z1 - 0.15, xF - side * 0.5, 3.82, z1 - 0.15, xF - side * 0.5, 3.82, z0 + 0.15, rgba(accent, 0.78));
      }

      // 上部楼层窗
      for (let f = 0; f < floors; f++) {
        const fy = upperStart + f * floorH;
        const wy0 = fy + 0.62;
        const wy1 = fy + 2.38;
        if (wy1 > B.h - 1.1) break;
        for (let c = 0; c < bays; c++) {
          const z0 = zN + c * bayW;
          const z1 = z0 + bayW;
          const zIn0 = z0 + bayW * 0.23;
          const zIn1 = z1 - bayW * 0.23;
          const roll = rng();
          let fill;
          if (roll < 0.68) fill = rgba(litPalette[Math.floor(rng() * litPalette.length)], 0.86);
          else if (roll < 0.79) fill = rgba(coolPalette[Math.floor(rng() * coolPalette.length)], 0.72);
          else fill = 'rgba(26,20,44,.7)';
          q(g, planeX, wy0, zIn0, planeX, wy0, zIn1, planeX, wy1, zIn1, planeX, wy1, zIn0, fill);
          // 窗楣 / 窗台
          q(g, planeX - side * 0.01, wy1 + 0.05, zIn0 - 0.1, planeX - side * 0.01, wy1 + 0.05, zIn1 + 0.1, planeX - side * 0.01, wy1 + 0.26, zIn1 + 0.1, planeX - side * 0.01, wy1 + 0.26, zIn0 - 0.1, rgba(shade(wall, 0.32), 0.68));
          q(g, planeX - side * 0.02, wy0 - 0.2, zIn0 - 0.08, planeX - side * 0.02, wy0 - 0.2, zIn1 + 0.08, planeX - side * 0.02, wy0 - 0.04, zIn1 + 0.08, planeX - side * 0.02, wy0 - 0.04, zIn0 - 0.08, rgba(shade(wall, -0.3), 0.6));
          // 窗中竖梃
          const zMid = (zIn0 + zIn1) / 2;
          q(g, planeX - side * 0.01, wy0, zMid - 0.028, planeX - side * 0.01, wy0, zMid + 0.028, planeX - side * 0.01, wy1, zMid + 0.028, planeX - side * 0.01, wy1, zMid - 0.028, rgba(shade(wall, -0.36), 0.72));
          // 局部小阳台
          if (B.style === 'classic' && f < 2 && c % 2 === 0) {
            q(g, xF - side * 0.55, wy0 - 0.08, zIn0, xF - side * 0.55, wy0 - 0.08, zIn1, xF - side * 0.55, wy0 + 0.3, zIn1, xF - side * 0.55, wy0 + 0.3, zIn0, rgba(shade(wall, 0.25), 0.82), rgba(shade(wall, -0.3), 0.6), 1);
          }
        }
        // 层间腰线
        q(g, planeX, fy - 0.12, zN, planeX, fy - 0.12, zF, planeX, fy + 0.08, zF, planeX, fy + 0.08, zN, rgba(shade(wall, -0.26), 0.5));
      }

      // 竖向壁柱
      for (let c = 1; c < bays; c++) {
        const z = zN + c * bayW;
        q(g, xF - side * 0.03, 3.8, z - 0.17, xF - side * 0.03, 3.8, z + 0.17, xF - side * 0.03, yT - 0.9, z + 0.17, xF - side * 0.03, yT - 0.9, z - 0.17, rgba(shade(wall, 0.28), 0.52));
        q(g, xF - side * 0.035, 3.8, z + 0.12, xF - side * 0.035, 3.8, z + 0.19, xF - side * 0.035, yT - 0.9, z + 0.19, xF - side * 0.035, yT - 0.9, z + 0.12, rgba(shade(wall, -0.35), 0.45));
      }

      // 檐口与女儿墙
      q(g, xF - side * 0.05, B.h - 0.3, zN, xF - side * 0.05, B.h - 0.3, zF, xF - side * 0.05, B.h + 0.1, zF, xF - side * 0.05, B.h + 0.1, zN, rgba(shade(wall, 0.3), 0.86));
      q(g, xF - side * 0.06, B.h + 0.1, zN, xF - side * 0.06, B.h + 0.1, zF, xF - side * 0.06, B.h + 0.55, zF, xF - side * 0.06, B.h + 0.55, zN, rgba(shade(wall, -0.2), 0.92), rgba(accent, 0.35), 1.2);
      q(g, xF - side * 0.07, B.h - 1.25, zN, xF - side * 0.07, B.h - 1.25, zF, xF - side * 0.07, B.h - 0.88, zF, xF - side * 0.07, B.h - 0.88, zN, rgba(shade(wall, 0.34), 0.7));

      // 立面泛光光斑
      glowEllipse(g, P(xF - side * 0.05, B.h * 0.55, zN * 0.6 + zF * 0.4)[0], P(xF - side * 0.05, B.h * 0.55, zN * 0.6 + zF * 0.4)[1], (5.8 * FOCAL) / ((zN + zF) / 2), (6.4 * FOCAL) / ((zN + zF) / 2), '#ffbe7c', 0.16);

      g.restore();

      // 立面轮廓高光
      g.save();
      g.strokeStyle = 'rgba(255,220,168,.28)';
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(nearBot[0], nearBot[1]);
      g.lineTo(nearTop[0], nearTop[1]);
      g.lineTo(farTop[0], farTop[1]);
      g.stroke();
      g.restore();

      /* ---- 屋顶造型 ---- */
      const zc = (zN + zF) / 2;

      if (B.style === 'pyramid') {
        const b1 = P(side * 11.6, yT, zc + 0.8);
        const b2 = P(side * 21.8, yT, zc + 0.8);
        const apex = P(side * 16.2, yT + 6.0, zc + 0.8);
        glowEllipse(g, apex[0], apex[1] + 30, 150, 80, '#4dffc3', 0.14);
        const rg = g.createLinearGradient(0, apex[1], 0, b1[1]);
        rg.addColorStop(0, '#4cc0ad');
        rg.addColorStop(0.5, '#267f7c');
        rg.addColorStop(1, '#113f4a');
        fillPoly(g, [b1, b2, apex], rg, 'rgba(147,245,220,.6)', 1.6);
        // 铜绿屋脊
        drawLine(g, apex[0], apex[1], (b1[0] + b2[0]) / 2 + (b2[0] - b1[0]) * 0.16, b1[1], 'rgba(159,247,226,.5)', 2);
        drawLine(g, apex[0], apex[1], (b1[0] + b2[0]) / 2 - (b2[0] - b1[0]) * 0.2, b1[1], 'rgba(7,32,46,.45)', 2.5);
        // 屋顶小老虎窗
        const dm = P(side * 16.2, yT + 1.7, zc + 0.7);
        fillRoundRect(g, dm[0] - 10, dm[1] - 10, 20, 22, 8, '#0f3242', 'rgba(255,214,138,.75)', 1.6);
        glow(g, dm[0], dm[1], 16, '#ffd27a', 0.8);
      } else if (B.style === 'dome') {
        const xc = side * 16.2;
        const pIn = P(side * 11.8, yT, zc + 0.5);
        const pOut = P(side * 21.6, yT, zc + 0.5);
        const cx = (pIn[0] + pOut[0]) / 2;
        const rx = Math.abs(pOut[0] - pIn[0]) / 2;
        const ry = rx * 0.68;
        const by = pIn[1];
        // 鼓座
        q(g, side * 11.8, yT, zc + 0.7, side * 21.6, yT, zc + 0.7, side * 21.6, yT + 1.5, zc + 0.7, side * 11.8, yT + 1.5, zc + 0.7, '#b88f62');
        for (let i = 0; i < 7; i++) {
          const dx = lerp(-rx * 0.85, rx * 0.85, i / 6);
          fillRoundRect(g, cx + dx - rx * 0.045, by - ry * 0.2, rx * 0.09, rx * 0.2, 2, '#3c2a48');
        }
        glowEllipse(g, cx, by - ry * 0.3, rx * 1.5, ry * 1.3, '#ffca80', 0.2);
        // 穹顶
        g.save();
        g.beginPath();
        g.ellipse(cx, by, rx, ry, 0, Math.PI, TAU);
        g.closePath();
        const dg = g.createLinearGradient(cx - rx, by - ry, cx + rx, by);
        dg.addColorStop(0, '#55b8a6');
        dg.addColorStop(0.45, '#2a827e');
        dg.addColorStop(1, '#123f4c');
        g.fillStyle = dg;
        g.fill();
        g.strokeStyle = 'rgba(170,246,224,.55)';
        g.lineWidth = 1.6;
        g.stroke();
        // 穹顶肋线
        g.strokeStyle = 'rgba(9,48,58,.42)';
        g.lineWidth = 1.4;
        for (let i = -2; i <= 2; i++) {
          g.beginPath();
          g.moveTo(cx + (rx * i) / 3, by);
          g.quadraticCurveTo(cx + (rx * i) / 3.6, by - ry * 0.75, cx, by - ry);
          g.stroke();
        }
        g.restore();
        // 采光亭
        const lx = cx;
        const ly = by - ry;
        fillRoundRect(g, lx - rx * 0.085, ly - rx * 0.23, rx * 0.17, rx * 0.24, 3, '#124552', 'rgba(255,214,130,.7)', 1.3);
        fillPoly(g, [[lx - rx * 0.11, ly - rx * 0.23], [lx + rx * 0.11, ly - rx * 0.23], [lx, ly - rx * 0.42]], '#2f958c', 'rgba(170,246,224,.55)', 1.2);
        glow(g, lx, ly - rx * 0.18, rx * 0.45, '#ffd27a', 0.8);
      } else if (B.style === 'stepped' || B.style === 'deco') {
        // 装饰艺术风格的退台冠部
        const tiers = [
          { inset: 1.2, zcIn: 0.8, up: 2.8, tone: -0.06 },
          { inset: 2.6, zcIn: 1.2, up: 2.5, tone: 0.06 },
          { inset: 3.9, zcIn: 1.5, up: 2.1, tone: -0.1 }
        ];
        let curY = yT + 0.5;
        for (const t of tiers) {
          const xa = side * (11.4 + t.inset);
          const xb = side * (22.0 - t.inset);
          const z0 = zc - 2.2 + t.zcIn;
          const z1 = zc + 2.2 - t.zcIn;
          const n0 = P(xa, curY, z0);
          const n1 = P(xa, curY + t.up, z0);
          const f1 = P(xa, curY + t.up, z1);
          const f0 = P(xa, curY, z1);
          const gTop = g.createLinearGradient(n0[0], 0, f0[0], 0);
          gTop.addColorStop(0, shade(wall, t.tone + 0.12));
          gTop.addColorStop(1, shade(wall, t.tone - 0.3));
          fillPoly(g, [n0, n1, f1, f0], gTop, 'rgba(255,222,170,.26)', 1.2);
          // 退台窗带
          for (let wc = 0; wc < 3; wc++) {
            const wz = lerp(z0, z1, 0.26 + wc * 0.24);
            const wA = P(xa - side * 0.02, curY + t.up * 0.28, wz - 0.3);
            const wB = P(xa - side * 0.02, curY + t.up * 0.28, wz + 0.3);
            const wC = P(xa - side * 0.02, curY + t.up * 0.76, wz + 0.3);
            const wD = P(xa - side * 0.02, curY + t.up * 0.76, wz - 0.3);
            fillPoly(g, [wA, wB, wC, wD], rgba(wc === 1 ? accent : '#ffd489', wc === 1 ? 0.62 : 0.74));
          }
          drawLine(g, n1[0], n1[1], f1[0], f1[1], rgba(accent, 0.55), 2);
          curY += t.up;
        }
        // 顶部尖塔与灯
        const sx = P(side * 16.5, curY, zc);
        const topP = P(side * 16.5, curY + 4.6, zc);
        g.strokeStyle = shade(wall, 0.25);
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(sx[0], sx[1]);
        g.lineTo(topP[0], topP[1]);
        g.stroke();
        glow(g, topP[0], topP[1], 20, accent, 0.9);
        g.fillStyle = '#fffbe8';
        g.beginPath();
        g.arc(topP[0], topP[1], 3, 0, TAU);
        g.fill();
      } else if (B.style === 'clock') {
        // 海关大楼钟楼：塔身、钟面、铜绿尖顶
        const zT = lerp(zN, zF, 0.37);
        const half = 2.35;
        const xIn = side * (FX - 0.1);
        const xOutT = side * (FX + 6.4);
        const topT = B.h + 9.6;
        const zFront = zT - half;

        // 塔身临街面（叠在立面之上）
        const tPath = new Path2D();
        const a0 = P(xIn, y0, zT + half);
        const a1 = P(xIn, topT, zT + half);
        const a2 = P(xIn, topT, zFront);
        const a3 = P(xIn, y0, zFront);
        tPath.moveTo(a0[0], a0[1]);
        tPath.lineTo(a1[0], a1[1]);
        tPath.lineTo(a2[0], a2[1]);
        tPath.lineTo(a3[0], a3[1]);
        tPath.closePath();
        g.save();
        g.clip(tPath);
        const tg = g.createLinearGradient(a0[0], 0, a2[0], 0);
        tg.addColorStop(0, shade(wall, -0.12));
        tg.addColorStop(1, shade(wall, 0.1));
        g.fillStyle = tg;
        g.fill(tPath);
        for (let f = 0; f < 6; f++) {
          const wy = 5.5 + f * 3.5;
          if (wy > topT - 6) break;
          q(g, xIn, wy, zT - 0.7, xIn, wy, zT + 0.7, xIn, wy + 1.8, zT + 0.7, xIn, wy + 1.8, zT - 0.7, rgba('#ffd88d', 0.82));
          q(g, xIn, wy - 0.12, zT - 0.8, xIn, wy - 0.12, zT + 0.8, xIn, wy + 0.05, zT + 0.8, xIn, wy + 0.05, zT - 0.8, rgba(shade(wall, 0.3), 0.7));
        }
        g.restore();

        // 塔身正面（朝向镜头）
        const fPath = new Path2D();
        const f0 = P(xIn, y0, zFront);
        const f1 = P(xIn, topT, zFront);
        const f2 = P(xOutT, topT, zFront);
        const f3 = P(xOutT, y0, zFront);
        fPath.moveTo(f0[0], f0[1]);
        fPath.lineTo(f1[0], f1[1]);
        fPath.lineTo(f2[0], f2[1]);
        fPath.lineTo(f3[0], f3[1]);
        fPath.closePath();
        glowEllipse(g, (f0[0] + f2[0]) / 2, P(xIn, topT - 4, zFront)[1], 170, 170, '#ffd596', 0.18);
        g.save();
        g.clip(fPath);
        const fg = g.createLinearGradient(0, f1[1], 0, f0[1]);
        fg.addColorStop(0, shade(wall, 0.12));
        fg.addColorStop(0.45, shade(wall, 0.02));
        fg.addColorStop(1, shade(wall, -0.24));
        g.fillStyle = fg;
        g.fill(fPath);
        // 竖向壁柱
        for (let i = 0; i < 5; i++) {
          const px = lerp(xIn, xOutT, 0.1 + i * 0.2);
          q(g, px, y0 + 1, zFront - 0.02, px + side * 0.35, y0 + 1, zFront - 0.02, px + side * 0.35, topT - 1, zFront - 0.02, px, topT - 1, zFront - 0.02, rgba(shade(wall, -0.3), 0.34));
          q(g, px + side * 0.35, y0 + 1, zFront - 0.02, px + side * 0.7, y0 + 1, zFront - 0.02, px + side * 0.7, topT - 1, zFront - 0.02, px + side * 0.35, topT - 1, zFront - 0.02, rgba(shade(wall, 0.3), 0.35));
        }
        // 细长窗
        for (let i = 0; i < 4; i++) {
          for (let f = 0; f < 5; f++) {
            const wx = lerp(xIn, xOutT, 0.18 + i * 0.215);
            const wy = 5.2 + f * 3.45;
            if (wy > topT - 8) break;
            q(g, wx, wy, zFront - 0.02, wx + side * 0.8, wy, zFront - 0.02, wx + side * 0.8, wy + 1.65, zFront - 0.02, wx, wy + 1.65, zFront - 0.02, f === 3 && i % 2 ? 'rgba(39,28,58,.6)' : rgba('#ffd58b', 0.82));
          }
        }
        // 檐口
        q(g, xIn, topT - 2.2, zFront - 0.03, xOutT, topT - 2.2, zFront - 0.03, xOutT, topT - 1.55, zFront - 0.03, xIn, topT - 1.55, zFront - 0.03, rgba(shade(wall, 0.32), 0.92));
        q(g, xIn, topT - 0.9, zFront - 0.03, xOutT, topT - 0.9, zFront - 0.03, xOutT, topT - 0.35, zFront - 0.03, xIn, topT - 0.35, zFront - 0.03, rgba(shade(wall, 0.22), 0.92), rgba(accent, 0.5), 1.5);
        g.restore();

        // 钟面
        const cClock = P(side * (FX + 3.25), topT - 4.25, zFront - 0.05);
        const clockS = FOCAL / (zFront - 0.05);
        const cr = 1.72 * clockS;
        glow(g, cClock[0], cClock[1], cr * 2.3, '#ffd489', 0.5);
        g.save();
        g.fillStyle = '#0a0b20';
        g.beginPath();
        g.arc(cClock[0], cClock[1], cr * 1.13, 0, TAU);
        g.fill();
        const cg = g.createRadialGradient(cClock[0] - cr * 0.3, cClock[1] - cr * 0.35, cr * 0.1, cClock[0], cClock[1], cr);
        cg.addColorStop(0, '#fffaf0');
        cg.addColorStop(0.65, '#ffe3a6');
        cg.addColorStop(1, '#f1b766');
        g.fillStyle = cg;
        g.beginPath();
        g.arc(cClock[0], cClock[1], cr, 0, TAU);
        g.fill();
        g.strokeStyle = '#7a4b27';
        g.lineWidth = Math.max(1.5, cr * 0.085);
        g.beginPath();
        g.arc(cClock[0], cClock[1], cr * 0.93, 0, TAU);
        g.stroke();
        // 刻度
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          const r1 = cr * (i % 3 === 0 ? 0.7 : 0.78);
          const r2 = cr * 0.88;
          drawLine(g, cClock[0] + Math.sin(a) * r1, cClock[1] - Math.cos(a) * r1, cClock[0] + Math.sin(a) * r2, cClock[1] - Math.cos(a) * r2, '#5b3626', Math.max(1.2, cr * (i % 3 === 0 ? 0.075 : 0.045)));
        }
        // 指针 21:47
        const hourA = ((21 + 47 / 60) / 12) * TAU;
        const minA = (47 / 60) * TAU;
        drawLine(g, cClock[0], cClock[1], cClock[0] + Math.sin(hourA) * cr * 0.48, cClock[1] - Math.cos(hourA) * cr * 0.48, '#24172b', Math.max(2.2, cr * 0.1));
        drawLine(g, cClock[0], cClock[1], cClock[0] + Math.sin(minA) * cr * 0.7, cClock[1] - Math.cos(minA) * cr * 0.7, '#24172b', Math.max(1.8, cr * 0.07));
        g.fillStyle = '#ffcc66';
        g.beginPath();
        g.arc(cClock[0], cClock[1], cr * 0.09, 0, TAU);
        g.fill();
        g.restore();

        // 钟楼铜绿尖顶
        const bL = P(xIn - side * 1.0, topT, zFront + 0.8);
        const bR = P(xOutT + side * 1.0, topT, zFront + 0.8);
        const apex = P(side * (FX + 3.3), topT + 7.2, zFront + 0.8);
        const roofG = g.createLinearGradient(0, apex[1], 0, bL[1]);
        roofG.addColorStop(0, '#4fc4ad');
        roofG.addColorStop(0.55, '#247d7a');
        roofG.addColorStop(1, '#0f3d49');
        fillPoly(g, [bL, bR, apex], roofG, 'rgba(160,248,226,.62)', 1.8);
        drawLine(g, apex[0], apex[1], lerp(bL[0], bR[0], 0.36), bL[1], 'rgba(160,248,226,.42)', 2);
        drawLine(g, apex[0], apex[1], lerp(bL[0], bR[0], 0.68), bR[1], 'rgba(7,30,44,.4)', 2.2);
        const spire = P(side * (FX + 3.3), topT + 10.6, zFront + 0.8);
        drawLine(g, apex[0], apex[1], spire[0], spire[1], '#8fe8d2', 2.3);
        glow(g, spire[0], spire[1], 20, '#ff6b8e', 0.85);
        g.fillStyle = '#ffe9ef';
        g.beginPath();
        g.arc(spire[0], spire[1], 3, 0, TAU);
        g.fill();
      }

      /* ---- LED 巨屏 ---- */
      if (B.billboard) {
        drawBillboard(g, B.billboard.x, B.billboard.y, B.billboard.w, B.billboard.h, B.billboard.rot);
      }

      /* ---- 招牌 ---- */
      if (B.storeSign) {
        const ss = B.storeSign;
        drawPlaneSign(g, side, ss.zA, ss.zB, ss.y, ss.h, ss.main, ss.sub, ss.color, { mono: ss.mono });
      }
      drawRoofSign(g, B);
      drawBladeSign(g, B);
    }

    function drawBuildings(g) {
      const wall = PALETTE;
      const buildings = [
        // 左侧（从近到远；zNear 越小越靠近镜头，zFar 越大越远）
        {
          side: -1, zNear: 6.0, zFar: 17.0, h: 20.5, style: 'classic', wall: '#b87956', sideWall: '#6a4649', seed: 11, accent: '#ffbf5a',
          sign: { main: '外滩源', sub: 'BUND SOURCE', color: '#ffbf5a', y: 22.8, x: 14.2, size: 1.25, subSize: 0.42, z: 16.2 }
        },
        {
          side: -1, zNear: 17.0, zFar: 26.0, h: 24.5, style: 'pyramid', wall: '#c69862', sideWall: '#62434a', seed: 22, accent: '#4dffc3', awning: '#182465',
          sign: { main: '和平饭店', sub: 'PEACE HOTEL', color: '#ffd27a', y: 32.4, x: 14.4, size: 1.35, subSize: 0.46, z: 24.6 },
          blade: { text: '和平饭店', sub: 'PEACE HOTEL', color: '#45f3ff', z: 29.0, x: 9.0, y: 11.2, height: 5.2 },
          storeSign: { main: 'PEACE HOTEL', sub: '和平饭店 · SINCE 1929', color: '#ffbf5a', zA: 18.2, zB: 22.2, y: 4.5, h: 1.2, mono: true }
        },
        {
          side: -1, zNear: 26.0, zFar: 34.0, h: 21.5, style: 'dome', wall: '#d8b276', sideWall: '#684950', seed: 33, accent: '#ffbf5a', awning: '#2a235c',
          sign: { main: '汇丰银行', sub: 'HSBC', color: '#ffe0a0', y: 29.0, x: 14.4, size: 1.15, subSize: 0.42, z: 33.0 },
          storeSign: { main: 'HSBC', sub: '汇丰银行', color: '#ffbf5a', zA: 27.4, zB: 30.6, y: 4.5, h: 1.15, mono: true }
        },
        {
          side: -1, zNear: 34.0, zFar: 42.0, h: 23.0, style: 'stepped', wall: '#b78b5f', sideWall: '#5c404b', seed: 44, accent: '#4dffc3', awning: '#172a52',
          sign: { main: '中国银行', sub: 'BANK OF CHINA', color: '#4dffc3', y: 28.2, x: 13.6, size: 1.22, subSize: 0.42, z: 41.0 },
          blade: { text: '中国银行', sub: 'BANK OF CHINA', color: '#4dffc3', z: 37.3, x: 9.05, y: 12.2, height: 5.2 }
        },

        // 右侧
        {
          side: 1, zNear: 6.0, zFar: 18.0, h: 25.0, style: 'deco', wall: '#b98558', sideWall: '#62414a', seed: 55, accent: '#ff5db1', awning: '#2c174f',
          sign: { main: '南京东路', sub: 'NANJING RD E', color: '#ff5db1', y: 34.8, x: 14.2, size: 1.35, subSize: 0.46, z: 17.2 },
          storeSign: { main: 'CAFE', sub: '咖啡 · 夜宵', color: '#45f3ff', zA: 10.4, zB: 13.0, y: 4.5, h: 1.15, mono: true },
          billboard: { x: 1456, y: 402, w: 228, h: 292, rot: -0.045 }
        },
        {
          side: 1, zNear: 18.0, zFar: 27.0, h: 23.5, style: 'stepped', wall: '#c99c66', sideWall: '#64454c', seed: 66, accent: '#ffbf5a', awning: '#1a1b52',
          sign: { main: '永安百货', sub: 'WING ON', color: '#ffbf5a', y: 32.6, x: 14.2, size: 1.3, subSize: 0.46, z: 25.6 },
          blade: { text: '永安百货', sub: 'WING ON', color: '#ff5db1', z: 21.4, x: 10.1, y: 11.5, height: 5.5 },
          storeSign: { main: 'WING ON', sub: '永安百货 · 1918', color: '#ff5db1', zA: 22.2, zB: 25.6, y: 4.5, h: 1.15, mono: true }
        },
        {
          side: 1, zNear: 27.0, zFar: 35.0, h: 24.0, style: 'clock', wall: '#d2ab73', sideWall: '#68484c', seed: 77, accent: '#ffd27a', awning: '#1a2358',
          sign: { main: '海关大楼', sub: 'CUSTOMS HOUSE', color: '#ffe0a0', y: 39.6, x: 13.3, size: 1.28, subSize: 0.42, z: 31.6 },
          blade: { text: '海关大楼', sub: 'CUSTOMS HOUSE', color: '#45f3ff', z: 30.6, x: 9.0, y: 11.6, height: 5.2 },
          storeSign: { main: 'CUSTOMS HOUSE', sub: '海关大楼 · 1927', color: '#ffe0a0', zA: 28.0, zB: 30.4, y: 4.4, h: 1.0, mono: true }
        },
        {
          side: 1, zNear: 35.0, zFar: 42.0, h: 20.0, style: 'classic', wall: '#bd8b5f', sideWall: '#5f404a', seed: 88, accent: '#4dffc3', awning: '#17304f',
          sign: { main: '外滩', sub: 'THE BUND', color: '#4dffc3', y: 27.4, x: 14.1, size: 1.2, subSize: 0.42, z: 41.0 },
          blade: { text: '外滩', sub: 'THE BUND', color: '#ffbf5a', z: 38.4, x: 10.2, y: 12.0, height: 4.0 }
        }
      ];

      // 由远及近绘制，近处自然遮住远处
      buildings.sort((a, b) => b.zFar - a.zFar || b.zNear - a.zNear);
      for (const b of buildings) drawBuilding(g, b);
    }

    function drawMid(g) {
      drawGround(g);
      drawBuildings(g);
    }

    /* ------------------------------------------------------------
     * 5.4 STREET · 行道树 / 路灯 / 行人 / 车辆 / 路锥 / 路牌
     * ------------------------------------------------------------ */
    function drawGroundShadow(g, x, y, rx, ry, alpha) {
      g.save();
      const gr = g.createRadialGradient(x, y, 0, x, y, rx);
      gr.addColorStop(0, `rgba(2,3,15,${alpha})`);
      gr.addColorStop(0.6, `rgba(2,3,15,${alpha * 0.55})`);
      gr.addColorStop(1, 'rgba(2,3,15,0)');
      g.translate(x, y);
      g.scale(1, ry / rx);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    }

    function drawTree(g, x, z, seed) {
      const rng = makeRng(seed);
      const s = FOCAL / z;
      const base = P(x, SW, z);
      const bx = base[0];
      const by = base[1];
      const canY = P(x, 5.9, z)[1];
      const rx = 2.7 * s;
      const ry = 2.15 * s;

      drawGroundShadow(g, bx, by + 3, 2.2 * s, 0.42 * s, 0.6);

      // 树干
      const trunkG = g.createLinearGradient(bx - 0.22 * s, 0, bx + 0.22 * s, 0);
      trunkG.addColorStop(0, '#3a2730');
      trunkG.addColorStop(0.55, '#6f4d3d');
      trunkG.addColorStop(1, '#2e2230');
      fillPoly(g, [[bx - 0.22 * s, by], [bx + 0.22 * s, by], [bx + 0.14 * s, canY + ry * 0.2], [bx - 0.14 * s, canY + ry * 0.2]], trunkG);
      // 树皮纹理
      drawLine(g, bx - 0.05 * s, by - 6, bx - 0.02 * s, canY + ry * 0.4, 'rgba(255,196,128,.22)', Math.max(1, s * 0.035));
      drawLine(g, bx + 0.06 * s, by - 12, bx + 0.1 * s, canY + ry * 0.5, 'rgba(12,8,22,.35)', Math.max(1, s * 0.04));
      // 分叉枝
      drawLine(g, bx, canY + ry * 0.55, bx - rx * 0.42, canY + ry * 0.05, '#3a2930', Math.max(2, s * 0.08));
      drawLine(g, bx, canY + ry * 0.6, bx + rx * 0.45, canY + ry * 0.12, '#3a2930', Math.max(2, s * 0.07));

      // 树池
      fillRoundRect(g, bx - 0.85 * s, by - 4, 1.7 * s, 0.26 * s + 8, 4, '#1a1d3e', 'rgba(255,191,90,.28)', 1.2);

      // 低多边形树冠
      function blob(cx, cy, r, n, color, alpha) {
        g.beginPath();
        const start = rng() * TAU;
        for (let i = 0; i < n; i++) {
          const a = start + (i / n) * TAU;
          const rr = r * (0.82 + rng() * 0.32);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr * 0.86;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.globalAlpha = alpha == null ? 1 : alpha;
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = 1;
      }

      const clusters = [
        [-0.56, 0.12, 0.62, 10, 0], [0.58, 0.16, 0.58, 9, 0], [-0.18, -0.36, 0.62, 10, 1],
        [0.34, -0.42, 0.56, 9, 1], [0.02, 0.28, 0.66, 11, 1], [-0.62, -0.32, 0.38, 8, 2],
        [0.66, -0.22, 0.4, 8, 2], [-0.04, -0.62, 0.42, 9, 2], [0.2, 0.02, 0.45, 8, 3]
      ];
      for (const [ox, oy, rr, n, ci] of clusters) {
        blob(bx + ox * rx, canY + oy * ry, rr * rx, n, PALETTE.posterTree[ci], 1);
      }
      // 迎光面暖色切面
      blob(bx + rx * 0.22, canY - ry * 0.48, rx * 0.34, 7, '#2c8e75', 0.72);
      blob(bx - rx * 0.36, canY - ry * 0.2, rx * 0.22, 7, '#24746a', 0.6);
      g.strokeStyle = 'rgba(255,205,128,.55)';
      g.lineWidth = Math.max(1.5, s * 0.06);
      g.beginPath();
      g.arc(bx + rx * 0.16, canY - ry * 0.12, rx * 0.82, -1.9, -0.95);
      g.stroke();
      // 细枝剪影
      g.strokeStyle = 'rgba(8,28,34,.65)';
      g.lineWidth = Math.max(1, s * 0.035);
      for (let i = 0; i < 5; i++) {
        const a0 = -2.5 + i * 0.7;
        g.beginPath();
        g.moveTo(bx + Math.cos(a0) * rx * 0.15, canY + Math.sin(a0) * ry * 0.15);
        g.lineTo(bx + Math.cos(a0) * rx * 0.7, canY + Math.sin(a0) * ry * 0.68);
        g.stroke();
      }

      // 树上的小彩灯
      const bulbCols = ['#ffcf7a', '#ffcf7a', '#45f3ff', '#ff5da8', '#fff1cf'];
      for (let i = 0; i < 13; i++) {
        const a = rng() * TAU;
        const rr = 0.25 + rng() * 0.62;
        const px = bx + Math.cos(a) * rx * rr;
        const py = canY + Math.sin(a) * ry * rr * 0.82;
        const col = bulbCols[Math.floor(rng() * bulbCols.length)];
        glow(g, px, py, Math.max(7, s * 0.34), col, 0.75);
        g.fillStyle = '#fff8e8';
        g.beginPath();
        g.arc(px, py, Math.max(1.3, s * 0.05), 0, TAU);
        g.fill();
      }
    }

    function drawLamp(g, x, z) {
      const s = FOCAL / z;
      const base = P(x, SW, z);
      const bx = base[0];
      const by = base[1];
      const topYWorld = 6.95;

      drawGroundShadow(g, bx, by + 4, 1.2 * s, 0.28 * s, 0.5);
      glowEllipse(g, bx, by + 6, 2.4 * s, 0.6 * s, '#ffcf85', 0.2);

      // 灯杆
      const poleTop = P(x, topYWorld, z);
      const pg = g.createLinearGradient(bx - 0.15 * s, 0, bx + 0.15 * s, 0);
      pg.addColorStop(0, '#17172f');
      pg.addColorStop(0.45, '#625b7a');
      pg.addColorStop(1, '#121327');
      fillPoly(g, [[bx - 0.12 * s, by], [bx + 0.12 * s, by], [bx + 0.065 * s, poleTop[1]], [bx - 0.065 * s, poleTop[1]]], pg);
      // 灯座
      fillRoundRect(g, bx - 0.27 * s, by - 0.58 * s, 0.54 * s, 0.58 * s, Math.max(2, 0.08 * s), '#1a1a34', 'rgba(255,191,90,.35)', 1.2);
      fillRoundRect(g, bx - 0.19 * s, by - 0.92 * s, 0.38 * s, 0.4 * s, 3, '#262746');
      drawLine(g, bx, by - 0.9 * s, bx, poleTop[1], 'rgba(255,205,138,.38)', Math.max(1, s * 0.03));

      // 玉兰花灯：五个花苞
      const heads = [[-0.64, 0.28, 0.25], [0.64, 0.28, 0.25], [-0.32, 0.0, 0.235], [0.32, 0.0, 0.235], [0, 0.6, 0.3]];
      for (const [dx, dy, rr] of heads) {
        const gp = P(x + dx, topYWorld + dy, z);
        g.strokeStyle = '#252541';
        g.lineWidth = Math.max(2, s * 0.075);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(poleTop[0], poleTop[1] + 0.15 * s);
        g.quadraticCurveTo((poleTop[0] + gp[0]) / 2, poleTop[1] - 0.32 * s, gp[0], gp[1]);
        g.stroke();
      }
      glow(g, poleTop[0], poleTop[1] - 0.25 * s, 3.3 * s, '#ffd18a', 0.26);
      for (const [dx, dy, rr] of heads) {
        const gp = P(x + dx, topYWorld + dy, z);
        const r = rr * s;
        glow(g, gp[0], gp[1], r * 3.8, '#ffd696', 0.55);
        glow(g, gp[0], gp[1], r * 1.9, '#fff0cf', 0.9);
        const hg = g.createRadialGradient(gp[0] - r * 0.32, gp[1] - r * 0.36, r * 0.05, gp[0], gp[1], r);
        hg.addColorStop(0, '#ffffff');
        hg.addColorStop(0.5, '#fff1d2');
        hg.addColorStop(1, '#ffc478');
        g.fillStyle = hg;
        g.beginPath();
        g.arc(gp[0], gp[1], r, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(255,250,232,.7)';
        g.lineWidth = Math.max(1, r * 0.12);
        g.beginPath();
        g.arc(gp[0], gp[1], r * 0.9, 0.4, 1.5);
        g.stroke();
      }
      // 灯杆垂挂的小灯笼
      if (s > 28) {
        const lp = [poleTop[0] + 0.42 * s, poleTop[1] + 0.85 * s];
        drawLine(g, poleTop[0] + 0.1 * s, poleTop[1] + 0.22 * s, lp[0], lp[1] - 0.2 * s, '#2a2948', Math.max(1, s * 0.03));
        glow(g, lp[0], lp[1], 0.6 * s, '#ff5a8e', 0.6);
        fillRoundRect(g, lp[0] - 0.16 * s, lp[1] - 0.22 * s, 0.32 * s, 0.44 * s, 0.13 * s, '#ff4560', 'rgba(255,221,160,.65)', 1.2);
        drawLine(g, lp[0] - 0.1 * s, lp[1], lp[0] + 0.1 * s, lp[1], 'rgba(255,218,150,.55)', 1);
      }
    }

    function drawPerson(g, x, z, opts) {
      opts = opts || {};
      const s = FOCAL / z;
      const base = P(x, SW, z);
      const bx = base[0];
      const by = base[1];
      const u = s * 1.72; // 一个人身高约 1.72m 对应的像素
      const p = u / 100;  // 以 100 为身高的局部单位，方便缩放
      const coat = opts.coat || '#ffbf5a';
      const coatDark = shade(coat, -0.28);
      const coatLight = shade(coat, 0.28);
      const accent = opts.accent || '#45f3ff';
      const facing = opts.facing || 1;

      drawGroundShadow(g, bx, by + 3, 0.62 * s, 0.16 * s, 0.62);

      g.save();
      g.translate(bx, by);
      g.scale(p * facing, p);

      // 雨伞
      if (opts.umbrella) {
        const uc = opts.umbrella;
        g.strokeStyle = '#13142c';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(10, -24);
        g.lineTo(8, -118);
        g.stroke();
        g.save();
        g.shadowColor = uc;
        g.shadowBlur = 18;
        const ug = g.createLinearGradient(0, -132, 0, -100);
        ug.addColorStop(0, shade(uc, 0.3));
        ug.addColorStop(1, shade(uc, -0.25));
        g.fillStyle = ug;
        g.beginPath();
        g.moveTo(-62, -104);
        g.bezierCurveTo(-58, -136, -24, -146, 8, -146);
        g.bezierCurveTo(40, -146, 70, -134, 78, -102);
        g.quadraticCurveTo(62, -110, 46, -102);
        g.quadraticCurveTo(28, -110, 10, -102);
        g.quadraticCurveTo(-8, -110, -26, -102);
        g.quadraticCurveTo(-44, -110, -62, -104);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(8, -144);
        g.quadraticCurveTo(-16, -124, -26, -102);
        g.moveTo(8, -144);
        g.quadraticCurveTo(28, -124, 46, -102);
        g.stroke();
        g.restore();
      }

      // 腿与鞋
      const stride = opts.walk === false ? 0 : (opts.stride || 1) * 5;
      fillRoundRect(g, -13 - stride, -40, 10, 40, 5, '#13142c');
      fillRoundRect(g, 3 + stride, -40, 10, 40, 5, '#1b1c38');
      fillRoundRect(g, -17 - stride, -6, 17, 7, 3.5, '#080919');
      fillRoundRect(g, 2 + stride, -6, 18, 7, 3.5, '#080919');
      drawLine(g, 5 + stride, -37, 5 + stride, -8, rgba(accent, 0.6), 2.2);

      // 长大衣
      const bodyGrad = g.createLinearGradient(-26, -90, 28, -40);
      bodyGrad.addColorStop(0, coatLight);
      bodyGrad.addColorStop(0.52, coat);
      bodyGrad.addColorStop(1, coatDark);
      g.fillStyle = bodyGrad;
      g.beginPath();
      g.moveTo(-22, -86);
      g.quadraticCurveTo(-28, -68, -28, -34);
      g.lineTo(25, -34);
      g.quadraticCurveTo(26, -66, 20, -86);
      g.quadraticCurveTo(0, -94, -22, -86);
      g.closePath();
      g.fill();
      // 衣摆开衩与明暗
      fillPoly(g, [[10, -84], [24, -82], [27, -34], [14, -34]], rgba('#05061a', 0.18));
      drawLine(g, 2, -62, 2, -34, rgba('#070818', 0.45), 2.2);
      // 外套受光边
      g.strokeStyle = rgba(accent, 0.78);
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(-22, -84);
      g.quadraticCurveTo(-28, -66, -28, -38);
      g.stroke();

      // 手臂
      g.strokeStyle = coatDark;
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(17, -82);
      g.quadraticCurveTo(32, -68, 28, -48);
      g.stroke();
      g.strokeStyle = coat;
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(-18, -82);
      g.quadraticCurveTo(-30, -66, -24, -48);
      g.stroke();
      // 手
      g.fillStyle = '#ffd5b5';
      g.beginPath();
      g.arc(-24, -45, 5, 0, TAU);
      g.fill();

      // 包 / 手机 / 咖啡
      if (opts.bag) {
        const bc = opts.bag;
        g.strokeStyle = '#ffd9a0';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(27, -42, 8, Math.PI, TAU);
        g.stroke();
        fillRoundRect(g, 17, -36, 22, 23, 4, bc, 'rgba(255,255,255,.26)', 1.2);
        glow(g, 28, -25, 16, bc, 0.45);
      } else if (opts.coffee) {
        fillRoundRect(g, -34, -52, 13, 18, 3, '#fff1da', '#b98558', 1.4);
        g.fillStyle = '#6b3a24';
        g.fillRect(-34, -47, 13, 5);
        glow(g, -28, -44, 18, '#ffbf5a', 0.45);
      }

      // 围巾
      if (opts.scarf) {
        fillRoundRect(g, -20, -96, 40, 12, 6, opts.scarf);
        fillRoundRect(g, 10, -92, 10, 34, 4, shade(opts.scarf, -0.12));
        drawLine(g, 10, -62, 18, -62, rgba('#fff4e2', 0.55), 1.4);
      }

      // 头
      g.fillStyle = '#ffd5b4';
      g.beginPath();
      g.arc(0, -108, 15, 0, TAU);
      g.fill();
      // 侧脸阴影
      g.fillStyle = 'rgba(184,104,92,.25)';
      g.beginPath();
      g.arc(4, -106, 11.5, -0.4, 1.7);
      g.fill();
      // 头发 / 贝雷帽
      if (opts.beanie) {
        g.fillStyle = opts.beanie;
        g.beginPath();
        g.arc(0, -114, 15.5, Math.PI * 0.94, TAU + 0.12);
        g.closePath();
        g.fill();
        fillRoundRect(g, -15, -119, 30, 7, 3.5, shade(opts.beanie, -0.2));
        fillRoundRect(g, -6, -134, 12, 8, 3, shade(opts.beanie, 0.2));
      } else {
        g.fillStyle = '#1a1326';
        g.beginPath();
        g.arc(0, -112, 16.5, Math.PI * 0.88, TAU + 0.2);
        g.quadraticCurveTo(12, -106, 4, -108);
        g.quadraticCurveTo(-10, -108, -16, -100);
        g.closePath();
        g.fill();
        if (opts.bun) {
          g.beginPath();
          g.arc(-11, -127, 7, 0, TAU);
          g.fill();
        }
      }
      // 耳机 / 耳饰小亮点
      if (opts.headphones) {
        g.strokeStyle = accent;
        g.lineWidth = 3.4;
        g.beginPath();
        g.arc(0, -112, 17, Math.PI * 1.06, TAU * 0.98);
        g.stroke();
        fillRoundRect(g, 12, -113, 7, 13, 3, accent);
      }
      // 脸部侧光
      g.strokeStyle = rgba(accent, 0.65);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, -108, 15, -0.6, 0.4);
      g.stroke();

      g.restore();
    }

    function drawStreetSign(g, x, z) {
      const s = FOCAL / z;
      const base = P(x, SW, z);
      const bx = base[0];
      const by = base[1];
      drawGroundShadow(g, bx, by + 3, 0.6 * s, 0.16 * s, 0.5);
      drawLine(g, bx, by, bx, by - 4.4 * s, '#262746', Math.max(3, s * 0.085));
      drawLine(g, bx - s * 0.035, by, bx - s * 0.035, by - 4.4 * s, 'rgba(180,190,255,.3)', Math.max(1, s * 0.025));
      // 路名牌
      const sw = 2.35 * s;
      const sh = 0.72 * s;
      const lx = bx - sw * 0.12;
      const ly = by - 4.55 * s;
      g.save();
      g.shadowColor = '#2e7cff';
      g.shadowBlur = 16;
      fillRoundRect(g, lx, ly, sw, sh, 5, '#164fc7', 'rgba(240,246,255,.92)', 2);
      g.shadowBlur = 0;
      fillRoundRect(g, lx + 4, ly + 4, sw - 8, sh - 8, 3, null, 'rgba(240,246,255,.5)', 1);
      g.fillStyle = '#f8fbff';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `800 ${sh * 0.43}px ${FONT_CN}`;
      g.fillText('中山东一路', lx + sw * 0.08, ly + sh * 0.36);
      g.font = `700 ${sh * 0.2}px ${FONT_DISPLAY}`;
      spacedText(g, 'ZHONGSHAN E-1 RD', lx + sw * 0.08, ly + sh * 0.74, 1.6, 'left');
      // 方向箭头
      const ax = lx + sw * 0.87;
      const ay = ly + sh * 0.46;
      g.strokeStyle = '#f8fbff';
      g.lineWidth = Math.max(2, sh * 0.08);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(ax - sh * 0.18, ay);
      g.lineTo(ax + sh * 0.18, ay);
      g.moveTo(ax + sh * 0.05, ay - sh * 0.14);
      g.lineTo(ax + sh * 0.2, ay);
      g.lineTo(ax + sh * 0.05, ay + sh * 0.14);
      g.stroke();
      g.restore();
      glowEllipse(g, lx + sw / 2, ly + sh / 2, sw * 0.8, sh * 1.1, '#2e7cff', 0.12);
    }

    function drawCone(g, x, z, scale) {
      const s = FOCAL / z;
      const base = P(x, 0, z);
      const bx = base[0];
      const by = base[1];
      const h = 0.78 * s * (scale || 1);
      const w = 0.44 * s * (scale || 1);
      drawGroundShadow(g, bx + w * 0.15, by + 2, w * 1.25, w * 0.32, 0.55);
      // 底座
      fillRoundRect(g, bx - w * 0.92, by - h * 0.14, w * 1.84, h * 0.16, 3, '#2c2440', 'rgba(255,160,89,.35)', 1);
      // 锥体
      const cg = g.createLinearGradient(bx - w * 0.45, 0, bx + w * 0.45, 0);
      cg.addColorStop(0, '#ff9a4a');
      cg.addColorStop(0.45, '#ff6a35');
      cg.addColorStop(1, '#bd3527');
      fillPoly(g, [[bx - w * 0.5, by - h * 0.13], [bx + w * 0.5, by - h * 0.13], [bx + w * 0.13, by - h], [bx - w * 0.13, by - h]], cg, 'rgba(255,212,160,.4)', 1.2);
      // 反光条
      fillPoly(g, [[bx - w * 0.33, by - h * 0.42], [bx + w * 0.33, by - h * 0.42], [bx + w * 0.28, by - h * 0.58], [bx - w * 0.28, by - h * 0.58]], '#fff1df');
      fillPoly(g, [[bx - w * 0.22, by - h * 0.72], [bx + w * 0.22, by - h * 0.72], [bx + w * 0.17, by - h * 0.85], [bx - w * 0.17, by - h * 0.85]], 'rgba(255,241,223,.88)');
      // 顶部高光
      drawLine(g, bx - w * 0.1, by - h * 0.95, bx - w * 0.33, by - h * 0.18, 'rgba(255,220,170,.55)', Math.max(1, w * 0.07));
      glow(g, bx, by - h * 0.5, w * 1.2, '#ff7a45', 0.22);
    }

    /** 远处的迷你车灯 */
    function drawFarCar(g, x, y, scale, color) {
      g.save();
      g.translate(x, y);
      g.scale(scale, scale);
      drawGroundShadow(g, 0, 0, 60, 12, 0.6);
      fillRoundRect(g, -34, -32, 68, 28, 9, color || '#ffcf4a');
      fillRoundRect(g, -24, -48, 48, 22, 8, shade(color || '#ffcf4a', -0.16));
      fillRoundRect(g, -18, -44, 36, 12, 4, 'rgba(18,28,62,.9)');
      fillRoundRect(g, -6, -56, 12, 7, 2, '#fff1d2');
      glow(g, -22, -14, 22, '#fff0c8', 0.95);
      glow(g, 22, -14, 22, '#fff0c8', 0.95);
      g.fillStyle = '#fff9e7';
      g.beginPath();
      g.arc(-22, -14, 5, 0, TAU);
      g.arc(22, -14, 5, 0, TAU);
      g.fill();
      fillRoundRect(g, -10, -9, 20, 6, 2, '#18234e');
      g.restore();
    }

    /** 双层观光巴士：外滩夜线 N11 */
    function drawBus(g) {
      g.save();
      g.translate(590, 906);

      // 地面阴影与尾灯倒影
      drawGroundShadow(g, 48, 2, 250, 32, 0.68);
      g.save();
      g.globalCompositeOperation = 'lighter';
      const refl = g.createLinearGradient(0, 0, 0, 110);
      refl.addColorStop(0, 'rgba(255,90,80,.34)');
      refl.addColorStop(0.45, 'rgba(255,120,90,.12)');
      refl.addColorStop(1, 'rgba(255,120,90,0)');
      fillPoly(g, [[-160, 2], [-90, 2], [-110, 110], [-205, 110]], refl);
      fillPoly(g, [[60, 2], [120, 2], [150, 100], [72, 100]], refl);
      const cyanRefl = g.createLinearGradient(0, 0, 0, 100);
      cyanRefl.addColorStop(0, 'rgba(69,243,255,.28)');
      cyanRefl.addColorStop(1, 'rgba(69,243,255,0)');
      fillPoly(g, [[-225, 3], [-170, 3], [-190, 92], [-245, 92]], cyanRefl);
      g.restore();

      /* ---- 右侧车身（向街道深处收缩）---- */
      const sx0 = 125, syT0 = -320, syB0 = -34;
      const sx1 = 254, syT1 = -340, syB1 = -58;
      const sideGrad = g.createLinearGradient(sx0, 0, sx1, 0);
      sideGrad.addColorStop(0, '#e95848');
      sideGrad.addColorStop(0.55, '#c74049');
      sideGrad.addColorStop(1, '#9e3348');
      fillPoly(g, [[sx0, syT0], [sx1, syT1], [sx1, syB1], [sx0, syB0]], sideGrad);

      // 车顶奶油色压条
      fillPoly(g, [[sx0, syT0], [sx1, syT1], [sx1, syT1 + 14], [sx0, syT0 + 14]], '#ffe4b4');
      fillPoly(g, [[sx0, syT0 + 14], [sx1, syT1 + 14], [sx1, syT1 + 20], [sx0, syT0 + 20]], 'rgba(12,12,40,.35)');
      // 下层裙边
      fillPoly(g, [[sx0, syB0 - 22], [sx1, syB1 - 18], [sx1, syB1], [sx0, syB0]], '#6e2640');
      // 奶油色腰线
      fillPoly(g, [[sx0, -208], [sx1, -222], [sx1, -196], [sx0, -180]], '#ffe4b4');
      fillPoly(g, [[sx0, -180], [sx1, -196], [sx1, -190], [sx0, -174]], 'rgba(14,12,42,.32)');

      // 侧窗：上层与下层
      function sidePoint(t, v) {
        const x = lerp(sx0, sx1, t);
        const top = lerp(syT0, syT1, t);
        const bot = lerp(syB0, syB1, t);
        return [x, lerp(bot, top, v)];
      }
      function sideQuad(t0, t1, v0, v1) {
        return [sidePoint(t0, v0), sidePoint(t1, v0), sidePoint(t1, v1), sidePoint(t0, v1)];
      }
      const winT = [0.06, 0.29, 0.52, 0.75];
      for (let i = 0; i < 4; i++) {
        const t0 = winT[i];
        const t1 = t0 + 0.185;
        // 上层窗
        const up = sideQuad(t0, t1, 0.7, 0.93);
        const upG = g.createLinearGradient(up[0][0], up[0][1], up[2][0], up[2][1]);
        upG.addColorStop(0, '#ffe6a6');
        upG.addColorStop(0.55, '#ffc36e');
        upG.addColorStop(1, '#ff9d5c');
        fillPoly(g, up, upG, 'rgba(255,228,180,.55)', 1.6);
        // 乘客剪影
        const head = sidePoint(t0 + 0.085, 0.8);
        g.fillStyle = 'rgba(46,22,54,.72)';
        g.beginPath();
        g.arc(head[0], head[1], 6.6, 0, TAU);
        g.fill();
        fillRoundRect(g, head[0] - 7, head[1] + 5, 14, 16, 5, 'rgba(46,22,54,.72)');
        // 玻璃反光
        fillPoly(g, sideQuad(t0 + 0.025, t0 + 0.06, 0.7, 0.93), 'rgba(215,247,255,.26)');
        // 下层窗
        const lo = sideQuad(t0, t1, 0.31, 0.57);
        const loG = g.createLinearGradient(lo[0][0], lo[0][1], lo[2][0], lo[2][1]);
        loG.addColorStop(0, '#ffdf9e');
        loG.addColorStop(1, '#ff9a5a');
        fillPoly(g, lo, loG, 'rgba(255,228,180,.5)', 1.6);
        const lh = sidePoint(t0 + 0.12, 0.42);
        g.fillStyle = 'rgba(46,22,54,.7)';
        g.beginPath();
        g.arc(lh[0], lh[1], 6.4, 0, TAU);
        g.fill();
        fillRoundRect(g, lh[0] - 7, lh[1] + 5, 14, 13, 4, 'rgba(46,22,54,.7)');
      }
      // 车侧文字
      g.save();
      g.translate(188, -190);
      g.rotate(-0.11);
      g.fillStyle = '#4d1834';
      g.font = `900 13px ${FONT_CN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SHANGHAI NIGHT LINE · 外滩夜线', 0, 0);
      g.restore();
      // 侧面前轮
      g.fillStyle = '#0b0c1e';
      g.beginPath();
      g.arc(226, -46, 19, 0, TAU);
      g.fill();
      g.fillStyle = '#393b5c';
      g.beginPath();
      g.arc(226, -46, 9.5, 0, TAU);
      g.fill();
      g.fillStyle = '#ffcf8a';
      g.beginPath();
      g.arc(226, -46, 3.2, 0, TAU);
      g.fill();
      // 侧面轮廓霓虹勾边
      g.save();
      g.strokeStyle = 'rgba(102,245,255,.62)';
      g.shadowColor = '#45f3ff';
      g.shadowBlur = 12;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(sx0, syT0 + 1);
      g.lineTo(sx1, syT1 + 1);
      g.lineTo(sx1, syB1);
      g.stroke();
      g.restore();

      /* ---- 车尾（正对镜头，略往右偏）---- */
      const rg = g.createLinearGradient(-125, -320, 125, -30);
      rg.addColorStop(0, '#ff9a6a');
      rg.addColorStop(0.35, '#ff7758');
      rg.addColorStop(0.72, '#e2504a');
      rg.addColorStop(1, '#b83a48');
      g.save();
      g.shadowColor = 'rgba(255,80,120,.36)';
      g.shadowBlur = 26;
      roundRectPath(g, -125, -322, 250, 290, 20);
      g.fillStyle = rg;
      g.fill();
      g.restore();

      // 车顶奶油色
      fillRoundRect(g, -129, -332, 258, 22, 10, '#ffe7bd');
      fillRoundRect(g, -125, -314, 250, 8, 4, 'rgba(94,32,52,.34)');

      // 上层观景窗
      g.save();
      roundRectPath(g, -104, -294, 208, 64, 12);
      g.fillStyle = '#231235';
      g.fill();
      g.clip();
      const wg = g.createLinearGradient(0, -294, 0, -230);
      wg.addColorStop(0, '#ffe9ae');
      wg.addColorStop(0.55, '#ffc36e');
      wg.addColorStop(1, '#ff9456');
      g.fillStyle = wg;
      g.fillRect(-104, -294, 208, 64);
      // 乘客剪影
      const heads = [-76, -44, -8, 30, 64];
      for (let i = 0; i < heads.length; i++) {
        const hx = heads[i];
        const hy = -242 - (i % 2) * 2;
        g.fillStyle = 'rgba(45,20,52,.74)';
        g.beginPath();
        g.arc(hx, hy, 10, 0, TAU);
        g.fill();
        fillRoundRect(g, hx - 11, hy + 8, 22, 26, 8, 'rgba(45,20,52,.74)');
      }
      // 玻璃反光与窗框
      fillPoly(g, [[-104, -294], [-62, -294], [-96, -230], [-104, -230]], 'rgba(215,246,255,.22)');
      fillPoly(g, [[20, -294], [38, -294], [4, -230], [-14, -230]], 'rgba(215,246,255,.14)');
      g.fillStyle = 'rgba(120,36,58,.72)';
      for (let i = 1; i < 4; i++) g.fillRect(-104 + i * 52 - 2, -294, 4, 64);
      g.restore();
      fillRoundRect(g, -104, -294, 208, 64, 12, null, 'rgba(255,233,190,.65)', 2.4);

      // 线路 LED 屏
      fillRoundRect(g, -102, -222, 204, 25, 6, '#100d28', 'rgba(255,191,90,.45)', 1.4);
      g.save();
      g.font = `700 13px ${FONT_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = '#ffb347';
      g.shadowBlur = 10;
      g.fillStyle = '#ffd27a';
      g.fillText('N11  外滩夜线 · NIGHT LINE', 0, -208.5);
      g.restore();

      // 腰线奶油色条
      fillRoundRect(g, -125, -190, 250, 19, 2, '#ffe4b4');
      g.fillStyle = 'rgba(94,32,52,.35)';
      g.fillRect(-125, -171, 250, 3);
      // 腰线标志
      g.fillStyle = '#b33948';
      g.beginPath();
      g.arc(-101, -180.5, 7, 0, TAU);
      g.fill();
      g.fillStyle = '#ffe4b4';
      g.font = `900 9px ${FONT_DISPLAY}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('B', -101, -180);
      g.fillStyle = '#6d2238';
      g.font = `800 10px ${FONT_DISPLAY}`;
      spacedText(g, 'THE BUND · NIGHT LINE', 8, -180.5, 2.2, 'center');

      // 下层后窗
      g.save();
      roundRectPath(g, -104, -152, 208, 48, 9);
      g.fillStyle = '#231235';
      g.fill();
      g.clip();
      const lg = g.createLinearGradient(0, -152, 0, -104);
      lg.addColorStop(0, '#ffd692');
      lg.addColorStop(1, '#ff9558');
      g.fillStyle = lg;
      g.fillRect(-104, -152, 208, 48);
      g.fillStyle = 'rgba(45,20,52,.7)';
      g.beginPath();
      g.arc(-56, -118, 9, 0, TAU);
      g.arc(18, -122, 8, 0, TAU);
      g.fill();
      fillRoundRect(g, -66, -110, 20, 20, 6, 'rgba(45,20,52,.7)');
      fillRoundRect(g, 9, -114, 18, 20, 6, 'rgba(45,20,52,.7)');
      fillPoly(g, [[26, -152], [44, -152], [18, -104], [0, -104]], 'rgba(215,246,255,.16)');
      g.restore();
      fillRoundRect(g, -104, -152, 208, 48, 9, null, 'rgba(255,233,190,.55)', 2);

      // 发动机散热格栅
      g.fillStyle = 'rgba(78,22,44,.55)';
      for (let i = 0; i < 4; i++) fillRoundRect(g, 62, -98 + i * 7, 42, 4, 2, 'rgba(64,18,40,.62)');

      // 尾灯
      for (const side of [-1, 1]) {
        const tx = side * 114;
        glow(g, tx, -108, 38, '#ff3145', 0.7);
        fillRoundRect(g, tx - 7, -140, 14, 62, 7, '#ff2d42', 'rgba(255,190,180,.7)', 1.6);
        fillRoundRect(g, tx - 3.5, -134, 7, 22, 3.5, '#ffb4a8');
        for (let i = 0; i < 4; i++) fillRoundRect(g, tx - 4, -105 + i * 7, 8, 4, 2, 'rgba(255,218,180,.8)');
      }
      // 高位刹车灯
      fillRoundRect(g, -28, -324, 56, 6, 3, '#ff4055');
      glow(g, 0, -321, 26, '#ff4055', 0.65);

      // 车牌与保险杠
      fillRoundRect(g, -52, -89, 104, 27, 5, '#eaf7ee', '#183a4a', 1.6);
      g.fillStyle = '#103b4e';
      g.font = `800 15px ${FONT_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('沪A · BUND', 0, -75);
      fillRoundRect(g, -128, -46, 256, 16, 7, '#4d1e38');
      fillRoundRect(g, -118, -50, 26, 9, 4, '#ff3c4e');
      fillRoundRect(g, 92, -50, 26, 9, 4, '#ff3c4e');

      // 后轮
      for (const wx of [-84, 84]) {
        g.fillStyle = '#090a1b';
        g.beginPath();
        g.arc(wx, -22, 28, 0, TAU);
        g.fill();
        g.fillStyle = '#ff7048';
        g.beginPath();
        g.arc(wx, -22, 16, 0, TAU);
        g.fill();
        g.fillStyle = '#272746';
        g.beginPath();
        g.arc(wx, -22, 8.5, 0, TAU);
        g.fill();
        g.fillStyle = '#ffe4b4';
        g.beginPath();
        g.arc(wx, -22, 3, 0, TAU);
        g.fill();
      }

      // 车尾霓虹勾边
      g.save();
      g.strokeStyle = 'rgba(255,93,168,.72)';
      g.shadowColor = '#ff3d9a';
      g.shadowBlur = 16;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-122, -300);
      g.quadraticCurveTo(-126, -326, -102, -328);
      g.lineTo(102, -328);
      g.stroke();
      g.restore();

      // 右后视镜
      fillRoundRect(g, 114, -245, 16, 34, 6, '#ffcf98', 'rgba(50,20,50,.5)', 1.4);

      g.restore();
    }

    /** 薄荷青出租车：3/4 正脸，车灯亮起 */
    function drawMintTaxi(g) {
      g.save();
      g.translate(1338, 920);

      drawGroundShadow(g, 6, 2, 190, 30, 0.72);
      // 地面倒影
      g.save();
      g.globalCompositeOperation = 'lighter';
      const gRefl = g.createLinearGradient(0, 0, 0, 110);
      gRefl.addColorStop(0, 'rgba(255,214,150,.42)');
      gRefl.addColorStop(0.4, 'rgba(255,190,110,.16)');
      gRefl.addColorStop(1, 'rgba(255,190,110,0)');
      fillPoly(g, [[-140, 2], [-64, 2], [-82, 108], [-170, 108]], gRefl);
      fillPoly(g, [[64, 2], [140, 2], [170, 108], [82, 108]], gRefl);
      const cRefl = g.createLinearGradient(0, 0, 0, 96);
      cRefl.addColorStop(0, 'rgba(69,243,255,.34)');
      cRefl.addColorStop(1, 'rgba(69,243,255,0)');
      fillPoly(g, [[-74, 3], [72, 3], [92, 96], [-96, 96]], cRefl);
      g.restore();

      // 车灯光束
      for (const hx of [-96, 96]) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const beam = g.createLinearGradient(hx, -111, hx, 34);
        beam.addColorStop(0, 'rgba(255,244,210,.5)');
        beam.addColorStop(1, 'rgba(255,224,160,0)');
        fillPoly(g, [[hx - 18, -108], [hx + 18, -108], [hx + 56, 28], [hx - 56, 28]], beam);
        g.restore();
      }

      // 车顶
      fillPoly(g, [[-63, -222], [63, -222], [56, -232], [-56, -232]], '#d9fff5', 'rgba(255,255,255,.4)', 1.2);
      // 座舱
      const cabG = g.createLinearGradient(-72, -226, 72, -136);
      cabG.addColorStop(0, '#43e6d2');
      cabG.addColorStop(0.5, '#1fbcae');
      cabG.addColorStop(1, '#0d8c8d');
      fillPoly(g, [[-95, -140], [-58, -224], [58, -224], [95, -140]], cabG, 'rgba(183,255,242,.55)', 1.6);
      // 后视镜
      fillRoundRect(g, -128, -158, 26, 15, 6, '#28c7b7', 'rgba(190,255,244,.45)', 1.2);
      fillRoundRect(g, 102, -158, 26, 15, 6, '#1da99f', 'rgba(190,255,244,.45)', 1.2);
      // 挡风玻璃
      const ws = new Path2D();
      ws.moveTo(-77, -146);
      ws.quadraticCurveTo(-72, -166, -53, -212);
      ws.quadraticCurveTo(0, -218, 53, -212);
      ws.quadraticCurveTo(72, -166, 77, -146);
      ws.quadraticCurveTo(0, -139, -77, -146);
      ws.closePath();
      g.save();
      g.fillStyle = '#0d1733';
      g.fill(ws);
      g.clip(ws);
      const wsGrad = g.createLinearGradient(0, -214, 0, -140);
      wsGrad.addColorStop(0, '#4667a8');
      wsGrad.addColorStop(0.45, '#1d315d');
      wsGrad.addColorStop(1, '#100f2c');
      g.fillStyle = wsGrad;
      g.fillRect(-90, -225, 180, 95);
      // 霓虹反光
      fillPoly(g, [[-60, -214], [-34, -214], [-72, -142], [-92, -142]], 'rgba(255,88,178,.34)');
      fillPoly(g, [[28, -214], [44, -214], [8, -140], [-8, -140]], 'rgba(90,236,255,.26)');
      // 司机剪影
      g.fillStyle = 'rgba(8,10,28,.82)';
      g.beginPath();
      g.arc(22, -178, 12, 0, TAU);
      g.fill();
      fillRoundRect(g, 6, -168, 34, 30, 10, 'rgba(8,10,28,.82)');
      // 仪表盘小光
      glow(g, 0, -158, 26, '#59eaff', 0.5);
      g.restore();
      g.save();
      g.strokeStyle = 'rgba(185,255,246,.6)';
      g.lineWidth = 2.2;
      g.stroke(ws);
      g.restore();

      // 车顶 TAXI 灯
      glow(g, 0, -248, 68, '#ffd27a', 0.7);
      fillRoundRect(g, -46, -263, 92, 34, 9, '#fff0c8', '#ffbf5a', 2.2);
      g.fillStyle = '#3d1f1a';
      g.font = `900 18px ${FONT_DISPLAY}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      spacedText(g, 'TAXI', 8, -247, 2, 'center');
      g.font = `800 11px ${FONT_CN}`;
      g.fillText('出租', -27, -246.5);

      // 引擎盖
      const hoodG = g.createLinearGradient(0, -150, 0, -88);
      hoodG.addColorStop(0, '#37dfcc');
      hoodG.addColorStop(0.55, '#20b6a8');
      hoodG.addColorStop(1, '#128f8b');
      fillPoly(g, [[-131, -88], [-96, -146], [96, -146], [131, -88], [126, -66], [-126, -66]], hoodG, 'rgba(190,255,244,.45)', 1.6);
      // 引擎盖高光条纹
      fillPoly(g, [[-14, -143], [14, -143], [24, -74], [-24, -74]], 'rgba(225,255,249,.26)');
      drawLine(g, -108, -136, -128, -96, 'rgba(210,255,248,.55)', 3);
      drawLine(g, 108, -136, 128, -96, 'rgba(20,90,96,.45)', 3);

      // 前脸主体
      const frontG = g.createLinearGradient(-134, -92, 134, -24);
      frontG.addColorStop(0, '#2ed2c1');
      frontG.addColorStop(0.5, '#1bb1a5');
      frontG.addColorStop(1, '#0d7f83');
      fillRoundRect(g, -134, -92, 268, 66, 22, frontG, 'rgba(190,255,244,.42)', 1.8);
      // 下进气口
      fillRoundRect(g, -92, -48, 184, 18, 8, '#0a0d22');
      for (let i = -3; i <= 3; i++) drawLine(g, i * 22, -45, i * 22, -33, 'rgba(110,240,226,.35)', 2);
      // 中央格栅
      fillRoundRect(g, -44, -98, 88, 24, 8, '#0b0e22', 'rgba(180,255,244,.45)', 1.5);
      for (let i = 0; i < 3; i++) drawLine(g, -34, -92 + i * 6, 34, -92 + i * 6, 'rgba(200,255,246,.55)', 2);

      // 车头灯
      for (const hx of [-96, 96]) {
        glow(g, hx, -109, 50, '#ffe9b8', 0.9);
        fillRoundRect(g, hx - 22, -124, 44, 26, 11, '#fff6dd', '#ffd58c', 2.4);
        fillRoundRect(g, hx - 11, -119, 22, 15, 6, '#ffffff');
        fillRoundRect(g, hx - 20, -100, 40, 5, 2.5, 'rgba(255,191,90,.85)');
        // 转向小灯
        fillRoundRect(g, hx + (hx < 0 ? -32 : 26), -104, 8, 12, 4, '#ffb347');
      }
      // 车标
      g.fillStyle = '#fff4dc';
      g.beginPath();
      g.arc(0, -110, 6.5, 0, TAU);
      g.fill();
      g.fillStyle = '#1aa79d';
      g.beginPath();
      g.arc(0, -110, 3.2, 0, TAU);
      g.fill();

      // 保险杠
      fillRoundRect(g, -137, -42, 274, 17, 8, '#0e6f76', 'rgba(180,255,244,.3)', 1.4);
      // 车牌
      fillRoundRect(g, -55, -58, 110, 27, 5, '#e9f8ef', '#1a4252', 1.6);
      g.fillStyle = '#0c3a4e';
      g.font = `800 15px ${FONT_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('沪A · D6T18', 0, -44);

      // 前轮
      for (const wx of [-112, 112]) {
        g.fillStyle = '#090a1b';
        g.beginPath();
        g.arc(wx, -16, 29, 0, TAU);
        g.fill();
        g.fillStyle = '#20213e';
        g.beginPath();
        g.arc(wx, -16, 17, 0, TAU);
        g.fill();
        g.fillStyle = '#8be7dd';
        g.beginPath();
        g.arc(wx, -16, 8, 0, TAU);
        g.fill();
        g.fillStyle = '#0d0e22';
        g.beginPath();
        g.arc(wx, -16, 3.4, 0, TAU);
        g.fill();
      }

      // 轮廓霓虹：左青右粉
      g.save();
      g.strokeStyle = 'rgba(69,243,255,.72)';
      g.shadowColor = '#45f3ff';
      g.shadowBlur = 16;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-129, -82);
      g.quadraticCurveTo(-125, -142, -94, -146);
      g.quadraticCurveTo(-74, -170, -57, -223);
      g.stroke();
      g.strokeStyle = 'rgba(255,93,168,.62)';
      g.shadowColor = '#ff3d9a';
      g.beginPath();
      g.moveTo(129, -82);
      g.quadraticCurveTo(125, -142, 94, -146);
      g.quadraticCurveTo(74, -170, 57, -223);
      g.stroke();
      g.restore();

      g.restore();
    }

    function drawStreet(g) {
      const items = [];
      const add = (z, fn) => items.push({ z, fn });

      // 行道树
      add(38.5, () => drawTree(g, 9.25, 38.5, 301));
      add(37.0, () => drawTree(g, -9.2, 37.0, 302));
      add(30.0, () => drawTree(g, 9.35, 30.0, 303));
      add(28.4, () => drawTree(g, -9.15, 28.4, 304));
      add(21.6, () => drawTree(g, 9.35, 21.6, 305));
      add(20.4, () => drawTree(g, -9.15, 20.4, 306));

      // 玉兰路灯
      add(36.5, () => drawLamp(g, 8.3, 36.5));
      add(36.0, () => drawLamp(g, -8.3, 36.0));
      add(27.0, () => drawLamp(g, 8.3, 27.0));
      add(24.8, () => drawLamp(g, -8.3, 24.8));
      add(17.0, () => drawLamp(g, 8.3, 17.0));
      add(10.5, () => drawLamp(g, 8.3, 10.5));

      // 行人
      add(33.2, () => drawPerson(g, 8.85, 33.2, { coat: '#f1e3cc', accent: '#ff3d9a', scarf: '#ff3d9a', bag: '#ff5da8', stride: 2, walk: false }));
      add(30.4, () => drawPerson(g, -8.75, 30.4, { coat: '#ffbf5a', accent: '#45f3ff', scarf: '#fff1d8', coffee: true, stride: 2 }));
      add(25.2, () => drawPerson(g, 9.45, 25.2, { coat: '#45f3ff', accent: '#ffbf5a', beanie: '#ffbf5a', headphones: '#ff5da8', stride: 3, facing: -1 }));
      add(23.0, () => drawPerson(g, -9.05, 23.0, { coat: '#ff5da8', accent: '#45f3ff', umbrella: '#45f3ff', scarf: '#fff1d8', bun: true, stride: 1, facing: 1 }));
      add(19.4, () => drawPerson(g, 9.0, 19.4, { coat: '#8b6cff', accent: '#4dffc3', beanie: '#4dffc3', bag: '#ffbf5a', stride: 2, facing: -1 }));
      add(16.4, () => drawPerson(g, -9.35, 16.4, { coat: '#f1e3cc', accent: '#ff5da8', scarf: '#ff5da8', bun: true, stride: 1 }));
      add(15.0, () => drawPerson(g, 9.35, 15.0, { coat: '#ff7a59', accent: '#45f3ff', umbrella: '#ff5da8', scarf: '#ffd27a', stride: 2, facing: -1 }));
      add(39.4, () => drawPerson(g, -8.6, 39.4, { coat: '#ffbf5a', accent: '#45f3ff', walk: false }));
      add(39.8, () => drawPerson(g, 8.6, 39.8, { coat: '#45f3ff', accent: '#ffbf5a', walk: false }));

      // 路牌
      add(15.3, () => drawStreetSign(g, -9.45, 15.3));

      // 车辆
      add(56.0, () => drawFarCar(g, 1000, 662, 0.42, '#ffcf4a'));
      add(48.0, () => drawFarCar(g, 1034, 688, 0.62, '#2fd6c2'));
      add(25.0, () => drawBus(g));
      add(14.0, () => drawMintTaxi(g));

      // 交通锥
      add(10.9, () => drawCone(g, 6.35, 10.9, 0.92));
      add(9.2, () => drawCone(g, 6.42, 9.2, 0.96));
      add(7.80, () => drawCone(g, 6.3, 7.8, 1.0));

      items.sort((a, b) => b.z - a.z);
      for (const it of items) it.fn();
    }

    /* ------------------------------------------------------------
     * 5.5 FRONT · 横跨街道的灯串、光斑与暗角
     * ------------------------------------------------------------ */
    function drawString(g, z, yEnd, sagWorld, count, colors) {
      const s = FOCAL / z;
      const a = P(-FX + 0.15, yEnd, z);
      const b = P(FX - 0.15, yEnd, z);
      const mid = P(0, yEnd - sagWorld, z);
      const ctrlY = 2 * mid[1] - (a[1] + b[1]) / 2;
      g.save();
      g.strokeStyle = 'rgba(7,8,28,.9)';
      g.lineWidth = Math.max(1.2, s * 0.035);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.quadraticCurveTo((a[0] + b[0]) / 2, ctrlY, b[0], b[1]);
      g.stroke();
      // 暖色灯串主线微微发光
      g.strokeStyle = 'rgba(255,191,95,.2)';
      g.lineWidth = Math.max(2, s * 0.05);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.quadraticCurveTo((a[0] + b[0]) / 2, ctrlY, b[0], b[1]);
      g.stroke();
      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const x = (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * ((a[0] + b[0]) / 2) + t * t * b[0];
        const y = (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * ctrlY + t * t * b[1];
        const col = colors[(i + Math.floor(z)) % colors.length];
        const r = clamp(s * 0.075, 1.6, 6.5);
        drawLine(g, x, y, x, y + r * 1.5, 'rgba(7,8,28,.85)', Math.max(1, r * 0.32));
        glow(g, x, y + r * 2.2, r * 5.6, col, 0.68);
        const bg = g.createRadialGradient(x - r * 0.3, y + r * 1.8, 0, x, y + r * 2.1, r);
        bg.addColorStop(0, '#fffdf3');
        bg.addColorStop(0.6, shade(col, 0.55));
        bg.addColorStop(1, shade(col, -0.12));
        g.fillStyle = bg;
        g.beginPath();
        g.arc(x, y + r * 2.1, r, 0, TAU);
        g.fill();
      }
      g.restore();
    }

    function drawFront(g) {
      // 两串横跨街道的暖灯
      drawString(g, 34.5, 8.3, 1.25, 11, ['#ffbf5a', '#ffbf5a', '#45f3ff', '#ff5da8']);
      drawString(g, 21.5, 8.9, 1.5, 10, ['#ffbf5a', '#ff5da8', '#ffbf5a', '#4dffc3']);

      // 街边电线与横担
      g.save();
      g.strokeStyle = 'rgba(8,9,30,.85)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(P(-10.8, 9.6, 41)[0], P(-10.8, 9.6, 41)[1]);
      g.quadraticCurveTo(P(-10.8, 8.8, 30)[0], P(-10.8, 8.8, 30)[1], P(-10.8, 9.5, 15)[0], P(-10.8, 9.5, 15)[1]);
      g.stroke();
      g.restore();

      // 前景柔光光斑
      const rng = makeRng(9001);
      const bokeh = [
        [110, 900, 120, '#ff4d9e', 0.1], [1820, 840, 150, '#45f3ff', 0.08], [1730, 150, 85, '#ffbf5a', 0.08],
        [420, 640, 55, '#ffbf5a', 0.07], [1270, 180, 70, '#ff5da8', 0.07], [820, 880, 46, '#45f3ff', 0.08]
      ];
      for (const [x, y, r, c, a] of bokeh) glow(g, x, y, r, c, a);

      // 少量前景虚化光点
      for (let i = 0; i < 24; i++) {
        const x = rng() * W;
        const y = 600 + rng() * 470;
        const r = 2 + rng() * 5;
        const c = ['#ffbf5a', '#45f3ff', '#ff5da8', '#fff1d8'][Math.floor(rng() * 4)];
        glow(g, x, y, r * 4, c, 0.4);
        g.fillStyle = rgba(shade(c, 0.5), 0.68);
        g.beginPath();
        g.arc(x, y, r * 0.55, 0, TAU);
        g.fill();
      }

      // 底部渐暗，保证提示条可读
      const bottom = g.createLinearGradient(0, 880, 0, H);
      bottom.addColorStop(0, 'rgba(3,4,18,0)');
      bottom.addColorStop(1, 'rgba(3,4,18,.66)');
      g.fillStyle = bottom;
      g.fillRect(0, 880, W, 200);

      // 四角暗角
      const vg = g.createRadialGradient(960, 520, 520, 960, 540, 1160);
      vg.addColorStop(0, 'rgba(2,3,14,0)');
      vg.addColorStop(0.72, 'rgba(2,3,14,.2)');
      vg.addColorStop(1, 'rgba(2,3,14,.58)');
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);

      // 轻微暖色胶片漏光
      glowEllipse(g, 80, 560, 360, 360, '#ff5a8e', 0.08);
      glowEllipse(g, 1860, 430, 300, 380, '#45f3ff', 0.06);
    }

    /* ------------------------------------------------------------
     * 5.6 构建、尺寸、逐帧合成
     * ------------------------------------------------------------ */
    function build() {
      layer('sky', 0.16, 0.0, 0.48, drawSky);
      layer('far', 0.38, 0.03, 0.64, drawSkyline);
      layer('mid', 0.82, 0.08, 0.68, drawMid);
      layer('street', 1.28, 0.12, 0.62, drawStreet);
      layer('front', 1.72, 0.0, 0.52, drawFront);

      const rng = makeRng(31337);
      liveMotes = [];
      for (let i = 0; i < 16; i++) {
        liveMotes.push({
          x: 180 + rng() * 1560,
          y: 180 + rng() * 720,
          r: 1.5 + rng() * 3.2,
          sp: 0.2 + rng() * 0.5,
          ph: rng() * TAU,
          c: ['#ffbf5a', '#45f3ff', '#ff5da8', '#fff1d8'][Math.floor(rng() * 4)]
        });
      }

      ctxPoster = els.poster.getContext('2d');
    }

    function render(t, time) {
      if (!ctxPoster) return;
      const lw = State.width;
      const lh = State.height;
      const dpr = State.dpr;
      const cw = els.poster.width;
      const ch = els.poster.height;

      ctxPoster.setTransform(1, 0, 0, 1, 0, 0);
      ctxPoster.clearRect(0, 0, cw, ch);
      ctxPoster.setTransform(dpr, 0, 0, dpr, 0, 0);

      const s0 = Math.max(lw / W, lh / H);
      const baseOX = (lw - W * s0) / 2;
      const baseOY = (lh - H * s0) / 2;
      const vx = baseOX + VPX * s0;
      const vy = baseOY + HORIZON * s0;
      const zt = clamp(t, 0, 1);
      const zoomAmt = easeInOutCubic(zt) * 0.64;

      for (const L of layerList) {
        const alpha = 1 - smoothstep(L.fadeA, L.fadeB, zt);
        if (alpha <= 0.003) continue;
        const scale = s0 * (1 + L.zoom * zoomAmt);
        const dx = vx - VPX * scale;
        const dy = vy - HORIZON * scale;
        ctxPoster.globalAlpha = alpha;
        ctxPoster.drawImage(L.canvas, dx, dy, W * scale, H * scale);
      }
      ctxPoster.globalAlpha = 1;

      // 海报状态下加一点极轻的呼吸光点，让静态插画有夜气
      if (zt < 0.05 && !REDUCED_MOTION) {
        ctxPoster.save();
        for (const m of liveMotes) {
          const x = baseOX + m.x * s0 + Math.sin(time * m.sp + m.ph) * 22 * s0;
          const y = baseOY + m.y * s0 + Math.cos(time * m.sp * 0.8 + m.ph) * 16 * s0;
          const a = 0.28 + 0.3 * (0.5 + 0.5 * Math.sin(time * m.sp * 1.7 + m.ph));
          glow(ctxPoster, x, y, m.r * 5 * s0, m.c, a);
        }
        ctxPoster.restore();
      }
    }

    return { build, render, W, H };
  })();
