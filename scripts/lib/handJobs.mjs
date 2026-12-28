/**
 * handJobs.mjs — what every hand in the game is closed on, as the solver
 * (`handSolve.mjs`) takes it: each weapon model built as the viewmodel builds
 * it, its triangles in metres, and the holds that want an answer.
 *
 * `fitHands(load)` runs them all; `load` is a Vite SSR loader, because the
 * models are the game's own modules. It returns the fits by key, and the
 * triangles each was closed on, for whoever wants to look.
 */
import { Field, handSolver } from "./handSolve.mjs";

/** Weapon units to a metre of HAND: `ViewModel`'s `ARM_SCALE`. */
export const ARM_SCALE = 1.28;

/** The material factory as a model sees it: every ask answered, nothing made. */
const stubMats = () => new Proxy({}, { get: () => () => ({}) });

/** Every triangle of `surfaces` (`[segment, sixteen floats]`), nine numbers each, divided by `scale`. */
function soup(surfaces, scale) {
  const out = [];
  for (const [seg, w] of surfaces) {
    const p = seg.geometry.positions;
    for (const i of seg.geometry.indices) {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      for (let r = 0; r < 3; r++) out.push((x * w[r] + y * w[4 + r] + z * w[8 + r] + w[12 + r]) / scale);
    }
  }
  return Float64Array.from(out);
}

/** A quaternion from the hand's own axes, as `src/math` spells one. */
function turnOf([X, Y, Z]) {
  const t = X[0] + Y[1] + Z[2];
  let q;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    q = [(Y[2] - Z[1]) * s, (Z[0] - X[2]) * s, (X[1] - Y[0]) * s, 0.25 / s];
  } else if (X[0] > Y[1] && X[0] > Z[2]) {
    const s = 2 * Math.sqrt(1 + X[0] - Y[1] - Z[2]);
    q = [0.25 * s, (X[1] + Y[0]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s];
  } else if (Y[1] > Z[2]) {
    const s = 2 * Math.sqrt(1 + Y[1] - X[0] - Z[2]);
    q = [(X[1] + Y[0]) / s, 0.25 * s, (Y[2] + Z[1]) / s, (Z[0] - X[2]) / s];
  } else {
    const s = 2 * Math.sqrt(1 + Z[2] - X[0] - Y[1]);
    q = [(Z[0] + X[2]) / s, (Y[2] + Z[1]) / s, 0.25 * s, (X[1] - Y[0]) / s];
  }
  return q;
}

export async function fitHands(load, only = null) {
  const [K, G, TV, RID, M, W, HND, VM, MOL, GEO, FIG, RIF] = await Promise.all(
    [
      "/src/entities/handSkeleton.ts", "/src/entities/handMesh.ts", "/src/entities/viewTree.ts", "/src/core/renderId.ts",
      "/src/math/index.ts", "/src/entities/weapons.ts", "/src/entities/hand.ts", "/src/entities/handHolds.ts",
      "/src/entities/MolotovModel.ts", "/src/geometry/primitives.ts", "/src/entities/figure.ts", "/src/entities/soldierRifles.ts",
    ].map(load),
  );
  const models = { rifle: "Rifle", carbine: "Carbine", smg: "Smg", dmr: "Dmr", sniper: "Sniper", lmg: "Lmg", pistol: "Pistol", rpg: "Rpg", mine: "Mine" };
  const coarse = G.handMesh(true, 0.0068);
  const { solve } = handSolver(K, coarse);
  const fits = {};
  const soups = {};
  const reports = {};
  const wants = (key) => !only || only.some((o) => key.startsWith(o));

  const put = (key, tri, hold, opts, more = []) => {
    if (!wants(key)) return null;
    const t0 = performance.now();
    const r = solve([new Field(tri), ...more.map((t) => new Field(t))], hold, opts);
    const fit = { wrist: r.wrist, turn: turnOf(r.axes), angles: r.angles, ready: r.ready ?? undefined };
    fits[key] = fit;
    soups[key] = { tri, scale: opts.scale ?? 1, right: hold.right };
    reports[key] = { ...r.report, ms: performance.now() - t0 };
    return fit;
  };

  /** A posed hand's own skin as triangles, for the other hand to close on. */
  const handTris = (fit, right, scale) => {
    const h = G.handMesh(right, 0.0068);
    const m = K.poseHand(fit.angles, null, new Float32Array(K.HAND_MATRICES));
    if (!right) K.mirrorJoints(m);
    const q = new M.Quaternion(...fit.turn);
    const o = [0, 0, 0];
    const out = [];
    for (const a of [h.glove, h.pads]) for (const i of a.indices) {
      const b = a.uvs2[i * 2 + 1];
      K.bendPoint(m, b & 31, (b >> 5) & 31, ((b >> 10) & 255) / 255, a.positions[i * 3], a.positions[i * 3 + 1], a.positions[i * 3 + 2], o);
      const v = new M.Vector3(...o).rotateByQuaternionToRef(q, new M.Vector3());
      out.push(v.x + fit.wrist[0] / scale, v.y + fit.wrist[1] / scale, v.z + fit.wrist[2] / scale);
    }
    return Float64Array.from(out);
  };

  for (const id of W.CARRIED_IDS) {
    if (only && !only.some((o) => o.startsWith(id) || id.startsWith(o))) continue;
    const mod = await load(`/src/entities/${models[id]}Model.ts`);
    const tree = new TV.ViewTree(new RID.RenderId(), null);
    const parts = mod[`build${models[id]}`](stubMats(), `view_${id}`, tree, null);
    tree.seal();
    const world = (j) => Array.from(tree.world(j).m);
    const under = (top) => {
      const is = (j) => { for (let k = j; k; k = k.parent) if (k === top) return true; return false; };
      return tree.meshes.filter((v) => v.segment.role === "opaque" && is(v.joint)).map((v) => [v.segment, world(v.joint)]);
    };
    // The sight is no part of what a hand holds, nor is the round in the tube.
    const sights = parts.sights.kind === "fitted" ? Object.values(parts.sights.assemblies).map((a) => a.root) : [parts.sights.assembly.root];
    const off = new Set([...sights, parts.warhead].filter(Boolean).flatMap((j) => under(j).map(([s]) => s)));
    const all = soup(under(parts.root).filter(([s]) => !off.has(s)), ARM_SCALE);
    const scale = ARM_SCALE;
    const trigger = parts.trigger ? [parts.trigger.x, parts.trigger.y, parts.trigger.z] : null;
    const grip = put(`${id}.grip`, all, parts.grip.hold, { scale, trigger });
    // The pistol's second hand closes on the first one's fingers.
    put(`${id}.support`, all, parts.support.hold, { scale }, id === "pistol" && grip ? [handTris(grip, true, scale)] : []);

    for (const [name, hold, on] of VM.moreHolds(parts, under)) {
      put(`${id}.${name}`, on ? soup(on, ARM_SCALE) : all, hold, { scale });
    }
  }

  // The two things thrown, about the joint they leave the hand from.
  const throwScale = ARM_SCALE;
  if (wants("throw.frag")) {
    const seg = { geometry: GEO.createSphere({ diameter: VM.THROW_BALL * 2, segments: 12 }) };
    const at = VM.THROW_HOLDS.frag.at;
    put("throw.frag", soup([[seg, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...at, 1]]], throwScale), VM.THROW_HOLDS.frag, { scale: throwScale });
  }
  if (wants("throw.molotov")) {
    const tree = new TV.ViewTree(new RID.RenderId(), null);
    const j = tree.joint("bottle", null);
    VM.placeBottle(j);
    tree.hang(MOL.molotovSegments(stubMats(), "bottle"), j);
    tree.seal();
    const on = tree.meshes.map((v) => [v.segment, Array.from(tree.world(v.joint).m)]);
    put("throw.molotov", soup(on, throwScale), VM.THROW_HOLDS.molotov, { scale: throwScale });
  }

  // A soldier's two rifles, life size, his wrists where his arms are solved to.
  for (const kind of ["carbine", "assault"]) {
    if (!wants(`soldier.${kind}`)) continue;
    const m = new FIG.FigureMesh([M.Vector3.Zero()]);
    const look = { slot: 1, bind: FIG.rigid(0) };
    RIF.drawRifle(m, { metal: look, dark: look, furniture: look }, kind);
    const a = m.build();
    const tri = Float64Array.from([...a.indices].flatMap((i) => [a.positions[i * 3], a.positions[i * 3 + 1], a.positions[i * 3 + 2]]));
    for (const [side, hold] of [["right", HND.HOLD_R], ["left", HND.HOLD_L]]) {
      put(`soldier.${kind}.${side}`, tri, hold, {
        wrist: HND.wristOf(hold),
        trigger: side === "right" ? VM.SOLDIER_TRIGGER : null,
      });
    }
  }
  return { fits, soups, reports };
}
