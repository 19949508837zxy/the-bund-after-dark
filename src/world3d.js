  /* ============================================================
   * 06 · 3D 外滩 WORLD
   * 低多边形建筑 + 程序化 Canvas 贴图 + 霓虹灯牌 + 辉光后处理
   * 想增删街景，优先改：buildBuildings() 的清单、buildSkyline()、
   * buildVehicles()、buildPeople()，以及各对象的坐标。
   * ============================================================ */
  const World = (() => {
    const FONT_CN = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';
    const FONT_DISPLAY = '"Avenir Next Condensed","DIN Condensed","Arial Narrow","Helvetica Neue",Arial,sans-serif';
    const FONT_MONO = '"SF Mono","Menlo","Consolas","Liberation Mono",monospace';

    const FX = CONFIG.scene.facadeX;
    const RW = CONFIG.scene.roadHalf;
    const SW = CONFIG.scene.sidewalkH;
    const STREET_START = CONFIG.scene.streetStartZ;
    const STREET_END = CONFIG.scene.streetEndZ;
    const PROM_END = CONFIG.scene.promenadeEndZ;
    const RIVER_Y = CONFIG.scene.riverY;

    let scene = null;
    let renderer = null;
    let composer = null;
    let bloomPass = null;
    let ANISO = 4;
    let glowTex = null;
    let wetTex = null;
    let sideSet = null;
    let starMaterial = null;

    const anim = {
      lampHalos: [],
      signFlickers: [],
      billboards: [],
      vehicles: [],
      people: [],
      clockHands: [],
      particles: null,
      boat: null,
      flags: [],
      beacons: [],
      coneGlows: []
    };

    const tmpObj = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    /* ------------------------------------------------------------
     * 6.0 基础工具
     * ------------------------------------------------------------ */
    function std(color, opts) {
      return new THREE.MeshStandardMaterial(Object.assign({
        color,
        roughness: 0.74,
        metalness: 0.08,
        flatShading: true
      }, opts || {}));
    }

    function basic(color, opts) {
      return new THREE.MeshBasicMaterial(Object.assign({ color }, opts || {}));
    }

    function addBox(parent, w, h, d, material, x, y, z) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x || 0, y || 0, z || 0);
      parent.add(mesh);
      return mesh;
    }

    function addCyl(parent, rTop, rBot, h, seg, material, x, y, z) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
      mesh.position.set(x || 0, y || 0, z || 0);
      parent.add(mesh);
      return mesh;
    }

    function addSphere(parent, r, material, x, y, z, ws, hs) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, ws || 8, hs || 6), material);
      mesh.position.set(x || 0, y || 0, z || 0);
      parent.add(mesh);
      return mesh;
    }

    function addStrut(parent, ax, ay, az, bx, by, bz, radius, material, seg) {
      const a = new THREE.Vector3(ax, ay, az);
      const b = new THREE.Vector3(bx, by, bz);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, seg || 6), material);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      parent.add(mesh);
      return mesh;
    }

    function makeTex(w, h, draw, opts) {
      opts = opts || {};
      const c = makeCanvas(w, h);
      const g = c.getContext('2d');
      draw(g, w, h);
      const t = new THREE.CanvasTexture(c);
      if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = ANISO;
      t.minFilter = opts.nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      if (opts.repeat) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
      }
      t.needsUpdate = true;
      return t;
    }

    function getGlowTexture() {
      if (glowTex) return glowTex;
      glowTex = makeTex(128, 128, (g, w, h) => {
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.18, 'rgba(255,255,255,.88)');
        gr.addColorStop(0.42, 'rgba(255,255,255,.38)');
        gr.addColorStop(0.72, 'rgba(255,255,255,.09)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      });
      return glowTex;
    }

    function getWetTexture() {
      if (wetTex) return wetTex;
      wetTex = makeTex(64, 256, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.18, 'rgba(255,255,255,.35)');
        gr.addColorStop(0.5, 'rgba(255,255,255,.95)');
        gr.addColorStop(0.8, 'rgba(255,255,255,.3)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        // 两侧羽化
        g.globalCompositeOperation = 'destination-in';
        const gh = g.createLinearGradient(0, 0, w, 0);
        gh.addColorStop(0, 'rgba(0,0,0,0)');
        gh.addColorStop(0.3, 'rgba(0,0,0,.85)');
        gh.addColorStop(0.5, 'rgba(0,0,0,1)');
        gh.addColorStop(0.7, 'rgba(0,0,0,.85)');
        gh.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gh;
        g.fillRect(0, 0, w, h);
      });
      return wetTex;
    }

    function addHalo(parent, color, w, h, x, y, z, opacity) {
      const mat = new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color,
        transparent: true,
        opacity: opacity == null ? 0.55 : opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(w, h == null ? w : h, 1);
      sp.position.set(x || 0, y || 0, z || 0);
      parent.add(sp);
      return sp;
    }

    function addWetPlane(parent, w, l, color, opacity, x, y, z) {
      const geo = new THREE.PlaneGeometry(w, l);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: getWetTexture(),
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x || 0, y || 0, z || 0);
      parent.add(mesh);
      return mesh;
    }

    function spacedText(g, text, x, y, spacing, align) {
      const chars = Array.from(text);
      const widths = chars.map((ch) => g.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
      let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
      const prev = g.textAlign;
      g.textAlign = 'left';
      for (let i = 0; i < chars.length; i++) {
        g.fillText(chars[i], cx, y);
        cx += widths[i] + spacing;
      }
      g.textAlign = prev;
      return total;
    }

    function neonCanvasText(g, text, x, y, font, color, blur, align, core) {
      g.save();
      g.font = font;
      g.textAlign = align || 'center';
      g.textBaseline = 'middle';
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.fillStyle = color;
      g.fillText(text, x, y);
      g.shadowBlur = blur * 0.45;
      g.fillStyle = shade(color, 0.7);
      g.fillText(text, x, y);
      g.shadowBlur = blur * 0.18;
      g.fillStyle = core || '#ffffff';
      g.globalAlpha = 0.92;
      g.fillText(text, x, y);
      g.restore();
    }

    /* ------------------------------------------------------------
     * 6.1 天空 / 月亮 / 星星 / 低多边形云
     * ------------------------------------------------------------ */
    function buildSky() {
      const skyTex = makeTex(1024, 512, (g, w, h) => {
        // 与 2D 插画共用 PALETTE.skyTop / skyMid / skyHorizon，换天色时两边会一起变
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0.0, PALETTE.skyTop);
        gr.addColorStop(0.24, mixHex(PALETTE.skyTop, PALETTE.skyMid, 0.4));
        gr.addColorStop(0.46, PALETTE.skyMid);
        gr.addColorStop(0.64, mixHex(PALETTE.skyMid, PALETTE.magenta, 0.3));
        gr.addColorStop(0.725, mixHex(PALETTE.skyMid, PALETTE.skyHorizon, 0.48));
        gr.addColorStop(0.775, PALETTE.skyHorizon);
        gr.addColorStop(0.83, mixHex(PALETTE.skyHorizon, PALETTE.amber, 0.4));
        gr.addColorStop(1.0, mixHex(PALETTE.skyHorizon, PALETTE.amber, 0.75));
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);

        // 与 2D 海报呼应的地平线光
        const rg = g.createRadialGradient(w * 0.5, h * 0.78, 10, w * 0.5, h * 0.78, w * 0.42);
        rg.addColorStop(0, 'rgba(255,150,130,.62)');
        rg.addColorStop(0.45, 'rgba(255,86,140,.24)');
        rg.addColorStop(1, 'rgba(255,86,140,0)');
        g.save();
        g.translate(0, h * 0.78);
        g.scale(1, 0.36);
        g.translate(0, -h * 0.78);
        g.fillStyle = rg;
        g.fillRect(0, 0, w, h * 2);
        g.restore();

        // 极淡的竖向极光
        g.globalCompositeOperation = 'lighter';
        const aur1 = g.createLinearGradient(w * 0.26, 0, w * 0.38, h * 0.62);
        aur1.addColorStop(0, 'rgba(90,100,255,0)');
        aur1.addColorStop(0.5, 'rgba(100,110,255,.1)');
        aur1.addColorStop(1, 'rgba(100,110,255,0)');
        g.fillStyle = aur1;
        g.fillRect(w * 0.16, 0, w * 0.3, h * 0.66);
        const aur2 = g.createLinearGradient(w * 0.76, 0, w * 0.62, h * 0.6);
        aur2.addColorStop(0, 'rgba(255,80,170,0)');
        aur2.addColorStop(0.5, 'rgba(255,80,170,.08)');
        aur2.addColorStop(1, 'rgba(255,80,170,0)');
        g.fillStyle = aur2;
        g.fillRect(w * 0.6, 0, w * 0.3, h * 0.64);
      });
      skyTex.minFilter = THREE.LinearFilter;
      skyTex.generateMipmaps = false;

      const sky = new THREE.Mesh(
        new THREE.PlaneGeometry(1400, 560),
        basic('#ffffff', { map: skyTex, fog: false, depthWrite: false, toneMapped: false })
      );
      sky.position.set(0, 130, -460);
      sky.renderOrder = -20;
      scene.add(sky);

      // 街道另一端也放一张夜空，折返时抬头不会看到纯黑
      const skyBack = new THREE.Mesh(sky.geometry, sky.material);
      skyBack.position.set(0, 150, 560);
      skyBack.rotation.y = Math.PI;
      skyBack.renderOrder = -20;
      scene.add(skyBack);

      // 地平线大光晕
      addHalo(scene, '#ff5b8f', 560, 150, 0, 24, -390, 0.32).material.fog = false;
      addHalo(scene, '#46d9ff', 320, 100, 60, 26, -385, 0.13);
      addHalo(scene, '#ffb347', 260, 80, -46, 16, -380, 0.12);
      addHalo(scene, '#ff5b8f', 520, 140, 0, 20, 500, 0.28);
      addHalo(scene, '#46d9ff', 280, 90, -40, 22, 498, 0.12);

      // 星星（前后两片夜空）
      const rng = makeRng(5150);
      const N = 260;
      const pos = new Float32Array(N * 3);
      const col = new Float32Array(N * 3);
      const paletteStars = ['#fff6e6', '#c9f4ff', '#ffd0e8', '#ffe2b0'];
      for (let i = 0; i < N; i++) {
        pos[i * 3] = (rng() - 0.5) * 620;
        pos[i * 3 + 1] = 26 + Math.pow(rng(), 0.8) * 210;
        pos[i * 3 + 2] = -405 + rng() * 140;
        tmpColor.set(paletteStars[Math.floor(rng() * paletteStars.length)]);
        const a = 0.45 + rng() * 0.55;
        col[i * 3] = tmpColor.r * a;
        col[i * 3 + 1] = tmpColor.g * a;
        col[i * 3 + 2] = tmpColor.b * a;
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      starMaterial = new THREE.PointsMaterial({
        size: 1.05,
        map: getGlowTexture(),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        sizeAttenuation: true,
        fog: false
      });
      const stars = new THREE.Points(starGeo, starMaterial);
      stars.renderOrder = -18;
      scene.add(stars);

      const N2 = 150;
      const pos2 = new Float32Array(N2 * 3);
      const col2 = new Float32Array(N2 * 3);
      for (let i = 0; i < N2; i++) {
        pos2[i * 3] = (rng() - 0.5) * 600;
        pos2[i * 3 + 1] = 30 + Math.pow(rng(), 0.8) * 200;
        pos2[i * 3 + 2] = 300 + rng() * 150;
        tmpColor.set(paletteStars[Math.floor(rng() * paletteStars.length)]);
        const a = 0.4 + rng() * 0.55;
        col2[i * 3] = tmpColor.r * a;
        col2[i * 3 + 1] = tmpColor.g * a;
        col2[i * 3 + 2] = tmpColor.b * a;
      }
      const starGeo2 = new THREE.BufferGeometry();
      starGeo2.setAttribute('position', new THREE.BufferAttribute(pos2, 3));
      starGeo2.setAttribute('color', new THREE.BufferAttribute(col2, 3));
      const starsBack = new THREE.Points(starGeo2, starMaterial);
      starsBack.renderOrder = -18;
      scene.add(starsBack);

      // 月亮（右上）
      const moonTex = makeTex(512, 512, (g) => {
        const mx = 256;
        const my = 256;
        const halo = g.createRadialGradient(mx, my, 70, mx, my, 256);
        halo.addColorStop(0, 'rgba(255,220,190,.55)');
        halo.addColorStop(0.42, 'rgba(255,132,180,.22)');
        halo.addColorStop(1, 'rgba(255,100,180,0)');
        g.fillStyle = halo;
        g.fillRect(0, 0, 512, 512);
        // 薄环
        g.strokeStyle = 'rgba(255,224,200,.2)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(mx, my, 150, 0, TAU);
        g.stroke();
        g.strokeStyle = 'rgba(255,224,200,.09)';
        g.beginPath();
        g.arc(mx, my, 188, 0, TAU);
        g.stroke();
        // 月面
        const mg = g.createRadialGradient(mx - 34, my - 34, 8, mx, my, 96);
        mg.addColorStop(0, '#fffaf0');
        mg.addColorStop(0.55, '#ffe5bd');
        mg.addColorStop(1, '#ffb98a');
        g.fillStyle = mg;
        g.beginPath();
        g.arc(mx, my, 96, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(208,132,116,.28)';
        const craters = [[-30, -22, 20], [26, 16, 27], [-12, 40, 14], [40, -36, 12], [-48, 22, 9], [4, -48, 8]];
        for (const [dx, dy, r] of craters) {
          g.beginPath();
          g.ellipse(mx + dx, my + dy, r, r * 0.85, 0.3, 0, TAU);
          g.fill();
        }
        g.strokeStyle = 'rgba(196,112,102,.4)';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(mx, my, 94, 0.25, 1.55);
        g.stroke();
      });
      moonTex.minFilter = THREE.LinearFilter;
      moonTex.generateMipmaps = false;
      const moon = new THREE.Mesh(
        new THREE.PlaneGeometry(126, 126),
        basic('#ffffff', { map: moonTex, transparent: true, fog: false, depthWrite: false, toneMapped: false })
      );
      moon.position.set(148, 128, -328);
      moon.renderOrder = -15;
      scene.add(moon);

      // 低多边形云
      const cloudGeo = new THREE.SphereGeometry(1, 7, 4);
      const cloudMats = [
        basic('#2a1c62', { transparent: true, opacity: 0.62, depthWrite: false, fog: false }),
        basic('#492775', { transparent: true, opacity: 0.5, depthWrite: false, fog: false }),
        basic('#6b317f', { transparent: true, opacity: 0.4, depthWrite: false, fog: false })
      ];
      const clouds = [
        [-104, 64, -340, 36, 4.5, 8, 0], [-44, 86, -370, 30, 3.6, 6, 1], [62, 76, -350, 38, 4.6, 7, 1],
        [136, 52, -312, 28, 3.8, 6, 0], [-140, 46, -312, 26, 3.4, 6, 2], [8, 44, -400, 42, 4.2, 9, 1],
        [102, 34, -300, 24, 3.0, 5, 2]
      ];
      for (const [cx, cy, cz, w, h, d, mi] of clouds) {
        const group = new THREE.Group();
        const parts = [[-0.42, 0.02, 0, 0.62, 1, 0.78], [0, -0.12, 0.8, 0.78, 1.1, 1], [0.48, 0.04, 0.1, 0.58, 0.9, 0.74], [0.12, 0.2, -0.2, 0.42, 0.7, 0.5]];
        for (const [ox, oy, oz, sx, sy, sz] of parts) {
          const m = new THREE.Mesh(cloudGeo, cloudMats[mi]);
          m.position.set(ox, oy, oz);
          m.scale.set(w * sx, h * sy, d * sz);
          m.renderOrder = -12;
          group.add(m);
        }
        group.position.set(cx, cy, cz);
        scene.add(group);
      }
    }

    function buildLights() {
      scene.add(new THREE.AmbientLight('#5b66d8', 0.45));
      scene.add(new THREE.HemisphereLight('#7f92ff', '#ff8a62', 0.42));
      const moonLight = new THREE.DirectionalLight('#9cc0ff', 0.72);
      moonLight.position.set(-40, 90, 55);
      scene.add(moonLight);
      const warmFill = new THREE.DirectionalLight('#ffb07a', 0.28);
      warmFill.position.set(18, 12, 70);
      scene.add(warmFill);

      // 街灯暖光（只放 5 盏真实点光源，其余靠自发光与光晕；数值太高会把墙面照得发白）
      const lampPositions = [
        [-6.2, 6.2, 24, '#ffd08a', 22],
        [6.2, 6.2, 6, '#ffc57a', 22],
        [-6.2, 6.2, -20, '#ffca80', 20],
        [6.2, 6.2, -48, '#ffbf78', 19],
        [-6.2, 6.2, -82, '#ffca80', 19]
      ];
      for (const [x, y, z, color, intensity] of lampPositions) {
        const pl = new THREE.PointLight(color, intensity, 28, 2);
        pl.position.set(x, y, z);
        scene.add(pl);
      }
      // 霓虹补光
      const pink = new THREE.PointLight('#ff3d9a', 30, 36, 2);
      pink.position.set(8.2, 9, 34);
      scene.add(pink);
      const cyan = new THREE.PointLight('#45f3ff', 26, 34, 2);
      cyan.position.set(-8.2, 8, -16);
      scene.add(cyan);
      const prom = new THREE.PointLight('#ffd08a', 28, 42, 2);
      prom.position.set(0, 7, -158);
      scene.add(prom);
    }

    /* ------------------------------------------------------------
     * 6.2 地面 / 道路 / 人行道 / 滨江广场 / 标线 / 湿地倒影
     * ------------------------------------------------------------ */
    function buildGround() {
      const streetLen = STREET_START - STREET_END;
      const streetMid = (STREET_START + STREET_END) / 2;

      // 兜底暗色大地
      const base = new THREE.Mesh(
        new THREE.PlaneGeometry(900, 700),
        basic('#05071a')
      );
      base.rotation.x = -Math.PI / 2;
      base.position.set(0, -1.15, -140);
      scene.add(base);

      // 机动车道
      const roadMat = std('#0b0f26', { roughness: 0.3, metalness: 0.5, flatShading: false });
      const road = addBox(scene, RW * 2, 0.2, streetLen, roadMat, 0, -0.1, streetMid);

      // 人行道
      const walkMat = std(PALETTE.sidewalk, { roughness: 0.86, metalness: 0.05, flatShading: false });
      for (const side of [-1, 1]) {
        addBox(scene, FX - RW, SW, streetLen, walkMat, side * (RW + (FX - RW) / 2), SW / 2, streetMid);
        // 路缘石
        addBox(scene, 0.2, 0.24, streetLen, std('#38427c', { roughness: 0.65, metalness: 0.2, flatShading: false }), side * (RW + 0.1), 0.04, streetMid);
        // 路缘霓虹灯带
        const neonColor = side < 0 ? PALETTE.cyan : PALETTE.magenta;
        addBox(scene, 0.07, 0.035, streetLen - 6, basic(neonColor, { toneMapped: false }), side * (RW - 0.1), 0.025, streetMid);
      }

      // 路面标线
      const yellowMat = std('#7a4e1e', { emissive: '#ffb347', emissiveIntensity: 0.75, roughness: 0.6, flatShading: false });
      for (const off of [-0.24, 0.24]) {
        addBox(scene, 0.1, 0.018, streetLen - 6, yellowMat, off, 0.012, streetMid);
      }
      const whiteMat = std('#a9a292', { emissive: '#ffe8c0', emissiveIntensity: 0.55, roughness: 0.6, flatShading: false });
      const dashGeo = new THREE.BoxGeometry(0.12, 0.018, 3.0);
      const dashPositions = [];
      for (const laneX of [-3.7, 3.7]) {
        for (let z = 73; z > STREET_END + 3; z -= 7.6) dashPositions.push([laneX, 0.012, z]);
      }
      const dashes = new THREE.InstancedMesh(dashGeo, whiteMat, dashPositions.length);
      dashPositions.forEach((p, i) => {
        tmpObj.position.set(p[0], p[1], p[2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        dashes.setMatrixAt(i, tmpObj.matrix);
      });
      dashes.instanceMatrix.needsUpdate = true;
      scene.add(dashes);

      // 斑马线 × 2
      const zebraGeo = new THREE.BoxGeometry(0.72, 0.018, 2.9);
      const zebraPos = [];
      for (const cz of [17.0, -93.0]) {
        for (let x = -6.45; x <= 6.45; x += 1.3) zebraPos.push([x, 0.013, cz]);
      }
      const zebra = new THREE.InstancedMesh(zebraGeo, whiteMat, zebraPos.length);
      zebraPos.forEach((p, i) => {
        tmpObj.position.set(p[0], p[1], p[2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        zebra.setMatrixAt(i, tmpObj.matrix);
      });
      zebra.instanceMatrix.needsUpdate = true;
      scene.add(zebra);

      // 湿路面倒影（加色混合的细长光带）
      const streaks = [
        [-3.2, 15, 27, 2.2, '#45f3ff', 0.2],
        [2.3, 8, 31, 2.6, '#ff3d9a', 0.24],
        [-5.3, -1, 24, 1.8, '#ffbf5a', 0.22],
        [4.9, -9, 25, 1.9, '#ffbf5a', 0.18],
        [-2.1, -25, 30, 2.3, '#ff3d9a', 0.2],
        [2.8, -45, 30, 2.1, '#45f3ff', 0.18],
        [-4.2, -68, 28, 2.2, '#ffbf5a', 0.17],
        [3.6, -95, 26, 2.0, '#ff5da8', 0.18],
        [-2.0, -118, 24, 2.0, '#45f3ff', 0.18],
        [0.2, -140, 24, 3.0, '#ff9a6a', 0.16]
      ];
      for (const [x, z, len, w, color, op] of streaks) addWetPlane(scene, w, len, color, op, x, 0.024, z);

      // 滨江广场
      const promLen = STREET_END - PROM_END; // 28
      const promMid = (STREET_END + PROM_END) / 2;
      const promMat = std('#181c42', { roughness: 0.8, metalness: 0.08, flatShading: false });
      addBox(scene, 190, 0.24, promLen, promMat, 0, 0.08, promMid);
      // 中央步道浅色嵌带
      addBox(scene, 12.5, 0.03, promLen - 1.2, std('#252b5c', { roughness: 0.72, metalness: 0.12, flatShading: false }), 0, 0.215, promMid);
      for (const side of [-1, 1]) {
        addBox(scene, 0.16, 0.035, promLen - 1.2, basic(side < 0 ? PALETTE.cyan : PALETTE.magenta, { toneMapped: false }), side * 6.3, 0.225, promMid);
      }

      // 滨江栏杆
      const railMat = std('#45518e', { roughness: 0.45, metalness: 0.55, flatShading: true });
      const railZ = PROM_END + 2.2;
      addBox(scene, 130, 0.1, 0.12, railMat, 0, 1.46, railZ);
      addBox(scene, 130, 0.06, 0.08, railMat, 0, 0.95, railZ);
      const postGeo = new THREE.BoxGeometry(0.12, 1.25, 0.12);
      const posts = [];
      for (let x = -64; x <= 64; x += 3.2) posts.push([x, 0.82, railZ]);
      const postMesh = new THREE.InstancedMesh(postGeo, railMat, posts.length);
      posts.forEach((p, i) => {
        tmpObj.position.set(p[0], p[1], p[2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        postMesh.setMatrixAt(i, tmpObj.matrix);
      });
      postMesh.instanceMatrix.needsUpdate = true;
      scene.add(postMesh);
      // 栏杆小灯
      const railBulbGeo = new THREE.SphereGeometry(0.085, 6, 5);
      const railBulbMat = basic('#ffd490', { toneMapped: false });
      const railBulbs = [];
      for (let x = -63; x <= 63; x += 4.2) railBulbs.push([x, 1.54, railZ + 0.1]);
      const rbMesh = new THREE.InstancedMesh(railBulbGeo, railBulbMat, railBulbs.length);
      railBulbs.forEach((p, i) => {
        tmpObj.position.set(p[0], p[1], p[2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        rbMesh.setMatrixAt(i, tmpObj.matrix);
      });
      rbMesh.instanceMatrix.needsUpdate = true;
      scene.add(rbMesh);

      // 对岸堤线
      addBox(scene, 190, 1.5, 5.5, std('#0a1230', { roughness: 0.8, metalness: 0.1, flatShading: false }), 0, 0.1, -232.5);
      const bankGeo = new THREE.SphereGeometry(0.13, 6, 5);
      const bankMat = basic('#ffd28a', { toneMapped: false });
      const bankPos = [];
      for (let x = -74; x <= 74; x += 3.6) bankPos.push([x, 1.05, -229.6]);
      const bankMesh = new THREE.InstancedMesh(bankGeo, bankMat, bankPos.length);
      bankPos.forEach((p, i) => {
        tmpObj.position.set(p[0], p[1], p[2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        bankMesh.setMatrixAt(i, tmpObj.matrix);
      });
      bankMesh.instanceMatrix.needsUpdate = true;
      scene.add(bankMesh);
    }

    /* ------------------------------------------------------------
     * 6.3 陆家嘴天际线
     * ------------------------------------------------------------ */
    function makeTowerWindowTex(base, palette, seed) {
      const rng = makeRng(seed);
      const tex = makeTex(96, 384, (g, w, h) => {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        // 竖向明暗条
        for (let i = 0; i < 6; i++) {
          g.fillStyle = `rgba(255,255,255,${0.015 + rng() * 0.03})`;
          g.fillRect((i / 6) * w, 0, w / 12, h);
        }
        const cols = 8, rows = 34;
        const cw = w / cols, ch = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (rng() < 0.44) {
              g.fillStyle = rgba(palette[Math.floor(rng() * palette.length)], 0.35 + rng() * 0.62);
              g.fillRect(c * cw + 2.5, h - (r + 0.82) * ch, cw - 5, ch * 0.5);
            }
          }
        }
        // 顶部轮廓灯带
        g.fillStyle = 'rgba(130,235,255,.55)';
        g.fillRect(0, 2, w, 3);
      });
      return tex;
    }

    function buildSkyline() {
      const Z = CONFIG.scene.skylineZ; // -246

      // 大楼材质：窗格贴图 + 自发光
      const texBlue = makeTowerWindowTex('#0d1850', ['#66ecff', '#8fe8ff', '#ffd27a'], 701);
      const texPurple = makeTowerWindowTex('#1a1352', ['#ff68b4', '#b49aff', '#67ecff'], 702);
      const texTeal = makeTowerWindowTex('#0b2340', ['#62ffd0', '#67e9ff', '#ffe0a0'], 703);
      const towerMats = [texBlue, texPurple, texTeal].map((tex) => new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.95,
        color: new THREE.Color('#b9c2ff'),
        roughness: 0.6,
        metalness: 0.25
      }));

      // 背景楼群
      const fillers = [
        [-62, -266, 11, 46, 0], [-52, -274, 9, 60, 1], [-43, -262, 10, 38, 2], [-34, -280, 9, 66, 0],
        [31, -278, 9, 50, 1], [40, -262, 12, 64, 0], [52, -274, 10, 46, 2], [64, -260, 10, 38, 1],
        [76, -276, 11, 52, 0], [-74, -256, 9, 34, 2], [9, -298, 14, 74, 1], [-12, -302, 13, 68, 0],
        [24, -306, 12, 58, 2], [-24, -292, 10, 55, 2]
      ];
      for (const [x, z, w, h, mi] of fillers) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMats[mi]);
        m.position.set(x, h / 2, z);
        scene.add(m);
        // 顶部小尖顶
        addBox(scene, w * 0.42, 2.4, w * 0.42, std('#1a2360', { roughness: 0.5, metalness: 0.4 }), x, h + 1.2, z);
        if (h > 48) {
          addHalo(scene, mi === 1 ? '#ff5da8' : '#67e9ff', 9, 9, x, h + 3.4, z + 1, 0.8);
          addBox(scene, 0.28, 2.4, 0.28, basic('#d9fbff', { toneMapped: false }), x, h + 3.2, z);
        }
      }

      // ---- 东方明珠 ----
      {
        const g = new THREE.Group();
        g.position.set(-19, 0, Z + 2);
        scene.add(g);
        const pink = std('#ff4fa6', { emissive: '#ff2e93', emissiveIntensity: 0.8, roughness: 0.38, metalness: 0.3 });
        const pinkLight = std('#ff8fc8', { emissive: '#ff4fae', emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.25 });
        const pinkDark = std('#9a246f', { emissive: '#7a1a63', emissiveIntensity: 0.4, roughness: 0.5, metalness: 0.3 });
        const cyanMat = basic('#6ff6ff', { toneMapped: false });

        // 三根斜撑
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + 0.35;
          addStrut(g, Math.cos(a) * 8.4, 0, Math.sin(a) * 8.4, Math.cos(a) * 1.0, 17.5, Math.sin(a) * 1.0, 0.62, pink, 6);
          const a2 = a + 0.35;
          addStrut(g, Math.cos(a2) * 5.8, 0, Math.sin(a2) * 5.8, Math.cos(a2) * 0.9, 10.5, Math.sin(a2) * 0.9, 0.32, pinkDark, 5);
        }
        // 三根直柱
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + 1.1;
          addCyl(g, 0.55, 0.72, 59, 6, pinkDark, Math.cos(a) * 1.5, 29.5, Math.sin(a) * 1.5);
        }
        // 底部基座
        addCyl(g, 5.6, 6.6, 1.6, 10, std('#2a1f5e', { roughness: 0.6, metalness: 0.3 }), 0, 0.8, 0);
        addCyl(g, 6.3, 6.3, 0.22, 12, cyanMat, 0, 1.72, 0);

        // 球体（低多边形）
        const lower = addSphere(g, 5.1, pink, 0, 25.5, 0, 11, 8);
        lower.rotation.y = 0.3;
        const upper = addSphere(g, 4.15, pinkLight, 0, 43.8, 0, 11, 8);
        upper.rotation.y = 0.7;
        addSphere(g, 1.95, std('#ffc2e2', { emissive: '#ff6fbd', emissiveIntensity: 0.8, roughness: 0.35 }), 0, 56.2, 0, 9, 6);
        // 赤道灯环
        for (const [ry, rr] of [[25.5, 5.32], [43.8, 4.35], [56.2, 2.1]]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.2, 6, 28), cyanMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = ry;
          g.add(ring);
        }
        // 观景平台
        addCyl(g, 6.5, 5.2, 0.5, 14, pinkDark, 0, 29.3, 0);
        addCyl(g, 3.2, 2.8, 0.4, 10, pinkDark, 0, 38.8, 0);
        // 天线
        addCyl(g, 0.12, 0.3, 23, 6, basic('#ffc7e6', { toneMapped: false }), 0, 68.2, 0);
        addCyl(g, 0.07, 0.12, 6, 5, basic('#c8f8ff', { toneMapped: false }), 0, 82.0, 0);
        addSphere(g, 0.42, basic('#9ff8ff', { toneMapped: false }), 0, 85.2, 0, 7, 5);
        addHalo(g, '#ff3d9a', 28, 28, 0, 26, 1.5, 0.3);
        addHalo(g, '#ff5db5', 24, 24, 0, 44, 1.5, 0.26);
        addHalo(g, '#8ff6ff', 12, 12, 0, 85.4, 0, 0.85);
        anim.beacons.push({ obj: g.children[g.children.length - 2], phase: 0.4, base: 0.8 });
      }

      // ---- 金茂大厦 ----
      {
        const g = new THREE.Group();
        g.position.set(-6.4, 0, Z - 6);
        scene.add(g);
        const gold = std('#c98e3f', { emissive: '#ff8a2e', emissiveIntensity: 0.42, roughness: 0.45, metalness: 0.55 });
        const goldDark = std('#6e4a2a', { emissive: '#8a4c18', emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.45 });
        const glowMat = basic('#ffd27a', { toneMapped: false });
        const tiers = 10;
        let y = 0;
        let topW = 0;
        for (let i = 0; i < tiers; i++) {
          const t = i / (tiers - 1);
          const w = lerp(9.0, 3.4, Math.pow(t, 0.85));
          const th = lerp(6.2, 4.6, t);
          addBox(g, w, th, w, i % 2 === 0 ? gold : goldDark, 0, y + th / 2, 0);
          addBox(g, w + 0.36, 0.22, w + 0.36, glowMat, 0, y + th + 0.04, 0);
          // 四角小檐
          addBox(g, w + 0.8, 0.14, 0.3, goldDark, 0, y + th - 0.1, w / 2 + 0.12);
          addBox(g, w + 0.8, 0.14, 0.3, goldDark, 0, y + th - 0.1, -w / 2 - 0.12);
          addBox(g, 0.3, 0.14, w + 0.8, goldDark, w / 2 + 0.12, y + th - 0.1, 0);
          addBox(g, 0.3, 0.14, w + 0.8, goldDark, -w / 2 - 0.12, y + th - 0.1, 0);
          y += th;
          topW = w;
        }
        // 塔尖
        addCyl(g, 0.1, 0.55, 13, 6, std('#ffd282', { emissive: '#ffb347', emissiveIntensity: 1.1, roughness: 0.35, metalness: 0.5 }), 0, y + 6.5, 0);
        addSphere(g, 0.36, basic('#fff0c2', { toneMapped: false }), 0, y + 13.2, 0, 6, 5);
        addHalo(g, '#ffbf5a', 22, 22, 0, 32, 2, 0.22);
        addHalo(g, '#ffd27a', 13, 13, 0, y + 13.2, 0, 0.8);
      }

      // ---- 上海环球金融中心（开瓶器）----
      {
        const g = new THREE.Group();
        g.position.set(5.2, 0, Z - 10);
        scene.add(g);
        const shape = new THREE.Shape();
        shape.moveTo(-6.0, 0);
        shape.lineTo(6.0, 0);
        shape.lineTo(4.25, 62);
        shape.lineTo(3.1, 77);
        shape.lineTo(-3.1, 77);
        shape.lineTo(-4.25, 62);
        shape.closePath();
        const hole = new THREE.Path();
        hole.moveTo(-1.45, 61);
        hole.lineTo(1.45, 61);
        hole.lineTo(2.0, 71.5);
        hole.lineTo(-2.0, 71.5);
        hole.closePath();
        shape.holes.push(hole);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 6.6, bevelEnabled: false, steps: 1, curveSegments: 1 });
        geo.translate(0, 0, -3.3);
        const mat = std('#1746c8', { emissive: '#1a58ff', emissiveIntensity: 0.55, roughness: 0.32, metalness: 0.45 });
        g.add(new THREE.Mesh(geo, mat));
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 25),
          new THREE.LineBasicMaterial({ color: '#8bedff', transparent: true, opacity: 0.85, toneMapped: false, fog: false })
        );
        g.add(edges);
        // 幕墙横向灯带
        const stripMat = basic('#49d8ff', { toneMapped: false });
        for (let yy = 8; yy <= 58; yy += 8.4) {
          const hw = lerp(6.0, 4.25, yy / 62);
          addBox(g, hw * 2 * 0.9, 0.16, 0.12, stripMat, 0, yy, 3.34);
        }
        addBox(g, 6.0, 0.18, 0.12, stripMat, 0, 76.8, 3.34);
        addSphere(g, 0.36, basic('#d7fbff', { toneMapped: false }), 0, 78.2, 0, 6, 5);
        addHalo(g, '#37b8ff', 26, 26, 0, 42, 4, 0.22);
        addHalo(g, '#9af5ff', 12, 12, 0, 78.2, 0, 0.85);
      }

      // ---- 上海中心（扭转上升）----
      {
        const g = new THREE.Group();
        g.position.set(17.2, 0, Z - 18);
        scene.add(g);
        const H = 99;
        const rBase = 5.2;
        const rTop = 3.2;
        const twist = 2.35;
        const profile = (t) => rBase * (1 - 0.3 * t) + 0.5 * Math.sin(Math.PI * t);
        const rings = 28;
        const radial = 12;
        const verts = [];
        const pushTri = (a, b, c) => {
          verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        };
        const ringPoint = (i, j) => {
          const t = i / rings;
          const a = (j / radial) * TAU + t * twist;
          const r = profile(t);
          return new THREE.Vector3(Math.cos(a) * r, t * H, Math.sin(a) * r);
        };
        for (let i = 0; i < rings; i++) {
          for (let j = 0; j < radial; j++) {
            const p00 = ringPoint(i, j);
            const p10 = ringPoint(i, j + 1);
            const p01 = ringPoint(i + 1, j);
            const p11 = ringPoint(i + 1, j + 1);
            pushTri(p00, p11, p10);
            pushTri(p00, p01, p11);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: '#1b49c9',
          emissive: new THREE.Color('#1f6dff'),
          emissiveIntensity: 0.52,
          roughness: 0.3,
          metalness: 0.5,
          flatShading: true,
          side: THREE.DoubleSide
        });
        g.add(new THREE.Mesh(geo, mat));

        // 三条螺旋霓虹光带
        const helixColors = ['#7df4ff', '#9f8cff', '#ff7ac8'];
        for (let k = 0; k < 3; k++) {
          const pts = [];
          const off = (k / 3) * TAU;
          const segs = 44;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs;
            const a = t * twist + off;
            const r = profile(t) + 0.32;
            pts.push(new THREE.Vector3(Math.cos(a) * r, t * H, Math.sin(a) * r));
          }
          const curve = new THREE.CatmullRomCurve3(pts);
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curve, 56, 0.24, 5, false),
            basic(helixColors[k], { toneMapped: false, fog: true })
          );
          g.add(tube);
        }
        // 水平光环
        for (const t of [0.24, 0.48, 0.72, 0.92]) {
          const rr = profile(t) + 0.28;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.18, 5, 24), basic('#7df4ff', { toneMapped: false }));
          ring.rotation.x = Math.PI / 2;
          ring.position.y = t * H;
          g.add(ring);
        }
        // 顶部冠部与航空灯
        addCyl(g, 1.5, 1.9, 2.0, 8, std('#27306f', { roughness: 0.4, metalness: 0.5 }), 0, H + 0.8, 0);
        addSphere(g, 0.45, basic('#d7fdff', { toneMapped: false }), 0, H + 2.3, 0, 6, 5);
        addHalo(g, '#39c9ff', 34, 34, 0, 52, 4, 0.22);
        addHalo(g, '#9af7ff', 15, 15, 0, H + 2.3, 0, 0.9);
        anim.beacons.push({ obj: g.children[g.children.length - 1], phase: 1.7, base: 0.9 });
      }

      // 天际线楼顶霓虹字
      const sign1 = createRoofSign({ main: 'SHANGHAI', sub: '上海 · 陆家嘴', color: '#6ff2ff', width: 18, height: 4.2, mono: true });
      sign1.position.set(43.5, 68.5, -250.5);
      scene.add(sign1);
      const sign2 = createRoofSign({ main: '陆家嘴', sub: 'LUJIAZUI', color: '#ff6db8', width: 12, height: 4.6 });
      sign2.position.set(-44, 67.5, -254.5);
      scene.add(sign2);
    }

    /* ------------------------------------------------------------
     * 6.4 黄浦江水面与观光游船
     * ------------------------------------------------------------ */
    function buildRiver() {
      const water = addBox(
        scene, 270, 0.12, 58,
        std('#04081e', { roughness: 0.2, metalness: 0.8, flatShading: false }),
        0, RIVER_Y - 0.06, -203
      );
      // 水面霓虹倒影
      addWetPlane(scene, 16, 34, '#ff4d9e', 0.26, -20, RIVER_Y + 0.02, -198);
      addWetPlane(scene, 12, 30, '#45c8ff', 0.24, 2, RIVER_Y + 0.025, -201);
      addWetPlane(scene, 14, 30, '#ffb347', 0.2, -8, RIVER_Y + 0.02, -200);
      addWetPlane(scene, 10, 28, '#45f3ff', 0.22, 18, RIVER_Y + 0.02, -200);
      addWetPlane(scene, 9, 30, '#ff7ac8', 0.18, 36, RIVER_Y + 0.02, -204);
      addWetPlane(scene, 9, 26, '#ffbf5a', 0.18, -40, RIVER_Y + 0.02, -204);

      // 观光游船
      const boat = new THREE.Group();
      boat.position.set(-26, RIVER_Y + 0.1, -196);
      scene.add(boat);
      const hullMat = std('#f3e3cd', { roughness: 0.5, metalness: 0.15 });
      const hullDark = std('#1a3b56', { roughness: 0.55, metalness: 0.2 });
      const roofTeal = std('#1c9e9a', { roughness: 0.5, metalness: 0.25, emissive: '#0c5a5a', emissiveIntensity: 0.4 });
      // 船体
      addBox(boat, 13, 1.15, 3.6, hullMat, 0, 0.2, 0);
      addBox(boat, 13.2, 0.28, 3.7, hullDark, 0, 0.78, 0);
      addBox(boat, 3.2, 1.15, 3.1, hullMat, 6.2, 0.35, 0); // 船头
      // 客舱
      addBox(boat, 9.8, 1.35, 3.0, hullMat, -0.6, 1.52, 0);
      addBox(boat, 10.3, 0.2, 3.3, roofTeal, -0.6, 2.28, 0);
      addBox(boat, 4.4, 0.95, 2.5, hullMat, -1.2, 2.86, 0);
      addBox(boat, 4.8, 0.16, 2.7, roofTeal, -1.2, 3.4, 0);
      // 发光窗带
      const winMat = basic('#ffd48a', { toneMapped: false });
      for (const side of [-1, 1]) {
        addBox(boat, 8.6, 0.5, 0.06, winMat, -0.6, 1.62, side * 1.54);
        addBox(boat, 3.6, 0.4, 0.06, basic('#8ff2ff', { toneMapped: false }), -1.2, 2.92, side * 1.29);
      }
      addBox(boat, 0.06, 0.5, 2.4, winMat, 4.22, 1.62, 0);
      addBox(boat, 0.06, 0.5, 2.4, winMat, -5.42, 1.62, 0);
      // 烟囱 / 桅杆
      addCyl(boat, 0.32, 0.42, 1.9, 6, std('#ff6a52', { roughness: 0.5 }), -3.9, 4.3, 0);
      addStrut(boat, 3.8, 1.0, 0, 3.8, 4.5, 0, 0.06, hullDark, 5);
      addSphere(boat, 0.18, basic('#7df4ff', { toneMapped: false }), 3.8, 4.6, 0, 6, 5);
      addSphere(boat, 0.18, basic('#ff4d6d', { toneMapped: false }), -6.7, 1.35, 0, 6, 5);
      addSphere(boat, 0.18, basic('#4dffc3', { toneMapped: false }), 7.5, 1.3, 0, 6, 5);
      addHalo(boat, '#ffbf5a', 16, 8, -0.6, 1.7, 2.2, 0.45);
      addHalo(boat, '#45f3ff', 9, 7, 3.8, 4.6, 0, 0.8);
      // 船尾彩灯
      const bulbCols = ['#ffbf5a', '#ff5da8', '#45f3ff', '#fff1d2'];
      for (let i = 0; i < 8; i++) {
        const bx = -5.2 + i * 1.35;
        addSphere(boat, 0.1, basic(bulbCols[i % 4], { toneMapped: false }), bx, 3.62, 1.3, 5, 4);
        addSphere(boat, 0.1, basic(bulbCols[(i + 2) % 4], { toneMapped: false }), bx, 3.62, -1.3, 5, 4);
      }
      // 船身水中倒影
      addWetPlane(boat, 4.2, 18, '#ffbf5a', 0.46, 0, -0.02, 0);

      anim.boat = { group: boat, z: -196, x: -26, dir: 1, speed: 1.5, range: 40 };
    }

    /* ------------------------------------------------------------
     * 6.5 霓虹招牌工厂（屋顶字 / 竖式灯牌 / 店面灯箱 / LED 大屏 / 时钟）
     * ------------------------------------------------------------ */
    function neonSpaced(g, text, x, y, spacing, color, blur, align) {
      const chars = Array.from(text);
      const widths = chars.map((ch) => g.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
      let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
      g.save();
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      const draw = (fill, b, alpha) => {
        g.shadowColor = color;
        g.shadowBlur = b;
        g.globalAlpha = alpha;
        g.fillStyle = fill;
        let px = cx;
        for (let i = 0; i < chars.length; i++) {
          g.fillText(chars[i], px, y);
          px += widths[i] + spacing;
        }
      };
      draw(color, blur, 1);
      draw(shade(color, 0.72), blur * 0.45, 1);
      draw('#ffffff', blur * 0.16, 0.92);
      g.restore();
      return total;
    }

    function createRoofSign(spec) {
      const color = spec.color || PALETTE.amber;
      const width = spec.width || 9.5;
      const height = spec.height || 2.6;
      const mono = !!spec.mono;
      const Wc = 1024;
      const Hc = Math.max(160, Math.round((Wc * height) / width));
      const tex = makeTex(Wc, Hc, (g) => {
        const main = spec.main || '';
        const sub = spec.sub || '';
        const hasSub = !!sub;
        const family = mono ? FONT_DISPLAY : FONT_CN;
        let px = Math.round(Hc * (hasSub ? 0.52 : 0.66));
        g.font = `900 ${px}px ${family}`;
        while (g.measureText(main).width > Wc * 0.9 && px > 18) {
          px = Math.round(px * 0.93);
          g.font = `900 ${px}px ${family}`;
        }
        const mainY = hasSub ? Hc * 0.4 : Hc * 0.52;
        if (mono) {
          neonSpaced(g, main, Wc / 2, mainY, px * 0.12, color, Math.max(10, Hc * 0.1), 'center');
        } else {
          neonCanvasText(g, main, Wc / 2, mainY, `900 ${px}px ${family}`, color, Math.max(12, Hc * 0.13), 'center');
        }
        if (hasSub) {
          const spx = Math.round(Hc * (mono ? 0.2 : 0.17));
          g.save();
          g.font = `700 ${spx}px ${mono ? FONT_CN : FONT_DISPLAY}`;
          g.shadowColor = color;
          g.shadowBlur = 8;
          g.fillStyle = shade(color, 0.55);
          spacedText(g, sub, Wc / 2, Hc * 0.8, spx * 0.22, 'center');
          g.restore();
          // 下划线
          g.save();
          g.strokeStyle = rgba(color, 0.55);
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(Wc * 0.16, Hc * 0.91);
          g.lineTo(Wc * 0.84, Hc * 0.91);
          g.stroke();
          g.restore();
        }
      });
      const mat = basic('#ffffff', { map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.FrontSide });
      const geo = new THREE.PlaneGeometry(width, height);
      const group = new THREE.Group();
      const front = new THREE.Mesh(geo, mat);
      front.position.z = 0.07;
      front.renderOrder = 6;
      group.add(front);
      const back = new THREE.Mesh(geo, mat);
      back.position.z = -0.07;
      back.rotation.y = Math.PI;
      back.renderOrder = 6;
      group.add(back);
      // 深色背板，让背面也有实体感
      addBox(group, width * 0.92, height * 0.14, 0.08, basic('#0b0d24', { fog: false }), 0, -height * 0.02, 0);
      addHalo(group, color, width * 1.25, height * 2.5, 0, 0, 0, 0.22);
      return group;
    }

    function createBladeSign(spec) {
      const color = spec.color || PALETTE.cyan;
      const width = spec.width || 1.28;
      const height = spec.height || 5.0;
      const Wc = 256;
      const Hc = 1024;
      const tex = makeTex(Wc, Hc, (g) => {
        g.save();
        g.shadowColor = color;
        g.shadowBlur = 22;
        fillRoundRect(g, 10, 10, Wc - 20, Hc - 20, 26, 'rgba(5,6,22,.95)', color, 9);
        g.shadowBlur = 0;
        fillRoundRect(g, 20, 20, Wc - 40, Hc - 40, 18, null, rgba(shade(color, 0.4), 0.42), 2.5);
        // 顶部 / 底部灯珠
        for (const yy of [42, Hc - 42]) {
          g.shadowColor = color;
          g.shadowBlur = 16;
          g.fillStyle = shade(color, 0.6);
          g.beginPath();
          g.arc(Wc / 2, yy, 9, 0, TAU);
          g.fill();
        }
        g.restore();
        const chars = Array.from(spec.text);
        const n = chars.length;
        const cell = Math.min(Wc * 0.66, (Hc - 150) / n * 0.88);
        const startY = Hc / 2 - (cell * (n - 1)) / 2 + (n > 2 ? -6 : 0);
        chars.forEach((ch, i) => {
          neonCanvasText(g, ch, Wc / 2 - 8, startY + i * cell, `900 ${cell}px ${FONT_CN}`, color, cell * 0.34, 'center', '#ffffff');
        });
        // 侧面竖排小英文
        g.save();
        g.translate(Wc - 34, Hc / 2);
        g.rotate(Math.PI / 2);
        g.font = `700 ${Math.max(14, Wc * 0.085)}px ${FONT_DISPLAY}`;
        g.fillStyle = rgba('#fff4e2', 0.55);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        spacedText(g, (spec.sub || 'THE BUND').toUpperCase(), 0, 0, 5, 'center');
        g.restore();
      });
      const group = new THREE.Group();
      const mat = basic('#ffffff', { map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      const geo = new THREE.PlaneGeometry(width, height);
      const front = new THREE.Mesh(geo, mat);
      front.position.z = 0.065;
      front.renderOrder = 5;
      group.add(front);
      const back = new THREE.Mesh(geo, mat);
      back.position.z = -0.065;
      back.rotation.y = Math.PI;
      back.renderOrder = 5;
      group.add(back);
      addBox(group, width * 0.86, height * 0.93, 0.09, std('#0a0c22', { roughness: 0.5, metalness: 0.45 }), 0, 0, 0);
      addHalo(group, color, width * 2.4, height * 1.0, 0, 0, 0.3, 0.2);
      // 与立面的连接支架
      const side = spec.side || 1;
      const bracketLen = 1.75;
      const bracketMat = std('#1a1b36', { roughness: 0.5, metalness: 0.5 });
      for (const by of [-height * 0.3, height * 0.3]) {
        addBox(group, bracketLen, 0.08, 0.1, bracketMat, side * bracketLen * 0.5, by, 0);
      }
      return group;
    }

    function createFacadeSign(spec) {
      const color = spec.color || PALETTE.amber;
      const width = spec.width || 5.2;
      const height = spec.height || 1.15;
      const Wc = 768;
      const Hc = Math.max(120, Math.round((Wc * height) / width));
      const mono = !!spec.mono;
      const tex = makeTex(Wc, Hc, (g) => {
        g.save();
        g.shadowColor = color;
        g.shadowBlur = 16;
        fillRoundRect(g, 5, 5, Wc - 10, Hc - 10, 18, 'rgba(6,8,26,.92)', color, 5);
        g.shadowBlur = 0;
        fillRoundRect(g, 13, 13, Wc - 26, Hc - 26, 11, null, rgba(shade(color, 0.4), 0.35), 2);
        g.restore();
        // 左侧小色块
        g.fillStyle = shade(color, 0.15);
        g.fillRect(28, Hc * 0.28, 7, Hc * 0.44);
        const hasSub = !!spec.sub;
        const family = mono ? FONT_DISPLAY : FONT_CN;
        let px = Math.round(Hc * (hasSub ? 0.44 : 0.56));
        const main = spec.main || '';
        g.font = `900 ${px}px ${family}`;
        while (g.measureText(main).width > Wc * 0.78 && px > 14) {
          px = Math.round(px * 0.93);
          g.font = `900 ${px}px ${family}`;
        }
        if (mono) {
          neonSpaced(g, main, Wc / 2 + 8, hasSub ? Hc * 0.4 : Hc * 0.52, px * 0.14, color, 9, 'center');
        } else {
          neonCanvasText(g, main, Wc / 2 + 8, hasSub ? Hc * 0.4 : Hc * 0.52, `900 ${px}px ${family}`, color, 10, 'center');
        }
        if (hasSub) {
          const spx = Math.round(Hc * 0.2);
          g.font = `700 ${spx}px ${mono ? FONT_CN : FONT_DISPLAY}`;
          g.fillStyle = rgba('#fff4e2', 0.82);
          g.shadowColor = color;
          g.shadowBlur = 4;
          spacedText(g, spec.sub, Wc / 2 + 8, Hc * 0.74, spx * 0.2, 'center');
        }
      });
      const group = new THREE.Group();
      const mat = basic('#ffffff', { map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
      plane.renderOrder = 4;
      group.add(plane);
      addHalo(group, color, width * 1.25, height * 2.6, 0, 0, 0.25, 0.26);
      return group;
    }

    function drawBillboardPosterFront(g, w, h) {
      const bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#251060');
      bg.addColorStop(0.4, '#b41e88');
      bg.addColorStop(0.7, '#ff4e77');
      bg.addColorStop(1, '#ffb14d');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      // 光晕落日
      const gx = w * 0.66, gy = h * 0.25, gr = w * 0.34;
      const sunG = g.createRadialGradient(gx, gy, 4, gx, gy, gr);
      sunG.addColorStop(0, 'rgba(255,244,200,.98)');
      sunG.addColorStop(0.36, 'rgba(255,210,128,.82)');
      sunG.addColorStop(0.5, 'rgba(255,140,140,.35)');
      sunG.addColorStop(1, 'rgba(255,100,180,0)');
      g.fillStyle = sunG;
      g.beginPath();
      g.arc(gx, gy, gr, 0, TAU);
      g.fill();
      g.fillStyle = '#ffe3a6';
      g.beginPath();
      g.arc(gx, gy, w * 0.135, 0, TAU);
      g.fill();
      // 远景楼群剪影
      g.fillStyle = 'rgba(30,14,88,.72)';
      const bars = [[0.05, 0.46, 0.055], [0.11, 0.38, 0.04], [0.16, 0.5, 0.06], [0.23, 0.33, 0.04], [0.28, 0.44, 0.05], [0.64, 0.39, 0.045], [0.7, 0.47, 0.06], [0.77, 0.37, 0.04], [0.82, 0.5, 0.06], [0.89, 0.43, 0.045]];
      for (const [bx, by, bw] of bars) g.fillRect(bx * w, by * h, bw * w, h * 0.4);
      g.fillStyle = 'rgba(255,220,150,.7)';
      for (let i = 0; i < 26; i++) g.fillRect((0.06 + (i * 0.37) % 0.86) * w, (0.42 + ((i * 53) % 17) * 0.014) * h, w * 0.008, h * 0.005);
      // 江面
      const wg = g.createLinearGradient(0, h * 0.45, 0, h);
      wg.addColorStop(0, 'rgba(16,10,72,0)');
      wg.addColorStop(0.25, 'rgba(14,10,66,.7)');
      wg.addColorStop(1, 'rgba(7,8,42,.96)');
      g.fillStyle = wg;
      g.fillRect(0, h * 0.45, w, h * 0.55);
      // 大标题
      neonCanvasText(g, '夜上海', w * 0.5, h * 0.4, `900 ${w * 0.235}px ${FONT_CN}`, '#ff8ec8', 34, 'center', '#fff8ec');
      g.save();
      g.font = `700 ${w * 0.082}px ${FONT_DISPLAY}`;
      g.fillStyle = '#ffe4b2';
      g.shadowColor = '#ffbf5a';
      g.shadowBlur = 14;
      spacedText(g, 'SHANGHAI', w * 0.5, h * 0.52, w * 0.042, 'center');
      g.restore();
      // 底部胶囊
      g.save();
      fillRoundRect(g, w * 0.16, h * 0.84, w * 0.68, h * 0.058, h * 0.029, 'rgba(7,8,32,.8)', 'rgba(255,226,162,.7)', 2.5);
      g.fillStyle = '#ffe6b5';
      g.font = `700 ${w * 0.052}px ${FONT_DISPLAY}`;
      spacedText(g, 'THE BUND · AFTER DARK', w * 0.5, h * 0.87, 3.2, 'center');
      g.restore();
      // 水波
      g.strokeStyle = 'rgba(255,226,170,.4)';
      g.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.ellipse(w * 0.2 + i * w * 0.13, h * 0.68 + i * 8, w * 0.2, 8, 0, 0, Math.PI);
        g.stroke();
      }
      // 扫描线
      g.fillStyle = 'rgba(8,6,38,.14)';
      for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
    }

    function drawBillboardPosterBack(g, w, h) {
      const bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#061b48');
      bg.addColorStop(0.45, '#0d4f9e');
      bg.addColorStop(1, '#18b6d8');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      // 抽象霓虹圆环
      g.save();
      g.lineWidth = 26;
      g.strokeStyle = 'rgba(255,93,180,.85)';
      g.shadowColor = '#ff3d9a';
      g.shadowBlur = 26;
      g.beginPath();
      g.arc(w * 0.72, h * 0.24, w * 0.22, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(125,246,255,.9)';
      g.shadowColor = '#45f3ff';
      g.lineWidth = 10;
      g.beginPath();
      g.arc(w * 0.72, h * 0.24, w * 0.31, 0, TAU);
      g.stroke();
      g.restore();
      // 斜线装饰
      g.save();
      g.globalAlpha = 0.18;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      for (let i = -8; i < 18; i++) {
        g.beginPath();
        g.moveTo(i * 66, h * 0.56);
        g.lineTo(i * 66 + 260, h);
        g.stroke();
      }
      g.restore();
      neonCanvasText(g, '外滩', w * 0.5, h * 0.38, `900 ${w * 0.27}px ${FONT_CN}`, '#8bf6ff', 34, 'center', '#f6feff');
      g.save();
      g.font = `700 ${w * 0.085}px ${FONT_DISPLAY}`;
      g.fillStyle = '#ffe7b8';
      g.shadowColor = '#ffbf5a';
      g.shadowBlur = 14;
      spacedText(g, 'THE BUND', w * 0.5, h * 0.52, w * 0.055, 'center');
      g.restore();
      g.save();
      g.strokeStyle = 'rgba(255,244,226,.4)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(w * 0.2, h * 0.6);
      g.lineTo(w * 0.8, h * 0.6);
      g.stroke();
      g.fillStyle = 'rgba(255,244,226,.82)';
      g.font = `600 ${w * 0.038}px ${FONT_CN}`;
      g.textAlign = 'center';
      spacedText(g, '霓虹 · 江风 · 万国建筑', w * 0.5, h * 0.67, 5, 'center');
      g.restore();
      g.save();
      fillRoundRect(g, w * 0.22, h * 0.84, w * 0.56, h * 0.058, h * 0.029, 'rgba(5,10,36,.78)', 'rgba(140,244,255,.65)', 2.5);
      g.fillStyle = '#c9fbff';
      g.font = `700 ${w * 0.05}px ${FONT_DISPLAY}`;
      spacedText(g, 'SHANGHAI · NIGHT WALK', w * 0.5, h * 0.87, 2.6, 'center');
      g.restore();
      g.fillStyle = 'rgba(4,8,30,.14)';
      for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
    }

    function createBillboard(spec) {
      const w = spec.w || 6.6;
      const h = spec.h || 8.8;
      const Wc = 768;
      const Hc = 1024;
      const group = new THREE.Group();
      group.position.set(spec.x, spec.y, spec.z);
      // 屏幕金属外框 + 背板
      addBox(group, w + 0.28, h + 0.28, 0.36, std('#0a0c22', { roughness: 0.42, metalness: 0.55, fog: true }), 0, 0, -0.2);
      // 外框霓虹描边
      const edgeMat = basic('#ff7ac8', { toneMapped: false });
      addBox(group, w + 0.34, 0.07, 0.07, edgeMat, 0, h / 2 + 0.16, 0.02);
      addBox(group, w + 0.34, 0.07, 0.07, edgeMat, 0, -h / 2 - 0.16, 0.02);
      addBox(group, 0.07, h + 0.34, 0.07, edgeMat, -w / 2 - 0.16, 0, 0.02);
      addBox(group, 0.07, h + 0.34, 0.07, edgeMat, w / 2 + 0.16, 0, 0.02);

      const frontTex = makeTex(Wc, Hc, drawBillboardPosterFront);
      const backTex = makeTex(Wc, Hc, drawBillboardPosterBack);
      const frontMat = basic('#ffffff', { map: frontTex, fog: false, toneMapped: false });
      const backMat = basic('#ffffff', { map: backTex, fog: false, toneMapped: false });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), frontMat);
      front.position.z = 0.02;
      group.add(front);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), backMat);
      back.position.z = -0.4;
      back.rotation.y = Math.PI;
      group.add(back);

      addHalo(group, '#ff4da6', w * 1.9, h * 1.25, 0, 0, 0.4, 0.2);
      addHalo(group, '#45d9ff', w * 1.5, h * 1.1, 0, 0, -0.6, 0.14);

      // 与建筑立面连接的支架
      const side = spec.side || 1;
      const bracketMat = std('#1c1e3c', { roughness: 0.5, metalness: 0.55 });
      for (const by of [-h * 0.3, h * 0.3]) {
        addBox(group, 1.3, 0.16, 0.16, bracketMat, -side * 0.7, by, -0.35);
      }
      anim.billboards.push({ frontMat, backMat, phase: spec.phase || 0 });
      return group;
    }

    function makeClockFaceTexture() {
      const tex = makeTex(512, 512, (g) => {
        const c = 256;
        // 外圈
        g.fillStyle = '#090b20';
        g.beginPath();
        g.arc(c, c, 252, 0, TAU);
        g.fill();
        g.fillStyle = '#d7a558';
        g.beginPath();
        g.arc(c, c, 232, 0, TAU);
        g.fill();
        const dial = g.createRadialGradient(c - 30, c - 36, 10, c, c, 222);
        dial.addColorStop(0, '#fffaf0');
        dial.addColorStop(0.6, '#ffe5ae');
        dial.addColorStop(1, '#eeb767');
        g.fillStyle = dial;
        g.beginPath();
        g.arc(c, c, 214, 0, TAU);
        g.fill();
        g.strokeStyle = '#7b4a27';
        g.lineWidth = 8;
        g.beginPath();
        g.arc(c, c, 196, 0, TAU);
        g.stroke();
        for (let i = 0; i < 60; i++) {
          const a = (i / 60) * TAU;
          const major = i % 5 === 0;
          const r1 = major ? 150 : 172;
          const r2 = 188;
          g.strokeStyle = '#5b3626';
          g.lineWidth = major ? 9 : 3.5;
          g.beginPath();
          g.moveTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1);
          g.lineTo(c + Math.sin(a) * r2, c - Math.cos(a) * r2);
          g.stroke();
        }
        // 罗马数字风格的四个主刻度
        g.fillStyle = '#5b3626';
        g.font = `800 34px ${FONT_DISPLAY}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('XII', c, c - 128);
        g.fillText('III', c + 128, c);
        g.fillText('VI', c, c + 128);
        g.fillText('IX', c - 128, c);
        g.fillStyle = 'rgba(140,82,42,.8)';
        g.font = `700 20px ${FONT_DISPLAY}`;
        spacedText(g, 'CUSTOMS HOUSE', c, c + 62, 2, 'center');
        g.font = `600 15px ${FONT_DISPLAY}`;
        spacedText(g, 'SHANGHAI · 1927', c, c + 88, 1.6, 'center');
      });
      return tex;
    }

    function createClockTower(wall, accent, height) {
      // 本地坐标：地面为 y=0，塔中心为 z=0，正面朝 +z
      const group = new THREE.Group();
      const tw = 5.4;
      const topY = height; // 塔身高度（相对人行道）
      const bodyMat = std(shade(wall, 0.04), { roughness: 0.82, metalness: 0.04 });
      const lightMat = std(shade(wall, 0.24), { roughness: 0.8, metalness: 0.04 });
      const darkMat = std(shade(wall, -0.34), { roughness: 0.82, metalness: 0.04 });
      addBox(group, tw, topY, tw, bodyMat, 0, topY / 2, 0);
      // 基座与檐口
      addBox(group, tw + 0.5, 0.6, tw + 0.5, darkMat, 0, 0.3, 0);
      addBox(group, tw + 0.55, 0.55, tw + 0.55, lightMat, 0, topY - 1.9, 0);
      addBox(group, tw + 0.36, 0.4, tw + 0.36, lightMat, 0, topY - 0.1, 0);
      // 竖向壁柱
      for (const ox of [-tw / 2 + 0.3, tw / 2 - 0.3]) {
        addBox(group, 0.42, topY - 2.6, 0.2, lightMat, ox, topY / 2 + 0.4, tw / 2 + 0.05);
        addBox(group, 0.42, topY - 2.6, 0.2, lightMat, ox, topY / 2 + 0.4, -tw / 2 - 0.05);
      }
      // 发光长窗
      const winMat = basic('#ffd489', { toneMapped: false });
      const winDim = basic('#ffbe6c', { toneMapped: false });
      for (let f = 0; f < 5; f++) {
        const wy = 5.4 + f * 4.0;
        if (wy > topY - 9.5) break;
        for (const ox of [-1.25, 0, 1.25]) {
          addBox(group, 0.72, 2.2, 0.06, (f + Math.round(ox)) % 3 === 0 ? winDim : winMat, ox - 0.2, wy, tw / 2 + 0.04);
          addBox(group, 0.72, 2.2, 0.06, (f + Math.round(ox)) % 3 === 0 ? winDim : winMat, ox - 0.2, wy, -tw / 2 - 0.04);
        }
        for (const oz of [-1.2, 0, 1.2]) {
          addBox(group, 0.06, 2.0, 0.66, winDim, -tw / 2 - 0.04, wy, oz);
          addBox(group, 0.06, 2.0, 0.66, winDim, tw / 2 + 0.04, wy, oz);
        }
      }
      // 霓虹边线
      const stripMat = basic(accent, { toneMapped: false });
      for (const sx of [-1, 1]) {
        addBox(group, 0.07, topY - 3.2, 0.07, stripMat, sx * (tw / 2 + 0.12), topY / 2 + 0.4, tw / 2 + 0.12);
      }

      // 钟面（正反两面）
      const clockTex = makeClockFaceTexture();
      const clockMat = basic('#ffffff', { map: clockTex, transparent: true, toneMapped: false, fog: false, depthWrite: false });
      const clockGeo = new THREE.PlaneGeometry(3.5, 3.5);
      const clockY = topY - 4.6;
      const hourMat = std('#2a1a28', { roughness: 0.5, metalness: 0.3, flatShading: false });
      const minuteMat = std('#2a1a28', { roughness: 0.5, metalness: 0.3, flatShading: false });
      const [hourFloat, minuteFloat] = String(CONFIG.speeds.clockTime).split('.');
      const hourVal = parseInt(hourFloat || '21', 10) + (parseInt(minuteFloat || '0', 10) / 60);
      const minuteVal = parseInt(minuteFloat || '0', 10);
      for (const dir of [1, -1]) {
        const face = new THREE.Mesh(clockGeo, clockMat);
        face.position.set(0, clockY, dir * (tw / 2 + 0.09));
        if (dir < 0) face.rotation.y = Math.PI;
        face.renderOrder = 5;
        group.add(face);
        // 指针组
        const hands = new THREE.Group();
        hands.position.set(0, clockY, dir * (tw / 2 + 0.16));
        if (dir < 0) hands.rotation.y = Math.PI;
        group.add(hands);
        const hourPivot = new THREE.Group();
        hourPivot.rotation.z = -((hourVal % 12) / 12) * TAU;
        const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.98, 0.04), hourMat);
        hMesh.position.y = 0.42;
        hourPivot.add(hMesh);
        hands.add(hourPivot);
        const minPivot = new THREE.Group();
        minPivot.rotation.z = -(minuteVal / 60) * TAU;
        const mMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.36, 0.04), minuteMat);
        mMesh.position.y = 0.58;
        minPivot.add(mMesh);
        hands.add(minPivot);
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 8), std('#ffcc66', { emissive: '#ffbf5a', emissiveIntensity: 0.8, roughness: 0.4 }));
        pin.rotation.x = Math.PI / 2;
        hands.add(pin);
        anim.clockHands.push({ minutePivot: minPivot });
        // 指针小光晕
        addHalo(group, '#ffcf7a', 7, 7, 0, clockY, dir * (tw / 2 + 0.4), 0.35);
      }

      // 铜绿尖顶
      const copperMat = std('#2e8c82', { emissive: '#155f5e', emissiveIntensity: 0.35, roughness: 0.55, metalness: 0.3 });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.82, 5.9, 4, 1), copperMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = topY + 2.95;
      group.add(roof);
      // 屋顶小老虎窗
      for (const dir of [1, -1]) {
        const dm = std('#ffd489', { emissive: '#ffbf5a', emissiveIntensity: 0.9, roughness: 0.5 });
        const dormer = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.1, 4, 1), copperMat);
        dormer.rotation.y = Math.PI / 4;
        dormer.position.set(0, topY + 1.25, dir * 1.65);
        group.add(dormer);
        addBox(group, 0.56, 0.72, 0.1, dm, 0, topY + 0.82, dir * 1.72);
        addHalo(group, '#ffd489', 2.6, 2.6, 0, topY + 0.9, dir * 1.9, 0.55);
      }
      // 尖顶小天窗与避雷针
      addCyl(group, 0.16, 0.24, 2.6, 6, copperMat, 0, topY + 7.2, 0);
      addSphere(group, 0.34, std('#d9a04c', { emissive: '#ffb347', emissiveIntensity: 1.1, roughness: 0.35, metalness: 0.5 }), 0, topY + 6.9, 0, 6, 5);
      addCyl(group, 0.05, 0.07, 3.2, 5, std('#c9a45a', { roughness: 0.4, metalness: 0.6 }), 0, topY + 9.2, 0);
      addSphere(group, 0.22, basic('#ff6b8e', { toneMapped: false }), 0, topY + 10.9, 0, 6, 5);
      addHalo(group, '#ff5d8a', 9, 9, 0, topY + 10.9, 0, 0.8);
      // 屋顶边缘霓虹
      for (const zz of [tw / 2 + 0.02, -tw / 2 - 0.02]) {
        addBox(group, tw * 0.86, 0.08, 0.08, stripMat, 0, topY + 0.35, zz);
      }
      return group;
    }

    /* ------------------------------------------------------------
     * 6.6 程序化建筑立面贴图
     * map：墙体 + 石缝 + 窗框 + 亮窗
     * emissiveMap：只保留亮窗与橱窗，让泛光更干净
     * ------------------------------------------------------------ */
    function buildFacadeSet(opt) {
      const W = 512;
      const H = 1024;
      const wall = opt.wall;
      const accent = opt.accent || PALETTE.amber;
      const style = opt.style || 'classic';
      const floors = opt.floors || 5;
      const cols = opt.cols || 5;
      const seed = opt.seed || 1;
      const noGround = !!opt.noGround;
      const rng = makeRng(seed);
      const cmap = makeCanvas(W, H);
      const cemi = makeCanvas(W, H);
      const g = cmap.getContext('2d');
      const e = cemi.getContext('2d');

      e.fillStyle = '#000000';
      e.fillRect(0, 0, W, H);

      // 墙体底色
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, shade(wall, -0.22));
      bg.addColorStop(0.28, shade(wall, 0.05));
      bg.addColorStop(0.62, shade(wall, 0.0));
      bg.addColorStop(1, shade(wall, -0.42));
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      // 石缝肌理
      g.strokeStyle = 'rgba(20,12,20,.09)';
      g.lineWidth = 2;
      for (let y = 18; y < H; y += 36) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255,255,255,.045)';
      for (let y = 20; y < H; y += 36) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
      // 两侧压暗
      const sideShade = g.createLinearGradient(0, 0, W, 0);
      sideShade.addColorStop(0, 'rgba(6,6,24,.42)');
      sideShade.addColorStop(0.14, 'rgba(6,6,24,0)');
      sideShade.addColorStop(0.86, 'rgba(6,6,24,0)');
      sideShade.addColorStop(1, 'rgba(6,6,24,.42)');
      g.fillStyle = sideShade;
      g.fillRect(0, 0, W, H);

      const topPad = 44;
      const groundH = noGround ? 0 : Math.round(H * 0.16);
      const groundY = H - groundH;
      const bayW = W / cols;
      const upperTop = topPad + 26;
      const upperBottom = groundY - (noGround ? 28 : 24);
      const floorH = (upperBottom - upperTop) / floors;
      const litWarm = ['#ffd88c', '#ffc978', '#ffe3ad', '#ffbd6a'];
      const litCool = ['#93ebff', '#b8ddff'];
      const arch = style === 'classic' || style === 'dome' || style === 'clock';

      // 窗户
      for (let f = 0; f < floors; f++) {
        const fy = upperTop + f * floorH;
        for (let c = 0; c < cols; c++) {
          const bx = c * bayW;
          const wx = bx + bayW * 0.26;
          const ww = bayW * 0.48;
          const wy = fy + floorH * 0.17;
          const wh = floorH * 0.64;
          const r = arch ? ww * 0.48 : style === 'deco' ? 3 : ww * 0.12;
          const roll = rng();
          let lit = roll < 0.68;
          let cool = roll >= 0.68 && roll < 0.78;
          let col = lit ? litWarm[Math.floor(rng() * litWarm.length)] : cool ? litCool[Math.floor(rng() * litCool.length)] : null;

          // 窗框
          g.fillStyle = shade(wall, 0.27);
          roundRectPath(g, wx - 6, wy - 8, ww + 12, wh + 15, r + 4);
          g.fill();
          g.fillStyle = shade(wall, -0.28);
          roundRectPath(g, wx - 2, wy - 3, ww + 4, wh + 6, r + 2);
          g.fill();
          // 玻璃底色
          if (col) {
            g.fillStyle = col;
            roundRectPath(g, wx, wy, ww, wh, r);
            g.fill();
            const hi = g.createLinearGradient(0, wy, 0, wy + wh);
            hi.addColorStop(0, 'rgba(255,250,230,.45)');
            hi.addColorStop(0.45, 'rgba(255,255,255,.04)');
            hi.addColorStop(1, 'rgba(90,46,36,.2)');
            g.fillStyle = hi;
            roundRectPath(g, wx, wy, ww, wh, r);
            g.fill();
            // emissive
            const eg = e.createLinearGradient(0, wy, 0, wy + wh);
            eg.addColorStop(0, shade(col, 0.28));
            eg.addColorStop(0.55, col);
            eg.addColorStop(1, shade(col, -0.22));
            e.save();
            e.shadowColor = col;
            e.shadowBlur = 9;
            e.fillStyle = eg;
            roundRectPath(e, wx, wy, ww, wh, r);
            e.fill();
            e.restore();
          } else {
            const dg = g.createLinearGradient(0, wy, 0, wy + wh);
            dg.addColorStop(0, '#1d2142');
            dg.addColorStop(1, '#0e1028');
            g.fillStyle = dg;
            roundRectPath(g, wx, wy, ww, wh, r);
            g.fill();
          }
          // 窗格（深色线条）
          const mull = col ? 'rgba(92,46,34,.55)' : 'rgba(120,110,140,.3)';
          const drawMull = (ctx, color, lw) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(wx + ww / 2, wy + (arch ? ww * 0.22 : 2));
            ctx.lineTo(wx + ww / 2, wy + wh - 2);
            ctx.moveTo(wx + 2, wy + wh * 0.46);
            ctx.lineTo(wx + ww - 2, wy + wh * 0.46);
            ctx.stroke();
            ctx.restore();
          };
          drawMull(g, mull, 3);
          if (col) drawMull(e, 'rgba(46,22,28,.48)', 3);
          // 窗台
          g.fillStyle = shade(wall, 0.34);
          g.fillRect(wx - 9, wy + wh + 8, ww + 18, 6);
          g.fillStyle = 'rgba(14,10,20,.32)';
          g.fillRect(wx - 9, wy + wh + 14, ww + 18, 3);
        }
        // 层间线
        if (f > 0) {
          g.fillStyle = 'rgba(18,10,20,.24)';
          g.fillRect(0, fy - 2, W, 4);
        }
      }

      // 壁柱
      for (let c = 0; c <= cols; c++) {
        const px = c * bayW;
        const pg = g.createLinearGradient(px - 7, 0, px + 7, 0);
        pg.addColorStop(0, shade(wall, -0.26));
        pg.addColorStop(0.5, shade(wall, 0.28));
        pg.addColorStop(1, shade(wall, -0.12));
        g.fillStyle = pg;
        g.fillRect(px - 6, topPad + 14, 12, groundY - topPad - 12);
      }

      // 顶部檐口
      g.fillStyle = shade(wall, -0.34);
      g.fillRect(0, 0, W, 12);
      const corn = g.createLinearGradient(0, topPad - 14, 0, topPad + 18);
      corn.addColorStop(0, shade(wall, 0.34));
      corn.addColorStop(0.5, shade(wall, 0.16));
      corn.addColorStop(1, shade(wall, -0.38));
      g.fillStyle = corn;
      g.fillRect(0, topPad - 14, W, 32);
      g.fillStyle = 'rgba(255,228,180,.35)';
      g.fillRect(0, topPad - 14, W, 3);

      // 底层橱窗
      if (!noGround) {
        g.fillStyle = shade(wall, -0.56);
        g.fillRect(0, groundY, W, groundH);
        const shopPalette = opt.shopColor ? [opt.shopColor] : ['#ffd184', '#ffbd69', '#ffe4b2', '#ff9d64', '#8cecff'];
        // 分隔缝
        g.fillStyle = 'rgba(255,255,255,.05)';
        g.fillRect(0, groundY, W, 2);
        for (let c = 0; c < cols; c++) {
          const gx = c * bayW + 9;
          const gw = bayW - 18;
          const gy = groundY + 34;
          const gh = H - gy - 22;
          const scol = opt.shopColor || shopPalette[(c + seed) % shopPalette.length];
          // 橱窗底
          g.fillStyle = '#0d0e24';
          g.fillRect(gx - 3, gy - 3, gw + 6, gh + 6);
          const sg = g.createLinearGradient(0, gy, 0, gy + gh);
          sg.addColorStop(0, shade(scol, 0.35));
          sg.addColorStop(0.5, scol);
          sg.addColorStop(1, shade(scol, -0.36));
          g.fillStyle = sg;
          g.fillRect(gx, gy, gw, gh);
          // 室内货架 / 人影剪影
          g.fillStyle = 'rgba(40,18,42,.34)';
          for (let k = 0; k < 3; k++) {
            g.fillRect(gx + gw * (0.12 + k * 0.3), gy + gh * (0.36 + (k % 2) * 0.2), gw * 0.12, gh * 0.64);
          }
          g.fillStyle = 'rgba(255,250,232,.3)';
          g.fillRect(gx, gy, gw, gh * 0.14);
          // 竖框
          g.fillStyle = shade(wall, -0.52);
          g.fillRect(gx + gw * 0.5 - 3, gy, 6, gh);
          g.fillRect(gx, gy + gh * 0.56, gw, 4);
          // emissive
          const eg = e.createLinearGradient(0, gy, 0, gy + gh);
          eg.addColorStop(0, shade(scol, 0.3));
          eg.addColorStop(0.55, scol);
          eg.addColorStop(1, shade(scol, -0.28));
          e.fillStyle = eg;
          e.fillRect(gx, gy, gw, gh);
          e.fillStyle = 'rgba(8,6,22,.72)';
          e.fillRect(gx + gw * 0.5 - 3, gy, 6, gh);
          for (let k = 0; k < 3; k++) {
            e.fillRect(gx + gw * (0.12 + k * 0.3), gy + gh * (0.36 + (k % 2) * 0.2), gw * 0.12, gh * 0.64);
          }
          // 雨棚
          g.fillStyle = shade(opt.awning || '#1a1c48', 0.05);
          fillRoundRect(g, gx - 5, groundY + 6, gw + 10, 25, 4, shade(opt.awning || '#1a1c48', 0.05));
          g.fillStyle = rgba(accent, 0.85);
          g.fillRect(gx - 5, groundY + 27, gw + 10, 5);
          e.fillStyle = rgba(accent, 0.28);
          e.fillRect(gx - 5, groundY + 27, gw + 10, 4);
        }
        // 底部门槛
        g.fillStyle = '#0b0c20';
        g.fillRect(0, H - 12, W, 12);
      }

      // 地面层泛光在 emissive 上的微弱暖带
      if (!noGround) {
        const baseGlow = e.createLinearGradient(0, groundY, 0, H);
        baseGlow.addColorStop(0, 'rgba(255,180,100,0)');
        baseGlow.addColorStop(1, 'rgba(255,170,90,.08)');
        e.fillStyle = baseGlow;
        e.fillRect(0, groundY, W, groundH);
      }

      const map = new THREE.CanvasTexture(cmap);
      const emissiveMap = new THREE.CanvasTexture(cemi);
      for (const t of [map, emissiveMap]) {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = ANISO;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      return { map, emissiveMap };
    }

    /* ------------------------------------------------------------
     * 6.7 建筑工厂 + 万国建筑清单
     * ------------------------------------------------------------ */
    function buildBuilding(spec) {
      const side = spec.side;
      const width = spec.width;
      const h = spec.h;
      const depth = spec.depth || 9.6;
      const zc = spec.z;
      const wall = spec.wall;
      const accent = spec.accent || PALETTE.amber;
      const seed = spec.seed || 1;

      const floors = spec.floors || Math.max(3, Math.round((h - 4.5) / 3.1));
      const cols = spec.cols || Math.max(4, Math.round(width / 2.6));
      const facade = buildFacadeSet({
        wall, accent, style: spec.style, floors, cols, seed,
        awning: spec.awning, shopColor: spec.shopColor
      });
      const fMat = new THREE.MeshStandardMaterial({
        map: facade.map,
        emissiveMap: facade.emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.25,
        roughness: 0.82,
        metalness: 0.03
      });
      const fac = new THREE.Mesh(new THREE.PlaneGeometry(width, h), fMat);
      fac.position.set(side * (FX - 0.03), SW + h / 2, zc);
      fac.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(fac);

      // 楼体
      addBox(scene, depth, h, width, std(shade(wall, -0.48), { roughness: 0.88 }), side * (FX + depth / 2 + 0.05), SW + h / 2, zc);

      // 朝向镜头的侧立面（复用一张带窗的贴图，用颜色染成不同墙色）
      if (sideSet) {
        const sMat = new THREE.MeshStandardMaterial({
          map: sideSet.map,
          emissiveMap: sideSet.emissiveMap,
          color: new THREE.Color(shade(wall, -0.28)),
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 0.95,
          roughness: 0.86,
          metalness: 0.03
        });
        const sideFace = new THREE.Mesh(new THREE.PlaneGeometry(depth, h), sMat);
        sideFace.position.set(side * (FX + depth / 2 + 0.05), SW + h / 2, zc + width / 2 + 0.035);
        scene.add(sideFace);
      }

      // 檐口、基座、顶部压顶
      const lightStone = std(shade(wall, 0.2), { roughness: 0.76 });
      const darkStone = std(shade(wall, -0.3), { roughness: 0.82 });
      addBox(scene, 0.4, 0.45, width + 0.3, lightStone, side * (FX + 0.02), SW + h - 0.2, zc);
      addBox(scene, 0.32, 0.55, width + 0.22, darkStone, side * (FX + 0.05), SW + 0.275, zc);
      addBox(scene, depth + 0.25, 0.45, width + 0.2, darkStone, side * (FX + depth / 2 + 0.05), SW + h + 0.06, zc);

      // 立面顶部霓虹轮廓线
      const roofNeon = std(accent, { emissive: accent, emissiveIntensity: 1.55, roughness: 0.45, metalness: 0.1 });
      addBox(scene, 0.1, 0.11, width * 0.95, roofNeon, side * (FX - 0.06), SW + h + 0.34, zc);

      const copper = std('#2e8c82', { emissive: '#155f5e', emissiveIntensity: 0.36, roughness: 0.55, metalness: 0.3 });
      const copperLight = std('#48b3a2', { emissive: '#1d7a72', emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.25 });
      const gold = std('#d9a04c', { emissive: '#ffb347', emissiveIntensity: 0.7, roughness: 0.38, metalness: 0.55 });
      const warmWin = basic('#ffd489', { toneMapped: false });
      const topY = SW + h;

      /* ---- 屋顶造型 ---- */
      if (spec.style === 'pyramid') {
        addBox(scene, depth * 0.74, 2.0, width * 0.6, std(shade(wall, -0.24), { roughness: 0.84 }), side * (FX + depth * 0.52), topY + 0.9, zc);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(4.9, 7.6, 4, 1), copper);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(side * (FX + depth * 0.52), topY + 1.8 + 3.8, zc);
        scene.add(roof);
        // 屋脊铜边
        const ridge = new THREE.Mesh(new THREE.ConeGeometry(4.95, 7.65, 4, 1, true), basic('#54c9b5', { wireframe: true, transparent: true, opacity: 0.32, toneMapped: false }));
        ridge.rotation.y = Math.PI / 4;
        ridge.position.copy(roof.position);
        ridge.scale.setScalar(1.012);
        scene.add(ridge);
        // 尖顶与灯
        addCyl(scene, 0.08, 0.2, 2.4, 6, gold, side * (FX + depth * 0.52), topY + 1.8 + 7.6 + 1.0, zc);
        addSphere(scene, 0.28, basic('#bffcf0', { toneMapped: false }), side * (FX + depth * 0.52), topY + 1.8 + 7.6 + 2.3, zc, 6, 5);
        addHalo(scene, '#4dffc3', 7, 7, side * (FX + depth * 0.52), topY + 1.8 + 7.6 + 2.3, zc, 0.7);
        addHalo(scene, '#36d9c2', 20, 16, side * (FX + depth * 0.52), topY + 5.2, zc + 2, 0.2);
        // 老虎窗
        for (const zo of [-width * 0.16, width * 0.16]) {
          addBox(scene, 0.25, 1.35, 1.35, std(shade(wall, -0.1), { roughness: 0.8 }), side * (FX + 1.3), topY + 2.75, zc + zo);
          addBox(scene, 0.1, 0.72, 0.62, warmWin, side * (FX + 1.16), topY + 2.82, zc + zo);
          addHalo(scene, '#ffd489', 2.6, 2.6, side * (FX + 1.05), topY + 2.82, zc + zo, 0.5);
        }
      } else if (spec.style === 'dome') {
        addBox(scene, depth * 0.82, 1.9, width * 0.66, std(shade(wall, -0.16), { roughness: 0.84 }), side * (FX + depth * 0.54), topY + 0.95, zc);
        addCyl(scene, 3.55, 3.75, 2.2, 14, copperLight, side * (FX + depth * 0.54), topY + 1.9 + 1.1, zc);
        // 鼓座小窗
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          addBox(scene, 0.6, 0.95, 0.12, i % 2 ? warmWin : basic('#ffbe6c', { toneMapped: false }), side * (FX + depth * 0.54) + Math.cos(a) * 3.62, topY + 2.85, zc + Math.sin(a) * 3.62);
        }
        const dome = new THREE.Mesh(new THREE.SphereGeometry(3.3, 12, 7, 0, TAU, 0, Math.PI / 2), copper);
        dome.position.set(side * (FX + depth * 0.54), topY + 1.9 + 2.1, zc);
        scene.add(dome);
        // 穹顶肋线
        const ribMat = basic('#6fe3cf', { transparent: true, opacity: 0.35, toneMapped: false });
        for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(3.34, 0.055, 4, 18, Math.PI), ribMat);
          rib.position.copy(dome.position);
          rib.rotation.y = a;
          scene.add(rib);
        }
        addCyl(scene, 0.55, 0.7, 1.1, 8, copperLight, side * (FX + depth * 0.54), topY + 1.9 + 2.1 + 3.25, zc);
        addSphere(scene, 0.32, gold, side * (FX + depth * 0.54), topY + 1.9 + 2.1 + 4.0, zc, 7, 5);
        addHalo(scene, '#ffd27a', 8, 8, side * (FX + depth * 0.54), topY + 7.5, zc, 0.65);
        addHalo(scene, '#45d9c0', 20, 14, side * (FX + depth * 0.54), topY + 5.0, zc + 2, 0.18);

        // 门廊立柱（汇丰银行式）
        const colMat = std(shade(wall, 0.26), { roughness: 0.76 });
        const colZ = [-width * 0.27, -width * 0.09, width * 0.09, width * 0.27];
        for (const cz of colZ) {
          addCyl(scene, 0.3, 0.34, h - 3.4, 8, colMat, side * (FX - 0.24), SW + 0.6 + (h - 3.4) / 2, zc + cz);
          addBox(scene, 0.86, 0.32, 0.86, lightStone, side * (FX - 0.24), SW + 0.4, zc + cz);
          addBox(scene, 0.82, 0.26, 0.82, lightStone, side * (FX - 0.24), SW + h - 2.95, zc + cz);
        }
        addBox(scene, 0.62, 0.55, width * 0.7, lightStone, side * (FX - 0.22), SW + h - 2.42, zc);
        addBox(scene, 0.5, 0.36, width * 0.78, std(shade(wall, 0.12), { roughness: 0.78 }), side * (FX - 0.2), SW + h - 2.05, zc);
      } else if (spec.style === 'stepped' || spec.style === 'deco') {
        const tiers = [
          { wf: 0.74, df: 0.74, hh: 2.9, tone: -0.12 },
          { wf: 0.5, df: 0.6, hh: 2.5, tone: 0.03 },
          { wf: 0.28, df: 0.48, hh: 2.1, tone: -0.08 }
        ];
        let ty = topY + 0.3;
        for (const t of tiers) {
          const tw = width * t.wf;
          const td = depth * t.df;
          const tx = side * (FX + depth * 0.56);
          addBox(scene, td, t.hh, tw, std(shade(wall, t.tone), { roughness: 0.82 }), tx, ty + t.hh / 2, zc);
          addBox(scene, td + 0.24, 0.18, tw + 0.24, lightStone, tx, ty + t.hh + 0.02, zc);
          addBox(scene, td + 0.3, 0.08, tw + 0.3, roofNeon, tx, ty + t.hh + 0.14, zc);
          // 退台发光窗带
          for (let k = -1; k <= 1; k++) {
            addBox(scene, 0.08, t.hh * 0.42, tw * 0.13, k === 0 ? basic(accent, { toneMapped: false }) : warmWin, tx - side * (td / 2 + 0.05), ty + t.hh * 0.55, zc + k * tw * 0.26);
          }
          ty += t.hh + 0.18;
        }
        addCyl(scene, 0.06, 0.22, 4.8, 6, gold, side * (FX + depth * 0.56), ty + 2.2, zc);
        addSphere(scene, 0.3, basic('#ffd27a', { toneMapped: false }), side * (FX + depth * 0.56), ty + 4.7, zc, 6, 5);
        addHalo(scene, accent, 10, 10, side * (FX + depth * 0.56), ty + 4.7, zc, 0.8);
        addHalo(scene, accent, 22, 18, side * (FX + depth * 0.56), topY + 6, zc + 2, 0.16);
      } else if (spec.style === 'clock') {
        // 主楼屋面小阁楼
        addBox(scene, depth * 0.66, 1.5, width * 0.56, std(shade(wall, -0.2), { roughness: 0.84 }), side * (FX + depth * 0.52), topY + 0.75, zc - width * 0.08);
        addBox(scene, depth * 0.67, 0.2, width * 0.57, lightStone, side * (FX + depth * 0.52), topY + 1.5, zc - width * 0.08);
        // 钟楼
        const ct = spec.clockTower || {};
        const tower = createClockTower(wall, accent, ct.height || h + 10.5);
        tower.position.set(side * (FX + 2.9), SW, zc + (ct.zOff || width * 0.2));
        scene.add(tower);
        // 钟楼顶部大光晕
        addHalo(scene, '#ffe2a6', 18, 18, side * (FX + 2.9), SW + (ct.height || h + 10.5) - 4.6, zc + (ct.zOff || width * 0.2) + 4, 0.28);
      } else {
        // classic
        addBox(scene, depth * 0.58, 1.6, width * 0.64, std(shade(wall, -0.18), { roughness: 0.84 }), side * (FX + depth * 0.5), topY + 0.8, zc);
        addBox(scene, depth * 0.6, 0.22, width * 0.66, lightStone, side * (FX + depth * 0.5), topY + 1.62, zc);
        // 屋顶小亭
        addBox(scene, depth * 0.3, 1.6, width * 0.2, std(shade(wall, 0.02), { roughness: 0.82 }), side * (FX + depth * 0.5), topY + 2.5, zc);
        addBox(scene, depth * 0.34, 0.22, width * 0.24, lightStone, side * (FX + depth * 0.5), topY + 3.34, zc);
        addHalo(scene, accent, 14, 10, side * (FX + depth * 0.5), topY + 3.8, zc, 0.18);
        // 中央柱廊
        if (spec.columns) {
          const colMat = std(shade(wall, 0.24), { roughness: 0.78 });
          for (let k = 0; k < 4; k++) {
            const cz = zc + (k - 1.5) * width * 0.12;
            addCyl(scene, 0.26, 0.3, h - 5.8, 8, colMat, side * (FX - 0.22), SW + 0.6 + (h - 5.8) / 2, cz);
          }
          addBox(scene, 0.56, 0.44, width * 0.56, lightStone, side * (FX - 0.2), SW + h - 2.55, zc);
        }
      }

      /* ---- 立面招牌 ---- */
      if (spec.roofSign) {
        const sg = spec.roofSign;
        const sw = sg.width || 9.5;
        const sh = sg.height || 2.6;
        const sign = createRoofSign(Object.assign({}, sg, { width: sw, height: sh }));
        sign.position.set(
          side * (FX + (sg.xOff == null ? 4.2 : sg.xOff)),
          SW + h + (sg.yExtra == null ? 6.5 : sg.yExtra) + sh * 0.5,
          zc + (sg.zOff == null ? 0 : sg.zOff)
        );
        scene.add(sign);
        anim.signFlickers.push({ mat: sign.children[0].material, phase: seed * 0.7 + 1.3, speed: 1 });
      }
      if (spec.blades) {
        spec.blades.forEach((b, i) => {
          const blade = createBladeSign(Object.assign({ side }, b));
          blade.position.set(side * (FX - 1.72), b.y || 11.5, b.z);
          scene.add(blade);
          anim.signFlickers.push({ mat: blade.children[0].material, phase: seed * 0.4 + i * 2.1 + 0.7, speed: 1.25 });
        });
      }
      if (spec.facades) {
        spec.facades.forEach((f, i) => {
          const fs = createFacadeSign(f);
          fs.position.set(side * (FX - 0.16), f.y || 4.95, f.z);
          fs.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          scene.add(fs);
          anim.signFlickers.push({ mat: fs.children[0].material, phase: seed * 0.23 + i * 1.7 + 0.2, speed: 1.1 });
        });
      }
      if (spec.billboard) {
        const bb = createBillboard(Object.assign({ side }, spec.billboard));
        scene.add(bb);
      }
    }

    function buildBuildings() {
      sideSet = buildFacadeSet({ wall: '#cdb59e', accent: PALETTE.amber, style: 'classic', floors: 6, cols: 4, seed: 909, noGround: true });

      const buildings = [
        /* ---------------- 街道左侧（x < 0） ---------------- */
        {
          side: -1, z: 55, width: 24, h: 19, style: 'classic', wall: '#b57556', accent: '#ffbf5a', seed: 11, floors: 4, cols: 8, awning: '#2a1b4b',
          roofSign: { main: '外滩源', sub: 'BUND SOURCE', color: '#ffbf5a', width: 8.8, height: 2.3, yExtra: 4.0, zOff: 6.0 },
          blades: [{ text: '外滩源', sub: 'BUND SOURCE', color: '#45f3ff', z: 62.0, y: 11.4, height: 4.6 }],
          facades: [{ main: 'BUND SOURCE', sub: '外滩源 · 壹号', color: '#ffbf5a', z: 50.0, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        },
        {
          side: -1, z: 27, width: 20, h: 24.5, style: 'pyramid', wall: '#c69862', accent: '#4dffc3', seed: 22, floors: 6, cols: 6, awning: '#1a2556',
          roofSign: { main: '和平饭店', sub: 'PEACE HOTEL', color: '#ffd27a', width: 10.4, height: 2.8, yExtra: 10.4, zOff: 2.2 },
          blades: [{ text: '和平饭店', sub: 'PEACE HOTEL', color: '#45f3ff', z: 33.8, y: 11.6, height: 5.2 }],
          facades: [{ main: 'PEACE HOTEL', sub: '和平饭店 · SINCE 1929', color: '#ffbf5a', z: 24.4, y: 4.95, width: 5.6, height: 1.1, mono: true }]
        },
        {
          side: -1, z: 5, width: 20, h: 21.5, style: 'dome', wall: '#d8b276', accent: '#ffbf5a', seed: 33, floors: 5, cols: 6, awning: '#2a235c',
          roofSign: { main: '汇丰银行', sub: 'HSBC', color: '#ffe0a0', width: 9.2, height: 2.5, yExtra: 9.6, zOff: 1.4 },
          facades: [{ main: 'HSBC', sub: '汇丰银行', color: '#ffbf5a', z: 2.6, y: 4.95, width: 4.8, height: 1.05, mono: true }]
        },
        {
          side: -1, z: -18, width: 20, h: 25.5, style: 'stepped', wall: '#b78b5f', accent: '#4dffc3', seed: 44, floors: 6, cols: 6, awning: '#172a52',
          roofSign: { main: '中国银行', sub: 'BANK OF CHINA', color: '#4dffc3', width: 9.6, height: 2.6, yExtra: 8.2, zOff: 0.8 },
          blades: [{ text: '中国银行', sub: 'BANK OF CHINA', color: '#4dffc3', z: -9.4, y: 11.8, height: 5.2 }],
          facades: [{ main: 'BANK OF CHINA', sub: '中国银行', color: '#4dffc3', z: -20.4, y: 4.95, width: 5.6, height: 1.06, mono: true }]
        },
        {
          side: -1, z: -41, width: 18, h: 19.5, style: 'classic', wall: '#c98d68', accent: '#ffbf5a', seed: 55, floors: 4, cols: 6, awning: '#2b1c4c',
          roofSign: { main: '百老汇', sub: 'BROADWAY', color: '#ffbf5a', width: 8.2, height: 2.4, yExtra: 3.9, zOff: 1.6 },
          blades: [{ text: '百老汇', sub: 'BROADWAY', color: '#ff5da8', z: -34.4, y: 11.2, height: 4.8 }],
          facades: [{ main: 'BROADWAY', sub: '百老汇 · 1934', color: '#ffbf5a', z: -43.0, y: 4.9, width: 5.2, height: 1.02, mono: true }]
        },
        {
          side: -1, z: -61, width: 20, h: 24.5, style: 'stepped', wall: '#a98a74', accent: '#ff3d9a', seed: 66, floors: 6, cols: 6, awning: '#29164b',
          roofSign: { main: '夜上海', sub: 'NIGHT SHANGHAI', color: '#ff5da8', width: 8.8, height: 2.6, yExtra: 9.8, zOff: 1.6 },
          blades: [{ text: '夜上海', sub: 'NIGHT SHANGHAI', color: '#ff5da8', z: -53.4, y: 11.7, height: 5.0 }],
          facades: [{ main: 'NIGHT SHANGHAI', sub: '夜上海 · 霓虹酒吧', color: '#ff5da8', z: -62.2, y: 4.95, width: 5.8, height: 1.06, mono: true }]
        },
        {
          side: -1, z: -84, width: 22, h: 20.5, style: 'classic', wall: '#b98f5d', accent: '#ffbf5a', seed: 77, floors: 5, cols: 7, awning: '#1a2a50', columns: false,
          roofSign: { main: '外滩十八号', sub: 'BUND 18', color: '#ffbf5a', width: 9.4, height: 2.5, yExtra: 4.1, zOff: 1.8 },
          blades: [{ text: '外滩十八号', sub: 'BUND 18', color: '#ffbf5a', z: -75.4, y: 11.4, height: 5.4, width: 1.2 }],
          facades: [{ main: 'BUND 18', sub: '外滩十八号 · ART SPACE', color: '#ffbf5a', z: -86.0, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        },
        {
          side: -1, z: -108, width: 22, h: 26.5, style: 'pyramid', wall: '#b18c62', accent: '#45f3ff', seed: 88, floors: 7, cols: 7, awning: '#152a4a',
          roofSign: { main: '上海大厦', sub: 'BROADWAY MANSIONS', color: '#6ff2ff', width: 10.0, height: 2.6, yExtra: 10.3, zOff: 2.0 },
          blades: [{ text: '上海大厦', sub: 'BROADWAY', color: '#45f3ff', z: -99.6, y: 12.2, height: 5.2 }],
          facades: [{ main: 'BROADWAY', sub: '上海大厦', color: '#45f3ff', z: -108.6, y: 4.95, width: 5.0, height: 1.02, mono: true }]
        },
        {
          side: -1, z: -134, width: 24, h: 21.5, style: 'classic', wall: '#c39a6b', accent: '#ff5da8', seed: 99, floors: 5, cols: 8, awning: '#1f1b52',
          roofSign: { main: '黄浦江', sub: 'HUANGPU RIVER', color: '#ff6db8', width: 8.6, height: 2.5, yExtra: 4.0, zOff: 2.0 },
          blades: [{ text: '黄浦江', sub: 'HUANGPU', color: '#ff6db8', z: -125.4, y: 11.4, height: 4.8 }],
          facades: [{ main: 'HUANGPU', sub: '黄浦江 · 游船码头', color: '#ff6db8', z: -136.0, y: 4.9, width: 5.4, height: 1.02, mono: true }]
        },

        /* ---------------- 街道右侧（x > 0） ---------------- */
        {
          side: 1, z: 55, width: 24, h: 22.5, style: 'classic', wall: '#bd8b5f', accent: '#ff3d9a', seed: 111, floors: 5, cols: 8, awning: '#2a1a4d',
          roofSign: { main: '南京东路', sub: 'NANJING RD E', color: '#ff5da8', width: 9.6, height: 2.6, yExtra: 4.0, zOff: 5.6 },
          blades: [{ text: '南京东路', sub: 'NANJING RD E', color: '#45f3ff', z: 61.2, y: 11.5, height: 5.2 }],
          facades: [{ main: 'NANJING RD E', sub: '南京东路 · 步行街', color: '#ff5da8', z: 52.0, y: 4.95, width: 5.8, height: 1.06, mono: true }]
        },
        {
          side: 1, z: 28, width: 22, h: 25, style: 'deco', wall: '#c99c66', accent: '#ff3d9a', seed: 122, floors: 6, cols: 7, awning: '#2b174f', shopColor: '#ffd184',
          roofSign: { main: '永安百货', sub: 'WING ON', color: '#ffbf5a', width: 9.6, height: 2.6, yExtra: 9.8, zOff: -0.4 },
          blades: [{ text: '永安百货', sub: 'WING ON', color: '#ff5da8', z: 23.0, y: 11.7, height: 5.2 }],
          facades: [{ main: 'CAFE', sub: '咖啡 · 夜宵', color: '#45f3ff', z: 21.2, y: 4.95, width: 4.4, height: 1.05, mono: true }],
          billboard: { x: FX + 0.25, y: 10.35, z: 39.3, w: 6.6, h: 8.8, phase: 0.4 }
        },
        {
          side: 1, z: 2, width: 22, h: 24, style: 'clock', wall: '#d2ab73', accent: '#ffd27a', seed: 133, floors: 6, cols: 7, awning: '#1c2258',
          clockTower: { zOff: 5.0, height: 34.5 },
          blades: [{ text: '海关大楼', sub: 'CUSTOMS HOUSE', color: '#45f3ff', z: 11.4, y: 12.0, height: 5.4 }],
          facades: [{ main: 'CUSTOMS HOUSE', sub: '海关大楼 · 1927', color: '#ffe0a0', z: 3.2, y: 4.95, width: 5.8, height: 1.06, mono: true }]
        },
        {
          side: 1, z: -23, width: 18, h: 19.5, style: 'classic', wall: '#c39162', accent: '#ffbf5a', seed: 144, floors: 4, cols: 6, awning: '#242050',
          roofSign: { main: '罗斯福公馆', sub: 'ROOSEVELT', color: '#ffbf5a', width: 8.8, height: 2.4, yExtra: 3.9, zOff: 1.2 },
          blades: [{ text: '咖啡', sub: 'CAFE', color: '#45f3ff', z: -15.8, y: 11.0, height: 3.6, width: 1.45 }],
          facades: [{ main: 'CAFE 咖啡', sub: '露台 · 爵士 · 夜景', color: '#45f3ff', z: -21.6, y: 4.95, width: 5.0, height: 1.05 }]
        },
        {
          side: 1, z: -44, width: 20, h: 25, style: 'deco', wall: '#a78966', accent: '#ff3d9a', seed: 155, floors: 6, cols: 6, awning: '#2a174d',
          roofSign: { main: '上海', sub: 'SHANGHAI', color: '#ff5da8', width: 7.2, height: 2.8, yExtra: 9.8, zOff: 1.4 },
          blades: [{ text: '霓虹', sub: 'NEON', color: '#45f3ff', z: -36.2, y: 11.9, height: 3.8, width: 1.45 }],
          facades: [{ main: 'NEON NIGHT', sub: '霓虹夜行 · BAR', color: '#ff5da8', z: -44.4, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        },
        {
          side: 1, z: -66, width: 20, h: 19.5, style: 'classic', wall: '#b6795e', accent: '#ff5a4f', seed: 166, floors: 4, cols: 6, awning: '#2c1a4b',
          roofSign: { main: '百乐门', sub: 'PARAMOUNT', color: '#ff6a5a', width: 8.8, height: 2.4, yExtra: 3.9, zOff: 1.3 },
          blades: [{ text: '酒吧', sub: 'BAR', color: '#ff6a5a', z: -58.4, y: 11.0, height: 3.6, width: 1.5 }],
          facades: [{ main: 'PARAMOUNT', sub: '百乐门 · JAZZ CLUB', color: '#ff6a5a', z: -66.0, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        },
        {
          side: 1, z: -88, width: 20, h: 26, style: 'stepped', wall: '#b18c62', accent: '#4dffc3', seed: 177, floors: 6, cols: 6, awning: '#162c4c',
          roofSign: { main: '外滩', sub: 'THE BUND', color: '#4dffc3', width: 7.6, height: 2.5, yExtra: 9.8, zOff: 1.3 },
          blades: [{ text: '外滩', sub: 'THE BUND', color: '#4dffc3', z: -79.6, y: 12.0, height: 4.0, width: 1.55 }],
          facades: [{ main: 'THE BUND', sub: '外滩 · 城市阳台', color: '#4dffc3', z: -88.6, y: 4.95, width: 5.2, height: 1.05, mono: true }]
        },
        {
          side: 1, z: -111, width: 22, h: 21, style: 'classic', wall: '#c39a6b', accent: '#ffbf5a', seed: 188, floors: 5, cols: 7, awning: '#1a2452',
          roofSign: { main: '黄浦江畔', sub: 'RIVERSIDE', color: '#ffbf5a', width: 8.8, height: 2.4, yExtra: 4.0, zOff: 1.6 },
          blades: [{ text: '江风', sub: 'RIVER BREEZE', color: '#45f3ff', z: -102.4, y: 11.2, height: 3.6, width: 1.5 }],
          facades: [{ main: 'RIVERSIDE', sub: '黄浦江畔 · 观景台', color: '#ffbf5a', z: -111.4, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        },
        {
          side: 1, z: -136, width: 24, h: 25, style: 'deco', wall: '#606a9e', accent: '#45f3ff', seed: 199, floors: 6, cols: 8, awning: '#142347', shopColor: '#8cecff',
          roofSign: { main: '陆家嘴', sub: 'LUJIAZUI', color: '#6ff2ff', width: 9.2, height: 2.6, yExtra: 9.8, zOff: 1.8 },
          blades: [{ text: '陆家嘴', sub: 'LUJIAZUI', color: '#45f3ff', z: -127.6, y: 12.0, height: 4.8 }],
          facades: [{ main: 'LUJIAZUI', sub: '陆家嘴 · 天际线', color: '#6ff2ff', z: -136.0, y: 4.95, width: 5.4, height: 1.05, mono: true }]
        }
      ];

      for (const spec of buildings) buildBuilding(spec);

      // 楼与楼之间的小巷：补一段带灯窗的院墙，避免侧看时出现纯黑空洞
      for (const side of [-1, 1]) {
        const list = buildings.filter((b) => b.side === side).sort((a, b) => a.z - b.z);
        for (let i = 0; i < list.length - 1; i++) {
          const a = list[i];
          const b = list[i + 1];
          const zLow = a.z + a.width / 2;
          const zHigh = b.z - b.width / 2;
          const gap = zHigh - zLow;
          if (gap < 0.4) continue;
          const zMid = (zLow + zHigh) / 2;
          const wallH = Math.min(10.5, Math.min(a.h, b.h) * 0.46 + 1.6);
          const wallMat = std(shade(a.wall, -0.42), { roughness: 0.9, metalness: 0.04 });
          // 院墙略微退后，保留一点巷道纵深
          addBox(scene, 0.9, wallH, gap + 0.3, wallMat, side * (FX + 0.5), SW + wallH / 2, zMid);
          addBox(scene, 1.05, 0.24, gap + 0.42, std(shade(a.wall, -0.36), { roughness: 0.86 }), side * (FX + 0.5), SW + wallH + 0.1, zMid);
          // 巷口小窗与暖灯
          const nWin = Math.max(1, Math.round(gap / 1.8));
          for (let k = 0; k < nWin; k++) {
            const wz = lerp(zLow + 0.65, zHigh - 0.65, (k + 0.5) / nWin);
            addBox(scene, 0.06, 1.5, Math.min(0.95, gap / (nWin + 0.6)), k % 2 ? basic('#ffbe6c', { toneMapped: false }) : basic('#ffd489', { toneMapped: false }), side * (FX + 0.04), SW + 4.7, wz);
          }
          // 巷口垂挂的一盏小灯
          addSphere(scene, 0.14, basic('#ffd27a', { toneMapped: false }), side * (FX - 0.35), SW + wallH - 0.55, zMid, 5, 4);
          addHalo(scene, '#ffbf5a', 2.8, 2.8, side * (FX - 0.4), SW + wallH - 0.5, zMid, 0.55);
        }
      }
    }

    /* ------------------------------------------------------------
     * 6.8 玉兰路灯 / 低多边形行道树 / 灯串与电线 / 滨江装置
     * ------------------------------------------------------------ */
    const lampGlobeGeo = new THREE.SphereGeometry(0.25, 8, 6);
    const lampGlobeMat = basic('#fff2d2', { toneMapped: false });

    function makeMagnoliaLamp(x, z, scale) {
      const sc = scale || 1;
      const group = new THREE.Group();
      group.position.set(x, SW, z);
      const poleMat = std('#181a34', { roughness: 0.42, metalness: 0.55 });
      const baseMat = std('#282c50', { roughness: 0.5, metalness: 0.45 });
      addCyl(group, 0.062, 0.11, 6.5, 6, poleMat, 0, 3.25, 0);
      addCyl(group, 0.2, 0.27, 0.55, 6, baseMat, 0, 0.275, 0);
      addCyl(group, 0.26, 0.2, 0.16, 6, baseMat, 0, 0.62, 0);
      addCyl(group, 0.14, 0.1, 0.3, 6, baseMat, 0, 6.42, 0);
      addCyl(group, 0.035, 0.05, 1.4, 5, poleMat, 0, 7.05, 0);
      // 五朵玉兰灯
      const heads = [[0, 0.58, 0, 0.31], [-0.6, 0.28, 0.06, 0.26], [0.6, 0.28, -0.06, 0.26], [-0.3, 0.0, 0.34, 0.24], [0.3, 0.0, -0.34, 0.24]];
      for (const [hx, hy, hz, hr] of heads) {
        const g = new THREE.Mesh(lampGlobeGeo, lampGlobeMat);
        g.position.set(hx, 6.62 + hy, hz);
        g.scale.setScalar(hr / 0.25);
        group.add(g);
        addStrut(group, 0, 6.52, 0, hx, 6.55 + hy, hz, 0.045, poleMat, 5);
      }
      const halo = addHalo(group, '#ffd696', 6.6 * sc, 6.6 * sc, 0, 7.0, 0, 0.52);
      anim.lampHalos.push({ mat: halo.material, phase: (Math.abs(x) * 0.37 + Math.abs(z) * 0.21) % TAU, base: 0.52, amp: 0.12 });
      addHalo(group, '#ffbf70', 2.2 * sc, 2.2 * sc, 0, 6.65, 0, 0.5);
      // 地面光斑
      addWetPlane(group, 3.8, 3.8, '#ffbf70', 0.12, 0, 0.022, 0);
      return group;
    }

    function buildStreetLamps() {
      const leftZ = [36, 12, -12, -36, -60, -84, -108, -132];
      const rightZ = [24, 0, -24, -48, -72, -96, -120, -144];
      for (const z of leftZ) scene.add(makeMagnoliaLamp(-8.15, z, 1));
      for (const z of rightZ) scene.add(makeMagnoliaLamp(8.15, z, 1));
    }

    function buildTrees() {
      const trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 4.3, 6);
      const trunkMat = std('#4a3434', { roughness: 0.9, metalness: 0.02 });
      const canopyGeo = new THREE.IcosahedronGeometry(1, 0);
      const canopyMats = [
        std('#103c3e', { roughness: 0.9, metalness: 0.02 }),
        std('#15534d', { roughness: 0.9, metalness: 0.02 }),
        std('#1f6f5e', { roughness: 0.88, metalness: 0.02 })
      ];
      const bulbGeo = new THREE.SphereGeometry(0.07, 5, 4);
      const bulbMats = [basic('#ffd27a', { toneMapped: false }), basic('#6ff2ff', { toneMapped: false }), basic('#ff6db8', { toneMapped: false }), basic('#fff4e2', { toneMapped: false })];
      const trees = [
        [-9.65, 32, 1.0, 3], [9.65, 17, 1.05, 5], [-9.65, -3, 0.95, 7], [9.65, -21, 1.05, 9],
        [-9.65, -43, 1.0, 11], [9.65, -62, 1.0, 13], [-9.65, -82, 1.05, 15], [9.65, -104, 1.0, 17],
        [-9.6, -126, 0.95, 19], [34, -163, 1.05, 21], [-33, -163, 1.0, 23], [-25, -158.5, 0.95, 25], [37, -158.5, 1.0, 27]
      ];
      for (const [x, z, sc, seed] of trees) {
        const rng = makeRng(seed * 97 + 13);
        const group = new THREE.Group();
        group.position.set(x, SW, z);
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 2.15;
        trunk.scale.set(sc, sc, sc);
        group.add(trunk);
        const blobs = [
          [0, 5.9, 0, 1.72, 1.38, 1.6, 0],
          [-1.02, 5.25, 0.34, 1.24, 1.12, 1.28, 1],
          [0.96, 5.18, -0.32, 1.2, 1.06, 1.24, 1],
          [0.16, 6.85, 0.12, 1.08, 0.92, 1.05, 2],
          [-0.34, 5.1, -0.7, 1.0, 0.9, 1.0, 2]
        ];
        for (const [bx, by, bz, sx, sy, sz, mi] of blobs) {
          const m = new THREE.Mesh(canopyGeo, canopyMats[mi]);
          m.position.set(bx * sc, by * sc, bz * sc);
          m.scale.set(sx * sc, sy * sc, sz * sc);
          m.rotation.set(rng() * 2, rng() * 3, rng() * 2);
          group.add(m);
        }
        // 树上的小彩灯
        for (let i = 0; i < 7; i++) {
          const a = rng() * TAU;
          const rr = 0.5 + rng() * 1.1;
          const b = new THREE.Mesh(bulbGeo, bulbMats[Math.floor(rng() * bulbMats.length)]);
          b.position.set(Math.cos(a) * rr * sc, (5.4 + rng() * 1.5) * sc, Math.sin(a) * rr * sc);
          group.add(b);
        }
        scene.add(group);
      }
    }

    function buildWires() {
      const lineVerts = [];
      const pushSeg = (a, b) => lineVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const bulbPositions = [];
      const bulbColors = [];
      const paletteBulbs = ['#ffd27a', '#ffd27a', '#ff6db8', '#6ff2ff', '#fff2d2', '#ffbf5a'];

      // 横跨街道的暖灯串
      const garlandZ = [21, 7, -7, -21, -35, -49, -63, -77, -91, -105, -119, -133];
      for (let gi = 0; gi < garlandZ.length; gi++) {
        const z = garlandZ[gi];
        const ax = -(FX - 0.2), bx = FX - 0.2;
        const ay = 8.25 + (gi % 2) * 0.25;
        const by = ay;
        const cy = 6.92 + (gi % 3) * 0.12;
        const N = 16;
        let prev = null;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const u = 1 - t;
          const p = new THREE.Vector3(
            u * u * ax + 2 * u * t * 0 + t * t * bx,
            u * u * ay + 2 * u * t * cy + t * t * by,
            z
          );
          if (prev) pushSeg(prev, p);
          prev = p;
          if (i > 0 && i < N && i % 1 === 0) {
            const off = 9;
            for (let k = 0; k < 1; k++) {
              // 每隔一个采样点挂一颗灯，位置稍微下垂
            }
            if (i % 2 === 1) {
              bulbPositions.push(p.x, p.y - 0.14, p.z);
              const c = new THREE.Color(paletteBulbs[(i + gi) % paletteBulbs.length]);
              bulbColors.push(c.r, c.g, c.b);
            }
          }
        }
      }

      // 左侧木电线杆与纵向电线
      const wirePoleMat = std('#181a32', { roughness: 0.6, metalness: 0.35 });
      const poleZ = [34, -10, -54, -98];
      const topY = 9.8;
      const poleX = -9.95;
      for (const pz of poleZ) {
        addCyl(scene, 0.1, 0.16, topY - SW, 6, wirePoleMat, poleX, SW + (topY - SW) / 2, pz);
        addBox(scene, 2.5, 0.12, 0.14, wirePoleMat, poleX, topY - 0.25, pz);
        addBox(scene, 1.9, 0.1, 0.12, wirePoleMat, poleX, topY - 0.95, pz);
        for (const ox of [-1.1, -0.35, 0.35, 1.1]) {
          addCyl(scene, 0.06, 0.08, 0.2, 5, std('#8f97c8', { roughness: 0.4, metalness: 0.3 }), poleX + ox, topY - 0.1, pz);
        }
      }
      for (let pi = 0; pi < poleZ.length - 1; pi++) {
        for (let w = 0; w < 4; w++) {
          const ox = [-1.1, -0.35, 0.35, 1.1][w];
          const zA = poleZ[pi + 1];
          const zB = poleZ[pi];
          const yA = topY - 0.04 - (w % 2) * 0.65;
          const yB = topY - 0.04 - (w % 2) * 0.65;
          let prev = null;
          const M = 10;
          for (let i = 0; i <= M; i++) {
            const t = i / M;
            const p = new THREE.Vector3(poleX + ox, lerp(yA, yB, t) - Math.sin(Math.PI * t) * 0.9, lerp(zA, zB, t));
            if (prev) pushSeg(prev, p);
            prev = p;
          }
        }
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
      const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: '#080a20', transparent: true, opacity: 0.9, fog: false }));
      scene.add(lines);

      // 灯泡（实例化）
      const bulbGeo = new THREE.SphereGeometry(0.095, 6, 5);
      const bulbMat = basic('#ffffff', { toneMapped: false });
      const count = bulbPositions.length / 3;
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
      for (let i = 0; i < count; i++) {
        tmpObj.position.set(bulbPositions[i * 3], bulbPositions[i * 3 + 1], bulbPositions[i * 3 + 2]);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.setScalar(1);
        tmpObj.updateMatrix();
        bulbs.setMatrixAt(i, tmpObj.matrix);
        bulbs.setColorAt(i, new THREE.Color(bulbColors[i * 3], bulbColors[i * 3 + 1], bulbColors[i * 3 + 2]));
      }
      bulbs.instanceMatrix.needsUpdate = true;
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      scene.add(bulbs);

      // 灯串两端的小挂点
      for (const z of garlandZ) {
        for (const side of [-1, 1]) {
          addSphere(scene, 0.09, basic('#ffd27a', { toneMapped: false }), side * (FX - 0.25), 8.25, z, 5, 4);
        }
      }
    }

    function buildPromenade() {
      // 滨江玉兰灯（避开「外滩」「I ♥ SH」两块霓虹字，保证正面可读）
      for (const x of [-25.5, -9.0, 6.8, 30.5]) {
        const lp = makeMagnoliaLamp(x, -160.5, 1.05);
        scene.add(lp);
      }
      // 「I ♥ SH」打卡霓虹
      const signA = createRoofSign({ main: 'I ♥ SH', sub: '外滩 · THE BUND', color: '#ff6db8', width: 12, height: 4.2, mono: true });
      signA.position.set(17, 4.9, -168.6);
      scene.add(signA);
      const baseMat = std('#1a1e44', { roughness: 0.55, metalness: 0.45 });
      addBox(scene, 13.5, 0.34, 0.7, baseMat, 17, 0.4, -168.7);
      addBox(scene, 0.16, 2.7, 0.18, baseMat, 11.2, 1.7, -168.7);
      addBox(scene, 0.16, 2.7, 0.18, baseMat, 22.8, 1.7, -168.7);

      const signB = createRoofSign({ main: '外滩', sub: 'THE BUND · SHANGHAI', color: '#6ff2ff', width: 8.6, height: 3.3 });
      signB.position.set(-15.5, 4.2, -168.6);
      scene.add(signB);
      addBox(scene, 8.8, 0.3, 0.6, baseMat, -15.5, 0.38, -168.7);
      addBox(scene, 0.14, 2.2, 0.16, baseMat, -19.0, 1.5, -168.7);
      addBox(scene, 0.14, 2.2, 0.16, baseMat, -12.0, 1.5, -168.7);

      // 低矮花坛 / 长椅
      const planterMat = std('#1d2148', { roughness: 0.7, metalness: 0.15 });
      const hedgeMat = std('#175348', { roughness: 0.92 });
      for (const [px, pz, pw] of [[-9.5, -154, 3.6], [9.5, -154, 3.6], [-21, -171, 4.2], [29, -171, 4.2]]) {
        addBox(scene, pw, 0.55, 1.15, planterMat, px, SW + 0.275, pz);
        for (let k = 0; k < 3; k++) {
          const h = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), hedgeMat);
          h.position.set(px + (k - 1) * pw * 0.3, SW + 0.9, pz + (k % 2 ? 0.12 : -0.1));
          h.scale.set(1.15, 0.82, 1.0);
          h.rotation.y = k * 1.3;
          scene.add(h);
        }
      }
    }

    /* ------------------------------------------------------------
     * 6.9 车辆：双层观光巴士 + 四辆低多边形出租车
     * ------------------------------------------------------------ */
    function buildBusTextures() {
      const side = makeTex(1024, 512, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#ff8c64');
        bg.addColorStop(0.42, '#ff6c54');
        bg.addColorStop(1, '#b73a48');
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        // 车顶与腰线
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 0, w, 30);
        g.fillStyle = 'rgba(62,20,44,.32)';
        g.fillRect(0, 30, w, 5);
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 184, w, 36);
        g.fillStyle = 'rgba(62,20,44,.3)';
        g.fillRect(0, 220, w, 5);
        // 腰线文字
        g.fillStyle = '#61203a';
        g.font = `900 24px ${FONT_CN}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SHANGHAI NIGHT LINE  ·  外滩夜线', w * 0.44, 203);
        g.fillStyle = '#ffe4b4';
        g.beginPath();
        g.arc(w - 64, 202, 20, 0, TAU);
        g.fill();
        g.fillStyle = '#b73a48';
        g.font = `900 22px ${FONT_DISPLAY}`;
        g.fillText('N11', w - 64, 203);
        // 裙边
        g.fillStyle = 'rgba(64,18,44,.55)';
        g.fillRect(0, 446, w, 66);
        g.fillStyle = 'rgba(69,243,255,.62)';
        g.fillRect(0, 444, w, 3);
        g.fillStyle = 'rgba(255,93,168,.5)';
        g.fillRect(0, 448, w, 2);

        // 侧窗
        const bays = 5;
        const margin = 34;
        const gap = 18;
        const bw = (w - margin * 2 - gap * (bays - 1)) / bays;
        for (let i = 0; i < bays; i++) {
          const x = margin + i * (bw + gap);
          for (let row = 0; row < 2; row++) {
            const yy = row === 0 ? 54 : 244;
            const hh = row === 0 ? 112 : 92;
            fillRoundRect(g, x, yy, bw, hh, 16, '#221236');
            const wg = g.createLinearGradient(0, yy, 0, yy + hh);
            wg.addColorStop(0, '#ffeab0');
            wg.addColorStop(0.55, '#ffc66f');
            wg.addColorStop(1, '#ff9456');
            fillRoundRect(g, x + 5, yy + 5, bw - 10, hh - 10, 12, wg);
            // 乘客剪影
            g.fillStyle = 'rgba(45,20,52,.74)';
            const n = row === 0 ? 2 : 1;
            for (let k = 0; k < n; k++) {
              const hx = x + bw * (n === 2 ? (k === 0 ? 0.34 : 0.68) : 0.52);
              const hy = yy + hh * 0.56 - (k % 2) * 6;
              g.beginPath();
              g.arc(hx, hy, row === 0 ? 13 : 12, 0, TAU);
              g.fill();
              fillRoundRect(g, hx - 15, hy + 10, 30, hh * 0.44, 9, 'rgba(45,20,52,.74)');
            }
            // 玻璃反光
            fillPoly(g, [[x + 14, yy + hh - 10], [x + 38, yy + hh - 10], [x + 72, yy + 10], [x + 50, yy + 10]], 'rgba(215,247,255,.25)');
            fillRoundRect(g, x, yy, bw, hh, 16, null, 'rgba(255,233,190,.72)', 3.5);
            // 窗楣灯带
            if (row === 0) {
              g.fillStyle = 'rgba(255,244,214,.35)';
              g.fillRect(x + 10, yy + 3, bw - 20, 3);
            }
          }
        }
        // 前门（车头在右端）
        g.save();
        g.strokeStyle = 'rgba(255,228,180,.82)';
        g.lineWidth = 4;
        fillRoundRect(g, w - 148, 240, 108, 186, 12, 'rgba(40,16,42,.28)', 'rgba(255,228,180,.82)', 4);
        g.beginPath();
        g.moveTo(w - 94, 244);
        g.lineTo(w - 94, 422);
        g.stroke();
        g.fillStyle = 'rgba(215,247,255,.2)';
        g.fillRect(w - 138, 250, 28, 166);
        g.restore();
        // 底部通风口
        g.fillStyle = 'rgba(65,18,42,.55)';
        for (let i = 0; i < 5; i++) fillRoundRect(g, 60, 466 + i * 8, 180, 4, 2, 'rgba(65,18,42,.5)');
      });

      const rear = makeTex(512, 768, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#ff9a6d');
        bg.addColorStop(0.34, '#ff7659');
        bg.addColorStop(0.72, '#df4c4b');
        bg.addColorStop(1, '#b23847');
        roundRectPath(g, 0, 0, w, h, 26);
        g.fillStyle = bg;
        g.fill();
        g.save();
        roundRectPath(g, 0, 0, w, h, 26);
        g.clip();
        // 车顶奶油色
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 0, w, 42);
        g.fillStyle = 'rgba(62,20,44,.32)';
        g.fillRect(0, 42, w, 6);
        // 高位刹车灯
        g.save();
        g.shadowColor = '#ff4055';
        g.shadowBlur = 18;
        fillRoundRect(g, 206, 56, 100, 11, 5, '#ff4055');
        g.restore();

        // 上层观景窗
        fillRoundRect(g, 34, 82, 444, 214, 26, '#211235');
        g.save();
        roundRectPath(g, 40, 88, 432, 202, 20);
        g.clip();
        const wg = g.createLinearGradient(0, 88, 0, 290);
        wg.addColorStop(0, '#ffeaae');
        wg.addColorStop(0.55, '#ffc36e');
        wg.addColorStop(1, '#ff9255');
        g.fillStyle = wg;
        g.fillRect(40, 88, 432, 202);
        g.fillStyle = 'rgba(46,20,52,.76)';
        for (const [hx, hy, r] of [[94, 212, 22], [162, 220, 20], [234, 208, 23], [312, 219, 20], [382, 211, 22]]) {
          g.beginPath();
          g.arc(hx, hy, r, 0, TAU);
          g.fill();
          fillRoundRect(g, hx - 25, hy + 16, 50, 60, 16, 'rgba(46,20,52,.76)');
        }
        fillPoly(g, [[40, 290], [122, 290], [212, 88], [148, 88]], 'rgba(215,247,255,.24)');
        fillPoly(g, [[268, 290], [302, 290], [386, 88], [356, 88]], 'rgba(215,247,255,.13)');
        g.fillStyle = 'rgba(118,34,58,.74)';
        for (let i = 1; i < 4; i++) g.fillRect(40 + i * 108 - 4, 88, 8, 202);
        g.restore();
        fillRoundRect(g, 40, 88, 432, 202, 20, null, 'rgba(255,233,190,.7)', 4);

        // 线路 LED 屏
        g.save();
        fillRoundRect(g, 44, 312, 424, 62, 14, '#0d0b26', 'rgba(255,191,90,.55)', 3);
        g.font = `700 31px ${FONT_MONO}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowColor = '#ffb347';
        g.shadowBlur = 16;
        g.fillStyle = '#ffd27a';
        g.fillText('N11  外滩夜线  NIGHT LINE', w / 2, 344);
        g.restore();

        // 腰线
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 390, w, 44);
        g.fillStyle = 'rgba(62,20,44,.3)';
        g.fillRect(0, 434, w, 6);
        g.fillStyle = '#ad3b48';
        g.beginPath();
        g.arc(64, 412, 16, 0, TAU);
        g.fill();
        g.fillStyle = '#ffe4b4';
        g.font = `900 18px ${FONT_DISPLAY}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('B', 64, 413);
        g.fillStyle = '#66223a';
        g.font = `800 22px ${FONT_DISPLAY}`;
        spacedText(g, 'THE BUND · NIGHT LINE', w * 0.54, 412, 3.4, 'center');

        // 下层后窗
        fillRoundRect(g, 42, 456, 428, 118, 20, '#211235');
        g.save();
        roundRectPath(g, 48, 462, 416, 106, 16);
        g.clip();
        const lg = g.createLinearGradient(0, 462, 0, 568);
        lg.addColorStop(0, '#ffd99a');
        lg.addColorStop(1, '#ff9357');
        g.fillStyle = lg;
        g.fillRect(48, 462, 416, 106);
        g.fillStyle = 'rgba(46,20,52,.72)';
        for (const hx of [106, 196, 322]) {
          g.beginPath();
          g.arc(hx, 522, 17, 0, TAU);
          g.fill();
          fillRoundRect(g, hx - 20, 534, 40, 42, 12, 'rgba(46,20,52,.72)');
        }
        fillPoly(g, [[244, 568], [284, 568], [338, 462], [300, 462]], 'rgba(215,247,255,.18)');
        g.restore();
        fillRoundRect(g, 48, 462, 416, 106, 16, null, 'rgba(255,233,190,.6)', 3.5);

        // 尾灯
        for (const sx of [22, 438]) {
          g.save();
          g.shadowColor = '#ff3145';
          g.shadowBlur = 26;
          const tg = g.createLinearGradient(0, 468, 0, 622);
          tg.addColorStop(0, '#ff6a72');
          tg.addColorStop(0.45, '#ff2d42');
          tg.addColorStop(1, '#c3122f');
          fillRoundRect(g, sx, 472, 52, 148, 16, tg, 'rgba(255,200,188,.78)', 3);
          g.shadowBlur = 0;
          fillRoundRect(g, sx + 12, 482, 28, 44, 10, 'rgba(255,196,188,.85)');
          for (let i = 0; i < 4; i++) fillRoundRect(g, sx + 11, 544 + i * 15, 30, 7, 3.5, 'rgba(255,222,190,.82)');
          g.restore();
        }

        // 散热格栅
        g.fillStyle = 'rgba(74,20,42,.56)';
        for (let i = 0; i < 5; i++) fillRoundRect(g, 320, 592 + i * 9, 150, 5, 2.5, 'rgba(74,20,42,.56)');

        // 车牌
        fillRoundRect(g, 166, 640, 180, 56, 9, '#e9f8ee', '#1a3e50', 3.5);
        g.fillStyle = '#0f3a4d';
        g.font = `800 28px ${FONT_MONO}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('沪A·BUND', w / 2, 669);

        // 保险杠
        fillRoundRect(g, 0, 712, w, 56, 0, '#4d1d37');
        fillRoundRect(g, 26, 722, 60, 16, 8, '#ff4050');
        fillRoundRect(g, 426, 722, 60, 16, 8, '#ff4050');
        g.restore();
        // 顶部与侧边霓虹勾边
        g.save();
        g.strokeStyle = 'rgba(255,110,170,.72)';
        g.shadowColor = '#ff3d9a';
        g.shadowBlur = 16;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(16, 80);
        g.quadraticCurveTo(12, 14, 66, 12);
        g.lineTo(w - 66, 12);
        g.quadraticCurveTo(w - 12, 14, w - 16, 80);
        g.stroke();
        g.restore();
      });

      const front = makeTex(512, 768, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#ffa070');
        bg.addColorStop(0.42, '#ff775b');
        bg.addColorStop(1, '#c1404a');
        roundRectPath(g, 0, 0, w, h, 26);
        g.fillStyle = bg;
        g.fill();
        g.save();
        roundRectPath(g, 0, 0, w, h, 26);
        g.clip();
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 0, w, 42);
        g.fillStyle = 'rgba(62,20,44,.3)';
        g.fillRect(0, 42, w, 6);
        // 前挡风玻璃（双层巴士下层驾驶窗 + 上层观景窗合并成一大块）
        g.save();
        fillRoundRect(g, 36, 76, 440, 236, 28, '#1b1235', 'rgba(255,233,190,.72)', 4);
        roundRectPath(g, 42, 82, 428, 224, 22);
        g.clip();
        const fg = g.createLinearGradient(0, 82, 0, 306);
        fg.addColorStop(0, '#456ba8');
        fg.addColorStop(0.42, '#1d3562');
        fg.addColorStop(1, '#0d102b');
        g.fillStyle = fg;
        g.fillRect(42, 82, 428, 224);
        fillPoly(g, [[60, 306], [134, 306], [216, 82], [154, 82]], 'rgba(255,92,180,.32)');
        fillPoly(g, [[270, 306], [308, 306], [386, 82], [352, 82]], 'rgba(90,236,255,.23)');
        // 线路牌
        g.save();
        fillRoundRect(g, 140, 96, 232, 38, 8, 'rgba(9,9,28,.86)');
        g.font = `700 20px ${FONT_MONO}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowColor = '#ffb347';
        g.shadowBlur = 12;
        g.fillStyle = '#ffd27a';
        g.fillText('N11  外滩夜线', 256, 116);
        g.restore();
        // 司机
        g.fillStyle = 'rgba(7,9,26,.86)';
        g.beginPath();
        g.arc(128, 240, 24, 0, TAU);
        g.fill();
        fillRoundRect(g, 96, 258, 66, 60, 16, 'rgba(7,9,26,.86)');
        // 雨刷
        g.strokeStyle = 'rgba(8,10,26,.8)';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(104, 304);
        g.lineTo(192, 252);
        g.moveTo(304, 304);
        g.lineTo(382, 250);
        g.stroke();
        g.restore();

        // 腰线
        g.fillStyle = '#ffe4b4';
        g.fillRect(0, 336, w, 42);
        g.fillStyle = 'rgba(62,20,44,.3)';
        g.fillRect(0, 378, w, 6);
        g.fillStyle = '#66223a';
        g.font = `800 22px ${FONT_DISPLAY}`;
        spacedText(g, 'SHANGHAI NIGHT LINE', w / 2, 357, 4, 'center');

        // 车头灯
        for (const hx of [44, 386]) {
          g.save();
          g.shadowColor = '#ffe6b0';
          g.shadowBlur = 30;
          const hg = g.createLinearGradient(0, 452, 0, 544);
          hg.addColorStop(0, '#ffffff');
          hg.addColorStop(0.5, '#fff2cf');
          hg.addColorStop(1, '#ffc978');
          fillRoundRect(g, hx, 458, 82, 82, 22, hg, 'rgba(255,208,134,.95)', 4);
          g.shadowBlur = 0;
          fillRoundRect(g, hx + 18, 476, 46, 46, 14, '#ffffff');
          g.restore();
          fillRoundRect(g, hx + 4, 548, 74, 12, 6, 'rgba(255,191,90,.9)');
        }
        // 前格栅
        fillRoundRect(g, 176, 482, 160, 54, 14, '#0b0d22', 'rgba(255,228,180,.55)', 3);
        for (let i = 0; i < 3; i++) {
          g.strokeStyle = 'rgba(255,236,196,.55)';
          g.lineWidth = 4;
          g.beginPath();
          g.moveTo(190, 498 + i * 12);
          g.lineTo(322, 498 + i * 12);
          g.stroke();
        }
        // 保险杠与车牌
        fillRoundRect(g, 0, 606, w, 76, 0, '#4d1d37');
        fillRoundRect(g, 166, 628, 180, 54, 9, '#eaf8ef', '#1a3e50', 3.5);
        g.fillStyle = '#0f3a4d';
        g.font = `800 28px ${FONT_MONO}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('沪A·BUND', w / 2, 656);
        fillRoundRect(g, 36, 644, 36, 20, 10, '#ffb347');
        fillRoundRect(g, 440, 644, 36, 20, 10, '#ffb347');
        g.restore();
      });
      return { side, rear, front };
    }

    function makeBus() {
      const group = new THREE.Group();
      const tex = buildBusTextures();
      const bodyCoral = std('#e9584a', { roughness: 0.36, metalness: 0.32 });
      const cream = std('#ffe4b4', { roughness: 0.42, metalness: 0.22 });
      const dark = std('#14162e', { roughness: 0.6, metalness: 0.3 });
      // 车身主体
      addBox(group, 2.5, 4.02, 9.0, bodyCoral, 0, 2.28, 0);
      addBox(group, 2.56, 0.2, 8.84, cream, 0, 4.38, 0);
      addBox(group, 2.42, 0.16, 8.7, cream, 0, 4.54, 0);
      // 车顶空调箱
      addBox(group, 1.5, 0.22, 3.0, std('#d9564a', { roughness: 0.5, metalness: 0.3 }), 0, 4.7, -1.2);
      // 侧面贴图
      const sideMat = basic('#ffffff', { map: tex.side, toneMapped: false, fog: true });
      for (const sx of [1, -1]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(8.94, 3.98), sideMat);
        m.position.set(sx * 1.258, 2.28, 0);
        m.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        group.add(m);
      }
      // 车尾 / 车头贴图
      const rear = new THREE.Mesh(new THREE.PlaneGeometry(2.46, 3.96), basic('#ffffff', { map: tex.rear, transparent: true, toneMapped: false, fog: true }));
      rear.position.set(0, 2.28, 4.512);
      group.add(rear);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(2.46, 3.96), basic('#ffffff', { map: tex.front, transparent: true, toneMapped: false, fog: true }));
      front.position.set(0, 2.28, -4.512);
      front.rotation.y = Math.PI;
      group.add(front);

      // 保险杠
      addBox(group, 2.54, 0.24, 0.2, dark, 0, 0.55, 4.52);
      addBox(group, 2.54, 0.24, 0.2, dark, 0, 0.55, -4.52);
      // 车轮（后二前二）
      const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 10);
      const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 8);
      const wheelMat = std('#0a0b1c', { roughness: 0.75, metalness: 0.2 });
      const hubMat = std('#ffcf9a', { roughness: 0.4, metalness: 0.35, emissive: '#a35a2a', emissiveIntensity: 0.3 });
      for (const wz of [2.9, -2.95]) {
        for (const sx of [1.18, -1.18]) {
          const wheel = new THREE.Mesh(wheelGeo, wheelMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx, 0.52, wz);
          group.add(wheel);
          const hub = new THREE.Mesh(hubGeo, hubMat);
          hub.rotation.z = Math.PI / 2;
          hub.position.set(sx * 1.01, 0.52, wz);
          group.add(hub);
        }
      }
      // 车灯（真实位置的光点 + 光晕）
      for (const sx of [-0.68, 0.68]) {
        addSphere(group, 0.14, basic('#fff6de', { toneMapped: false }), sx, 1.62, -4.58, 6, 5);
        const hl = addHalo(group, '#ffe8b8', 2.5, 2.5, sx, 1.62, -4.72, 0.86);
        anim.lampHalos.push({ mat: hl.material, phase: sx * 3.1, base: 0.86, amp: 0.08 });
        addSphere(group, 0.13, basic('#ff3348', { toneMapped: false }), sx, 1.5, 4.6, 6, 5);
        addHalo(group, '#ff3348', 1.7, 1.7, sx, 1.5, 4.74, 0.8);
      }
      // 车头 / 车尾地面反光
      addWetPlane(group, 3.4, 7.5, '#ffe0a0', 0.36, 0, 0.035, -6.4);
      addWetPlane(group, 3.0, 6.5, '#ff5a4a', 0.26, 0, 0.035, 5.6);
      addWetPlane(group, 2.8, 9.0, '#ff7a5c', 0.2, 0, 0.03, 0);
      return group;
    }

    function makeCabinGeometry() {
      // 低多边形座舱：前挡风与后窗带斜率
      const bFL = [-0.86, 0, -1.32], bFR = [0.86, 0, -1.32], bRL = [-0.88, 0, 1.42], bRR = [0.88, 0, 1.42];
      const tFL = [-0.68, 0.62, -0.72], tFR = [0.68, 0.62, -0.72], tRL = [-0.7, 0.62, 0.9], tRR = [0.7, 0.62, 0.9];
      const v = [];
      const quad = (a, b, c, d) => { v.push(...a, ...b, ...c, ...a, ...c, ...d); };
      // 左侧 (-x) 右手定则朝外
      quad(bFL, tFL, tRL, bRL);
      // 右侧 (+x)
      quad(bRR, tRR, tFR, bFR);
      // 前挡风 (-z)
      quad(bFR, tFR, tFL, bFL);
      // 后窗 (+z)
      quad(bRL, tRL, tRR, bRR);
      // 顶
      quad(tFL, tFR, tRR, tRL);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      geo.computeVertexNormals();
      return geo;
    }

    function makeTaxiRoofTexture() {
      return makeTex(256, 96, (g, w, h) => {
        fillRoundRect(g, 4, 4, w - 8, h - 8, 18, '#ffe8b0', '#ffbf5a', 6);
        g.fillStyle = '#43201c';
        g.font = `900 46px ${FONT_DISPLAY}`;
        g.textBaseline = 'middle';
        g.textAlign = 'left';
        spacedText(g, 'TAXI', 20, 49, 3, 'left');
        g.font = `900 34px ${FONT_CN}`;
        g.textAlign = 'right';
        g.fillText('出租', w - 20, 50);
      });
    }

    let taxiRoofMat = null;
    let cabinGeoShared = null;

    function makeTaxi(color) {
      const group = new THREE.Group();
      if (!taxiRoofMat) taxiRoofMat = basic('#ffffff', { map: makeTaxiRoofTexture(), toneMapped: false, fog: true });
      if (!cabinGeoShared) cabinGeoShared = makeCabinGeometry();
      const bodyMat = std(color, { roughness: 0.32, metalness: 0.42 });
      const bodyDark = std(shade(color, -0.28), { roughness: 0.42, metalness: 0.35 });
      const glassMat = std('#102347', { emissive: '#1d3f7a', emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.5, side: THREE.DoubleSide });
      const darkMat = std('#0b0c1e', { roughness: 0.7, metalness: 0.25 });

      // 车身
      addBox(group, 1.86, 0.58, 4.36, bodyMat, 0, 0.68, 0);
      addBox(group, 1.9, 0.2, 4.1, bodyDark, 0, 0.38, 0);
      // 座舱玻璃 + 车顶
      const cabin = new THREE.Mesh(cabinGeoShared, glassMat);
      cabin.position.set(0, 0.96, 0);
      group.add(cabin);
      addBox(group, 1.45, 0.1, 1.68, bodyMat, 0, 1.62, 0.08);
      // A/B/C 柱（细条，增加低多边形层次）
      const pillarMat = bodyDark;
      for (const sx of [-0.77, 0.77]) {
        addStrut(group, sx, 0.98, -1.28, sx * 0.86, 1.6, -0.7, 0.045, pillarMat, 5);
        addStrut(group, sx, 0.98, 1.38, sx * 0.86, 1.6, 0.88, 0.05, pillarMat, 5);
        addBox(group, 0.07, 0.64, 0.08, pillarMat, sx * 0.86, 1.27, 0.1);
      }
      // 引擎盖装饰线
      addBox(group, 0.08, 0.03, 1.7, std(shade(color, 0.22), { roughness: 0.3, metalness: 0.4 }), -0.4, 0.98, -1.36);
      addBox(group, 0.08, 0.03, 1.7, std(shade(color, 0.22), { roughness: 0.3, metalness: 0.4 }), 0.4, 0.98, -1.36);
      // 车轮
      const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10);
      const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 8);
      const hubMat = std('#9fe8e0', { roughness: 0.35, metalness: 0.6 });
      for (const wz of [-1.36, 1.38]) {
        for (const sx of [0.93, -0.93]) {
          const wheel = new THREE.Mesh(wheelGeo, darkMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx, 0.34, wz);
          group.add(wheel);
          const hub = new THREE.Mesh(hubGeo, hubMat);
          hub.rotation.z = Math.PI / 2;
          hub.position.set(sx * 1.03, 0.34, wz);
          group.add(hub);
        }
      }
      // 车灯
      for (const sx of [-0.62, 0.62]) {
        addBox(group, 0.36, 0.2, 0.08, basic('#fff4d6', { toneMapped: false }), sx, 0.76, -2.19);
        const hl = addHalo(group, '#ffe8b8', 2.0, 2.0, sx, 0.76, -2.3, 0.82);
        anim.lampHalos.push({ mat: hl.material, phase: sx * 2.3 + 0.8, base: 0.82, amp: 0.08 });
        addBox(group, 0.34, 0.14, 0.08, basic('#ff3c4e', { toneMapped: false }), sx, 0.82, 2.19);
        addHalo(group, '#ff3c4e', 1.15, 1.15, sx, 0.82, 2.3, 0.72);
      }
      // 格栅 / 车牌 / 保险杠
      addBox(group, 0.86, 0.2, 0.06, darkMat, 0, 0.68, -2.2);
      addBox(group, 1.86, 0.14, 0.16, bodyDark, 0, 0.42, -2.18);
      addBox(group, 1.86, 0.14, 0.16, bodyDark, 0, 0.42, 2.18);
      addBox(group, 0.52, 0.15, 0.05, std('#e9f8ee', { roughness: 0.5, metalness: 0.2 }), 0, 0.56, -2.24);
      // 车顶 TAXI 灯
      addBox(group, 0.66, 0.26, 0.24, basic('#ffe6a6', { toneMapped: false, fog: true }), 0, 1.8, -0.02);
      for (const dir of [1, -1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.24), taxiRoofMat);
        p.position.set(0, 1.8, dir * 0.126 + -0.02);
        if (dir < 0) p.rotation.y = Math.PI;
        group.add(p);
      }
      addHalo(group, '#ffd27a', 2.2, 1.7, 0, 1.84, -0.02, 0.6);
      // 车底霓虹与地面反光
      addWetPlane(group, 2.6, 5.4, color, 0.36, 0, 0.03, 0);
      addWetPlane(group, 2.6, 6.0, '#ffe4b0', 0.33, 0, 0.036, -4.6);
      addWetPlane(group, 2.0, 3.6, '#ff4050', 0.2, 0, 0.036, 3.4);
      return group;
    }

    function buildVehicles() {
      const bus = makeBus();
      bus.position.set(-4.35, 0, 26);
      scene.add(bus);
      anim.vehicles.push({ group: bus, x: -4.35, z: 26, dir: -1, speed: 2.15, minZ: -143, maxZ: 72, kind: 'bus', phase: 0, baseY: 0 });

      const taxis = [
        { color: '#2fd6c2', x: 2.15, z: 25, dir: -1, speed: 3.35, phase: 0.7 },
        { color: '#ffc94a', x: 5.25, z: -6, dir: 1, speed: 3.75, phase: 2.1 },
        { color: '#ff5a5f', x: 2.25, z: -54, dir: -1, speed: 3.5, phase: 4.2 },
        { color: '#4a8dff', x: 5.2, z: -86, dir: 1, speed: 3.9, phase: 5.4 }
      ];
      for (const t of taxis) {
        const car = makeTaxi(t.color);
        car.position.set(t.x, 0, t.z);
        if (t.dir > 0) car.rotation.y = Math.PI;
        scene.add(car);
        anim.vehicles.push({ group: car, x: t.x, z: t.z, dir: t.dir, speed: t.speed, minZ: -144, maxZ: 73, kind: 'taxi', phase: t.phase, baseY: 0 });
      }

      // 施工路锥
      const coneMat = std('#ff6a38', { emissive: '#ff5a20', emissiveIntensity: 0.55, roughness: 0.5, metalness: 0.1 });
      const bandMat = std('#fff1df', { emissive: '#ffe0b0', emissiveIntensity: 0.4, roughness: 0.5 });
      const baseCone = std('#2c2440', { roughness: 0.7, metalness: 0.2 });
      const cones = [[6.25, 21.2], [6.35, 19.8], [6.2, 18.4], [6.3, -38.5], [6.25, -40.0], [6.3, -41.6]];
      for (const [cx, cz] of cones) {
        const cg = new THREE.Group();
        cg.position.set(cx, 0, cz);
        addBox(cg, 0.56, 0.07, 0.56, baseCone, 0, 0.035, 0);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.74, 8, 1), coneMat);
        cone.position.y = 0.44;
        cg.add(cone);
        addCyl(cg, 0.125, 0.16, 0.12, 8, bandMat, 0, 0.48, 0);
        addCyl(cg, 0.075, 0.1, 0.08, 8, bandMat, 0, 0.7, 0);
        const cHalo = addHalo(cg, '#ff7a45', 1.4, 1.4, 0, 0.5, 0, 0.35);
        anim.coneGlows.push({ mat: cHalo.material, phase: cx + cz, base: 0.35 });
        scene.add(cg);
      }
    }

    /* ------------------------------------------------------------
     * 6.10 行人（低多边形小人，小幅走动）
     * ------------------------------------------------------------ */
    function buildPeople() {
      const coatColors = ['#ffbf5a', '#45f3ff', '#ff5da8', '#fff1d8', '#8b6cff', '#ff7a59', '#4dffc3', '#e9e2ff', '#ffd27a'];
      const accentColors = ['#45f3ff', '#ffbf5a', '#ff5da8', '#4dffc3', '#fff1d8'];
      const skinMat = std('#ffd5b6', { roughness: 0.8, metalness: 0.02 });
      const hairMat = std('#1a1326', { roughness: 0.8, metalness: 0.02 });
      const legMat = std('#13152e', { roughness: 0.8, metalness: 0.05 });
      const rng = makeRng(7788);

      const legGeo = new THREE.BoxGeometry(0.14, 0.7, 0.16);
      const shoeGeo = new THREE.BoxGeometry(0.17, 0.1, 0.28);
      const bodyGeo = new THREE.CylinderGeometry(0.22, 0.33, 0.84, 7);
      const headGeo = new THREE.SphereGeometry(0.16, 8, 6);
      const hairGeo = new THREE.SphereGeometry(0.174, 8, 5, 0, TAU, 0, Math.PI * 0.58);
      const scarfGeo = new THREE.TorusGeometry(0.155, 0.06, 5, 9);
      const armGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.62, 5);
      const umbrellaGeo = new THREE.ConeGeometry(0.72, 0.26, 8, 1);
      const poleGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.25, 5);

      // 固定编排 + 随机补充
      const list = [
        [-9.15, 34.0, 1, 0.4, 0], [9.35, 30.5, -1, 0.36, 1], [-9.35, 25.5, -1, 0.34, 2],
        [9.25, 22.0, 1, 0.42, 3], [-9.45, 18.2, 1, 0.32, 4], [9.55, 13.6, -1, 0.38, 5],
        [-9.1, 10.6, -1, 0.36, 6], [9.2, 5.0, 1, 0.4, 7], [-9.4, 0.5, 1, 0.34, 8],
        [9.45, -6.5, -1, 0.38, 0], [-9.2, -11.5, -1, 0.36, 1], [9.3, -18.0, 1, 0.4, 2],
        [-9.5, -25.0, 1, 0.34, 3], [9.2, -31.5, -1, 0.38, 4], [-9.3, -38.0, -1, 0.36, 5],
        [9.5, -45.0, 1, 0.4, 6], [-9.15, -52.0, 1, 0.34, 7], [9.3, -60.0, -1, 0.38, 8],
        [-9.4, -68.0, -1, 0.36, 0], [9.45, -76.0, 1, 0.4, 1], [-9.2, -86.0, 1, 0.34, 2],
        [9.3, -96.0, -1, 0.38, 3], [-9.5, -105.0, -1, 0.36, 4], [9.2, -114.0, 1, 0.4, 5],
        [-9.3, -123.0, 1, 0.34, 6], [9.45, -132.0, -1, 0.38, 7], [3.0, -156.0, 1, 0.32, 8],
        [-5.5, -158.5, -1, 0.3, 0], [15.0, -157.0, 1, 0.28, 3], [-19.0, -157.5, -1, 0.3, 5], [29.0, -160.0, 1, 0.26, 2]
      ];
      // 江边凭栏看天际线的三个人（站着不动，只轻微晃动）
      list.push([-2.4, -166.8, 1, 0, 3, true], [1.5, -167.0, -1, 0, 5, true], [8.8, -165.4, 1, 0, 1, true]);

      for (let i = 0; i < list.length; i++) {
        const [x, z, dir, speed, ci, stand] = list[i];
        const coat = coatColors[ci % coatColors.length];
        const accent = accentColors[(ci + 1) % accentColors.length];
        const umbrella = i === 2 || i === 7 || i === 13 || i === 25;
        const beanie = i % 3 === 0;
        const g = new THREE.Group();
        g.position.set(x, SW, z);
        g.rotation.y = dir > 0 ? 0 : Math.PI;

        const legL = new THREE.Group();
        legL.position.set(-0.11, 0.76, 0);
        const lMesh = new THREE.Mesh(legGeo, legMat);
        lMesh.position.y = -0.35;
        legL.add(lMesh);
        const shoeL = new THREE.Mesh(shoeGeo, legMat);
        shoeL.position.set(0, -0.72, -0.05);
        legL.add(shoeL);
        g.add(legL);
        const legR = new THREE.Group();
        legR.position.set(0.11, 0.76, 0);
        const rMesh = new THREE.Mesh(legGeo, legMat);
        rMesh.position.y = -0.35;
        legR.add(rMesh);
        const shoeR = new THREE.Mesh(shoeGeo, legMat);
        shoeR.position.set(0, -0.72, -0.05);
        legR.add(shoeR);
        g.add(legR);

        const coatMat = std(coat, { roughness: 0.72, metalness: 0.04 });
        const body = new THREE.Mesh(bodyGeo, coatMat);
        body.position.y = 1.16;
        g.add(body);
        // 衣摆一圈暗边
        const hem = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 5, 9), std(shade(coat, -0.3), { roughness: 0.75 }));
        hem.rotation.x = Math.PI / 2;
        hem.position.y = 0.78;
        g.add(hem);

        const scarf = new THREE.Mesh(scarfGeo, std(accent, { roughness: 0.6, emissive: accent, emissiveIntensity: 0.18 }));
        scarf.rotation.x = Math.PI / 2;
        scarf.position.y = 1.57;
        g.add(scarf);

        const head = new THREE.Mesh(headGeo, skinMat);
        head.position.y = 1.73;
        g.add(head);
        if (beanie) {
          const cap = new THREE.Mesh(hairGeo, std(accent, { roughness: 0.65 }));
          cap.position.y = 1.76;
          g.add(cap);
          const pom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), std(shade(accent, 0.4), { roughness: 0.6 }));
          pom.position.y = 1.94;
          g.add(pom);
        } else {
          const hair = new THREE.Mesh(hairGeo, hairMat);
          hair.position.y = 1.75;
          g.add(hair);
        }

        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(armGeo, coatMat);
          arm.position.set(sx * 0.33, 1.15, 0);
          arm.rotation.z = sx * 0.16;
          arm.rotation.x = sx * (i % 2 ? 0.12 : -0.1);
          g.add(arm);
        }

        if (umbrella) {
          const umb = new THREE.Mesh(umbrellaGeo, std(accent, { roughness: 0.45, metalness: 0.15, emissive: accent, emissiveIntensity: 0.24, side: THREE.DoubleSide }));
          umb.position.set(0.18, 2.35, 0.08);
          g.add(umb);
          const pole = new THREE.Mesh(poleGeo, std('#1a1c34', { roughness: 0.5, metalness: 0.5 }));
          pole.position.set(0.18, 1.76, 0.08);
          g.add(pole);
          addHalo(g, accent, 1.7, 1.7, 0.18, 2.35, 0.08, 0.22);
        }
        // 手提发光小灯 / 咖啡
        if (i % 4 === 1) {
          addSphere(g, 0.09, basic('#ffd48a', { toneMapped: false }), 0.36, 0.86, 0.12, 6, 5);
          addHalo(g, '#ffbf5a', 0.9, 0.9, 0.36, 0.86, 0.14, 0.75);
        }
        scene.add(g);
        anim.people.push({ group: g, legL, legR, x, z, dir, speed, phase: rng() * TAU, minZ: -142, maxZ: 62, stand: !!stand });
      }
    }

    /* ------------------------------------------------------------
     * 6.11 漂浮光尘
     * ------------------------------------------------------------ */
    function buildParticles() {
      const N = 190;
      const rng = makeRng(4242);
      const pos = new Float32Array(N * 3);
      const base = new Float32Array(N * 3);
      const phase = new Float32Array(N);
      const col = new Float32Array(N * 3);
      const paletteP = ['#6ff2ff', '#ff6db8', '#ffd27a', '#fff4e2', '#a58bff'];
      for (let i = 0; i < N; i++) {
        const x = (rng() - 0.5) * 21;
        const y = 0.8 + rng() * 9.5;
        const z = -146 + rng() * 206;
        base[i * 3] = pos[i * 3] = x;
        base[i * 3 + 1] = pos[i * 3 + 1] = y;
        base[i * 3 + 2] = pos[i * 3 + 2] = z;
        phase[i] = rng() * TAU;
        const c = new THREE.Color(paletteP[Math.floor(rng() * paletteP.length)]);
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.2,
        map: getGlowTexture(),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        sizeAttenuation: true,
        fog: false
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      scene.add(points);
      anim.particles = { points, mat, geo, base, phase, N, warp: 0 };
    }

    /* ------------------------------------------------------------
     * 6.12 初始化 / 尺寸 / 逐帧更新
     * ------------------------------------------------------------ */
    function init(canvas, camera) {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        stencil: false,
        powerPreference: 'high-performance'
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = CONFIG.render.exposure;
      renderer.setClearColor('#04051a', 1);
      ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

      scene = new THREE.Scene();
      scene.background = new THREE.Color('#04051a');
      scene.fog = new THREE.FogExp2(PALETTE.fog, 0.00155);

      buildSky();
      buildLights();
      buildGround();
      buildSkyline();
      buildRiver();
      buildBuildings();
      buildStreetLamps();
      buildTrees();
      buildWires();
      buildPromenade();
      buildVehicles();
      buildPeople();
      buildParticles();

      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(State.width, State.height),
        CONFIG.bloom.strength,
        CONFIG.bloom.radius,
        CONFIG.bloom.threshold
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());

      return { scene, renderer, composer };
    }

    function resize(w, h, dpr) {
      if (!renderer || !composer) return;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    }

    function setWarp(v) {
      if (!anim.particles) return;
      anim.particles.warp = v;
      const p = anim.particles;
      p.mat.size = 0.2 + v * 0.5;
      p.mat.opacity = lerp(0.7, 0.95, v);
      if (bloomPass) bloomPass.strength = CONFIG.bloom.strength * (1 + v * 0.45);
    }

    function update(dt, time) {
      if (!scene) return;

      // 星星轻微闪烁
      if (starMaterial) starMaterial.opacity = 0.82 + 0.08 * Math.sin(time * 0.7);

      // 路灯光晕呼吸
      const lampBreath = CONFIG.speeds.lampBreath;
      for (const h of anim.lampHalos) {
        h.mat.opacity = h.base * (1 - h.amp + h.amp * (0.5 + 0.5 * Math.sin(time * lampBreath + h.phase)));
      }
      for (const c of anim.coneGlows) {
        c.mat.opacity = c.base * (0.75 + 0.25 * Math.sin(time * 2.1 + c.phase));
      }
      for (const b of anim.beacons) {
        if (b.obj && b.obj.material) b.obj.material.opacity = b.base * (0.65 + 0.35 * Math.sin(time * 2.4 + b.phase));
      }

      // 霓虹招牌呼吸 / 偶发闪烁
      const flickSpeed = CONFIG.speeds.signFlicker;
      for (const s of anim.signFlickers) {
        const wave = 0.9 + 0.1 * Math.sin(time * flickSpeed * 0.55 * s.speed + s.phase);
        const blink = Math.sin(time * 11.3 * s.speed + s.phase * 3.7) > 0.985 ? 0.58 : 1;
        s.mat.opacity = clamp(wave * blink, 0.35, 1);
      }
      for (const bb of anim.billboards) {
        const v = 0.93 + 0.07 * Math.sin(time * 1.9 + bb.phase);
        bb.frontMat.color.setRGB(v, v, v);
        bb.backMat.color.setRGB(v, v, v);
      }
      // 海关钟的分钟针缓慢走动
      for (const c of anim.clockHands) {
        c.minutePivot.rotation.z -= dt * (TAU / 3600);
      }

      // 车辆
      const vSpeed = CONFIG.speeds.vehicle;
      for (const v of anim.vehicles) {
        v.z += v.dir * v.speed * vSpeed * dt;
        if (v.dir < 0 && v.z < v.minZ) v.z = v.maxZ;
        if (v.dir > 0 && v.z > v.maxZ) v.z = v.minZ;
        v.group.position.z = v.z;
        v.group.position.y = Math.sin(time * (v.kind === 'bus' ? 5.2 : 7.3) + v.phase) * (v.kind === 'bus' ? 0.012 : 0.018);
        if (v.kind === 'taxi') v.group.rotation.z = Math.sin(time * 6.1 + v.phase) * 0.004;
      }

      // 游船往返
      if (anim.boat) {
        const b = anim.boat;
        b.x += b.dir * b.speed * dt;
        if (b.x > b.range) {
          b.x = b.range;
          b.dir = -1;
        } else if (b.x < -b.range) {
          b.x = -b.range;
          b.dir = 1;
        }
        b.group.position.x = b.x;
        b.group.position.y = RIVER_Y + 0.1 + Math.sin(time * 1.4) * 0.06;
        b.group.rotation.z = Math.sin(time * 1.1) * 0.012;
      }

      // 行人
      const pSpeed = CONFIG.speeds.people;
      for (const p of anim.people) {
        if (p.stand) {
          p.group.position.y = SW + Math.sin(time * 0.8 + p.phase) * 0.008;
          p.group.rotation.z = Math.sin(time * 0.55 + p.phase) * 0.014;
          p.legL.rotation.x = 0;
          p.legR.rotation.x = 0;
          continue;
        }
        p.z += p.dir * p.speed * pSpeed * dt;
        if (p.dir > 0 && p.z > p.maxZ) p.z = p.minZ;
        if (p.dir < 0 && p.z < p.minZ) p.z = p.maxZ;
        p.group.position.z = p.z;
        const gait = time * 5.6 * (0.7 + p.speed) + p.phase;
        const swing = Math.sin(gait) * 0.42;
        p.group.position.y = SW + Math.abs(Math.sin(gait)) * 0.03;
        p.legL.rotation.x = swing;
        p.legR.rotation.x = -swing;
      }

      // 漂浮光尘（转场时更快、更亮）
      const pa = anim.particles;
      if (pa) {
        const arr = pa.geo.attributes.position.array;
        const drift = 1 + pa.warp * 5.5;
        for (let i = 0; i < pa.N; i++) {
          const ph = pa.phase[i];
          arr[i * 3] = pa.base[i * 3] + Math.sin(time * 0.28 * CONFIG.speeds.particles + ph) * 0.45;
          arr[i * 3 + 1] = pa.base[i * 3 + 1] + Math.sin(time * 0.44 * drift + ph * 1.7) * 0.5;
          arr[i * 3 + 2] = pa.base[i * 3 + 2] + Math.cos(time * 0.22 * drift + ph) * 0.6;
        }
        pa.geo.attributes.position.needsUpdate = true;
      }
    }

    function render() {
      if (composer) composer.render();
    }

    return {
      init,
      resize,
      update,
      render,
      setWarp,
      getScene: () => scene,
      getRenderer: () => renderer,
      getComposer: () => composer,
      getBloom: () => bloomPass
    };
  })();
