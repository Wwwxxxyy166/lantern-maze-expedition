import { generateMaze, findPath, distances, DIRS, canMove, makeRng } from './maze.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 800;

const LEVELS = [
  { name: 'Ember Trail', tag: 'Easy · 15 × 11', cols: 15, rows: 11, sight: 3.7, lanterns: 4, coins: 8, key: false, oil: 0, par: 55 },
  { name: 'Misty Hollow', tag: 'Medium · 19 × 15 · find the key', cols: 19, rows: 15, sight: 3.3, lanterns: 6, coins: 12, key: true, oil: 0, par: 95 },
  { name: 'The Deep Lantern', tag: 'Hard · 25 × 19 · oil is burning', cols: 25, rows: 19, sight: 2.9, lanterns: 8, coins: 16, key: true, oil: 170, par: 150 },
];

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let seedBase = Number(params.get('seed')) || 20261213;

let state = 'title'; // title | playing | paused | won | lost
let levelIndex = 1;
let maze = null, explored = null, items = [], keyItem = null;
let player = { x: 0, y: 0, px: 0, py: 0, face: 1 };
let exit = { x: 0, y: 0 };
let pathQueue = [];
let timer = 0, steps = 0, oil = 0, score = 0;
let gotLanterns = 0, gotCoins = 0, hasKey = false;
let message = '', messageT = 0;
let particles = [];
let buttons = [];
let hoverBtn = null;
let lastTs = 0, elapsed = 0;
let best = {};
try { best = JSON.parse(localStorage.getItem('lantern-maze-best') || '{}'); } catch { best = {}; }

const PANEL = { x: 34, y: 34, w: 884, h: 732 };
const SIDE = { x: 942, y: 34, w: 304, h: 732 };

function cellSize() {
  return Math.min((PANEL.w - 56) / maze.cols, (PANEL.h - 96) / maze.rows);
}
function mazeOrigin() {
  const cs = cellSize();
  return { cs, ox: PANEL.x + (PANEL.w - cs * maze.cols) / 2, oy: PANEL.y + 62 + (PANEL.h - 96 - cs * maze.rows) / 2 };
}
function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function startLevel(idx, seed) {
  levelIndex = idx;
  const cfg = LEVELS[idx];
  maze = generateMaze(cfg.cols, cfg.rows, seed ?? (seedBase + idx * 7919 + Math.floor(Math.random() * 100000)));
  explored = new Uint8Array(cfg.cols * cfg.rows);
  player = { x: 0, y: cfg.rows - 1, px: 0, py: cfg.rows - 1, face: 1 };
  exit = { x: cfg.cols - 1, y: 0 };
  pathQueue = []; timer = 0; steps = 0; score = 0;
  gotLanterns = 0; gotCoins = 0; hasKey = false;
  oil = cfg.oil; particles = []; message = ''; messageT = 0;

  const dist = distances(maze, player.x, player.y);
  const rng = makeRng((seed ?? seedBase) + 4242 + idx);
  const far = [];
  for (let y = 0; y < cfg.rows; y++) for (let x = 0; x < cfg.cols; x++) {
    if (dist[y * cfg.cols + x] > 5 && !(x === exit.x && y === exit.y)) far.push([x, y, dist[y * cfg.cols + x]]);
  }
  far.sort(() => rng() - 0.5);
  items = [];
  const used = new Set();
  const take = (kind, n) => {
    let placed = 0;
    for (const [x, y] of far) {
      if (placed >= n) break;
      const k = y * cfg.cols + x;
      if (used.has(k)) continue;
      used.add(k); items.push({ x, y, kind, taken: false, bob: rng() * 6.28 }); placed++;
    }
  };
  take('lantern', cfg.lanterns);
  take('coin', cfg.coins);
  keyItem = null;
  if (cfg.key) {
    const cand = far.filter(([x, y, d]) => d > cfg.cols * 0.7 && !used.has(y * cfg.cols + x));
    const pick = cand[Math.floor(rng() * Math.max(1, cand.length))] || far[0];
    if (pick) keyItem = { x: pick[0], y: pick[1], taken: false };
  }
  reveal(player.x, player.y);
  state = 'playing';
}

function reveal(cx, cy) {
  const r = LEVELS[levelIndex].sight;
  const R = Math.ceil(r);
  for (let y = Math.max(0, cy - R); y <= Math.min(maze.rows - 1, cy + R); y++)
    for (let x = Math.max(0, cx - R); x <= Math.min(maze.cols - 1, cx + R); x++)
      if (Math.hypot(x - cx, y - cy) <= r) explored[y * maze.cols + x] = 1;
}

function exploredPct() {
  let n = 0; for (const v of explored) n += v;
  return Math.round(100 * n / explored.length);
}

function say(text) { message = text; messageT = 3.2; }

function burst(cx, cy, colour, n = 16) {
  const { cs, ox, oy } = mazeOrigin();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, sp = 30 + Math.random() * 90;
    particles.push({ x: ox + (cx + .5) * cs, y: oy + (cy + .5) * cs, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: .7 + Math.random() * .5, colour, r: 2 + Math.random() * 3 });
  }
}

function arrive(x, y) {
  player.x = x; player.y = y; steps++; reveal(x, y); sfx.step();
  for (const it of items) {
    if (!it.taken && it.x === x && it.y === y) {
      it.taken = true;
      if (it.kind === 'coin') { gotCoins++; score += 50; sfx.coin(); burst(x, y, '#ffd166'); say('+50  Gold coin'); }
      else { gotLanterns++; score += 120; if (oil > 0) oil += 18; sfx.lantern(); burst(x, y, '#ffb042', 22); say(oil > 0 ? 'Lantern lit  ·  +18s oil' : 'Lantern lit  ·  +120'); }
    }
  }
  if (keyItem && !keyItem.taken && keyItem.x === x && keyItem.y === y) {
    keyItem.taken = true; hasKey = true; score += 200; sfx.key(); burst(x, y, '#ffe9a3', 26);
    say('Brass key found — the exit gate is open!');
  }
  if (x === exit.x && y === exit.y) {
    if (LEVELS[levelIndex].key && !hasKey) { say('The gate is locked. Find the brass key first.'); sfx.bump(); }
    else winLevel();
  }
}

function winLevel() {
  state = 'won'; pathQueue = [];
  score += Math.max(0, 600 - Math.floor(timer) * 2) + gotLanterns * 40;
  const prev = best[levelIndex];
  if (!prev || timer < prev) { best[levelIndex] = Math.floor(timer); try { localStorage.setItem('lantern-maze-best', JSON.stringify(best)); } catch { /* offline ok */ } }
  sfx.win(); burst(exit.x, exit.y, '#7bf1c8', 42); burst(exit.x, exit.y, '#ffd166', 30);
}

function stars() {
  const cfg = LEVELS[levelIndex];
  let s = 1;
  if (timer <= cfg.par) s++;
  if (gotLanterns >= Math.ceil(cfg.lanterns * 0.6)) s++;
  return s;
}

function tryStep(dir) {
  if (state !== 'playing') return;
  if (pathQueue.length) return;
  if (!canMove(maze, player.x, player.y, dir)) { sfx.bump(); return; }
  player.face = dir.dx !== 0 ? dir.dx : player.face;
  pathQueue = [[player.x + dir.dx, player.y + dir.dy]];
}

function update(dt) {
  elapsed += dt;
  if (messageT > 0) messageT -= dt;
  particles = particles.filter(p => (p.life -= dt) > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; }
  if (state !== 'playing') return;
  timer += dt;
  if (oil > 0) {
    oil -= dt;
    if (oil <= 0) { oil = 0; state = 'lost'; pathQueue = []; sfx.lose(); return; }
  }
  if (pathQueue.length) {
    const [tx, ty] = pathQueue[0];
    const speed = 6.2; // cells per second
    const dx = tx - player.px, dy = ty - player.py;
    const d = Math.hypot(dx, dy), move = speed * dt;
    if (d <= move) { player.px = tx; player.py = ty; pathQueue.shift(); arrive(tx, ty); }
    else { player.px += dx / d * move; player.py += dy / d * move; if (dx) player.face = Math.sign(dx); }
  }
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, colour, align = 'left', weight = 600) {
  ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, action, opts = {}) {
  const hot = hoverBtn === action;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (opts.primary) { grad.addColorStop(0, hot ? '#ffc65c' : '#ffb042'); grad.addColorStop(1, hot ? '#ff9a2e' : '#f08a1d'); }
  else { grad.addColorStop(0, hot ? '#2b3a63' : '#22304f'); grad.addColorStop(1, hot ? '#22304f' : '#182441'); }
  rr(x, y, w, h, 13); ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = opts.primary ? 'rgba(255,230,180,.8)' : 'rgba(150,180,255,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 17, opts.primary ? '#3a2200' : '#e8efff', 'center', 750);
  buttons.push({ x, y, w, h, action });
}

function drawMaze() {
  const cfg = LEVELS[levelIndex];
  const { cs, ox, oy } = mazeOrigin();
  // panel
  const pg = ctx.createLinearGradient(PANEL.x, PANEL.y, PANEL.x, PANEL.y + PANEL.h);
  pg.addColorStop(0, '#101a36'); pg.addColorStop(1, '#0a1126');
  rr(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 20); ctx.fillStyle = pg; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,.22)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(`🏮  ${cfg.name}`, PANEL.x + 28, PANEL.y + 32, 23, '#ffe3ae', 'left', 800);
  text(`Level ${levelIndex + 1} of 3   ·   explored ${exploredPct()}%`, PANEL.x + PANEL.w - 28, PANEL.y + 32, 15, '#9fb4dd', 'right', 600);

  // floor
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const seen = explored[y * maze.cols + x];
    const d = Math.hypot(x - player.px, y - player.py);
    const lit = Math.max(0, 1 - d / (cfg.sight + 0.6));
    const px = ox + x * cs, py = oy + y * cs;
    if (!seen) ctx.fillStyle = (x + y) % 2 ? '#0b1226' : '#0d152c';
    else {
      const warm = Math.round(38 + lit * 66), base = Math.round(30 + lit * 26);
      ctx.fillStyle = `rgb(${base + warm},${base + Math.round(warm * .62)},${52 + Math.round(lit * 18)})`;
    }
    ctx.fillRect(px, py, cs + 1, cs + 1);
  }

  // exit beacon (always faintly visible — a light on the horizon)
  const ex = ox + (exit.x + .5) * cs, ey = oy + (exit.y + .5) * cs;
  const pulse = 0.75 + 0.25 * Math.sin(elapsed * 3.4);
  const bg = ctx.createRadialGradient(ex, ey, 2, ex, ey, cs * 2.1 * pulse);
  bg.addColorStop(0, 'rgba(123,241,200,.55)'); bg.addColorStop(1, 'rgba(123,241,200,0)');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(ex, ey, cs * 2.1 * pulse, 0, 6.29); ctx.fill();

  // items
  for (const it of items) {
    if (it.taken || !explored[it.y * maze.cols + it.x]) continue;
    const cx = ox + (it.x + .5) * cs, cy = oy + (it.y + .5) * cs + Math.sin(elapsed * 2.6 + it.bob) * cs * .05;
    if (it.kind === 'coin') {
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#b97e10'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, cs * .21, 0, 6.29); ctx.fill(); ctx.stroke();
      text('¢', cx, cy + 1, cs * .3, '#8a5c00', 'center', 800);
    } else {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs * .75);
      g.addColorStop(0, 'rgba(255,190,80,.85)'); g.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, cs * .75, 0, 6.29); ctx.fill();
      text('🏮', cx, cy, cs * .52, '#fff', 'center', 400);
    }
  }
  if (keyItem && !keyItem.taken && explored[keyItem.y * maze.cols + keyItem.x]) {
    const cx = ox + (keyItem.x + .5) * cs, cy = oy + (keyItem.y + .5) * cs + Math.sin(elapsed * 3) * 3;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs * .9);
    g.addColorStop(0, 'rgba(255,233,163,.8)'); g.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, cs * .9, 0, 6.29); ctx.fill();
    text('🗝️', cx, cy, cs * .6, '#fff', 'center', 400);
  }

  // exit portal + flag
  rr(ex - cs * .34, ey - cs * .4, cs * .68, cs * .8, cs * .3);
  const eg = ctx.createLinearGradient(ex, ey - cs * .4, ex, ey + cs * .4);
  eg.addColorStop(0, '#a7f7dc'); eg.addColorStop(1, '#1fae86');
  ctx.fillStyle = eg; ctx.fill(); ctx.strokeStyle = '#eafff6'; ctx.lineWidth = 2; ctx.stroke();
  text(cfg.key && !hasKey ? '🔒' : '⚑', ex, ey + 1, cs * .44, '#06392b', 'center', 800);
  text('EXIT', ex, ey - cs * .62, Math.max(11, cs * .3), '#8ff5cf', 'center', 800);

  // walls: faint silhouettes in fog, glowing stone where explored
  ctx.lineCap = 'round';
  const drawWalls = (onlySeen, style, width) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
    for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
      const seen = !!explored[y * maze.cols + x];
      if (seen !== onlySeen) continue;
      const w = maze.cells[y * maze.cols + x];
      const px = ox + x * cs, py = oy + y * cs;
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cs, py); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cs); }
      if (x === maze.cols - 1 && (w & 2)) { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs); }
      if (y === maze.rows - 1 && (w & 4)) { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs, py + cs); }
    }
    ctx.stroke();
  };
  drawWalls(false, 'rgba(90,120,190,.20)', Math.max(3, cs * .13));
  ctx.shadowColor = 'rgba(64,200,255,.45)'; ctx.shadowBlur = 7;
  drawWalls(true, '#3d6ea8', Math.max(4, cs * .19));
  ctx.shadowBlur = 0;
  drawWalls(true, 'rgba(190,230,255,.55)', Math.max(1.6, cs * .06));

  // lantern glow + player
  const px = ox + (player.px + .5) * cs, py = oy + (player.py + .5) * cs;
  const glow = ctx.createRadialGradient(px, py, 4, px, py, cs * (cfg.sight + .4));
  glow.addColorStop(0, 'rgba(255,196,96,.42)'); glow.addColorStop(.55, 'rgba(255,160,60,.14)'); glow.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px, py, cs * (cfg.sight + .4), 0, 6.29); ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(px, py + cs * .34, cs * .3, cs * .11, 0, 0, 6.29); ctx.fill();
  const bob = pathQueue.length ? Math.sin(elapsed * 14) * cs * .04 : Math.sin(elapsed * 2.2) * cs * .02;
  // cloak
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.arc(px, py + bob, cs * .33, Math.PI * .95, Math.PI * 2.05); ctx.lineTo(px + cs * .3, py + cs * .36 + bob); ctx.lineTo(px - cs * .3, py + cs * .36 + bob); ctx.closePath(); ctx.fill();
  // hood + face
  ctx.fillStyle = '#c73e1d'; ctx.beginPath(); ctx.arc(px, py - cs * .1 + bob, cs * .27, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd9b3'; ctx.beginPath(); ctx.arc(px + player.face * cs * .05, py - cs * .07 + bob, cs * .19, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#33241a';
  ctx.beginPath(); ctx.arc(px + player.face * cs * .12, py - cs * .09 + bob, cs * .035, 0, 6.29); ctx.fill();
  // held lantern
  const lx = px + player.face * cs * .42, ly = py + cs * .14 + bob;
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, cs * .55);
  lg.addColorStop(0, 'rgba(255,220,140,.95)'); lg.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly, cs * .55, 0, 6.29); ctx.fill();
  text('🏮', lx, ly, cs * .4, '#fff', 'center', 400);

  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.colour; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (messageT > 0 && message) {
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(message).width + 44;
    rr(PANEL.x + (PANEL.w - w) / 2, PANEL.y + PANEL.h - 58, w, 40, 20);
    ctx.fillStyle = 'rgba(8,14,32,.88)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,110,.5)'; ctx.stroke();
    text(message, PANEL.x + PANEL.w / 2, PANEL.y + PANEL.h - 37, 17, '#ffe3ae', 'center', 700);
  }
}

function drawSidebar() {
  const cfg = LEVELS[levelIndex];
  const sg = ctx.createLinearGradient(SIDE.x, SIDE.y, SIDE.x, SIDE.y + SIDE.h);
  sg.addColorStop(0, '#131e3d'); sg.addColorStop(1, '#0b1329');
  rr(SIDE.x, SIDE.y, SIDE.w, SIDE.h, 20); ctx.fillStyle = sg; ctx.fill();
  ctx.strokeStyle = 'rgba(150,180,255,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
  const x = SIDE.x + 22, w = SIDE.w - 44;
  text('EXPEDITION LOG', x, SIDE.y + 34, 14, '#8fa8d8', 'left', 800);
  text(cfg.name, x, SIDE.y + 62, 24, '#ffffff', 'left', 800);

  const stats = [
    ['⏱  Time', fmtTime(timer)], ['👣  Steps', String(steps)],
    ['🏮  Lanterns', `${gotLanterns} / ${cfg.lanterns}`], ['🪙  Coins', `${gotCoins} / ${cfg.coins}`],
    ['⭐  Score', String(score)], ['🏆  Best', best[levelIndex] ? fmtTime(best[levelIndex]) : '—'],
  ];
  if (cfg.key) stats.push(['🗝️  Brass key', hasKey ? 'Found ✓' : 'Not yet']);
  let y = SIDE.y + 92;
  stats.forEach(([label, value], i) => {
    const cx = x + (i % 2) * (w / 2 + 4), cw = w / 2 - 4;
    rr(cx, y + Math.floor(i / 2) * 62, cw, 54, 12);
    ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,255,.16)'; ctx.stroke();
    text(label, cx + 12, y + Math.floor(i / 2) * 62 + 16, 13, '#9fb4dd', 'left', 650);
    text(value, cx + 12, y + Math.floor(i / 2) * 62 + 38, 20, '#ffe9bd', 'left', 800);
  });
  y += Math.ceil(stats.length / 2) * 62 + 6;

  if (cfg.oil) {
    text('🛢  Lantern oil', x, y + 8, 14, '#ffb59d', 'left', 700);
    rr(x, y + 20, w, 14, 7); ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
    const frac = Math.max(0, Math.min(1, oil / cfg.oil));
    rr(x, y + 20, Math.max(14, w * frac), 14, 7);
    ctx.fillStyle = frac < .25 ? '#ff5a47' : '#ffb042'; ctx.fill();
    text(`${Math.ceil(oil)}s`, x + w, y + 8, 14, '#ffd9c9', 'right', 750);
    y += 46;
  }

  // minimap — fills in as you explore
  text('🗺  MAP — fills in as you explore', x, y + 10, 13.5, '#8fa8d8', 'left', 800);
  const mapY = y + 24, mapH = 178;
  rr(x - 4, mapY - 4, w + 8, mapH + 8, 14); ctx.fillStyle = '#070d1f'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,.35)'; ctx.stroke();
  const mcs = Math.min(w / maze.cols, mapH / maze.rows);
  const mox = x + (w - mcs * maze.cols) / 2, moy = mapY + (mapH - mcs * maze.rows) / 2;
  for (let cy = 0; cy < maze.rows; cy++) for (let cx = 0; cx < maze.cols; cx++) {
    if (!explored[cy * maze.cols + cx]) continue;
    ctx.fillStyle = (cx + cy) % 2 ? '#2c4a7d' : '#33578f';
    ctx.fillRect(mox + cx * mcs, moy + cy * mcs, mcs + .6, mcs + .6);
  }
  ctx.strokeStyle = 'rgba(190,225,255,.75)'; ctx.lineWidth = Math.max(1, mcs * .16); ctx.beginPath();
  for (let cy = 0; cy < maze.rows; cy++) for (let cx = 0; cx < maze.cols; cx++) {
    if (!explored[cy * maze.cols + cx]) continue;
    const wl = maze.cells[cy * maze.cols + cx], px = mox + cx * mcs, py = moy + cy * mcs;
    if (wl & 1) { ctx.moveTo(px, py); ctx.lineTo(px + mcs, py); }
    if (wl & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + mcs); }
    if (cx === maze.cols - 1 && (wl & 2)) { ctx.moveTo(px + mcs, py); ctx.lineTo(px + mcs, py + mcs); }
    if (cy === maze.rows - 1 && (wl & 4)) { ctx.moveTo(px, py + mcs); ctx.lineTo(px + mcs, py + mcs); }
  }
  ctx.stroke();
  for (const it of items) if (!it.taken && explored[it.y * maze.cols + it.x]) {
    ctx.fillStyle = it.kind === 'coin' ? '#ffd166' : '#ff9a2e';
    ctx.beginPath(); ctx.arc(mox + (it.x + .5) * mcs, moy + (it.y + .5) * mcs, Math.max(2, mcs * .2), 0, 6.29); ctx.fill();
  }
  if (keyItem && !keyItem.taken && explored[keyItem.y * maze.cols + keyItem.x]) text('🗝️', mox + (keyItem.x + .5) * mcs, moy + (keyItem.y + .5) * mcs, 13, '#fff', 'center', 400);
  // exit beacon on minimap (always shown)
  const exx = mox + (exit.x + .5) * mcs, eyy = moy + (exit.y + .5) * mcs;
  ctx.fillStyle = `rgba(123,241,200,${.35 + .25 * Math.sin(elapsed * 3.4)})`;
  ctx.beginPath(); ctx.arc(exx, eyy, Math.max(7, mcs * .8), 0, 6.29); ctx.fill();
  text('⚑', exx, eyy, 15, '#7bf1c8', 'center', 800);
  ctx.fillStyle = '#ffcf7a'; ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(mox + (player.px + .5) * mcs, moy + (player.py + .5) * mcs, Math.max(3.5, mcs * .32), 0, 6.29); ctx.fill(); ctx.stroke();

  const hy = mapY + mapH + 26;
  text('WASD / arrows · click a cell to walk', x, hy, 13, '#c7d6f5', 'left', 600);
  text('P pause   ·   R restart   ·   M mute', x, hy + 22, 13, '#c7d6f5', 'left', 600);
  const by = SIDE.y + SIDE.h - 62;
  button(x, by, (w - 10) / 2, 44, state === 'paused' ? '▶ Resume' : '⏸ Pause', 'pause');
  button(x + (w + 10) / 2, by, (w - 10) / 2, 44, '↻ Restart', 'restart');
}

function overlayPanel(w, h) {
  ctx.fillStyle = 'rgba(4,8,20,.62)'; ctx.fillRect(0, 0, W, H);
  const x = (W - w) / 2, y = (H - h) / 2;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(24,36,70,.97)'); g.addColorStop(1, 'rgba(11,18,40,.97)');
  rr(x, y, w, h, 26); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,.55)'; ctx.lineWidth = 2; ctx.stroke();
  return { x, y };
}

function drawTitle() {
  const { x, y } = overlayPanel(760, 600);
  const cx = W / 2;
  text('🏮', cx, y + 74, 62, '#fff', 'center', 400);
  text('LANTERN MAZE', cx, y + 140, 58, '#ffe3ae', 'center', 850);
  text('E X P E D I T I O N', cx, y + 186, 26, '#8ff5cf', 'center', 800);
  text('Your lantern reveals only a few steps ahead. Chart the dark,', cx, y + 228, 17, '#c7d6f5', 'center', 550);
  text('gather lanterns and coins, find the key, and reach the glowing gate.', cx, y + 253, 17, '#c7d6f5', 'center', 550);
  LEVELS.forEach((cfg, i) => {
    const bx = x + 56 + i * 224, by = y + 292;
    const hot = hoverBtn === `level${i}`;
    rr(bx, by, 204, 132, 18);
    const g = ctx.createLinearGradient(bx, by, bx, by + 132);
    g.addColorStop(0, hot ? '#3a2c14' : '#26355e'); g.addColorStop(1, hot ? '#5a3d12' : '#16224a');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = hot ? '#ffc65c' : 'rgba(150,180,255,.4)'; ctx.lineWidth = hot ? 2.5 : 1.5; ctx.stroke();
    text(['🌱', '🌫️', '🔥'][i], bx + 102, by + 36, 34, '#fff', 'center', 400);
    text(cfg.name, bx + 102, by + 74, 19, '#ffffff', 'center', 800);
    text(cfg.tag, bx + 102, by + 100, 13, '#aebfe6', 'center', 600);
    text(best[i] ? `Best ${fmtTime(best[i])}` : 'Not cleared yet', bx + 102, by + 119, 12.5, '#ffd98a', 'center', 650);
    buttons.push({ x: bx, y: by, w: 204, h: 132, action: `level${i}` });
  });
  text('⌨  WASD / arrow keys to move   ·   🖱  click any reachable cell to auto-walk', cx, y + 466, 15.5, '#e8efff', 'center', 650);
  text('P pause  ·  R restart  ·  M mute        The map fills in as you explore — watch for the ⚑ gate.', cx, y + 494, 14.5, '#9fb4dd', 'center', 550);
  button(cx - 150, y + 520, 300, 54, '▶  Start Expedition', 'start', { primary: true, size: 19 });
}

function drawEnd() {
  const wonGame = state === 'won';
  const { x, y } = overlayPanel(620, 520);
  const cx = W / 2;
  text(wonGame ? '🎉' : '🕯️', cx, y + 72, 58, '#fff', 'center', 400);
  text(wonGame ? 'You reached the gate!' : 'The lantern went out…', cx, y + 132, 38, wonGame ? '#ffe3ae' : '#ffb59d', 'center', 850);
  if (wonGame) {
    const s = stars();
    text('★'.repeat(s) + '☆'.repeat(3 - s), cx, y + 178, 44, '#ffd166', 'center', 800);
  } else {
    text('Gather lanterns to refill your oil, and try the route again.', cx, y + 178, 16, '#c7d6f5', 'center', 550);
  }
  const rows = [
    ['⏱  Time', fmtTime(timer)], ['👣  Steps', String(steps)],
    ['🏮  Lanterns', `${gotLanterns} / ${LEVELS[levelIndex].lanterns}`],
    ['🪙  Coins', `${gotCoins} / ${LEVELS[levelIndex].coins}`],
    ['🗺  Explored', `${exploredPct()}%`], ['⭐  Score', String(score)],
  ];
  rows.forEach(([label, value], i) => {
    const rx = x + 70 + (i % 2) * 252, ry = y + 222 + Math.floor(i / 2) * 66;
    rr(rx, ry, 228, 56, 13); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,255,.2)'; ctx.stroke();
    text(label, rx + 16, ry + 28, 15, '#9fb4dd', 'left', 650);
    text(value, rx + 212, ry + 28, 21, '#ffe9bd', 'right', 800);
  });
  const by = y + 440;
  if (wonGame && levelIndex < 2) button(cx - 320, by, 200, 54, 'Next Level ▶', 'next', { primary: true });
  else if (wonGame) button(cx - 320, by, 200, 54, '🏆 Play Again', 'level0', { primary: true });
  else button(cx - 320, by, 200, 54, '↻ Try Again', 'restart', { primary: true });
  button(cx - 100, by, 200, 54, '↻ Replay', 'restart');
  button(cx + 120, by, 200, 54, '☰ Menu', 'menu');
}

function drawPaused() {
  const { y } = overlayPanel(460, 330);
  const cx = W / 2;
  text('⏸', cx, y + 66, 48, '#fff', 'center', 400);
  text('Paused', cx, y + 122, 38, '#ffe3ae', 'center', 850);
  text('The dark can wait a moment.', cx, y + 158, 16, '#c7d6f5', 'center', 550);
  button(cx - 190, y + 196, 180, 52, '▶ Resume', 'pause', { primary: true });
  button(cx + 10, y + 196, 180, 52, '☰ Menu', 'menu');
  button(cx - 90, y + 262, 180, 48, '↻ Restart', 'restart');
}

function draw() {
  buttons = [];
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1330'); bg.addColorStop(1, '#060a18');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // drifting fireflies
  for (let i = 0; i < 42; i++) {
    const fx = (i * 173 + Math.sin(elapsed * .4 + i) * 26) % W;
    const fy = (i * 97 + Math.cos(elapsed * .3 + i * 1.7) * 20) % H;
    ctx.fillStyle = `rgba(255,205,120,${.12 + .1 * Math.sin(elapsed * 2 + i * 2.3)})`;
    ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, 6.29); ctx.fill();
  }
  drawMaze();
  drawSidebar();
  if (state === 'title') drawTitle();
  else if (state === 'won' || state === 'lost') drawEnd();
  else if (state === 'paused') drawPaused();
}

function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// ---------- input ----------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function doAction(action) {
  sfx.click();
  if (action.startsWith('level')) startLevel(Number(action.slice(5)));
  else if (action === 'start') startLevel(0);
  else if (action === 'next') startLevel(Math.min(2, levelIndex + 1));
  else if (action === 'restart') startLevel(levelIndex);
  else if (action === 'menu') { state = 'title'; }
  else if (action === 'pause') { if (state === 'playing') state = 'paused'; else if (state === 'paused') state = 'playing'; }
}
canvas.addEventListener('pointermove', e => {
  const p = canvasPos(e);
  const hit = buttons.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  hoverBtn = hit ? hit.action : null;
  canvas.style.cursor = hit || state === 'playing' ? 'pointer' : 'default';
});
canvas.addEventListener('pointerdown', e => {
  const p = canvasPos(e);
  const hit = [...buttons].reverse().find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) { doAction(hit.action); return; }
  if (state !== 'playing') return;
  const { cs, ox, oy } = mazeOrigin();
  const cx = Math.floor((p.x - ox) / cs), cy = Math.floor((p.y - oy) / cs);
  if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return;
  const from = pathQueue.length ? pathQueue[pathQueue.length - 1] : [player.x, player.y];
  const path = findPath(maze, from[0], from[1], cx, cy);
  if (path && path.length) { pathQueue = pathQueue.concat(path); say(`Walking to (${cx + 1}, ${cy + 1})…`); }
});
const KEYMAP = {
  ArrowUp: DIRS[0], KeyW: DIRS[0], ArrowRight: DIRS[1], KeyD: DIRS[1],
  ArrowDown: DIRS[2], KeyS: DIRS[2], ArrowLeft: DIRS[3], KeyA: DIRS[3],
};
window.addEventListener('keydown', e => {
  if (KEYMAP[e.code]) { e.preventDefault(); tryStep(KEYMAP[e.code]); }
  else if (e.code === 'KeyP' || e.code === 'Escape') doAction('pause');
  else if (e.code === 'KeyR' && state !== 'title') startLevel(levelIndex);
  else if (e.code === 'KeyM') { setMuted(!isMuted()); say(isMuted() ? 'Sound off' : 'Sound on'); }
  else if (e.code === 'Enter' && state === 'title') startLevel(0);
  else if (e.code === 'Enter' && state === 'won') doAction(levelIndex < 2 ? 'next' : 'level0');
});

function fit() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fit);
fit();

// ---------- deterministic screenshot states ----------
function preWalk(fraction) {
  const path = findPath(maze, player.x, player.y, exit.x, exit.y) || [];
  const n = Math.floor(path.length * fraction);
  for (let i = 0; i < n; i++) {
    const [x, y] = path[i];
    player.x = x; player.y = y; player.px = x; player.py = y;
    reveal(x, y);
    for (const it of items) if (!it.taken && Math.abs(it.x - x) + Math.abs(it.y - y) <= 1) {
      it.taken = true;
      if (it.kind === 'coin') { gotCoins++; score += 50; } else { gotLanterns++; score += 120; }
    }
  }
  if (keyItem && fraction > 0.55) { /* leave the key visible in mid shots */ }
  steps = n + Math.floor(n * 0.35);
  timer = 26 + n * 1.7;
  if (oil > 0) oil = Math.max(42, oil - timer * 0.55);
  pathQueue = [];
}
if (shot === 'cover') { startLevel(1, seedBase + 11); preWalk(0.42); state = 'title'; }
else if (shot === 'play') { startLevel(1, seedBase + 11); preWalk(0.46); say('Brass key ahead — follow the lantern light'); state = 'playing'; }
else if (shot === 'map') { startLevel(2, seedBase + 23); preWalk(0.74); say('Deep in the maze — the gate beacon glows north-east'); state = 'playing'; }
else if (shot === 'end') {
  startLevel(1, seedBase + 11); preWalk(0.97);
  player.x = exit.x; player.y = exit.y; player.px = exit.x; player.py = exit.y;
  reveal(exit.x, exit.y); hasKey = true; if (keyItem) keyItem.taken = true;
  gotLanterns = Math.max(gotLanterns, 4); gotCoins = Math.max(gotCoins, 8);
  timer = 88; steps = 121; score = 1240; state = 'won';
} else {
  startLevel(1, seedBase + 11); preWalk(0.3); state = 'title';
}
requestAnimationFrame(frame);
