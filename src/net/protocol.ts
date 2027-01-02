/**
 * net/protocol.ts — The wire format, and with its local twin (`localWire.ts`,
 * a match the page hosts) the only modules of `net/` the multiplayer server
 * imports.
 * Owns: every message shape, the tick/rate constants both sides must agree on,
 * and the slot/entity vocabulary. Pure types and plain constants — no Babylon,
 * no DOM, no `CONFIG`, nothing with a side effect. It is imported by a Node
 * process and by a browser, so anything that cannot run in both does not
 * belong here.
 * Invariants: the server is the authority for everything in a `Snapshot`; a
 * client may only ever ASK (`ClientMessage`), never assert. A client's claimed
 * hit is a hint the server re-resolves, never a fact — see `docs/multiplayer.md`.
 * Vectors cross the wire as plain `[x, y, z]` tuples rather than `Vector3`,
 * so the wire's spelling is the protocol's and never a class's: a Babylon
 * `Vector3` serialized as `_x`/`_y`/`_z` and `src/math`'s as `x`/`y`/`z`
 * (`BABYLON_EXIT.md` X6.1e searched for either reaching the wire, and none
 * does), and neither `JSON.stringify` nor a `DataView` encoder has any
 * business knowing which.
 *
 * The one import in the file is a TYPE, and it is allowed for the reason the
 * ban above exists: `import type` is erased, so `ScoreKind` costs this module
 * no runtime edge to `CONFIG` while keeping the awards the wire can name and
 * the awards the game can pay a single declaration (`config/score.ts`).
 *
 * Encoding is JSON today. Every message is a flat object with short, fixed
 * fields precisely so that swapping in a binary encoder later is a change to
 * `encode`/`decode` and to nothing that calls them.
 */
import type { MateState } from "../entities/squads";
import type { DamageKind } from "../systems/CombatSystem";
import type { ScoreKind } from "../systems/ScoreBook";
import type { DeathCause } from "../systems/killRules";

/**
 * Protocol version. Bumped on any incompatible change; a mismatch is refused.
 *
 * 3 is spawn selection. It is a version bump rather than a silent addition
 * because the change is to who ACTS FIRST: a version-3 server deploys a person
 * only once they have asked, so a version-2 client — which never sends
 * `deploy` — would sit dead in a live match forever, alive on its own screen
 * and absent from everyone else's. Refusing it at the handshake turns that into
 * a sentence the lobby can print.
 *
 * 4 is armour, and it is a version bump for a sharper reason than 3 was. Every
 * field it adds is additive in the ordinary sense — a client that ignores
 * `Snapshot.vehicles` draws no hulls and sends no `mount` — but what it would
 * be ignoring is a seven-metre SOLID object that the authority is driving
 * across the map, shooting people with, and stopping rounds on. An older
 * client in a version-4 match would be killed by a shell out of an empty
 * street and would watch its own bullets stop in mid-air. That is not a
 * degraded picture, it is a different game, so the handshake refuses it.
 *
 * 5 is the SECOND SEAT, and it is a bump for 4-s reason rather than 3-s. A
 * hull now holds a driver and a gunner, so the fields it adds are additive to
 * read (`by2`, `mgy`/`mgp`, the optional `seat` on a mount) — but a
 * version-4 client would send `move` while sitting on a cupola gun, believe
 * it had the sticks after being granted the gun, fire the wrong weapon down
 * the wrong axis, and be shot at by a machine gun no hull on its screen is
 * carrying. Every one of those is the authority and the client disagreeing
 * about what a person is doing rather than about what they can see, which is
 * the line a version bump is for.
 *
 * 6 is the ROSTER TABLE growing to forty-eight, and it is a bump because it
 * changes what a NUMBER MEANS rather than adding a field. A slot is still a
 * slot, but team 1's block now begins at 24 on every map instead of at the
 * team's own size, and a round carries only the slots its map fields — so a
 * version-5 client, whose pool is sixteen bodies indexed 0-15, would draw
 * every friendly and nobody on the other side, on every map. Its own slot
 * could be one it has no body for. That is the authority and the client
 * disagreeing about who is in the round, which is squarely what a bump is for.
 * See `server/Roster.ts`.
 *
 * 7 is the HELICOPTER, and — exactly as 6 was — it is a bump about what a
 * number means rather than about a field. No message shape moved: a hull's
 * position has always carried a `y` and `VehicleState` has always been indexed
 * by `i`. What changed is what `i` INDEXES. A hardstanding's identity on the
 * wire is its place in `MapLayout.vehicles`, and Sarab's list goes from four
 * entries to six with the new pads emitted inside the per-yard loop, so every
 * index from 2 up now names a different vehicle. A version-6 client would draw
 * team 1's tank where a helicopter is, index past the end of the fleet for the
 * last two, and — worse — fail to build the fleet at all, because `kindOf` on a
 * stale bundle has no row for the kind its layout names. There is no emission
 * order that avoids the shift and the generator should not be contorted to try
 * for one. See `docs/vehicles.md`, "What a map owes".
 */
export const PROTOCOL_VERSION = 7;

/**
 * The longest display name a client may claim, in characters.
 *
 * Here rather than in `CONFIG` because both ends need it: the server TRUNCATES
 * to it (a bound the client cannot talk its way past) and the lobby's name
 * field stops there, so what a player types is what they get rather than
 * something silently shortened on arrival.
 */
export const MAX_NAME_LENGTH = 20;

/**
 * How often the server steps the simulation.
 *
 * 60 rather than 30 because every round in this game is hitscan and the
 * authority re-resolves each one against rewound positions: the rewind can only
 * be as fine as the history, and 16 ms of granularity is half of 33 ms of
 * error on a strafing target. It is affordable — `npm run simulate` runs a
 * sixteen-bot round at roughly a thousand ticks a second on one core, so a live
 * match at 60 Hz costs a few percent of it.
 */
export const TICK_HZ = 60;

/**
 * How often the server broadcasts a snapshot. Must DIVIDE `TICK_HZ` — a
 * fractional ratio makes the broadcast alternate between two tick spacings, and
 * a client interpolating on the assumption of an even cadence renders that as a
 * limp.
 */
export const SNAPSHOT_HZ = 20;

/** How often a client uploads its own movement. */
export const INPUT_HZ = 20;

/**
 * The longest frame a client steps its own body by, in seconds: a longer
 * frame is clamped to it (`Game.tick`), and the time past it is simply not
 * walked.
 *
 * **Part of the wire's contract rather than a client's tuning**, because the
 * authority prices a sample on it: a peer's FIRST stamped `move` has no
 * earlier stamp to be measured against, so what it may honestly cover is one
 * upload interval plus the most a single frame could overshoot it — this
 * (`FIRST_STAMP_GAP`, `server/Match.ts`). A client that stepped longer frames
 * would have its honest first walk refused as `speed`; one that stepped
 * shorter merely leaves the budget unspent.
 */
export const MAX_FRAME_DT = 0.05;

/** How much position history the server keeps per combatant, for rewind. */
export const REWIND_WINDOW_MS = 400;

/** A world position or direction on the wire. */
export type Vec3 = [x: number, y: number, z: number];

/** 0 = Valeguard, 1 = Redline — the same indices `CONFIG.teams` uses. */
export type NetTeam = 0 | 1;

// --- lobby ----------------------------------------------------------------

/**
 * One match as the lobby lists it.
 *
 * The only shape here that does NOT travel over the WebSocket — it is the body
 * of `GET /matches`, fetched before there is a socket at all. It lives in this
 * module anyway, because the rule is that a shape both ends must agree on is
 * declared once, and "the server writes it, the client parses it" is exactly
 * that. A client picks a row and sends its `id` back as `Join.matchId`.
 *
 * `slots` is on the wire rather than assumed to be sixteen: a client drawing
 * "3 / 16" from its own `CONFIG.bots.perTeam` would draw the wrong denominator
 * against a server built with a different one, and the row would be a lie in
 * the one place a player is choosing between servers. It is how many PEOPLE the
 * match seats — `Roster.capacity`, sixteen on every map — and deliberately not
 * how many bodies are in the round, which on Sarab is forty-eight and is not a
 * number anybody can join into.
 */
export interface MatchSummary {
  id: string;
  /** Which map is standing, so a lobby row can name it. */
  mapId: string;
  humans: number;
  slots: number;
  /**
   * Whether this match fields bots at all — see `Join.bots`.
   *
   * On the summary rather than derivable from the numbers beside it, because
   * nothing else here can say it: a botless match with three people in it lists
   * as `3 / 16` exactly as an ordinary one does, and the difference between the
   * two is thirteen bodies that will never arrive. It is the one fact about a
   * row a player cannot find out by joining and looking, since an empty street
   * is also what a round between two people looks like from a spawn.
   *
   * Optional and absent means YES, which is what every server that predates
   * this field ran and what every match on one of them is.
   */
  bots?: boolean;
  /**
   * `empty` — built, nobody in it, the world may already be disposed.
   * `live` — a round is being simulated.
   * `rotating` — the round ended and the next map is being built.
   */
  state: "empty" | "live" | "rotating";
}

/**
 * The body of `GET /matches`.
 *
 * It carries the server's protocol version even though every row is otherwise
 * about matches, because this is the FIRST thing a client asks and therefore
 * the cheapest place to discover a version mismatch. Learning it here means the
 * lobby can say "this server is running a newer build, reload" instead of
 * offering rows that all fail at the socket with a message nobody sees.
 */
export interface MatchList {
  protocol: number;
  /** True when the server will not create any more matches. */
  full: boolean;
  matches: MatchSummary[];
}

// --- roster ---------------------------------------------------------------

/**
 * Who is in a roster slot.
 *
 * The roster is a fixed 48 slots and a slot is never created or destroyed — it
 * only changes who feeds it. That is what makes "start without a full lobby"
 * and "backfill a leaver with a bot" the same mechanism rather than two.
 *
 * A ROUND fields the standing map's `MapLayout.perTeam` out of each team's
 * block, and `RosterMessage` carries only those — so a client is told about
 * sixteen slots on four of the five maps and forty-eight on Sarab, and never
 * about a body nobody can see. Of the 48 only the first eight of each block may
 * ever hold a person, which is what keeps a rotation from having to evict
 * anybody. See `server/Roster.ts`.
 */
export type SlotOccupant =
  | {
      kind: "bot";
      /**
       * This bot carries a rocket launcher (`Bot.launcher`), so its body is
       * drawn with the tube slung across its back. Present (true) on those
       * bots only and absent on every other: a fact about the POOL SLOT, fixed
       * for the life of the match, so it rides the roster rather than every
       * snapshot. A person in the slot is not that bot and carries nothing.
       *
       * Additive, and no `PROTOCOL_VERSION` bump: an older client ignores it
       * and draws no tube, which is what a client of a server always drew; a
       * newer client against an older server draws none either. Nothing it
       * says reaches an outcome.
       */
      launcher?: boolean;
    }
  | { kind: "human"; peerId: string; name: string };

export interface SlotState {
  /**
   * Stable index into the roster table, 0..47. Also the entity id on the wire,
   * the `ScoreBook` row and the `pings` index — which is why it is the table's
   * number rather than the round's, and why the arrays indexed by it are sent
   * at full length while `RosterMessage.slots` is not.
   */
  index: number;
  team: NetTeam;
  occupant: SlotOccupant;
}

// --- snapshots ------------------------------------------------------------

/**
 * One combatant as the client needs to draw it.
 *
 * Deliberately identical for a bot and a remote human: the client pools one
 * `NetSoldier` per slot and never learns which it is drawing. Everything that
 * differs between them is the server's problem.
 */
export interface EntityState {
  /** Roster slot index. */
  i: number;
  /** Feet. */
  p: Vec3;
  /** Where it looks, radians. */
  yaw: number;
  /** Where its feet point, radians — see `Bot`'s yaw/bodyYaw split. */
  bodyYaw: number;
  /** Torso pitch, radians. */
  pitch: number;
  /**
   * 0..1, how much of a walk cycle to play.
   *
   * The WEIGHT, not the phase. A client advances its own stride from this, so
   * the free-running cycle costs no bandwidth and cannot judder when a packet
   * is late — the leg is somewhere sensible either way.
   */
  moving: number;
  alive: boolean;
  /** Collapse tween progress, 0 while alive. */
  dead: number;
  /** Set on the tick it fired, for the muzzle flash and the tracer. */
  fired?: boolean;
  /**
   * Stance, 0 standing .. 1 fully crouched. Absent means standing, which is
   * most bodies most of the time — people and bots alike take the stance, and
   * both are sent the same way.
   *
   * **The authority's own blend, not the key a client is holding**, and that is
   * the point of sending a number rather than the boolean the client already
   * sends up. `SimPlayer` eases this exactly as `Player.syncCombatant` does,
   * and drops the eye and the hit sphere along it; a client draws the body from
   * the same number and puts its local copy of those spheres in the same place.
   * So what an observer aims at and what the server rewinds are the same shape
   * at the same instant, including halfway through the quarter-second the
   * stance takes to change. Sent as the boolean instead, every client would run
   * its own blend against the authority's and disagree with it for that whole
   * window — a 0.5 m disagreement about where a head is.
   *
   * Additive, like `fired` and `present`: an older client ignores it and draws
   * what it drew before the field existed, so no `PROTOCOL_VERSION` bump.
   */
  crouch?: number;
  /**
   * Under fire: hit, or a round close by, in the last few seconds
   * (`CONFIG.conquest.squadSpawn.underFire`). Present (true) only while it is,
   * and only on a body of the RECEIVER's own side (`Match.sendSnapshot`).
   * It shows a squadmate in trouble while you are ALIVE (`SquadHud`); whether one
   * may be come back in on is `SquadMessage`'s, and nothing reads this for it.
   *
   * Additive: an older client ignores it, and an older server never sends it and
   * never honours `DeployMessage.mate` either.
   */
  pinned?: boolean;
}

/**
 * One grenade in the air, as the client needs to draw it.
 *
 * **State and not an event**, which is the whole of the design here. A throw
 * announced once and simulated on each client would be sixteen ballistic
 * solves off one message — and they would not agree: the flight is integrated
 * per frame against a frame time nobody shares, and a bounce multiplies the
 * disagreement rather than damping it. The grenade would come to rest at your
 * feet on your screen and go off three metres away, because the blast is the
 * authority's and always has been. So the position is sent at the snapshot
 * cadence like everything else that moves, and interpolated behind the same
 * clock — see `net/NetGrenades`.
 *
 * Additive, like `fire` and `scores`: an older client ignores the field and
 * sees exactly what it saw before it existed, a newer client against an older
 * server draws nothing, and neither is a protocol break — hence no version
 * bump.
 */
export interface GrenadeState {
  /**
   * Names the FLIGHT, not a pool slot: monotonic on the server and never
   * reused, so a client can key a sample buffer on it. See `Grenade.id` in
   * `GrenadeSystem` for what reuse would draw.
   */
  i: number;
  p: Vec3;
  /**
   * The thrower's roster slot, or -1 for one nobody on the roster threw.
   *
   * On the wire so that the one client who must NOT draw this can tell: the
   * thrower has watched their own copy leave their own hand since the frame
   * they threw it, a round trip before this arrived, and drawing the
   * authority's as well would put two grenades in the air for one throw.
   */
  by: number;
  /**
   * Seconds of fuse left, so the pip blinks in step with the thrower's own —
   * see `pipLit`. It falls linearly, which is what makes lerping it between
   * two samples exact rather than merely close. A molotov has no fuse and
   * sends its flight backstop instead, which nothing draws.
   */
  fuse: number;
  /**
   * What is flying: `"molotov"` for a bottle, ABSENT for a frag — which is
   * what every grenade on this wire was before there was a second kind, so an
   * older server reads as frags and an older client draws a bottle as one.
   * Additive, and no `PROTOCOL_VERSION` bump. Anything that is not a known
   * throwable is drawn as a frag.
   */
  k?: string;
}

/**
 * One hull on the field, as the client needs to draw it.
 *
 * **State and not a drive**, for `GrenadeState`'s reason carried one scale up:
 * a tank is the heaviest thing in the game to simulate and the easiest to
 * disagree about, so what travels is where it ENDED UP rather than what its
 * sticks were doing. Sixteen clients integrating one throttle against sixteen
 * frame times, over a heightfield, through `moveWithCollisions`, would put the
 * hull in sixteen places inside a second — and unlike a grenade, this one is
 * solid, so the disagreement would be about which rounds hit a wall.
 *
 * **A driver is the one exception, and it is the same exception movement
 * already is.** The person actually holding the sticks simulates their own
 * hull exactly as they simulate their own body, reports it through
 * `DriveMessage`, and the authority validates the step and relays it. So the
 * driver has no latency on their own vehicle, everybody else is a tenth of a
 * second behind it, and the server is the only thing that ever decides what
 * the hull hit — which is the trade `docs/multiplayer.md` argues for movement,
 * applied to the one other thing a person can be inside.
 *
 * What is deliberately NOT here is the picture: no pitch, no roll, no heave,
 * no track run, no antenna bend. Every one of those is a fact about the ground
 * the hull is standing on, and every client holds the identical collider world
 * and heightfield — so `Vehicle.updateRemote` derives them locally off the
 * position that did arrive, which is both cheaper than sending them and more
 * stable than interpolating them. See `docs/vehicles.md`.
 */
export interface VehicleState {
  /**
   * Which hardstanding this hull belongs to — its index in
   * `GameMap.vehicleSpawns`, and its identity for the whole round.
   *
   * A hull is never created or destroyed inside a round: it is live, it is a
   * wreck, or it is away being rebuilt, and the same index comes back with the
   * fresh one. That is `SlotState.index`'s bargain applied to armour, and it
   * is what lets a client pool one `Vehicle` per hardstanding and never learn
   * that the hull it is drawing is a different one.
   */
  i: number;
  /** Feet — where the tracks rest, matching `Vehicle.position`. */
  p: Vec3;
  /** The hull's heading, radians. */
  yaw: number;
  /** Where the GUN points, in WORLD radians. Never the hull's. */
  tyaw: number;
  /** The gun's elevation, radians. */
  gun: number;
  /**
   * Where the CUPOLA gun points, in WORLD radians, and its own elevation.
   *
   * Two more angles rather than a delta off `tyaw`, because that is what they
   * ARE: `Vehicle` holds this gun's bearing in the world exactly as it holds the
   * turret's, so that traversing one does not drag the other — which is the
   * whole of what makes the second seat a second seat. Sending a difference
   * would be re-deriving on both sides a number neither side holds.
   *
   * They are on every snapshot beside the turret's rather than sent only when
   * somebody is on the gun, for `hp`'s reason: a client that had to remember
   * the last stated angle across the frames nobody mentioned it would draw a
   * gun that snapped whenever a gunner sat down.
   */
  mgy: number;
  mgp: number;
  /**
   * False for a wreck. A hull that has been taken away entirely is simply
   * ABSENT from the array, which is `GrenadeState`'s rule and reads the same
   * way: a client hides whatever it was not told about this snapshot.
   */
  alive: boolean;
  /**
   * What is left of it, in the same points `CONFIG.vehicles.tank.maxHealth`
   * counts.
   *
   * **The one health on the wire that is not addressed to one person**, and
   * the exception is deliberate rather than an oversight of the rule `damage`
   * follows. A player's pool is private because knowing who is hurt is the
   * read a wallhack wants; a hull's is public because it is the gauge on the
   * driver's own HUD and because armour is the most conspicuous object in the
   * round — everybody can see it burning, and how many more rockets it will
   * take is a decision the fight is supposed to be able to make.
   *
   * It is sent as state rather than derived from `damage` events for
   * `ScoresMessage`'s reason: a client that added up the blows it happened to
   * hear would show a different tank on every screen.
   */
  hp: number;
  /**
   * The roster slot sitting in this hull's GUNNER seat, or -1.
   *
   * `by`'s twin, and a second field rather than an array for the reason the
   * seats are two constants rather than a list: the two are not
   * interchangeable, and every question a client asks names one of them. It is
   * what the eviction prompt and the seat-swap prompt are both derived from,
   * and what stops a body being drawn standing in the street while it is
   * sitting on a cupola.
   */
  by2: number;
  /**
   * The roster slot sitting in this hull's DRIVER seat, or -1 for an empty
   * one.
   *
   * **The single source for occupancy, and it is on the HULL rather than on
   * the body**, because both questions a client asks are the hull's: may I get
   * into that one, and is the man in that slot drawn standing up. Carried on
   * `EntityState` as well it would be two copies of one fact, and the copy
   * that went stale would be the one deciding whether a body is on screen.
   *
   * It is also the filter the driver's own client reads: a hull with this
   * client's slot on it is one it is already simulating, and drawing the
   * authority's copy as well would be two tanks a tenth of a second apart —
   * exactly the trap `GrenadeState.by` exists for.
   */
  by: number;
}

/**
 * One rocket in the air.
 *
 * The THIRD thing in this game that is not hitscan, and it is on the wire for
 * `GrenadeState`'s reason exactly: it takes the better part of a second to
 * arrive, so it is state at the snapshot cadence rather than a launch
 * announced once and re-flown on sixteen machines that would each detonate it
 * somewhere else.
 *
 * There is no fuse and no bounce here because a rocket has neither — it flies
 * straight, it goes off on what it touches, and it is gone. `dir` rides along
 * so a client can point the body down its own flight without differencing two
 * samples, which at a hundred metres a second is a rocket that flickers
 * between headings whenever a packet is late.
 */
export interface RocketState {
  /** Names the FLIGHT, monotonic and never reused — see `GrenadeState.i`. */
  i: number;
  p: Vec3;
  dir: Vec3;
  /** The shooter's roster slot, or -1. The one client that must not draw it. */
  by: number;
}

/**
 * One mine on the ground.
 *
 * Sent in a message of its OWN rather than on the snapshot, and that is the
 * `ScoresMessage` trade rather than a special case: a mine moves exactly
 * never, so twenty copies a second of sixteen unchanging positions is the one
 * shape the wire should not take. `Match` watches `AntiTankSystem.version` and
 * re-sends the whole list when it moves, which is a handful of times a round.
 *
 * Whole rather than incremental for that class's reason as well: a dropped
 * message is corrected by the next one, and a client joining mid-round is
 * right on arrival instead of missing every mine laid before it connected.
 */
export interface MineState {
  /** Pool index — an identity only for the length of one message. */
  i: number;
  p: Vec3;
  /** Whose it is, so a client can tell a mine it may walk over from one it may not. */
  team: NetTeam;
  /**
   * The layer's roster slot, or -1 for one nobody on the roster laid.
   *
   * `GrenadeState.by`'s field doing a different job: nothing here is filtered
   * on it, because a mine is not predicted locally and there is no second copy
   * to suppress. What it is for is the COUNT on the layer's own HUD — the
   * per-owner cap retires your oldest when you lay a third, so how many of
   * yours are on the field is a number you are making a decision with.
   */
  by: number;
  /** True once it will actually go off. Dark until then, which is the whole tell. */
  armed: boolean;
}

/** A control point, mirrored onto the client's `ConquestSystem`. */
export interface PointState {
  id: string;
  owner: NetTeam | null;
  meter: number;
  contested: boolean;
  /**
   * Bodies inside the zone this tick, per team — the authority's count, for
   * the same reason the ping is: a client can see only what it is drawing,
   * and what it is drawing is a tenth of a second behind the tick that
   * decided `contested`.
   *
   * It carries no more than `contested` already does — that flag says both
   * sides are standing on the flag, and a snapshot puts every body's position
   * on every screen regardless — but three things on the client read
   * occupancy rather than the flag: the capture panel's enemy count, the
   * CAPTURING/LOSING word beside it, and the ring's capturing pulse. Without
   * it they read a `[0, 0]` no netplay frame ever writes, and the panel
   * announces a contest against nobody.
   *
   * Additive, like `fire` and `grenades`: an older client ignores it, and a
   * newer client against an older server counts the zero it counted before
   * the field existed — so no `PROTOCOL_VERSION` bump.
   */
  present?: [number, number];
}

export interface Snapshot {
  t: "snap";
  /** Server tick this was taken on. */
  tick: number;
  /** Server clock in ms, for the client's offset estimate. */
  now: number;
  entities: EntityState[];
  points: PointState[];
  tickets: [number, number];
  /**
   * Grenades in the air, and ABSENT when there are none — which is most ticks.
   * A snapshot goes out twenty times a second and a grenade is a rare thing,
   * so the empty array is worth not sending; a client reads the missing field
   * as "nothing is flying", which is also what an older server means by it.
   */
  grenades?: GrenadeState[];
  /**
   * Every hull the map has, and ABSENT on the maps that state none — which is
   * two of the four shipped, and every netplay round before armour existed.
   *
   * Present in FULL rather than only when something changed, unlike the mines
   * next door: a hull that is being driven changes every tick, and the two or
   * three of them a map states are a few dozen bytes against a snapshot
   * carrying sixteen bodies. What absence means is "this round has no armour
   * in it", which is exactly what a client that has never been sent the field
   * should draw.
   */
  vehicles?: VehicleState[];
  /** Rockets in the air, absent when there are none — see `grenades`. */
  rockets?: RocketState[];
}

// --- events ---------------------------------------------------------------

/**
 * Things that happen at an instant rather than being a state.
 *
 * Separate from the snapshot because a snapshot is lossy by design — a client
 * that misses one interpolates past it and loses nothing, whereas a missed kill
 * is a killfeed line that never appears. Events are queued per client and
 * cleared on acknowledgement.
 */
export type ServerEvent =
  /**
   * A body went down, whoever it belonged to and whoever put it there.
   *
   * `from`, `amount` and `kind` are the killing blow's origin, size and nature
   * — the same triple `damage` carries, and for the same reason on the far
   * side: they are what a client throws the corpse with. Without the first
   * every death would be a body lifted straight up, because a zero-length
   * direction is all `RagdollSystem.applyImpulse` would have to work from; without
   * the last every death would be a body folding where it stood, including the
   * ones a grenade landed under. They are on the KILL rather than on the
   * snapshot because a death is an instant and a snapshot is a state — sending
   * a bearing every tick for the one tick it matters is the trade this event
   * type exists to avoid.
   *
   * Raised exactly once per death, for a bot and a person alike. `Match` is
   * where the two paths converge and where that "exactly once" is argued.
   */
  | {
      e: "kill";
      /**
       * The TEAM that killed, or **-1 for a death with no killer at all**.
       *
       * The team is derived rather than carried because friendly fire is
       * excluded by construction, so the side that killed a person is always
       * the other one. `world/leash.ts` is the one death that breaks the
       * premise instead of the derivation: nobody shot a player who walked out
       * of the map, and -1 is how the feed is told to say so rather than blame
       * the enemy for it. A client must guard before indexing `CONFIG.teams`.
       */
      killer: number;
      victim: number;
      headshot: boolean;
      from: Vec3;
      amount: number;
      /**
       * OPTIONAL, and absent reads as `bullet` — which is what a server built
       * before a blast could throw a body sends, and what every death on the
       * wire meant then. A client must never require it.
       */
      kind?: DamageKind;
    }
  /**
   * A blow one player took: how big, which way it came from, and what it left
   * them on.
   *
   * **Addressed to the victim.** It is the only message in the protocol that
   * carries a health at all — see `docs/multiplayer.md` on why one is enough —
   * so broadcasting it published every player's exact pool to every client,
   * live, with the bearing they were shot from beside it. `victim` stays on the
   * wire and the client still checks it, for the reason `hit` below does.
   */
  | {
      e: "damage";
      victim: number;
      amount: number;
      from: Vec3;
      health: number;
      /** As `kill`'s: optional, and absent is a round. */
      kind?: DamageKind;
      /**
       * `false` for the one blow NOBODY dealt — the leash's, `kill`'s
       * `killer: -1` — whose `from` is then a placeholder (the origin) and no
       * bearing: no damage arc points at it and no death cam is thrown off
       * it. Absent is a blow somebody dealt, which is every blow an older
       * server sends and every other blow this one does; additive, and an
       * older client reads the placeholder as it always has, so no
       * `PROTOCOL_VERSION` bump.
       */
      dealt?: false;
    }
  /**
   * A round cracked past this client's own head without connecting.
   *
   * **Addressed to the victim**, and the most private thing in the protocol
   * after `damage`: it says a named player was very nearly hit, which is the
   * read a wallhack wants and is nobody's business but theirs. It carries no
   * victim field for that reason — the only client it is ever sent to is the
   * one it happened to, so there is nothing for a guard to compare. (`hit` and
   * `damage` keep theirs because they predate being addressed and an older
   * server still broadcasts them; nothing has ever broadcast this.)
   *
   * `at` is the round's point of CLOSEST APPROACH, which is what the crack past
   * an ear physically is — not the shooter, and not wherever the round
   * eventually stopped. Offline this is `CombatSystem.onNearMiss`'s third
   * argument, and it is the same number here: the authority is the only thing
   * in a match that resolves anybody else's rounds, so it is the only thing
   * that can say a round went past you. Without it a networked player has no
   * warning at all that the fire is meant for them.
   *
   * Additive: an older client has no case for it, a newer one against an older
   * server simply never hears one.
   */
  | { e: "nearmiss"; at: Vec3 }
  /**
   * A throw, a rocket or a mine this client asked for was REFUSED, so the
   * one it booked is given back.
   *
   * **Addressed to the thrower**, `nearmiss`'s way and for the same reason:
   * it is the answer to their own ask and nobody else's business. A client
   * PREDICTS its pouch — it spends the grenade, the rocket or the mine as it
   * asks, a round trip before the authority decides — so a refusal it never
   * heard of would leave its count one short of the authority's until the
   * body died. Sent only while the body is ALIVE (a dead one's pouch is
   * refilled by its next kit) and never for an empty pouch, since the two
   * counts move together and empty means empty on both sides. The give-back
   * is capped at what the kit carries, so an answer the client did not need
   * cannot overfill it.
   *
   * Additive: an older client has no arm for it and keeps the drift it always
   * had, and a newer one against an older server simply never hears one — so
   * no `PROTOCOL_VERSION` bump.
   */
  | { e: "refused"; item: "grenade" | "rocket" | "mine" }
  /**
   * A round the authority agrees landed — the shooter's own hitmarker, arriving
   * a round trip after the prediction it either claims or corrects.
   *
   * **Addressed to the shooter.** Everything not marked that way here is public
   * by nature: a client needs the kills, the captures and the blasts to draw the
   * same round as everyone else. This one is feedback about one person's
   * trigger, and broadcasting it handed every client a live feed of who was
   * hitting whom — including `killed`, which says a body is going down a tick
   * before the snapshot shows it. `Match` sends it to one peer; the client still
   * checks `shooter`, because the two halves deploy separately and an older
   * server broadcasts it with this same shape.
   *
   * **`cause` says WHAT landed, and absent is a ROUND** — the only cause an
   * older server sends, and the only one a client predicts in full
   * (`HitCredits`). The others are the shooter's feedback for what nothing on
   * the page resolves: a grenade's or a mine's
   * BLAST on a body, a burn that KILLED, a body under the TRACKS, and a hull
   * gun's round that KILLED — the page predicts a shell's and a belt's hit,
   * and only the kill is the authority's to add. Each is sent only where the
   * shooter's screen owes it a mark, so a burn ticking four times a second
   * sends nothing until it kills. Only a cause-less `hit` is a round's
   * VERDICT, and only that one may claim a `HitCredits` credit.
   *
   * **The causes arrived without a `PROTOCOL_VERSION` bump, and that has one
   * cost, during a rolling deploy alone.** An older client has no `cause` to
   * read, so it takes every `hit` for a round's verdict: one landing while a
   * rifle round's credit is pending is paired off against it, the marker it
   * owed is swallowed, and the rifle's own verdict then finds no credit and
   * marks again — one wrong marker, late. Nothing else on that client moves:
   * no state, no score, no body is decided by a `hit`, so the two ends never
   * disagree about the round or about what a person is doing — the line a
   * bump is for (3 to 7, above). A bump would instead refuse every older
   * page at the handshake until it reloaded — a match nobody on a stale tab
   * can join, to save a cosmetic mark that heals with that same reload.
   */
  | {
      e: "hit";
      shooter: number;
      victim: number;
      killed: boolean;
      headshot: boolean;
      cause?: Exclude<DeathCause, "round" | "crew" | "other">;
    }
  | { e: "died"; slot: number; by: number; respawnIn: number }
  /**
   * A weapon went off in this slot. Public, and the only thing on the wire that
   * says a shot was fired at all.
   *
   * It carries a slot and no POSITION, and that is still right now that the
   * client makes a noise out of it as well as a minimap reveal: where that body
   * is has already arrived in the snapshot every client holds, so a position
   * here would be a second copy of one on a different clock, and the report
   * would come from somewhere the rifle visibly is not. Placing the sound on the
   * body being drawn makes the two agree by construction. A client cannot reach
   * either rule on its own, because the trigger was pulled by an AI it does not
   * run or by a person it never hears from.
   *
   * **One event per slot per snapshot, carrying `n` — the rounds that slot fired
   * during the interval.** The coalescing is what keeps the wire cost bounded by
   * the roster instead of by the rate of fire (sixteen automatic weapons at 600
   * rpm would otherwise be ten times the traffic), and the count is what stops
   * that costing the report its rate: a reveal is a timer being refreshed, so
   * one event is as good as three, but a burst the player is supposed to place
   * by ear is three shots and has to sound like three. Absent means one, which
   * is what an older server means by it and what all but the fastest weapons
   * produce.
   *
   * `n` is bounded by construction rather than by a clamp on the wire: a slot
   * may fire at most once per tick (`Match.onShot`'s rate gate for a person, one
   * shot per think for a bot), so it can never exceed `TICK_HZ / SNAPSHOT_HZ`.
   * A client that spends it in a loop should still bound it there — the number
   * came off a socket.
   *
   * Additive: a client that has never heard of it ignores it, and a new client
   * against an older server simply gets no reveals, so this arrived without a
   * `PROTOCOL_VERSION` bump.
   *
   * `w` is what this slot is HOLDING, and it is here because a report is the
   * one thing on the wire that says what somebody is carrying before they hit
   * you with it. A client voices the shot through `CONFIG.weapons[w].report`,
   * so a DMR two streets away does not sound like the SMG beside you. Absent
   * means the flat round every bot fires off the same rig — which is also what
   * an older server means by it, and what a slot that has left between the
   * trigger and the snapshot leaves behind — so this too is additive and
   * needed no version bump.
   *
   * A STRING rather than an index, and resolved against the client's own
   * weapon table exactly as `Join.weapon` is resolved against the server's: an
   * id one side has never heard of has to degrade to the flat round rather
   * than index a table with it.
   */
  | { e: "fire"; slot: number; n?: number; w?: string }
  /**
   * This slot is working its magazine. Public, like `fire` and for the same
   * reason: knowing WHICH of the enemies in front of you has just gone dry is
   * the cue to push, and offline it is a sound every bot makes.
   *
   * It carries `w` for `fire`'s reason and to sharpen exactly that cue: a
   * mechanism is voiced by the weapon it belongs to, so the sound says whether
   * the window is the pistol's third of a second or the LMG's three and a
   * half. Same optionality, same fallback, same absence of a version bump.
   *
   * Rare — a few per player per minute — so it is one event per reload rather
   * than anything coalesced, and it carries a slot for the same reason `fire`
   * does: the body it belongs to is already being drawn.
   *
   * A bot reaches this through `BattleSystem.onBotReloaded`, which only the
   * authority runs. A person reaches it through the `reload` message they send,
   * which is the one thing in this protocol a client announces about itself with
   * nothing for the server to re-derive — see `ReloadMessage`.
   */
  | { e: "reload"; slot: number; w?: string }
  /**
   * A blast went off here, and how big it LOOKS.
   *
   * `power` is `BlastSpec.power` — the grenade is 1 by definition and
   * everything else is a multiple of it (the tank shell is 1.85, a rocket and
   * a mine their own). ABSENT reads as 1, which is what every server before
   * armour meant by this event and what the only blast in the game then was.
   * It scales SIZE and COUNT and never TIME, so a client spending it is
   * drawing the same eight layers in the same order at a different scale —
   * see `docs/grenades.md`.
   */
  | { e: "explode"; at: Vec3; power?: number }
  /**
   * A molotov broke here and the ground is burning — `explode`'s twin for the
   * other throwable. A position and nothing else, because everything a client
   * DRAWS of a fire is `CONFIG.molotov` and everything it DOES is the
   * authority's: the burn arrives as `damage` like any other hit. A client
   * that joins while one is burning simply does not see it; eight seconds is
   * not worth a table.
   *
   * Named `blaze` because `fire` is a gunshot on this wire. Additive: an older
   * client ignores it and sees a bottle vanish, and no `PROTOCOL_VERSION` bump.
   */
  | { e: "blaze"; at: Vec3 }
  /**
   * The authority's answer to a `MountMessage` or a `DismountMessage`, and the
   * ONLY thing that ever puts a person into a hull or takes them out of one.
   *
   * **Addressed to the one player it is about**, on `hit`'s rule: it is the
   * answer to their own ask. What everybody else needs — that a hull now has
   * somebody in it — is already on `VehicleState.by`, at the snapshot cadence,
   * and deriving it from an event a reconnect can drop would be a client
   * holding an opinion about a seat.
   *
   * `tank` is the hardstanding index, or **-1 for "you are on foot"** — which
   * is the answer to a dismount, to a hull that burned under them, and to a
   * refusal of a mount they were never close enough to make.
   *
   * `pos`/`yaw` are where the body was PUT DOWN and are present only on the
   * way out. Where a dismount lands is geometry (`VehicleSystem.exitSpot`) and
   * a client could compute it — but it is a position, and a position is the
   * authority's for the same reason `spawn` carries one rather than letting
   * sixteen clients each pick a spot beside the same tank.
   *
   * `seat` is WHICH of the hull's two jobs was granted — 0 the driver, 1 the
   * gunner — and is present only on the way IN. It is the authority's for the
   * same reason the hull is: "the first man aboard drives" is a rule about
   * what the server's own copy of the fleet looks like at the instant the ask
   * arrives, and a client that decided it for itself would be a player who
   * believes they have the sticks while the server has them on the gun.
   * Absent reads as the driver's, which is what every server before the second
   * seat granted and the only thing a hull then had.
   */
  | { e: "seat"; slot: number; tank: number; seat?: number; pos?: Vec3; yaw?: number }
  /**
   * A tank gun went off in this hull. Public, and `fire`'s counterpart for the
   * one weapon that is not carried by a body.
   *
   * It carries a hull and no position for `fire`'s reason exactly: where that
   * hull is has already arrived in the snapshot every client holds, so a
   * position here would be a second copy of one on a different clock and the
   * report would come from somewhere the barrel visibly is not.
   *
   * NOT coalesced, unlike `fire`: a tank gun fires once every few seconds by
   * its own reload, so the count `fire` exists to bound cannot happen here.
   */
  | { e: "cannon"; tank: number }
  /**
   * This hull's CUPOLA gun went off, `n` rounds of it since the last snapshot
   * (absent reads as one). `cannon`'s twin for the second seat, and coalesced
   * like `fire` because it is a belt at nine a second rather than a gun on a
   * reload. A hull and no position for `cannon`'s reason: the gun's own two
   * angles are already in the snapshot (`VehicleState.mgy`/`mgp`).
   *
   * Additive: an older client ignores an event it has no arm for and hears
   * the belt as silence, which is what it heard before, so no
   * `PROTOCOL_VERSION` bump.
   */
  | { e: "mg"; tank: number; n?: number }
  /**
   * Panes of glass that just went in, by their index in `GameMap.panes`.
   *
   * **The index is the identity, and it is an identity because both sides build
   * the pane list in the same order** — placements in layout order, each
   * placement's panes in the order its builder declared them. The client gets
   * that order from `MapBuilder`; the authority gets it from the collision
   * bake, which is written FROM a client build. `npm run parity` is what proves
   * they still agree.
   *
   * It carries the crossing point and the round's direction as well, because
   * the shards are thrown from them and the authority is the only side that
   * knows where the round actually was. Without the pair a remote break is a
   * pane vanishing with a puff of glass going straight up.
   *
   * An ARRAY rather than one per pane: a round crosses everything in its path,
   * so a shot down a glazed street breaks several at once and they share a
   * direction by construction. `at` is the FIRST crossing — the shards of the
   * ones behind it are thrown from a point a few metres off, which is a
   * wrongness measured in metres on an effect that lasts a second and a half,
   * against a message per pane on the wire.
   *
   * Additive: a client that has never heard of it ignores it, and a new client
   * against an older server simply sees glass that never breaks. Neither is a
   * protocol break, so this arrived without a `PROTOCOL_VERSION` bump.
   */
  | { e: "glass"; panes: number[]; at: Vec3; dir: Vec3 }
  /**
   * THIS client was just paid for something. Addressed to the earner, and to
   * nobody else.
   *
   * The receipt behind the score feed, and it is a message rather than a
   * derivation for the reason the board itself is state on the wire: a client
   * runs none of the fight, so it cannot know that the body it just shot was
   * standing on a flag its side does not hold. It could diff the totals in the
   * next `ScoresMessage` and would get the NUMBER right and the reason wrong —
   * "+150" once, instead of a kill and the attack that earned the bonus.
   *
   * Addressed rather than broadcast, on the rule `hit` and `nearmiss` follow:
   * it is feedback about one player's own round, and sixteen clients hearing
   * every award anybody earns is a live feed of who is doing what and where.
   * There is no slot on it, for `nearmiss`'s reason exactly — the only client
   * it is ever sent to is the one it happened to.
   *
   * The authority sends one per award, so a headshot on an attacker inside a
   * contested zone is three of these — the itemisation IS the feature, and
   * folding them into a total on the wire would be the client-side diff this
   * message exists to avoid. The rate is bounded by how often a person kills.
   *
   * Additive: an older client has no case for it and simply shows no feed,
   * while its board still fills in from `scores`.
   */
  | { e: "score"; kind: ScoreKind; points: number }
  | { e: "captured"; point: string; by: NetTeam }
  | { e: "neutralised"; point: string }
  | { e: "spawn"; slot: number; pos: Vec3; yaw: number }
  | { e: "roundover"; winner: NetTeam };

// --- server -> client -----------------------------------------------------

export interface Welcome {
  t: "welcome";
  version: number;
  matchId: string;
  /**
   * The slot this client owns — or -1 for a WATCHER (`Match.watch`), which
   * owns none: it is drawn the round and is nobody in it. Only the owner of a
   * match the page hosts can be one; no `ClientMessage` asks for it.
   */
  slot: number;
  /** The side this client is on. A watcher's is 0: a side to paint from, deciding nothing. */
  team: NetTeam;
  mapId: string;
  now: number;
  /**
   * Every pane already broken in this round, by index — STATE, not the events
   * that produced it, and for `ScoresMessage`'s reason exactly.
   *
   * Broken glass is cumulative and permanent within a round, so a client that
   * joined five minutes in has missed every `glass` event and would otherwise
   * see intact shopfronts everyone else has shot out — and, since every pane
   * that breaks is a way into a building, would be held out of one the rest of
   * the match walks through. Sending the list means a joiner is right on
   * arrival and a dropped event is corrected by the next reconnect.
   *
   * Absent from an older server, which reads as a round with no broken glass.
   * It is deliberately NOT on `RoundStart`: a new round rebuilds the map, which
   * puts every pane back, so the empty list is the only correct answer there
   * and saying nothing is how it is said.
   */
  brokenPanes?: number[];
  /**
   * The slot table's block width a team (`Roster.perTeam`): team 1's first
   * slot. `CONFIG.bots.maxPerTeam` on a server's match, whose table is the
   * ceiling so a rotation never renumbers anybody; the map's OWN roster on a
   * match the page owns, which never rotates and
   * whose slots are the offline round's bot indices. A client numbers its
   * bodies by it (`NetRoster.setBlockWidth`) rather than by `CONFIG`, or
   * every snapshot about team 1 on an owned match is addressed to a hole.
   *
   * Absent from an older server, which reads as the ceiling — the only width
   * a server's match has ever had — so this arrived without a
   * `PROTOCOL_VERSION` bump: no number a version-7 server sends means
   * anything different, and the version is checked for equality at the
   * handshake, so a page and a local match are always one build.
   *
   * On a WATCHER's welcome (`slot: -1`, `Match.watch`) it is the same width,
   * because a watcher draws the same table.
   *
   * **Named for the TABLE and not `perTeam`, because the two differ.**
   * `MapLayout.perTeam` is how many bodies a side the map FIELDS; this is how
   * wide the table's block is. On an owned match they are one number, but a
   * server's match on an 8-a-side map says 24 here while it fields 8, and a
   * reader taking this for the fielded count would build sixteen bodies too
   * many.
   */
  blockWidth?: number;
}

/**
 * Who is in which slot, for the slots the standing round FIELDS.
 *
 * Not the whole table: the table is the ceiling any map may field and the round
 * is the map's, so on every map but Sarab two thirds of it is bodies this round
 * does not have. A client draws one soldier and one scoreboard row per slot it
 * is told about, so the filter is what keeps thirty-two names off the board and
 * thirty-two rigs out of the frame. See `server/Roster.ts`.
 */
export interface RosterMessage {
  t: "roster";
  slots: SlotState[];
}

/**
 * A new round has started on this map, with the same people in the same slots.
 *
 * Distinct from `welcome` on purpose. An earlier draft broadcast a `welcome`
 * with `slot: -1` to announce a rotation, which every client would have taken
 * literally — `NetSession` assigns its own slot straight out of that field, so
 * one message meant to say "new map" would have told sixteen clients they no
 * longer had a body.
 */
export interface RoundStart {
  t: "roundstart";
  mapId: string;
  now: number;
}

/**
 * The server moving a client that reported an impossible position.
 *
 * Not a general correction channel: movement is client-simulated and trusted
 * within tolerance, so this fires only when the validator has actually rejected
 * something. A client that receives one has been snapped.
 */
export interface Correction {
  t: "correct";
  pos: Vec3;
  /** The last input sequence the server accepted before rejecting. */
  seq: number;
  reason: "speed" | "ground" | "solid";
}

/**
 * The server moving a DRIVER's hull, and `Correction`'s twin one object out.
 *
 * A separate message rather than a field on `correct`, because the two move
 * different things and a client holding one must not act on the other: a
 * `correct` places the local BODY, and a driver's body is written off the hull
 * every frame by the authority's own step loop, so a body correction sent to
 * somebody in a seat says nothing about the only object they are simulating.
 *
 * **It is the whole of what makes a driver's prediction recoverable.** The one
 * hull a client does not pose from the wire is the one under its own driver —
 * `Game.vehicleOrders.remoteFor` answers null for it, which is the prediction —
 * so a hull the authority disagrees with has no other route back into step.
 * Without this, one disagreement was permanent: the two copies drifted apart
 * for the rest of the life, the pilot fought and captured from a position
 * nobody else could see, and the divergence was only ever paid off as a
 * cross-map teleport at whatever unrelated moment took them out of the chair.
 *
 * **Two things arrive as one message on purpose.** A REFUSAL carries the
 * authority's own hull; a LID carries the position that was actually taken at
 * the map's edge or the machine's ceiling. They are told apart by `reason` and
 * by how far the correction moves the hull, and a client has the same thing to
 * do about either — see `server/validate.ts`, where the split is made.
 */
export interface HullCorrection {
  t: "hullcorrect";
  /**
   * Which hull, by hardstanding index — the same index the `drive` this answers
   * named. Sent rather than assumed for `DriveMessage.tank`'s own reason: a
   * client that has since left the seat, or crossed to the gun, must be able to
   * tell that this is about a hull it is no longer simulating and drop it.
   */
  tank: number;
  /** Where the hull actually is, as FEET — `DriveMessage.pos`'s convention. */
  pos: Vec3;
  /** The last input sequence the server accepted. */
  seq: number;
  /**
   * Which of the four bounds answered, and it is a claim about the PLAYER as
   * well as about the step: `speed` and `climb` are refusals of something no
   * legitimate client produces, `bounds` and `ceiling` are lids an honest pilot
   * presses against. A client may reasonably say nothing at all about the
   * second pair.
   */
  reason: "speed" | "climb" | "ceiling" | "bounds";
}

export interface EventsMessage {
  t: "events";
  events: ServerEvent[];
}

export interface Rejected {
  t: "rejected";
  reason: string;
}

/**
 * The round's scoreboard: points, kills and deaths for every slot, in slot
 * order.
 *
 * **State, not events, and that is the whole design.** A client could add up
 * the `kill` events instead, and it would be wrong within a minute — events are
 * a queue a reconnect drops, a spectator joining mid-round has missed every one
 * of them, and `kill` names the killer's TEAM rather than the body that did it,
 * because the killfeed only ever needed a side. Sending the table means a
 * missed message is corrected by the next one and a joiner is right on arrival.
 *
 * **Sent only when it changes**, which is a few times a minute rather than
 * twenty times a second: `Match` compares `SimCore.scores.version` against
 * what it last sent, on the same tick the snapshot goes out. Thirty-two numbers
 * on a snapshot that carries none of them is the trade the `fire` event makes
 * next door — the wire says a thing once rather than repeating it at the
 * simulation's cadence.
 *
 * All three arrays are indexed by slot and always the full roster's length, so
 * a client indexes them with the same number it indexes everything else with.
 * Deaths are counted at the victim's door and kills at the killer's, once each
 * — see `SimCore.creditKill`.
 *
 * Additive, like `fire`: an older client ignores a message type it has no case
 * for, and a newer client against an older server simply shows a board of
 * zeros. Neither is a protocol break, so this arrived without a version bump.
 */
export interface ScoresMessage {
  t: "scores";
  kills: number[];
  deaths: number[];
  /**
   * What each slot has been PAID — kills, the bonuses on them and the flags —
   * against `config/score.ts`, which both sides read.
   *
   * Optional for the reason `fire`'s `n` is: it arrived after the message did,
   * and the two images deploy separately. A server old enough not to send it
   * leaves a client showing a score column of zeros beside kills and deaths
   * that are right, which is a board that is missing a column rather than one
   * that is wrong — and the alternative, bumping `PROTOCOL_VERSION`, would
   * refuse the match outright over a number nothing in the simulation reads.
   *
   * The client never adds these up for itself, exactly as it never adds up the
   * kills: an award is decided where the fight is simulated, and a client
   * that inferred one from the events it happened to receive would show a
   * different board on every screen.
   */
  points?: number[];
}

/**
 * How long the round trip to each seated peer is, in milliseconds, in slot
 * order.
 *
 * **Measured by the authority and stated by it, for the same reason the
 * scoreboard is.** A ping is a fact about a connection to the server, and only
 * the server is on both ends of every one of them: a client can time its own
 * round trip and has no way at all to learn anybody else's, so a board where
 * every row but yours was blank is what a client-measured version buys. It is
 * measured with the WebSocket's own ping/pong frames rather than with a message
 * pair invented here — a browser answers those from its network stack without
 * waking its JavaScript, so the number is about the connection rather than about
 * how busy the far end's page is, and nothing is added to `ClientMessage` for a
 * client to get wrong or to lie about.
 *
 * Indexed by slot and always the full roster's length, like `ScoresMessage`, and
 * **-1 for a slot with nobody on a connection in it** — every bot, and a slot
 * whose peer has not answered its first ping yet. A client reads -1 as "there is
 * no ping here", never as a fast one.
 *
 * Sent on a fixed cadence (about once a second) rather than when it changes,
 * which is the opposite of `scores` and deliberately so: a score moves a few
 * times a minute and a latency moves on every sample, so "when it changes" would
 * mean every time. Sixteen small numbers a second is nothing beside a snapshot
 * stream of twenty a second.
 *
 * Additive, like `fire` and `scores`: an older client ignores a message type it
 * has no case for and a newer client against an older server shows a board with
 * no ping column filled in, so this arrived without a version bump.
 */
export interface PingsMessage {
  t: "pings";
  ms: number[];
}

/**
 * A dead person's squadmates, and whether each may be come back in on right now
 * (`DeployMessage.mate`), by roster slot. Every squadmate in the round is in it,
 * so a deploy screen's list is this message and nothing else.
 *
 * **Addressed, and only while the person it is for is dead**: it is the deploy
 * screen's, and whether a mate has hidden ground near them is where the enemy is
 * looking, which is nobody's to know who is not choosing. Sent when it changes,
 * asked a few times a second (`Match.squads`).
 *
 * The core judges the ask again when it is spent. Additive, no
 * `PROTOCOL_VERSION` bump: a server that never sends one honours no `mate`
 * either, and a client that has heard none offers none.
 */
export interface SquadMessage {
  t: "squad";
  mates: { i: number; s: MateState }[];
}

/**
 * Who leads this client's squad, and the flag it is working.
 *
 * **Addressed, and to that squad's own people alone**: it says where four bodies
 * of one side are heading. Sent when it changes, on a snapshot tick
 * (`Match.orders`), and again after a `roundstart`. Apart from `SquadMessage`
 * because that one is the dead's.
 *
 * It is also what says this server takes an `OrderMessage`: a client that has
 * heard none sends none, since an older server calls one malformed. Additive, no
 * `PROTOCOL_VERSION` bump.
 */
export interface SquadOrderMessage {
  t: "orders";
  /**
   * The leader's roster slot, which may be the reader's own. A BOT's means the
   * planner chooses and any person may take it. -1: nobody leads.
   */
  leader: number;
  /**
   * The flag, as an index into the map's control points, or -1 for none yet.
   * Attack or defend is not stated: it is who owns that flag in the snapshot.
   */
  flag: number;
  /** The leader chose it. False: the planner did, and may change its mind. */
  ordered: boolean;
}

/**
 * Every mine on the field, whole.
 *
 * **Sent only when the set changes**, which is `ScoresMessage`'s cadence and
 * for a stronger version of its reason: a mine never moves, so re-stating one
 * twenty times a second is the one thing on this wire that would be pure
 * repetition. `Match` watches `AntiTankSystem.version`.
 *
 * Whole rather than incremental, again like the board: a dropped message is
 * corrected by the next one and a client that joined mid-round is right on
 * arrival rather than blind to every mine laid before it connected — which on
 * this particular object is not a cosmetic difference.
 *
 * Additive: an older client ignores a message type it has no case for, and a
 * newer client against an older server simply sees no mines. It arrives
 * alongside the `PROTOCOL_VERSION` bump armour needed anyway.
 */
export interface MinesMessage {
  t: "mines";
  mines: MineState[];
}

/**
 * The ballot for the next map, and where the vote has got to.
 *
 * **Addressed rather than broadcast**, which is the whole reason it is one
 * message and not two: `choice` is what THIS client's slot is currently voting
 * for, and a client that had to remember its own pick would be the one thing on
 * this screen the authority had not stated. A vote that was dropped by the
 * socket, refused for naming a candidate off the ballot, or cleared because the
 * peer was re-seated would leave a button lit under a tally that does not count
 * it — which is the same disagreement `ScoresMessage` exists to avoid, on a
 * control the player is actively pressing.
 *
 * **Sent only when the tally moves**, and at most once a snapshot interval —
 * see `Match.flushVote`. A ballot is the one thing on this wire a client can
 * make the server re-send at will (a peer alternating between two candidates
 * changes the tally on every message), so the coalescing is a bound on
 * amplification rather than a saving.
 *
 * `maps` are map IDS and never names: naming is the client's, off its own
 * `MAPS` table, exactly as `Welcome.mapId` and `RoundStart.mapId` are. A
 * candidate this build has never heard of is still drawn and still votable —
 * the round it wins is one this client cannot build, and `Game.applyMatchMap`
 * already answers that at the `roundstart` rather than here.
 *
 * `ms` is what is LEFT of the window at the moment this was sent, and it is a
 * duration rather than a deadline on the server's clock for one reason: a
 * countdown is a status readout and not a simulation, so it owes the offset
 * machinery in `Connection` nothing. A client counts it down locally from
 * receipt.
 *
 * Additive, like `scores`, `pings` and `reload`, and so no version bump: an
 * older client ignores a message type it has no case for and simply waits out
 * the rotation as it always did, and a newer client against an older server
 * never sees a ballot and shows the same wait line. Either way the authority
 * says which map is next with a `roundstart`, which both builds already act on.
 */
export interface MapVoteMessage {
  t: "mapvote";
  /** Candidate map ids, in ballot order. The first is what an empty vote picks. */
  maps: string[];
  /** How many votes each candidate holds, indexed alike. */
  tally: number[];
  /** What this client's slot is voting for, or -1 for a slot that has not. */
  choice: number;
  /** Milliseconds left in the window, as of this message. */
  ms: number;
}

export type ServerMessage =
  | Welcome
  | RoundStart
  | RosterMessage
  | MapVoteMessage
  | Snapshot
  | EventsMessage
  | ScoresMessage
  | SquadMessage
  | SquadOrderMessage
  | PingsMessage
  | MinesMessage
  | Correction
  | HullCorrection
  | Rejected;

// --- client -> server -----------------------------------------------------

export interface Join {
  t: "join";
  version: number;
  /**
   * What to call this player.
   *
   * Truncated and stripped on arrival, never trusted as sent — it is the one
   * client-supplied string that other people's screens render, so it is bounded
   * on the authority's side for the same reason the weapon id below is resolved
   * there. See `MAX_NAME_LENGTH`.
   */
  name: string;
  /**
   * Which match to join, from a `MatchSummary.id` the lobby listed.
   *
   * Absent means "put me wherever there is room", which is what `?mp` on the
   * URL does and what a client with no lobby has always done. Naming a match
   * that has since filled or been disposed is REFUSED rather than redirected:
   * a player who picked a specific row and silently landed somewhere else has
   * been lied to, and the lobby can simply refresh and show why.
   */
  matchId?: string;
  /**
   * Start a NEW match rather than filling one that has room.
   *
   * Only consulted when `matchId` is absent — naming a match and asking for a
   * fresh one are contradictory, and the named one wins because it is the more
   * specific request. Bounded by the server's match cap, so this is a request
   * and not an instruction.
   *
   * It exists because "there is room somewhere" and "I want to play there" are
   * different questions. A lobby showing a half-full round on a map you do not
   * want needs a way past it that is not waiting for sixteen strangers.
   */
  create?: boolean;
  /**
   * The map a NEW match should be started on.
   *
   * A request and only that. It is consulted when this join CREATES a match and
   * ignored entirely when it lands in one that already exists — a match's map is
   * a fact about the match, and sixteen people are already standing in it. So a
   * client sends its preference on every join and the server spends it or drops
   * it; what a client must never do is take its own answer, which is the bug
   * this field was added to fix (a lobby join built whatever the menu had
   * selected while the authority ran something else).
   *
   * Resolved against the server's own `MAPS` table exactly as the weapon id is,
   * and an id it has never heard of falls back to the default rather than being
   * refused. Additive: a server that has never heard of the field creates on its
   * default map, which is what every client got before this existed.
   */
  map?: string;
  /**
   * Whether a match this join CREATES should field bots.
   *
   * `map`'s twin in every respect and read the same way: a request spent only
   * on a match this call builds, ignored entirely when the join lands in one
   * that already exists — how many bodies are in a round is a fact about the
   * round, and sixteen people are already fighting it. Additive, and a server
   * that has never heard of the field fields bots, which is what every match
   * before this one did.
   *
   * `false` is the whole of the message; anything else — including the junk an
   * unchecked boolean can be — means bots, which is why `wire.ts` does not
   * validate it any more than it validates `create`. It is stated as a NEGATIVE
   * for that reason: the safe reading of a field nobody sent, or of one that
   * arrived mangled, is the game everybody already had.
   *
   * What it does on the authority is field ZERO bodies a side out of the bot
   * pool (`SimCore.startRound`), which is `MapLayout.perTeam` reaching a
   * match through the number that was already there rather than a new kind of
   * absence — a bot in a botless match is set aside exactly as a bot on a map
   * that does not field its slot is. The SEATS are untouched: sixteen people
   * still fit, and the match fills and empties by the same roster it always
   * did.
   */
  bots?: boolean;
  /**
   * The primary weapon this client wants to carry.
   *
   * The SERVER resolves this to damage and range, and validates it against the
   * real weapon table before it does — a client that names an unknown weapon,
   * or the sidearm, gets the default. Damage numbers must never travel on the
   * wire: a client that could state its own would state whatever it liked.
   */
  weapon?: string;
  /**
   * The anti-tank item in the third slot — `"rpg"` or `"mine"`.
   *
   * Resolved against the server's own `CONFIG.equipment` exactly as `weapon`
   * is, and for the identical reason: what a rocket is worth and how many
   * mines a person may have on the field are the authority's numbers, and a
   * client that named them would name whatever it liked.
   *
   * A REQUEST like the rest of this message, and one the map may simply not
   * grant: the third slot exists on maps that state a hardstanding and nowhere
   * else (`Game.armourOffered`), so on the two shipped maps with no armour the
   * server resolves this and then never has an ordnance message to spend it
   * on. Absent means the default launcher, which is what a client that predates
   * the field would have been carrying if it could carry one at all.
   */
  equipment?: string;
  /**
   * The throwable in the pouch — `"frag"` or `"molotov"`.
   *
   * Resolved against the server's own table for `equipment`'s reason: what
   * leaves the hand when this player throws, and how many a life carries, are
   * the authority's to decide. Absent means the frag, which is what every
   * client that predates the field threw. Offered on every map.
   */
  throwable?: string;
}

/**
 * One movement sample. Sent at `INPUT_HZ`, validated on arrival.
 *
 * The client simulates its own `Player` exactly as it does offline and reports
 * where it ended up; the server checks the step is physically possible and
 * keeps it, or rejects and corrects. There is no input replay here — see
 * `docs/multiplayer.md` for why that trade was taken.
 */
export interface MoveMessage {
  t: "move";
  /** Monotonic per client, so a correction can name what it rejected. */
  seq: number;
  /** Client clock in ms when this was sampled. */
  time: number;
  pos: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
}

/**
 * A round the client believes it fired.
 *
 * `time` is the client's RENDER time — what it was actually looking at, which
 * is `CONFIG.net.interpDelay` behind the newest snapshot it holds. The server
 * rewinds every target to that instant before re-running the ray, so a shot at
 * a moving enemy lands where the shooter saw them and not where they now are.
 *
 * There is deliberately no victim field. An earlier draft had one and the
 * server checked it for plausibility; naming the victim at all invites
 * validating the claim instead of re-deriving the answer, and re-deriving it is
 * the entire security property.
 */
export interface ShotMessage {
  t: "shot";
  seq: number;
  /** Client render time in ms — what the shooter was looking at. */
  time: number;
  origin: Vec3;
  /**
   * The direction the round ACTUALLY flew, spread already applied.
   *
   * Not the clean aim: `CombatSystem.fire` jitters internally, and the server
   * cannot reproduce the client's roll of that dice — so it fires with a spread
   * of zero along this vector instead, and both sides resolve the same bullet.
   * The trust that buys is bounded by a cone check against the shooter's last
   * reported view angles, which is what stops a client claiming a round fired
   * backwards or through its own feet.
   */
  dir: Vec3;
  /**
   * Which of the two carried weapons this round left, as `Player`'s own slot
   * index — `PRIMARY_SLOT` or `SIDEARM_SLOT`, the same numbers the `1` and `2`
   * keys name.
   *
   * The server reads the DAMAGE off it, and that is the whole of why it is
   * here: the primary is the kit's and the sidearm is everybody's, so a slot
   * the authority did not read left every pistol round in the game paying the
   * primary's damage and fall-off. It is a CLAIM like every other field on
   * this message and is treated as one — anything that is not the sidearm's
   * index resolves to the primary, so a junk value costs a client its own
   * sidearm rather than buying it anything.
   */
  slot: number;
}

export interface GrenadeMessage {
  t: "grenade";
  seq: number;
  time: number;
  origin: Vec3;
  dir: Vec3;
}

/**
 * Where this client would like to come back in.
 *
 * Sent when the player confirms a spawn on the deploy screen, and it is the
 * only thing that puts a person into the world: the authority holds a dead
 * player at the end of their reinforcement wait until one of these arrives.
 *
 * `spawn` is an index into the MAP's own spawn table — `GameMap.spawns`, the
 * layout module both sides build from — and never into the list the deploy
 * screen happens to be showing. That list is derived from flag ownership and
 * changes as the round does, so an index into it means one thing on the client
 * and another on the server the moment a flag falls between the two. An index
 * into the layout is a name that cannot drift, and the server still validates
 * it against what it would offer that team RIGHT NOW — a spawn behind a flag
 * this player's side no longer holds is refused and the authority picks
 * instead, exactly as it does for a bot.
 */
export interface DeployMessage {
  t: "deploy";
  /** Index into `GameMap.spawns` — see above; not an index into the offer. */
  spawn: number;
  /**
   * The roster slot of a SQUADMATE to come back in beside, tried before `spawn`.
   *
   * A claim like the index above and judged the same way, when it is spent: the
   * same squad, alive, on foot, not under fire, with hidden ground near them
   * (`SimCore.squadmateFor`, `SpawnGround.pickBeside`). Refused, the body comes
   * back where `spawn` says. A client sends -1 there with it, which names no
   * spawn and so means "anywhere": an older server, which ignores this field,
   * then picks for the player. Additive, no `PROTOCOL_VERSION` bump.
   */
  mate?: number;
  /**
   * The kit this body comes back with — `Join.weapon` and `Join.equipment`
   * again, and resolved on the authority by the same two lookups.
   *
   * **A kit is chosen more than once in a match, and the join says it once.**
   * The kit screen is reachable from the deploy screen — that is the one
   * moment inside a round when the weapon is already put away — so a player
   * who switches to the sniper on their third death has been carrying it
   * locally ever since while the authority went on resolving every round of it
   * against whatever they joined with. The damage a shot deals is the
   * authority's (`Match.onShot`), so the symptom is not a mismatch anybody can
   * see: it is a sniper head shot that does not kill and an LMG round that
   * pays the marksman rifle's forty-five.
   *
   * It rides the DEPLOY rather than a message of its own because this is the
   * one door every body in the game comes through, and because the change is
   * only ever made while dead: the ids that arrive here are the kit the player
   * confirmed the spawn with, and the authority writes them a tick before it
   * puts the body in the world. A living player's loadout therefore still
   * cannot change under them, which is what `fire`'s `w` and the reload gate
   * both rest on.
   *
   * Both are OPTIONAL and additive, exactly as they are on the join: a client
   * that sends neither keeps the kit it joined with, which is what every build
   * before this field meant.
   */
  weapon?: string;
  /** The third slot, on `weapon`'s terms exactly. See `Join.equipment`. */
  equipment?: string;
  /** The pouch, on `weapon`'s terms exactly. See `Join.throwable`. */
  throwable?: string;
}

/**
 * One reported hull sample, from the person actually driving it.
 *
 * **`MoveMessage` for a body that weighs sixty tonnes**, and it is the same
 * bargain for the same reason: `Vehicle.update` reads a `DriveInput`, ten ground
 * probes and `moveWithCollisions` and mutates thirty fields, so replaying a
 * driver's sticks on the authority is the refactor that was declined for
 * `Player.update`. The driver simulates and reports; the server checks that
 * the step was possible for a tank and keeps it, or refuses and corrects.
 *
 * It REPLACES `move` for as long as this player is in a seat, rather than
 * riding beside it, because a driver has no body of their own to report: the
 * hull carries them, and `Game.updateDriver` slaves `Player.position` to it.
 * A client sending both would be reporting one person in two places.
 *
 * What is validated is deliberately narrower than a body's step (see
 * `server/validate.ts`): the speed bound is the TANK's, and the ground and
 * solid checks are dropped outright. A hull legitimately stands inside the
 * obstacle field — it drives over the props a body has to walk around — and it
 * is stood on its own ten track contacts by `Vehicle.updateRemote` on the
 * authority's side, which is a better answer than any claim about `y` a client
 * could make.
 */
export interface DriveMessage {
  t: "drive";
  /** Monotonic per client, shared with `move`'s counter — see `MoveMessage`. */
  seq: number;
  /** Client clock in ms when this was sampled. */
  time: number;
  /** The hardstanding index of the hull being driven. */
  tank: number;
  /** The hull's feet. */
  pos: Vec3;
  yaw: number;
  /** Where the GUN points, world radians, and its elevation. */
  tyaw: number;
  gun: number;
  /**
   * Where the DRIVER is looking, which is the chase camera's own aim and not
   * the gun's.
   *
   * On the wire even though nothing draws it, because it is what the shell's
   * cone check is measured against — the same job `MoveMessage.yaw`/`pitch` do
   * for a rifle. The gun is walking toward it at the turret's own rate, so the
   * two differ by whatever the traverse has not caught up with yet, and
   * checking a claimed shell against the reported GUN would be checking a
   * number against itself.
   */
  aimYaw: number;
  aimPitch: number;
  /**
   * Set on the FIRST drive sent after this client applied a `hullcorrect`
   * (`NetSession`), and on no other. It tells the authority the motion since
   * the last report is the correction's — the hull was put back and its
   * vertical motion stopped (`Vehicle.correctTo`) — so the crash test rebases
   * here instead of reading the stop as a landing (`reportedLanding.ts`, "A
   * broken series"). A CLAIM like everything else here: honoured only while
   * a correction the authority sent is unanswered (`Match.onDrive`), and a
   * rebase it buys still pays any touchdown it was hiding.
   */
  resync?: 1;
}

/**
 * One reported CUPOLA gun bearing, from the person actually laying it.
 *
 * **`DriveMessage` for the other seat, and it carries an angle instead of a
 * hull for the one reason that matters**: a gunner moves nothing. He has no
 * body of his own (the hull carries him, exactly as it carries the driver) and
 * no hull of his own (somebody else may be driving it, or nobody), so the only
 * thing about the world he decides is where one gun points — and that is what
 * travels.
 *
 * It is the same bargain the driver's is, made for the same reason: the person
 * holding the ring simulates their own gun through `Vehicle.aimMg`, reports where
 * it ended up, and the authority keeps it and relays it. So the gunner has no
 * latency on their own weapon — which `docs/weapons.md`'s reticle rule
 * requires, since a marker is drawn from this axis — and everybody else is a
 * tenth of a second behind it.
 *
 * There is nothing to validate beyond the angles being finite. Unlike a hull
 * there is no position to claim, no ground to stand on and no wall to be
 * through; the worst a lying client can do is point a machine gun somewhere a
 * ring could not have swung it that fast, and what that buys is nothing at all
 * — the SHOT is re-resolved on the authority against the same cone check every
 * other round takes.
 *
 * A gunner sends this INSTEAD of `move`, exactly as a driver sends `drive`
 * instead of it: both are people whose bodies are somewhere the hull decides.
 */
export interface GunnerMessage {
  t: "gunner";
  /** Monotonic per client, shared with `move`'s counter — see `MoveMessage`. */
  seq: number;
  /** Client clock in ms when this was sampled. */
  time: number;
  /** The hardstanding index of the hull whose gun is being laid. */
  tank: number;
  /** Where the cupola gun points, world radians, and its elevation. */
  myaw: number;
  mpitch: number;
}

/**
 * "Put me in that hull."
 *
 * An ASK, and the authority answers with a `seat` event or with silence.
 * `tank` is the hardstanding index; everything about whether it may be granted
 * — that the hull is this player's own side's, alive, within `enterRadius` of
 * where the server holds this player, and either empty or holding a bot crew
 * that may be turned out — is re-derived there against the authority's own
 * copy of all four. A client naming a hull across the map is refused rather
 * than corrected, exactly as a deploy naming a spawn its team has lost is.
 */
export interface MountMessage {
  t: "mount";
  tank: number;
  /**
   * Which of the hull's two seats is being asked for — 0 the driver, 1 the
   * gunner. Absent means "whichever is free", which is what a player walking
   * up to a tank asks and what every message before the second seat meant.
   *
   * **It is a PREFERENCE and never a claim.** The authority re-derives what is
   * actually free against its own copy of the fleet and may grant the other
   * chair or neither, and the `seat` event is what says which — so a client
   * naming a seat somebody sat down in a hundred milliseconds ago is answered
   * rather than believed.
   *
   * Naming one is also how a SEAT SWAP is asked for: a peer already in this
   * hull that names the other chair is asking to cross to it, which the
   * authority grants unless a PERSON holds that chair — a bot in it is turned
   * out, as it is from the ground. One message rather than a
   * second verb, because "put me in that seat of that hull" is the same
   * sentence whether or not you are already aboard — and a swap that went
   * through a different door would be a second place the seat rules are
   * written down.
   */
  seat?: number;
}

/**
 * "Let me out."
 *
 * It names no hull for `ReloadMessage`'s reason: the server knows which seat
 * this peer is in and a field saying so is a field that can disagree with it.
 * Answered with a `seat` event carrying -1 and the position the body was put
 * down at.
 */
export interface DismountMessage {
  t: "dismount";
}

/**
 * A round out of a tank gun the client believes it fired.
 *
 * `ShotMessage` for the one weapon that is not carried: same rewind, same cone
 * check, same re-resolution on the authority, and the same rule that the
 * client's hitmarker is a guess until this comes back. There is no `slot`,
 * because a hull has one gun and the server knows which hull this peer is in.
 *
 * The DIRECTION is the gun's axis rather than the camera's, and that is the
 * whole of `docs/vehicles.md`'s reticle rule crossing the wire: the look is an
 * order the turret is still walking toward, and a shell fired down the look
 * would leave a barrel that is visibly pointing somewhere else.
 */
export interface ShellMessage {
  t: "shell";
  seq: number;
  /** Client render time in ms — what the shooter was looking at. */
  time: number;
  origin: Vec3;
  dir: Vec3;
}

/**
 * A round out of a hull's CUPOLA gun the client believes it fired.
 *
 * `ShellMessage`'s twin, and it is a separate verb rather than a flag on that
 * one because the two are fired by two different PEOPLE: the server's arm for
 * this has to check that the peer is on the gunner's seat, and the shell's
 * that they are on the driver's, which is not a branch inside one handler but
 * two handlers. It is also two different weapons — a rate limit against a
 * loader, a cone against a spread — and `ShellMessage`'s own note that "a hull
 * has one gun" is the thing that stopped being true.
 *
 * The DIRECTION is the machine gun's own axis for `ShellMessage`'s reason: the
 * look is an order the ring is still walking toward, and a round fired down
 * the look would leave a barrel that is visibly pointing somewhere else.
 */
export interface MgMessage {
  t: "mg";
  seq: number;
  /** Client render time in ms — what the shooter was looking at. */
  time: number;
  origin: Vec3;
  dir: Vec3;
}

/**
 * An anti-tank item leaving the hands: a rocket down the reticle, or a mine on
 * the ground.
 *
 * ONE message for both, because the third slot is one slot and which item is
 * in it is a fact the authority already holds off `Join.equipment` — a client
 * naming the item here could name the one it did not bring. `dir` is the aim
 * for a rocket and is ignored for a mine, which goes where the feet are.
 *
 * **The authority owns the object either way**, and the two differ in what the
 * client draws in the meantime: a rocket is PREDICTED locally, exactly as a
 * thrown grenade is, because a warhead that appeared six metres downrange a
 * round trip later would read as a misfire; a mine is not predicted at all,
 * because it is laid at the feet and never moves, so the round trip is
 * invisible and a local copy would be a second mine to reconcile.
 */
export interface OrdnanceMessage {
  t: "ordnance";
  seq: number;
  time: number;
  origin: Vec3;
  dir: Vec3;
}

/**
 * "I have started a reload", so the fifteen other clients can hear it.
 *
 * The one message in this protocol that announces something the authority has
 * no way to re-derive, and it is worth being plain about why that is acceptable
 * here and nowhere else: a reload decides NOTHING. Ammunition is the client's
 * own — a magazine is not on the wire, and the only thing the server counts is
 * grenades — so this cannot buy the sender a round, a position or a hit. What
 * it buys is a noise on somebody else's machine, and the cost of getting it
 * wrong is that a noise happens or does not.
 *
 * It carries no fields at all. `Match` knows which peer sent it, the weapon it
 * would be reloading, and how long that takes, so everything a handler could
 * read off this message is something the server already has a better copy of —
 * and a rate gate derived from the real reload time is what stops a client
 * turning it into a noise generator.
 *
 * A client that simply never sends it is silent while reloading, which is a
 * small advantage nothing here can take away — see the list of what is not
 * defended against in `docs/multiplayer.md`.
 *
 * Additive in both directions and so no version bump: an older server refuses
 * an unknown `t` in `readClientMessage` and drops the frame, and an older
 * client never sends one.
 */
export interface ReloadMessage {
  t: "reload";
}

/**
 * This client naming which of the offered maps it wants next.
 *
 * An ASK in `DeployMessage`'s sense and a weaker one than that: the authority
 * owns the ballot, the tally and the rotation, and all this states is a
 * preference between candidates the server itself offered. `map` is an index
 * into the `maps` of the last `MapVoteMessage` and never a map id — an index
 * cannot name a map that is not on the ballot, and a client that has fallen
 * behind the window names a candidate that has already gone rather than a
 * world the server would have to resolve.
 *
 * Re-sendable: a player changing their mind sends another one, and the last
 * one to arrive is the one that counts. It is fire-and-forget rather than
 * standing — a vote dropped by a socket is a preference, and the card is on
 * screen with the tally on it for the length of the window, so the player can
 * see it did not land and press again.
 *
 * Additive in both directions and so no version bump, on `reload`'s terms: an
 * older server refuses an unknown `t` in `readClientMessage` and drops the
 * frame, which is exactly what "this server does not run a vote" should look
 * like from the far side, and an older client never sends one.
 */
export interface VoteMessage {
  t: "vote";
  /** An index into the ballot this vote is answering. */
  map: number;
}

/**
 * A squad LEADER's order: the flag their squad goes to, as an index into the
 * map's control points, or -1 to hand the choice back. A claim like any other:
 * the core refuses it from anybody who does not lead (`SimCore.leaderOf`), and
 * the answer is the next `SquadOrderMessage`. Sent only to a server that has
 * sent one of those, alive or dead.
 */
export interface OrderMessage {
  t: "order";
  flag: number;
}

/**
 * "Slot `slot` leads our squad": a leader handing it to a squadmate, person or
 * bot, or anybody in a squad a bot leads naming their own. The core judges it
 * (`SimCore.appoint`) and the next `SquadOrderMessage` is the answer; sent on
 * `OrderMessage`'s terms.
 */
export interface LeadMessage {
  t: "lead";
  slot: number;
}

export type ClientMessage =
  | Join
  | VoteMessage
  | OrderMessage
  | LeadMessage
  | MoveMessage
  | ShotMessage
  | GrenadeMessage
  | ReloadMessage
  | DeployMessage
  | DriveMessage
  | GunnerMessage
  | MgMessage
  | MountMessage
  | DismountMessage
  | ShellMessage
  | OrdnanceMessage;

// --- encoding -------------------------------------------------------------

/**
 * The one place a message becomes bytes.
 *
 * JSON for now. At sixteen entities and `SNAPSHOT_HZ` that is roughly 40 KB/s
 * per client, which is affordable and legible in a devtools frame inspector —
 * worth a great deal while the protocol is still moving. Both functions are
 * deliberately the only encoding site so the swap to a `DataView` is local.
 */
export function encode(msg: ServerMessage | ClientMessage): string {
  return JSON.stringify(msg);
}

/** Returns null on anything that is not a well-formed message. */
export function decode(raw: string): ServerMessage | ClientMessage | null {
  try {
    const msg = JSON.parse(raw);
    return typeof msg === "object" && msg !== null && typeof msg.t === "string"
      ? msg
      : null;
  } catch {
    return null;
  }
}
