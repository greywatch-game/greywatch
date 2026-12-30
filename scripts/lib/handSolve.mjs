/**
 * handSolve.mjs — closes a HAND on a thing: brings the palm up against it, then
 * bends each finger joint by joint until the glove touches, and lays the thumb.
 *
 * `fit-hands.mjs` runs it over every weapon and commits what it answers
 * (`src/entities/handFits.ts`); the game only reads the answer.
 *
 * How: the held thing is its own triangles, in metres, in a grid (`Field`)
 * asked one question: how far is the nearest surface, and which side of it is
 * this. A palm comes in from outside along the way it faces, a finger closes
 * from open, and each moves by no more than the distance it is clear by
 * (conservative advancement), which cannot step through a surface however
 * thin. A finger closes from several half-bent starts
 * and keeps the one whose bones lie nearest the thing; the thumb, which has two
 * more ways to turn at its root, is searched for and then refined.
 *
 * Everything is worked in the RIGHT hand's own frame, a left one's in a mirror.
 */

const { hypot, sqrt, min, max, abs, floor } = Math;

/** Squared distance from (px, py, pz) to triangle `t` of `a` (nine floats each): Ericson's regions. */
function toTriangle(a, t, px, py, pz) {
  const ax = a[t], ay = a[t + 1], az = a[t + 2];
  const abx = a[t + 3] - ax, aby = a[t + 4] - ay, abz = a[t + 5] - az;
  const acx = a[t + 6] - ax, acy = a[t + 7] - ay, acz = a[t + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const at = (v, w) => {
    const x = apx - abx * v - acx * w, y = apy - aby * v - acy * w, z = apz - abz * v - acz * w;
    return x * x + y * y + z * z;
  };
  if (d1 <= 0 && d2 <= 0) return at(0, 0);
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return at(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
  const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return at(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return at(1 - w, w);
  }
  const k = 1 / (va + vb + vc);
  return at(vb * k, vc * k);
}

/** How far beyond this a surface is not asked about: a clearance past it is only "clear". */
const REACH = 0.03;
const BIN = 0.006;
/** The lattice distances are kept on, and how near a surface one is worked out afresh instead. */
const STEP = 0.003;
const NEAR = 0.008;

/**
 * The thing held, as triangles in metres, asked how far its surface is. Away
 * from it the answer is read between points of a lattice, each worked out the
 * first time it is asked; near it, off the triangles.
 */
export class Field {
  constructor(triangles) {
    this.t = triangles;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < triangles.length; i++) {
      lo[i % 3] = min(lo[i % 3], triangles[i]);
      hi[i % 3] = max(hi[i % 3], triangles[i]);
    }
    this.lo = lo.map((v) => v - REACH - BIN);
    const size = hi.map((v, i) => v + REACH + BIN - this.lo[i]);
    this.n = size.map((v) => Math.ceil(v / BIN) + 1);
    this.g = size.map((v) => Math.ceil(v / STEP) + 2);
    this.kept = new Float32Array(this.g[0] * this.g[1] * this.g[2]).fill(9);
    // The bins' lists, end to end.
    const [nx, ny, nz] = this.n;
    const count = new Int32Array(nx * ny * nz + 1);
    const spans = [];
    for (let t = 0; t < triangles.length; t += 9) {
      const s = [];
      for (let k = 0; k < 3; k++) {
        const v = [triangles[t + k], triangles[t + 3 + k], triangles[t + 6 + k]];
        s.push(floor((min(...v) - this.lo[k]) / BIN), floor((max(...v) - this.lo[k]) / BIN));
      }
      spans.push(s);
      this.each(s, (key) => count[key + 1]++);
    }
    for (let i = 0; i < nx * ny * nz; i++) count[i + 1] += count[i];
    this.first = count;
    const at = count.slice();
    this.list = new Int32Array(count[nx * ny * nz]);
    spans.forEach((s, i) => this.each(s, (key) => (this.list[at[key]++] = i * 9)));
    this.seen = new Int32Array(triangles.length / 9);
    this.stamp = 0;
  }

  each([x0, x1, y0, y1, z0, z1], f) {
    const [nx, ny] = this.n;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x + nx * (y + ny * z));
  }

  /** Metres to the nearest surface off the triangles, nothing further than `r` looked for. */
  exact(x, y, z, r) {
    const [nx, ny, nz] = this.n;
    const X = (x - this.lo[0]) / BIN, Y = (y - this.lo[1]) / BIN, Z = (z - this.lo[2]) / BIN;
    let best = r * r;
    const stamp = ++this.stamp;
    const cx = floor(X), cy = floor(Y), cz = floor(Z);
    const rings = Math.ceil(r / BIN);
    for (let q = 0; q <= rings; q++) {
      if (q > 1 && ((q - 1) * BIN) ** 2 > best) break;
      for (let c = max(0, cz - q); c <= min(nz - 1, cz + q); c++) {
        const oc = abs(c - cz) === q;
        for (let b = max(0, cy - q); b <= min(ny - 1, cy + q); b++) {
          const whole = oc || abs(b - cy) === q;
          for (let a = cx - q; a <= cx + q; a += whole || q === 0 ? 1 : 2 * q) {
            if (a < 0 || a >= nx) continue;
            const key = a + nx * (b + ny * c);
            for (let i = this.first[key]; i < this.first[key + 1]; i++) {
              const t = this.list[i];
              if (this.seen[t / 9] === stamp) continue;
              this.seen[t / 9] = stamp;
              const d = toTriangle(this.t, t, x, y, z);
              if (d < best) best = d;
            }
          }
        }
      }
    }
    return sqrt(best);
  }

  /**
   * Whether a point is inside the thing, which is many closed shapes run
   * together: a line out of it along `axis` leaves more of them than it enters.
   */
  within(p, axis) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    // Off the lattice, so no line runs down an edge the models are full of.
    const pu = p[u] + 1.37e-6, pv = p[v] + 2.11e-6;
    const c = [0, 0, 0];
    c[u] = floor((pu - this.lo[u]) / BIN);
    c[v] = floor((pv - this.lo[v]) / BIN);
    if (c[u] < 0 || c[v] < 0 || c[u] >= this.n[u] || c[v] >= this.n[v]) return false;
    const stamp = ++this.stamp;
    let sum = 0;
    for (c[axis] = max(0, floor((p[axis] - this.lo[axis]) / BIN)); c[axis] < this.n[axis]; c[axis]++) {
      const key = c[0] + this.n[0] * (c[1] + this.n[1] * c[2]);
      for (let i = this.first[key]; i < this.first[key + 1]; i++) {
        const t = this.list[i];
        if (this.seen[t / 9] === stamp) continue;
        this.seen[t / 9] = stamp;
        const a = this.t;
        const au = a[t + u] - pu, av = a[t + v] - pv;
        const bu = a[t + 3 + u] - pu, bv = a[t + 3 + v] - pv;
        const cu = a[t + 6 + u] - pu, cv = a[t + 6 + v] - pv;
        const w0 = bu * cv - bv * cu, w1 = cu * av - cv * au, w2 = au * bv - av * bu;
        if (!((w0 > 0 && w1 > 0 && w2 > 0) || (w0 < 0 && w1 < 0 && w2 < 0))) continue;
        const all = w0 + w1 + w2;
        const at = (w0 * a[t + axis] + w1 * a[t + 3 + axis] + w2 * a[t + 6 + axis]) / all;
        if (at > p[axis]) sum += all > 0 ? 1 : -1;
      }
    }
    // Either way round: every model is wound one way, whichever it is.
    return sum !== 0;
  }

  /** `d`, negative inside. Two lines of three decide, since a hand's skin is open at the wrist. */
  signed(d, x, y, z) {
    const p = [x, y, z];
    const a = this.within(p, 0), b = this.within(p, 1);
    return (a === b ? a : this.within(p, 2)) ? -d : d;
  }

  node(i, j, k) {
    const at = i + this.g[0] * (j + this.g[1] * k);
    if (this.kept[at] === 9) {
      const [x, y, z] = [this.lo[0] + i * STEP, this.lo[1] + j * STEP, this.lo[2] + k * STEP];
      this.kept[at] = this.signed(this.exact(x, y, z, REACH), x, y, z);
    }
    return this.kept[at];
  }

  /** Metres to the nearest surface, negative inside, or `REACH` for anything further. */
  gap(x, y, z) {
    const X = (x - this.lo[0]) / STEP, Y = (y - this.lo[1]) / STEP, Z = (z - this.lo[2]) / STEP;
    if (X < 0 || Y < 0 || Z < 0 || X >= this.g[0] - 1 || Y >= this.g[1] - 1 || Z >= this.g[2] - 1) return REACH;
    const i = floor(X), j = floor(Y), k = floor(Z);
    const u = X - i, v = Y - j, w = Z - k;
    let d = 0, least = 9, most = -9;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, e = c >> 2;
      const n = this.node(i + a, j + b, k + e);
      least = min(least, n);
      most = max(most, n);
      d += n * (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w);
    }
    if (least > NEAR || most < -NEAR) return d;
    const near = this.exact(x, y, z, max(abs(least), abs(most)) + STEP);
    // Between two corners that agree, and further from the skin than a cell, there is no asking.
    if (least > 0 && near > STEP * 0.2) return near;
    if (most < 0 && near > STEP * 0.2) return -near;
    return this.signed(near, x, y, z);
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = hypot(...a); return a.map((v) => v / l); };
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

/** The hand's own axes for a hold, turned by `turn` about the thing's axis: `[x, y, z]`. */
export function axesOf(hold, turn = 0) {
  const a = unit(hold.along);
  const d0 = unit(plus(hold.fingers, a, -dot(hold.fingers, a)));
  const side = cross(a, d0);
  const y = plus(d0.map((v) => v * Math.cos(turn)), side, Math.sin(turn));
  const n = cross(a, y);
  const z = hold.right ? n : n.map((v) => -v);
  return [cross(y, z), y, z];
}

/** Palm to the middle of what lies in it, up the hand from the wrist. */
const MID = 0.072;
/** How far a glove gives under a grip: a joint stops this far into what it touches. */
const GIVE = 0.0012;

export function handSolver(K, coarse) {
  const { ANGLE, HAND_ANGLES, HandJoint: J } = K;
  const m = new Float32Array(K.HAND_MATRICES);
  const o = [0, 0, 0];

  // The palm as points of its skin: everything of the hand no finger carries,
  // on the side that faces what is held, the fold behind the thumb with it.
  const g = coarse.glove;
  const palm = [];
  for (let i = 0; i < g.positions.length / 3; i++) {
    const b = g.uvs2[i * 2 + 1], j = b & 31, to = (b >> 5) & 31, w = ((b >> 10) & 255) / 255;
    const p = [0, 1, 2].map((k) => g.positions[i * 3 + k] + K.OPEN_JOINTS[j * 3 + k]);
    const palmed = j === J.palm ? 1 - w : j === J.thumb || (j - J.finger) % 3 === 0 ? w : 0;
    if (palmed < 0.75 || p[1] < 0.004 || p[2] < -0.006) continue;
    palm.push(p);
  }

  /** Points down a bone: how far along it, as a share, for the bones of a finger and of the thumb. */
  const ALONG = [0.18, 0.4, 0.62, 0.84, 1];

  /** A hold being solved: the hand somewhere against `fields`. */
  class Try {
    constructor(fields, hold, axes, scale) {
      Object.assign(this, { fields, axes, right: hold.right, scale });
      this.wrist = null;
      this.angles = new Float64Array(HAND_ANGLES);
      this.balls = [];
    }

    /** A point of the hand, in the thing's own metres. */
    out(x, y, z, w = this.wrist) {
      const [X, Y, Z] = this.axes;
      const s = this.right ? x : -x;
      return [w[0] + X[0] * s + Y[0] * y + Z[0] * z, w[1] + X[1] * s + Y[1] * y + Z[1] * z, w[2] + X[2] * s + Y[2] * y + Z[2] * z];
    }

    /** …and a point of the thing, in the hand's. */
    into(p) {
      const v = plus(p, this.wrist, -1);
      return [dot(v, this.axes[0]) * (this.right ? 1 : -1), dot(v, this.axes[1]), dot(v, this.axes[2])];
    }

    gapAt(x, y, z) {
      const p = this.out(x, y, z);
      let d = REACH;
      for (const f of this.fields) d = min(d, f.gap(p[0], p[1], p[2]));
      return d;
    }

    palmGap(w) {
      let d = REACH;
      for (const p of palm) {
        const q = this.out(p[0], p[1], p[2], w);
        for (const f of this.fields) d = min(d, f.gap(q[0], q[1], q[2]));
        if (d < 0.0002) return d;
      }
      return d;
    }

    /** Brings the palm from `w` along `way` till it touches or has gone `far`; true if it touched. */
    bring(w, way, far) {
      let gone = 0;
      for (let i = 0; i < 80; i++) {
        const d = this.palmGap(w);
        if (d < 0.0004) return [plus(w, way, 0), true];
        const step = min(d * 0.95, far - gone);
        if (step < 1e-5) return [w, false];
        w = plus(w, way, step);
        gone += step;
      }
      return [w, true];
    }

    /** The thumb's or a finger's bones where the angles have them: `[from, way, length, r0, r1]`, hand frame. */
    bones(f) {
      K.poseHand(this.angles, null, m);
      const thumb = f === 4;
      const lens = thumb ? K.THUMB.bones : K.FINGER_BONES[f];
      const girth = thumb ? K.THUMB.girth : K.FINGER_GIRTH[f];
      const lie = thumb ? K.THUMB.along : [-Math.sin(K.FINGER_SPREAD[f]), Math.cos(K.FINGER_SPREAD[f]), 0];
      const j0 = thumb ? J.thumb : J.finger + f * 3;
      return lens.map((l, b) => {
        const j = j0 + b;
        const a = [m[j * 16 + 12], m[j * 16 + 13], m[j * 16 + 14]];
        const way = K.bendPoint(m, j, j, 0, ...lie, o, true).slice();
        return [a, way, l, girth[b], girth[b + 1]];
      });
    }

    /** The smallest of (clear distance) and of (clear distance over lever) for bones `from`.. of a finger. */
    clear(f, from, pivot) {
      const bones = this.bones(f);
      let gap = Infinity, step = Infinity;
      for (let b = from; b < 3; b++) {
        const [a, way, l, r0, r1] = bones[b];
        for (const s of ALONG) {
          const p = plus(a, way, l * s);
          const r = r0 + (r1 - r0) * s;
          let d = this.gapAt(p[0], p[1], p[2]) - r;
          for (const c of this.balls) d = min(d, hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r - c[3]);
          gap = min(gap, d);
          const lever = hypot(...plus(p, bones[pivot][0], -1)) + 0.002;
          step = min(step, (d + GIVE) / lever);
        }
      }
      return [gap, step];
    }

    /** Bends joint `b` of finger `f` closed until something past it touches, or it can go no further. */
    close(f, b, limit) {
      const at = f * 4 + 1 + b;
      for (let i = 0; i < 60; i++) {
        const [, step] = this.clear(f, b, b);
        if (step < 0.002) return;
        this.angles[at] = min(limit, this.angles[at] + step * 0.9);
        if (this.angles[at] >= limit) return;
      }
    }

    /** What is left between each bone's pad and the thing: middle and tip count for most. */
    looseness(f, weights) {
      let sum = 0;
      this.bones(f).forEach(([a, way, l, r0, r1], b) => {
        const p = plus(a, way, l * 0.55);
        sum += weights[b] * max(0, this.gapAt(p[0], p[1], p[2]) - (r0 + r1) / 2 + GIVE);
      });
      return sum;
    }

    finger(f, spread, round) {
      const L = K.FINGER_LIMITS;
      const at = f * 4;
      let best = null;
      // A finger under a trigger guard is pushed down off it by the guard.
      for (const s of [spread, spread + 0.07, spread - 0.07, ...(round ? [spread - 0.15, spread - 0.24] : [])]) {
        for (const pre of [0.1, 0.35, 0.6, 0.9, 1.2]) {
          for (const open of [-0.3, 0, 0.3]) {
            this.angles.set([s, open, pre, pre * 0.55], at);
            if (this.clear(f, 0, 0)[0] < -0.0005) continue;
            this.close(f, 0, L.knuckle[1]);
            this.close(f, 1, L.middle[1]);
            this.close(f, 2, L.tip[1]);
            const [, k, p, t] = this.angles.subarray(at, at + 4);
            const cost = this.looseness(f, [0.35, 1, 1.5])
              + 0.002 * abs(s - spread) / 0.07
              // A tip bends with the joint before it, about two parts to three.
              + 0.0035 * abs(t - 0.62 * p) + 0.002 * max(0, k - 1.35) + 0.004 * max(0, 0.15 - k)
              // A grip is gone ROUND: a finger lying straight along its side touches all the way and holds nothing.
              + (round ? 0.006 * max(0, 2.6 - k - p - t) : 0);
            if (!best || cost < best.cost) best = { cost, a: [...this.angles.subarray(at, at + 4)] };
          }
        }
      }
      if (!best) {
        this.angles.set([spread, 0.4, 0.6, 0.3], at);
        return Infinity;
      }
      this.angles.set(best.a, at);
      return best.cost;
    }

    /** Walks `angles[ids]` downhill on `cost`, each by its own ever smaller step. */
    refine(ids, limits, cost, step = 0.12) {
      let now = cost();
      for (let s = step; s > 0.004; s *= 0.55) {
        for (let pass = 0; pass < 3; pass++) {
          let moved = false;
          ids.forEach((id, i) => {
            for (const way of [s, -s]) {
              const was = this.angles[id];
              this.angles[id] = max(limits[i][0], min(limits[i][1], was + way));
              const c = cost();
              if (c < now - 1e-7) {
                now = c;
                moved = true;
              } else this.angles[id] = was;
            }
          });
          if (!moved) break;
        }
      }
      return now;
    }

    /** How far bones `from`.. are INTO the thing or the other fingers, squared and summed. */
    bite(f, from = 0, give = GIVE) {
      let sum = 0;
      this.bones(f).forEach(([a, way, l, r0, r1], b) => {
        if (b < from) return;
        for (const s of ALONG) {
          const p = plus(a, way, l * s);
          const r = r0 + (r1 - r0) * s;
          const d = this.gapAt(p[0], p[1], p[2]) - r + give;
          if (d < 0) sum += d * d;
          for (const c of this.balls) {
            const e = hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r - c[3] + 0.001;
            if (e < 0) sum += e * e;
          }
        }
      });
      return sum;
    }

    /** The finger's bones as balls the next thing solved keeps out of. */
    solid(f) {
      for (const [a, way, l, r0, r1] of this.bones(f)) {
        for (const s of [0, 0.33, 0.67, 1]) this.balls.push([...plus(a, way, l * s), r0 + (r1 - r0) * s]);
      }
    }

    /**
     * The first finger's pad on `target`, pressing along `press`; both the
     * thing's own. It is let nearer a surface than a finger that grips: it goes
     * through a guard made to the finger's width.
     */
    pull(target, press, quick = false) {
      const t = this.into(target);
      const way = [dot(press, this.axes[0]) * (this.right ? 1 : -1), dot(press, this.axes[1]), dot(press, this.axes[2])];
      const L = K.FINGER_LIMITS;
      const cost = () => {
        const [a, d, l, r0, r1] = this.bones(0)[2];
        const j = J.finger + 2;
        const pad = K.bendPoint(m, j, j, 0, 0, 0, 1, o, true).slice();
        const p = plus(plus(a, d, l * 0.62), pad, (r0 + r1) / 2 - GIVE);
        const [s, k, q, e] = this.angles;
        return hypot(...plus(p, t, -1)) ** 2 * 1e4 + 0.35 * (1 - dot(pad, way))
          + this.bite(0, 0, 0.004) * 9e3 + 0.12 * (e - 0.6 * q) ** 2 + 0.05 * (s - 0.03) ** 2 + 0.03 * max(0, 0.05 - k);
      };
      let best = null;
      for (const s of quick ? [0.3] : [0, 0.2, 0.4]) for (const k of quick ? [0.3] : [0, 0.4, 0.8]) for (const q of quick ? [0.9] : [0.3, 0.8, 1.3]) {
        this.angles.set([s, k, q, q * 0.5], 0);
        const c = this.refine([0, 1, 2, 3], [L.spread, L.knuckle, L.middle, L.tip], cost, 0.2);
        if (!best || c < best.c) best = { c, a: [...this.angles.subarray(0, 4)] };
      }
      this.angles.set(best.a, 0);
      const [a, d, l] = this.bones(0)[2];
      return hypot(...plus(plus(a, d, l * 0.62), t, -1));
    }

    /** The first finger straight along the thing's side: off the trigger, and resting on what is there. */
    along(want) {
      const w = [dot(want, this.axes[0]) * (this.right ? 1 : -1), dot(want, this.axes[1]), dot(want, this.axes[2])];
      const L = K.FINGER_LIMITS;
      const cost = () => {
        const bones = this.bones(0);
        const [a, d, l, , r1] = bones[2];
        const tip = plus(a, d, l * 0.7);
        const [s, k, q, e] = this.angles;
        return 1.2 * (1 - dot(d, w)) + 0.5 * (1 - dot(bones[0][1], w)) + this.bite(0, 0, 0) * 3e4
          + 25 * max(0, this.gapAt(...tip) - r1) + 0.25 * (q - 0.12) ** 2 + 0.25 * (e - 0.08) ** 2 + 0.05 * s * s + 0.1 * max(0, -k);
      };
      let best = null;
      for (const s of [0, 0.25]) for (const k of [-0.1, 0.3]) {
        this.angles.set([s, k, 0.15, 0.1], 0);
        const c = this.refine([0, 1, 2, 3], [L.spread, L.knuckle, [0, 0.6], [0, 0.4]], cost, 0.15);
        if (!best || c < best.c) best = { c, a: [...this.angles.subarray(0, 4)] };
      }
      this.angles.set(best.a, 0);
    }

    /** The thumb: `forward` or up the `side`, laid along `want`; or wrapped the other way round from the fingers. */
    thumb(style, want, over = 0) {
      const L = K.THUMB_LIMITS;
      const w = [dot(want, this.axes[0]) * (this.right ? 1 : -1), dot(want, this.axes[1]), dot(want, this.axes[2])];
      const ids = [ANGLE.thumbSweep, ANGLE.thumbRaise, ANGLE.thumbRoll, ANGLE.thumbKnuckle, ANGLE.thumbTip];
      const limits = [L.sweep, L.raise, L.roll, L.knuckle, L.tip];
      const cost = () => {
        const bones = this.bones(4);
        let c = this.bite(4, 1) * 6e4 + this.bite(4, 0, 0.004) * 1e4;
        const last = J.thumb + 2;
        bones.forEach(([a, d, l, r0, r1], b) => {
          if (b === 0) return;
          const pad = K.bendPoint(m, J.thumb + b, J.thumb + b, 0, ...K.THUMB.pad, o, true).slice();
          const at = plus(plus(a, d, l * 0.6), pad, (r0 + r1) / 2 - 0.003);
          // The PAD against something, the thing or a finger already on it.
          let gap = this.gapAt(...at);
          for (const q of this.balls) gap = min(gap, max(0, hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]) - q[3]));
          c += (b === 2 ? 60 : 25) * max(0, gap - 0.004);
        });
        const [s, r, t, k, e] = ids.map((id) => this.angles[id]);
        const [root, d, l] = bones[last - J.thumb];
        // Round the thing and not beside it: out past its middle from the palm.
        if (style === "wrap") c += 40 * max(0, over - root[2] - d[2] * l * 0.6);
        c += (style === "wrap" ? 0.45 : 1.1) * (1 - dot(d, w));
        return c + (s < 0 ? 0.45 : 0.09) * s * s + 0.09 * r * r + 0.11 * (t - 0.1) ** 2 + 0.14 * (k - 0.2) ** 2 + 0.1 * (e - 0.3) ** 2
          // Its end bends about as far as its middle does, and not hard down over it.
          + 0.9 * max(0, e - 0.75) ** 2 + 0.5 * max(0, k + e - 1.15) ** 2;
      };
      let best = null;
      let flat = null;
      // On a thing the hand goes round the back of (`over`), flat along its side is
      // at the end of the thumb's travel, with the thing itself between there and
      // everywhere else. Two thumbs along a pistol's frame are not that: started
      // from there, the support hand's drops off the gun.
      const raises = style !== "wrap" && over ? [-0.7, -0.4, 0, 0.3, 0.55] : [-0.4, 0, 0.3, 0.55];
      for (const s of [-0.1, 0.25, 0.6]) for (const r of raises) for (const t of [-0.1, 0.4]) for (const k of [0.1, 0.5]) {
        [s, r, t, k, k + 0.1].forEach((v, i) => (this.angles[ids[i]] = v));
        const c = cost();
        if (style === "side" && r < -0.5 && (!flat || c < flat.c)) flat = { c, a: ids.map((id) => this.angles[id]) };
        if (!best || c < best[0].c || best.length < 5) {
          best = [...(best ?? []), { c, a: ids.map((id) => this.angles[id]) }].sort((x, y) => x.c - y.c).slice(0, 5);
        }
      }
      // Up the side, that one is followed down whatever it starts at: a few
      // millimetres into the thing, it is dearer than a thumb stood in the air.
      if (flat) best.push(flat);
      let won = null;
      for (const { a } of best) {
        a.forEach((v, i) => (this.angles[ids[i]] = v));
        const c = this.refine(ids, limits, cost, 0.16);
        if (!won || c < won.c) won = { c, a: ids.map((id) => this.angles[id]) };
      }
      won.a.forEach((v, i) => (this.angles[ids[i]] = v));
      return won.c;
    }
  }

  /**
   * Closes a hand on `fields` (in metres) by `hold`, whose lengths are the
   * thing's own units at `scale` of them to a metre. `extra` is what no field
   * holds: `trigger` (a point), and `wrist` for a hand whose arm is solved
   * already, which stays where it is and only closes.
   */
  function solve(fields, hold, { scale = 1, trigger = null, wrist = null } = {}) {
    const spreads = [0.05, 0, -0.045, -0.09];
    if (hold.pose) {
      // Posed, not closed: the part of it that touches is put where it lands.
      const it = new Try(fields, hold, axesOf(hold), scale);
      it.angles.set(hold.pose.angles);
      let on = [0, 0.055, 0.0185];
      if (hold.pose.touch === "hook") {
        const [a, way, l, r0, r1] = it.bones(0)[1];
        const j = J.finger + 1;
        const pad = K.bendPoint(m, j, j, 0, 0, 0, 1, o, true).slice();
        on = plus(plus(a, way, l * 0.5), pad, (r0 + r1) / 2);
      }
      it.wrist = [0, 0, 0];
      it.wrist = plus(hold.at.map((v) => v / scale), it.out(...on), -1);
      return { wrist: it.wrist.map((v) => v * scale), axes: it.axes, angles: [...it.angles], ready: null, report: { cost: 0, turn: 0, palm: 0, reach: 0 } };
    }
    let best = null;
    const [t0, t1] = hold.turn ?? [0, 0];
    const steps = hold.slide ? 4 : 6;
    const turns = wrist || t1 <= t0 ? [t0] : Array.from({ length: steps }, (_, i) => t0 + ((t1 - t0) * i) / (steps - 1));
    // A hand is as low on a grip as gives its fingers room under what the grip
    // hangs from, and a firing one no lower than leaves the first the trigger.
    const slides = [];
    for (let s = hold.slide ? -0.006 : 0; s <= (hold.slide ?? 0) + 1e-9; s += 0.006) slides.push(s);
    for (const turn of turns) for (const slide of slides) {
      const axes = axesOf(hold, turn);
      const mid = plus(hold.at.map((v) => v / scale), unit(hold.along), slide);
      const it = new Try(fields, hold, axes, scale);
      const [, Y, Z] = axes;
      const lift = hold.radius / scale;
      if (wrist) it.wrist = wrist.map((v) => v / scale);
      else {
        // In along the way the palm faces, and on a grip a hand goes round the
        // back of, forward till the fold of the thumb is against it.
        let w = plus(plus(mid, Y, -(MID + (hold.seat === "web" ? 0.03 : 0))), Z, -(lift + 0.06));
        [w] = it.bring(w, Z, 0.09);
        if (hold.seat === "web") {
          for (let i = 0; i < 4; i++) {
            w = plus(w, Z, -0.0015);
            const [next, hit] = it.bring(w, Y, 0.045);
            w = hit ? plus(next, Y, -0.0008) : next;
            [w] = it.bring(w, Z, 0.02);
          }
        }
        it.wrist = plus(w, Z, GIVE);
      }
      let cost = 0;
      for (let f = trigger ? 1 : 0; f < 4; f++) cost += min(0.05, it.finger(f, spreads[f], hold.seat === "web" || hold.round));
      // How much of the palm lies on it.
      let on = 0;
      for (const p of palm) if (it.gapAt(...p) < 0.004) on++;
      cost -= 0.05 * min(0.35, on / palm.length);
      if (trigger) {
        for (let f = 1; f < 4; f++) it.solid(f);
        const off = it.pull(trigger.map((v) => v / scale), [0, 0, -1], true);
        cost += 1.5 * max(0, off - 0.0085);
        it.balls.length = 0;
      }
      if (!best || cost < best.cost) best = { cost, it, turn, slide, mid, on: on / palm.length };
    }
    const { it, mid } = best;
    for (let f = 1; f < 4; f++) it.solid(f);
    let ready = null;
    let reach = 0;
    if (trigger) {
      it.along(hold.ahead ?? [0, 0, 1]);
      ready = [...it.angles.subarray(0, 4)];
      reach = it.pull(trigger.map((v) => v / scale), [0, 0, -1]);
    }
    it.solid(0);
    // A grip gone round the back of has a far side for the thumb to be on.
    const over = hold.seat === "web" ? it.into(mid)[2] + (hold.radius / scale) * 0.55 : 0;
    it.thumb(hold.thumb ?? "wrap", hold.thumbAlong ?? hold.ahead ?? [0, 0, 1], over);
    return {
      wrist: it.wrist.map((v) => v * scale),
      axes: it.axes,
      angles: [...it.angles],
      ready,
      report: { cost: best.cost, turn: best.turn, slide: best.slide, palm: best.on, reach },
    };
  }

  return { solve };
}
