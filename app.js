(() => {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("lilyCanvas");
  const ctx = canvas.getContext("2d");

  const hudTop = document.getElementById("hudTop");
  const toggleBloomBtn = document.getElementById("toggleBloomBtn");
  const skyBtn = document.getElementById("skyBtn");
  const soundBtn = document.getElementById("soundBtn");
  const statusText = document.getElementById("statusText");
  const controlsNav = document.querySelector(".hud-controls");

  const BAYER_2X2 = [
    [0, 2],
    [3, 1],
  ];

  // Local Z-buffered sprite canvas (large enough for hero lily)
  const SPRITE_SIZE = 112;
  const SPRITE_HALF = 56;
  const localColors = new Array(SPRITE_SIZE * SPRITE_SIZE).fill(null);
  const localDepth = new Float32Array(SPRITE_SIZE * SPRITE_SIZE);

  let gridW = 130;
  let gridH = 220;
  let foliageColors = new Array(gridW * gridH).fill(null);
  let foliageDepth = new Float32Array(gridW * gridH);

  const state = {
    progress: 0,
    targetProgress: 0,
    isSunset: true,
    soundEnabled: true,
    pulse: 0,
    particles: [],
    dustMotes: Array.from({ length: 16 }, (_, i) => ({
      rx: ((i * 29 + 11) % 92) / 100 + 0.04,
      ry: ((i * 37 + 7) % 88) / 100 + 0.06,
      phase: i * 1.15,
    })),
    stars: Array.from({ length: 56 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
  };

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const pixelScale = Math.max(3, Math.floor(Math.min(vw, vh) / 128));
    const nextW = Math.max(108, Math.ceil(vw / pixelScale));
    const nextH = Math.max(108, Math.ceil(vh / pixelScale));

    if (nextW !== gridW || nextH !== gridH || canvas.width !== nextW || canvas.height !== nextH) {
      gridW = nextW;
      gridH = nextH;
      canvas.width = gridW;
      canvas.height = gridH;
      ctx.imageSmoothingEnabled = false;
      foliageColors = new Array(gridW * gridH).fill(null);
      foliageDepth = new Float32Array(gridW * gridH);
    }
  }

  let audioCtx = null;

  function ensureAudio() {
    if (!state.soundEnabled) return null;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playChime(notes, stepSec = 0.075) {
    const ac = ensureAudio();
    if (!ac) return;

    const now = ac.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now + idx * stepSec);

      gain.gain.setValueAtTime(0.0001, now + idx * stepSec);
      gain.gain.exponentialRampToValueAtTime(0.036, now + idx * stepSec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * stepSec + stepSec * 1.9);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec * 2);
    });
  }

  function spawnSparkles(count, originX, originY, spreadX = 16, spreadY = 16) {
    const colors = state.isSunset
      ? ["#fff2c4", "#ffcf7d", "#ffffff"]
      : ["#fff7ae", "#ff9ecd", "#ffffff"];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.7;
      const speed = 0.14 + Math.random() * 0.36;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spreadX,
        y: originY + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.15,
        life: 1,
        decay: 0.014 + Math.random() * 0.014,
        cross: Math.random() > 0.55,
        color: colors[i % colors.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    if (typeof tapX === "number" && typeof tapY === "number") {
      spawnSparkles(12, tapX, tapY, 10, 10);
    }

    if (state.targetProgress < 0.5) {
      state.targetProgress = 1;
      state.pulse = 1;
      spawnSparkles(22, gridW * 0.55, gridH * 0.5, 36, 36);
      playChime([440.0, 554.37, 659.25, 880.0], 0.075);
    } else {
      state.pulse = 1;
      spawnSparkles(16, gridW * 0.58, gridH * 0.52, 32, 28);
      playChime([659.25, 880.0, 1108.73], 0.06);
    }
    syncUI();
  }

  function toggleBloomButton() {
    if (state.targetProgress < 0.5) {
      triggerFromScreen(gridW * 0.6, gridH * 0.55);
    } else {
      state.targetProgress = 0;
      state.pulse = 0.4;
      playChime([659.25, 554.37, 440.0], 0.06);
      syncUI();
    }
  }

  function syncUI() {
    if (state.targetProgress >= 0.5) {
      toggleBloomBtn.textContent = "KOSONGKAN";
      if (state.progress > 0.96) {
        hudTop.classList.add("is-hidden");
      } else {
        hudTop.classList.remove("is-hidden");
        statusText.textContent = "Bunga lili sedang mekar...";
      }
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      hudTop.classList.remove("is-hidden");
      statusText.textContent =
        state.progress < 0.03
          ? "Ketuk layar untuk mekar"
          : "Mengosongkan layar...";
    }

    skyBtn.textContent = state.isSunset ? "SENJA" : "MALAM";
    soundBtn.textContent = state.soundEnabled ? "SUARA: ON" : "SUARA: OFF";
    document.body.className = state.isSunset ? "theme-sunset" : "theme-night";
  }

  function drawBackground(timeSec) {
    if (state.isSunset) {
      // Warm sunlit wall with diagonal golden window beam on upper-right (matching lilybunga.jpg)
      const wallBands = ["#8b7564", "#9e8673", "#ad9580", "#ba9e86"];
      for (let y = 0; y < gridH; y++) {
        const ny = y / Math.max(1, gridH - 1);
        for (let x = 0; x < gridW; x++) {
          const nx = x / Math.max(1, gridW - 1);
          const threshold = (BAYER_2X2[y & 1][x & 1] + 0.5) / 4;

          // Base wall gradient (darker on bottom-left, warmer toward upper-right)
          const wallVal = Math.max(0, Math.min(1, nx * 0.55 + (1 - ny) * 0.45)) * (wallBands.length - 1);
          const band = Math.min(Math.floor(wallVal), wallBands.length - 2);
          let col = wallVal - band > threshold ? wallBands[band + 1] : wallBands[band];

          // Diagonal window sunlight beam on the right side
          const beamLeft = 0.85 - ny * 0.12;
          const beamTop = 0.04 + (1 - nx) * 0.12;
          const beamBottom = 0.58 - (1 - nx) * 0.08;
          const inWindowMullion = ny > 0.34 && ny < 0.39 && nx > 0.8;

          if (nx > beamLeft && ny > beamTop && ny < beamBottom && !inWindowMullion) {
            const softEdge = Math.min(1, (nx - beamLeft) / 0.05);
            if (softEdge > threshold) {
              const sunMix = (1 - ny) * 0.5 + nx * 0.5;
              col = sunMix > 0.72 + threshold * 0.12 ? "#f6b769" : "#e59c4d";
            }
          }

          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    } else {
      const skyColors = ["#0c0f24", "#171c3d", "#262856", "#3a326c"];
      for (let y = 0; y < gridH; y++) {
        const norm = (y / Math.max(1, gridH - 1)) * (skyColors.length - 1);
        const band = Math.min(Math.floor(norm), skyColors.length - 2);
        const frac = norm - band;
        for (let x = 0; x < gridW; x++) {
          const threshold = (BAYER_2X2[y & 1][x & 1] + 0.5) / 4;
          ctx.fillStyle = frac > threshold ? skyColors[band + 1] : skyColors[band];
          ctx.fillRect(x, y, 1, 1);
        }
      }

      state.stars.forEach((s) => {
        const twinkle = Math.sin(timeSec * 2.5 + s.phase);
        if (twinkle > -0.2) {
          ctx.fillStyle = twinkle > 0.65 ? "#fff7c2" : "#9ea8db";
          ctx.fillRect(Math.floor(s.rx * gridW), Math.floor(s.ry * gridH), 1, 1);
        }
      });
    }
  }

  function clearFoliage() {
    foliageColors.fill(null);
    foliageDepth.fill(-9999);
  }

  function putFoliagePixel(x, y, color, depth) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= gridW || iy < 0 || iy >= gridH) return;
    const idx = iy * gridW + ix;
    if (depth >= foliageDepth[idx]) {
      foliageDepth[idx] = depth;
      foliageColors[idx] = color;
    }
  }

  function clearLocalBuffer() {
    localColors.fill(null);
    localDepth.fill(-9999);
  }

  function putLocalPixel(x, y, color, depth) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= SPRITE_SIZE || iy < 0 || iy >= SPRITE_SIZE) return;
    const idx = iy * SPRITE_SIZE + ix;
    if (depth >= localDepth[idx]) {
      localDepth[idx] = depth;
      localColors[idx] = color;
    }
  }

  function drawCurvedStem(x0, y0, cx, cy, x1, y1, grow, thickness = 1.6, depth = -6) {
    if (grow <= 0.01) return;
    const steps = 48;
    const maxStep = Math.floor(steps * grow);
    for (let i = 0; i <= maxStep; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const px = inv * inv * x0 + 2 * inv * u * cx + u * u * x1;
      const py = inv * inv * y0 + 2 * inv * u * cy + u * u * y1;
      for (let ox = 0; ox < thickness; ox++) {
        const col =
          ox > 0
            ? state.isSunset
              ? "#9ba83c"
              : "#5ab363"
            : state.isSunset
              ? "#4c6222"
              : "#2d6f3d";
        putFoliagePixel(px + ox, py, col, depth);
      }
    }
  }

  function drawArchingLeaf(bx, by, angle, len, curl, grow, depth, maxHalfW = 3.2) {
    if (grow <= 0.01) return;
    const steps = 34;
    const maxStep = Math.floor(steps * grow);
    for (let i = 0; i <= maxStep; i++) {
      const u = i / steps;
      const curAngle = angle + curl * u;
      const dist = len * u;
      const cx = bx + Math.cos(curAngle) * dist;
      const cy = by + Math.sin(curAngle) * dist;

      const halfW = Math.max(0.5, Math.sin(Math.pow(u, 0.78) * Math.PI) * maxHalfW);
      const nx = -Math.sin(curAngle);
      const ny = Math.cos(curAngle);

      for (let w = -Math.ceil(halfW * 1.5); w <= Math.ceil(halfW * 1.5); w++) {
        const v = w * 0.7;
        if (Math.abs(v) > halfW) continue;
        const px = cx + nx * v;
        const py = cy + ny * v;
        const lightSide = ny * v < -halfW * 0.25 || nx * v > halfW * 0.3;

        let col;
        if (state.isSunset) {
          if (lightSide) col = "#b7b244";
          else if (Math.abs(v) > halfW * 0.55) col = "#2a3b14";
          else col = "#566c27";
        } else {
          if (lightSide) col = "#63bf6c";
          else if (Math.abs(v) > halfW * 0.55) col = "#215430";
          else col = "#3b8a4e";
        }
        putFoliagePixel(px, py, col, depth + u * 0.2);
      }
    }
  }

  function drawFoliageLayer(timeSec, unit) {
    const foliageGrow = Math.min(1, state.progress / 0.52);
    if (foliageGrow <= 0.01) return;

    const easeF = 1 - Math.pow(1 - foliageGrow, 2.2);
    const sway = Math.sin(timeSec * 1.2) * 0.9 * easeF;

    clearFoliage();

    // Stems rising from bottom-left/center up to the 3 lilies & tall green bud
    drawCurvedStem(
      gridW * 0.54,
      gridH + 2,
      gridW * 0.6,
      gridH * 0.78,
      gridW * 0.65 + sway,
      gridH * 0.58,
      easeF,
      2.2,
      -5
    );
    drawCurvedStem(
      gridW * 0.34,
      gridH + 2,
      gridW * 0.37,
      gridH * 0.68,
      gridW * 0.4 + sway * 0.8,
      gridH * 0.37,
      easeF,
      2.2,
      -4
    );
    drawCurvedStem(
      gridW * 0.2,
      gridH + 2,
      gridW * 0.22,
      gridH * 0.74,
      gridW * 0.24 + sway * 0.7,
      gridH * 0.51,
      easeF,
      2.0,
      -6
    );
    drawCurvedStem(
      gridW * 0.14,
      gridH + 2,
      gridW * 0.14,
      gridH * 0.65,
      gridW * 0.14 + sway * 0.6,
      gridH * 0.35,
      easeF,
      1.8,
      -7
    );

    // Lush arching lily leaves framing the lower half (like lilybunga.jpg)
    const leafGrow = Math.max(0, Math.min(1, (state.progress - 0.06) / 0.52));
    const easeL = 1 - Math.pow(1 - leafGrow, 2);

    const leaves = [
      { bx: 0.28, by: 0.98, angle: -2.35, len: 38, curl: -0.45, w: 3.4, d: -3 },
      { bx: 0.34, by: 0.94, angle: -0.95, curl: 0.55, len: 42, w: 3.8, d: -2 },
      { bx: 0.4, by: 0.88, angle: -0.55, curl: 0.68, len: 52, w: 4.1, d: -1.5 },
      { bx: 0.46, by: 0.98, angle: -0.35, curl: 0.45, len: 44, w: 3.6, d: -1 },
      { bx: 0.22, by: 0.84, angle: -2.65, curl: -0.35, len: 36, w: 3.3, d: -4 },
      { bx: 0.18, by: 0.74, angle: -2.4, curl: -0.4, len: 34, w: 3.0, d: -4.5 },
      { bx: 0.3, by: 0.78, angle: -0.75, curl: 0.6, len: 46, w: 3.7, d: -2.5 },
      { bx: 0.48, by: 0.74, angle: -0.4, curl: 0.65, len: 44, w: 3.5, d: -2 },
      { bx: 0.58, by: 0.86, angle: 0.05, curl: 0.35, len: 36, w: 3.3, d: -1.2 },
      { bx: 0.1, by: 0.94, angle: -1.9, curl: -0.5, len: 30, w: 3.0, d: -3.5 },
    ];

    leaves.forEach((lf, idx) => {
      const leafSway = Math.sin(timeSec * 1.1 + idx) * 0.03;
      drawArchingLeaf(
        gridW * lf.bx + sway * 0.3,
        gridH * lf.by,
        lf.angle + leafSway,
        lf.len * unit,
        lf.curl,
        easeL,
        lf.d,
        lf.w * unit
      );
    });

    // Flush foliage to canvas with subtle natural dark-olive outline
    const outline = state.isSunset ? "#262a11" : "#141c24";
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const col = foliageColors[idx];
        if (col !== null) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        } else {
          const hasNeighbor =
            (x > 0 && foliageColors[idx - 1] !== null) ||
            (x < gridW - 1 && foliageColors[idx + 1] !== null) ||
            (y > 0 && foliageColors[idx - gridW] !== null) ||
            (y < gridH - 1 && foliageColors[idx + gridW] !== null);
          if (hasNeighbor) {
            ctx.fillStyle = outline;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
  }

  function stampLocalSprite(dstCx, dstCy, outlineColor) {
    const ox = Math.round(dstCx) - SPRITE_HALF;
    const oy = Math.round(dstCy) - SPRITE_HALF;

    for (let y = 0; y < SPRITE_SIZE; y++) {
      const gy = oy + y;
      if (gy < 0 || gy >= gridH) continue;
      for (let x = 0; x < SPRITE_SIZE; x++) {
        const gx = ox + x;
        if (gx < 0 || gx >= gridW) continue;
        const idx = y * SPRITE_SIZE + x;
        const col = localColors[idx];
        if (col !== null) {
          ctx.fillStyle = col;
          ctx.fillRect(gx, gy, 1, 1);
        } else {
          const hasNeighbor =
            (x > 0 && localColors[idx - 1] !== null) ||
            (x < SPRITE_SIZE - 1 && localColors[idx + 1] !== null) ||
            (y > 0 && localColors[idx - SPRITE_SIZE] !== null) ||
            (y < SPRITE_SIZE - 1 && localColors[idx + SPRITE_SIZE] !== null);
          if (hasNeighbor) {
            ctx.fillStyle = outlineColor;
            ctx.fillRect(gx, gy, 1, 1);
          }
        }
      }
    }
  }

  function drawTallGreenBud(timeSec, unit) {
    const prog = Math.max(0, Math.min(1, (state.progress - 0.14) / 0.55));
    if (prog <= 0.01) return;

    const ease = 1 - Math.pow(1 - prog, 2.5);
    const sway = Math.sin(timeSec * 1.2 + 0.6) * 0.8 * ease;
    const baseX = gridW * 0.4 + sway;
    const baseY = gridH * 0.37;

    clearLocalBuffer();

    const budLen = 28 * unit * (0.25 + 0.75 * ease);
    const maxW = 5.4 * unit * (0.4 + 0.6 * ease);
    const tiltAngle = -Math.PI / 2 + 0.14;
    const cosA = Math.cos(tiltAngle);
    const sinA = Math.sin(tiltAngle);
    const nx = -sinA;
    const ny = cosA;

    for (let i = 0; i <= 38; i++) {
      const u = i / 38;
      const dist = budLen * u;
      const cx = SPRITE_HALF + cosA * dist;
      const cy = SPRITE_HALF + sinA * dist;
      // Plump base, tapered pointed lily bud tip
      const halfW = Math.max(0.4, Math.sin(Math.pow(u, 0.68) * Math.PI) * maxW);

      for (let ws = -Math.ceil(halfW * 2); ws <= Math.ceil(halfW * 2); ws++) {
        const v = (ws / Math.max(Math.ceil(halfW * 2), 1)) * halfW;
        if (Math.abs(v) > halfW) continue;

        const px = cx + nx * v;
        const py = cy + ny * v;
        const ratio = v / Math.max(halfW, 0.5);
        const rib = Math.abs(Math.abs(ratio) - 0.42) < 0.08;

        let col;
        if (state.isSunset) {
          if (ratio > 0.38) col = "#e4d86c"; // Sunlit golden right edge
          else if (ratio > 0.05) col = rib ? "#6b852e" : "#a1b84b";
          else if (ratio > -0.45) col = rib ? "#4e6620" : "#7e993b";
          else col = "#49601e"; // Shaded left edge
        } else {
          if (ratio > 0.25) col = "#96d474";
          else if (ratio < -0.35) col = "#357042";
          else col = rib ? "#468a4f" : "#6ab568";
        }
        putLocalPixel(px, py, col, 1 - Math.abs(ratio));
      }
    }

    // Small brown-tipped apex like real lily bud
    putLocalPixel(
      SPRITE_HALF + cosA * budLen,
      SPRITE_HALF + sinA * budLen,
      state.isSunset ? "#8c5927" : "#4b7d48",
      2
    );

    stampLocalSprite(baseX, baseY, state.isSunset ? "#3b471a" : "#18242e");
  }

  function drawTrumpetLily(opts, timeSec, unit) {
    const localProg = Math.max(0, Math.min(1, (state.progress - opts.delay) / (1 - opts.delay)));
    if (localProg <= 0.01) return;

    const sprout = Math.min(1, localProg / 0.25);
    const sproutEase = 1 - Math.pow(1 - sprout, 2);
    const bloomRaw = Math.max(0, Math.min(1, (localProg - 0.14) / 0.86));
    const ease = 1 - Math.pow(1 - bloomRaw, 3);

    const pulseScale = 1 + Math.sin(state.pulse * Math.PI) * 0.04;
    const scale = opts.scale * unit * (0.28 + 0.72 * sproutEase) * pulseScale;

    const swayX = Math.sin(timeSec * 1.2 + opts.swayPhase) * 0.8 * ease;
    const swayY = Math.cos(timeSec * 1.0 + opts.swayPhase) * 0.5 * ease;

    clearLocalBuffer();

    // Small green calyx base
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        putLocalPixel(
          SPRITE_HALF + dx,
          SPRITE_HALF + dy,
          state.isSunset ? "#738b34" : "#468c53",
          -4
        );
      }
    }

    const tilt = opts.tilt;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const cosRot = Math.cos(opts.rot);
    const sinRot = Math.sin(opts.rot);

    // 6 sweeping curved lily petals
    for (let p = 0; p < 6; p++) {
      const isInner = p % 2 === 1;
      const azimuth = -Math.PI / 2 + (p * Math.PI * 2) / 6 + opts.petalOffset;
      const petalLen = (isInner ? 23 : 24.5) * scale;
      const maxBend = isInner ? 1.18 : 1.36;
      const closedBend = isInner ? 0.08 : 0.14;

      const uSteps = 30;
      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;
        const bendBase = closedBend + (maxBend - closedBend) * ease;
        // Graceful trumpet flare + recurved lily tips
        const recurve = ease * Math.pow(u, 2.1) * (isInner ? 0.34 : 0.48);
        const bend = bendBase * (0.48 + 0.58 * u) + recurve;

        const r = petalLen * u;
        const pxLocal = Math.cos(azimuth) * Math.sin(bend) * r;
        const pzLocal = Math.sin(azimuth) * Math.sin(bend) * r;
        const pyLocal = Math.cos(bend) * r;

        const rawX = pxLocal;
        const rawY = -(pyLocal * cosTilt - pzLocal * sinTilt);
        const x = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
        const y = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
        const depth = (pyLocal * sinTilt + pzLocal * cosTilt) * 0.25 + (isInner ? 0.45 : 0);

        // Broad graceful lily petals tapering cleanly to pointed tips
        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 5.6 : 5.0) * scale * (0.42 + 0.58 * ease);
        const halfW = Math.max(0.45, shapeW * widthScale);

        const normLen = Math.hypot(x - SPRITE_HALF, y - SPRITE_HALF) || 1;
        let perpX = -(y - SPRITE_HALF) / normLen;
        let perpY = (x - SPRITE_HALF) / normLen;
        if (normLen < 1.5) {
          perpX = Math.sin(azimuth + opts.rot);
          perpY = -Math.cos(azimuth + opts.rot) * 0.5;
        }

        const wSteps = Math.ceil(halfW * 2.1);
        for (let ws = -wSteps; ws <= wSteps; ws++) {
          const v = (ws / Math.max(wSteps, 1)) * halfW;
          const distRatio = Math.abs(v) / Math.max(halfW, 0.5);
          if (distRatio > 1) continue;

          const sx = x + perpX * v;
          const sy = y + perpY * v;

          // Directional golden-hour light from upper-right!
          const sunExposure = ((sx - SPRITE_HALF) * 0.65 - (sy - SPRITE_HALF) * 0.45) / Math.max(12, petalLen);
          const vein = Math.abs(distRatio - 0.36) < 0.07 || distRatio < 0.1;

          let col;
          if (state.isSunset) {
            if (u < 0.26) {
              col = ease > 0.2 ? "#c7d478" : "#89a344"; // Pale lime throat
            } else if (ease < 0.25 && u > 0.75) {
              col = "#9db357";
            } else if (sunExposure > 0.28 || (distRatio > 0.68 && sunExposure > 0.02)) {
              col = sunExposure > 0.48 ? "#ffcf82" : "#ffebc0"; // Golden sunset rim highlight
            } else if (sunExposure < -0.22 || distRatio > 0.74) {
              col = "#b69c87"; // Warm taupe shadow
            } else if (vein) {
              col = sunExposure > 0.08 ? "#fff7e5" : "#d7c3ae"; // Subtle ribbed lily veins
            } else {
              col = "#efe0cc"; // Creamy white petal
            }
          } else {
            if (u < 0.26) {
              col = ease > 0.2 ? "#d5e89e" : "#74bd6d";
            } else if (distRatio < 0.16) {
              col = "#ffffff";
            } else if (distRatio > 0.7) {
              col = "#d8cee6";
            } else {
              col = "#f6f2e9";
            }
          }

          putLocalPixel(sx, sy, col, depth);
        }
      }
    }

    // 6 slender pale-green stamens tipped with dark rust-brown anthers (like lilybunga.jpg)
    if (ease > 0.26) {
      const stGrow = Math.min(1, (ease - 0.26) / 0.74);
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6 + opts.petalOffset;
        const sLen = 14.5 * scale * stGrow;
        const sBend = 0.24 + 0.44 * stGrow;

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
            putLocalPixel(sx, sy, state.isSunset ? "#c5d171" : "#d9ec9c", depth);
          } else {
            // Elongated dark rust-brown lily anther
            const antherCol = i === 13 && state.isSunset ? "#a83e18" : "#6b2009";
            putLocalPixel(sx, sy, antherCol, depth + 0.4);
            putLocalPixel(sx + 1, sy, "#8a2d0f", depth + 0.35);
          }
        }
      }

      // Central green stigma / pistil
      const pLen = 15 * scale * stGrow;
      const pX = SPRITE_HALF + (-Math.sin(0.28 * cosRot) * pLen * 0.12);
      const pY = SPRITE_HALF - pLen * Math.sin(tilt + 0.25) * 0.5;
      for (let i = 1; i <= 12; i++) {
        const u = i / 12;
        putLocalPixel(
          SPRITE_HALF + (pX - SPRITE_HALF) * u,
          SPRITE_HALF + (pY - SPRITE_HALF) * u,
          "#9ab54b",
          3.4
        );
      }
      putLocalPixel(pX, pY, "#b8cf65", 3.7);
      putLocalPixel(pX + 1, pY, "#8ea83f", 3.6);
    }

    const outline = state.isSunset ? "#5c4939" : "#161024";
    stampLocalSprite(gridW * opts.rx + swayX, gridH * opts.ry + swayY, outline);
  }

  function drawParticles(timeSec) {
    // Gentle sunlit floating pixel dust motes in sunset mode (or faint stars)
    if (state.isSunset) {
      state.dustMotes.forEach((m) => {
        const shimmer = Math.sin(timeSec * 1.4 + m.phase);
        if (shimmer > 0.2) {
          const dx = Math.round(m.rx * gridW + Math.sin(timeSec * 0.6 + m.phase) * 3);
          const dy = Math.round(m.ry * gridH + Math.cos(timeSec * 0.7 + m.phase) * 3);
          ctx.fillStyle = shimmer > 0.68 ? "#ffe6ad" : "#d9b485";
          ctx.fillRect(dx, dy, 1, 1);
        }
      });
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.004;
      p.life -= p.decay;

      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }

      const px = Math.round(p.x);
      const py = Math.round(p.y);
      ctx.fillStyle = p.color;
      ctx.fillRect(px, py, 1, 1);
      if (p.cross && p.life > 0.45) {
        ctx.fillRect(px - 1, py, 1, 1);
        ctx.fillRect(px + 1, py, 1, 1);
        ctx.fillRect(px, py - 1, 1, 1);
        ctx.fillRect(px, py + 1, 1, 1);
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
      const speed = state.targetProgress > state.progress ? 0.56 : 1.05;
      const dir = Math.sign(state.targetProgress - state.progress);
      state.progress = Math.max(0, Math.min(1, state.progress + dir * speed * dt));
    } else {
      state.progress = state.targetProgress;
    }

    if (state.pulse > 0) {
      state.pulse = Math.max(0, state.pulse - dt * 2.6);
    }

    const currentPct = Math.round(state.progress * 100);
    if (currentPct !== lastPercentShown) {
      lastPercentShown = currentPct;
      syncUI();
    }

    const unit = Math.max(0.85, Math.min(1.5, Math.min(gridW, gridH) / 128));

    drawBackground(timeSec);

    if (state.progress > 0.002) {
      drawFoliageLayer(timeSec, unit);

      // Upper-left lily (background)
      drawTrumpetLily(
        {
          rx: 0.13,
          ry: 0.35,
          scale: 0.84,
          rot: -0.58,
          tilt: 0.54,
          petalOffset: 0.2,
          delay: 0.24,
          swayPhase: 0.4,
        },
        timeSec,
        unit
      );

      // Mid-left overlapping lily
      drawTrumpetLily(
        {
          rx: 0.25,
          ry: 0.51,
          scale: 1.06,
          rot: -0.85,
          tilt: 0.46,
          petalOffset: -0.15,
          delay: 0.18,
          swayPhase: 1.1,
        },
        timeSec,
        unit
      );

      // Tall prominent ribbed green bud rising at upper-center
      drawTallGreenBud(timeSec, unit);

      // Hero foreground sunlit lily on right-center
      drawTrumpetLily(
        {
          rx: 0.65,
          ry: 0.57,
          scale: 1.32,
          rot: 0.42,
          tilt: 0.5,
          petalOffset: 0.12,
          delay: 0.12,
          swayPhase: 1.9,
        },
        timeSec,
        unit
      );
    }

    drawParticles(timeSec);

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
