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

  const PALETTES = [
    {
      name: "PUTIH",
      tip: "#fffdf7",
      light: "#f6f2e9",
      mid: "#e5dcf0",
      throat: "#d5e89e",
      spot: "#b4769c",
      midrib: "#ffffff",
      anther: "#f59e0b",
      antherShade: "#b45309",
      filament: "#d9ec9c",
      sparkle: ["#fff7ae", "#ff9ecd", "#ffffff"],
    },
    {
      name: "PINK",
      tip: "#ffe8f2",
      light: "#ff9ec4",
      mid: "#e55897",
      throat: "#fff2b2",
      spot: "#8a1c53",
      midrib: "#ffd2e6",
      anther: "#ffb703",
      antherShade: "#c96a00",
      filament: "#f6e58d",
      sparkle: ["#ffd6ec", "#ffe066", "#ffffff"],
    },
    {
      name: "EMAS",
      tip: "#fff6cc",
      light: "#ffd447",
      mid: "#f09d1f",
      throat: "#fff9db",
      spot: "#9c4215",
      midrib: "#fff099",
      anther: "#ff5c33",
      antherShade: "#a82914",
      filament: "#fff3b0",
      sparkle: ["#fff3b0", "#ff9f1c", "#ffffff"],
    },
  ];

  const BAYER_2X2 = [
    [0, 2],
    [3, 1],
  ];

  let gridW = 110;
  let gridH = 110;
  let spriteColors = new Array(gridW * gridH).fill(null);
  let spriteDepth = new Float32Array(gridW * gridH);

  const state = {
    bloom: 0,
    targetBloom: 0,
    paletteIndex: 0,
    isNight: true,
    soundEnabled: true,
    pulse: 0,
    particles: [],
    stars: Array.from({ length: 48 }, (_, i) => ({
      rx: ((i * 37 + 13) % 100) / 100,
      ry: ((i * 23 + 7) % 100) / 100,
      phase: i * 0.85,
    })),
    fireflies: Array.from({ length: 12 }, (_, i) => ({
      rx: 0.08 + (((i * 29 + 11) % 84) / 100),
      ry: 0.18 + (((i * 19 + 5) % 52) / 100),
      phase: i * 1.3,
    })),
  };

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const pixelScale = Math.max(3, Math.floor(Math.min(vw, vh) / 96));
    const nextW = Math.max(88, Math.ceil(vw / pixelScale));
    const nextH = Math.max(88, Math.ceil(vh / pixelScale));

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
      gain.gain.exponentialRampToValueAtTime(0.045, now + idx * stepSec + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * stepSec + stepSec * 1.9);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * stepSec);
      osc.stop(now + idx * stepSec + stepSec * 2);
    });
  }

  function getLayout() {
    const cx = Math.floor(gridW / 2);
    const groundY = Math.min(gridH - 22, Math.max(76, Math.round(gridH * 0.74)));
    const flowerY = groundY - 34;
    return { cx, groundY, flowerY };
  }

  function spawnSparkles(count, originX, originY, spread = 12) {
    const pal = PALETTES[state.paletteIndex];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.7;
      const speed = 0.16 + Math.random() * 0.48;
      state.particles.push({
        x: originX + (Math.random() - 0.5) * spread,
        y: originY + (Math.random() - 0.5) * spread,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.18,
        life: 1,
        decay: 0.014 + Math.random() * 0.014,
        cross: Math.random() > 0.5,
        color: pal.sparkle[i % pal.sparkle.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    const { cx, flowerY } = getLayout();

    if (typeof tapX === "number" && typeof tapY === "number") {
      spawnSparkles(10, tapX, tapY, 6);
    }

    if (state.targetBloom < 0.5) {
      state.targetBloom = 1;
      state.pulse = 1;
      spawnSparkles(20, cx, flowerY - 2, 14);
      playChime([523.25, 659.25, 783.99, 1046.5], 0.07);
    } else {
      state.pulse = 1;
      spawnSparkles(14, cx, flowerY - 2, 16);
      playChime([783.99, 987.77, 1174.66], 0.055);
    }
    syncUI();
  }

  function toggleBloomButton() {
    const { cx, flowerY } = getLayout();
    if (state.targetBloom < 0.5) {
      triggerFromScreen(cx, flowerY);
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
          ? "Mekar sempurna! Ketuk layar untuk kilauan"
          : "Bunga lili sedang mekar...";
    } else {
      toggleBloomBtn.textContent = "MEKAR";
      statusText.textContent =
        state.bloom < 0.04
          ? "Ketuk layar untuk mekar"
          : "Bunga lili menguncup...";
    }

    paletteBtn.textContent = PALETTES[state.paletteIndex].name;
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

  function drawBackground(timeSec, groundY) {
    const skyColors = state.isNight
      ? ["#0d1024", "#181d3d", "#262854", "#38326b"]
      : ["#5ca7e8", "#7cc2f5", "#a7dcf9", "#d5f1fd"];

    const skyHeight = groundY + 4;
    for (let y = 0; y < skyHeight; y++) {
      const norm = (y / Math.max(1, skyHeight - 1)) * (skyColors.length - 1);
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
          const sy = Math.floor(s.ry * Math.max(20, groundY - 14));
          ctx.fillStyle = twinkle > 0.65 ? "#fff7c2" : "#9ea8db";
          ctx.fillRect(sx, sy, 1, 1);
        }
      });

      const moonCx = Math.max(14, Math.round(gridW * 0.18));
      const moonCy = Math.max(16, Math.round(gridH * 0.16));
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
      const sunCx = Math.max(14, Math.round(gridW * 0.18));
      const sunCy = Math.max(16, Math.round(gridH * 0.16));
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
      drawPixelCloud(gridW + 14 - offset1, Math.max(14, Math.round(gridH * 0.15)), groundY);
      drawPixelCloud(gridW + 14 - offset2, Math.max(24, Math.round(gridH * 0.25)), groundY);
    }

    // Distant hills and full-width foreground grass
    for (let x = 0; x < gridW; x++) {
      const hillY = groundY - 4 + Math.round(Math.sin(x * 0.08) * 3 + Math.cos(x * 0.035) * 2);
      ctx.fillStyle = state.isNight ? "#1c2d3b" : "#5ea864";
      ctx.fillRect(x, hillY, 1, groundY + 4 - hillY);

      ctx.fillStyle = state.isNight ? "#21423a" : "#4a9352";
      ctx.fillRect(x, groundY + 4, 1, 6);
      ctx.fillStyle = state.isNight ? "#172f2c" : "#3a7842";
      ctx.fillRect(x, groundY + 10, 1, gridH - (groundY + 10));

      if (x % 6 === 2) {
        ctx.fillStyle = state.isNight ? "#2f614d" : "#67b868";
        ctx.fillRect(x, groundY + 3, 1, 2);
      }
    }
  }

  function drawPixelCloud(cx, cy, groundY) {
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
            if (px >= 0 && px < gridW && py >= 0 && py < groundY) {
              ctx.fillRect(px, py, 1, 1);
            }
          }
        }
      }
    });
  }

  function drawPot(cx, groundY) {
    const soilY = groundY - 2;

    for (let x = cx - 10; x <= cx + 9; x++) {
      putSpritePixel(x, soilY, "#4a2e22", -2);
      if (x > cx - 8 && x < cx + 7) {
        putSpritePixel(x, soilY - 1, x % 3 === 0 ? "#66402f" : "#4a2e22", -2);
      }
    }

    for (let y = soilY + 1; y <= soilY + 4; y++) {
      for (let x = cx - 12; x <= cx + 11; x++) {
        let color = "#c86442";
        if (x <= cx - 9) color = "#e07e5a";
        if (x >= cx + 7) color = "#9c462b";
        if (y === soilY + 4) color = "#853821";
        putSpritePixel(x, y, color, -1);
      }
    }

    for (let y = soilY + 5; y <= soilY + 17; y++) {
      const inset = Math.floor((y - (soilY + 4)) / 4);
      const xStart = cx - 10 + inset;
      const xEnd = cx + 9 - inset;
      for (let x = xStart; x <= xEnd; x++) {
        let color = "#bf5b3a";
        if (x <= xStart + 3) color = "#da7754";
        if (x >= xEnd - 3) color = "#944026";
        if (y === soilY + 17) color = "#78311b";
        putSpritePixel(x, y, color, -1);
      }
    }
  }

  function drawLeaf(baseX, baseY, dir, len, sway) {
    for (let i = 0; i <= len; i++) {
      const u = i / len;
      const arch = Math.sin(u * Math.PI * 0.85) * 6;
      const x = baseX + dir * u * len + sway * u * 0.5;
      const y = baseY - arch + u * 4;
      const halfW = Math.max(0.6, Math.sin(u * Math.PI) * 2.4);

      for (let wy = -Math.ceil(halfW); wy <= Math.ceil(halfW); wy++) {
        if (Math.abs(wy) <= halfW) {
          let color = "#3d9452";
          if (wy < 0) color = "#5db866";
          if (wy > 1) color = "#2a6e3e";
          putSpritePixel(x, y + wy, color, -3 + u * 0.5);
        }
      }
    }
  }

  function drawLily(timeSec, cx, groundY, baseFlowerY) {
    const pal = PALETTES[state.paletteIndex];
    const bloom = state.bloom;
    const sway = Math.round(Math.sin(timeSec * 1.6) * (0.7 + bloom * 0.5));
    const pulseLift = Math.round(Math.sin(state.pulse * Math.PI) * 1.5);

    const stemBaseX = cx;
    const stemBaseY = groundY - 2;
    const flowerCx = cx + sway;
    const flowerCy = baseFlowerY - pulseLift;

    const stemSteps = 32;
    for (let i = 0; i <= stemSteps; i++) {
      const u = i / stemSteps;
      const sx = stemBaseX + sway * Math.pow(u, 1.4) + Math.sin(u * Math.PI) * -1.5;
      const sy = stemBaseY - (stemBaseY - flowerCy) * u;
      putSpritePixel(sx, sy, "#4da65a", -4);
      putSpritePixel(sx + 1, sy, "#2f7842", -4);
    }

    drawLeaf(cx + sway * 0.3, stemBaseY - 9, -1, 15, sway);
    drawLeaf(cx + 1 + sway * 0.45, stemBaseY - 13, 1, 16, sway);
    drawLeaf(cx + sway * 0.65, stemBaseY - 22, -1, 11, sway);

    for (let dy = -2; dy <= 3; dy++) {
      const half = dy < 1 ? 3 : 2;
      for (let dx = -half; dx <= half; dx++) {
        putSpritePixel(flowerCx + dx, flowerCy + 2 + dy, dy < 0 ? "#66bd6a" : "#3a854b", -2);
      }
    }

    const ease = 1 - Math.pow(1 - bloom, 3);
    const tilt = 0.52;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);

    const petalCount = 6;
    for (let p = 0; p < petalCount; p++) {
      const isInner = p % 2 === 1;
      const azimuth = -Math.PI / 2 + (p * Math.PI * 2) / petalCount;
      const petalLen = isInner ? 21.5 : 23;
      const maxBend = isInner ? 1.18 : 1.38;
      const closedBend = isInner ? 0.05 : 0.11;

      const uSteps = 44;
      for (let i = 0; i <= uSteps; i++) {
        const u = i / uSteps;
        const bendBase = closedBend + (maxBend - closedBend) * ease;
        const recurve = ease * Math.pow(u, 2.2) * (isInner ? 0.35 : 0.48);
        const bend = bendBase * (0.55 + 0.55 * u) + recurve;

        const r = petalLen * u;
        const pxLocal = Math.cos(azimuth) * Math.sin(bend) * r;
        const pzLocal = Math.sin(azimuth) * Math.sin(bend) * r;
        const pyLocal = Math.cos(bend) * r;

        const x = flowerCx + pxLocal;
        const y = flowerCy - (pyLocal * cosTilt - pzLocal * sinTilt);
        const depth = pyLocal * sinTilt + pzLocal * cosTilt + (isInner ? 0.8 : 0);

        const shapeW = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const widthScale = (isInner ? 4.3 : 3.9) * (0.55 + 0.45 * ease);
        const halfW = Math.max(0.4, shapeW * widthScale);

        const normLen = Math.hypot(x - flowerCx, y - flowerCy) || 1;
        let perpX = -(y - flowerCy) / normLen;
        let perpY = (x - flowerCx) / normLen;
        if (normLen < 2) {
          perpX = Math.sin(azimuth);
          perpY = -Math.cos(azimuth) * 0.5;
        }

        const wSteps = Math.ceil(halfW * 2.4);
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
          } else if (distRatio < 0.18) {
            color = pal.midrib;
          } else if (distRatio > 0.68) {
            color = pal.mid;
          }

          if (
            ease > 0.35 &&
            u > 0.24 &&
            u < 0.58 &&
            distRatio < 0.6 &&
            ((Math.round(sx) + Math.round(sy) * 3) % 7 === 0) &&
            Math.round(u * 10) % 2 === 0
          ) {
            color = pal.spot;
          }

          putSpritePixel(sx, sy, color, depth);
        }
      }
    }

    if (ease > 0.22) {
      const stamenGrow = Math.min(1, (ease - 0.22) / 0.78);
      for (let s = 0; s < 6; s++) {
        const az = -Math.PI / 2 + ((s + 0.5) * Math.PI * 2) / 6;
        const sLen = 11.5 * stamenGrow;
        const sBend = 0.15 + 0.42 * stamenGrow;

        for (let i = 1; i <= 14; i++) {
          const u = i / 14;
          const r = sLen * u;
          const pxL = Math.cos(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pzL = Math.sin(az) * Math.sin(sBend * (0.6 + 0.4 * u)) * r;
          const pyL = Math.cos(sBend * (0.6 + 0.4 * u)) * r;

          const sx = flowerCx + pxL;
          const sy = flowerCy - (pyL * cosTilt - pzL * sinTilt);
          const depth = pyL * sinTilt + pzL * cosTilt + 2.2;

          if (i < 13) {
            putSpritePixel(sx, sy, pal.filament, depth);
          } else {
            putSpritePixel(sx, sy, pal.anther, depth + 0.4);
            putSpritePixel(sx + 1, sy, pal.antherShade, depth + 0.3);
            putSpritePixel(sx, sy - 1, pal.anther, depth + 0.3);
          }
        }
      }

      putSpritePixel(flowerCx, flowerCy - 3 * stamenGrow, "#c5e86c", 3);
    }
  }

  function flushSpriteWithOutline() {
    const outlineColor = state.isNight ? "#161024" : "#2b1d2e";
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

  function drawParticles(timeSec, cx, flowerY) {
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

    if (state.bloom > 0.9 && Math.random() < 0.08) {
      spawnSparkles(1, cx, flowerY - 2, 16);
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
      const speed = state.targetBloom > state.bloom ? 0.72 : 1.05;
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

    const { cx, groundY, flowerY } = getLayout();
    drawBackground(timeSec, groundY);
    clearSprite();
    drawPot(cx, groundY);
    drawLily(timeSec, cx, groundY, flowerY);
    flushSpriteWithOutline();
    drawParticles(timeSec, cx, flowerY);

    requestAnimationFrame(tick);
  }

  // Click/tap anywhere on the empty screen to bloom + sparkle at tap location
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
    const { cx, flowerY } = getLayout();
    state.paletteIndex = (state.paletteIndex + 1) % PALETTES.length;
    spawnSparkles(10, cx, flowerY, 12);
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
