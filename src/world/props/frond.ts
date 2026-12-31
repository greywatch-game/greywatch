/**
 * props/frond.ts — A palm's FROND: a bare stalk running on into a feather of
 * separate leaflets, the jungle palm's and the date palm's alike.
 * Owns: `layFrond` (the frond, laid into a `Sheet`) and the two blades it is
 * laid as: `featherBlade` near, `toothedBlade` far off.
 * Invariants: takes no draw from any stream — what varies between fronds is
 * handed to it (`FrondSpec.ragged`) — so a coarser level draws what the near
 * one drew. A frond with a `phase` is RIGGED (`world/sway.ts`), its bend 0 at
 * the root, and its caller owes `marksSway(…, "frond")` on the sheet's part.
 */
import { frondBend, swayRig } from "../sway";
import {
  type RachisFrame,
  rachisFrames,
  type Sheet,
  sheetFace,
  sheetVert,
  type V3,
  v3add,
  v3cross,
  v3dist,
  v3lerp,
  v3unit,
} from "./geometry";

/** How `featherBlade` lays its leaflets. */
interface FeatherCut {
  /** How far out from the rachis, square to it, a leaflet's end reaches a
   *  fraction `f` of the way along the blade. */
  reach: (f: number) => number;
  /** How far each leaflet's end falls below the rib, per metre of reach. */
  fold: number;
  /** How far forward each leaflet's end lies, per metre of reach: 1 lays
   *  every leaflet along the frond at 45 degrees, whatever its length. */
  sweep: number;
  /** A leaflet's width at its widest, as a share of the room its foot has
   *  along the rachis: over 1 and each one overlaps the next like a shingle. */
  girth: number;
  /** How far the half of a leaflet toward the frond's tip stands above its
   *  foot and the half toward the stalk below, per metre of its width: what
   *  puts each leaflet OVER the next one out where they overlap, so the two
   *  never share a plane, and creases it down its midrib. */
  shingle: number;
  /** How far under the top's rib the underside's runs, at the blade's foot. */
  thick: number;
  /** Extra fall per leaflet, `[side][leaflet]`, so no two lie in one plane. */
  ragged: readonly (readonly number[])[];
  /** As `BladeCut.rig`, plus `from`: how far along the whole frond the blade
   *  starts, for a blade on a stalk that bends with it. */
  rig?: { phase: number; reach: number; from: number };
  /** Each leaflet a plain lozenge and no rachis between them, for further off. */
  slim: boolean;
}

/**
 * A FEATHER blade — the jungle palm's frond: one LEAFLET per interval a side,
 * each its own narrow leaf rather than a tooth cut in a shared blade.
 *
 * A leaflet leaves the rachis across the whole of its interval, so the rachis
 * is drawn by the leaflets' own feet and the frond never parts along it, but
 * it swells to its widest a little under halfway out and closes to a ROUND
 * end, so between every pair there is a long lens of sky. Each is creased
 * down its midrib (`keel`), and each falls its own way (`ragged`), so the
 * bands give every leaflet a lit half and a shade half and the ink finds
 * every one of them — the reference's look, where a frond is read as forty
 * separate leaves.
 *
 * **The top and the underside SHARE every vertex but the rib**, which is
 * what makes this cheaper than `pinnateBlade` for twice the leaves. The cel
 * shader shades a FACET and asks the interpolated normal only which way the
 * facet faces, so a shared vertex is given a normal that takes no side: the
 * leaflet's own axis, which lies in every face that leaflet has. Every face
 * also has a rib vertex, top or underside, and that is what decides it. One
 * colour per frond, then, the underside included; it is darker for facing
 * the ground, as a leaf is.
 */
function featherBlade(pts: readonly V3[], frames: readonly RachisFrame[], cut: FeatherCut, into: Sheet): void {
  const S = pts.length - 1;
  const { reach, fold, sweep, girth, shingle, thick, ragged, rig, slim } = cut;
  const at = (f: number, out: number): [number, number] | undefined =>
    rig ? swayRig(frondBend(rig.from + (1 - rig.from) * f), rig.phase, out / rig.reach) : undefined;
  // The rib, top and underside, each one vertex for both halves: the facet
  // shades, so the crease between the halves needs no normal of its own, and
  // the blade's own up and down are all a face here is asked.
  const top: number[] = [];
  const under: number[] = [];
  for (let i = 0; i <= S; i++) {
    const { up } = frames[i];
    top.push(sheetVert(into, pts[i], up, at(i / S, 0)));
    under.push(sheetVert(into, v3add(pts[i], up, -thick * (1 - 0.7 * (i / S))), v3add([0, 0, 0], up, -1), at(i / S, 0)));
  }
  // The rachis itself: a ribbon from the top rib down to the underside's, the
  // blade's thickness deep, so the rib is a line the ink can find between the
  // leaflets' feet, which do not cover it.
  for (let i = 0; i < S && !slim; i++) {
    sheetFace(into, top[i], top[i + 1], under[i]);
    sheetFace(into, under[i], top[i + 1], under[i + 1]);
  }
  [-1, 1].forEach((s, k) => {
    for (let i = 0; i < S; i++) {
      const f = i / S;
      const { t, side, up } = frames[i];
      const p = pts[i];
      const w = reach(f);
      const fall = fold + ragged[k][i];
      const end = v3add(v3add(v3add(p, side, s * w), up, -fall * w), t, sweep * w);
      const axis = v3unit(v3add(end, p, -1));
      // Square to the leaflet in its own plane, toward the frond's tip.
      const n = v3unit(v3add(up, side, s * fall));
      let across = v3unit(v3cross(n, axis));
      if (across[0] * t[0] + across[1] * t[1] + across[2] * t[2] < 0) across = v3add([0, 0, 0], across, -1);
      // The room its foot has, square to the leaflet: the interval it leaves
      // the rachis across, foreshortened by the sweep.
      const room = v3dist(pts[i], pts[i + 1]) * Math.abs(across[0] * t[0] + across[1] * t[1] + across[2] * t[2]);
      const half = (room * girth) / 2;
      const lift = shingle * half;
      const WAIST = 0.4;
      const mid = v3lerp(p, end, WAIST);
      // The round end: two corners either side of the point, drawn back.
      const tip = v3lerp(end, mid, 0.14);
      const fOut = (u: number): number => f + (u * sweep * w) / (S * v3dist(pts[i], pts[i + 1]) || 1);
      if (slim) {
        const l = sheetVert(into, v3add(v3add(mid, across, -half), n, -lift), axis, at(fOut(WAIST), w * WAIST));
        const e = sheetVert(into, end, axis, at(fOut(1), w));
        const r = sheetVert(into, v3add(v3add(mid, across, half), n, lift), axis, at(fOut(WAIST), w * WAIST));
        for (const a of [top[i], under[i]]) {
          sheetFace(into, a, l, e);
          sheetFace(into, a, e, r);
        }
        continue;
      }
      // Footed at ONE point on the rib, so it narrows into its stalk the way
      // a willow leaf does; it is the overlap with its neighbours that makes
      // the blade whole.
      const q = [
        sheetVert(into, v3add(v3add(mid, across, -half), n, -lift), axis, at(fOut(WAIST), w * WAIST)),
        sheetVert(into, v3add(tip, across, -half * 0.42), axis, at(fOut(0.95), w * 0.95)),
        sheetVert(into, v3add(tip, across, half * 0.42), axis, at(fOut(0.95), w * 0.95)),
        sheetVert(into, v3add(v3add(mid, across, half), n, lift), axis, at(fOut(WAIST), w * WAIST)),
      ];
      for (const a of [top[i], under[i]]) {
        sheetFace(into, a, q[0], q[1]);
        sheetFace(into, a, q[1], q[2]);
        sheetFace(into, a, q[2], q[3]);
      }
    }
  });
}

/**
 * The frond of a palm FAR OFF: `featherBlade`'s outline as one blade, whole
 * from the rib to `NOTCH` of its reach and cut into a swept tooth an interval
 * past that. Its top and its underside share the edge as the feather's do.
 */
function toothedBlade(pts: readonly V3[], frames: readonly RachisFrame[], cut: FeatherCut, into: Sheet): void {
  const S = pts.length - 1;
  const { reach, fold, sweep, thick, ragged, rig } = cut;
  const NOTCH = 0.66;
  const at = (f: number, out: number): [number, number] | undefined =>
    rig ? swayRig(frondBend(rig.from + (1 - rig.from) * Math.min(1, f)), rig.phase, out / rig.reach) : undefined;
  const top = pts.map((p, i) => sheetVert(into, p, frames[i].up, at(i / S, 0)));
  const under = pts.map((p, i) =>
    sheetVert(into, v3add(p, frames[i].up, -thick), v3add([0, 0, 0], frames[i].up, -1), at(i / S, 0)),
  );
  [-1, 1].forEach((s, k) => {
    // The edge `i` intervals along, `share` of the reach out.
    const edge = (i: number, share: number): number => {
      const i0 = Math.min(S - 1, Math.floor(i));
      const p = v3lerp(pts[i0], pts[i0 + 1], i - i0);
      const { t, side, up } = frames[Math.round(i)];
      const w = reach(i / S) * share;
      const fall = fold + ragged[k][i0];
      const out = v3add(v3add(v3add([0, 0, 0], side, s * w), up, -fall * w), t, sweep * w);
      return sheetVert(into, v3add(p, out, 1), v3unit(out), at(i / S, w));
    };
    let from = edge(0, NOTCH);
    for (let i = 0; i < S; i++) {
      const tooth = edge(i + 0.5, 1.08);
      const to = edge(i + 1, NOTCH);
      for (const rib of [top, under]) {
        sheetFace(into, rib[i], from, tooth);
        sheetFace(into, rib[i], tooth, to);
        sheetFace(into, rib[i], to, rib[i + 1]);
      }
      from = to;
    }
  });
}

/** One frond, as `layFrond` is told it. */
export interface FrondSpec {
  /** The bearing it leaves on, and where its root is. */
  a: number;
  from: V3;
  /** The bare STALK's length, then the blade's. */
  stalk: number;
  len: number;
  /** The rachis leaves at elevation `e0` and has turned to `e1` by the tip, the
   *  turn gathered toward the tip by `curl` (1 is a circular arc). */
  e0: number;
  e1: number;
  curl: number;
  /** The longest leaflet's reach square to the rachis. */
  W: number;
  /** How hard the leaflets hang from the rachis; negative stands them up in a V. */
  fold: number;
  /** The blade's turn about the rachis at its foot, and how much further it has
   *  turned by the tip. */
  roll: number;
  twist: number;
  /** The beat it sways on; none and it hangs stiff. */
  phase?: number;
  /** Leaflets a side as laid; `ragged` holds at least as many a side. */
  pinnae: number;
  ragged: readonly (readonly number[])[];
  /** The stalk's radius at its root, and how much of it is gone where the blade starts. */
  stalkR: readonly [number, number];
  /** As `FeatherCut`'s; `girth` is widened a little on a coarser level. */
  sweep: number;
  girth: number;
  shingle: number;
  /** 0 near, 1 plain leaflets and a thinner stalk's sides, 2 one toothed blade. */
  level: number;
}

/** Lays one frond into `into` and returns its rachis, root to tip. */
export function layFrond(spec: FrondSpec, into: Sheet): V3[] {
  const { a, from, stalk, len, e0, e1, curl, W, fold, roll, twist, phase, pinnae, stalkR, level } = spec;
  const coarse = level > 0;
  const K = 3;
  const total = stalk + len;
  const pts: V3[] = [from];
  let run = 0;
  for (let i = 0; i < K + pinnae; i++) {
    const d = i < K ? stalk / K : len / pinnae;
    const u = (run + d / 2) / total;
    run += d;
    const e = e0 + (e1 - e0) * Math.pow(u, curl);
    const p = pts[pts.length - 1];
    pts.push([
      p[0] + Math.sin(a) * Math.cos(e) * d,
      p[1] + Math.sin(e) * d,
      p[2] + Math.cos(a) * Math.cos(e) * d,
    ]);
  }
  const along = stalk / total;
  // The blade TWISTS onto its side toward the tip, as a king palm's does:
  // held flat where it leaves the stalk, it is near edge-up by the end, so a
  // frond seen from the side is a whole feather rather than a fringe.
  const frames = rachisFrames(pts, a, roll).map(({ t, side, up }, i): RachisFrame => {
    const r = twist * Math.pow(Math.max(0, i - K) / pinnae, 1.5);
    const c = Math.cos(r);
    const sn = Math.sin(r);
    return { t, side: v3add(v3add([0, 0, 0], side, c), up, sn), up: v3add(v3add([0, 0, 0], up, c), side, -sn) };
  });
  const stalkRing: number[] = [];
  // The STALK: a round petiole, thick where it leaves the head and running
  // on into the rib.
  const SIDES = coarse ? 3 : 5;
  for (let i = 0; i <= K; i++) {
    const r = stalkR[0] - (stalkR[1] * i) / K;
    const { side, up } = frames[i];
    const rig = phase === undefined ? undefined : swayRig(frondBend((along * i) / K), phase, 0);
    for (let j = 0; j < SIDES; j++) {
      const th = (j / SIDES) * Math.PI * 2;
      const n = v3add(v3add([0, 0, 0], side, Math.cos(th)), up, Math.sin(th));
      stalkRing.push(sheetVert(into, v3add(pts[i], n, r), n, rig));
    }
  }
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < SIDES; j++) {
      const q = i * SIDES + j;
      const q1 = i * SIDES + ((j + 1) % SIDES);
      sheetFace(into, stalkRing[q], stalkRing[q + SIDES], stalkRing[q1]);
      sheetFace(into, stalkRing[q1], stalkRing[q + SIDES], stalkRing[q1 + SIDES]);
    }
  }
  // The blade: its longest leaflets a third of the way out, long still at
  // its foot and running out to a short point — the feather's outline.
  const blade = pts.slice(K);
  (level > 1 ? toothedBlade : featherBlade)(
    blade,
    frames.slice(K),
    {
      reach: (f) => W * Math.max(0.12, Math.pow(Math.sin(Math.PI * (0.18 + 0.82 * f)), 0.7) * (1 - 0.35 * f)),
      fold,
      sweep: spec.sweep,
      girth: spec.girth * (coarse ? 1.15 : 1),
      shingle: spec.shingle,
      thick: 0.04,
      ragged: spec.ragged,
      slim: coarse,
      rig: phase === undefined ? undefined : { phase, reach: W, from: along },
    },
    into,
  );
  return pts;
}
