(() => {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("lilyCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  const statusText = document.getElementById("statusText");
  const dedicationText = document.getElementById("dedicationText");

  const IS_LE = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

  function packRGB(r, g, b) {
    return IS_LE
      ? (255 << 24) | (b << 16) | (g << 8) | r
      : (r << 24) | (g << 16) | (b << 8) | 255;
  }

  function lerpColor(c1, c2, t) {
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return [
      (c1[0] + (c2[0] - c1[0]) * k) | 0,
      (c1[1] + (c2[1] - c1[1]) * k) | 0,
      (c1[2] + (c2[2] - c1[2]) * k) | 0,
    ];
  }

  const BAYER_4X4 = [
    [0 / 16, 8 / 16, 2 / 16, 10 / 16],
    [12 / 16, 4 / 16, 14 / 16, 6 / 16],
    [3 / 16, 11 / 16, 1 / 16, 9 / 16],
    [15 / 16, 7 / 16, 13 / 16, 5 / 16],
  ];

  const PAL = {
    wallDark: [110, 92, 78],
    wallMid: [158, 134, 114],
    wallWarm: [188, 158, 132],
    sunBeam: [242, 168, 86],
    sunBeamBright: [251, 192, 109],
    mullion: [176, 126, 90],
    stemDark: [66, 88, 28],
    stemLight: [154, 166, 58],
    leafShadow: [35, 48, 15],
    leafMid: [82, 104, 34],
    leafRim: [194, 178, 60],
    budShadow: [70, 94, 28],
    budMid: [152, 174, 62],
    budRim: [232, 218, 104],
    budTip: [142, 90, 42],
    petalShadow: [164, 140, 120],
    petalMid: [232, 216, 196],
    petalBright: [250, 238, 218],
    petalGold: [248, 184, 98],
    petalGoldRim: [255, 218, 138],
    throat: [188, 202, 104],
    filament: [192, 206, 104],
    antherDark: [96, 28, 10],
    antherLight: [154, 52, 18],
    pistil: [162, 186, 72],
    outline: packRGB(74, 56, 42),
    leafOutline: packRGB(34, 38, 16),
    dustDim: packRGB(218, 178, 126),
    dustBright: packRGB(255, 232, 176),
    sparkle: [packRGB(255, 242, 196), packRGB(255, 207, 125), packRGB(255, 255, 255)],
  };

  const SPRITE_SIZE = 320;
  const SPRITE_HALF = 160;
  const localColor = new Uint32Array(SPRITE_SIZE * SPRITE_SIZE);
  const localDepth = new Float32Array(SPRITE_SIZE * SPRITE_SIZE).fill(-9999);
  let lMinX = SPRITE_SIZE;
  let lMinY = SPRITE_SIZE;
  let lMaxX = -1;
  let lMaxY = -1;

  // 5 lilies + 1 green bud pre-baked with tight bounding boxes
  const bakedSprites = Array.from({ length: 6 }, () => new Uint32Array(SPRITE_SIZE * SPRITE_SIZE));
  const bakedBounds = Array.from({ length: 6 }, () => ({ minX: 0, minY: 0, maxX: -1, maxY: -1 }));
  const tempBudBuf = new Uint32Array(SPRITE_SIZE * SPRITE_SIZE);
  const tempBudBounds = { minX: 0, minY: 0, maxX: -1, maxY: -1 };
  const leavesBounds = { minX: 0, minY: 0, maxX: -1, maxY: -1 };

  let sMinX = 0;
  let sMinY = 0;
  let sMaxX = -1;
  let sMaxY = -1;

  let gridW = 180;
  let gridH = 380;
  let imageData = null;
  let frameBuf = null;
  let bgCache = null;
  let leavesCache = null;
  let growingLeavesBuf = null;
  let sceneColor = null;
  let sceneDepth = null;

  const LILY_CONFIGS = [
    {
      template: "leftGrace",
      rx: 0.1,
      ry: 0.29,
      scale: 0.82,
      rot: 0.15,
      delay: 0.44,
      swayAmp: 0.75,
      swayPhase: 0.2,
    },
    {
      template: "leftGrace",
      rx: 0.23,
      ry: 0.48,
      scale: 1.04,
      rot: -0.08,
      delay: 0.42,
      swayAmp: 0.9,
      swayPhase: 1.0,
    },
    {
      template: "rightHero",
      rx: 0.65,
      ry: 0.51,
      scale: 1.24,
      rot: 0.02,
      delay: 0.4,
      swayAmp: 1.05,
      swayPhase: 1.8,
    },
    {
      template: "leftGrace",
      rx: 0.28,
      ry: 0.72,
      scale: 1.28,
      rot: -0.22,
      delay: 0.46,
      swayAmp: 0.85,
      swayPhase: 2.5,
    },
    {
      template: "rightHero",
      rx: 0.73,
      ry: 0.74,
      scale: 1.32,
      rot: 0.18,
      delay: 0.48,
      swayAmp: 0.95,
      swayPhase: 3.1,
    },
  ];

  const BUD_POS = { rx: 0.37, ry: 0.36, swayAmp: 0.85, swayPhase: 0.65 };

  const state = {
    progress: 0,
    targetProgress: 0,
    wobble: 0,
    bakedReady: false,
    leavesBaked: false,
    particles: [],
    dustMotes: Array.from({ length: 14 }, (_, i) => ({
      rx: ((i * 29 + 11) % 92) / 100 + 0.04,
      ry: ((i * 37 + 7) % 88) / 100 + 0.06,
      phase: i * 1.15,
    })),
  };

  function allocateBuffers() {
    imageData = ctx.createImageData(gridW, gridH);
    frameBuf = new Uint32Array(imageData.data.buffer);
    bgCache = new Uint32Array(gridW * gridH);
    leavesCache = new Uint32Array(gridW * gridH);
    growingLeavesBuf = new Uint32Array(gridW * gridH);
    sceneColor = new Uint32Array(gridW * gridH);
    sceneDepth = new Float32Array(gridW * gridH).fill(-9999);
    sMinX = gridW;
    sMinY = gridH;
    sMaxX = -1;
    sMaxY = -1;
    state.bakedReady = false;
    state.leavesBaked = false;
    bakeBackground();
  }

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    // Finer pixel scale (~2px on phones) with minimum 160px grid
    const pixelScale = Math.max(2, Math.floor(Math.min(vw, vh) / 180));
    const nextW = Math.max(160, Math.ceil(vw / pixelScale));
    const nextH = Math.max(160, Math.ceil(vh / pixelScale));

    if (!imageData || nextW !== gridW || nextH !== gridH) {
      gridW = nextW;
      gridH = nextH;
      canvas.width = gridW;
      canvas.height = gridH;
      ctx.imageSmoothingEnabled = false;
      allocateBuffers();
    }
  }

  function bakeBackground() {
    for (let y = 0; y < gridH; y++) {
      const ny = y / Math.max(1, gridH - 1);
      const rowOffset = y * gridW;
      const bRow = BAYER_4X4[y & 3];

      for (let x = 0; x < gridW; x++) {
        const nx = x / Math.max(1, gridW - 1);
        const threshold = bRow[x & 3];

        const grad = Math.max(0, Math.min(1, nx * 0.56 + (1 - ny) * 0.44));
        let rgb;
        if (grad < 0.5) {
          rgb = grad * 2 > threshold ? PAL.wallMid : PAL.wallDark;
        } else {
          rgb = (grad - 0.5) * 2 > threshold ? PAL.wallWarm : PAL.wallMid;
        }

        const beamLeft = 0.86 - ny * 0.14;
        const beamRight = 1.02;
        const beamTop = 0.03 + (1 - nx) * 0.1;
        const beamBottom = 0.56 - (1 - nx) * 0.07;

        if (nx > beamLeft && nx < beamRight && ny > beamTop && ny < beamBottom) {
          const edgeFade = Math.min(
            1,
            (nx - beamLeft) / 0.06,
            (ny - beamTop) / 0.04,
            (beamBottom - ny) / 0.06
          );

          const inMullion = ny > 0.34 - (1 - nx) * 0.06 && ny < 0.4 - (1 - nx) * 0.06;
          const inCornerShadow = nx > 0.93 && ny > 0.41 && ny < 0.53;

          if (edgeFade > threshold) {
            if (inMullion || inCornerShadow) {
              rgb = lerpColor(rgb, PAL.mullion, 0.72);
            } else {
              const warmT = (1 - ny) * 0.5 + nx * 0.5;
              rgb = warmT > 0.74 + threshold * 0.12 ? PAL.sunBeamBright : PAL.sunBeam;
            }
          }
        }

        bgCache[rowOffset + x] = packRGB(rgb[0], rgb[1], rgb[2]);
      }
    }
    state.bakedReady = false;
  }

  let audioCtx = null;

  function ensureAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playChime(notes, stepSec = 0.07) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now + idx * stepSec);
      gain.gain.setValueAtTime(0.0001, now + idx * stepSec);
      gain.gain.exponentialRampToValueAtTime(0.03, now + idx * stepSec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * stepSec + stepSec * 1.9);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec * 2);
    });
  }

  function spawnSparkles(count, originX, originY, spreadX = 14, spreadY = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.7;
      const speed = 0.12 + Math.random() * 0.28;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spreadX,
        y: originY + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.12,
        life: 1,
        decay: 0.016 + Math.random() * 0.012,
        cross: Math.random() > 0.55,
        color: PAL.sparkle[i % PAL.sparkle.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    spawnSparkles(10, tapX, tapY, 10, 10);

    if (state.targetProgress < 0.5) {
      state.targetProgress = 1;
      state.wobble = 0.65;
      statusText.classList.add("is-hidden");
      spawnSparkles(18, gridW * 0.45, gridH * 0.65, 36, 36);
      playChime([392.0, 493.88, 587.33, 783.99], 0.08);
    } else {
      state.wobble = 0.65;
      spawnSparkles(12, gridW * 0.55, gridH * 0.58, 30, 30);
      playChime([659.25, 880.0, 1108.73], 0.055);
    }
  }

  function getSwayOffset(timeSec, amp, phase) {
    const gentleBreeze = Math.sin(timeSec * 0.85 + phase) * amp;
    const softPulse = Math.sin(timeSec * 2.2 + phase) * state.wobble * (amp * 0.85);
    return {
      dx: gentleBreeze + softPulse,
      dy: Math.cos(timeSec * 0.7 + phase) * (amp * 0.35),
    };
  }

  function clearSceneBuffer() {
    if (sMaxX >= sMinX) {
      const x0 = Math.max(0, sMinX);
      const x1 = Math.min(gridW - 1, sMaxX);
      const y0 = Math.max(0, sMinY);
      const y1 = Math.min(gridH - 1, sMaxY);
      for (let y = y0; y <= y1; y++) {
        const row = y * gridW;
        for (let x = x0; x <= x1; x++) {
          sceneColor[row + x] = 0;
          sceneDepth[row + x] = -9999;
        }
      }
    }
    sMinX = gridW;
    sMinY = gridH;
    sMaxX = -1;
    sMaxY = -1;
  }

  function clearLocalBuffer() {
    if (lMaxX >= lMinX) {
      const x0 = Math.max(0, lMinX);
      const x1 = Math.min(SPRITE_SIZE - 1, lMaxX);
      const y0 = Math.max(0, lMinY);
      const y1 = Math.min(SPRITE_SIZE - 1, lMaxY);
      for (let y = y0; y <= y1; y++) {
        const row = y * SPRITE_SIZE;
        for (let x = x0; x <= x1; x++) {
          localColor[row + x] = 0;
          localDepth[row + x] = -9999;
        }
      }
    }
    lMinX = SPRITE_SIZE;
    lMinY = SPRITE_SIZE;
    lMaxX = -1;
    lMaxY = -1;
  }

  function putScenePixel(x, y, col, depth) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= gridW || iy < 0 || iy >= gridH) return;
    const idx = iy * gridW + ix;
    if (depth >= sceneDepth[idx]) {
      sceneDepth[idx] = depth;
      sceneColor[idx] = col;
      if (ix < sMinX) sMinX = ix;
      if (ix > sMaxX) sMaxX = ix;
      if (iy < sMinY) sMinY = iy;
      if (iy > sMaxY) sMaxY = iy;
    }
  }

  function putLocalPixel(x, y, col, depth) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= SPRITE_SIZE || iy < 0 || iy >= SPRITE_SIZE) return;
    const idx = iy * SPRITE_SIZE + ix;
    if (depth >= localDepth[idx]) {
      localDepth[idx] = depth;
      localColor[idx] = col;
      if (ix < lMinX) lMinX = ix;
      if (ix > lMaxX) lMaxX = ix;
      if (iy < lMinY) lMinY = iy;
      if (iy > lMaxY) lMaxY = iy;
    }
  }

  function drawCurvedStem(x0, y0, cx, cy, x1, y1, grow, thickness, depth) {
    if (grow <= 0.01) return;
    const steps = Math.max(80, Math.ceil(gridH * 0.4));
    const maxStep = Math.floor(steps * grow);
    const colDark = packRGB(PAL.stemDark[0], PAL.stemDark[1], PAL.stemDark[2]);
    const colLight = packRGB(PAL.stemLight[0], PAL.stemLight[1], PAL.stemLight[2]);

    for (let i = 0; i <= maxStep; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const px = inv * inv * x0 + 2 * inv * u * cx + u * u * x1;
      const py = inv * inv * y0 + 2 * inv * u * cy + u * u * y1;
      for (let ox = 0; ox < thickness; ox++) {
        putScenePixel(px + ox, py, ox >= thickness * 0.5 ? colLight : colDark, depth);
      }
    }
  }

  function drawArchingLeaf(bx, by, angle, len, curl, grow, depth, maxHalfW) {
    if (grow <= 0.01) return;
    const steps = Math.max(56, Math.ceil(len * 1.1));
    const maxStep = Math.floor(steps * grow);
    const colShadow = packRGB(PAL.leafShadow[0], PAL.leafShadow[1], PAL.leafShadow[2]);
    const colMid = packRGB(PAL.leafMid[0], PAL.leafMid[1], PAL.leafMid[2]);
    const colRim = packRGB(PAL.leafRim[0], PAL.leafRim[1], PAL.leafRim[2]);

    for (let i = 0; i <= maxStep; i++) {
      const u = i / steps;
      const curAngle = angle + curl * u;
      const dist = len * u;
      const cx = bx + Math.cos(curAngle) * dist;
      const cy = by + Math.sin(curAngle) * dist;

      const halfW = Math.max(0.5, Math.sin(Math.pow(u, 0.78) * Math.PI) * maxHalfW);
      const nx = -Math.sin(curAngle);
      const ny = Math.cos(curAngle);
      const stepsW = Math.ceil(halfW * 1.4);

      for (let w = -stepsW; w <= stepsW; w++) {
        const v = w * 0.72;
        if (Math.abs(v) > halfW) continue;
        const px = cx + nx * v;
        const py = cy + ny * v;
        const lightVal = (-ny * v * 0.8 + nx * v * 0.5) / Math.max(0.5, halfW);
        let col = colMid;
        if (lightVal > 0.35) col = colRim;
        else if (lightVal < -0.25) col = colShadow;
        putScenePixel(px, py, col, depth + u * 0.15);
      }
    }
  }

  function renderLeavesToBuffer(leafGrow, unit, timeSec, targetBuf) {
    clearSceneBuffer();

    if (leafGrow > 0.01) {
      const easeL = 1 - Math.pow(1 - leafGrow, 2.2);
      const leafSway = Math.sin(timeSec * 0.85) * 0.02 * easeL;

      const leaves = [
        { bx: 0.1, by: 0.88, angle: -0.52, len: 56, curl: 0.72, w: 3.8, d: -1.2 },
        { bx: 0.16, by: 0.96, angle: -0.32, len: 50, curl: 0.56, w: 3.4, d: -1.0 },
        { bx: 0.05, by: 0.76, angle: -0.68, curl: 0.68, len: 46, w: 3.2, d: -2.0 },
        { bx: 0.04, by: 0.94, angle: -1.05, curl: 0.58, len: 40, w: 3.0, d: -2.4 },
        { bx: 0.07, by: 0.66, angle: -2.35, curl: -0.4, len: 28, w: 2.6, d: -3.5 },
        { bx: 0.16, by: 0.99, angle: -2.15, curl: -0.44, len: 32, w: 2.8, d: -3.0 },
        { bx: 0.34, by: 0.86, angle: -0.38, curl: 0.62, len: 44, w: 3.2, d: -1.6 },
        { bx: 0.44, by: 0.95, angle: -0.05, curl: 0.42, len: 36, w: 3.0, d: -1.3 },
        { bx: -0.02, by: 0.88, angle: -1.55, curl: -0.45, len: 26, w: 2.6, d: -3.8 },
      ];

      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        drawArchingLeaf(
          gridW * lf.bx,
          gridH * lf.by,
          lf.angle + leafSway,
          lf.len * unit,
          lf.curl,
          easeL,
          lf.d,
          lf.w * unit
        );
      }
    }

    if (sMaxX < sMinX) {
      leavesBounds.minX = 0;
      leavesBounds.minY = 0;
      leavesBounds.maxX = -1;
      leavesBounds.maxY = -1;
      return;
    }

    const x0 = Math.max(0, sMinX - 1);
    const x1 = Math.min(gridW - 1, sMaxX + 1);
    const y0 = Math.max(0, sMinY - 1);
    const y1 = Math.min(gridH - 1, sMaxY + 1);
    leavesBounds.minX = x0;
    leavesBounds.minY = y0;
    leavesBounds.maxX = x1;
    leavesBounds.maxY = y1;

    for (let y = y0; y <= y1; y++) {
      const row = y * gridW;
      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const col = sceneColor[idx];
        if (col !== 0) {
          targetBuf[idx] = col;
        } else if (
          (x > 0 && sceneColor[idx - 1] !== 0) ||
          (x < gridW - 1 && sceneColor[idx + 1] !== 0) ||
          (y > 0 && sceneColor[idx - gridW] !== 0) ||
          (y < gridH - 1 && sceneColor[idx + gridW] !== 0)
        ) {
          targetBuf[idx] = PAL.leafOutline;
        } else {
          targetBuf[idx] = 0;
        }
      }
    }
  }

  function blitLeavesToFrame(srcBuf) {
    if (leavesBounds.maxX < leavesBounds.minX) return;
    for (let y = leavesBounds.minY; y <= leavesBounds.maxY; y++) {
      const row = y * gridW;
      for (let x = leavesBounds.minX; x <= leavesBounds.maxX; x++) {
        const col = srcBuf[row + x];
        if (col !== 0) frameBuf[row + x] = col;
      }
    }
  }

  function renderDynamicStems(stemGrow, unit, swayOffsets) {
    if (stemGrow <= 0.01) return;
    const easeF = 1 - Math.pow(1 - stemGrow, 2.2);
    const stemW = Math.max(2, Math.round(2.1 * unit));

    clearSceneBuffer();

    drawCurvedStem(
      gridW * 0.14,
      gridH + 2,
      gridW * 0.44,
      gridH * 0.78,
      gridW * LILY_CONFIGS[2].rx + swayOffsets[2].dx,
      gridH * LILY_CONFIGS[2].ry + swayOffsets[2].dy,
      easeF,
      stemW,
      -5
    );
    drawCurvedStem(
      gridW * 0.08,
      gridH + 2,
      gridW * 0.22,
      gridH * 0.68,
      gridW * BUD_POS.rx + swayOffsets[5].dx,
      gridH * BUD_POS.ry + swayOffsets[5].dy,
      easeF,
      stemW,
      -4
    );
    drawCurvedStem(
      gridW * 0.02,
      gridH + 2,
      gridW * 0.08,
      gridH * 0.72,
      gridW * LILY_CONFIGS[1].rx + swayOffsets[1].dx,
      gridH * LILY_CONFIGS[1].ry + swayOffsets[1].dy,
      easeF,
      Math.max(2, stemW - 1),
      -6
    );
    drawCurvedStem(
      -gridW * 0.02,
      gridH + 2,
      gridW * 0.02,
      gridH * 0.64,
      gridW * LILY_CONFIGS[0].rx + swayOffsets[0].dx,
      gridH * LILY_CONFIGS[0].ry + swayOffsets[0].dy,
      easeF,
      Math.max(2, stemW - 1),
      -7
    );
    drawCurvedStem(
      gridW * 0.05,
      gridH + 2,
      gridW * 0.16,
      gridH * 0.9,
      gridW * LILY_CONFIGS[3].rx + swayOffsets[3].dx,
      gridH * LILY_CONFIGS[3].ry + swayOffsets[3].dy,
      easeF,
      stemW,
      -3.5
    );
    drawCurvedStem(
      gridW * 0.18,
      gridH + 2,
      gridW * 0.48,
      gridH * 0.92,
      gridW * LILY_CONFIGS[4].rx + swayOffsets[4].dx,
      gridH * LILY_CONFIGS[4].ry + swayOffsets[4].dy,
      easeF,
      stemW,
      -3.2
    );

    if (sMaxX < sMinX) return;
    const x0 = Math.max(0, sMinX - 1);
    const x1 = Math.min(gridW - 1, sMaxX + 1);
    const y0 = Math.max(0, sMinY - 1);
    const y1 = Math.min(gridH - 1, sMaxY + 1);

    for (let y = y0; y <= y1; y++) {
      const row = y * gridW;
      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const col = sceneColor[idx];
        if (col !== 0) {
          frameBuf[idx] = col;
        } else if (
          (x > 0 && sceneColor[idx - 1] !== 0) ||
          (x < gridW - 1 && sceneColor[idx + 1] !== 0) ||
          (y > 0 && sceneColor[idx - gridW] !== 0) ||
          (y < gridH - 1 && sceneColor[idx + gridW] !== 0)
        ) {
          frameBuf[idx] = PAL.leafOutline;
        }
      }
    }
  }

  function bakeLocalWithOutline(outlineCol, outBuf, boundOut) {
    if (lMaxX < lMinX) {
      if (boundOut) {
        boundOut.minX = 0;
        boundOut.minY = 0;
        boundOut.maxX = -1;
        boundOut.maxY = -1;
      }
      return;
    }

    const minX = Math.max(0, lMinX - 1);
    const minY = Math.max(0, lMinY - 1);
    const maxX = Math.min(SPRITE_SIZE - 1, lMaxX + 1);
    const maxY = Math.min(SPRITE_SIZE - 1, lMaxY + 1);

    for (let y = minY; y <= maxY; y++) {
      const row = y * SPRITE_SIZE;
      for (let x = minX; x <= maxX; x++) {
        const idx = row + x;
        const col = localColor[idx];
        if (col !== 0) {
          outBuf[idx] = col;
        } else if (
          (x > 0 && localColor[idx - 1] !== 0) ||
          (x < SPRITE_SIZE - 1 && localColor[idx + 1] !== 0) ||
          (y > 0 && localColor[idx - SPRITE_SIZE] !== 0) ||
          (y < SPRITE_SIZE - 1 && localColor[idx + SPRITE_SIZE] !== 0)
        ) {
          outBuf[idx] = outlineCol;
        } else {
          outBuf[idx] = 0;
        }
      }
    }

    if (boundOut) {
      boundOut.minX = minX;
      boundOut.minY = minY;
      boundOut.maxX = maxX;
      boundOut.maxY = maxY;
    }
  }

  function blitSpriteBuffer(srcBuf, bounds, dstCx, dstCy) {
    if (bounds.maxX < bounds.minX) return;
    const ox = Math.round(dstCx) - SPRITE_HALF;
    const oy = Math.round(dstCy) - SPRITE_HALF;

    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const gy = oy + y;
      if (gy < 0 || gy >= gridH) continue;
      const dstRow = gy * gridW;
      const srcRow = y * SPRITE_SIZE;

      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        const gx = ox + x;
        if (gx < 0 || gx >= gridW) continue;
        const col = srcBuf[srcRow + x];
        if (col !== 0) {
          frameBuf[dstRow + gx] = col;
        }
      }
    }
  }

  // Smooth spring-unfold reveal for pre-baked flower sprites (keeps exact flower design crisp)
  function blitSpriteUnfold(srcBuf, bounds, dstCx, dstCy, lp) {
    if (bounds.maxX < bounds.minX || lp <= 0.01) return;
    if (lp >= 0.995) {
      blitSpriteBuffer(srcBuf, bounds, dstCx, dstCy);
      return;
    }

    // Smooth easeOutBack spring scale + gentle twist-open rotation
    const c1 = 1.45;
    const c3 = c1 + 1;
    const inv = lp - 1;
    const scale = Math.max(0.08, 1 + c3 * inv * inv * inv + c1 * inv * inv);
    const rot = -0.42 * Math.pow(1 - lp, 1.7);

    const cosR = Math.cos(rot) / scale;
    const sinR = Math.sin(rot) / scale;

    const halfW = Math.max(Math.abs(bounds.minX - SPRITE_HALF), Math.abs(bounds.maxX - SPRITE_HALF));
    const halfH = Math.max(Math.abs(bounds.minY - SPRITE_HALF), Math.abs(bounds.maxY - SPRITE_HALF));
    const radius = Math.ceil(Math.hypot(halfW, halfH) * scale) + 2;

    const cx = Math.round(dstCx);
    const cy = Math.round(dstCy);
    const minGy = Math.max(0, cy - radius);
    const maxGy = Math.min(gridH - 1, cy + radius);
    const minGx = Math.max(0, cx - radius);
    const maxGx = Math.min(gridW - 1, cx + radius);

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = gy - cy;
      const dstRow = gy * gridW;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = gx - cx;
        const sx = Math.round(SPRITE_HALF + dx * cosR + dy * sinR);
        const sy = Math.round(SPRITE_HALF - dx * sinR + dy * cosR);
        if (sx < bounds.minX || sx > bounds.maxX || sy < bounds.minY || sy > bounds.maxY) continue;
        const col = srcBuf[sy * SPRITE_SIZE + sx];
        if (col !== 0) {
          frameBuf[dstRow + gx] = col;
        }
      }
    }
  }

  function buildTallGreenBud(prog, unit, outBuf, boundOut) {
    const ease = 1 - Math.pow(1 - prog, 2.4);

    clearLocalBuffer();

    const budLen = 28 * unit * (0.2 + 0.8 * ease);
    const maxW = 5.4 * unit * (0.35 + 0.65 * ease);
    const tiltAngle = -Math.PI / 2 + 0.14;
    const cosA = Math.cos(tiltAngle);
    const sinA = Math.sin(tiltAngle);
    const nx = -sinA;
    const ny = cosA;

    const cShadow = packRGB(PAL.budShadow[0], PAL.budShadow[1], PAL.budShadow[2]);
    const cMid = packRGB(PAL.budMid[0], PAL.budMid[1], PAL.budMid[2]);
    const cRim = packRGB(PAL.budRim[0], PAL.budRim[1], PAL.budRim[2]);
    const cTip = packRGB(PAL.budTip[0], PAL.budTip[1], PAL.budTip[2]);

    const budSteps = Math.max(54, Math.ceil(budLen * 1.15));
    for (let i = 0; i <= budSteps; i++) {
      const u = i / budSteps;
      const dist = budLen * u;
      const cx = SPRITE_HALF + cosA * dist;
      const cy = SPRITE_HALF + sinA * dist;
      const halfW = Math.max(0.45, Math.sin(Math.pow(u, 0.66) * Math.PI) * maxW);
      const wSteps = Math.ceil(halfW * 1.45);

      for (let ws = -wSteps; ws <= wSteps; ws++) {
        const v = (ws / Math.max(wSteps, 1)) * halfW;
        if (Math.abs(v) > halfW) continue;
        const px = cx + nx * v;
        const py = cy + ny * v;
        const ratio = v / Math.max(halfW, 0.5);
        const rib = Math.sin(ratio * Math.PI * 3.5);
        const light = ratio * 0.75 + rib * 0.25;

        let col = cMid;
        if (light > 0.35) col = cRim;
        else if (light < -0.25) col = cShadow;
        putLocalPixel(px, py, col, 1 - Math.abs(ratio));
      }
    }

    putLocalPixel(SPRITE_HALF + cosA * budLen, SPRITE_HALF + sinA * budLen, cTip, 2);
    bakeLocalWithOutline(PAL.leafOutline, outBuf, boundOut);
  }

  function drawBezierPetal(scale, cosR, sinR, spec, colors) {
    const s = scale;
    const x0 = 0;
    const y0 = 0;
    const c1x = spec.c1[0] * s;
    const c1y = spec.c1[1] * s;
    const c2x = spec.c2[0] * s;
    const c2y = spec.c2[1] * s;
    const x1 = spec.tip[0] * s;
    const y1 = spec.tip[1] * s;

    const approxLen = Math.hypot(x1 - x0, y1 - y0) + Math.hypot(c1x, c1y) * 0.4;
    const uSteps = Math.max(42, Math.ceil(approxLen * 1.1));
    const maxW = spec.w * s;

    for (let i = 0; i <= uSteps; i++) {
      const u = i / uSteps;
      const inv = 1 - u;
      const inv2 = inv * inv;
      const u2 = u * u;

      // Cubic Bezier position
      const bx = 3 * inv2 * u * c1x + 3 * inv * u2 * c2x + u2 * u * x1;
      const by = 3 * inv2 * u * c1y + 3 * inv * u2 * c2y + u2 * u * y1;

      // Smooth tangent vector along Bezier curve
      let tx = 3 * inv2 * (c1x - x0) + 6 * inv * u * (c2x - c1x) + 3 * u2 * (x1 - c2x);
      let ty = 3 * inv2 * (c1y - y0) + 6 * inv * u * (c2y - c1y) + 3 * u2 * (y1 - c2y);
      const tLen = Math.hypot(tx, ty) || 1;
      tx /= tLen;
      ty /= tLen;

      // Rotate into flower orientation
      const rx = bx * cosR - by * sinR;
      const ry = bx * sinR + by * cosR;
      const rtx = tx * cosR - ty * sinR;
      const rty = tx * sinR + ty * cosR;
      const nx = -rty;
      const ny = rtx;

      const halfW = Math.max(0.5, Math.sin(Math.pow(u, 0.72) * Math.PI) * maxW);
      const wSteps = Math.max(2, Math.ceil(halfW * 1.35));
      const baseDepth = spec.z0 + (spec.z1 - spec.z0) * u;

      for (let ws = -wSteps; ws <= wSteps; ws++) {
        const v = (ws / wSteps) * halfW;
        const distRatio = Math.abs(v) / Math.max(halfW, 0.5);
        if (distRatio > 1) continue;

        const sx = SPRITE_HALF + rx + nx * v;
        const sy = SPRITE_HALF + ry + ny * v;
        const ix = Math.round(sx);
        const iy = Math.round(sy);
        const bayer = BAYER_4X4[iy & 3][ix & 3];

        // Gentle concave cup across petal width
        const cupDepth = baseDepth + (1 - distRatio * distRatio) * 0.28;

        // Golden-hour sunlight from upper-right + delicate longitudinal petal veins
        const sunExp = ((sx - SPRITE_HALF) * 0.55 - (sy - SPRITE_HALF) * 0.5) / Math.max(18, approxLen);
        const vein = Math.cos(distRatio * Math.PI * 3.5) * 0.14;
        const rimBoost = distRatio > 0.72 && sunExp > -0.05 ? 0.12 : 0;
        const lightScore = sunExp + vein + spec.lightBias + rimBoost - distRatio * 0.12;

        let col;
        if (u < 0.18) {
          col = colors.throat;
        } else if (lightScore > 0.44 + bayer * 0.12) {
          col = colors.goldRim;
        } else if (lightScore > 0.23 + bayer * 0.12) {
          col = colors.gold;
        } else if (lightScore > 0.04 + bayer * 0.1) {
          col = colors.bright;
        } else if (lightScore < -0.22 - bayer * 0.09) {
          col = colors.shadow;
        } else {
          col = colors.mid;
        }

        putLocalPixel(sx, sy, col, cupDepth);
      }
    }
  }

  function drawCurvedStamen(scale, cosR, sinR, c1, tip, depth, isPistil, unit, colors) {
    const s = scale;
    const c1x = c1[0] * s;
    const c1y = c1[1] * s;
    const tx = tip[0] * s;
    const ty = tip[1] * s;
    const steps = Math.max(18, Math.ceil(Math.hypot(tx, ty) * 1.1));
    const filW = unit > 2.2 ? 1 : 0;

    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const bx = 2 * inv * u * c1x + u * u * tx;
      const by = 2 * inv * u * c1y + u * u * ty;
      const px = SPRITE_HALF + (bx * cosR - by * sinR);
      const py = SPRITE_HALF + (bx * sinR + by * cosR);

      if (u < 0.86 || isPistil) {
        const col = isPistil ? colors.pistil : colors.fil;
        putLocalPixel(px, py, col, depth);
        if (filW) putLocalPixel(px + 1, py, col, depth);
      }
    }

    const endX = SPRITE_HALF + (tx * cosR - ty * sinR);
    const endY = SPRITE_HALF + (tx * sinR + ty * cosR);

    if (isPistil) {
      const pr = Math.max(1, Math.round(unit * 0.72));
      for (let dy = -pr; dy <= pr; dy++) {
        for (let dx = -pr; dx <= pr; dx++) {
          if (dx * dx + dy * dy <= pr * pr + 0.5) {
            putLocalPixel(endX + dx, endY + dy, dx < 0 && dy < 0 ? colors.fil : colors.pistil, depth + 0.5);
          }
        }
      }
    } else {
      // Plump vertical/angled dark rust-brown lily anther like in lilybunga.jpg
      const rx = Math.max(1, Math.round(unit * 0.65));
      const ry = Math.max(2, Math.round(unit * 1.25));
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          if ((dx * dx) / (rx * rx + 0.4) + (dy * dy) / (ry * ry + 0.4) <= 1.0) {
            const col = dx <= 0 && dy < 0 ? colors.antLight : colors.antDark;
            putLocalPixel(endX + dx, endY + dy, col, depth + 0.6);
          }
        }
      }
    }
  }

  function buildFullTrumpetLily(opts, unit, outBuf, boundOut) {
    const scale = opts.scale * unit;
    clearLocalBuffer();

    const cCalyx = packRGB(PAL.stemDark[0], PAL.stemDark[1], PAL.stemDark[2]);
    const cr = Math.max(2, Math.round(1.6 * unit));
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        putLocalPixel(SPRITE_HALF + dx, SPRITE_HALF + dy, cCalyx, -4);
      }
    }

    const colors = {
      shadow: packRGB(PAL.petalShadow[0], PAL.petalShadow[1], PAL.petalShadow[2]),
      mid: packRGB(PAL.petalMid[0], PAL.petalMid[1], PAL.petalMid[2]),
      bright: packRGB(PAL.petalBright[0], PAL.petalBright[1], PAL.petalBright[2]),
      gold: packRGB(PAL.petalGold[0], PAL.petalGold[1], PAL.petalGold[2]),
      goldRim: packRGB(PAL.petalGoldRim[0], PAL.petalGoldRim[1], PAL.petalGoldRim[2]),
      throat: packRGB(PAL.throat[0], PAL.throat[1], PAL.throat[2]),
      fil: packRGB(PAL.filament[0], PAL.filament[1], PAL.filament[2]),
      antDark: packRGB(PAL.antherDark[0], PAL.antherDark[1], PAL.antherDark[2]),
      antLight: packRGB(PAL.antherLight[0], PAL.antherLight[1], PAL.antherLight[2]),
      pistil: packRGB(PAL.pistil[0], PAL.pistil[1], PAL.pistil[2]),
    };

    const cosR = Math.cos(opts.rot);
    const sinR = Math.sin(opts.rot);

    // Sculpted 3/4 trumpet-lily templates modeled directly on lilybunga.jpg
    const petals =
      opts.template === "rightHero"
        ? [
            // Back upper-center petal
            { c1: [4, -14], c2: [12, -24], tip: [22, -30], w: 8.5, z0: 0, z1: -0.4, lightBias: 0.14 },
            // Iconic arched upper hood petal curving up and left
            { c1: [-6, -18], c2: [-20, -24], tip: [-36, -14], w: 10.5, z0: 0.2, z1: 0.8, lightBias: 0.28 },
            // Upper-right flared pointed petal
            { c1: [12, -10], c2: [26, -14], tip: [38, -7], w: 9.5, z0: 0.1, z1: 0.2, lightBias: 0.16 },
            // Left rounded trumpet bowl petal
            { c1: [-12, -4], c2: [-26, 6], tip: [-36, 17], w: 11.2, z0: 0.3, z1: 1.5, lightBias: -0.14 },
            // Lower-center cup lip
            { c1: [-3, 10], c2: [3, 20], tip: [8, 27], w: 9.2, z0: 0.5, z1: 1.8, lightBias: -0.1 },
            // Dramatic lower-right golden waterfall petal
            { c1: [12, 8], c2: [24, 20], tip: [31, 36], w: 10.8, z0: 0.4, z1: 1.9, lightBias: 0.34 },
          ]
        : [
            // Back-right wing petal
            { c1: [8, -10], c2: [20, -14], tip: [29, -8], w: 8.2, z0: 0, z1: -0.3, lightBias: 0.14 },
            // Upper arching petal curving left under the green bud
            { c1: [-4, -14], c2: [-18, -20], tip: [-32, -14], w: 9.4, z0: 0.1, z1: 0.6, lightBias: 0.24 },
            // Wide horizontal-left sweeping petal
            { c1: [-14, -2], c2: [-28, 2], tip: [-40, 10], w: 10.4, z0: 0.2, z1: 1.2, lightBias: 0.04 },
            // Draped lower-left petal
            { c1: [-9, 8], c2: [-19, 18], tip: [-26, 28], w: 9.6, z0: 0.4, z1: 1.6, lightBias: -0.14 },
            // Foreground right trumpet lip
            { c1: [8, 5], c2: [18, 12], tip: [25, 19], w: 9.4, z0: 0.5, z1: 1.8, lightBias: 0.12 },
          ];

    for (let i = 0; i < petals.length; i++) {
      drawBezierPetal(scale, cosR, sinR, petals[i], colors);
    }

    if (opts.template === "rightHero") {
      const stamens = [
        { c1: [8, -4], tip: [12, -16], pistil: false },
        { c1: [10, -3], tip: [16, -15], pistil: false },
        { c1: [12, -1], tip: [22, -12], pistil: false },
        { c1: [11, 1], tip: [19, -7], pistil: false },
        { c1: [8, 2], tip: [15, -4], pistil: false },
        { c1: [12, -5], tip: [22, -18], pistil: true },
      ];
      stamens.forEach((st) => drawCurvedStamen(scale, cosR, sinR, st.c1, st.tip, 3.2, st.pistil, unit, colors));
    } else {
      const stamens = [
        { c1: [-8, -3], tip: [-15, -10], pistil: false },
        { c1: [-10, -1], tip: [-18, -6], pistil: false },
        { c1: [-8, 1], tip: [-15, 1], pistil: false },
        { c1: [-10, -4], tip: [-19, -12], pistil: true },
      ];
      stamens.forEach((st) => drawCurvedStamen(scale, cosR, sinR, st.c1, st.tip, 3.2, st.pistil, unit, colors));
    }

    bakeLocalWithOutline(PAL.outline, outBuf, boundOut);
  }

  function ensureBakedReady(unit, timeSec) {
    if (state.bakedReady) return;
    renderLeavesToBuffer(1, unit, timeSec, leavesCache);
    buildFullTrumpetLily(LILY_CONFIGS[0], unit, bakedSprites[0], bakedBounds[0]);
    buildFullTrumpetLily(LILY_CONFIGS[1], unit, bakedSprites[1], bakedBounds[1]);
    buildFullTrumpetLily(LILY_CONFIGS[2], unit, bakedSprites[2], bakedBounds[2]);
    buildFullTrumpetLily(LILY_CONFIGS[3], unit, bakedSprites[3], bakedBounds[3]);
    buildFullTrumpetLily(LILY_CONFIGS[4], unit, bakedSprites[4], bakedBounds[4]);
    buildTallGreenBud(1, unit, bakedSprites[5], bakedBounds[5]);
    state.bakedReady = true;
  }

  function plotOverlayPixel(x, y, col) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix >= 0 && ix < gridW && iy >= 0 && iy < gridH) {
      frameBuf[iy * gridW + ix] = col;
    }
  }

  function drawOverlays(timeSec) {
    for (let i = 0; i < state.dustMotes.length; i++) {
      const m = state.dustMotes[i];
      const shimmer = Math.sin(timeSec * 1.1 + m.phase);
      if (shimmer > 0.25) {
        const dx = m.rx * gridW + Math.sin(timeSec * 0.45 + m.phase) * 2.5;
        const dy = m.ry * gridH + Math.cos(timeSec * 0.55 + m.phase) * 2.5;
        plotOverlayPixel(dx, dy, shimmer > 0.7 ? PAL.dustBright : PAL.dustDim);
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.003;
      pt.life -= pt.decay;

      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }

      const px = Math.round(pt.x);
      const py = Math.round(pt.y);
      plotOverlayPixel(px, py, pt.color);
      if (pt.cross && pt.life > 0.45) {
        plotOverlayPixel(px - 1, py, pt.color);
        plotOverlayPixel(px + 1, py, pt.color);
        plotOverlayPixel(px, py - 1, pt.color);
        plotOverlayPixel(px, py + 1, pt.color);
      }
    }
  }

  let lastTime = 0;

  function tick(nowMs) {
    const dt = Math.min(0.05, (nowMs - lastTime) / 1000 || 0.016);
    lastTime = nowMs;
    const timeSec = nowMs / 1000;

    if (Math.abs(state.targetProgress - state.progress) > 0.002) {
      const speed = 0.34;
      state.progress = Math.min(1, state.progress + speed * dt);
    } else {
      state.progress = state.targetProgress;
    }

    if (state.wobble > 0) {
      state.wobble = Math.max(0, state.wobble - dt * 0.65);
    }

    const unit = Math.max(1.4, Math.min(2.8, Math.min(gridW, gridH) / 92));

    frameBuf.set(bgCache);

    const smoothProg = 0.5 - 0.5 * Math.cos(Math.PI * state.progress);
    const textPhase = Math.max(0, Math.min(1, (smoothProg - 0.4) / 0.6));
    const textEase = 1 - Math.pow(1 - textPhase, 2.2);
    const textFloat = textPhase > 0.01 ? Math.sin(timeSec * 0.9) * 1.6 * textEase : 0;
    dedicationText.style.opacity = textEase.toFixed(3);
    dedicationText.style.transform = `translateY(${((1 - textEase) * 10 + textFloat).toFixed(2)}px) scale(${(0.95 + 0.05 * textEase).toFixed(4)})`;

    if (state.progress > 0.002) {
      ensureBakedReady(unit, timeSec);

      // Phase 1 (0..0.40): Stems & leaves grow from left bottom first and finish completely
      const stemGrow = Math.min(1, smoothProg / 0.4);
      const leafGrow = Math.max(0, Math.min(1, (smoothProg - 0.05) / 0.35));

      const swayScale = unit * 0.85;
      const swayOffsets = [
        getSwayOffset(timeSec, LILY_CONFIGS[0].swayAmp * swayScale, LILY_CONFIGS[0].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[1].swayAmp * swayScale, LILY_CONFIGS[1].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[2].swayAmp * swayScale, LILY_CONFIGS[2].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[3].swayAmp * swayScale, LILY_CONFIGS[3].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[4].swayAmp * swayScale, LILY_CONFIGS[4].swayPhase),
        getSwayOffset(timeSec, BUD_POS.swayAmp * swayScale, BUD_POS.swayPhase),
      ];

      renderDynamicStems(stemGrow, unit, swayOffsets);

      if (leafGrow >= 0.995) {
        if (!state.leavesBaked) {
          renderLeavesToBuffer(1, unit, timeSec, leavesCache);
          state.leavesBaked = true;
        }
        blitLeavesToFrame(leavesCache);
      } else {
        state.leavesBaked = false;
        renderLeavesToBuffer(leafGrow, unit, timeSec, growingLeavesBuf);
        blitLeavesToFrame(growingLeavesBuf);
      }

      // Phase 2 (0.40..1.00): Smooth spring-unfold bloom of each flower & rising green bud
      if (smoothProg > 0.4) {
        const drawAppearingLily = (idx) => {
          const cfg = LILY_CONFIGS[idx];
          const lp = Math.max(0, Math.min(1, (smoothProg - cfg.delay) / (1 - cfg.delay)));
          if (lp > 0.01) {
            blitSpriteUnfold(
              bakedSprites[idx],
              bakedBounds[idx],
              gridW * cfg.rx + swayOffsets[idx].dx,
              gridH * cfg.ry + swayOffsets[idx].dy,
              lp
            );
          }
        };

        drawAppearingLily(0);
        drawAppearingLily(1);

        const pBud = Math.max(0, Math.min(1, (smoothProg - 0.4) / 0.32));
        if (pBud > 0.01) {
          if (pBud >= 0.995) {
            blitSpriteBuffer(
              bakedSprites[5],
              bakedBounds[5],
              gridW * BUD_POS.rx + swayOffsets[5].dx,
              gridH * BUD_POS.ry + swayOffsets[5].dy
            );
          } else {
            buildTallGreenBud(pBud, unit, tempBudBuf, tempBudBounds);
            blitSpriteBuffer(
              tempBudBuf,
              tempBudBounds,
              gridW * BUD_POS.rx + swayOffsets[5].dx,
              gridH * BUD_POS.ry + swayOffsets[5].dy
            );
          }
        }

        drawAppearingLily(2);
        drawAppearingLily(3);
        drawAppearingLily(4);
      }
    }

    drawOverlays(timeSec);
    ctx.putImageData(imageData, 0, 0);

    requestAnimationFrame(tick);
  }

  stage.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const tapX = ((e.clientX - rect.left) / rect.width) * gridW;
    const tapY = ((e.clientY - rect.top) / rect.height) * gridH;
    triggerFromScreen(tapX, tapY);
  });

  window.addEventListener("resize", resizeGrid);
  resizeGrid();
  requestAnimationFrame(tick);
})();
