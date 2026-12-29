/**
 * fit-gait.mjs — `npm run gait`: stands measured human strides on the game's
 * own leg and commits them as the table a soldier walks and runs off
 * (`src/entities/gaitTable.ts`).
 *
 *   node scripts/fit-gait.mjs [--check] [--print] [--lab]
 *
 * **The input is committed** (`scripts/tables/gait-strides.json`): one averaged
 * stride a speed, in leg lengths, out of two public gait-laboratory sets
 * (`licenses/gait-data.md`). `--lab` makes THAT file again from the recordings
 * (`lib/gaitLab.mjs`, ~100 MB off the network the first time) and is the only
 * thing here that needs a network. `--check` is the build's gate: the table is
 * worked out again and must be the committed one, to a thousandth.
 *
 * What is done to a stride, and why it is not simply played back:
 *
 * - **A boot that is down does not MOVE.** An averaged ankle drifts over the
 *   belt by half a metre a second, because the average smears it and a runner's
 *   hips surge. So while the boot is down its path is REPLACED by the straight
 *   line the ground takes under a body at that speed, and the swing is bent to
 *   meet both ends of it.
 * - **The boot ROLLS, and what it rolls about is not in the path.** The path is
 *   the boot's as if it lay flat (`ahead`, `lift`), and `pitch` turns it about
 *   its heel or its toe (`bootRoll`, `soldierGait.ts`) when a pose is made. So
 *   any blend of two rows is still down when both are, and never in the ground.
 * - **Time 0 is the boot coming DOWN**, at every speed, so that two rows blend
 *   foot for foot.
 * - The sprint is not measured. The set stops at 4.5 m/s and a body here runs
 *   at 6.9, so the last row is the 3.5-to-4.5 change carried on, at the cadence
 *   and the ground contact a runner has at that pace.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const STRIDES = at("scripts/tables/gait-strides.json");
const FILE = at("src/entities/gaitTable.ts");
const args = process.argv.slice(2);

const { bootRoll } = await import("../src/entities/bootRoll.ts");

/** `soldierPose.ts`'s leg and how high its hips stand, which `--check` holds to that file. */
const THIGH = 0.415;
const SHIN = 0.395;
const HIP = 0.88;
const HIP_OUT = 0.12;
const LEG = THIGH + SHIN;
{
  const pose = readFileSync(at("src/entities/soldierPose.ts"), "utf8");
  if (!pose.includes(`THIGH = ${THIGH};`) || !pose.includes(`SHIN = ${SHIN};`)) {
    throw new Error("the soldier's leg has changed: bring THIGH, SHIN and HIP here with it");
  }
}

/** Samples a stride. A boot's time on the ground at a sprint is a dozen of them. */
const N = 48;
/** The boot is down while its slower end goes over the belt at under this share of the belt's speed… */
const STILL = 0.3;
/** …and its sole is this near the lowest it goes, m. A runner's toe is slow for a while after it has left the ground. */
const LOW = 0.012;
/** Samples a boot may be off either for and still not have left: the weight going from the heel to the sole reads as a slip. */
const FLICKER = 2;
/** How near the midline a boot may come down, m: a runner's cross over it, and a soldier's have a holster between them. */
const NARROW = 0.05;
/** The row past the lab's last: how far the last change is carried on, and what a run at that pace is. */
const SPRINT = { speed: 7, carry: 1, cadence: 3.65, down: 0.22 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** A cyclic curve read at `t`, its samples standing at the middles of their bins. */
const read = (c, t) => {
  const x = (t - Math.floor(t)) * c.length - 0.5;
  const i = Math.floor(x);
  const k = x - i;
  return c[(i + c.length) % c.length] * (1 - k) + c[(i + 1) % c.length] * k;
};

/** The right ankle's height, m, from the middle of the hips' own rise and fall. */
const ankleOf = (c, i) => (c.rise[i] + 0.12 * Math.sin(c.list[i]) - c.below[i]) * LEG;

/** When the boot comes down and how long it stays there, shares of the stride. */
function contact(c) {
  const n = c.slip.length;
  const sole = c.pitch.map((p, i) => ankleOf(c, i) - bootRoll(p, { ahead: 0, up: 0 }).up);
  // The floor is where the sole is while it is stillest: a lowest sample is a sample's noise.
  const floor = c.slip.map((v, i) => [v, sole[i]]).sort((a, b) => a[0] - b[0]).slice(0, 12).reduce((s, x) => s + x[1] / 12, 0);
  const on = c.slip.map((v, i) => v < STILL && sole[i] < floor + LOW);
  for (let i = 0; i < n; i++) {
    if (on[i] || !on[(i + n - 1) % n]) continue;
    let k = 1;
    while (k <= FLICKER && !on[(i + k) % n]) k++;
    if (k <= FLICKER) for (let j = 0; j < k; j++) on[(i + j) % n] = true;
  }
  let best = [0, 0];
  for (let i = 0; i < n; i++) {
    if (on[(i + n - 1) % n]) continue;
    let k = 0;
    while (k < n && on[(i + k) % n]) k++;
    if (k > best[1]) best = [i, k];
  }
  return [best[0] / n, best[1] / n];
}

/** One averaged stride, on the game's leg. */
function fit(row) {
  const c = row.curves;
  const [touch, measured] = contact(c);
  const down = row.down ?? measured;
  // The ground a whole stride covers, two steps, for a leg this long.
  const stride = ((2 * row.speed) / row.cadence) * (LEG / row.leg);
  // The lab's own time for a share of ours: the same but where the sprint is
  // told how long its boot is down.
  const labTime = (t) =>
    touch + (t < down ? (t / down) * measured : measured + ((t - down) / (1 - down)) * (1 - measured));
  const T = Array.from({ length: N }, (_, i) => i / N);
  const lab = (k) => T.map((t) => read(c[k], labTime(t)));

  const pitch = lab("pitch");
  const roll = pitch.map((p) => bootRoll(p, { ahead: 0, up: 0 })).map((r) => ({ ...r }));

  // --- along the ground ---
  const raw = lab("ahead").map((a, i) => a * LEG - roll[i].ahead);
  const on = T.map((t, i) => i).filter((i) => T[i] <= down);
  const start = on.reduce((s, i) => s + raw[i] + stride * T[i], 0) / on.length;
  const line = (t) => start - stride * t;
  const lastRaw = read0(raw, down);
  const ahead = raw.map((a, i) => {
    const t = T[i];
    if (t <= down) return line(t);
    const k = smooth((t - down) / (1 - down));
    return a + (line(down) - lastRaw) * (1 - k) + (line(0) - raw[0]) * k;
  });

  // --- off it ---
  const rise = lab("rise");
  const list = lab("list");
  const even = rise.map((r, i) => ((r + rise[(i + N / 2) % N]) / 2) * LEG);
  const below = lab("below");
  const ankle = even.map((r, i) => r + (0.12 * Math.sin(list[i]) - below[i]) * LEG);
  // The hips stand where the boot on the ground is on the ground.
  const stand = on.reduce((s, i) => s + roll[i].up - ankle[i], 0) / on.length;
  const free = ankle.map((a, i) => a + stand - roll[i].up);
  const lift = free.map((f, i) => {
    const t = T[i];
    if (t <= down) return 0;
    const s = (t - down) / (1 - down);
    const ends = read0(free, down) * (1 - smooth(s / 0.35)) + free[0] * smooth((s - 0.65) / 0.35);
    return Math.max(0.012 * Math.sin(Math.PI * s), f - ends);
  });

  // --- across it ---
  const wide = lab("out").map((o) => o * LEG);
  const set = Math.max(NARROW, on.reduce((s, i) => s + wide[i], 0) / on.length);
  const out = wide.map((o, i) => {
    const t = T[i];
    if (t <= down) return set;
    const s = (t - down) / (1 - down);
    return Math.max(set - 0.01, set + (o - wide[0]) * Math.sin(Math.PI * clamp(s, 0, 1)));
  });

  // The hips come down where the leg on the ground would not reach it.
  const hip = even.map((r) => r + stand);
  let short = 0;
  const reach = (i, h) => {
    const y = h - (roll[i].up + lift[i]);
    return Math.hypot(ahead[i] + roll[i].ahead, y, HIP_OUT - out[i]);
  };
  const most = LEG * 0.997;
  const need = hip.map((h, i) => {
    let low = h;
    for (const k of [i, (i + N / 2) % N]) {
      while (reach(k, low) > most && low > 0.5) low -= 0.0005;
    }
    short = Math.max(short, h - low);
    return h - low;
  });
  // Eased, so a hip that has to give does it over the step and not in one sample.
  const give = need.map((_, i) => {
    let g = 0;
    for (let k = -5; k <= 5; k++) g = Math.max(g, need[(i + k + N) % N] * (0.5 + 0.5 * Math.cos((Math.PI * k) / 6)));
    return g;
  });

  return {
    speed: row.speed,
    stride,
    down,
    short,
    ahead,
    lift,
    out,
    pitch,
    hip: hip.map((h, i) => h - give[i] - HIP),
    sway: odd(lab("sway")).map((v) => v * LEG),
    yaw: odd(lab("yaw")),
    list: odd(list),
  };
}

/** A curve whose samples stand AT their times, read at `t`. */
const read0 = (c, t) => {
  const x = t * c.length;
  const i = Math.floor(x);
  return c[i % c.length] * (1 - (x - i)) + c[(i + 1) % c.length] * (x - i);
};
/** What one leg does the other does half a stride on, the other way: the rest is that lab's own lean. */
const odd = (c) => c.map((v, i) => (v - c[(i + c.length / 2) % c.length]) / 2);

const CURVES = ["ahead", "lift", "out", "pitch", "hip", "sway", "yaw", "list"];

function write(rows) {
  const list = (c) => c.map((v) => String(Math.round(v * 1000) + 0)).join(", ");
  const body = rows
    .map(
      (r) =>
        `  {\n    speed: ${r.speed},\n    stride: ${r.stride.toFixed(4)},\n    down: ${r.down.toFixed(4)},\n` +
        CURVES.map((k) => `    ${k}: [${list(r[k])}],\n`).join("") +
        `  },\n`,
    )
    .join("");
  return `/**
 * gaitTable.ts — GENERATED by \`npm run gait\` (\`scripts/fit-gait.mjs\`): a human
 * stride at each of these speeds, on a soldier's own leg. Read through
 * \`soldierGait.ts\`. Never edited: change the fit and run it again.
 *
 * Measured from "A public dataset of running biomechanics and the effects of
 * running speed on lower extremity kinematics and kinetics" (Fukuchi, Fukuchi
 * and Duarte, PeerJ 5:e3298, 2017) and "A public dataset of overground and
 * treadmill walking kinematics and kinetics in healthy individuals" (the same,
 * PeerJ 6:e4640, 2018), both CC BY 4.0: \`licenses/gait-data.md\`.
 */

/** One speed's stride. The curves are thousandths, of a metre or a radian, from the boot coming down to its coming down again. */
export interface GaitRow {
  /** m/s. */
  readonly speed: number;
  /** The ground one stride covers, two steps, m. */
  readonly stride: number;
  /** The share of the stride the boot is on the ground, from its start. */
  readonly down: number;
  /** The boot ahead of the hips, as if it lay flat. */
  readonly ahead: readonly number[];
  /** Its lowest point off the ground. */
  readonly lift: readonly number[];
  /** Its distance out from the body's line. */
  readonly out: readonly number[];
  /** Its toe up of its heel. */
  readonly pitch: readonly number[];
  /** The hips over where they stand at rest. */
  readonly hip: readonly number[];
  /** The hips toward THIS boot's side. */
  readonly sway: readonly number[];
  /** This side of the pelvis forward. */
  readonly yaw: readonly number[];
  /** This side of the pelvis up. */
  readonly list: readonly number[];
}

export const GAIT: readonly GaitRow[] = [
${body}];
`;
}

if (args.includes("--lab")) {
  const { averageStrides, fetchLab } = await import("./lib/gaitLab.mjs");
  const dir = at("node_modules/.cache/gait-lab");
  console.log(`${await fetchLab(dir)} recordings fetched into ${dir}`);
  const rows = averageStrides(dir);
  const short = (_, v) => (typeof v === "number" ? Number(v.toPrecision(5)) : v);
  writeFileSync(STRIDES, `[\n${rows.map((r) => JSON.stringify(r, short)).join(",\n")}\n]\n`);
  for (const r of rows) console.log(`  ${r.speed} m/s: ${r.strides} strides of ${r.people} people`);
}

const strides = JSON.parse(readFileSync(STRIDES, "utf8"));
const [near, last] = strides.slice(-2);
const rows = [
  ...strides,
  {
    ...SPRINT,
    leg: last.leg,
    curves: Object.fromEntries(
      Object.entries(last.curves).map(([k, c]) => [k, k === "slip" ? c : c.map((v, i) => v + (v - near.curves[k][i]) * SPRINT.carry)]),
    ),
  },
].map(fit);

if (args.includes("--print")) {
  for (const r of rows) {
    const span = (c) => `${Math.min(...c).toFixed(2)}..${Math.max(...c).toFixed(2)}`;
    console.log(
      `${r.speed} m/s  stride ${r.stride.toFixed(2)} m, down ${(r.down * 100).toFixed(0)}%, hips give ${(r.short * 100).toFixed(1)} cm | ` +
        CURVES.map((k) => `${k} ${span(r[k])}`).join("  "),
    );
  }
}

const made = write(rows);
if (args.includes("--check")) {
  const flat = (s) => s.replace(/\r\n/g, "\n");
  let was = "";
  try {
    was = flat(readFileSync(FILE, "utf8"));
  } catch {
    // Not there is not current.
  }
  // To a thousandth: `Math.sin` is not the same to the last bit on every
  // engine, and a sample on the edge of a rounding goes either way.
  const number = /-?\d+(?:\.\d+)?/g;
  const a = was.match(number) ?? [];
  const b = made.match(number) ?? [];
  const near = (x, y) => Math.abs(x - y) <= (Number.isInteger(+x) && Number.isInteger(+y) ? 1 : 0.0011);
  const same = was.replace(number, "#") === made.replace(number, "#") && a.every((x, i) => near(x, b[i]));
  if (!same) {
    console.error("src/entities/gaitTable.ts is not what scripts/fit-gait.mjs makes: run `npm run gait` and commit it.");
    process.exit(1);
  }
  console.log("gait: the table is current.");
} else {
  writeFileSync(FILE, made);
  console.log(`gait: ${rows.length} strides -> src/entities/gaitTable.ts (${(made.length / 1024).toFixed(1)} kB)`);
}
