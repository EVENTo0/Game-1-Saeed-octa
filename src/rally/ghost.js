// Local, course-specific replay. Driving time positions the car. Gate splits
// include the penalty, just like the scored time in the results screen.
function routeKey(c) {
  return [c.id, c.gap, c.width, c.min, ...c.targets].join('/');
}

export class Recorder {
  constructor(course) {
    this.run = { v: 1, route: routeKey(course), points: [[0, 0, 0]], splits: [] };
  }

  capture(r, event) {
    const { points, splits } = this.run;
    if (event) splits.push(event.total);
    const ms = Math.round(1000 * r.time);
    if (points.length >= 1200) return;
    if (ms - points.at(-1)[0] >= 100 || r.done) {
      const point = [ms, Math.round(r.distance * 100), Math.round(r.offset * 100) || 0];
      if (points.at(-1)[0] === ms) points.pop();
      points.push(point);
    }
  }

  finish(r) {
    return r.qualified && validRun(this.run, r.course, r.total) ? this.run : null;
  }
}

export function validRun(run, c, total) {
  if (run?.v !== 1 || run.route !== routeKey(c) || !Number.isFinite(total)) return false;
  const { points, splits } = run;
  if (!Array.isArray(points) || points.length < 2 || points.length > 1200 ||
      !Array.isArray(splits) || splits.length !== c.targets.length) return false;
  let ms = -1, cm = -1;
  const end = c.gap * c.targets.length * 100;
  for (const p of points) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isSafeInteger)) return false;
    const [t, d, x] = p;
    if (ms === -1 && (t || d || x)) return false;
    if (t <= ms || t > 120000 || d < cm || d > end || Math.abs(x) > 640) return false;
    ms = t;
    cm = d;
  }
  const penalty = total - ms / 1000;
  const misses = Math.round(penalty / 2);
  return cm === end && Math.abs(penalty - misses * 2) < .001 &&
    misses >= 0 && misses <= c.targets.length - c.min &&
    splits.at(-1) === total && splits.every((s, i) =>
      Number.isFinite(s) && s - (splits[i - 1] || 0) >= c.gap / 39);
}

export function loadGhost(storage, course, best) {
  try {
    const raw = storage?.getItem('octafall.rally.v1.' + course.id);
    if (!raw || raw.length > 65536) return null;
    const record = JSON.parse(raw);
    if (record.version === 1 && record.time === best && validRun(record.ghost, course, best))
      return record.ghost;
  } catch { /* Optional storage, including in private mode. */ }
  return null;
}

export function positionAt(run, seconds) {
  if (!run || seconds < 0 || !Number.isFinite(seconds)) return null;
  const points = run.points, ms = seconds * 1000;
  let a = 0, b = points.length - 1;
  if (ms > points[b][0]) return null;
  while (b - a > 1) {
    const mid = (a + b) >> 1;
    if (points[mid][0] <= ms) a = mid;
    else b = mid;
  }
  const p = points[a], q = points[b], f = (ms - p[0]) / (q[0] - p[0]);
  return {
    distance: (p[1] + (q[1] - p[1]) * f) / 100,
    offset: (p[2] + (q[2] - p[2]) * f) / 100,
    vx: (q[2] - p[2]) * 10 / (q[0] - p[0]),
  };
}
