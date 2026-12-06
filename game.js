// Pixel Run – Issue #3: kliūčių sistemos, scroll'as ir sunkumo augimas.
'use strict';

const FIXED_STEP = 1 / 60;
const MAX_FRAME_TIME = 0.25;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const fpsEl = document.getElementById('fps');

let view = { w: 0, h: 0, dpr: 1 };

function resize() {
  view.dpr = Math.min(window.devicePixelRatio || 1, 3);
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  canvas.width = Math.round(view.w * view.dpr);
  canvas.height = Math.round(view.h * view.dpr);
  ctx.imageSmoothingEnabled = false;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 100));
resize();

const GRAVITY = 2600;
const JUMP_VELOCITY = -1000;
const BASE_SPEED = 320;      // px/s
const MAX_SPEED = 720;
const SPEED_RAMP = 8;        // px/s kiekvieną sekundę

// ---------- Garsai (Issue #7): Web Audio, be failu ----------
let audioCtx = null;
let muted = false;
try { muted = localStorage.getItem('pixelrun-muted') === '1'; } catch (e) {}

function ensureAudio() {
  // Mobilieji reikalauja audio context paleidimo is user gesture
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function beep(freq, dur, type = 'square', vol = 0.08, slideTo = null) {
  if (muted || !audioCtx) return;
  const t0 = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

const sfx = {
  jump:   () => beep(320, 0.12, 'square', 0.06, 560),
  die:    () => beep(220, 0.45, 'sawtooth', 0.09, 60),
  record: () => { beep(660, 0.1, 'square', 0.07); setTimeout(() => beep(880, 0.15, 'square', 0.07), 110); },
};

function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('pixelrun-muted', muted ? '1' : '0'); } catch (e) {}
}

const world = {
  groundY: 0,
  speed: BASE_SPEED,
  distance: 0,
  state: 'menu',             // 'menu' | 'playing' | 'paused' | 'over'
  spawnTimer: 0,
  nextSpawnGap: 1.4,         // s
};

const player = {
  x: 0, y: 0, vy: 0, w: 30, h: 42,
  onGround: true, ducking: false, duckTimer: 0, runPhase: 0,
};

let obstacles = [];

// ---------- Parallax fonas (Issue #9) ----------
const bg = {
  clouds: [],
  hills: [],
  t: 0,
  cycle: 0,        // 0 = diena, 1 = naktis (slysta tarpinem)
};

function initBg() {
  bg.clouds = [];
  for (let i = 0; i < 5; i++) {
    bg.clouds.push({ x: Math.random() * view.w, y: view.h * (0.08 + Math.random() * 0.25), s: 0.7 + Math.random() * 0.8 });
  }
  bg.hills = [];
  for (let i = 0; i < 8; i++) {
    bg.hills.push({ x: i * 300, h: view.h * (0.1 + Math.random() * 0.12) });
  }
}

// ---------- Taškai ir rekordas (Issue #5) ----------
const HS_KEY = 'pixelrun-highscore';
let highScore = 0;
try { highScore = parseInt(localStorage.getItem(HS_KEY), 10) || 0; } catch (e) { /* pvz., private mode */ }
let score = 0;
let newRecord = false;

function playerBox() {
  const h = player.ducking ? player.h * 0.55 : player.h;
  const w = player.w * (player.ducking ? 1.35 : 1);
  return { x: player.x, y: player.y + (player.h - h), w, h };
}

function resetPlayer() {
  player.w = Math.max(24, Math.min(view.w, view.h) * 0.06);
  player.h = player.w * 1.4;
  player.x = view.w * 0.16;
  player.y = world.groundY - player.h;
  player.vy = 0;
  player.onGround = true;
  player.ducking = false;
  player.duckTimer = 0;
}

function resetGame() {
  world.speed = BASE_SPEED;
  world.distance = 0;
  world.state = 'playing';
  world.spawnTimer = 0;
  world.nextSpawnGap = 1.4;
  obstacles = [];
  score = 0;
  newRecord = false;
  resetPlayer();
}

function jump() {
  if (world.state === 'menu') { resetGame(); return; }
  if (world.state === 'over') { resetGame(); return; }
  if (world.state === 'paused') { world.state = 'playing'; return; }
  if (player.onGround) {
    player.vy = JUMP_VELOCITY;
    player.onGround = false;
    player.ducking = false;
    sfx.jump();
  }
}

function duck(duration = 0.55) {
  if (world.state === 'over') return;
  if (player.onGround) {
    player.ducking = true;
    player.duckTimer = duration;
  } else {
    player.vy = Math.max(player.vy, 1100); // greitas nusileidimas ore
  }
}

// ---------- Kliūtys ----------
function spawnObstacle() {
  const gY = world.groundY;
  const roll = Math.random();
  if (roll < 0.55) {
    // kaktusas (1–3 vnt.) – peršokti
    const count = 1 + Math.floor(Math.random() * Math.min(3, 1 + world.distance / 4000));
    const cw = player.w * 0.55;
    const ch = player.h * (0.7 + Math.random() * 0.5);
    obstacles.push({
      type: 'cactus', count,
      x: view.w + 40, y: gY - ch,
      w: cw * count + (count - 1) * 6, h: ch, cw,
    });
  } else if (roll < 0.85) {
    // žemas paukštis – peršokti arba... (aukštesnis: prisilenkti)
    const high = Math.random() < 0.5;
    const bw = player.w * 0.9, bh = player.w * 0.6;
    const y = high ? gY - player.h * 1.15 : gY - bh - 4;
    obstacles.push({ type: 'bird', x: view.w + 40, y, w: bw, h: bh, flap: 0 });
  } else {
    // akmuo – trumpas, peršokti
    const cw = player.w * 0.8, ch = player.h * 0.5;
    obstacles.push({ type: 'rock', x: view.w + 40, y: gY - ch, w: cw, h: ch });
  }
}

function scheduleSpawn() {
  // Tarpas mažėja su greičiu, bet visada paliekam bent 0.55s reakcijos laiko
  const minGap = Math.max(0.55, 1.5 - world.speed / MAX_SPEED);
  world.nextSpawnGap = minGap + Math.random() * 0.9;
  world.spawnTimer = 0;
}

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function update(dt) {
  world.groundY = view.h - Math.max(56, view.h * 0.18);
  if (player.y === 0) resetPlayer();

  if (world.state !== 'playing') return;

  // sunkumo augimas
  world.speed = Math.min(MAX_SPEED, world.speed + SPEED_RAMP * dt);
  world.distance += world.speed * dt;
  score = Math.floor(world.distance / 10);

  // veikėjas
  player.vy += GRAVITY * dt;
  player.y += player.vy * dt;
  if (player.y >= world.groundY - player.h) {
    player.y = world.groundY - player.h;
    player.vy = 0;
    player.onGround = true;
  }
  if (player.ducking) {
    player.duckTimer -= dt;
    if (player.duckTimer <= 0) player.ducking = false;
  }
  if (player.onGround) player.runPhase += dt * 12;

  // parallax
  bg.t += dt;
  const dx = world.speed * dt;
  for (const c of bg.clouds) {
    c.x -= dx * 0.12 * c.s;
    if (c.x < -120) { c.x = view.w + 60; c.y = view.h * (0.08 + Math.random() * 0.25); }
  }
  for (const h of bg.hills) {
    h.x -= dx * 0.35;
    if (h.x < -320) h.x += 8 * 300;
  }
  // diena/naktis: slysta pagal taškus (kiek 500m = vienas perjungimas)
  const dayPhase = Math.floor(score / 500) % 2;
  bg.cycle += (dayPhase - bg.cycle) * Math.min(1, dt * 0.8);

  // spawn
  world.spawnTimer += dt;
  if (world.spawnTimer >= world.nextSpawnGap) {
    spawnObstacle();
    scheduleSpawn();
  }

  // kliūčių judėjimas ir kolizijos
  const pb = playerBox();
  for (const o of obstacles) {
    o.x -= world.speed * dt;
    if (o.type === 'bird') o.flap += dt * 16;
    if (aabb(pb, o)) {
      world.state = 'over';
      sfx.die();
      if (score > highScore) {
        highScore = score;
        newRecord = true;
        try { localStorage.setItem(HS_KEY, String(highScore)); } catch (e) {}
        sfx.record();
      }
    }
  }
  obstacles = obstacles.filter(o => o.x + o.w > -20);
}

// ---------- Draw ----------
function drawPlayer() {
  const p = player;
  const duckH = p.ducking;
  const h = duckH ? p.h * 0.55 : p.h;
  const w = duckH ? p.w * 1.35 : p.w;
  const x = p.x, y = p.y + (p.h - h);

  ctx.fillStyle = '#e94560';
  ctx.fillRect(x, y + h * 0.25, w, h * 0.55);
  ctx.fillStyle = '#f5d0a9';
  ctx.fillRect(x + w * 0.15, y, w * 0.7, h * 0.28);
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(x + w * 0.6, y + h * 0.08, w * 0.14, h * 0.07);

  if (!duckH) {
    ctx.fillStyle = '#0f3460';
    if (!p.onGround) {
      ctx.fillRect(x + w * 0.15, y + h * 0.8, w * 0.65, h * 0.14);
    } else {
      const ph = Math.floor(p.runPhase) % 2;
      if (ph === 0) {
        ctx.fillRect(x + w * 0.1, y + h * 0.8, w * 0.3, h * 0.2);
        ctx.fillRect(x + w * 0.6, y + h * 0.85, w * 0.3, h * 0.15);
      } else {
        ctx.fillRect(x + w * 0.15, y + h * 0.85, w * 0.3, h * 0.15);
        ctx.fillRect(x + w * 0.55, y + h * 0.8, w * 0.3, h * 0.2);
      }
    }
  }
}

function drawObstacle(o) {
  if (o.type === 'cactus') {
    ctx.fillStyle = '#2ecc71';
    for (let i = 0; i < o.count; i++) {
      const cx = o.x + i * (o.cw + 6);
      ctx.fillRect(cx, o.y, o.cw, o.h);
      ctx.fillRect(cx - o.cw * 0.3, o.y + o.h * 0.3, o.cw * 0.3, o.h * 0.15);
      ctx.fillRect(cx + o.cw, o.y + o.h * 0.45, o.cw * 0.3, o.h * 0.15);
    }
  } else if (o.type === 'bird') {
    ctx.fillStyle = '#9b59b6';
    ctx.fillRect(o.x, o.y + o.h * 0.3, o.w, o.h * 0.4);
    const up = Math.sin(o.flap) > 0;
    ctx.fillRect(o.x + o.w * 0.25, up ? o.y : o.y + o.h * 0.6, o.w * 0.5, o.h * 0.3);
    ctx.fillStyle = '#fff';
    ctx.fillRect(o.x + o.w * 0.8, o.y + o.h * 0.35, o.w * 0.12, o.h * 0.12);
  } else {
    ctx.fillStyle = '#7f8c8d';
    ctx.fillRect(o.x, o.y + o.h * 0.3, o.w, o.h * 0.7);
    ctx.fillRect(o.x + o.w * 0.15, o.y, o.w * 0.7, o.h * 0.4);
  }
}

function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  // dangus diena <-> naktis (lerp)
  const n = bg.cycle;
  const skyR = Math.round(26 + (10 - 26) * n);
  const skyG = Math.round(26 + (10 - 26) * n);
  const skyB = Math.round(46 + (56 - 46) * n);
  ctx.fillStyle = `rgb(${skyR},${skyG},${skyB})`;
  ctx.fillRect(0, 0, view.w, view.h);

  // saule/menulis
  ctx.fillStyle = n < 0.5 ? 'rgba(241,196,15,0.85)' : 'rgba(230,230,250,0.85)';
  const sx = view.w * 0.8, sy = view.h * 0.14, sr = 22;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  if (n >= 0.5) { // menulio „skiaudas"
    ctx.fillStyle = `rgb(${skyR},${skyG},${skyB})`;
    ctx.beginPath();
    ctx.arc(sx + 8, sy - 4, sr * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // žvaigždės naktį
  if (n > 0.3) {
    ctx.fillStyle = `rgba(255,255,255,${(n - 0.3) * 1.2})`;
    for (let i = 0; i < 20; i++) {
      const stx = (i * 137 + 40) % view.w;
      const sty = (i * 71 + 20) % (world.groundY * 0.6);
      const tw = 0.5 + 0.5 * Math.sin(bg.t * 2 + i);
      ctx.fillRect(stx, sty, 2 * tw, 2 * tw);
    }
  }

  // kalnai (tolimas sluoksnis)
  ctx.fillStyle = '#16213e';
  for (const h of bg.hills) {
    ctx.beginPath();
    ctx.moveTo(h.x - 160, world.groundY);
    ctx.lineTo(h.x, world.groundY - h.h);
    ctx.lineTo(h.x + 160, world.groundY);
    ctx.closePath();
    ctx.fill();
  }

  // debesis
  for (const c of bg.clouds) {
    ctx.fillStyle = n < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    const s = 26 * c.s;
    ctx.fillRect(c.x, c.y, s * 2.2, s);
    ctx.fillRect(c.x + s * 0.5, c.y - s * 0.55, s * 1.2, s * 0.6);
  }

  // žemė
  ctx.fillStyle = '#16213e';
  ctx.fillRect(0, world.groundY, view.w, view.h - world.groundY);
  ctx.fillStyle = '#0f3460';
  ctx.fillRect(0, world.groundY, view.w, 3);
  // žemės bruožai, slenka su greičiu (jutos greitis)
  ctx.fillStyle = '#0f3460';
  for (let i = 0; i < 10; i++) {
    const gx = ((i * 173 - bg.t * world.speed * 0.9) % (view.w + 80) + view.w + 80) % (view.w + 80) - 40;
    ctx.fillRect(gx, world.groundY + 12 + (i % 3) * 10, 26, 3);
  }

  for (const o of obstacles) drawObstacle(o);
  drawPlayer();

  // dulkes nuo koju
  if (player.onGround && world.state === 'playing') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    const pd = (bg.t * 30) % 1;
    ctx.fillRect(player.x - 8 - pd * 14, world.groundY - 4, 5, 4);
  }

  // HUD: taškai ir rekordas
  if (world.state !== 'menu') {
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(String(score).padStart(5, '0'), view.w - 14, 30);
  ctx.font = '13px monospace';
  ctx.fillStyle = '#8899aa';
  ctx.fillText(`REK: ${String(highScore).padStart(5, '0')}`, view.w - 14, 50);
  ctx.textAlign = 'left';
  if (muted) {
    ctx.fillStyle = '#8899aa';
    ctx.font = '13px monospace';
    ctx.fillText('🔇 M', 12, 50);
  }
  }

  if (world.state === 'over') {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e94560';
    ctx.font = 'bold 30px monospace';
    ctx.fillText('GAME OVER', view.w / 2, view.h / 2 - 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`TAŠKAI: ${score}`, view.w / 2, view.h / 2 - 6);
    ctx.font = '16px monospace';
    ctx.fillStyle = newRecord ? '#f1c40f' : '#8899aa';
    ctx.fillText(newRecord ? '🏆 NAUJAS REKORDAS!' : `REKORDAS: ${highScore}`, view.w / 2, view.h / 2 + 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '15px monospace';
    ctx.fillText('Bakstelėk / Space – žaisti dar kartą', view.w / 2, view.h / 2 + 58);
    ctx.textAlign = 'left';
  }

  if (world.state === 'menu') {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e94560';
    ctx.font = 'bold 36px monospace';
    ctx.fillText('PIXEL RUN', view.w / 2, view.h / 2 - 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = '15px monospace';
    ctx.fillText('Tap – šuolis  ·  Swipe žemyn – lenktis', view.w / 2, view.h / 2 + 2);
    ctx.fillText(`REKORDAS: ${highScore}`, view.w / 2, view.h / 2 + 30);
    ctx.fillStyle = '#f1c40f';
    ctx.font = 'bold 17px monospace';
    ctx.fillText('▶ Bakstelėk, kad pradėtum', view.w / 2, view.h / 2 + 72);
    ctx.textAlign = 'left';
  }

  if (world.state === 'paused') {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('PAUZĖ', view.w / 2, view.h / 2 - 6);
    ctx.font = '15px monospace';
    ctx.fillText('Bakstelėk / Space – tęsti', view.w / 2, view.h / 2 + 28);
    ctx.textAlign = 'left';
  }
}

let lastTime = 0;
let accumulator = 0;
let fpsTime = 0;
let fpsFrames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (!lastTime) lastTime = now;
  let frameTime = (now - lastTime) / 1000;
  lastTime = now;
  if (frameTime > MAX_FRAME_TIME) frameTime = MAX_FRAME_TIME;
  accumulator += frameTime;
  while (accumulator >= FIXED_STEP) {
    update(FIXED_STEP);
    accumulator -= FIXED_STEP;
  }
  draw();
  fpsFrames++;
  fpsTime += frameTime;
  if (fpsTime >= 0.5) {
    fpsEl.textContent = `${Math.round(fpsFrames / fpsTime)} FPS`;
    fpsFrames = 0;
    fpsTime = 0;
  }
}
initBg();
requestAnimationFrame(frame);

// ---------- Valdymas (Issue #4) ----------
// Touch: tap (bakstelėjimas) = šuolis; swipe žemyn = prisilenkimas.
let touchStart = null;
const TAP_MAX_DIST = 18;    // px
const TAP_MAX_TIME = 300;   // ms
const SWIPE_MIN_DIST = 40;  // px

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault(); // neleidžiam scroll/zoom
  ensureAudio();
  const t = e.changedTouches[0];
  touchStart = { x: t.clientX, y: t.clientY, time: performance.now() };
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
}, { passive:false });

canvas.addEventListener('touchend', (e) => {
  e.preventDefault();
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  const dt = performance.now() - touchStart.time;
  touchStart = null;

  if (dy > SWIPE_MIN_DIST && Math.abs(dy) > Math.abs(dx) && dt < 500) {
    duck();                      // swipe žemyn
  } else if (Math.hypot(dx, dy) < TAP_MAX_DIST && dt < TAP_MAX_TIME) {
    jump();                      // tap
  }
}, { passive: false });

// Pelė ir klaviatūra desktop testavimui
canvas.addEventListener('mousedown', () => { ensureAudio(); jump(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && world.state === 'playing') world.state = 'paused';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); jump(); }
  if (e.code === 'ArrowDown') { e.preventDefault(); duck(); }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP') {
    if (world.state === 'playing') world.state = 'paused';
    else if (world.state === 'paused') world.state = 'playing';
  }
});
