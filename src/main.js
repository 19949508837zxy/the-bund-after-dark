  /* ============================================================
   * 07 · 镜头 / 状态机 / 交互 / 主循环
   * 镜头路径：海报长焦机位 → 街道中轴起点 → 沿 z 轴余弦往返到江畔
   * ============================================================ */
  const CAM = CONFIG.camera;
  const TOUR = CONFIG.tour;
  const camera = new THREE.PerspectiveCamera(CAM.fov, 1, CAM.near, CAM.far);
  const introPosVec = new THREE.Vector3().fromArray(CAM.introPos);
  const introTargetVec = new THREE.Vector3().fromArray(CAM.introTarget);
  const introQuat = new THREE.Quaternion();
  const workPos = new THREE.Vector3();
  const workTarget = new THREE.Vector3();
  const workQuat = new THREE.Quaternion();
  let returnFrom = null;
  let toastTimer = 0;
  let lastTapAt = -99;
  let tapStartAt = 0;
  let hudLast = { pct: -1, label: '' };
  let bootTime = 0;
  let exploreVisited = false;
  let lastRawMs = 0;
  // 自动性能保护：漫游中若帧率持续偏低，逐级降低渲染精度（最多 3 次）
  const Perf = { t: 0, frames: 0, warmup: 2.4, reductions: 0 };

  function resetPerf(warmup) {
    Perf.t = 0;
    Perf.frames = 0;
    Perf.warmup = warmup == null ? 2.0 : warmup;
  }
  const body = document.body;
  const AUTO_SPEED = CONFIG.tour.speed;

  // 开场海报对应的镜头姿态（用于插值返回）
  {
    const c = new THREE.PerspectiveCamera(CAM.introFov, 1, CAM.near, CAM.far);
    c.position.copy(introPosVec);
    c.lookAt(introTargetVec);
    introQuat.copy(c.quaternion);
  }

  function setIntroCamera() {
    camera.position.copy(introPosVec);
    camera.up.set(0, 1, 0);
    camera.lookAt(introTargetVec);
    camera.fov = CAM.introFov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /* ------------------------------------------------------------
   * 7.1 布局与尺寸
   * ------------------------------------------------------------ */
  function computeDpr(w, h) {
    const raw = window.devicePixelRatio || 1;
    const cap = State.isMobile ? CONFIG.render.maxDprMobile : CONFIG.render.maxDprDesktop;
    const pxBudget = State.isMobile ? 2.0e6 : 2.7e6;
    const byBudget = Math.sqrt(pxBudget / Math.max(1, w * h));
    return clamp(Math.min(raw, cap, byBudget), 0.8, cap);
  }

  function resizeAll(forceRender) {
    const w = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 1280);
    const h = Math.max(320, window.innerHeight || document.documentElement.clientHeight || 720);
    State.isMobile = window.matchMedia('(max-width: 720px), (pointer: coarse)').matches;
    State.width = w;
    State.height = h;
    const baseDpr = computeDpr(w, h);
    State.dpr = clamp(baseDpr * State.dprScale, 0.8, baseDpr);
    els.poster.width = Math.round(w * State.dpr);
    els.poster.height = Math.round(h * State.dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    World.resize(w, h, State.dpr);
    if (forceRender && (State.mode === 'poster' || State.mode === 'loading')) {
      World.render();
    }
    Poster.render(State.mode === 'returning' ? clamp(1 - State.returnT / CONFIG.transition.returnDuration, 0, 1) : State.mode === 'transition' ? clamp(State.transitionT / CONFIG.transition.enterDuration, 0, 1) : 0, State.time);
  }

  function onResize() {
    resizeAll(true);
    if (State.mode === 'poster') setIntroCamera();
  }

  /* ------------------------------------------------------------
   * 7.2 提示条 / 按钮状态
   * ------------------------------------------------------------ */
  function showToast(text, ms) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('show'), ms || 1800);
  }

  function syncTourButton() {
    if (!els.btnTour) return;
    els.btnTour.classList.toggle('is-on', State.autoTour);
    els.btnTour.setAttribute('aria-pressed', State.autoTour ? 'true' : 'false');
    if (els.btnTourLabel) els.btnTourLabel.textContent = State.autoTour ? '漫游中' : '已暂停';
  }

  function syncSpeedButton() {
    if (!els.btnSpeedLabel) return;
    const sp = TOUR.speedSteps[State.speedStep];
    els.btnSpeedLabel.textContent = `${sp.toFixed(1)}×`;
    if (els.btnSpeed) els.btnSpeed.title = `自动漫游速度 ${sp.toFixed(1)}×（点击切换）`;
  }

  function toggleTour(showMessage) {
    if (State.mode !== 'explore') return;
    State.autoTour = !State.autoTour;
    if (State.autoTour) State.lastInteractAt = State.time;
    syncTourButton();
    if (showMessage !== false) {
      showToast(State.autoTour ? '继续漫游 · 镜头自动前行' : '已暂停自动漫游 · 可以自由环视', 1700);
    }
  }

  function cycleSpeed() {
    State.speedStep = (State.speedStep + 1) % TOUR.speedSteps.length;
    syncSpeedButton();
    showToast(`漫游速度 ${TOUR.speedSteps[State.speedStep].toFixed(1)}×`, 1300);
  }

  function toggleFullscreen() {
    const doc = document;
    const root = doc.documentElement;
    if (!doc.fullscreenElement) {
      if (root.requestFullscreen) {
        root.requestFullscreen().catch(() => showToast('当前浏览器限制了全屏，可用 F11 试试', 1800));
      } else {
        showToast('当前浏览器不支持全屏', 1600);
      }
    } else if (doc.exitFullscreen) {
      doc.exitFullscreen().catch(() => {});
    }
  }

  /* ------------------------------------------------------------
   * 7.3 状态切换：2D 海报 → 3D 漫游 → 回到海报
   * ------------------------------------------------------------ */
  function enterExplore() {
    if (State.mode !== 'poster') return;
    State.mode = 'transition';
    State.transitionT = 0;
    State.stageTime = 0;
    State.tourP = 0;
    State.autoTour = true;
    State.autoYaw = 0;
    State.zoom = 1;
    State.zoomTarget = 1;
    State.userYaw = 0;
    State.userPitch = 0;
    State.yawVel = 0;
    State.pitchVel = 0;
    State.dragSlowMix = 1;
    State.dragging = false;
    State.activePointers.clear();
    State.lastInteractAt = -99;
    body.classList.remove('is-poster', 'is-dragging');
    body.classList.add('is-transition');
    els.toast.classList.remove('show');
    syncTourButton();
    setIntroCamera();
    World.setWarp(0.2);
  }

  function finishEnter() {
    State.mode = 'explore';
    State.transitionT = CONFIG.transition.enterDuration;
    State.stageTime = 0;
    State.tourP = 0;
    State.autoYaw = 0;
    State.autoTour = true;
    State.dragging = false;
    State.activePointers.clear();
    State.lastInteractAt = -99;
    els.flash.style.opacity = '0';
    els.warp.style.opacity = '0';
    body.classList.remove('is-transition', 'is-dragging');
    body.classList.add('is-explore');
    World.setWarp(0);
    resetPerf(2.2);
    syncTourButton();
    if (!exploreVisited) {
      exploreVisited = true;
      window.setTimeout(() => showToast('已走进外滩 · 拖拽画面环视四周', 2300), 500);
    }
  }

  function returnToPoster() {
    if (State.mode !== 'explore') return;
    State.mode = 'returning';
    State.returnT = 0;
    State.dragging = false;
    State.activePointers.clear();
    State.yawVel = 0;
    State.pitchVel = 0;
    els.toast.classList.remove('show');
    returnFrom = {
      pos: camera.position.clone(),
      quat: camera.quaternion.clone(),
      fov: camera.fov
    };
    body.classList.remove('is-explore', 'is-dragging');
    body.classList.add('is-transition');
    els.warp.style.opacity = '0';
    els.flash.style.opacity = '0';
  }

  function finishReturn() {
    State.mode = 'poster';
    State.returnT = 0;
    State.userYaw = 0;
    State.userPitch = 0;
    State.yawVel = 0;
    State.pitchVel = 0;
    State.zoom = 1;
    State.zoomTarget = 1;
    State.autoTour = true;
    State.pointerMoved = 0;
    State.gestureStartX = 0;
    State.gestureStartY = 0;
    setIntroCamera();
    els.flash.style.opacity = '0';
    els.warp.style.opacity = '0';
    World.setWarp(0);
    body.classList.remove('is-transition');
    body.classList.add('is-poster');
    Poster.render(0, State.time);
    syncTourButton();
  }

  /* ------------------------------------------------------------
   * 7.4 镜头数学
   * ------------------------------------------------------------ */
  function startPose() {
    // 与 updateTourPose 在 stageTime=0、tourP=0、无手动输入时完全一致
    const sway = REDUCED_MOTION ? 0.3 : 1;
    const c = CAM;
    const px = c.baseX + Math.sin(1.7) * c.swayX * 0.35 * sway;
    const py = c.baseY + Math.sin(0.8) * c.swayY * sway;
    const pz = c.startZ;
    const yaw = Math.sin(0.4) * c.swayYaw * sway;
    const pitch = c.pitchBase;
    return {
      pos: new THREE.Vector3(px, py, pz),
      target: new THREE.Vector3(
        px + Math.sin(yaw) * Math.cos(pitch) * c.lookAhead,
        py + Math.sin(pitch) * c.lookAhead,
        pz - Math.cos(yaw) * Math.cos(pitch) * c.lookAhead
      ),
      fov: c.fov
    };
  }

  function updateTransitionCamera(p) {
    const e = easeInOutCubic(p);
    const sp = startPose();
    workPos.lerpVectors(introPosVec, sp.pos, e);
    // 略微上扬的弧线，让推进更有“穿进画里”的感觉
    workPos.y += Math.sin(Math.PI * e) * 0.5;
    workTarget.lerpVectors(introTargetVec, sp.target, e);
    const eFov = easeInOutCubic(clamp(p * 1.06, 0, 1));
    camera.position.copy(workPos);
    camera.fov = lerp(CAM.introFov, sp.fov, eFov);
    camera.up.set(0, 1, 0);
    camera.lookAt(workTarget);
    camera.updateProjectionMatrix();
  }

  function updateExploreCamera(dt) {
    const time = State.stageTime;
    const c = CAM;
    const sway = REDUCED_MOTION ? 0.3 : 1;
    const stillDragging = State.dragging;

    // 自动漫游相位
    if (State.autoTour) {
      State.dragSlowMix = damp(State.dragSlowMix, stillDragging ? TOUR.dragSlow : 1, 4.2, dt);
      const span = c.startZ - c.endZ;
      const speedMul = TOUR.speedSteps[State.speedStep];
      const dp = (AUTO_SPEED * speedMul * State.dragSlowMix) / (2 * span) * dt;
      State.tourP = mod(State.tourP + dp, 1);
    } else {
      State.dragSlowMix = damp(State.dragSlowMix, stillDragging ? TOUR.dragSlow : 1, 4.2, dt);
    }

    const ease = 0.5 - 0.5 * Math.cos(State.tourP * TAU); // 0 外滩源 → 1 黄浦江畔
    const z = lerp(c.startZ, c.endZ, ease);
    const movingForward = Math.sin(State.tourP * TAU) >= 0;
    const targetYaw = movingForward ? 0 : Math.PI;
    State.autoYaw = damp(State.autoYaw, targetYaw, 1.45, dt);

    // 拖拽惯性
    if (!stillDragging) {
      State.userYaw = clamp(State.userYaw + State.yawVel * dt, -TOUR.maxYaw, TOUR.maxYaw);
      State.userPitch = clamp(State.userPitch + State.pitchVel * dt, -TOUR.maxPitch, TOUR.maxPitch);
      State.yawVel = damp(State.yawVel, 0, 4.4, dt);
      State.pitchVel = damp(State.pitchVel, 0, 4.4, dt);
    }
    // 自动漫游时，松手几秒后温柔地把视线还给街道
    if (State.autoTour && !stillDragging && State.time - State.lastInteractAt > TOUR.idleReturnDelay) {
      State.userYaw = damp(State.userYaw, 0, TOUR.idleReturnSpeed, dt);
      State.userPitch = damp(State.userPitch, 0, TOUR.idleReturnSpeed, dt);
      State.yawVel = damp(State.yawVel, 0, 3, dt);
      State.pitchVel = damp(State.pitchVel, 0, 3, dt);
    }

    const px = c.baseX + (Math.sin(time * 0.23) + Math.sin(time * 0.41 + 1.7) * 0.35) * c.swayX * sway;
    const py = c.baseY + Math.sin(time * 0.3 + 0.8) * c.swayY * sway;

    const yawTotal = State.autoYaw + State.userYaw + Math.sin(time * 0.19 + 0.4) * c.swayYaw * sway;
    const pitchTotal = c.pitchBase + State.userPitch + Math.sin(time * 0.27) * c.swayPitch * sway;

    // 滚轮 / 双指缩放
    State.zoomTarget = clamp(State.zoomTarget, TOUR.zoomMin, TOUR.zoomMax);
    State.zoom = damp(State.zoom, State.zoomTarget, 5.5, dt);
    const fov = clamp(c.fov / State.zoom, 34, 84);

    camera.position.set(px, py, z);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    const cp = Math.cos(pitchTotal);
    workTarget.set(
      px + Math.sin(yawTotal) * cp * c.lookAhead,
      py + Math.sin(pitchTotal) * c.lookAhead,
      z - Math.cos(yawTotal) * cp * c.lookAhead
    );
    State.camTarget.copy(workTarget);
    camera.up.set(0, 1, 0);
    camera.lookAt(workTarget);
    camera.rotateZ(Math.sin(time * 0.21 + 0.3) * c.roll * sway + State.userYaw * 0.012);

    State.currentEase = ease;
    State.movingForward = movingForward;
  }

  function updateReturnCamera(p) {
    if (!returnFrom) return;
    const e = easeInOutCubic(p);
    camera.position.lerpVectors(returnFrom.pos, introPosVec, e);
    workQuat.copy(returnFrom.quat).slerp(introQuat, e);
    camera.quaternion.copy(workQuat);
    camera.fov = lerp(returnFrom.fov, CAM.introFov, e);
    camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------
   * 7.5 HUD 进度
   * ------------------------------------------------------------ */
  function updateHUD() {
    const ease = State.currentEase == null ? 0 : State.currentEase;
    const pct = Math.round(clamp(ease, 0, 1) * 1000) / 10;
    if (pct !== hudLast.pct) {
      hudLast.pct = pct;
      if (els.progressFill) els.progressFill.style.width = pct + '%';
      if (els.progressDot) els.progressDot.style.left = pct + '%';
    }
    const sp = TOUR.speedSteps[State.speedStep];
    let label;
    if (!State.autoTour) label = '漫游已暂停';
    else if (State.dragging) label = '正在环视 · 松手继续';
    else if (State.autoTour && State.time - State.lastInteractAt < 1.2 && Math.abs(State.userYaw) > 0.04) label = '环视中';
    else label = State.movingForward ? '向江畔前行' : '折返外滩源';
    if (Math.abs(sp - 1) > 0.01 && State.autoTour) label += ` · ${sp.toFixed(1)}×`;
    if (label !== hudLast.label) {
      hudLast.label = label;
      if (els.tourState) els.tourState.textContent = label;
    }
  }

  /* ------------------------------------------------------------
   * 7.6 交互：点击 / 滚轮 / 鼠标移动 / 拖拽 / 双指缩放 / 双击
   * ------------------------------------------------------------ */
  function pointerDistance() {
    const pts = Array.from(State.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function onPointerDown(e) {
    if (State.mode === 'poster') {
      // 点击海报任意位置即可走进外滩
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      enterExplore();
      return;
    }
    if (State.mode !== 'explore') return;
    if (e.target && e.target.closest && e.target.closest('button, a, input, .pill-btn')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    State.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (State.activePointers.size === 1) {
      State.dragging = true;
      State.dragPointerId = e.pointerId;
      State.lastX = e.clientX;
      State.lastY = e.clientY;
      State.lastMoveTime = performance.now() / 1000;
      State.yawVel = 0;
      State.pitchVel = 0;
      State.lastInteractAt = State.time;
      State.tapMoved = 0;
      State.tapStartAt = performance.now() / 1000;
      body.classList.add('is-dragging');
      State.dragSlowMix = 1;
    } else if (State.activePointers.size === 2) {
      // 进入双指缩放
      State.dragging = false;
      State.dragPointerId = null;
      State.yawVel = 0;
      State.pitchVel = 0;
      State.pinchStartDist = pointerDistance();
      State.pinchStartZoom = State.zoomTarget;
      body.classList.remove('is-dragging');
      State.lastInteractAt = State.time;
    }
  }

  function onPointerMove(e) {
    if (State.mode === 'poster') {
      // 鼠标在画面上移动一段距离也会触发入场
      if (e.pointerType === 'mouse') {
        if (!State.pointerMoved) {
          State.gestureStartX = e.clientX;
          State.gestureStartY = e.clientY;
          State.pointerMoved = 0.0001;
        } else {
          const dx = e.clientX - State.gestureStartX;
          const dy = e.clientY - State.gestureStartY;
          State.gestureStartX = e.clientX;
          State.gestureStartY = e.clientY;
          State.pointerMoved += Math.hypot(dx, dy);
          if (State.pointerMoved > 88) enterExplore();
        }
      }
      return;
    }
    if (State.mode !== 'explore') return;
    const p = State.activePointers.get(e.pointerId);
    if (!p) return;
    const prevX = p.x;
    const prevY = p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (State.activePointers.size === 2) {
      const d = pointerDistance();
      if (State.pinchStartDist > 4) {
        State.zoomTarget = clamp(State.pinchStartZoom * (d / State.pinchStartDist), TOUR.zoomMin, TOUR.zoomMax);
      }
      State.lastInteractAt = State.time;
      return;
    }
    if (State.dragging && e.pointerId === State.dragPointerId) {
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      const now = performance.now() / 1000;
      const dtm = clamp(now - State.lastMoveTime, 0.008, 0.05);
      const sens = State.isMobile ? 0.0042 : 0.0034;
      // “抓住街景拖动”：向右拖 → 视角向左转，画面跟着手指走
      const dYaw = -dx * sens;
      const dPitch = dy * sens * 0.8;
      State.userYaw = clamp(State.userYaw + dYaw, -TOUR.maxYaw, TOUR.maxYaw);
      State.userPitch = clamp(State.userPitch + dPitch, -TOUR.maxPitch, TOUR.maxPitch);
      State.yawVel = clamp(lerp(State.yawVel, dYaw / dtm, 0.55), -2.2, 2.2);
      State.pitchVel = clamp(lerp(State.pitchVel, dPitch / dtm, 0.55), -1.1, 1.1);
      State.lastMoveTime = now;
      State.lastInteractAt = State.time;
      State.tapMoved += Math.abs(dx) + Math.abs(dy);
    }
  }

  function endPointer(e, cancelled) {
    if (!State.activePointers.has(e.pointerId)) return;
    const wasDragging = State.dragging && e.pointerId === State.dragPointerId;
    const countBefore = State.activePointers.size;
    State.activePointers.delete(e.pointerId);

    if (State.mode !== 'explore') return;

    if (countBefore >= 2) {
      // 双指手势结束
      State.pinchStartDist = 0;
      State.dragging = false;
      State.dragPointerId = null;
      body.classList.remove('is-dragging');
      return;
    }

    if (wasDragging) {
      State.dragging = false;
      State.dragPointerId = null;
      body.classList.remove('is-dragging');
      const now = performance.now() / 1000;
      const duration = now - State.tapStartAt;
      // 触屏双击 = 暂停 / 继续
      if (!cancelled && e.pointerType === 'touch' && State.tapMoved < 14 && duration < 0.32) {
        if (now - lastTapAt < 0.34) {
          toggleTour();
          lastTapAt = -99;
        } else {
          lastTapAt = now;
        }
      }
      // 如果松手前几乎没动，不保留惯性
      if (State.tapMoved < 6) {
        State.yawVel = 0;
        State.pitchVel = 0;
      }
    }
  }

  function onWheel(e) {
    if (State.mode === 'poster') {
      e.preventDefault();
      enterExplore();
      return;
    }
    if (State.mode !== 'explore') return;
    e.preventDefault();
    const raw = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
    const k = e.ctrlKey ? 0.008 : 0.00115;
    State.zoomTarget = clamp(State.zoomTarget * Math.exp(-raw * k), TOUR.zoomMin, TOUR.zoomMax);
    State.lastInteractAt = State.time;
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target && e.target.closest && e.target.closest('button');
    if (State.mode === 'poster') {
      if (onButton) return;
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'ArrowRight') {
        e.preventDefault();
        enterExplore();
      }
      return;
    }
    if (State.mode !== 'explore') return;
    if (onButton) return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleTour();
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault();
      State.zoomTarget = clamp(State.zoomTarget * 1.12, TOUR.zoomMin, TOUR.zoomMax);
      State.lastInteractAt = State.time;
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      State.zoomTarget = clamp(State.zoomTarget / 1.12, TOUR.zoomMin, TOUR.zoomMax);
      State.lastInteractAt = State.time;
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.code === 'Escape' || e.code === 'KeyR') {
      // 浏览器全屏时 Esc 已被占用；非全屏时 Esc 返回插画
      if (!document.fullscreenElement) returnToPoster();
    }
  }

  function onDoubleClick(e) {
    if (State.mode !== 'explore') return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    toggleTour();
  }

  function onVisibilityChange() {
    // 回到标签页时重置时间基准，避免首帧 dt 过大
    State.lastFrame = performance.now() / 1000;
    lastRawMs = performance.now();
    resetPerf(1.6);
  }

  function bindEvents() {
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', () => window.setTimeout(onResize, 240), { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', (e) => endPointer(e, false), { passive: true });
    window.addEventListener('pointercancel', (e) => endPointer(e, true), { passive: true });
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('dblclick', onDoubleClick);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('contextmenu', (e) => {
      if (e.target && e.target.closest && e.target.closest('#app')) e.preventDefault();
    });

    if (els.btnTour) els.btnTour.addEventListener('click', (e) => { e.stopPropagation(); toggleTour(); });
    if (els.btnSpeed) els.btnSpeed.addEventListener('click', (e) => { e.stopPropagation(); cycleSpeed(); });
    if (els.btnPoster) els.btnPoster.addEventListener('click', (e) => { e.stopPropagation(); returnToPoster(); });
    if (els.btnFull) els.btnFull.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
    if (els.posterHint) {
      els.posterHint.addEventListener('keydown', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          enterExplore();
        }
      });
    }
    document.addEventListener('fullscreenchange', () => {
      if (els.btnFull) {
        const label = els.btnFull.querySelector('.btn-label');
        if (label) label.textContent = document.fullscreenElement ? '退出' : '全屏';
      }
    });
    const retry = document.getElementById('fatalRetry');
    if (retry) retry.addEventListener('click', () => window.location.reload());
  }

  /* ------------------------------------------------------------
   * 7.7 主循环
   * ------------------------------------------------------------ */
  function applyWarpOverlay(p, strength) {
    const wv = Math.sin(Math.PI * clamp(p, 0, 1));
    els.warp.style.opacity = (wv * strength).toFixed(3);
    els.warp.style.transform = `scale(${(0.82 + wv * 0.46).toFixed(3)}) rotate(${(p * 20).toFixed(2)}deg)`;
    World.setWarp(wv * (strength / 0.36));
  }

  function loop(nowMs) {
    window.requestAnimationFrame(loop);
    const now = nowMs / 1000;
    let dt = now - State.lastFrame;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    State.lastFrame = now;
    State.time += dt;
    const time = State.time;
    const rawDt = clamp((nowMs - (lastRawMs || nowMs)) / 1000, 0, 0.25);
    lastRawMs = nowMs;

    if (State.mode === 'poster') {
      Poster.render(0, time);
      return;
    }

    World.update(dt, time);

    if (State.mode === 'transition') {
      State.transitionT += dt;
      const dur = CONFIG.transition.enterDuration;
      const p = clamp(State.transitionT / dur, 0, 1);
      updateTransitionCamera(p);
      Poster.render(p, time);
      applyWarpOverlay(p, 0.34);
      const flash = Math.exp(-Math.pow((p - 0.155) / 0.105, 2)) * 0.46 * smoothstep(0.0, 0.045, p) * (1 - smoothstep(0.68, 0.96, p));
      els.flash.style.opacity = flash.toFixed(3);
      World.render();
      if (p >= 1) {
        finishEnter();
      }
      return;
    }

    if (State.mode === 'returning') {
      State.returnT += dt;
      const dur = CONFIG.transition.returnDuration;
      const p = clamp(State.returnT / dur, 0, 1);
      const e = easeInOutCubic(p);
      updateReturnCamera(p);
      Poster.render(1 - e, time);
      applyWarpOverlay(1 - e, 0.26);
      const flash = Math.exp(-Math.pow((p - 0.4) / 0.17, 2)) * 0.26 * (1 - smoothstep(0.8, 0.98, p));
      els.flash.style.opacity = flash.toFixed(3);
      World.render();
      if (p >= 1) finishReturn();
      return;
    }

    // explore
    State.stageTime += dt;
    updateExploreCamera(dt);
    updateHUD();
    World.render();

    // 帧率过低时自动降低渲染精度，换取更顺滑的镜头
    if (!document.hidden) {
      if (Perf.warmup > 0) {
        Perf.warmup -= rawDt;
      } else {
        Perf.t += rawDt;
        Perf.frames++;
        if (Perf.t >= 2.2) {
          const fps = Perf.frames / Perf.t;
          if (fps < 34 && State.dprScale > 0.5 && Perf.reductions < 3) {
            State.dprScale = Math.max(0.5, State.dprScale * 0.82);
            resizeAll(false);
            Perf.reductions++;
            Perf.warmup = 1.2;
          }
          Perf.t = 0;
          Perf.frames = 0;
        }
      }
    } else {
      Perf.t = 0;
      Perf.frames = 0;
    }
  }

  /* ------------------------------------------------------------
   * 7.8 启动
   * ------------------------------------------------------------ */
  function finishBoot() {
    setIntroCamera();
    World.update(0, 0);
    World.render();
    Poster.render(0, 0);
    window.requestAnimationFrame(() => {
      State.mode = 'poster';
      State.lastFrame = performance.now() / 1000;
      body.classList.remove('is-loading');
      body.classList.add('is-ready', 'is-poster');
      syncTourButton();
      syncSpeedButton();
      window.requestAnimationFrame(loop);
      // 可选：?enter=1 自动入场，方便投放或录屏
      try {
        const qp = new URLSearchParams(window.location.search);
        if (qp.get('enter') === '1') window.setTimeout(() => { if (State.mode === 'poster') enterExplore(); }, 1100);
      } catch (err) { /* ignore */ }
    });
  }

  /** 把 CONFIG.brand 的街景名称写进页面，改配置即可改名 */
  function applyBrandConfig() {
    const brand = CONFIG.brand || {};
    const setText = (sel, text) => {
      if (text == null) return;
      $$(sel).forEach((el) => { el.textContent = text; });
    };
    setText('.h1-cn', brand.title);
    setText('.h1-en', brand.english);
    setText('.brand-text strong', brand.title);
    setText('.brand-text small', brand.english);
    setText('.loader-inner strong', brand.title);
    setText('.hint-copy strong', brand.hint);
    setText('.hud-place small', brand.roadEn);
    const place = $('.hud-place strong');
    if (place && brand.road) place.innerHTML = brand.road.replace(/\s*·\s*/, ' <i>·</i> ');
    if (brand.title) document.title = `${brand.title} · ${brand.english || 'The Bund After Dark'}`;
  }

  function boot() {
    try {
      applyBrandConfig();
      const w = Math.max(320, window.innerWidth || 1280);
      const h = Math.max(320, window.innerHeight || 720);
      State.width = w;
      State.height = h;
      State.isMobile = window.matchMedia('(max-width: 720px), (pointer: coarse)').matches;
      State.dpr = computeDpr(w, h);
      els.poster.width = Math.round(w * State.dpr);
      els.poster.height = Math.round(h * State.dpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      setIntroCamera();

      Poster.build();
      Poster.render(0, 0);

      World.init(els.gl, camera);
      World.resize(w, h, State.dpr);
      World.update(0, 0);
      World.render();

      bindEvents();
      State.time = 0;
      State.lastFrame = performance.now() / 1000;
      State.mode = 'loading';
      bootTime = performance.now();

      // 调试 / 自动化入口（不影响正常使用）
      window.__BUND__ = {
        State, CONFIG, PALETTE, World, Poster, camera,
        enterExplore, returnToPoster, toggleTour, cycleSpeed,
        setTourPhase: (p) => { State.tourP = mod(p, 1); }
      };

      // 给首帧编译与字体一点时间，同时保证加载动画至少出现一小会儿
      window.setTimeout(finishBoot, 700);
    } catch (err) {
      console.error('[外滩夜行] 初始化失败：', err);
      showFatal('初始化 3D 场景时遇到问题：' + (err && err.message ? err.message : '未知错误') + '。请尝试刷新或更换 Chrome / Edge / Safari。');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
