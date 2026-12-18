(() => {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("lilyCanvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  const hudTop = document.getElementById("hudTop");
  const toggleBloomBtn = document.getElementById("toggleBloomBtn");
  const skyBtn = document.getElementById("skyBtn");
  const soundBtn = document.getElementById("soundBtn");
  const statusText = document.getElementById("statusText");
  const controlsNav = document.querySelector(".hud-controls");

  // Detect endianness once for safe 32-bit ImageData pixel writes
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

  // Ordered 4x4 Bayer matrix normalized to [0, 1) for silky pixel-art dithering
  const BAYER_4X4 = [
    [0 / 16, 8 / 16, 2 / 16, 10 / 16],
    [12 / 16, 4 / 16, 14 / 16, 6 / 16],
    [3 / 16, 11 / 16, 1 / 16, 9 / 16],
    [15 / 16, 7 / 16, 13 / 16, 5 / 16],
  ];

  // Pre-packed colors for sunset (matching lilybunga.jpg) and night themes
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

  let gridW = 130;
  let gridH = 220;
  let imageData = null;
  let frameBuf = null;
  let bgCache = null;
  let bloomedCache = null;
  let sceneColor = null;
  let sceneDepth = null;

  // Compact local sprite buffer for per-flower outline & 3D self-overlap
  const SPRITE_SIZE = 128;
  const SPRITE_HALF = 64;
  const localColor = new Uint32Array(SPRITE_SIZE * SPRITE_SIZE);
  const localDepth = new Float32Array(SPRITE_SIZE * SPRITE_SIZE);

  const state = {
    progress: 0,
    targetProgress: 0,
    isSunset: true,
    soundEnabled: true,
    pulse: 0,
    cacheValidForBloomed: false,
    particles: [],
    dustMotes: Array.from({ length: 16 }, (_, i) => ({
      rx: ((i * 29 + 11) % 92) / 100 + 0.04,
      ry: ((i * 37 + 7) % 88) / 100 + 0.06,
      phase: i * 1.15,
    })),
    stars: Array.from({ length: 52 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
  };

  function allocateBuffers() {
    imageData = ctx.createImageData(gridW, gridH);
    frameBuf = new Uint32Array(imageData.data.buffer);
    bgCache = new Uint32Array(gridW * gridH);
    bloomedCache = new Uint32Array(gridW * gridH);
    sceneColor = new Uint32Array(gridW * gridH);
    sceneDepth = new Float32Array(gridW * gridH);
    state.cacheValidForBloomed = false;
    bakeBackground();
  }

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const pixelScale = Math.max(3, Math.floor(Math.min(vw, vh) / 132));
    const nextW = Math.max(112, Math.ceil(vw / pixelScale));
    const nextH = Math.max(112, Math.ceil(vh / pixelScale));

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
          // Warm taupe-beige wall gradient matching lilybunga.jpg
          const grad = Math.max(0, Math.min(1, nx * 0.56 + (1 - ny) * 0.44));
          if (grad < 0.5) {
            const t = grad * 2;
            rgb = t > threshold ? p.wallMid : p.wallDark;
          } else {
            const t = (grad - 0.5) * 2;
            rgb = t > threshold ? p.wallWarm : p.wallMid;
          }

          // Soft diagonal golden window-light beam on the upper-right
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

            // Soft diagonal window-mullion shadow & leaf silhouette on far right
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
          const grad = ny;
          if (grad < 0.5) {
            rgb = grad * 2 > threshold ? p.skyMid : p.skyTop;
          } else {
            rgb = (grad - 0.5) * 2 > threshold ? p.skyLow : p.skyMid;
          }
        }

        bgCache[rowOffset + x] = packRGB(rgb[0], rgb[1], rgb[2]);
      }
    }
    state.cacheValidForBloomed = false;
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
      gain.gain.exponentialRampToValueAtTime(0.032, now + idx * stepSec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * stepSec + stepSec * 1.9);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec * 2);
    });
  }

  function spawnSparkles(count, originX, originY, spreadX = 16, spreadY = 16) {
    const cols = (state.isSunset ? PAL.sunset : PAL.night).sparkle;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.7;
      const speed = 0.14 + Math.random() * 0.35;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spreadX,
        y: originY + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.14,
        life: 1,
        decay: 0.016 + Math.random() * 0.014,
        cross: Math.random() > 0.55,
        color: cols[i % cols.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    if (typeof tapX === "number" && typeof tapY === "number") {
      spawnSparkles(10, tapX, tapY, 10, 10);
    }

    if (state.targetProgress < 0.5) {
      state.targetProgress = 1;
      state.pulse = 1;
      state.cacheValidForBloomed = false;
      spawnSparkles(20, gridW * 0.58, gridH * 0.52, 34, 34);
      playChime([440.0, 554.37, 659.25, 880.0], 0.07);
    } else {
      state.pulse = 1;
      state.cacheValidForBloomed = false;
      spawnSparkles(14, gridW * 0.62, gridH * 0.54, 28, 28);
      playChime([659.25, 880.0, 1108.73], 0.055);
    }
    syncUI();
  }

  function toggleBloomButton() {
    if (state.targetProgress < 0.5) {
      triggerFromScreen(gridW * 0.6, gridH * 0.55);
    } else {
      state.targetProgress = 0;
      state.pulse = 0.35;
      state.cacheValidForBloomed = false;
      playChime([659.25, 554.37, 440.0], 0.055);
      syncUI();
    }
  }

  function syncUI() {
    if (state.targetProgress >= 0.5) {
      toggleBloomBtn.textContent = "KOSONGKAN";
      if (state.progress > 0.97) {
        hudTop.classList.add("is-hidden");
      } else {
        hudTop.classList.remove("is-hidden");
        statusText.textContent = "Bunga lili sedang mekar...";
      }
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      hudTop.classList.remove("is-hidden");
      statusText.textContent =
        state.progress < 0.03 ? "Ketuk layar untuk mekar" : "Mengosongkan layar...";
    }

    skyBtn.textContent = state.isSunset ? "SENJA" : "MALAM";
    soundBtn.textContent = state.soundEnabled ? "SUARA: ON" : "SUARA: OFF";
    document.body.className = state.isSunset ? "theme-sunset" : "theme-night";
  }

  function putScenePixel(x, y, col, depth) {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || ix >= gridW || iy < 0 || iy >= gridH) return;
    const idx = iy * gridW + ix;
    if (depth >= sceneDepth[idx]) {
      sceneDepth[idx] = depth;
      sceneColor[idx] = col;
    }
  }

  function putLocalPixel(x, y, col, depth) {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || ix >= SPRITE_SIZE || iy < 0 || iy >= SPRITE_SIZE) return;
    const idx = iy * SPRITE_SIZE + ix;
    if (depth >= localDepth[idx]) {
      localDepth[idx] = depth;
      localColor[idx] = col;
    }
  }

  function drawCurvedStem(x0, y0, cx, cy, x1, y1, grow, thickness, depth, p) {
    if (grow <= 0.01) return;
    const steps = 44;
    const maxStep = (steps * grow) | 0;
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
    const steps = 32;
    const maxStep = (steps * grow) | 0;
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
        // Top/right edges catch warm sunset rim light
        const lightVal = (-ny * v * 0.8 + nx * v * 0.5) / Math.max(0.5, halfW);
        let col = colMid;
        if (lightVal > 0.35) col = colRim;
        else if (lightVal < -0.25) col = colShadow;
        putScenePixel(px, py, col, depth + u * 0.15);
      }
    }
  }

  function drawFoliageLayer(unit, p) {
    const foliageGrow = Math.min(1, state.progress / 0.5);
    if (foliageGrow <= 0.01) return;

    const easeF = 1 - Math.pow(1 - foliageGrow, 2.2);
    sceneColor.fill(0);
    sceneDepth.fill(-9999);

    // Main stems matching lilybunga.jpg angles
    drawCurvedStem(gridW * 0.56, gridH + 2, gridW * 0.62, gridH * 0.78, gridW * 0.68, gridH * 0.57, easeF, 2.4, -5, p);
    drawCurvedStem(gridW * 0.34, gridH + 2, gridW * 0.37, gridH * 0.66, gridW * 0.39, gridH * 0.35, easeF, 2.3, -4, p);
    drawCurvedStem(gridW * 0.16, gridH + 2, gridW * 0.18, gridH * 0.74, gridW * 0.2, gridH * 0.51, easeF, 2.1, -6, p);
    drawCurvedStem(gridW * 0.09, gridH + 2, gridW * 0.1, gridH * 0.64, gridW * 0.1, gridH * 0.33, easeF, 2.0, -7, p);

    const leafGrow = Math.max(0, Math.min(1, (state.progress - 0.05) / 0.5));
    const easeL = 1 - Math.pow(1 - leafGrow, 2);

    // Broad arching leaves below the blooms (prominent sunlit lower-right leaf like lilybunga.jpg)
    const leaves = [
      { bx: 0.36, by: 0.88, angle: -0.42, len: 64, curl: 0.72, w: 4.6, d: -1.2 },
      { bx: 0.44, by: 0.96, angle: -0.24, len: 52, curl: 0.52, w: 4.0, d: -1.0 },
      { bx: 0.28, by: 0.78, angle: -0.68, curl: 0.64, len: 52, w: 3.9, d: -2.0 },
      { bx: 0.24, by: 0.94, angle: -1.02, curl: 0.56, len: 46, w: 3.8, d: -2.4 },
      { bx: 0.18, by: 0.84, angle: -2.55, curl: -0.42, len: 38, w: 3.5, d: -3.5 },
      { bx: 0.12, by: 0.72, angle: -2.35, curl: -0.38, len: 34, w: 3.2, d: -4.2 },
      { bx: 0.28, by: 0.99, angle: -2.25, curl: -0.44, len: 40, w: 3.6, d: -3.0 },
      { bx: 0.48, by: 0.74, angle: -0.32, curl: 0.6, len: 44, w: 3.5, d: -2.2 },
      { bx: 0.58, by: 0.92, angle: 0.12, curl: 0.38, len: 38, w: 3.4, d: -1.4 },
      { bx: 0.06, by: 0.94, angle: -1.85, curl: -0.48, len: 32, w: 3.2, d: -3.8 },
    ];

    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      drawArchingLeaf(
        gridW * lf.bx,
        gridH * lf.by,
        lf.angle,
        lf.len * unit,
        lf.curl,
        easeL,
        lf.d,
        lf.w * unit,
        p
      );
    }

    // Blit foliage to frameBuf with crisp dark-olive edge contour
    const outline = p.leafOutline;
    for (let y = 0; y < gridH; y++) {
      const row = y * gridW;
      for (let x = 0; x < gridW; x++) {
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

  function stampLocalToFrame(dstCx, dstCy, outlineCol) {
    const ox = Math.round(dstCx) - SPRITE_HALF;
    const oy = Math.round(dstCy) - SPRITE_HALF;

    for (let y = 0; y < SPRITE_SIZE; y++) {
      const gy = oy + y;
      if (gy < 0 || gy >= gridH) continue;
      const dstRow = gy * gridW;
      const srcRow = y * SPRITE_SIZE;

      for (let x = 0; x < SPRITE_SIZE; x++) {
        const gx = ox + x;
        if (gx < 0 || gx >= gridW) continue;
        const sIdx = srcRow + x;
        const col = localColor[sIdx];
        if (col !== 0) {
          frameBuf[dstRow + gx] = col;
        } else if (
          (x > 0 && localColor[sIdx - 1] !== 0) ||
          (x < SPRITE_SIZE - 1 && localColor[sIdx + 1] !== 0) ||
          (y > 0 && localColor[sIdx - SPRITE_SIZE] !== 0) ||
          (y < SPRITE_SIZE - 1 && localColor[sIdx + SPRITE_SIZE] !== 0)
        ) {
          frameBuf[dstRow + gx] = outlineCol;
        }
      }
    }
  }

  function drawTallGreenBud(unit, p) {
    const prog = Math.max(0, Math.min(1, (state.progress - 0.14) / 0.55));
    if (prog <= 0.01) return;

    const ease = 1 - Math.pow(1 - prog, 2.5);
    const baseX = gridW * 0.39;
    const baseY = gridH * 0.35;

    localColor.fill(0);
    localDepth.fill(-9999);

    const budLen = 30 * unit * (0.25 + 0.75 * ease);
    const maxW = 5.8 * unit * (0.4 + 0.6 * ease);
    const tiltAngle = -Math.PI / 2 + 0.14;
    const cosA = Math.cos(tiltAngle);
    const sinA = Math.sin(tiltAngle);
    const nx = -sinA;
    const ny = cosA;

    const cShadow = packRGB(p.budShadow[0], p.budShadow[1], p.budShadow[2]);
    const cMid = packRGB(p.budMid[0], p.budMid[1], p.budMid[2]);
    const cRim = packRGB(p.budRim[0], p.budRim[1], p.budRim[2]);
    const cTip = packRGB(p.budTip[0], p.budTip[1], p.budTip[2]);

    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const dist = budLen * u;
      const cx = SPRITE_HALF + cosA * dist;
      const cy = SPRITE_HALF + sinA * dist;
      const halfW = Math.max(0.45, Math.sin(Math.pow(u, 0.66) * Math.PI) * maxW);
      const wSteps = Math.ceil(halfW * 2);

      for (let ws = -wSteps; ws <= wSteps; ws++) {
        const v = (ws / Math.max(wSteps, 1)) * halfW;
        if (Math.abs(v) > halfW) continue;
        const px = cx + nx * v;
        const py = cy + ny * v;
        const ratio = v / Math.max(halfW, 0.5);
        // Vertical fluted bud ridges just like lilybunga.jpg
        const rib = Math.sin(ratio * Math.PI * 3.5);
        const light = ratio * 0.75 + rib * 0.25;

        let col = cMid;
        if (light > 0.35) col = cRim;
        else if (light < -0.25) col = cShadow;
        putLocalPixel(px, py, col, 1 - Math.abs(ratio));
      }
    }

    putLocalPixel(SPRITE_HALF + cosA * budLen, SPRITE_HALF + sinA * budLen, cTip, 2);
    stampLocalToFrame(baseX, baseY, p.leafOutline);
  }

  function drawTrumpetLily(opts, unit, p) {
    const localProg = Math.max(0, Math.min(1, (state.progress - opts.delay) / (1 - opts.delay)));
    if (localProg <= 0.01) return;

    const sprout = Math.min(1, localProg / 0.25);
    const sproutEase = 1 - Math.pow(1 - sprout, 2);
    const bloomRaw = Math.max(0, Math.min(1, (localProg - 0.14) / 0.86));
    const ease = 1 - Math.pow(1 - bloomRaw, 3);

    const pulseScale = 1 + Math.sin(state.pulse * Math.PI) * 0.04;
    const scale = opts.scale * unit * (0.28 + 0.72 * sproutEase) * pulseScale;

    localColor.fill(0);
    localDepth.fill(-9999);

    const cCalyx = packRGB(p.stemDark[0], p.stemDark[1], p.stemDark[2]);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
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
      const petalLen = (isInner ? 24.5 : 26) * scale;
      const maxBend = isInner ? 1.15 : 1.34;
      const closedBend = isInner ? 0.08 : 0.14;

      const uSteps = 28;
      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;
        const bendBase = closedBend + (maxBend - closedBend) * ease;
        const recurve = ease * Math.pow(u, 2.0) * (isInner ? 0.36 : 0.5);
        const bend = bendBase * (0.45 + 0.6 * u) + recurve;

        const r = petalLen * u;
        const pxLocal = Math.cos(azimuth) * Math.sin(bend) * r;
        const pzLocal = Math.sin(azimuth) * Math.sin(bend) * r;
        const pyLocal = Math.cos(bend) * r;

        const rawX = pxLocal;
        const rawY = -(pyLocal * cosTilt - pzLocal * sinTilt);
        const x = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
        const y = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
        const depth = (pyLocal * sinTilt + pzLocal * cosTilt) * 0.25 + (isInner ? 0.45 : 0);

        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 6.0 : 5.4) * scale * (0.42 + 0.58 * ease);
        const halfW = Math.max(0.45, shapeW * widthScale);

        const normLen = Math.hypot(x - SPRITE_HALF, y - SPRITE_HALF) || 1;
        let perpX = -(y - SPRITE_HALF) / normLen;
        let perpY = (x - SPRITE_HALF) / normLen;
        if (normLen < 1.5) {
          perpX = Math.sin(azimuth + opts.rot);
          perpY = -Math.cos(azimuth + opts.rot) * 0.5;
        }

        const wSteps = Math.ceil(halfW * 1.8);
        for (let ws = -wSteps; ws <= wSteps; ws++) {
          const v = (ws / Math.max(wSteps, 1)) * halfW;
          const distRatio = Math.abs(v) / Math.max(halfW, 0.5);
          if (distRatio > 1) continue;

          const sx = x + perpX * v;
          const sy = y + perpY * v;
          const ix = sx | 0;
          const iy = sy | 0;
          const bayer = BAYER_4X4[iy & 3][ix & 3];

          // Golden sunlight hits upper/right surfaces & raised petal ribs
          const sunExp =
            ((sx - SPRITE_HALF) * 0.62 - (sy - SPRITE_HALF) * 0.48) / Math.max(12, petalLen);
          const ribWave = Math.cos(distRatio * Math.PI * 3.0) * 0.16;
          const lightScore = sunExp + ribWave - distRatio * 0.22;

          let col;
          if (u < 0.25) {
            col = ease > 0.2 ? cThroat : cCalyx;
          } else if (ease < 0.24 && u > 0.74) {
            col = cThroat;
          } else if (lightScore > 0.42 + bayer * 0.12) {
            col = cGoldRim;
          } else if (lightScore > 0.22 + bayer * 0.12) {
            col = cGold;
          } else if (lightScore > 0.04 + bayer * 0.1) {
            col = cBright;
          } else if (lightScore < -0.22 - bayer * 0.08 || distRatio > 0.76) {
            col = cShadow;
          } else {
            col = cMid;
          }

          putLocalPixel(sx, sy, col, depth);
        }
      }
    }

    // 6 slender pale-green filaments + dark rust-brown lily anthers
    if (ease > 0.25) {
      const stGrow = Math.min(1, (ease - 0.25) / 0.75);
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6 + opts.petalOffset;
        const sLen = 15.5 * scale * stGrow;
        const sBend = 0.24 + 0.42 * stGrow;

        for (let i = 1; i <= 14; i++) {
          const u = i / 14;
          const r = sLen * u;
          const pxL = Math.cos(az) * Math.sin(sBend * (0.5 + 0.5 * u)) * r;
          const pzL = Math.sin(az) * Math.sin(sBend * (0.5 + 0.5 * u)) * r;
          const pyL = Math.cos(sBend * (0.5 + 0.5 * u)) * r;

          const rawX = pxL;
          const rawY = -(pyL * cosTilt - pzL * sinTilt);
          const sx = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
          const sy = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
          const depth = (pyL * sinTilt + pzL * cosTilt) * 0.25 + 3.2;

          if (i < 12) {
            putLocalPixel(sx, sy, cFil, depth);
          } else {
            putLocalPixel(sx, sy, i === 13 ? cAntLight : cAntDark, depth + 0.4);
            putLocalPixel(sx + 1, sy, cAntDark, depth + 0.35);
          }
        }
      }

      const pLen = 16 * scale * stGrow;
      const pX = SPRITE_HALF - Math.sin(0.26 * cosRot) * pLen * 0.12;
      const pY = SPRITE_HALF - pLen * Math.sin(tilt + 0.24) * 0.48;
      for (let i = 1; i <= 12; i++) {
        const u = i / 12;
        putLocalPixel(
          SPRITE_HALF + (pX - SPRITE_HALF) * u,
          SPRITE_HALF + (pY - SPRITE_HALF) * u,
          cPistil,
          3.4
        );
      }
      putLocalPixel(pX, pY, cFil, 3.7);
      putLocalPixel(pX + 1, pY, cPistil, 3.6);
    }

    stampLocalToFrame(gridW * opts.rx, gridH * opts.ry, p.outline);
  }

  function renderFullComposition() {
    const p = state.isSunset ? PAL.sunset : PAL.night;
    const unit = Math.max(0.88, Math.min(1.5, Math.min(gridW, gridH) / 132));

    frameBuf.set(bgCache);

    if (state.progress > 0.002) {
      drawFoliageLayer(unit, p);

      // Upper-left lily peeking at upper left
      drawTrumpetLily(
        { rx: 0.1, ry: 0.32, scale: 0.86, rot: -0.58, tilt: 0.56, petalOffset: 0.2, delay: 0.24 },
        unit,
        p
      );

      // Mid-left overlapping lily
      drawTrumpetLily(
        { rx: 0.21, ry: 0.5, scale: 1.08, rot: -0.86, tilt: 0.46, petalOffset: -0.14, delay: 0.18 },
        unit,
        p
      );

      // Tall prominent ribbed green lily bud in upper-center
      drawTallGreenBud(unit, p);

      // Hero foreground golden-hour lily on right-center
      drawTrumpetLily(
        { rx: 0.68, ry: 0.57, scale: 1.4, rot: 0.4, tilt: 0.5, petalOffset: 0.1, delay: 0.1 },
        unit,
        p
      );
    }
  }

  function plotOverlayPixel(x, y, col) {
    const ix = x | 0;
    const iy = y | 0;
    if (ix >= 0 && ix < gridW && iy >= 0 && iy < gridH) {
      frameBuf[iy * gridW + ix] = col;
    }
  }

  function drawOverlays(timeSec) {
    const p = state.isSunset ? PAL.sunset : PAL.night;

    if (state.isSunset) {
      for (let i = 0; i < state.dustMotes.length; i++) {
        const m = state.dustMotes[i];
        const shimmer = Math.sin(timeSec * 1.4 + m.phase);
        if (shimmer > 0.25) {
          const dx = m.rx * gridW + Math.sin(timeSec * 0.6 + m.phase) * 3;
          const dy = m.ry * gridH + Math.cos(timeSec * 0.7 + m.phase) * 3;
          plotOverlayPixel(dx, dy, shimmer > 0.7 ? p.dustBright : p.dustDim);
        }
      }
    } else {
      for (let i = 0; i < state.stars.length; i++) {
        const s = state.stars[i];
        const tw = Math.sin(timeSec * 2.2 + s.phase);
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
      pt.vy += 0.004;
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
      const speed = state.targetProgress > state.progress ? 0.58 : 1.1;
      const dir = Math.sign(state.targetProgress - state.progress);
      state.progress = Math.max(0, Math.min(1, state.progress + dir * speed * dt));
      state.cacheValidForBloomed = false;
    } else {
      state.progress = state.targetProgress;
    }

    if (state.pulse > 0) {
      state.pulse = Math.max(0, state.pulse - dt * 2.8);
      state.cacheValidForBloomed = false;
    }

    const currentPct = Math.round(state.progress * 100);
    if (currentPct !== lastPercentShown) {
      lastPercentShown = currentPct;
      syncUI();
    }

    // Fast path: reuse cached pixels when idle (empty or fully bloomed)
    if (state.progress === 0 && state.pulse === 0) {
      frameBuf.set(bgCache);
    } else if (state.progress === 1 && state.pulse === 0 && state.cacheValidForBloomed) {
      frameBuf.set(bloomedCache);
    } else {
      renderFullComposition();
      if (state.progress === 1 && state.pulse === 0) {
        bloomedCache.set(frameBuf);
        state.cacheValidForBloomed = true;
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
