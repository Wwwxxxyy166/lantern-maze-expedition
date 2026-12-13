// Seeded maze generation and pathfinding for Lantern Maze Expedition.
// Cells store a wall bitmask: 1=N, 2=E, 4=S, 8=W.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: 'up' },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: 'right' },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: 'down' },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: 'left' },
];

export function generateMaze(cols, rows, seed) {
  const rng = makeRng(seed);
  const cells = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [[0, rows - 1]];
  visited[(rows - 1) * cols] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(d => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny * cols + nx];
    });
    if (!options.length) { stack.pop(); continue; }
    const d = options[Math.floor(rng() * options.length)];
    const nx = x + d.dx, ny = y + d.dy;
    cells[y * cols + x] &= ~d.bit;
    cells[ny * cols + nx] &= ~d.opp;
    visited[ny * cols + nx] = 1;
    stack.push([nx, ny]);
  }
  // Braid a few loops so routes feel like an expedition, not one forced corridor.
  const loops = Math.floor(cols * rows * 0.045);
  for (let i = 0; i < loops; i++) {
    const x = Math.floor(rng() * cols), y = Math.floor(rng() * rows);
    const d = DIRS[Math.floor(rng() * 4)];
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    cells[y * cols + x] &= ~d.bit;
    cells[ny * cols + nx] &= ~d.opp;
  }
  return { cols, rows, cells, rng };
}

export function canMove(maze, x, y, dir) {
  return (maze.cells[y * maze.cols + x] & dir.bit) === 0;
}

// Breadth-first shortest path; returns list of [x,y] excluding the start.
export function findPath(maze, sx, sy, tx, ty) {
  const { cols, rows } = maze;
  if (sx === tx && sy === ty) return [];
  const prev = new Int32Array(cols * rows).fill(-2);
  prev[sy * cols + sx] = -1;
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    if (x === tx && y === ty) break;
    for (const d of DIRS) {
      if (!canMove(maze, x, y, d)) continue;
      const nx = x + d.dx, ny = y + d.dy;
      if (prev[ny * cols + nx] !== -2) continue;
      prev[ny * cols + nx] = y * cols + x;
      queue.push([nx, ny]);
    }
  }
  if (prev[ty * cols + tx] === -2) return null;
  const path = [];
  let cur = ty * cols + tx;
  while (cur !== -1) { path.push([cur % cols, Math.floor(cur / cols)]); cur = prev[cur]; }
  path.reverse();
  return path.slice(1);
}

export function distances(maze, sx, sy) {
  const { cols, rows } = maze;
  const dist = new Int32Array(cols * rows).fill(-1);
  dist[sy * cols + sx] = 0;
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const d of DIRS) {
      if (!canMove(maze, x, y, d)) continue;
      const nx = x + d.dx, ny = y + d.dy;
      if (dist[ny * cols + nx] !== -1) continue;
      dist[ny * cols + nx] = dist[y * cols + x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}
