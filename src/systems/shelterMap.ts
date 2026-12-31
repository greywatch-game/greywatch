/**
 * shelterMap.ts — How high the roof over each metre of a map is: what falling snow is kept out
 * from under (`ParticleSpec.falling`).
 * Owns: `shelterMap`, a pure function of a map's boxes, and the layout of what it returns.
 * Invariants: four figures, then a height a cell, row by row from the -X/-Z corner: the corner's
 * x and z, cells a side, metres a cell. A height is the top of the highest box over the cell's
 * middle, so under it is indoors, or under a bridge; a cell with nothing on it is far below any
 * ground. The particle shader reads it as laid out here (`shaders/wgsl/particles.ts`).
 * Never: decides anything but a picture.
 */
import type { WorldBox } from "../world/mapTypes";

const CELL = 1;
const HEADER = 4;
/** The boundary's boxes are longer than this and are no roof. */
const BOUNDARY = 200;

export function shelterMap(boxes: readonly WorldBox[], size: number): Float32Array<ArrayBuffer> {
  const n = Math.ceil(size / CELL);
  const lo = -size / 2;
  const out = new Float32Array(HEADER + n * n).fill(-1e4);
  out.set([lo, lo, n, CELL]);
  for (const b of boxes) {
    if (b.w > BOUNDARY || b.d > BOUNDARY) continue;
    const [c, s] = [Math.cos(b.rotY), Math.sin(b.rotY)];
    // A pitched one is taken as level through its middle: a flight, or a stay.
    const [hw, hd] = [b.w / 2, (b.d / 2) * Math.abs(Math.cos(b.rotX))];
    const [rx, rz] = [hw * Math.abs(c) + hd * Math.abs(s), hw * Math.abs(s) + hd * Math.abs(c)];
    const top = b.cy + (b.rotX === 0 ? b.h / 2 : 0);
    const cell = (v: number): number => Math.max(0, Math.min(n, (v - lo) / CELL));
    for (let j = Math.floor(cell(b.cz - rz)); j < Math.ceil(cell(b.cz + rz)); j++) {
      for (let i = Math.floor(cell(b.cx - rx)); i < Math.ceil(cell(b.cx + rx)); i++) {
        const x = lo + (i + 0.5) * CELL - b.cx;
        const z = lo + (j + 0.5) * CELL - b.cz;
        if (Math.abs(x * c - z * s) > hw || Math.abs(x * s + z * c) > hd) continue;
        const at = HEADER + j * n + i;
        if (top > out[at]) out[at] = top;
      }
    }
  }
  return out;
}
