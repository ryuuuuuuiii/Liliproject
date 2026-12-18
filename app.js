(() => {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("lilyCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  const toggleBloomBtn = document.getElementById("toggleBloomBtn");
  const skyBtn = document.getElementById("skyBtn");
  const soundBtn = document.getElementById("soundBtn");
  const statusText = document.getElementById("statusText");
  const dedicationText = document.getElementById("dedicationText");
  const controlsNav = document.querySelector(".hud-controls");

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
    sunset: {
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
      petalShadow: [176, 152, 132],
      petalMid: [236, 221, 202],
      petalBright: [252, 241, 224],
      petalGold: [248, 186, 102],
      petalGoldRim: [255, 222, 146],
      throat: [194, 208, 110],
      filament: [196, 210, 108],
      antherDark: [98, 28, 10],
      antherLight: [158, 56, 20],
      pistil: [166, 190, 78],
      outline: packRGB(96, 76, 60),
      leafOutline: packRGB(38, 44, 18),
      dustDim: packRGB(218, 178, 126),
      dustBright: packRGB(255, 232, 176),
      sparkle: [packRGB(255, 242, 196), packRGB(255, 207, 125), packRGB(255, 255, 255)],
    },
    night: {
      skyTop: [12, 15, 36],
      skyMid: [28, 32, 68],
      skyLow: [56, 50, 108],
      stemDark: [42, 106, 58],
      stemLight: [90, 179, 99],
      leafShadow: [30, 78, 44],
      leafMid: [58, 138, 78],
      leafRim: [108, 198, 114],
      budShadow: [48, 110, 62],
      budMid: [102, 178, 100],
      budRim: [154, 218, 120],
      budTip: [78, 128, 74],
      petalShadow: [196, 186, 214],
      petalMid: [238, 232, 244],
      petalBright: [255, 252, 248],
      petalGold: [255, 224, 186],
      petalGoldRim: [255, 242, 214],
      throat: [212, 232, 154],
      filament: [216, 236, 156],
      antherDark: [148, 58, 14],
      antherLight: [224, 124, 24],
      pistil: [176, 214, 102],
      outline: packRGB(22, 16, 36),
      leafOutline: packRGB(18, 24, 34),
      dustDim: packRGB(158, 168, 219),
      dustBright: packRGB(255, 247, 194),
      sparkle: [packRGB(255, 247, 174), packRGB(255, 158, 205), packRGB(255, 255, 255)],
    },
  };

  const SPRITE_SIZE = 240;
  const SPRITE_HALF = 120;
  const localColor = new Uint32Array(SPRITE_SIZE * SPRITE_SIZE);
  const localDepth = new Float32Array(SPRITE_SIZE * SPRITE_SIZE).fill(-9999);
  let lMinX = SPRITE_SIZE;
  let lMinY = SPRITE_SIZE;
  let lMaxX = -1;
  let lMaxY = -1;

  // 5 lilies + 1 green bud pre-baked with tight bounding boxes for crisp 60fps swaying
  const bakedSprites = Array.from({ length: 6 }, () => new Uint32Array(SPRITE_SIZE * SPRITE_SIZE));
  const bakedBounds = Array.from({ length: 6 }, () => ({ minX: 0, minY: 0, maxX: -1, maxY: -1 }));
  const leavesBounds = { minX: 0, minY: 0, maxX: -1, maxY: -1 };

  let sMinX = 0;
  let sMinY = 0;
  let sMaxX = -1;
  let sMaxY = -1;

  let gridW = 96;
  let gridH = 180;
  let imageData = null;
  let frameBuf = null;
  let bgCache = null;
  let leavesCache = null;
  let sceneColor = null;
  let sceneDepth = null;

  // 5 lilies (upper-left, mid-left, hero right, + 2 large lower lilies clearly visible above controls)
  const LILY_CONFIGS = [
    {
      rx: 0.14,
      ry: 0.33,
      scale: 1.0,
      rot: -0.56,
      tilt: 0.54,
      petalOffset: 0.2,
      delay: 0.46,
      swayAmp: 0.75,
      swayPhase: 0.2,
    },
    {
      rx: 0.21,
      ry: 0.49,
      scale: 1.28,
      rot: -0.82,
      tilt: 0.46,
      petalOffset: -0.14,
      delay: 0.45,
      swayAmp: 0.9,
      swayPhase: 1.0,
    },
    {
      rx: 0.67,
      ry: 0.5,
      scale: 1.6,
      rot: 0.38,
      tilt: 0.5,
      petalOffset: 0.1,
      delay: 0.44,
      swayAmp: 1.05,
      swayPhase: 1.8,
    },
    {
      rx: 0.27,
      ry: 0.68,
      scale: 1.72,
      rot: -0.34,
      tilt: 0.46,
      petalOffset: 0.32,
      delay: 0.45,
      swayAmp: 0.85,
      swayPhase: 2.5,
    },
    {
      rx: 0.73,
      ry: 0.71,
      scale: 1.82,
      rot: 0.26,
      tilt: 0.48,
      petalOffset: -0.24,
      delay: 0.46,
      swayAmp: 0.95,
      swayPhase: 3.1,
    },
  ];

  const BUD_POS = { rx: 0.38, ry: 0.37, swayAmp: 0.85, swayPhase: 0.65 };

  const state = {
    progress: 0,
    targetProgress: 0,
    isSunset: true,
    soundEnabled: true,
    wobble: 0,
    bakedReady: false,
    particles: [],
    dustMotes: Array.from({ length: 14 }, (_, i) => ({
      rx: ((i * 29 + 11) % 92) / 100 + 0.04,
      ry: ((i * 37 + 7) % 88) / 100 + 0.06,
      phase: i * 1.15,
    })),
    stars: Array.from({ length: 48 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
  };

  function allocateBuffers() {
    imageData = ctx.createImageData(gridW, gridH);
    frameBuf = new Uint32Array(imageData.data.buffer);
    bgCache = new Uint32Array(gridW * gridH);
    leavesCache = new Uint32Array(gridW * gridH);
    sceneColor = new Uint32Array(gridW * gridH);
    sceneDepth = new Float32Array(gridW * gridH).fill(-9999);
    sMinX = gridW;
    sMinY = gridH;
    sMaxX = -1;
    sMaxY = -1;
    state.bakedReady = false;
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
    const p = state.isSunset ? PAL.sunset : PAL.night;
    for (let y = 0; y < gridH; y++) {
      const ny = y / Math.max(1, gridH - 1);
      const rowOffset = y * gridW;
      const bRow = BAYER_4X4[y & 3];

      for (let x = 0; x < gridW; x++) {
        const nx = x / Math.max(1, gridW - 1);
        const threshold = bRow[x & 3];
        let rgb;

        if (state.isSunset) {
          const grad = Math.max(0, Math.min(1, nx * 0.56 + (1 - ny) * 0.44));
          if (grad < 0.5) {
            rgb = grad * 2 > threshold ? p.wallMid : p.wallDark;
          } else {
            rgb = (grad - 0.5) * 2 > threshold ? p.wallWarm : p.wallMid;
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
                rgb = lerpColor(rgb, p.mullion, 0.72);
              } else {
                const warmT = (1 - ny) * 0.5 + nx * 0.5;
                rgb = warmT > 0.74 + threshold * 0.12 ? p.sunBeamBright : p.sunBeam;
              }
            }
          }
        } else {
          if (ny < 0.5) {
            rgb = ny * 2 > threshold ? p.skyMid : p.skyTop;
          } else {
            rgb = (ny - 0.5) * 2 > threshold ? p.skyLow : p.skyMid;
          }
        }

        bgCache[rowOffset + x] = packRGB(rgb[0], rgb[1], rgb[2]);
      }
    }
    state.bakedReady = false;
  }

  let audioCtx = null;

  function ensureAudio() {
    if (!state.soundEnabled) return null;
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
    const cols = (state.isSunset ? PAL.sunset : PAL.night).sparkle;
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
        color: cols[i % cols.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    if (typeof tapX === "number" && typeof tapY === "number") {
      spawnSparkles(8, tapX, tapY, 8, 8);
    }

    if (state.targetProgress < 0.5) {
      state.targetProgress = 1;
      state.wobble = 0.65;
      state.bakedReady = false;
      spawnSparkles(16, gridW * 0.45, gridH * 0.65, 30, 30);
      playChime([392.0, 493.88, 587.33, 783.99], 0.08);
    } else {
      state.wobble = 0.65;
      spawnSparkles(12, gridW * 0.55, gridH * 0.58, 28, 28);
      playChime([659.25, 880.0, 1108.73], 0.055);
    }
    syncUI();
  }

  function toggleBloomButton() {
    if (state.targetProgress < 0.5) {
      triggerFromScreen(gridW * 0.5, gridH * 0.6);
    } else {
      state.targetProgress = 0;
      state.wobble = 0.25;
      state.bakedReady = false;
      playChime([659.25, 554.37, 440.0], 0.055);
      syncUI();
    }
  }

  function syncUI() {
    if (state.targetProgress >= 0.5) {
      toggleBloomBtn.textContent = "KOSONGKAN";
      statusText.classList.add("is-hidden");
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      if (state.progress < 0.04) {
        statusText.classList.remove("is-hidden");
        statusText.textContent = "Ketuk layar untuk mekar";
      } else {
        statusText.classList.add("is-hidden");
      }
    }

    skyBtn.textContent = state.isSunset ? "SENJA" : "MALAM";
    soundBtn.textContent = state.soundEnabled ? "SUARA: ON" : "SUARA: OFF";
    document.body.className = state.isSunset ? "theme-sunset" : "theme-night";
  }

  // Smooth calm sinusoidal breeze (zero jittery high-frequency shake)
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

  function drawCurvedStem(x0, y0, cx, cy, x1, y1, grow, thickness, depth, p) {
    if (grow <= 0.01) return;
    const steps = Math.max(80, Math.ceil(gridH * 0.4));
    const maxStep = Math.floor(steps * grow);
    const colDark = packRGB(p.stemDark[0], p.stemDark[1], p.stemDark[2]);
    const colLight = packRGB(p.stemLight[0], p.stemLight[1], p.stemLight[2]);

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

  function drawArchingLeaf(bx, by, angle, len, curl, grow, depth, maxHalfW, p) {
    if (grow <= 0.01) return;
    const steps = Math.max(56, Math.ceil(len * 1.1));
    const maxStep = Math.floor(steps * grow);
    const colShadow = packRGB(p.leafShadow[0], p.leafShadow[1], p.leafShadow[2]);
    const colMid = packRGB(p.leafMid[0], p.leafMid[1], p.leafMid[2]);
    const colRim = packRGB(p.leafRim[0], p.leafRim[1], p.leafRim[2]);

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

  function renderLeavesToBuffer(leafGrow, unit, p, timeSec, targetBuf) {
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
          lf.w * unit,
          p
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

    const outline = p.leafOutline;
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
          targetBuf[idx] = outline;
        } else {
          targetBuf[idx] = 0;
        }
      }
    }
  }

  function blitLeavesToFrame() {
    if (leavesBounds.maxX < leavesBounds.minX) return;
    for (let y = leavesBounds.minY; y <= leavesBounds.maxY; y++) {
      const row = y * gridW;
      for (let x = leavesBounds.minX; x <= leavesBounds.maxX; x++) {
        const col = leavesCache[row + x];
        if (col !== 0) frameBuf[row + x] = col;
      }
    }
  }

  function renderDynamicStems(stemGrow, unit, p, swayOffsets) {
    if (stemGrow <= 0.01) return;
    const easeF = 1 - Math.pow(1 - stemGrow, 2.2);
    const stemW = Math.max(2, Math.round(2.1 * unit));

    clearSceneBuffer();

    // Curved stems sweeping gracefully from bottom-left to all 5 lilies + 1 bud
    drawCurvedStem(
      gridW * 0.14,
      gridH + 2,
      gridW * 0.44,
      gridH * 0.78,
      gridW * LILY_CONFIGS[2].rx + swayOffsets[2].dx,
      gridH * LILY_CONFIGS[2].ry + swayOffsets[2].dy,
      easeF,
      stemW,
      -5,
      p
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
      -4,
      p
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
      -6,
      p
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
      -7,
      p
    );
    // Stems for the 2 large lower lilies
    drawCurvedStem(
      gridW * 0.05,
      gridH + 2,
      gridW * 0.16,
      gridH * 0.9,
      gridW * LILY_CONFIGS[3].rx + swayOffsets[3].dx,
      gridH * LILY_CONFIGS[3].ry + swayOffsets[3].dy,
      easeF,
      stemW,
      -3.5,
      p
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
      -3.2,
      p
    );

    if (sMaxX < sMinX) return;
    const x0 = Math.max(0, sMinX - 1);
    const x1 = Math.min(gridW - 1, sMaxX + 1);
    const y0 = Math.max(0, sMinY - 1);
    const y1 = Math.min(gridH - 1, sMaxY + 1);

    const outline = p.leafOutline;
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
          frameBuf[idx] = outline;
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

  function buildTallGreenBud(prog, unit, p, outBuf, boundOut) {
    const ease = 1 - Math.pow(1 - prog, 2.5);

    clearLocalBuffer();

    const budLen = 28 * unit * (0.2 + 0.8 * ease);
    const maxW = 5.4 * unit * (0.35 + 0.65 * ease);
    const tiltAngle = -Math.PI / 2 + 0.14;
    const cosA = Math.cos(tiltAngle);
    const sinA = Math.sin(tiltAngle);
    const nx = -sinA;
    const ny = cosA;

    const cShadow = packRGB(p.budShadow[0], p.budShadow[1], p.budShadow[2]);
    const cMid = packRGB(p.budMid[0], p.budMid[1], p.budMid[2]);
    const cRim = packRGB(p.budRim[0], p.budRim[1], p.budRim[2]);
    const cTip = packRGB(p.budTip[0], p.budTip[1], p.budTip[2]);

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
    bakeLocalWithOutline(p.leafOutline, outBuf, boundOut);
  }

  function buildTrumpetLily(opts, localProg, unit, p, outBuf, boundOut) {
    // Phase A (0..0.22): Sleek pointed bud emerges; Phase B (0.14..1.0): Petals peel open gracefully
    const sprout = Math.min(1, localProg / 0.22);
    const sproutEase = 1 - Math.pow(1 - sprout, 2.2);
    const bloomRaw = Math.max(0, Math.min(1, (localProg - 0.14) / 0.86));
    const ease = 1 - Math.pow(1 - bloomRaw, 2.6);

    const scale = opts.scale * unit * (0.35 + 0.65 * sproutEase);

    clearLocalBuffer();

    const cCalyx = packRGB(p.stemDark[0], p.stemDark[1], p.stemDark[2]);
    const cr = Math.max(2, Math.round(1.5 * unit));
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        putLocalPixel(SPRITE_HALF + dx, SPRITE_HALF + dy, cCalyx, -4);
      }
    }

    const cShadow = packRGB(p.petalShadow[0], p.petalShadow[1], p.petalShadow[2]);
    const cMid = packRGB(p.petalMid[0], p.petalMid[1], p.petalMid[2]);
    const cBright = packRGB(p.petalBright[0], p.petalBright[1], p.petalBright[2]);
    const cGold = packRGB(p.petalGold[0], p.petalGold[1], p.petalGold[2]);
    const cGoldRim = packRGB(p.petalGoldRim[0], p.petalGoldRim[1], p.petalGoldRim[2]);
    const cThroat = packRGB(p.throat[0], p.throat[1], p.throat[2]);
    const cFil = packRGB(p.filament[0], p.filament[1], p.filament[2]);
    const cAntDark = packRGB(p.antherDark[0], p.antherDark[1], p.antherDark[2]);
    const cAntLight = packRGB(p.antherLight[0], p.antherLight[1], p.antherLight[2]);
    const cPistil = packRGB(p.pistil[0], p.pistil[1], p.pistil[2]);

    const tilt = opts.tilt;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const cosRot = Math.cos(opts.rot);
    const sinRot = Math.sin(opts.rot);

    for (let pet = 0; pet < 6; pet++) {
      const isInner = pet % 2 === 1;
      const azimuth = -Math.PI / 2 + (pet * Math.PI * 2) / 6 + opts.petalOffset;
      const cosAz = Math.cos(azimuth);
      const sinAz = Math.sin(azimuth);

      // True 3D sideways axis perpendicular to petal radial direction (never flips 180 deg)
      const sideX = -sinAz;
      const sideZ = cosAz;
      const sideRawY = sideZ * sinTilt;
      const sideScrX = sideX * cosRot - sideRawY * sinRot;
      const sideScrY = sideX * sinRot + sideRawY * cosRot;
      const sideDepth = sideZ * cosTilt;

      // Outer sepals peel slightly earlier than inner petals for natural lily bloom
      const petEase = isInner
        ? Math.max(0, Math.min(1, (ease - 0.06) / 0.94))
        : Math.max(0, Math.min(1, ease / 0.94));

      const petalLen = (isInner ? 21 : 23) * scale;
      const uSteps = Math.max(40, Math.ceil(petalLen * 1.0));
      const ds = petalLen / uSteps;

      let px3 = 0;
      let py3 = 0;
      let pz3 = 0;

      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;

        // Closed bud: plump middle curving back inward at tip; Open lily: sweeping trumpet flare
        const budBend = 0.34 * Math.sin(u * Math.PI);
        const openBend =
          (isInner ? 1.08 : 1.24) * Math.pow(u, 0.72) +
          (isInner ? 0.3 : 0.42) * Math.pow(u, 2.2);
        const bend = budBend + (openBend - budBend) * petEase;

        if (i > 0) {
          const sinB = Math.sin(bend);
          px3 += cosAz * sinB * ds;
          pz3 += sinAz * sinB * ds;
          py3 += Math.cos(bend) * ds;
        }

        const rawX = px3;
        const rawY = -(py3 * cosTilt - pz3 * sinTilt);
        const x = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
        const y = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
        const baseDepth = (py3 * sinTilt + pz3 * cosTilt) * 0.25 + (isInner ? 0.55 : 0);

        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 5.1 : 4.6) * scale * (0.38 + 0.62 * petEase);
        const halfW = Math.max(0.45, shapeW * widthScale);

        const wSteps = Math.max(2, Math.ceil(halfW * 1.35));
        for (let ws = -wSteps; ws <= wSteps; ws++) {
          const v = (ws / wSteps) * halfW;
          const distRatio = Math.abs(v) / Math.max(halfW, 0.5);
          if (distRatio > 1) continue;

          const sx = x + sideScrX * v;
          const sy = y + sideScrY * v;
          const ix = Math.round(sx);
          const iy = Math.round(sy);
          const bayer = BAYER_4X4[iy & 3][ix & 3];

          // Gentle cup depth across petal width so center overlaps smoothly
          const cupDepth = baseDepth + sideDepth * v * 0.08 + (1 - distRatio * distRatio) * 0.35;

          const sunExp =
            ((sx - SPRITE_HALF) * 0.6 - (sy - SPRITE_HALF) * 0.48) / Math.max(10, petalLen);
          const ribWave = Math.cos(distRatio * Math.PI * 2.5) * 0.12;
          const lightScore = sunExp + ribWave - (isInner ? 0 : 0.06);

          let col;
          if (u < 0.22) {
            col = petEase > 0.2 ? cThroat : cCalyx;
          } else if (petEase < 0.25 && u > 0.7) {
            col = cThroat;
          } else if (lightScore > 0.4 + bayer * 0.12) {
            col = cGoldRim;
          } else if (lightScore > 0.2 + bayer * 0.12) {
            col = cGold;
          } else if (lightScore > 0.02 + bayer * 0.1) {
            col = cBright;
          } else if (lightScore < -0.26 - bayer * 0.1 || (distRatio > 0.82 && lightScore < 0.05)) {
            col = cShadow;
          } else {
            col = cMid;
          }

          putLocalPixel(sx, sy, col, cupDepth);
        }
      }
    }

    if (ease > 0.25) {
      const stGrow = Math.min(1, (ease - 0.25) / 0.75);
      const antR = Math.max(1, Math.round(unit * 0.55));
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6 + opts.petalOffset;
        const sLen = 11.8 * scale * stGrow;
        const sBend = 0.24 + 0.42 * stGrow;

        const stSteps = Math.max(18, Math.ceil(sLen * 1.1));
        for (let i = 1; i <= stSteps; i++) {
          const u = i / stSteps;
          const r = sLen * u;
          const pxL = Math.cos(az) * Math.sin(sBend * (0.5 + 0.5 * u)) * r;
          const pzL = Math.sin(az) * Math.sin(sBend * (0.5 + 0.5 * u)) * r;
          const pyL = Math.cos(sBend * (0.5 + 0.5 * u)) * r;

          const rawX = pxL;
          const rawY = -(pyL * cosTilt - pzL * sinTilt);
          const sx = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
          const sy = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
          const depth = (pyL * sinTilt + pzL * cosTilt) * 0.25 + 3.2;

          if (u < 0.84) {
            putLocalPixel(sx, sy, cFil, depth);
            if (unit > 2.4) putLocalPixel(sx + 1, sy, cFil, depth);
          } else {
            const colA = u < 0.92 ? cAntLight : cAntDark;
            for (let ay = -antR; ay <= antR; ay++) {
              for (let ax = -antR; ax <= antR; ax++) {
                if (ax * ax + ay * ay <= antR * antR + 1) {
                  putLocalPixel(sx + ax, sy + ay, ax < 0 && ay < 0 ? colA : cAntDark, depth + 0.4);
                }
              }
            }
          }
        }
      }

      const pLen = 12 * scale * stGrow;
      const pX = SPRITE_HALF - Math.sin(0.26 * cosRot) * pLen * 0.12;
      const pY = SPRITE_HALF - pLen * Math.sin(tilt + 0.24) * 0.48;
      const pSteps = Math.max(16, Math.ceil(pLen * 1.1));
      for (let i = 1; i <= pSteps; i++) {
        const u = i / pSteps;
        const px = SPRITE_HALF + (pX - SPRITE_HALF) * u;
        const py = SPRITE_HALF + (pY - SPRITE_HALF) * u;
        putLocalPixel(px, py, cPistil, 3.4);
        if (unit > 2.4) putLocalPixel(px + 1, py, cPistil, 3.4);
      }
      for (let ay = -antR; ay <= antR; ay++) {
        for (let ax = -antR; ax <= antR; ax++) {
          if (ax * ax + ay * ay <= antR * antR) {
            putLocalPixel(pX + ax, pY + ay, ax < 0 && ay < 0 ? cFil : cPistil, 3.7);
          }
        }
      }
    }

    bakeLocalWithOutline(p.outline, outBuf, boundOut);
  }

  function ensureBakedReady(unit, p, timeSec) {
    if (state.bakedReady) return;
    renderLeavesToBuffer(1, unit, p, timeSec, leavesCache);
    buildTrumpetLily(LILY_CONFIGS[0], 1, unit, p, bakedSprites[0], bakedBounds[0]);
    buildTrumpetLily(LILY_CONFIGS[1], 1, unit, p, bakedSprites[1], bakedBounds[1]);
    buildTrumpetLily(LILY_CONFIGS[2], 1, unit, p, bakedSprites[2], bakedBounds[2]);
    buildTrumpetLily(LILY_CONFIGS[3], 1, unit, p, bakedSprites[3], bakedBounds[3]);
    buildTrumpetLily(LILY_CONFIGS[4], 1, unit, p, bakedSprites[4], bakedBounds[4]);
    buildTallGreenBud(1, unit, p, bakedSprites[5], bakedBounds[5]);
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
    const p = state.isSunset ? PAL.sunset : PAL.night;

    if (state.isSunset) {
      for (let i = 0; i < state.dustMotes.length; i++) {
        const m = state.dustMotes[i];
        const shimmer = Math.sin(timeSec * 1.1 + m.phase);
        if (shimmer > 0.25) {
          const dx = m.rx * gridW + Math.sin(timeSec * 0.45 + m.phase) * 2.5;
          const dy = m.ry * gridH + Math.cos(timeSec * 0.55 + m.phase) * 2.5;
          plotOverlayPixel(dx, dy, shimmer > 0.7 ? p.dustBright : p.dustDim);
        }
      }
    } else {
      for (let i = 0; i < state.stars.length; i++) {
        const s = state.stars[i];
        const tw = Math.sin(timeSec * 1.8 + s.phase);
        if (tw > -0.1) {
          const ix = (s.rx * gridW) | 0;
          const iy = (s.ry * gridH) | 0;
          const idx = iy * gridW + ix;
          if (ix >= 0 && ix < gridW && iy >= 0 && iy < gridH && frameBuf[idx] === bgCache[idx]) {
            frameBuf[idx] = tw > 0.65 ? p.dustBright : p.dustDim;
          }
        }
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
  let lastPercentShown = -1;

  function tick(nowMs) {
    const dt = Math.min(0.05, (nowMs - lastTime) / 1000 || 0.016);
    lastTime = nowMs;
    const timeSec = nowMs / 1000;

    if (Math.abs(state.targetProgress - state.progress) > 0.002) {
      const speed = state.targetProgress > state.progress ? 0.34 : 0.95;
      const dir = Math.sign(state.targetProgress - state.progress);
      state.progress = Math.max(0, Math.min(1, state.progress + dir * speed * dt));
    } else {
      state.progress = state.targetProgress;
    }

    if (state.wobble > 0) {
      state.wobble = Math.max(0, state.wobble - dt * 0.65);
    }

    const currentPct = Math.round(state.progress * 100);
    if (currentPct !== lastPercentShown) {
      lastPercentShown = currentPct;
      syncUI();
    }

    const p = state.isSunset ? PAL.sunset : PAL.night;
    const unit = Math.max(1.4, Math.min(2.8, Math.min(gridW, gridH) / 92));

    frameBuf.set(bgCache);

    const smoothProg = 0.5 - 0.5 * Math.cos(Math.PI * state.progress);
    const textPhase = Math.max(0, Math.min(1, (smoothProg - 0.44) / 0.56));
    const textEase = 1 - Math.pow(1 - textPhase, 2.2);
    const textFloat = textPhase > 0.01 ? Math.sin(timeSec * 0.9) * 1.6 * textEase : 0;
    dedicationText.style.opacity = textEase.toFixed(3);
    dedicationText.style.transform = `translateY(${((1 - textEase) * 10 + textFloat).toFixed(2)}px) scale(${(0.95 + 0.05 * textEase).toFixed(4)})`;

    if (state.progress > 0.002) {
      // Phase 1 (0..0.44): Stems & leaves grow first from left bottom and finish completely
      const stemGrow = Math.min(1, smoothProg / 0.44);
      const leafGrow = Math.max(0, Math.min(1, (smoothProg - 0.05) / 0.39));

      const swayScale = unit * 0.85;
      const swayOffsets = [
        getSwayOffset(timeSec, LILY_CONFIGS[0].swayAmp * swayScale, LILY_CONFIGS[0].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[1].swayAmp * swayScale, LILY_CONFIGS[1].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[2].swayAmp * swayScale, LILY_CONFIGS[2].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[3].swayAmp * swayScale, LILY_CONFIGS[3].swayPhase),
        getSwayOffset(timeSec, LILY_CONFIGS[4].swayAmp * swayScale, LILY_CONFIGS[4].swayPhase),
        getSwayOffset(timeSec, BUD_POS.swayAmp * swayScale, BUD_POS.swayPhase),
      ];

      renderDynamicStems(stemGrow, unit, p, swayOffsets);

      if (state.progress === 1) {
        ensureBakedReady(unit, p, timeSec);
        blitLeavesToFrame();
        // Draw back-to-front: upper-left -> mid-left -> green bud -> hero right -> 2 large bottom lilies
        blitSpriteBuffer(bakedSprites[0], bakedBounds[0], gridW * LILY_CONFIGS[0].rx + swayOffsets[0].dx, gridH * LILY_CONFIGS[0].ry + swayOffsets[0].dy);
        blitSpriteBuffer(bakedSprites[1], bakedBounds[1], gridW * LILY_CONFIGS[1].rx + swayOffsets[1].dx, gridH * LILY_CONFIGS[1].ry + swayOffsets[1].dy);
        blitSpriteBuffer(bakedSprites[5], bakedBounds[5], gridW * BUD_POS.rx + swayOffsets[5].dx, gridH * BUD_POS.ry + swayOffsets[5].dy);
        blitSpriteBuffer(bakedSprites[2], bakedBounds[2], gridW * LILY_CONFIGS[2].rx + swayOffsets[2].dx, gridH * LILY_CONFIGS[2].ry + swayOffsets[2].dy);
        blitSpriteBuffer(bakedSprites[3], bakedBounds[3], gridW * LILY_CONFIGS[3].rx + swayOffsets[3].dx, gridH * LILY_CONFIGS[3].ry + swayOffsets[3].dy);
        blitSpriteBuffer(bakedSprites[4], bakedBounds[4], gridW * LILY_CONFIGS[4].rx + swayOffsets[4].dx, gridH * LILY_CONFIGS[4].ry + swayOffsets[4].dy);
      } else {
        renderLeavesToBuffer(leafGrow, unit, p, timeSec, leavesCache);
        blitLeavesToFrame();

        // Phase 2 (0.44..1.00): Bud & 5 lilies bloom only after stems finish
        if (smoothProg > 0.44) {
          const drawGrowingLily = (idx) => {
            const cfg = LILY_CONFIGS[idx];
            const lp = Math.max(0, Math.min(1, (smoothProg - cfg.delay) / (1 - cfg.delay)));
            if (lp > 0.01) {
              buildTrumpetLily(cfg, lp, unit, p, bakedSprites[idx], bakedBounds[idx]);
              blitSpriteBuffer(bakedSprites[idx], bakedBounds[idx], gridW * cfg.rx + swayOffsets[idx].dx, gridH * cfg.ry + swayOffsets[idx].dy);
            }
          };

          drawGrowingLily(0);
          drawGrowingLily(1);

          const pBud = Math.max(0, Math.min(1, (smoothProg - 0.44) / 0.34));
          if (pBud > 0.01) {
            buildTallGreenBud(pBud, unit, p, bakedSprites[5], bakedBounds[5]);
            blitSpriteBuffer(bakedSprites[5], bakedBounds[5], gridW * BUD_POS.rx + swayOffsets[5].dx, gridH * BUD_POS.ry + swayOffsets[5].dy);
          }

          drawGrowingLily(2);
          drawGrowingLily(3);
          drawGrowingLily(4);
        }
      }
    }

    drawOverlays(timeSec);
    ctx.putImageData(imageData, 0, 0);

    requestAnimationFrame(tick);
  }

  stage.addEventListener("click", (e) => {
    if (controlsNav.contains(e.target)) return;
    const rect = canvas.getBoundingClientRect();
    const tapX = ((e.clientX - rect.left) / rect.width) * gridW;
    const tapY = ((e.clientY - rect.top) / rect.height) * gridH;
    triggerFromScreen(tapX, tapY);
  });

  controlsNav.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  toggleBloomBtn.addEventListener("click", toggleBloomButton);

  skyBtn.addEventListener("click", () => {
    state.isSunset = !state.isSunset;
    bakeBackground();
    playChime([440.0, 554.37], 0.055);
    syncUI();
  });

  soundBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) {
      playChime([659.25], 0.05);
    }
    syncUI();
  });

  window.addEventListener("resize", resizeGrid);
  resizeGrid();
  syncUI();
  requestAnimationFrame(tick);
})();
