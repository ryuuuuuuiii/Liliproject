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
      mid: "#dfd5ec",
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
      mid: "#e04f90",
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
      mid: "#eb9419",
      throat: "#fffbe0",
      spot: "#9c4215",
      midrib: "#fff099",
      anther: "#ff5c33",
      antherShade: "#a82914",
      filament: "#fff3b0",
    },
  };

  const THEMES = [
    {
      name: "CAMPUR",
      keys: ["pink", "white", "gold"],
      sparkle: ["#fff7ae", "#ff9ecd", "#ffffff"],
    },
    {
      name: "PUTIH",
      keys: ["white"],
      sparkle: ["#fff7ae", "#d8f3ff", "#ffffff"],
    },
    {
      name: "PINK",
      keys: ["pink"],
      sparkle: ["#ffd6ec", "#ffe066", "#ffffff"],
    },
    {
      name: "EMAS",
      keys: ["gold"],
      sparkle: ["#fff3b0", "#ff9f1c", "#ffffff"],
    },
  ];

  const BAYER_2X2 = [
    [0, 2],
    [3, 1],
  ];

  // Reusable 64x64 sprite buffer for crisp per-flower outlines when overlapping
  const SPRITE_SIZE = 64;
  const SPRITE_HALF = 32;
  const localColors = new Array(SPRITE_SIZE * SPRITE_SIZE).fill(null);
  const localDepth = new Float32Array(SPRITE_SIZE * SPRITE_SIZE);

  let gridW = 112;
  let gridH = 112;
  let flowers = [];

  const state = {
    progress: 0,
    targetProgress: 0,
    themeIndex: 0,
    isNight: true,
    soundEnabled: true,
    pulse: 0,
    originRx: 0.5,
    originRy: 0.5,
    particles: [],
    stars: Array.from({ length: 56 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
    fireflies: Array.from({ length: 14 }, (_, i) => ({
      rx: 0.06 + (((i * 29 + 11) % 88) / 100),
      ry: 0.1 + (((i * 19 + 5) % 78) / 100),
      phase: i * 1.3,
    })),
  };

  function pseudoRand(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function buildFlowerField() {
    // Stratified dense grid covering edges so overlapping lilies fill the whole screen
    const stepX = 28;
    const stepY = 26;
    const cols = Math.ceil(gridW / stepX) + 1;
    const rows = Math.ceil(gridH / stepY) + 1;

    const list = [];
    let id = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jx = (pseudoRand(id * 3 + 1) - 0.5) * 14;
        const jy = (pseudoRand(id * 5 + 2) - 0.5) * 14;
        const rx = Math.max(0.02, Math.min(0.98, (c * stepX + (r % 2) * (stepX * 0.35) + jx) / gridW));
        const ry = Math.max(0.03, Math.min(0.97, (r * stepY + jy) / gridH));

        list.push({
          id,
          rx,
          ry,
          scale: 0.88 + pseudoRand(id * 7 + 3) * 0.44,
          rot: (pseudoRand(id * 11 + 4) - 0.5) * 1.1,
          colorSlot: id % 3,
          zOrder: pseudoRand(id * 13 + 5),
          leafAngle1: pseudoRand(id * 17 + 6) * Math.PI * 2,
          leafAngle2: pseudoRand(id * 19 + 7) * Math.PI * 2,
          swayPhase: pseudoRand(id * 23 + 8) * Math.PI * 2,
          delay: 0,
        });
        id++;
      }
    }

    // Sort back-to-front once so overlapping petals stay consistent
    list.sort((a, b) => a.zOrder - b.zOrder);
    flowers = list;
    updateFlowerDelays();
  }

  function updateFlowerDelays() {
    let maxDist = 0.01;
    flowers.forEach((f) => {
      const d = Math.hypot(f.rx - state.originRx, f.ry - state.originRy);
      if (d > maxDist) maxDist = d;
    });
    flowers.forEach((f) => {
      const d = Math.hypot(f.rx - state.originRx, f.ry - state.originRy);
      const jitter = pseudoRand(f.id * 29) * 0.14;
      f.delay = Math.min(0.42, (d / maxDist) * 0.32 + jitter);
    });
  }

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
      buildFlowerField();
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

  function playChime(notes, stepSec = 0.065) {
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

  function spawnSparkles(count, originX, originY, spreadX = 18, spreadY = 18) {
    const theme = THEMES[state.themeIndex];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(count, 1) + (Math.random() - 0.5) * 0.7;
      const speed = 0.16 + Math.random() * 0.48;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spreadX,
        y: originY + (Math.random() - 0.5) * spreadY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.16,
        life: 1,
        decay: 0.014 + Math.random() * 0.014,
        cross: Math.random() > 0.45,
        color: theme.sparkle[i % theme.sparkle.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    if (state.targetProgress < 0.5) {
      state.originRx = tapX / gridW;
      state.originRy = tapY / gridH;
      updateFlowerDelays();
      state.targetProgress = 1;
      state.pulse = 1;
      spawnSparkles(26, tapX, tapY, 24, 24);
      playChime([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.06);
    } else {
      state.pulse = 1;
      spawnSparkles(22, tapX, tapY, 26, 26);
      playChime([783.99, 987.77, 1174.66], 0.055);
    }
    syncUI();
  }

  function toggleBloomButton() {
    if (state.targetProgress < 0.5) {
      triggerFromScreen(gridW * 0.5, gridH * 0.5);
    } else {
      state.targetProgress = 0;
      state.pulse = 0.4;
      playChime([659.25, 523.25, 392.0], 0.055);
      syncUI();
    }
  }

  function syncUI() {
    if (state.targetProgress >= 0.5) {
      toggleBloomBtn.textContent = "KOSONGKAN";
      statusText.textContent =
        state.progress > 0.96
          ? "Bunga lili mekar penuh! Ketuk layar untuk kilauan"
          : "Bunga lili bermekaran memenuhi layar...";
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      statusText.textContent =
        state.progress < 0.03
          ? "Ketuk layar untuk menumbuhkan bunga"
          : "Bunga lili menghilang...";
    }

    paletteBtn.textContent = THEMES[state.themeIndex].name;
    skyBtn.textContent = state.isNight ? "MALAM" : "SIANG";
    soundBtn.textContent = state.soundEnabled ? "SUARA: ON" : "SUARA: OFF";
    document.body.className = state.isNight ? "theme-night" : "theme-day";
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

  function drawLocalLeaf(angle, len) {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    for (let i = 2; i <= 16; i++) {
      const u = i / 16;
      const dist = len * u;
      const halfW = Math.max(0.5, Math.sin(u * Math.PI) * 2.3);
      for (let w = -Math.ceil(halfW); w <= Math.ceil(halfW); w++) {
        const px = SPRITE_HALF + cosA * dist - sinA * w;
        const py = SPRITE_HALF + sinA * dist + cosA * w;
        const col = w < 0 ? "#5ec26a" : w > 1 ? "#2a6e3e" : "#3f9653";
        putLocalPixel(px, py, col, -5 + u);
      }
    }
  }

  function renderFlowerToScreen(f, localProg, pal, timeSec) {
    clearLocalBuffer();

    // Phase 1 (0..0.24): sprout scale up as bud; Phase 2 (0.2..1.0): petals open wide
    const sprout = Math.min(1, localProg / 0.28);
    const sproutEase = 1 - Math.pow(1 - sprout, 2);
    const bloomRaw = Math.max(0, Math.min(1, (localProg - 0.16) / 0.84));
    const ease = 1 - Math.pow(1 - bloomRaw, 3);

    const pulseScale = 1 + Math.sin(state.pulse * Math.PI) * 0.08;
    const scale = f.scale * (0.22 + 0.78 * sproutEase) * pulseScale;

    // Peeking lily leaves behind the flower
    if (localProg > 0.18) {
      const leafGrow = Math.min(1, (localProg - 0.18) / 0.5);
      drawLocalLeaf(f.leafAngle1, 17 * f.scale * leafGrow);
      drawLocalLeaf(f.leafAngle2, 15 * f.scale * leafGrow);
    }

    // Green calyx
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        putLocalPixel(SPRITE_HALF + dx, SPRITE_HALF + dy, dy < 0 ? "#66bd6a" : "#3a854b", -2);
      }
    }

    const tilt = 0.36; // Slightly face-on so overlapping blooms look rich
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const cosRot = Math.cos(f.rot);
    const sinRot = Math.sin(f.rot);

    const petalCount = 6;
    for (let p = 0; p < petalCount; p++) {
      const isInner = p % 2 === 1;
      const azimuth = -Math.PI / 2 + (p * Math.PI * 2) / petalCount;
      const petalLen = (isInner ? 17.5 : 19) * scale;
      const maxBend = isInner ? 1.24 : 1.42;
      const closedBend = isInner ? 0.08 : 0.14;

      const uSteps = 20;
      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;
        const bendBase = closedBend + (maxBend - closedBend) * ease;
        const recurve = ease * Math.pow(u, 2.2) * (isInner ? 0.28 : 0.4);
        const bend = bendBase * (0.58 + 0.5 * u) + recurve;

        const r = petalLen * u;
        const pxLocal = Math.cos(azimuth) * Math.sin(bend) * r;
        const pzLocal = Math.sin(azimuth) * Math.sin(bend) * r;
        const pyLocal = Math.cos(bend) * r;

        const rawX = pxLocal;
        const rawY = -(pyLocal * cosTilt - pzLocal * sinTilt);
        const x = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
        const y = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
        const depth = (pyLocal * sinTilt + pzLocal * cosTilt) * 0.25 + (isInner ? 0.5 : 0);

        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 3.9 : 3.5) * scale * (0.48 + 0.52 * ease);
        const halfW = Math.max(0.45, shapeW * widthScale);

        const normLen = Math.hypot(x - SPRITE_HALF, y - SPRITE_HALF) || 1;
        let perpX = -(y - SPRITE_HALF) / normLen;
        let perpY = (x - SPRITE_HALF) / normLen;
        if (normLen < 1.5) {
          perpX = Math.sin(azimuth + f.rot);
          perpY = -Math.cos(azimuth + f.rot) * 0.5;
        }

        const wSteps = Math.ceil(halfW * 1.9);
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

          putLocalPixel(sx, sy, color, depth);
        }
      }
    }

    if (ease > 0.25) {
      const stamenGrow = Math.min(1, (ease - 0.25) / 0.75);
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6;
        const sLen = 9.5 * scale * stamenGrow;
        const sBend = 0.18 + 0.45 * stamenGrow;

        for (let i = 1; i <= 9; i++) {
          const u = i / 9;
          const r = sLen * u;
          const pxL = Math.cos(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pzL = Math.sin(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pyL = Math.cos(sBend * (0.6 + 0.4 * u)) * r;

          const rawX = pxL;
          const rawY = -(pyL * cosTilt - pzL * sinTilt);
          const sx = SPRITE_HALF + (rawX * cosRot - rawY * sinRot);
          const sy = SPRITE_HALF + (rawX * sinRot + rawY * cosRot);
          const depth = (pyL * sinTilt + pzL * cosTilt) * 0.25 + 3.0;

          if (i < 8) {
            putLocalPixel(sx, sy, pal.filament, depth);
          } else {
            putLocalPixel(sx, sy, pal.anther, depth + 0.4);
            putLocalPixel(sx + 1, sy, pal.antherShade, depth + 0.3);
          }
        }
      }

      putLocalPixel(SPRITE_HALF, SPRITE_HALF - 1.5 * stamenGrow, "#c5e86c", 3.6);
    }

    // Stamp onto canvas with a crisp 1px dark outline around each overlapping flower
    const swayX = Math.sin(timeSec * 1.3 + f.swayPhase) * (0.8 * ease);
    const swayY = Math.cos(timeSec * 1.1 + f.swayPhase) * (0.6 * ease);
    const dstOriginX = Math.round(f.rx * gridW + swayX) - SPRITE_HALF;
    const dstOriginY = Math.round(f.ry * gridH + swayY) - SPRITE_HALF;
    const outlineColor = state.isNight ? "#140e24" : "#2b1d2e";

    for (let y = 0; y < SPRITE_SIZE; y++) {
      const gy = dstOriginY + y;
      if (gy < 0 || gy >= gridH) continue;
      for (let x = 0; x < SPRITE_SIZE; x++) {
        const gx = dstOriginX + x;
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

  function drawAllFlowers(timeSec) {
    if (state.progress <= 0.001) return;

    const theme = THEMES[state.themeIndex];
    flowers.forEach((f) => {
      const span = 1 - f.delay;
      const localProg = Math.max(0, Math.min(1, (state.progress - f.delay) / Math.max(0.2, span)));
      if (localProg <= 0.01) return;

      const colorKey = theme.keys[f.colorSlot % theme.keys.length];
      renderFlowerToScreen(f, localProg, LILY_COLORS[colorKey], timeSec);
    });
  }

  function drawParticles(timeSec) {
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

    if (state.progress > 0.9 && Math.random() < 0.18) {
      spawnSparkles(1, Math.random() * gridW, Math.random() * gridH, 8, 8);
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
      const speed = state.targetProgress > state.progress ? 0.52 : 0.95;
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

    drawBackground(timeSec);
    drawAllFlowers(timeSec);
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
    state.themeIndex = (state.themeIndex + 1) % THEMES.length;
    spawnSparkles(18, gridW * 0.5, gridH * 0.5, gridW * 0.7, gridH * 0.7);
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
