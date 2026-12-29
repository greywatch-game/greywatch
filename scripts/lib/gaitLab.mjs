/**
 * gaitLab.mjs — Real strides, out of a gait laboratory: fetches the marker
 * recordings the soldiers' walk and run are measured from and averages them to
 * ONE stride a speed (`averageStrides`), which `fit-gait.mjs --lab` commits as
 * `scripts/tables/gait-strides.json`.
 *
 * The recordings are two public sets by Fukuchi, Fukuchi and Duarte, CC BY 4.0
 * (`licenses/gait-data.md`): treadmill running at 2.5, 3.5 and 4.5 m/s and
 * treadmill walking at eight speeds, markers at 150 Hz, X forward, Y up, Z to
 * the right, millimetres. ~100 MB of them are wanted, so they are cached
 * (`node_modules/.cache/gait-lab`) and never committed. The walking set is one
 * 687 MB archive, and only the files wanted are read out of it, by range.
 *
 * What a stride is averaged to, everything in LEG LENGTHS (hip to knee to
 * ankle, off the subject's own standing trial) so it can be stood on a leg of
 * any size: where the right ankle is from the middle of the pelvis, how the
 * foot is pitched, and how the pelvis moves. The left leg's strides are
 * mirrored in, so the average leans to neither side.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const RUN = "https://api.figshare.com/v2/articles/4543435";
const WALK_ZIP = "https://ndownloader.figshare.com/files/68194516";
const WALK_INFO = "https://ndownloader.figshare.com/files/68504641";

/** Who is averaged: the first six young walkers, and six runners spread through the set. */
const WALKERS = ["01", "02", "03", "04", "05", "06"];
const RUNNERS = ["001", "004", "007", "010", "013", "016"];
const WALK_TRIALS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The speeds a stride is given at, m/s: the treadmill's own running, and four walks between its trials. */
const WALK_SPEEDS = [0.6, 1, 1.4, 1.8];
const RUN_SPEEDS = [["25", 2.5], ["35", 3.5], ["45", 4.5]];

const HZ = 150;
/** Samples in a stride. */
export const BINS = 64;

async function range(url, a, b) {
  const r = await fetch(url, { headers: { Range: a === null ? `bytes=-${b}` : `bytes=${a}-${b}` } });
  if (r.status !== 206) throw new Error(`${url} would not give a range (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

/** The archive's directory: every file's name, where it starts and how long it is, packed. */
async function zipIndex(url) {
  const tail = await range(url, null, 65557);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const size = tail.readUInt32LE(end + 12);
  const at = tail.readUInt32LE(end + 16);
  const dir = await range(url, at, at + size - 1);
  const files = [];
  for (let p = 0; p + 46 <= dir.length && dir.readUInt32LE(p) === 0x02014b50; ) {
    const name = dir.readUInt16LE(p + 28);
    files.push({
      name: dir.toString("utf8", p + 46, p + 46 + name).split("/").pop(),
      method: dir.readUInt16LE(p + 10),
      size: dir.readUInt32LE(p + 20),
      at: dir.readUInt32LE(p + 42),
    });
    p += 46 + name + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32);
  }
  return files;
}

/** Runs `jobs` six at a time. */
async function six(jobs) {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) await jobs[next++]();
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/** Everything wanted, in `dir`, fetching only what is not there. */
export async function fetchLab(dir) {
  mkdirSync(dir, { recursive: true });
  const have = (f) => existsSync(`${dir}/${f}`);
  const jobs = [];
  const save = (f, url) => async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    writeFileSync(`${dir}/${f}`, Buffer.from(await r.arrayBuffer()));
  };
  const runs = RUNNERS.flatMap((s) => [
    `RBDS${s}static.txt`,
    ...RUN_SPEEDS.map(([t]) => `RBDS${s}runT${t}markers.txt`),
  ]).filter((f) => !have(f));
  if (runs.length > 0) {
    const listed = new Map((await (await fetch(RUN)).json()).files.map((f) => [f.name, f.download_url]));
    for (const f of runs) jobs.push(save(f, listed.get(f)));
  }
  if (!have("WBDSinfo.csv")) jobs.push(save("WBDSinfo.csv", WALK_INFO));
  const walks = WALKERS.flatMap((s) => [
    `WBDS${s}static1.txt`,
    ...WALK_TRIALS.map((t) => `WBDS${s}walkT0${t}mkr.txt`),
  ]).filter((f) => !have(f));
  if (walks.length > 0) {
    const files = new Map((await zipIndex(WALK_ZIP)).map((f) => [f.name, f]));
    for (const f of walks) {
      jobs.push(async () => {
        const e = files.get(f);
        // The local header's own name and extra field come before the bytes.
        const b = await range(WALK_ZIP, e.at, e.at + e.size + 400);
        const from = 30 + b.readUInt16LE(26) + b.readUInt16LE(28);
        const raw = b.subarray(from, from + e.size);
        writeFileSync(`${dir}/${f}`, e.method ? inflateRawSync(raw) : raw);
      });
    }
  }
  await six(jobs);
  return jobs.length;
}

// --- a little geometry ---------------------------------------------------------

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
const unit = (a) => {
  const l = len(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (...p) => p.reduce((s, q) => add(s, q, 1 / p.length), [0, 0, 0]);
const real = (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);

/** The rigid move that best carries the points `a` onto `b` (Horn's quaternion). Markers drop out, so those lost are left out. */
function carry(a, b) {
  const seen = b.map((p, i) => real(p) && real(a[i]));
  const from = a.filter((_, i) => seen[i]);
  const to = b.filter((_, i) => seen[i]);
  if (from.length < 3) return () => [NaN, NaN, NaN];
  const ca = mid(...from);
  const cb = mid(...to);
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  from.forEach((p, k) => {
    const x = sub(p, ca);
    const y = sub(to[k], cb);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s[i * 3 + j] += x[i] * y[j];
  });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s;
  // Shifted so that the eigenvalue wanted is the one of greatest size.
  const shift = 2 * Math.sqrt(s.reduce((t, v) => t + v * v, 0));
  const n = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, yy - xx - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, zz - xx - yy],
  ];
  let q = [1, 0.01, 0.01, 0.01];
  for (let turn = 0; turn < 60; turn++) {
    const r = n.map((row, i) => row[0] * q[0] + row[1] * q[1] + row[2] * q[2] + row[3] * q[3] + shift * q[i]);
    const l = Math.hypot(...r);
    q = r.map((v) => v / l);
  }
  const [w, x, y, z] = q;
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
  return (p) => {
    const d = sub(p, ca);
    return [0, 1, 2].map((i) => cb[i] + m[i * 3] * d[0] + m[i * 3 + 1] * d[1] + m[i * 3 + 2] * d[2]);
  };
}

/** Both hip centres off the pelvis's four markers: Bell's shares of its breadth. Right, then left. */
function hips([ra, la, rp, lp]) {
  const front = mid(ra, la);
  const breadth = len(sub(ra, la));
  const z = unit(sub(ra, la));
  const f = sub(front, mid(rp, lp));
  const x = unit(add(f, z, -dot(f, z)));
  const y = cross(z, x);
  const c = add(add(front, x, -0.22 * breadth), y, -0.3 * breadth);
  return [add(c, z, 0.36 * breadth), add(c, z, -0.36 * breadth)];
}

function table(path) {
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  const head = new Map(lines[0].split("\t").map((s, i) => [s.trim(), i]));
  const rows = lines.slice(1).map((l) => l.split("\t").map((v) => (v.trim() === "" ? NaN : Number(v))));
  const at = (row, name) => {
    const i = head.get(`${name}X`);
    if (i === undefined) throw new Error(`${path} has no marker ${name}`);
    return [row[i], row[i + 1], row[i + 2]];
  };
  return { rows, at, head };
}

const PELVIS = ["R.ASIS", "L.ASIS", "R.PSIS", "L.PSIS"];
/** Which markers ride each limb, and which of the foot's is its heel. The two sets dress a leg differently. */
const DRESS = {
  run: {
    thigh: (s) => ["Top.Lateral", "Bottom.Lateral", "Top.Medial", "Bottom.Medial"].map((m) => `${s}.Thigh.${m}`),
    shank: (s) => ["Top.Lateral", "Bottom.Lateral", "Top.Medial", "Bottom.Medial"].map((m) => `${s}.Shank.${m}`),
    heel: (s) => `${s}.Heel.Bottom`,
  },
  walk: {
    // Two markers and the hip itself, which the pelvis's four place.
    thigh: (s) => [`${s}.GTR`, `${s}.Knee`],
    shank: (s) => [`${s}.Knee`, `${s}.HF`, `${s}.TT`, `${s}.Ankle`],
    heel: (s) => `${s}.Heel`,
  },
};

/** One treadmill trial, averaged to a stride. Null when it holds none. */
function trial(dir, staticFile, file, dress, speed) {
  const still = table(`${dir}/${staticFile}`);
  const S = (m) => {
    const p = still.rows.map((r) => still.at(r, m)).filter(real);
    return mid(...p);
  };
  const stillHips = hips(PELVIS.map(S));
  const rest = ["R", "L"].map((s, i) => ({
    thigh: [...dress.thigh(s).map(S), stillHips[i]],
    shank: dress.shank(s).map(S),
    knee: mid(S(`${s}.Knee`), S(`${s}.Knee.Medial`)),
    ankle: mid(S(`${s}.Ankle`), S(`${s}.Ankle.Medial`)),
    flat: pitch(S(dress.heel(s)), mid(S(`${s}.MT1`), S(`${s}.MT5`))),
  }));
  const leg = len(sub(stillHips[0], rest[0].knee)) + len(sub(rest[0].knee, rest[0].ankle));

  const moving = table(`${dir}/${file}`);
  const frames = moving.rows.map((r) => {
    const M = (m) => moving.at(r, m);
    const p = PELVIS.map(M);
    const h = hips(p);
    const c = mid(...h);
    const across = unit(sub(p[0], p[1]));
    const ahead = sub(mid(p[0], p[1]), mid(p[2], p[3]));
    const legs = ["R", "L"].map((s, i) => {
      const knee = mid(
        carry(rest[i].thigh, [...dress.thigh(s).map(M), h[i]])(rest[i].knee),
        carry(rest[i].shank, dress.shank(s).map(M))(rest[i].knee),
      );
      const ankle = carry(rest[i].shank, dress.shank(s).map(M))(rest[i].ankle);
      const heel = M(dress.heel(s));
      const toe = mid(M(`${s}.MT1`), M(`${s}.MT5`));
      return {
        ahead: ankle[0] - c[0],
        // Below its OWN hip, so a tipped pelvis is not read as a longer leg.
        below: h[i][1] - ankle[1],
        out: (ankle[2] - c[2]) * (i ? -1 : 1),
        pitch: pitch(heel, toe) - rest[i].flat,
        knee: Math.atan2(knee[0] - h[i][0], h[i][1] - knee[1]) - Math.atan2(ankle[0] - knee[0], knee[1] - ankle[1]),
        heelX: heel[0],
        toeX: toe[0],
      };
    });
    return {
      legs,
      rise: c[1],
      sway: c[2],
      yaw: Math.atan2(across[0], across[2]),
      list: Math.asin(across[1]),
      tilt: Math.atan2(-ahead[1], ahead[0]),
    };
  });

  const sums = {};
  let strides = 0;
  let steps = 0;
  const put = (k, bin, v) => {
    const c = (sums[k] ??= Array.from({ length: BINS }, () => [0, 0]));
    if (!Number.isFinite(v)) return;
    c[bin][0] += v;
    c[bin][1]++;
  };
  // Half the shortest stride there is at this speed, which no two reaches are closer than.
  const near = speed > 2 ? 25 : 35;
  for (const i of [0, 1]) {
    // A stride runs from one furthest reach of the boot to the next.
    const ends = [];
    for (let f = near; f < frames.length - near; f++) {
      const x = frames[f].legs[i].ahead;
      if (!(x > 0)) continue;
      let most = true;
      for (let k = f - near; k <= f + near && most; k++) most = !(frames[k].legs[i].ahead > x);
      if (most && f - (ends.at(-1) ?? -1e9) > near) ends.push(f);
    }
    const turn = i ? -1 : 1;
    for (let e = 0; e + 1 < ends.length; e++) {
      const n = ends[e + 1] - ends[e];
      if (n < 0.45 * HZ || n > (speed > 2 ? 1.1 : 2.6) * HZ) continue;
      const some = frames.slice(ends[e], ends[e + 1]);
      const mean = (get) => {
        const v = some.map(get).filter(Number.isFinite);
        return v.reduce((s, x) => s + x, 0) / v.length;
      };
      const rise = mean((f) => f.rise);
      const sway = mean((f) => f.sway);
      const tilt = mean((f) => f.tilt);
      strides++;
      steps += (2 * HZ) / n;
      some.forEach((f, k) => {
        const bin = Math.min(BINS - 1, Math.floor((k / n) * BINS));
        const l = f.legs[i];
        const after = frames[ends[e] + k + 1]?.legs[i];
        put("ahead", bin, l.ahead / leg);
        put("below", bin, l.below / leg);
        put("out", bin, (l.out + (f.sway - sway) * turn) / leg);
        put("pitch", bin, l.pitch);
        put("knee", bin, l.knee);
        // How fast the boot goes over the belt at its slower end, which is how it is known to be down.
        const belt = speed * 1000;
        put("slip", bin, after ? Math.min(Math.abs((after.heelX - l.heelX) * HZ + belt), Math.abs((after.toeX - l.toeX) * HZ + belt)) / belt : NaN);
        put("rise", bin, (f.rise - rise) / leg);
        put("sway", bin, ((f.sway - sway) * turn) / leg);
        put("yaw", bin, f.yaw * turn);
        put("list", bin, f.list * turn);
        put("tilt", bin, f.tilt - tilt);
      });
    }
  }
  if (strides === 0) return null;
  const curves = Object.fromEntries(Object.entries(sums).map(([k, c]) => [k, c.map(([s, n]) => s / n)]));
  return { speed, strides, cadence: steps / strides, leg: leg / 1000, curves };
}

/** How far a foot's toe is up of its heel, radians. */
function pitch(heel, toe) {
  return Math.atan2(toe[1] - heel[1], toe[0] - heel[0]);
}

const mix = (a, b, t) => a + (b - a) * t;

/** Several strides as one, each counted once whoever's it is. */
function average(all, speed) {
  const over = (get) => all.reduce((s, x) => s + get(x), 0) / all.length;
  return {
    speed,
    people: all.length,
    strides: all.reduce((s, x) => s + x.strides, 0),
    cadence: over((x) => x.cadence),
    leg: over((x) => x.leg),
    curves: Object.fromEntries(
      Object.keys(all[0].curves).map((k) => [k, all[0].curves[k].map((_, i) => over((x) => x.curves[k][i]))]),
    ),
  };
}

/** The lab's files in `dir`, as one averaged stride a speed, slowest first. */
export function averageStrides(dir) {
  const speeds = new Map();
  for (const line of readFileSync(`${dir}/WBDSinfo.csv`, "utf8").split(/\r?\n/)) {
    const c = line.split(",");
    if (/walkT\d+\.c3d$/.test(c[1] ?? "")) speeds.set(c[1].replace(".c3d", ""), Number(c[11]));
  }
  const walkers = WALKERS.map((s) =>
    WALK_TRIALS.map((t) => trial(dir, `WBDS${s}static1.txt`, `WBDS${s}walkT0${t}mkr.txt`, DRESS.walk, speeds.get(`WBDS${s}walkT0${t}`)))
      .filter(Boolean)
      .sort((a, b) => a.speed - b.speed),
  );
  const out = WALK_SPEEDS.map((v) => {
    const all = [];
    for (const trials of walkers) {
      // Between the two trials either side of the speed, and nobody is asked for a pace they did not walk at.
      const i = trials.findIndex((t) => t.speed >= v);
      if (i <= 0) continue;
      const [a, b] = [trials[i - 1], trials[i]];
      const t = (v - a.speed) / (b.speed - a.speed);
      all.push({
        strides: a.strides + b.strides,
        cadence: mix(a.cadence, b.cadence, t),
        leg: a.leg,
        curves: Object.fromEntries(Object.keys(a.curves).map((k) => [k, a.curves[k].map((x, n) => mix(x, b.curves[k][n], t))])),
      });
    }
    return average(all, v);
  });
  for (const [tag, v] of RUN_SPEEDS) {
    out.push(
      average(
        RUNNERS.map((s) => trial(dir, `RBDS${s}static.txt`, `RBDS${s}runT${tag}markers.txt`, DRESS.run, v)).filter(Boolean),
        v,
      ),
    );
  }
  return out;
}
