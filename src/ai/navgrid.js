import { segmentBlocked } from '../world/collision.js';

/**
 * A small walkability grid with breadth-first paths, for arenas dense enough
 * that walking straight at someone means walking into a wall. Pure.
 */
export class NavGrid {
  constructor(colliders, center, half, cell = 1.4, radius = 0.55) {
    this.cell = cell;
    this.solid = colliders.filter((c) => c.top > 0.55 && c.bottom < 1.7);
    this.n = Math.ceil((half * 2) / cell);
    this.x0 = center.x - half; this.z0 = center.z - half;
    this.blocked = new Uint8Array(this.n * this.n);
    for (const c of colliders) {
      if (c.top <= 0.55 || c.bottom >= 1.7) continue;          // steppable, or a roof overhead
      const [i0, j0] = this._at(c.x - c.hw - radius, c.z - c.hd - radius, Math.ceil);
      const [i1, j1] = this._at(c.x + c.hw + radius, c.z + c.hd + radius, Math.floor);
      for (let j = Math.max(0, j0); j <= Math.min(this.n - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(this.n - 1, i1); i++) this.blocked[j * this.n + i] = 1;
      }
    }
    this._from = new Int32Array(this.n * this.n);
    this._queue = new Int32Array(this.n * this.n);
  }
  _at(x, z, round = Math.round) { return [round((x - this.x0) / this.cell - 0.5), round((z - this.z0) / this.cell - 0.5)]; }
  _free(i, j) { return i >= 0 && j >= 0 && i < this.n && j < this.n && !this.blocked[j * this.n + i]; }
  _pos(k) { return { x: this.x0 + ((k % this.n) + 0.5) * this.cell, z: this.z0 + (Math.floor(k / this.n) + 0.5) * this.cell }; }
  /** Nearest walkable cell to a point, or -1. */
  _near(x, z) {
    const [i, j] = this._at(x, z);
    for (let r = 0; r < 5; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !this._free(i + di, j + dj)) continue;
        // on this side of the wall: the nearest free cell may be through it
        const k = (j + dj) * this.n + i + di, q = this._pos(k);
        if (!segmentBlocked(x, z, 1, q.x, q.z, 1, this.solid)) return k;
      }
    }
    return -1;
  }
  /** Is the straight walk between two cells clear? */
  _line(a, b) {
    const p = this._pos(a), q = this._pos(b), d = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s < n; s++) {
      const [i, j] = this._at(p.x + ((q.x - p.x) * s) / n, p.z + ((q.z - p.z) * s) / n);
      if (!this._free(i, j)) return false;
    }
    return true;
  }
  /** Waypoints from `a` to `b` with the corners pulled tight; null if unreachable. */
  path(a, b) {
    const start = this._near(a.x, a.z), goal = this._near(b.x, b.z), n = this.n;
    if (start < 0 || goal < 0) return null;
    const from = this._from.fill(-1), q = this._queue;
    let head = 0, tail = 0;
    q[tail++] = start; from[start] = start;
    while (head < tail && from[goal] < 0) {
      const k = q[head++], i = k % n, j = (k - i) / n;
      for (const [di, dj] of DIRS) {
        if (!this._free(i + di, j + dj)) continue;
        if (di && dj && !(this._free(i + di, j) && this._free(i, j + dj))) continue;   // no cutting corners
        const m = k + di + dj * n;
        if (from[m] < 0) { from[m] = k; q[tail++] = m; }
      }
    }
    if (from[goal] < 0) return null;
    const cells = [goal];
    while (cells[cells.length - 1] !== start) cells.push(from[cells[cells.length - 1]]);
    cells.reverse();
    const out = [];
    for (let i = 0; i < cells.length - 1;) {
      let k = cells.length - 1;
      while (k > i + 1 && !this._line(cells[i], cells[k])) k--;
      out.push(this._pos(cells[k]));
      i = k;
    }
    return out;
  }
}
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
