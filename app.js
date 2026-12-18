(() => {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("lilyCanvas");
  const ctx = canvas.getContext("2d");

  const toggleBloomBtn = document.getElementById("toggleBloomBtn");
  const paletteBtn = document.getElementById("paletteBtn");
  const skyBtn = document.getElementById("skyBtn");
  const soundBtn = document.getElementById("soundBtn");
  const statusText = document.getElementById("statusText");
  const controlsNav = document.querySelector(".hud-controls");

  const LILY_COLORS = {
    white: {
      tip: "#fffdf7",
      light: "#f6f2e9",
      mid: "#e2d9ee",
      throat: "#d5e89e",
      spot: "#b4769c",
      midrib: "#ffffff",
      anther: "#f59e0b",
      antherShade: "#b45309",
      filament: "#d9ec9c",
    },
    pink: {
      tip: "#ffeaf4",
      light: "#ff9ec4",
      mid: "#e35494",
      throat: "#fff2b2",
      spot: "#8a1c53",
      midrib: "#ffd6e9",
      anther: "#ffb703",
      antherShade: "#c96a00",
      filament: "#f6e58d",
    },
    gold: {
      tip: "#fff7cf",
      light: "#ffd447",
      mid: "#ee981c",
      throat: "#fffbe0",
      spot: "#9c4215",
      midrib: "#fff099",
      anther: "#ff5c33",
      antherShade: "#a82914",
      filament: "#fff3b0",
    },
  };

  const BOUQUET_THEMES = [
    {
      name: "CAMPUR",
      sequence: ["pink", "white", "gold", "white", "pink", "gold", "white", "pink", "gold"],
      wrapBack: "#ead3b8",
      wrapLight: "#f6e4cd",
      wrapShade: "#cca987",
      ribbon: "#e85d8c",
      ribbonShade: "#a8325c",
      ribbonLight: "#ff9bbd",
      sparkle: ["#fff7ae", "#ff9ecd", "#ffffff"],
    },
    {
      name: "PUTIH",
      sequence: Array(9).fill("white"),
      wrapBack: "#d9d2e9",
      wrapLight: "#ece6f7",
      wrapShade: "#b2a8cb",
      ribbon: "#f2b84b",
      ribbonShade: "#b87f1e",
      ribbonLight: "#ffe194",
      sparkle: ["#fff7ae", "#d8f3ff", "#ffffff"],
    },
    {
      name: "PINK",
      sequence: Array(9).fill("pink"),
      wrapBack: "#f2d6df",
      wrapLight: "#fae8ee",
      wrapShade: "#d2a8b6",
      ribbon: "#c93b76",
      ribbonShade: "#8a1e4d",
      ribbonLight: "#ff85b3",
      sparkle: ["#ffd6ec", "#ffe066", "#ffffff"],
    },
    {
      name: "EMAS",
      sequence: Array(9).fill("gold"),
      wrapBack: "#d8dec8",
      wrapLight: "#ebf0dd",
      wrapShade: "#aeb89a",
      ribbon: "#e05a3a",
      ribbonShade: "#9e331c",
      ribbonLight: "#ff9678",
      sparkle: ["#fff3b0", "#ff9f1c", "#ffffff"],
    },
  ];

  // 9 lily blooms arranged to fill the screen as a tilted bouquet
  const BOUQUET_FLOWERS = [
    { nx: 0.0, ny: -0.05, scale: 1.08, delay: 0.0, aim: 0.02, zBias: 1.6 },
    { nx: -0.08, ny: -0.56, scale: 0.94, delay: 0.08, aim: -0.16, zBias: 0.4 },
    { nx: 0.5, ny: -0.44, scale: 0.92, delay: 0.12, aim: 0.24, zBias: 0.6 },
    { nx: -0.54, ny: -0.34, scale: 0.9, delay: 0.1, aim: -0.32, zBias: 0.5 },
    { nx: -0.6, ny: 0.18, scale: 0.88, delay: 0.16, aim: -0.38, zBias: 1.0 },
    { nx: 0.58, ny: 0.12, scale: 0.94, delay: 0.14, aim: 0.34, zBias: 1.1 },
    { nx: -0.22, ny: 0.4, scale: 0.86, delay: 0.2, aim: -0.14, zBias: 2.0 },
    { nx: 0.34, ny: 0.42, scale: 0.84, delay: 0.22, aim: 0.26, zBias: 1.9 },
    { nx: 0.22, ny: -0.76, scale: 0.78, delay: 0.18, aim: 0.12, zBias: 0.1 },
  ];

  // Perimeter lily leaves & baby's breath filler sprigs
  const BOUQUET_LEAVES = [
    { sx: -0.3, sy: 0.52, angle: -2.2, len: 34 },
    { sx: -0.66, sy: 0.02, angle: -2.55, len: 28 },
    { sx: -0.58, sy: -0.42, angle: -2.15, len: 26 },
    { sx: -0.12, sy: -0.72, angle: -1.75, len: 24 },
    { sx: 0.38, sy: -0.68, angle: -1.1, len: 26 },
    { sx: 0.68, sy: -0.2, angle: -0.65, len: 28 },
    { sx: 0.64, sy: 0.28, angle: -0.3, len: 28 },
    { sx: 0.28, sy: 0.56, angle: 0.1, len: 24 },
  ];

  const FILLER_SPRIGS = [
    { nx: -0.34, ny: -0.58 },
    { nx: 0.42, ny: -0.64 },
    { nx: -0.74, ny: -0.1 },
    { nx: 0.74, ny: -0.12 },
    { nx: -0.46, ny: 0.38 },
    { nx: 0.54, ny: 0.34 },
    { nx: 0.06, ny: 0.52 },
    { nx: 0.04, ny: -0.86 },
  ];

  const BAYER_2X2 = [
    [0, 2],
    [3, 1],
  ];

  const BOUQUET_TILT = 0.33; // Tilted slightly diagonally (~19 deg)
  const COS_TILT = Math.cos(BOUQUET_TILT);
  const SIN_TILT = Math.sin(BOUQUET_TILT);

  let gridW = 112;
  let gridH = 112;
  let spriteColors = new Array(gridW * gridH).fill(null);
  let spriteDepth = new Float32Array(gridW * gridH);

  const state = {
    bloom: 0,
    targetBloom: 0,
    themeIndex: 0,
    isNight: true,
    soundEnabled: true,
    pulse: 0,
    particles: [],
    stars: Array.from({ length: 56 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
    fireflies: Array.from({ length: 14 }, (_, i) => ({
      rx: 0.06 + (((i * 29 + 11) % 88) / 100),
      ry: 0.1 + (((i * 19 + 5) % 74) / 100),
      phase: i * 1.3,
    })),
  };

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const pixelScale = Math.max(3, Math.floor(Math.min(vw, vh) / 112));
    const nextW = Math.max(96, Math.ceil(vw / pixelScale));
    const nextH = Math.max(96, Math.ceil(vh / pixelScale));

    if (nextW !== gridW || nextH !== gridH || canvas.width !== nextW || canvas.height !== nextH) {
      gridW = nextW;
      gridH = nextH;
      canvas.width = gridW;
      canvas.height = gridH;
      ctx.imageSmoothingEnabled = false;
      spriteColors = new Array(gridW * gridH).fill(null);
      spriteDepth = new Float32Array(gridW * gridH);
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
      gain.gain.exponentialRampToValueAtTime(0.04, now + idx * stepSec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * stepSec + stepSec * 1.9);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec * 2);
    });
  }

  function getBouquetMetrics() {
    const minSide = Math.min(gridW, gridH);
    const centerX = Math.round(gridW * 0.51);
    const centerY = Math.round(gridH * 0.43);
    const spanX = Math.max(minSide * 0.43, gridW * 0.36);
    const spanY = Math.max(minSide * 0.38, gridH * 0.28);
    const flowerScaleUnit = Math.max(0.82, Math.min(1.38, minSide / 112));
    return { centerX, centerY, spanX, spanY, flowerScaleUnit };
  }

  function toBouquetPoint(lx, ly, metrics) {
    return {
      x: metrics.centerX + (lx * COS_TILT - ly * SIN_TILT),
      y: metrics.centerY + (lx * SIN_TILT + ly * COS_TILT),
    };
  }

  function spawnSparkles(count, originX, originY, spreadX = 16, spreadY = 16) {
    const theme = BOUQUET_THEMES[state.themeIndex];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.7;
      const speed = 0.16 + Math.random() * 0.48;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spreadX,
        y: originY + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.18,
        life: 1,
        decay: 0.014 + Math.random() * 0.014,
        cross: Math.random() > 0.45,
        color: theme.sparkle[i % theme.sparkle.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    const m = getBouquetMetrics();

    if (typeof tapX === "number" && typeof tapY === "number") {
      spawnSparkles(12, tapX, tapY, 8, 8);
    }

    if (state.targetBloom < 0.5) {
      state.targetBloom = 1;
      state.pulse = 1;
      spawnSparkles(28, m.centerX, m.centerY, m.spanX * 1.4, m.spanY * 1.4);
      playChime([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.065);
    } else {
      state.pulse = 1;
      spawnSparkles(20, m.centerX, m.centerY, m.spanX * 1.5, m.spanY * 1.5);
      playChime([783.99, 987.77, 1174.66], 0.055);
    }
    syncUI();
  }

  function toggleBloomButton() {
    const m = getBouquetMetrics();
    if (state.targetBloom < 0.5) {
      triggerFromScreen(m.centerX, m.centerY);
    } else {
      state.targetBloom = 0;
      state.pulse = 0.6;
      playChime([659.25, 523.25, 392.0], 0.06);
      syncUI();
    }
  }

  function syncUI() {
    if (state.targetBloom >= 0.5) {
      toggleBloomBtn.textContent = "KUNCUPKAN";
      statusText.textContent =
        state.bloom > 0.96
          ? "Buket mekar penuh! Ketuk layar untuk kilauan"
          : "Buket bunga lili sedang mekar...";
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      statusText.textContent =
        state.bloom < 0.04
          ? "Ketuk layar untuk mekar"
          : "Buket bunga lili menguncup...";
    }

    paletteBtn.textContent = BOUQUET_THEMES[state.themeIndex].name;
    skyBtn.textContent = state.isNight ? "MALAM" : "SIANG";
    soundBtn.textContent = state.soundEnabled ? "SUARA: ON" : "SUARA: OFF";
    document.body.className = state.isNight ? "theme-night" : "theme-day";
  }

  function clearSprite() {
    spriteColors.fill(null);
    spriteDepth.fill(-9999);
  }

  function putSpritePixel(x, y, color, depth = 0) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= gridW || iy < 0 || iy >= gridH) return;
    const idx = iy * gridW + ix;
    if (depth >= spriteDepth[idx]) {
      spriteDepth[idx] = depth;
      spriteColors[idx] = color;
    }
  }

  function fillSpritePolygon(pts, colorFn, depthFn) {
    let minX = gridW;
    let maxX = -1;
    let minY = gridH;
    let maxY = -1;

    pts.forEach((p) => {
      minX = Math.min(minX, Math.floor(p.x));
      maxX = Math.max(maxX, Math.ceil(p.x));
      minY = Math.min(minY, Math.floor(p.y));
      maxY = Math.max(maxY, Math.ceil(p.y));
    });

    minX = Math.max(0, minX);
    maxX = Math.min(gridW - 1, maxX);
    minY = Math.max(0, minY);
    maxY = Math.min(gridH - 1, maxY);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i].x;
          const yi = pts[i].y;
          const xj = pts[j].x;
          const yj = pts[j].y;
          const intersect =
            yi > y !== yj > y &&
            x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-6) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) {
          putSpritePixel(x, y, colorFn(x, y), depthFn(x, y));
        }
      }
    }
  }

  function drawBackground(timeSec) {
    const skyColors = state.isNight
      ? ["#0c0f24", "#171c3d", "#262856", "#3a326c"]
      : ["#5da8e8", "#80c6f7", "#aee0fa", "#dcf4fe"];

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

    if (state.isNight) {
      state.stars.forEach((s) => {
        const twinkle = Math.sin(timeSec * 2.5 + s.phase);
        if (twinkle > -0.2) {
          const sx = Math.floor(s.rx * gridW);
          const sy = Math.floor(s.ry * gridH);
          ctx.fillStyle = twinkle > 0.65 ? "#fff7c2" : "#9ea8db";
          ctx.fillRect(sx, sy, 1, 1);
        }
      });

      const moonCx = Math.max(14, Math.round(gridW * 0.14));
      const moonCy = Math.max(18, Math.round(gridH * 0.13));
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const inMoon = dx * dx + dy * dy <= 34;
          const cutOut = (dx - 3) * (dx - 3) + (dy + 1) * (dy + 1) <= 23;
          if (inMoon && !cutOut) {
            ctx.fillStyle = dy < -1 ? "#fff9d2" : "#f5dc82";
            ctx.fillRect(moonCx + dx, moonCy + dy, 1, 1);
          }
        }
      }
    } else {
      const sunCx = Math.max(14, Math.round(gridW * 0.14));
      const sunCy = Math.max(18, Math.round(gridH * 0.13));
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          if (dx * dx + dy * dy <= 30) {
            ctx.fillStyle = dx * dx + dy * dy <= 15 ? "#fff59d" : "#ffd147";
            ctx.fillRect(sunCx + dx, sunCy + dy, 1, 1);
          }
        }
      }

      const span = gridW + 32;
      const offset1 = Math.floor(timeSec * 2.4) % span;
      const offset2 = Math.floor(timeSec * 1.6 + span * 0.5) % span;
      drawPixelCloud(gridW + 14 - offset1, Math.max(16, Math.round(gridH * 0.14)));
      drawPixelCloud(gridW + 14 - offset2, Math.max(26, Math.round(gridH * 0.24)));
    }
  }

  function drawPixelCloud(cx, cy) {
    const puffs = [
      [-6, 1, 4],
      [-2, -1, 5],
      [3, 0, 4],
      [7, 1, 3],
    ];
    puffs.forEach(([ox, oy, r]) => {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy <= r * r) {
            ctx.fillStyle = dy > 1 ? "#dbeeff" : "#ffffff";
            const px = Math.round(cx + ox + dx);
            const py = Math.round(cy + oy + dy);
            if (px >= 0 && px < gridW && py >= 0 && py < gridH) {
              ctx.fillRect(px, py, 1, 1);
            }
          }
        }
      }
    });
  }

  function drawBouquetWrapAndStems(timeSec, m, theme) {
    const { spanX, spanY } = m;
    const sway = Math.sin(timeSec * 1.4) * 0.8;

    // Back paper fan behind flowers
    const backCone = [
      toBouquetPoint(-spanX * 0.92, -spanY * 0.45, m),
      toBouquetPoint(0, -spanY * 1.08, m),
      toBouquetPoint(spanX * 0.96, -spanY * 0.35, m),
      toBouquetPoint(spanX * 0.34, spanY * 0.95, m),
      toBouquetPoint(-spanX * 0.28, spanY * 0.95, m),
    ];

    fillSpritePolygon(
      backCone,
      (x, y) => {
        const checker = (x + y) % 5 === 0;
        return checker ? theme.wrapShade : theme.wrapBack;
      },
      () => -20
    );

    // Individual tilted stems converging to the ribbon knot
    const knot = toBouquetPoint(0, spanY * 0.92, m);
    const tailEnd = toBouquetPoint(0, spanY * 1.45, m);

    BOUQUET_FLOWERS.forEach((f, idx) => {
      const fLocalX = f.nx * spanX + sway * 0.5;
      const fLocalY = f.ny * spanY;
      const head = toBouquetPoint(fLocalX, fLocalY, m);
      const ctrl = toBouquetPoint(fLocalX * 0.42, (fLocalY + spanY * 0.9) * 0.5, m);

      for (let i = 0; i <= 26; i++) {
        const u = i / 26;
        const inv = 1 - u;
        const sx = inv * inv * head.x + 2 * inv * u * ctrl.x + u * u * knot.x;
        const sy = inv * inv * head.y + 2 * inv * u * ctrl.y + u * u * knot.y;
        putSpritePixel(sx, sy, idx % 2 === 0 ? "#489e55" : "#3a8748", -10);
        putSpritePixel(sx + 1, sy, "#2b6b3a", -10.5);
      }
    });

    // Lower stem bundle sticking below the ribbon
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      for (let off = -3; off <= 3; off++) {
        const p = toBouquetPoint(off * (1 - u * 0.25), spanY * 0.92 + u * (spanY * 0.52), m);
        const shade = off < 0 ? "#52ab5e" : off > 1 ? "#2b6b3a" : "#3c8b4a";
        putSpritePixel(p.x, p.y, shade, -8);
      }
    }

    // Lush arching lily leaves framing the bouquet
    BOUQUET_LEAVES.forEach((leaf) => {
      const base = toBouquetPoint(leaf.sx * spanX, leaf.sy * spanY, m);
      const worldAngle = leaf.angle + BOUQUET_TILT + Math.sin(timeSec * 1.5 + leaf.sx) * 0.04;
      const len = leaf.len * m.flowerScaleUnit;
      for (let i = 0; i <= 28; i++) {
        const u = i / 28;
        const curve = Math.sin(u * Math.PI) * 3.5;
        const dx = Math.cos(worldAngle) * u * len - Math.sin(worldAngle) * curve;
        const dy = Math.sin(worldAngle) * u * len + Math.cos(worldAngle) * curve;
        const halfW = Math.max(0.5, Math.sin(u * Math.PI) * 2.5 * m.flowerScaleUnit);

        for (let w = -Math.ceil(halfW); w <= Math.ceil(halfW); w++) {
          const px = base.x + dx - Math.sin(worldAngle) * w;
          const py = base.y + dy + Math.cos(worldAngle) * w;
          const col = w < 0 ? "#63bf6c" : w > 1 ? "#2a6e3e" : "#409654";
          putSpritePixel(px, py, col, -7 + u * 2);
        }
      }
    });

    // Tiny white baby's breath clusters
    FILLER_SPRIGS.forEach((sp, idx) => {
      const center = toBouquetPoint(sp.nx * spanX, sp.ny * spanY, m);
      const offsets = [
        [0, 0],
        [-3, -2],
        [3, -1],
        [-1, 3],
      ];
      offsets.forEach(([ox, oy], oi) => {
        const px = center.x + ox + Math.sin(timeSec * 1.7 + idx + oi) * 0.4;
        const py = center.y + oy;
        putSpritePixel(px, py, "#ffffff", -1.5);
        putSpritePixel(px + 1, py, "#e6edf7", -1.6);
      });
    });

    // Front wrapping paper cuff hugging the lower bouquet
    const frontLeft = [
      toBouquetPoint(-spanX * 0.72, spanY * 0.24, m),
      toBouquetPoint(spanX * 0.08, spanY * 0.62, m),
      toBouquetPoint(spanX * 0.14, spanY * 0.98, m),
      toBouquetPoint(-spanX * 0.22, spanY * 0.96, m),
    ];
    fillSpritePolygon(
      frontLeft,
      (x, y) => ((x + y) % 7 === 0 ? theme.wrapShade : theme.wrapLight),
      () => 12
    );

    const frontRight = [
      toBouquetPoint(spanX * 0.72, spanY * 0.22, m),
      toBouquetPoint(spanX * 0.24, spanY * 0.96, m),
      toBouquetPoint(-spanX * 0.14, spanY * 0.98, m),
      toBouquetPoint(-spanX * 0.08, spanY * 0.6, m),
    ];
    fillSpritePolygon(
      frontRight,
      (x, y) => ((x + y) % 6 === 0 ? theme.wrapShade : theme.wrapBack),
      () => 11.5
    );

    // Satin ribbon band & bow tied at the bouquet waist
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -Math.round(spanX * 0.24); dx <= Math.round(spanX * 0.24); dx++) {
        const p = toBouquetPoint(dx, spanY * 0.93 + dy, m);
        const col = dy < 0 ? theme.ribbonLight : dy > 1 ? theme.ribbonShade : theme.ribbon;
        putSpritePixel(p.x, p.y, col, 14);
      }
    }

    // Left and right ribbon bow loops
    [-1, 1].forEach((dir) => {
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const loopR = Math.sin(u * Math.PI) * 3.2;
        for (let w = -Math.ceil(loopR); w <= Math.ceil(loopR); w++) {
          const p = toBouquetPoint(dir * (2 + u * 8), spanY * 0.92 + w - u * 1.5, m);
          const col = w < 0 ? theme.ribbonLight : w > 1 ? theme.ribbonShade : theme.ribbon;
          putSpritePixel(p.x, p.y, col, 15);
        }
      }
      // Flowing ribbon tails
      for (let t = 0; t <= 14; t++) {
        const u = t / 14;
        const p = toBouquetPoint(
          dir * (2 + u * 7),
          spanY * 0.95 + u * 11,
          m
        );
        putSpritePixel(p.x, p.y, theme.ribbon, 14.5);
        putSpritePixel(p.x + dir, p.y, theme.ribbonShade, 14.4);
      }
    });

    // Center ribbon knot
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const p = toBouquetPoint(dx, spanY * 0.93 + dy, m);
        putSpritePixel(p.x, p.y, dx < 0 && dy < 0 ? theme.ribbonLight : theme.ribbon, 16);
      }
    }
  }

  function drawSingleLily(timeSec, flowerCx, flowerCy, scale, localBloom, aimAngle, pal, zBias) {
    const ease = 1 - Math.pow(1 - localBloom, 3);
    const tilt = 0.56;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const rot = BOUQUET_TILT + aimAngle;
    const cosRot = Math.cos(rot);
    const sinRot = Math.sin(rot);

    // Green calyx
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        putSpritePixel(flowerCx + dx, flowerCy + dy, dy < 0 ? "#66bd6a" : "#3a854b", zBias - 1.5);
      }
    }

    const petalCount = 6;
    for (let p = 0; p < petalCount; p++) {
      const isInner = p % 2 === 1;
      const azimuth = -Math.PI / 2 + (p * Math.PI * 2) / petalCount + aimAngle * 0.5;
      const petalLen = (isInner ? 17.5 : 19) * scale;
      const maxBend = isInner ? 1.18 : 1.38;
      const closedBend = isInner ? 0.05 : 0.11;

      const uSteps = 26;
      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;
        const bendBase = closedBend + (maxBend - closedBend) * ease;
        const recurve = ease * Math.pow(u, 2.2) * (isInner ? 0.34 : 0.46);
        const bend = bendBase * (0.55 + 0.55 * u) + recurve;

        const r = petalLen * u;
        const pxLocal = Math.cos(azimuth) * Math.sin(bend) * r;
        const pzLocal = Math.sin(azimuth) * Math.sin(bend) * r;
        const pyLocal = Math.cos(bend) * r;

        const rawX = pxLocal;
        const rawY = -(pyLocal * cosTilt - pzLocal * sinTilt);
        const x = flowerCx + (rawX * cosRot - rawY * sinRot);
        const y = flowerCy + (rawX * sinRot + rawY * cosRot);
        const depth = zBias + (pyLocal * sinTilt + pzLocal * cosTilt) * 0.18 + (isInner ? 0.25 : 0);

        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 3.8 : 3.4) * scale * (0.55 + 0.45 * ease);
        const halfW = Math.max(0.45, shapeW * widthScale);

        const normLen = Math.hypot(x - flowerCx, y - flowerCy) || 1;
        let perpX = -(y - flowerCy) / normLen;
        let perpY = (x - flowerCx) / normLen;
        if (normLen < 1.5) {
          perpX = Math.sin(azimuth + rot);
          perpY = -Math.cos(azimuth + rot) * 0.5;
        }

        const wSteps = Math.ceil(halfW * 2.1);
        for (let ws = -wSteps; ws <= wSteps; ws++) {
          const v = (ws / Math.max(wSteps, 1)) * halfW;
          const distRatio = Math.abs(v) / Math.max(halfW, 0.5);
          if (distRatio > 1) continue;

          const sx = x + perpX * v;
          const sy = y + perpY * v;

          let color = pal.light;
          if (u < 0.28) {
            color = ease > 0.2 ? pal.throat : "#74bd6d";
          } else if (u > 0.84) {
            color = ease < 0.25 ? "#87c97c" : pal.tip;
          } else if (distRatio < 0.2) {
            color = pal.midrib;
          } else if (distRatio > 0.68) {
            color = pal.mid;
          }

          if (
            ease > 0.35 &&
            u > 0.24 &&
            u < 0.58 &&
            distRatio < 0.6 &&
            (Math.round(sx) + Math.round(sy) * 3) % 7 === 0 &&
            Math.round(u * 10) % 2 === 0
          ) {
            color = pal.spot;
          }

          putSpritePixel(sx, sy, color, depth);
        }
      }
    }

    if (ease > 0.25) {
      const stamenGrow = Math.min(1, (ease - 0.25) / 0.75);
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6;
        const sLen = 9.5 * scale * stamenGrow;
        const sBend = 0.15 + 0.4 * stamenGrow;

        for (let i = 1; i <= 10; i++) {
          const u = i / 10;
          const r = sLen * u;
          const pxL = Math.cos(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pzL = Math.sin(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pyL = Math.cos(sBend * (0.6 + 0.4 * u)) * r;

          const rawX = pxL;
          const rawY = -(pyL * cosTilt - pzL * sinTilt);
          const sx = flowerCx + (rawX * cosRot - rawY * sinRot);
          const sy = flowerCy + (rawX * sinRot + rawY * cosRot);
          const depth = zBias + (pyL * sinTilt + pzL * cosTilt) * 0.18 + 2.0;

          if (i < 9) {
            putSpritePixel(sx, sy, pal.filament, depth);
          } else {
            putSpritePixel(sx, sy, pal.anther, depth + 0.4);
            putSpritePixel(sx + 1, sy, pal.antherShade, depth + 0.3);
          }
        }
      }

      putSpritePixel(flowerCx, flowerCy - 2 * stamenGrow, "#c5e86c", zBias + 2.6);
    }
  }

  function drawBouquet(timeSec) {
    const m = getBouquetMetrics();
    const theme = BOUQUET_THEMES[state.themeIndex];

    drawBouquetWrapAndStems(timeSec, m, theme);

    const pulseLift = Math.sin(state.pulse * Math.PI) * 1.4;
    BOUQUET_FLOWERS.forEach((f, idx) => {
      const swayX = Math.sin(timeSec * 1.5 + idx * 0.7) * (0.6 + state.bloom * 0.5);
      const swayY = Math.cos(timeSec * 1.3 + idx * 0.5) * 0.4 - pulseLift;
      const pos = toBouquetPoint(f.nx * m.spanX, f.ny * m.spanY, m);

      // Staggered blooming wave across the bouquet
      const span = 1 - 0.25;
      const localBloom = Math.max(0, Math.min(1, (state.bloom - f.delay) / span));
      const colorKey = theme.sequence[idx % theme.sequence.length];
      const pal = LILY_COLORS[colorKey];

      drawSingleLily(
        timeSec,
        pos.x + swayX,
        pos.y + swayY,
        f.scale * m.flowerScaleUnit,
        localBloom,
        f.aim,
        pal,
        f.zBias
      );
    });
  }

  function flushSpriteWithOutline() {
    const outlineColor = state.isNight ? "#140e24" : "#2b1d2e";
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        if (spriteColors[y * gridW + x] !== null) continue;
        const hasNeighbor =
          (x > 0 && spriteColors[y * gridW + x - 1] !== null) ||
          (x < gridW - 1 && spriteColors[y * gridW + x + 1] !== null) ||
          (y > 0 && spriteColors[(y - 1) * gridW + x] !== null) ||
          (y < gridH - 1 && spriteColors[(y + 1) * gridW + x] !== null);
        if (hasNeighbor) {
          ctx.fillStyle = outlineColor;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const col = spriteColors[y * gridW + x];
        if (col !== null) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  function drawParticles(timeSec) {
    const m = getBouquetMetrics();

    if (state.isNight) {
      state.fireflies.forEach((f) => {
        const glow = Math.sin(timeSec * 2.2 + f.phase);
        if (glow > 0.1) {
          const fx = Math.round(f.rx * gridW + Math.sin(timeSec * 0.9 + f.phase) * 4);
          const fy = Math.round(f.ry * gridH + Math.cos(timeSec * 1.1 + f.phase) * 3);
          ctx.fillStyle = glow > 0.6 ? "#fff699" : "#9ec96b";
          ctx.fillRect(fx, fy, 1, 1);
        }
      });
    }

    if (state.bloom > 0.9 && Math.random() < 0.14) {
      spawnSparkles(1, m.centerX, m.centerY, m.spanX * 1.5, m.spanY * 1.4);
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

    if (Math.abs(state.targetBloom - state.bloom) > 0.002) {
      const speed = state.targetBloom > state.bloom ? 0.62 : 0.95;
      const dir = Math.sign(state.targetBloom - state.bloom);
      state.bloom = Math.max(0, Math.min(1, state.bloom + dir * speed * dt));
    } else {
      state.bloom = state.targetBloom;
    }

    if (state.pulse > 0) {
      state.pulse = Math.max(0, state.pulse - dt * 2.6);
    }

    const currentPct = Math.round(state.bloom * 100);
    if (currentPct !== lastPercentShown) {
      lastPercentShown = currentPct;
      syncUI();
    }

    drawBackground(timeSec);
    clearSprite();
    drawBouquet(timeSec);
    flushSpriteWithOutline();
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

  paletteBtn.addEventListener("click", () => {
    const m = getBouquetMetrics();
    state.themeIndex = (state.themeIndex + 1) % BOUQUET_THEMES.length;
    spawnSparkles(16, m.centerX, m.centerY, m.spanX * 1.4, m.spanY * 1.4);
    playChime([587.33, 880.0], 0.055);
    syncUI();
  });

  skyBtn.addEventListener("click", () => {
    state.isNight = !state.isNight;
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
