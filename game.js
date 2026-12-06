// Pixel Run – žaidimo šablonas (Issue #1)
// Game loop su requestAnimationFrame ir fiksaku loginiu žingsniu (accumulator),
// kad žaidimo greitis nepriklausytų nuo ekrano atnaujinimo dažnio.

'use strict';

const FIXED_STEP = 1 / 60;        // fiksus loginis žingsnis (s)
const MAX_FRAME_TIME = 0.25;      // apsauga nuo „too many steps" po pertraukos (s)

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const fpsEl = document.getElementById('fps');

// ---------- Responsive dydis ----------
// Canvas vidinė raiška = CSS dydis * devicePixelRatio (sharp pixel-art telefone).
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

// ---------- Žaidimo būsena (testas: judantis kvadratas) ----------
const world = {
  box: { x: 60, y: 0, size: 48, vy: 0 },
  groundY: 0, // perskaičiuojama update() pagal ekrano dydi
  ticks: 0,
};

function update(dt) {
  world.groundY = view.h - Math.max(60, view.h * 0.15);

  // Kvadratas šokinėja loop'io pagalba – įrodo, kad update() vyksta tolygiai
  const b = world.box;
  b.size = Math.max(32, Math.min(view.w, view.h) * 0.09);
  b.vy += 900 * dt;             // gravitacija
  b.y += b.vy * dt;
  if (b.y >= world.groundY - b.size) {
    b.y = world.groundY - b.size;
    b.vy = -450;                // auto-šuolis
  }
  world.ticks++;
}

function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

  // fonas
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, view.w, view.h);

  // žemė
  ctx.fillStyle = '#16213e';
  ctx.fillRect(0, world.groundY, view.w, view.h - world.groundY);
  ctx.fillStyle = '#0f3460';
  ctx.fillRect(0, world.groundY, view.w, 3);

  // testinis kvadratas
  const b = world.box;
  ctx.fillStyle = '#e94560';
  ctx.fillRect(Math.round(b.x), Math.round(b.y), Math.round(b.size), Math.round(b.size));

  // antraštė
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px monospace';
  ctx.fillText('PIXEL RUN – šablonas #1', 12, 28);
}

// ---------- Game loop su accumulator ----------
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

  // FPS rodymas (debug'ui)
  fpsFrames++;
  fpsTime += frameTime;
  if (fpsTime >= 0.5) {
    fpsEl.textContent = `${Math.round(fpsFrames / fpsTime)} FPS`;
    fpsFrames = 0;
    fpsTime = 0;
  }
}
requestAnimationFrame(frame);