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

  function unpackR(c) {
    return IS_LE ? c & 0xff : (c >>> 24) & 0xff;
  }
  function unpackG(c) {
    return IS_LE ? (c >>> 8) & 0xff : (c >>> 16) & 0xff;
  }
  function unpackB(c) {
    return IS_LE ? (c >>> 16) & 0xff : (c >>> 8) & 0xff;
  }

  const BAYER_4X4 = [
    [0 / 16, 8 / 16, 2 / 16, 10 / 16],
    [12 / 16, 4 / 16, 14 / 16, 6 / 16],
    [3 / 16, 11 / 16, 1 / 16, 9 / 16],
    [15 / 16, 7 / 16, 13 / 16, 5 / 16],
  ];

  const SRC_W = 180;
  const SRC_H = 320;

  const SPARKLE_COLS = [
    packRGB(255, 242, 196),
    packRGB(255, 207, 125),
    packRGB(255, 255, 255),
  ];
  const DUST_DIM = packRGB(218, 178, 126);
  const DUST_BRIGHT = packRGB(255, 232, 176);

  // Extracted 180x320 layers from lilybunga-pixel.jpg
  const srcWall = new Uint32Array(SRC_W * SRC_H);
  const srcFg = new Uint32Array(SRC_W * SRC_H);
  // 0 = none, 1 = foliage/stem, 2 = bud, 3 = upper-left lily, 4 = mid-left lily, 5 = hero right lily
  const srcPart = new Uint8Array(SRC_W * SRC_H);

  let gridW = 180;
  let gridH = 320;
  let imageData = null;
  let frameBuf = null;
  let fullWallCache = null;

  const state = {
    imageReady: false,
    progress: 0,
    targetProgress: 0,
    wobble: 0,
    particles: [],
    dustMotes: Array.from({ length: 14 }, (_, i) => ({
      rx: ((i * 29 + 11) % 92) / 100 + 0.04,
      ry: ((i * 37 + 7) % 88) / 100 + 0.06,
      phase: i * 1.15,
    })),
  };

  function isTaupeWallPixel(r, g, b) {
    return (
      r >= 94 &&
      r <= 165 &&
      g >= 76 &&
      g <= 142 &&
      b >= 58 &&
      b <= 122 &&
      r - b <= 42 &&
      g - b <= 28 &&
      r - g <= 28 &&
      r - g >= 4
    );
  }

  function isWindowLightPixel(r, g, b) {
    return r >= 185 && g >= 115 && g <= 185 && b >= 55 && b <= 125 && r - b >= 85;
  }

  function extractFromPixelArt(img) {
    const off = document.createElement("canvas");
    off.width = SRC_W;
    off.height = SRC_H;
    const octx = off.getContext("2d");
    octx.imageSmoothingEnabled = false;
    octx.drawImage(img, 0, 0, SRC_W, SRC_H);

    const raw = octx.getImageData(0, 0, SRC_W, SRC_H).data;
    const total = SRC_W * SRC_H;
    const wallMask = new Uint8Array(total);
    const rawPacked = new Uint32Array(total);

    for (let i = 0; i < total; i++) {
      const o = i * 4;
      rawPacked[i] = packRGB(raw[o], raw[o + 1], raw[o + 2]);
    }

    // Step 1: Flood-fill connected background wall & upper-right window light from outer wall edges
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    function tryPush(idx, allowWindow) {
      if (wallMask[idx]) return;
      const o = idx * 4;
      const r = raw[o];
      const g = raw[o + 1];
      const b = raw[o + 2];
      if (isTaupeWallPixel(r, g, b) || (allowWindow && isWindowLightPixel(r, g, b))) {
        wallMask[idx] = 1;
        queue[qTail++] = idx;
      }
    }

    for (let x = 0; x < SRC_W; x++) {
      tryPush(x, x > SRC_W * 0.78);
    }
    for (let y = 0; y < SRC_H; y++) {
      if (y < SRC_H * 0.56) {
        tryPush(y * SRC_W + (SRC_W - 1), true);
      }
      if (y > SRC_H * 0.85) {
        tryPush(y * SRC_W + (SRC_W - 1), false);
      }
    }

    while (qHead < qTail) {
      const idx = queue[qHead++];
      const x = idx % SRC_W;
      const y = (idx / SRC_W) | 0;
      const allowWin = x > SRC_W * 0.75 && y < SRC_H * 0.58;

      if (x > 0) tryPush(idx - 1, allowWin);
      if (x < SRC_W - 1) tryPush(idx + 1, allowWin);
      if (y > 0) tryPush(idx - SRC_W, allowWin);
      if (y < SRC_H - 1) tryPush(idx + SRC_W, allowWin);
    }

    // Step 2: Catch enclosed taupe-brown wall pockets between stems and leaves
    for (let y = Math.floor(SRC_H * 0.55); y < SRC_H; y++) {
      for (let x = 0; x < SRC_W; x++) {
        const idx = y * SRC_W + x;
        if (wallMask[idx]) continue;
        const o = idx * 4;
        if (isTaupeWallPixel(raw[o], raw[o + 1], raw[o + 2])) {
          wallMask[idx] = 1;
        }
      }
    }

    // Step 3: Build clean empty wall (srcWall) by interpolating covered foreground pixels from nearby wall
    for (let y = 0; y < SRC_H; y++) {
      const row = y * SRC_W;
      for (let x = 0; x < SRC_W; x++) {
        const idx = row + x;
        if (wallMask[idx]) {
          srcWall[idx] = rawPacked[idx];
          srcFg[idx] = 0;
          srcPart[idx] = 0;
        } else {
          srcFg[idx] = rawPacked[idx];

          // Search horizontally & vertically for nearest wall pixels to reconstruct seamless wall
          let leftIdx = -1;
          for (let lx = x - 1; lx >= 0; lx--) {
            if (wallMask[row + lx]) {
              leftIdx = row + lx;
              break;
            }
          }
          let rightIdx = -1;
          for (let rx = x + 1; rx < SRC_W; rx++) {
            if (wallMask[row + rx]) {
              rightIdx = row + rx;
              break;
            }
          }
          let topIdx = -1;
          for (let ty = y - 1; ty >= 0; ty--) {
            if (wallMask[ty * SRC_W + x]) {
              topIdx = ty * SRC_W + x;
              break;
            }
          }

          let sampleCol = packRGB(130, 109, 93);
          if (leftIdx !== -1 && rightIdx !== -1) {
            const dL = x - (leftIdx % SRC_W);
            const dR = (rightIdx % SRC_W) - x;
            sampleCol = dL <= dR ? rawPacked[leftIdx] : rawPacked[rightIdx];
          } else if (leftIdx !== -1) {
            sampleCol = rawPacked[leftIdx];
          } else if (rightIdx !== -1) {
            sampleCol = rawPacked[rightIdx];
          } else if (topIdx !== -1) {
            sampleCol = rawPacked[topIdx];
          }

          // Keep wall pixels smooth taupe without leaking bright window peach to the left
          const sr = unpackR(sampleCol);
          const sg = unpackG(sampleCol);
          const sb = unpackB(sampleCol);
          if (x < SRC_W * 0.8 && sr > 170) {
            sampleCol = packRGB(130, 109, 93);
          } else {
            // Subtle dithered jitter so reconstructed wall matches vintage halftone texture
            const b = BAYER_4X4[y & 3][x & 3];
            const shift = b > 0.5 ? 2 : -2;
            sampleCol = packRGB(
              Math.max(0, Math.min(255, sr + shift)),
              Math.max(0, Math.min(255, sg + shift)),
              Math.max(0, Math.min(255, sb + shift))
            );
          }
          srcWall[idx] = sampleCol;

          // Step 4: Classify foreground pixels into stems/leaves, bud, and 3 lilies
          const o = idx * 4;
          const r = raw[o];
          const g = raw[o + 1];
          const b = raw[o + 2];
          const nx = x / SRC_W;
          const ny = y / SRC_H;

          const isGreenFoliage = g >= r - 6 && r - b >= 22 && r < 180;
          const isHeroBottomPetal = nx > 0.6 && ny < 0.84 && r > 155;

          if (ny >= 0.66 && !isHeroBottomPetal) {
            srcPart[idx] = 1; // Stems & arching leaves
          } else if (ny >= 0.37 && isGreenFoliage && !(nx >= 0.29 && nx <= 0.48 && ny <= 0.38)) {
            srcPart[idx] = 1; // Upper green stems between flowers
          } else if (nx >= 0.29 && nx <= 0.47 && ny >= 0.13 && ny <= 0.39) {
            srcPart[idx] = 2; // Closed green lily bud at top center
          } else if (nx < 0.3 && ny < 0.39) {
            srcPart[idx] = 3; // Upper-left lily
          } else if (nx < 0.52 && ny >= 0.34 && ny < 0.67) {
            srcPart[idx] = 4; // Mid-left lily
          } else {
            srcPart[idx] = 5; // Hero right foreground lily
          }
        }
      }
    }

    state.imageReady = true;
    bakeFullWall();
  }

  function buildProceduralFallbackWall() {
    for (let y = 0; y < SRC_H; y++) {
      const ny = y / (SRC_H - 1);
      for (let x = 0; x < SRC_W; x++) {
        const nx = x / (SRC_W - 1);
        const b = BAYER_4X4[y & 3][x & 3];
        let col = packRGB(128, 108, 92);
        if (nx > 0.84 && ny > 0.06 && ny < 0.52) {
          col = b > 0.35 ? packRGB(232, 156, 84) : packRGB(214, 138, 72);
        } else if (nx < 0.32 && ny < 0.14 && b > 0.62) {
          col = packRGB(112, 92, 78);
        }
        srcWall[y * SRC_W + x] = col;
      }
    }
  }

  function allocateBuffers() {
    imageData = ctx.createImageData(gridW, gridH);
    frameBuf = new Uint32Array(imageData.data.buffer);
    fullWallCache = new Uint32Array(gridW * gridH);
    bakeFullWall();
  }

  function resizeGrid() {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    // Keep square 1:1 pixels anchored to 180px width on portrait screens
    const targetMin = 180;
    const minDim = Math.min(vw, vh);
    const nextW = Math.max(180, Math.round((vw / minDim) * targetMin));
    const nextH = Math.max(180, Math.round((vh / minDim) * targetMin));

    if (!imageData || nextW !== gridW || nextH !== gridH) {
      gridW = nextW;
      gridH = nextH;
      canvas.width = gridW;
      canvas.height = gridH;
      ctx.imageSmoothingEnabled = false;
      allocateBuffers();
    }
  }

  function getPlacement() {
    // Fit 180x320 artwork cleanly at full width on portrait, anchored to bottom so extra space stays at top
    const scale = Math.max(1, Math.min(gridW / SRC_W, gridH / SRC_H));
    const drawW = Math.round(SRC_W * scale);
    const drawH = Math.round(SRC_H * scale);
    const ox = Math.floor((gridW - drawW) / 2);
    const oy = gridH >= drawH ? gridH - drawH : Math.floor((gridH - drawH) / 2);
    return { scale, drawW, drawH, ox, oy };
  }

  function bakeFullWall() {
    if (!fullWallCache) return;
    const { drawW, drawH, ox, oy } = getPlacement();

    for (let gy = 0; gy < gridH; gy++) {
      const sy = Math.max(0, Math.min(SRC_H - 1, Math.floor(((gy - oy) / drawH) * SRC_H)));
      const dstRow = gy * gridW;
      const srcRow = sy * SRC_W;

      for (let gx = 0; gx < gridW; gx++) {
        const sx = Math.max(0, Math.min(SRC_W - 1, Math.floor(((gx - ox) / drawW) * SRC_W)));
        fullWallCache[dstRow + gx] = srcWall[srcRow + sx];
      }
    }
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

  function spawnSparkles(count, originX, originY, spreadX = 16, spreadY = 16) {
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
        color: SPARKLE_COLS[i % SPARKLE_COLS.length],
      });
    }
  }

  function triggerFromScreen(tapX, tapY) {
    spawnSparkles(10, tapX, tapY, 10, 10);

    if (state.targetProgress < 0.5) {
      state.targetProgress = 1;
      state.wobble = 0.7;
      statusText.classList.add("is-hidden");
      spawnSparkles(18, gridW * 0.52, gridH * 0.58, 38, 38);
      playChime([392.0, 493.88, 587.33, 783.99], 0.08);
    } else {
      state.wobble = 0.7;
      spawnSparkles(12, gridW * 0.62, gridH * 0.54, 30, 30);
      playChime([659.25, 880.0, 1108.73], 0.055);
    }
  }

  function drawAnimatedArt(smoothProg, timeSec) {
    if (!state.imageReady || smoothProg <= 0.002) return;

    const { drawW, drawH, ox, oy } = getPlacement();

    // Gentle connected breeze sway: rooted 0px at bottom, swaying softly up to ~1.5px at top
    const breeze = Math.sin(timeSec * 0.9) * 1.35;
    const pulse = Math.sin(timeSec * 2.2) * state.wobble * 1.4;

    // Phase 1 (0..0.42): Stems & leaves grow smoothly upward from bottom edge
    const stemProg = Math.min(1, smoothProg / 0.42);
    const stemEase = 1 - Math.pow(1 - stemProg, 2.0);
    const stemCutSrcY = SRC_H * (1 - 0.64 * stemEase);

    // Phase 2 (0.42..1.00): Bud & 3 lilies unfold cleanly into the exact lilybunga-pixel.jpg artwork
    const budProg = Math.max(0, Math.min(1, (smoothProg - 0.42) / 0.34));
    const budEase = 1 - Math.pow(1 - budProg, 2.2);
    const budCutSrcY = 0.39 * SRC_H - 0.27 * SRC_H * budEase;

    const pUpperLeft = Math.max(0, Math.min(1, (smoothProg - 0.48) / 0.48));
    const pMidLeft = Math.max(0, Math.min(1, (smoothProg - 0.45) / 0.5));
    const pHero = Math.max(0, Math.min(1, (smoothProg - 0.43) / 0.54));

    const easeScale = (t) => {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      const c1 = 1.35;
      const c3 = c1 + 1;
      const inv = t - 1;
      return Math.max(0.08, 1 + c3 * inv * inv * inv + c1 * inv * inv);
    };

    const sUL = easeScale(pUpperLeft);
    const sML = easeScale(pMidLeft);
    const sHR = easeScale(pHero);

    const cUL = { x: 0.14 * SRC_W, y: 0.3 * SRC_H };
    const cML = { x: 0.26 * SRC_W, y: 0.5 * SRC_H };
    const cHR = { x: 0.72 * SRC_W, y: 0.56 * SRC_H };

    for (let gy = Math.max(0, oy); gy < Math.min(gridH, oy + drawH); gy++) {
      const syFloat = ((gy - oy) / drawH) * SRC_H;
      const sy = Math.min(SRC_H - 1, Math.floor(syFloat));

      // Rooted sway factor (0 at bottom edge, smooth curve up to blooms)
      const heightRatio = Math.max(0, 1 - sy / SRC_H);
      const swayX = Math.round((breeze + pulse) * Math.pow(heightRatio, 1.45));

      const dstRow = gy * gridW;
      const srcRow = sy * SRC_W;

      for (let gx = Math.max(0, ox); gx < Math.min(gridW, ox + drawW); gx++) {
        const sx = Math.min(SRC_W - 1, Math.floor(((gx - ox) / drawW) * SRC_W));
        const sIdx = srcRow + sx;
        const part = srcPart[sIdx];

        if (part === 0) continue;

        let visible = false;
        let sampleCol = srcFg[sIdx];

        if (part === 1) {
          if (sy >= stemCutSrcY) visible = true;
        } else if (part === 2) {
          if (budProg > 0.01 && sy >= budCutSrcY) visible = true;
        } else if (part === 3) {
          if (pUpperLeft >= 0.995) {
            visible = true;
          } else if (pUpperLeft > 0.01) {
            const msx = Math.round(cUL.x + (sx - cUL.x) / sUL);
            const msy = Math.round(cUL.y + (sy - cUL.y) / sUL);
            if (msx >= 0 && msx < SRC_W && msy >= 0 && msy < SRC_H) {
              const mIdx = msy * SRC_W + msx;
              if (srcPart[mIdx] === 3) {
                visible = true;
                sampleCol = srcFg[mIdx];
              }
            }
          }
        } else if (part === 4) {
          if (pMidLeft >= 0.995) {
            visible = true;
          } else if (pMidLeft > 0.01) {
            const msx = Math.round(cML.x + (sx - cML.x) / sML);
            const msy = Math.round(cML.y + (sy - cML.y) / sML);
            if (msx >= 0 && msx < SRC_W && msy >= 0 && msy < SRC_H) {
              const mIdx = msy * SRC_W + msx;
              if (srcPart[mIdx] === 4) {
                visible = true;
                sampleCol = srcFg[mIdx];
              }
            }
          }
        } else if (part === 5) {
          if (pHero >= 0.995) {
            visible = true;
          } else if (pHero > 0.01) {
            const msx = Math.round(cHR.x + (sx - cHR.x) / sHR);
            const msy = Math.round(cHR.y + (sy - cHR.y) / sHR);
            if (msx >= 0 && msx < SRC_W && msy >= 0 && msy < SRC_H) {
              const mIdx = msy * SRC_W + msx;
              if (srcPart[mIdx] === 5) {
                visible = true;
                sampleCol = srcFg[mIdx];
              }
            }
          }
        }

        if (visible && sampleCol !== 0) {
          const dx = gx + swayX;
          if (dx >= 0 && dx < gridW) {
            frameBuf[dstRow + dx] = sampleCol;
          }
        }
      }
    }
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
        plotOverlayPixel(dx, dy, shimmer > 0.7 ? DUST_BRIGHT : DUST_DIM);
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
      state.progress = Math.min(1, state.progress + 0.36 * dt);
    } else {
      state.progress = state.targetProgress;
    }

    if (state.wobble > 0) {
      state.wobble = Math.max(0, state.wobble - dt * 0.65);
    }

    frameBuf.set(fullWallCache);

    const smoothProg = 0.5 - 0.5 * Math.cos(Math.PI * state.progress);
    const textPhase = Math.max(0, Math.min(1, (smoothProg - 0.42) / 0.58));
    const textEase = 1 - Math.pow(1 - textPhase, 2.2);
    const textFloat = textPhase > 0.01 ? Math.sin(timeSec * 0.9) * 1.6 * textEase : 0;
    dedicationText.style.opacity = textEase.toFixed(3);
    dedicationText.style.transform = `translateY(${((1 - textEase) * 10 + textFloat).toFixed(2)}px) scale(${(0.95 + 0.05 * textEase).toFixed(4)})`;

    drawAnimatedArt(smoothProg, timeSec);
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

  window.addEventListener("resize", () => {
    resizeGrid();
    bakeFullWall();
  });

  buildProceduralFallbackWall();
  resizeGrid();

  const img = new Image();
  img.onload = () => extractFromPixelArt(img);
  img.src = "lilybunga-pixel.jpg";

  requestAnimationFrame(tick);
})();
