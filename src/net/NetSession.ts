/**
 * net/NetSession.ts — A networked round, from the client's side.
 * Owns: the `Connection`, the `NetRoster`, the `NetGrenades` pool, the movement
 * upload clock, and the translation of server messages into the callbacks
 * `Game` wires. It is the single seam between the game and the wire.
 * Invariants: `Game` talks to this and never to a socket; this talks to the
 * socket and never to a game system it was not handed. It decides nothing about
 * the round — every outcome here arrived from the authority.
 *
 * It exists so that `Game` gains a field rather than a protocol — and EVERY
 * round has one. A match on a server is
 * reached over a WebSocket; the offline round is a session on a match the
 * page hosts itself (`LocalMatch`, `matchHost.ts`), reached over a port, and
 * this class cannot tell the two apart by anything it does: the same
 * messages, the same prediction, the same validation on the far side. The
 * one thing it is TOLD is `local` — whether the page OWNS the match — which
 * is the authority question `Game` asks of it and nothing here reads.
 *
 * A WATCHER is a session too (`Match.watch`, the benchmark's): welcomed at
 * slot -1, seated, and nobody — every body in the pool is drawn, nothing is
 * uploaded (`update` reports nothing while not `alive`, and a watcher never
 * is), and nothing it could send means anything on the far side.
 *
 * **Movement is uploaded, not commanded.** The local `Player` PREDICTS
 * itself — its own sweep, ground and stance, on every round alike, the
 * page's own match included — and this reports where it ended up at
 * `INPUT_HZ`.
 * The server validates and, when it refuses, sends a correction — which is the
 * only thing that ever moves the local body from outside. See
 * `docs/multiplayer.md`.
 */
import { CONFIG } from "../config";
import type { Team } from "../entities/Combatant";
import { Vector3, type Vector3Like } from "../math";
import type { PieceKits } from "../entities/pieces";
import type { ControlPoint } from "../systems/ConquestSystem";
import { Connection, type ConnectionState, type JoinOptions } from "./Connection";
import { NetGrenades } from "./NetGrenades";
import { NetOrdnance } from "./NetOrdnance";
import { NetRoster } from "./NetRoster";
import { NetVehicles } from "./NetVehicles";
import {
  INPUT_HZ,
  type MapVoteMessage,
  type SquadMessage,
  type SquadOrderMessage,
  type ServerEvent,
  type ServerMessage,
  type SlotState,
} from "./protocol";

const UPLOAD_INTERVAL = 1 / INPUT_HZ;

/** What the local player looks like this frame, for the upload. */
export interface LocalState {
  /**
   * FEET — `Player.position`, never the sweep body's centre. Every
   * consumer downstream (the validator, the rewind, the other clients' bodies)
   * builds upward from this `y` and takes it as the ground the player stands
   * on. See `Player.position` for what a half-body of error does to all three.
   */
  position: Vector3Like;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  /**
   * The hull this player is DRIVING, or null on foot and null on the gun.
   *
   * Non-null for exactly as long as `Game.driving` is AND the player is in the
   * driver's seat, which is what makes the upload's three branches one fact
   * rather than flags that can disagree: a driver has no body of their own to
   * report because the tank carries them, and a GUNNER has neither a body nor
   * a hull — see `gun` below.
   */
  hull: LocalHull | null;
  /**
   * …and the cupola gun this player is LAYING, or null when they are not on
   * one. Mutually exclusive with `hull` by construction: `Game.localHull` and
   * `Game.localGun` read the same seat and exactly one of them can answer.
   */
  gun: LocalGun | null;
}

/** One driven hull, as the upload needs it. `Vehicle`'s own fields, by reference. */
export interface LocalHull {
  /** The hardstanding index — the hull's identity on the wire. */
  tank: number;
  position: Vector3Like;
  yaw: number;
  turretYaw: number;
  gunPitch: number;
}

/**
 * One laid cupola gun, as the upload needs it. `LocalHull`'s twin, and it
 * carries an ANGLE where that carries a position — see `GunnerMessage`: a
 * gunner moves nothing, so the only thing about the world he decides is where
 * one gun points.
 */
export interface LocalGun {
  tank: number;
  yaw: number;
  pitch: number;
}

export class NetSession {
  readonly conn = new Connection();
  readonly roster: NetRoster;

  /**
   * Everybody else's grenades, in the air. The one thing the authority sends
   * that is neither a body nor a fact about the round — see `NetGrenades` for
   * why it is state on the wire and not a throw announced once.
   */
  readonly grenades: NetGrenades;

  /**
   * Everybody else's armour, and every hull nobody is in. The one thing on the
   * wire that is a moving `solid` mesh — see `NetVehicles`.
   */
  readonly vehicles = new NetVehicles();

  /** …and the anti-tank kit: rockets in the air, mines on the ground. */
  readonly ordnance: NetOrdnance;

  /**
   * The roster slot this client owns, or -1 before the welcome lands — and
   * after it, for a WATCHER, which owns none (see the header).
   */
  slot = -1;
  team: Team = 0;
  mapId = "";

  /** True once the welcome has arrived and the round is ours to play. */
  seated = false;

  /**
   * Who is in each slot, as the last roster message said.
   *
   * Kept here rather than in `NetRoster` because it is not about drawing
   * anybody: that class deliberately reads a roster only to find out which body
   * to stop rendering, and everything else about an occupant is invisible to
   * it — a bot and a person are the same object on screen and must stay that
   * way. The one screen that does need to tell them apart is the scoreboard,
   * which is naming rows rather than drawing bodies, and this is what it reads.
   */
  slots: readonly SlotState[] = [];

  /**
   * The round's board, indexed by slot, as the authority last stated it.
   *
   * Mirrored rather than counted, exactly like `tickets`. A client sees only
   * the kill events it was connected for — and `kill` names a killer's team
   * rather than the body — so anything added up here would be a different board
   * on every screen and would start a joiner's round at zero-all. Both arrays
   * are empty until the first `scores` message, which the server sends on
   * arrival and then only when the table moves; a row that has not arrived
   * reads as 0.
   */
  readonly slotKills: number[] = [];
  readonly slotDeaths: number[] = [];
  /**
   * What each slot has been paid this round, mirrored from the same message.
   *
   * Empty against a server too old to send the column, which the board reads
   * as a row of zeros — see `ScoresMessage.points`.
   */
  readonly slotScores: number[] = [];

  /**
   * The round trip to each slot's peer in ms, as the authority last measured
   * it, and -1 wherever there is no connection to measure — every bot, and a
   * peer whose first ping has not come back.
   *
   * Mirrored like the board next door, and for a sharper version of the same
   * reason: this client can time its own round trip and has no way whatsoever
   * to learn anybody else's, so a locally-measured column would be your own row
   * and fifteen blanks. See `PingsMessage`.
   */
  readonly slotPings: number[] = [];

  /** Wired by Game: the server has placed us. */
  onSpawn: (pos: Vector3, yaw: number) => void = () => {};
  /** Wired by Game: the server rejected our position and this is the truth. */
  onCorrection: (pos: Vector3, reason: string) => void = () => {};
  /**
   * Wired by Game: the server did not take our HULL where we put it.
   *
   * `onCorrection`'s twin and deliberately not the same callback — see
   * `HullCorrection`. `tank` is the hardstanding index, which the receiver must
   * check against the hull it is actually driving: this can arrive a round trip
   * after the seat was given up, and applying it then would fight the wire's
   * own pose of a hull somebody else now has.
   *
   * `pos` is the shared scratch vector, so it is valid for the length of the
   * call and no longer — `onSpawn`'s rule.
   */
  onHullCorrection: (tank: number, pos: Vector3, reason: string) => void =
    () => {};
  /** Wired by Game: an event worth showing — a kill, a capture, a round ending. */
  onEvent: (event: ServerEvent) => void = () => {};
  /** Wired by Game: the connection came up or went away. */
  onStateChange: (state: ConnectionState) => void = () => {};
  /** Wired by Game: the server refused the handshake, and this is why. */
  onRejected: (reason: string) => void = () => {};
  /**
   * Our squadmates as the authority last stated them, or null before it has —
   * which a server too old for them never does. Restated through every death
   * and by nobody in between, so only a deploy screen may believe it.
   */
  squad: SquadMessage["mates"] | null = null;
  /**
   * Who leads our squad and the flag it is working, as the authority last stated
   * them, or null before it has — which a server with no leaders never does, so
   * null is also "there is no order to give".
   */
  order: SquadOrderMessage | null = null;
  /** Wired by Game: that moved. `was` is null for the first word of it in a seat or a round. */
  onOrder: (now: SquadOrderMessage, was: SquadOrderMessage | null) => void = () => {};

  /** Wired by Game: a new round has begun on this map. */
  onRoundStart: (mapId: string) => void = () => {};
  /**
   * Wired by Game: the ballot for the next map moved.
   *
   * Raised as well as stored for `onSeated`'s reason turned the other way
   * round: the first ballot arrives immediately before the `roundover` event
   * that raises the card, so `Game.endRound` reads the FIELD, and every tally
   * after it lands on a card that is already up and reaches it through this.
   */
  onMapVote: (vote: MapVoteMessage) => void = () => {};

  /**
   * Wired by Game: the welcome landed, and this is the side we are on.
   *
   * The one thing in the welcome the client cannot work out for itself.
   * `Roster.claim` seats the second human on team 1, so a client that assumes
   * team 0 reads every mine/theirs question in the game backwards — its flags,
   * its ticket strip, its minimap and the colours its own corpse falls in.
   *
   * It is RAISED and not merely stored because the welcome can arrive on
   * either side of the local map build: `joinMatch` books the round before the
   * socket is open. `Game.buildRound` reads `team` off this class when the
   * welcome was early; this is how it hears about it when it was late.
   */
  onSeated: (team: Team) => void = () => {};

  /**
   * The ballot for the next map as the authority last stated it, or null
   * outside the round-over window.
   *
   * Mirrored rather than tracked, on `slotKills`'s terms and for the sharper
   * half of its reason: `choice` is what the AUTHORITY has this client voting
   * for, so a press that was dropped by the socket or refused for naming a
   * candidate off the ballot leaves the button unlit rather than lit against a
   * tally that does not count it.
   */
  mapVote: MapVoteMessage | null = null;

  /**
   * The panes already broken when this client was seated.
   *
   * A FIELD rather than a callback argument, and for the same reason `team` is
   * raised as well as stored: the welcome can arrive on either side of the
   * local map build. Applied too early it would be written into a `GameMap`
   * that `installMap` is about to replace, and applied only on the edge it
   * would be missed whenever the welcome was the first of the two. `Game` reads
   * it in both places and `GlassSystem.catchUp` is idempotent, which is what
   * makes doing it twice correct rather than merely harmless.
   *
   * It is the running list for the whole round rather than a snapshot of the
   * welcome: every `glass` event appends to it as well as being shown, because
   * `installMap` resets `GlassSystem` and an event that arrived between the
   * welcome and the local build would otherwise be applied to a map about to be
   * replaced. See the `events` case.
   *
   * Cleared on `roundstart`: a rotation rebuilds the map and puts every pane
   * back, so last round's list is the one thing that must not survive it.
   */
  brokenPanes: number[] = [];

  /**
   * The live control points, kept as a field because a snapshot arrives on a
   * socket callback rather than on a frame — there is no call stack to thread
   * them down. `update` refreshes the reference every frame.
   */
  private points: ControlPoint[] = [];

  private uploadT = 0;
  private seq = 0;
  /**
   * A `hullcorrect` has arrived since the last `drive` went out — said ONCE,
   * on the next one, as `DriveMessage.resync`: the motion that report
   * describes is the correction's, and the authority's crash test rebases
   * on it rather than reading the stop as a landing.
   */
  private hullResync = false;
  private readonly scratch = new Vector3();

  /**
   * Whether the page OWNS this match — a match it hosts itself
   * (`LocalMatch`), as the offline round is — rather than sits in one a
   * server runs. **The AUTHORITY question, and the only one**:
   * restarting the round, choosing its map and
   * its difficulty, and a pause HOLDING the world are the
   * owner's, so every door that asked whether there was a session at all now
   * asks this. Nothing about PREDICTION may ask it — offline predicts exactly
   * as a match client does — and nothing in this class reads it.
   */
  readonly local: boolean;

  /**
   * `perTeam` is the roster the session's rigs are first built to — the map
   * it is opened for (`NetRoster`'s constructor); `setFielded` moves it.
   */
  constructor(kits: PieceKits, local: boolean, perTeam: number) {
    this.local = local;
    this.roster = new NetRoster(perTeam);
    this.grenades = new NetGrenades(kits);
    this.ordnance = new NetOrdnance(kits);
    this.conn.onStateChange = (s) => this.onStateChange(s);
    this.conn.onMessage = (msg) => this.receive(msg);
  }

  /**
   * Everything in `opts` is passed straight through and not kept here:
   * `Connection` holds it so a RECONNECT re-sends the same loadout and asks for
   * the same match, and a second copy in this class would be one that could
   * disagree with what is actually on the wire.
   */
  connect(opts: JoinOptions): void {
    this.conn.connect(opts);
  }

  /** Once the opening socket has sent its join, or failed to — see `Connection.joinSent`. */
  joinSent(): Promise<void> {
    return this.conn.joinSent();
  }

  /** Which match we are in, once the server has said. Empty before that. */
  matchId = "";

  /**
   * One frame of a networked round: draw everybody else, then report ourselves.
   *
   * `points` are the client's own `ControlPoint` objects, mutated in place —
   * `CaptureZoneSystem`, `HUD` and `Minimap` all hold references to them, so
   * they are updated rather than replaced.
   */
  update(
    dt: number,
    local: LocalState,
    points: ControlPoint[],
    cameraPos: Vector3Like,
    alive: boolean,
  ): void {
    this.points = points;
    // One render time for both, read once: the bodies and the grenades between
    // them are the same instant of the same round, and two calls to a clock
    // that moves would draw a grenade a hair ahead of the man it is landing on.
    const renderTime = this.conn.renderTime();
    this.roster.update(renderTime, cameraPos);
    this.grenades.update(renderTime);
    // The hulls and the AT kit, on the SAME render time as the bodies for the
    // reason the grenades share it: a tank, the man beside it and the rocket
    // coming at it are one instant of one round, and three reads of a clock
    // that moves would draw them at three.
    this.vehicles.update(renderTime);
    this.ordnance.update(renderTime);

    if (!this.seated || !alive) return;
    this.uploadT += dt;
    if (this.uploadT < UPLOAD_INTERVAL) return;
    this.uploadT = 0;
    // **A driver reports their HULL and not their body**, and the two are
    // exclusive — see `DriveMessage`. `local.hull` is non-null for exactly as
    // long as `Game.driving` is, so this branch and the seat are one fact.
    if (local.hull) {
      const h = local.hull;
      this.conn.send({
        t: "drive",
        seq: ++this.seq,
        time: Date.now(),
        tank: h.tank,
        pos: [h.position.x, h.position.y, h.position.z],
        yaw: h.yaw,
        tyaw: h.turretYaw,
        gun: h.gunPitch,
        // The chase camera's own aim, which is the ORDER the turret is walking
        // toward rather than where the gun has got to. It is what the shell's
        // cone is measured against on the far side.
        aimYaw: local.yaw,
        aimPitch: local.pitch,
        // Absent (undefined, which the encoder drops) on every drive but the
        // first after a correction.
        resync: this.hullResync ? 1 : undefined,
      });
      this.hullResync = false;
      return;
    }
    // **A gunner reports one BEARING and nothing else**, and it replaces the
    // `move` below for the driver's own reason: the hull carries him, so a
    // body sample would be one person in two places. Which of the three
    // branches is taken is the SEAT and never a mode — see `LocalState.gun`.
    if (local.gun) {
      const g = local.gun;
      this.conn.send({
        t: "gunner",
        seq: ++this.seq,
        time: Date.now(),
        tank: g.tank,
        myaw: g.yaw,
        mpitch: g.pitch,
      });
      return;
    }
    this.conn.send({
      t: "move",
      seq: ++this.seq,
      // The CLIENT clock, deliberately. The server measures the gap between two
      // of our samples to decide what step was possible, and both readings have
      // to come off the same clock for that difference to mean anything.
      time: Date.now(),
      pos: [local.position.x, local.position.y, local.position.z],
      yaw: local.yaw,
      pitch: local.pitch,
      crouching: local.crouching,
      sprinting: local.sprinting,
    });
  }

  /**
   * Reports a round this client just fired.
   *
   * `dir` must be the direction the bullet ACTUALLY flew — spread already
   * applied — because the server fires with zero spread along it. Sending the
   * clean aim instead would resolve a different bullet from the one the player
   * watched leave the barrel.
   *
   * `renderTime` is what the shooter was looking at, not now: other bodies are
   * drawn `interpDelay` in the past, so that is the instant the server has to
   * rewind them to for the shot to have meant anything.
   */
  sendShot(origin: Vector3Like, dir: Vector3Like, weaponSlot: number): void {
    if (!this.seated) return;
    this.conn.send({
      t: "shot",
      seq: ++this.seq,
      time: this.conn.renderTime(),
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
      slot: weaponSlot,
    });
  }

  /**
   * Announces a reload, so the people around this player can hear one.
   *
   * The one thing this client tells the authority about itself that the
   * authority has no way to re-derive, and it is safe to be exactly that
   * because it decides nothing: a magazine is the client's own, so this cannot
   * buy a round, a position or a hit — only a noise on somebody else's machine.
   * The server bounds the rate against the real reload times; see
   * `ReloadMessage` and `Match.onReload`.
   *
   * Fire-and-forget, unlike `sendDeploy`: a reload that was dropped by a socket
   * is a sound nobody heard, and by the time a reconnect could re-send it the
   * magazine is in.
   */
  sendReload(): void {
    if (!this.seated) return;
    this.conn.send({ t: "reload" });
  }

  /**
   * Asks to be deployed at one of the map's spawns.
   *
   * `spawn` is an index into `GameMap.spawns` — see `DeployMessage` for why it
   * is that and not an index into the list the screen is showing. This is an
   * ASK and the only one in the protocol that moves the local body: the server
   * decides whether the position is still one this team may use, when the
   * reinforcement clock allows it, and answers with a `spawn` event. Nothing
   * here puts the player in the world.
   *
   * The request STANDS until the authority answers it with a spawn, and that is
   * what makes it survive a socket. `joinMatch` books the local round before
   * the socket is open, so the deploy screen can be up and confirmable before
   * the welcome lands; and a reconnect re-seats this client into a fresh body
   * that is dead until it asks. In both cases the player has already pressed
   * the button, and a request dropped on the floor leaves them looking at a
   * screen that answered once and then wanted pressing again for no reason they
   * could see.
   *
   * The KIT rides with it — see `DeployMessage.weapon`. A player picks one
   * more than once in a match and the join only ever said it once, so this is
   * where the authority is told what the body coming back is carrying, and
   * therefore what its rounds are worth.
   *
   * `mate` is a squadmate's slot to come back in beside instead, or -1.
   */
  sendDeploy(
    spawn: number,
    weapon: string,
    equipment: string,
    throwable: string,
    mate = -1,
  ): void {
    this.pendingDeploy = { spawn, weapon, equipment, throwable };
    if (mate >= 0) this.pendingDeploy.mate = mate;
    this.flushDeploy();
  }

  /**
   * The deploy request the authority has not answered yet, or null.
   *
   * Cleared by the `spawn` event rather than by the send, which is what makes
   * it a standing request rather than a fire-and-forget: an unanswered one is
   * re-sent on the next welcome.
   *
   * …and by a `roundstart`, which is the one thing that makes an unanswered
   * one not worth standing for: a rotation retires every player on the
   * authority and drops their `deployRequest` with them, so there is nothing
   * left to answer it, and the index it holds names a spawn on a map that is
   * no longer being played. See the arm in `receive`.
   *
   * The KIT is held with it rather than read at the flush, because a standing
   * request outlives the screen that made it: what the authority must resolve
   * is the loadout the player confirmed this spawn with, not whatever the kit
   * screen happens to be showing by the time a reconnect re-sends the ask.
   */
  private pendingDeploy: {
    spawn: number;
    mate?: number;
    weapon: string;
    equipment: string;
    throwable: string;
  } | null = null;

  /**
   * Names one of the offered maps as this client's pick for the next round.
   *
   * `index` is an index into the standing ballot's `maps` and is checked
   * against it here as well as on the authority — not because the server
   * trusts this one, but because a press with no ballot open is a key arriving
   * after the window shut and there is nothing to send it about.
   *
   * Fire-and-forget: the answer is the next `mapvote`, which restates the
   * tally and this client's own place in it, and the card is on screen with
   * both on it for the length of the window.
   */
  sendVote(index: number): void {
    if (!this.seated || !this.mapVote) return;
    if (index < 0 || index >= this.mapVote.maps.length) return;
    this.conn.send({ t: "vote", map: index });
  }

  /**
   * Orders our squad to a flag, by its index into the map's control points, or
   * hands the choice back with -1. Only a leader's is sent, and only to a server
   * that has named one: an older one calls the message malformed and hangs up.
   * The answer is the next `orders`.
   */
  sendOrder(flag: number): void {
    if (!this.seated || this.order?.leader !== this.slot) return;
    this.conn.send({ t: "order", flag });
  }

  /** Hands our squad's lead to `slot`, or takes it for ourselves from a bot. On `sendOrder`'s terms. */
  sendLead(slot: number): void {
    if (!this.seated || !this.order) return;
    this.conn.send({ t: "lead", slot });
  }

  private flushDeploy(): void {
    if (!this.seated || this.pendingDeploy === null) return;
    this.conn.send({ t: "deploy", ...this.pendingDeploy });
  }

  /**
   * Reports a grenade this client just threw.
   *
   * `dir` is the aim, not the launch vector: `GrenadeSystem.throwAlong` applies
   * `CONFIG.grenade.throwLift` itself, so both sides tilt the same aim by the
   * same amount and get the same arc. Sending the already-lifted vector would
   * have the server lift it twice.
   */
  sendGrenade(origin: Vector3, dir: Vector3): void {
    if (!this.seated) return;
    this.conn.send({
      t: "grenade",
      seq: ++this.seq,
      time: this.conn.renderTime(),
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
    });
  }

  /**
   * Asks to be put into a hull, by hardstanding index.
   *
   * An ASK and nothing more, on `sendDeploy`'s model: this client mounts
   * nothing locally and the authority answers with a `seat` event either way,
   * having re-derived every term of the offer against its own copy — the
   * hull's team, its life, the distance to it, and whether the crew inside may
   * be turned out.
   *
   * `seat` is a PREFERENCE — see `MountMessage.seat`. Omitted it means
   * "whichever chair is free", which is what walking up to a tank asks; named
   * it is either the chair the offer promised or, from a player already
   * aboard, the request to CROSS to the other one. Both are the same sentence
   * and therefore the same message.
   *
   * Fire-and-forget rather than standing, unlike a deploy: a mount that was
   * dropped by a socket is a key press, and the player is standing next to the
   * tank and can press it again. A request that outlived its own frame would
   * be worse — it would put somebody in a tank a second after they walked away
   * from it.
   */
  sendMount(tank: number, seat?: number): void {
    if (!this.seated) return;
    this.conn.send({ t: "mount", tank, seat });
  }

  /** …and asks to get out. It names no hull — the authority knows which. */
  sendDismount(): void {
    if (!this.seated) return;
    this.conn.send({ t: "dismount" });
  }

  /**
   * Reports a round out of the tank gun.
   *
   * `dir` is the GUN's axis and not the camera's, which is the reticle rule
   * crossing the wire: the look is an order the turret is still walking
   * toward, and the shell goes where the barrel is pointing. The server fires
   * down its own copy of that axis regardless — this is what the cone check
   * bounds, not what the round is resolved along.
   */
  sendShell(origin: Vector3Like, dir: Vector3Like): void {
    if (!this.seated) return;
    this.conn.send({
      t: "shell",
      seq: ++this.seq,
      time: this.conn.renderTime(),
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
    });
  }

  /**
   * Reports a round out of the CUPOLA gun. `sendShell`'s twin, and a separate
   * verb for the reason `MgMessage` is: the two guns are fired by two people
   * in two seats, and the authority's gate for each is the chair rather than
   * the weapon.
   *
   * `dir` is the machine gun's own axis and not the camera's, which is the
   * same half of the reticle rule the shell's is.
   */
  sendMg(origin: Vector3Like, dir: Vector3Like): void {
    if (!this.seated) return;
    this.conn.send({
      t: "mg",
      seq: ++this.seq,
      time: this.conn.renderTime(),
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
    });
  }

  /**
   * Reports an anti-tank item leaving the hands — a rocket, or a mine.
   *
   * One method for both, because the third slot is one slot and which item is
   * in it is a fact the authority already holds off the join. `dir` is the aim
   * for a rocket and is ignored for a mine, which goes where `origin` says.
   */
  sendOrdnance(origin: Vector3, dir: Vector3): void {
    if (!this.seated) return;
    this.conn.send({
      t: "ordnance",
      seq: ++this.seq,
      time: this.conn.renderTime(),
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
    });
  }

  /**
   * The pool to `perTeam` bodies a side (`NetRoster.setFielded`, from
   * `Game.buildRound`), with the slung launchers the last roster message
   * named put back on it: a pool REBUILT for a new map or side is new rigs,
   * every tube off, and the roster that names them may have arrived first.
   */
  setFielded(perTeam: number): void {
    this.roster.setFielded(perTeam);
    this.drawLaunchers();
  }

  /**
   * Every body's slung launcher, as the last roster message says
   * (`SlotOccupant.launcher`): on for a bot that carries one, off for every
   * other body — a person, or a slot whose bot does not — since a roster
   * message or a re-addressed pool (`NetRoster.setBlockWidth`) can move the
   * tube to a different body. What the core decided (`Bot.launcher`), drawn;
   * nothing reads it back.
   */
  private drawLaunchers(): void {
    for (const soldier of this.roster.soldiers) soldier.setLauncher(false);
    for (const s of this.slots) {
      if (s.occupant.kind === "bot" && s.occupant.launcher) this.roster.at(s.index)?.setLauncher(true);
    }
  }

  /** Mirrored ticket counts, for the HUD. */
  get tickets(): readonly [number, number] {
    return this.roster.tickets;
  }

  private receive(msg: ServerMessage): void {
    switch (msg.t) {
      case "welcome":
        // The table's block width FIRST, before anything reads a slot: every
        // body is re-addressed to the slot this match numbers it by — the
        // ceiling when a server says nothing. See `NetRoster.setBlockWidth`.
        this.roster.setBlockWidth(msg.blockWidth ?? CONFIG.bots.maxPerTeam);
        // …which may have moved a tube to another body: back where the roster
        // put it, until the roster behind this welcome restates it.
        this.drawLaunchers();
        this.slot = msg.slot;
        this.team = msg.team;
        this.mapId = msg.mapId;
        this.matchId = msg.matchId;
        this.brokenPanes = msg.brokenPanes ?? [];
        this.seated = true;
        this.squad = null;
        this.order = null;
        // Interpreting the welcome is this class's job, not `Connection`'s —
        // so the match we actually landed in is handed back down for the
        // reconnect to aim at. See `Connection.pinMatch` for why a retry that
        // re-sent the ORIGINAL join would be a bug.
        this.conn.pinMatch(msg.matchId);
        // A deploy confirmed before the welcome arrived. Sent now rather than
        // forgotten — the player has already asked, and the seat is what they
        // were waiting on.
        this.flushDeploy();
        // Last, so that whatever `Game` does with the team is done against a
        // session that is already fully seated. A reconnect comes through here
        // a second time and can land in a slot on the OTHER team, which is why
        // this is an edge rather than a one-shot.
        this.onSeated(msg.team);
        break;

      // A new round on a new map, same seat. Only the map changes here; the
      // slot and team deliberately do not, because a rotation does not re-seat
      // anybody.
      case "roundstart":
        this.mapId = msg.mapId;
        // Last round's board is not this round's. The server clears and
        // re-sends its own within a snapshot of this message; clearing here is
        // what keeps the fraction of a second in between from showing a
        // finished round's kills against a map that has just been built.
        this.slotKills.length = 0;
        this.slotDeaths.length = 0;
        this.slotScores.length = 0;
        // Last round's broken glass, over last round's map. A rotation rebuilds
        // the world and every pane with it, so carrying the list would put
        // holes in this round's windows wherever last round's happened to fall.
        this.brokenPanes.length = 0;
        // Last round's grenades, over last round's terrain. Nothing will ever
        // send the end of a flight the rotation interrupted, so the pool is
        // dropped here for the same reason `Game.installMap` drops the local
        // one — and the local `Player`'s own copy is dropped with it there.
        this.grenades.reset();
        // Last round's armour, over last round's streets, and last round's
        // mines under them. Both for the grenades' reason: nothing will ever
        // send the end of a flight or the removal of a plate that a rotation
        // interrupted, and `installMap` rebuilds the fleet underneath either
        // way.
        this.vehicles.reset();
        this.ordnance.reset();
        // Last round's ASK, over last round's spawn table — and this is the
        // exact half of a rule the far side already keeps. `SimPlayer.retire`
        // drops the authority's copy across a rotation because the index names
        // a spawn on the OLD map, and this side held its own copy for a
        // different reason (an unanswered request is re-sent on the next
        // welcome) that stops being true at the same instant: a rotation
        // retires everybody, so there is no longer anything to answer it, and
        // what a reconnect would re-send is a stale index the authority
        // resolves by picking for us — a body in the world nobody asked for,
        // landing in whatever state this client's rebuild happens to be in.
        // A request is about a ROUND, and this is a different round.
        this.pendingDeploy = null;
        this.squad = null;
        this.order = null;
        // The ballot this round-start is the ANSWER to. It closed on the
        // authority before the map was built, and a client holding one past
        // that would draw a vote over a round that is already being played.
        this.mapVote = null;
        this.onRoundStart(msg.mapId);
        break;

      // The next map's ballot — see `MapVoteMessage`. Both halves, because the
      // card may not be up yet: the first of these arrives a message ahead of
      // the `roundover` event that raises it.
      case "mapvote":
        this.mapVote = msg;
        this.onMapVote(msg);
        break;

      case "roster":
        this.slots = msg.slots;
        this.roster.applyRoster(msg.slots, this.slot);
        this.drawLaunchers();
        break;

      // The board, whole. Copied INTO the arrays rather than replacing them,
      // because they are `readonly` fields other code holds a reference to —
      // the same reason `tickets` is written element-wise next door.
      case "scores":
        this.slotKills.length = 0;
        this.slotDeaths.length = 0;
        this.slotScores.length = 0;
        this.slotKills.push(...msg.kills);
        this.slotDeaths.push(...msg.deaths);
        // Absent from a server that predates the column, and an empty array
        // is exactly what that should read as — a board with kills and deaths
        // in it and no points, rather than one carrying last message's.
        if (msg.points) this.slotScores.push(...msg.points);
        break;

      // The latencies, whole, and copied in for the reason the board above is.
      // Deliberately NOT cleared on a `roundstart`: a ping is a fact about a
      // connection and not about a round, and the connection is the one thing a
      // rotation does not touch.
      case "squad":
        this.squad = msg.mates;
        break;

      case "orders": {
        const was = this.order;
        this.order = msg;
        this.onOrder(msg, was);
        break;
      }

      case "pings":
        this.slotPings.length = 0;
        this.slotPings.push(...msg.ms);
        break;

      case "snap":
        // The hulls FIRST, because the roster reads them: a body inside a tank
        // is not drawn standing in the street, and which bodies those are is
        // what the hulls have just said. See `NetRoster.setRiding`.
        this.vehicles.applySnapshot(msg);
        for (const soldier of this.roster.soldiers) {
          this.roster.setRiding(soldier.slot, this.vehicles.riding(soldier.slot));
        }
        this.roster.applySnapshot(msg, this.points);
        // Our own slot, so the grenades we threw and the rockets we fired are
        // left to the local copies already flying out of our own hand.
        this.grenades.applySnapshot(msg, this.slot);
        this.ordnance.applySnapshot(msg, this.slot);
        break;

      // The mine table, whole, and only when it has moved — see
      // `MinesMessage`. There is no local-slot filter on it: a player's own
      // mine is drawn from here like everybody else's, because a mine is laid
      // at the feet and never moves.
      case "mines":
        this.ordnance.applyMines(msg);
        break;

      case "events":
        for (const e of msg.events) {
          // Broken glass ACCUMULATES here as well as being shown, and that is
          // not bookkeeping — it closes a race with the local map build.
          //
          // `?mp` books the round before the socket is open, so the welcome and
          // `buildRound` arrive in either order, and every `installMap` resets
          // `GlassSystem` because a fresh build puts every pane back. An event
          // that landed in the gap was therefore applied to a map that was
          // about to be replaced and then lost — the client showing intact
          // windows the rest of the match had shot out, with nothing wrong
          // anywhere. Keeping the running list means `buildRound` can catch up
          // on the whole round rather than on whatever the welcome happened to
          // carry, and a reconnect gets the same treatment for free.
          if (e.e === "glass") this.brokenPanes.push(...e.panes);
          // Our own spawn is the one event that moves the local body, so it is
          // routed rather than merely shown.
          if (e.e === "spawn" && e.slot === this.slot) {
            // The answer to whatever we asked for, so there is nothing left
            // standing. Cleared before the callback, which is the one that
            // hides the screen that made the request.
            this.pendingDeploy = null;
            this.scratch.set(e.pos[0], e.pos[1], e.pos[2]);
            this.onSpawn(this.scratch, e.yaw);
          }
          this.onEvent(e);
        }
        break;

      case "correct":
        this.scratch.set(msg.pos[0], msg.pos[1], msg.pos[2]);
        this.onCorrection(this.scratch, msg.reason);
        break;

      // The same message about the thing a driver is actually simulating. It is
      // routed separately for the reason the message exists at all: a hull is
      // not a body, and the only hull this client predicts is the one under its
      // own driver.
      case "hullcorrect":
        this.hullResync = true;
        this.scratch.set(msg.pos[0], msg.pos[1], msg.pos[2]);
        this.onHullCorrection(msg.tank, this.scratch, msg.reason);
        break;

      // The handshake was refused — a full match, a match that has retired, or
      // a protocol the server does not speak. It carries a reason precisely so
      // it can be shown, and a lobby that sent the player here is the thing
      // best placed to show it.
      case "rejected":
        console.warn(`[net] refused: ${msg.reason}`);
        this.onRejected(msg.reason);
        break;
    }
  }

  dispose(): void {
    this.conn.close();
    this.roster.dispose();
    this.grenades.dispose();
    this.ordnance.dispose();
  }
}
