// Pixel Run – Issue #2: Veikėjas su šuoliu, gravitacija ir prisilenkimu.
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

// ---------- Žaidimo būsena ----------
const world = {
  groundY: 0,
  speed: 320,        // px/s (Scroll'as bus #3)
  distance: 0,
};

const GRAVITY = 2600;      // px/s^2
const JUMP_VELOCITY = -980;

const player = {
  x: 0,               // perskaičiuojamas pagal ploti
  y: 0,
  vy: 0,
  w: 34,
  h: 46,
  onGround: true,
  ducking: false,
  duckTimer: 0,       // kiek trukks prisilenkimas (s)
  runPhase: 0,        // bėgimo animacijos fazė
};

function resetPlayer() {
  player.w = Math.max(26, Math.min(view.w, view.h) * 0.07);
  player.h = player.w * 1.35;
  player.x = view.w * 0.18;
  player.y = world.groundY - player.h;
  player.vy = 0;
  player.onGround = true;
  player.ducking = false;
  player.duckTimer = 0;
}

// ---------- Veiksmo API (naudos valdymas #4) ----------
function jump() {
  if (player.onGround) {
    player.vy = JUMP_VELOCITY;
    player.onGround = false;
    player.ducking = false;
  }
}

function duck(duration = 0.6) {
  if (!player.onGround) {
    // ore: greitas nusileidimas
    player.vy = Math.max(player.vy, 900);
    return;
  }
  player.ducking = true;
  player.duckTimer = duration;
}

// ---------- Update ----------
function update(dt) {
  world.groundY = view.h - Math.max(56, view.h * 0.18);
  if (player.y === 0 || Math.abs(player.x - view.w * 0.18) > 2) resetPlayer();

  // gravitacija
  player.vy += GRAVITY * dt;
  player.y += player.vy * dt;

  if (player.y >= world.groundY - player.h) {
    player.y = world.groundY - player.h;
    player.vy = 0;
    player.onGround = true;
  }

  // prisilenkimo pabaiga
  if (player.ducking) {
    player.duckTimer -= dt;
    if (player.duckTimer <= 0) player.ducking = false;
  }

  // bėgimo animacija
  if (player.onGround) player.runPhase += dt * 12;

  world.distance += world.speed * dt;
}

// ---------- Draw ----------
function drawPlayer() {
  const p = player;
  const h = p.ducking ? p.h * 0.6 : p.h;
  const w = p.ducking ? p.w * 1.3 : p.w;
  const x = p.x, y = p.y + (p.h - h);

  ctx.fillStyle = '#e94560';                       // korpusas
  ctx.fillRect(x, y + h * 0.25, w, h * 0.55);
  ctx.fillStyle = '#f5d0a9';                       // galva
  ctx.fillRect(x + w * 0.15, y, w * 0.7, h * 0.28);
  ctx.fillStyle = '#1a1a2e';                       // akis
  ctx.fillRect(x + w * 0.6, y + h * 0.08, w * 0.14, h * 0.07);

  // kojos (bėgimo fazė)
  if (!p.ducking) {
    ctx.fillStyle = '#0f3460';
    const phase = Math.floor(p.runPhase) % 2;
    if (p.onGround) {
      if (phase === 0) {
        ctx.fillRect(x + w * 0.1, y + h * 0.8, w * 0.3, h * 0.2);
        ctx.fillRect(x + w * 0.6, y + h * 0.85, w * 0.3, h * 0.15);
      } else {
        ctx.fillRect(x + w * 0.15, y + h * 0.85, w * 0.3, h * 0.15);
        ctx.fillRect(x + w * 0.55, y + h * 0.8, w * 0.3, h * 0.2);
      }
    } else {
      // ore: sulenktos kojos
      ctx.fillRect(x + w * 0.15, y + h * 0.8, w * 0.65, h * 0.14);
    }
  }
}

function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, view.w, view.h);

  ctx.fillStyle = '#16213e';
  ctx.fillRect(0, world.groundY, view.w, view.h - world.groundY);
  ctx.fillStyle = '#0f3460';
  ctx.fillRect(0, world.groundY, view.w, 3);

  drawPlayer();

  ctx.fillStyle = '#ffffff';
  ctx.font = '16px monospace';
  ctx.fillText('PIXEL RUN – veikėjas #2', 12, 28);
}

// ---------- Game loop ----------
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
requestAnimationFrame(frame);

// Laikinas klaviatūros testavimas (pilnas valdymas bus #4)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') jump();
  if (e.code === 'ArrowDown') duck();
});