# Multiplayer

The contract for `server/`, `src/net/`, and the parts of `Game`, `BattleSystem`
and `CombatSystem` that a networked round changes. Read it before touching any
of them. [`CLAUDE.md`](../CLAUDE.md) keeps the summary — what a reader must not
violate even if they never open this file; everything below is the argument
under it.

The shape in one sentence: **a dedicated Node server runs the real simulation
with no Babylon in it, clients render it, and a roster slot is a slot whether a
person or a bot is in it.**

**The simulation it runs is not in `server/`.** `SimCore`, `SimPlayer`,
`LagComp` and `buildSimWorld` live in `src/sim/` (`BABYLON_EXIT.md` X2.5a),
and the core reads no clock and draws no seed: `Match` is its HOST, which loads
the world (`server/world.ts`'s `loadSimWorld`), hands each round
`freshSeed()` (or, on an owned match, its owner's seed) in `RoundSpec` and
anchors `SimCore.now` itself — on a server, and on the page's own offline
match alike (`BABYLON_EXIT.md` X2.5c). `simulate` and `corecheck` are the only
other hosts, each with the seed it was given. Nothing in `src/sim/` imports from
`server/`, and the gate below walks both directories.

**The core SPEAKS IN EVENTS, and a host hears it no other way**
(`src/sim/events.ts`, X2.5a C2). There is no outward callback on `SimCore`:
every death, award, flag, blast, seat, spawn and person's damage — and every
presentation fact the page will draw from, a round's tracer, a footstep, a
hull's kick — is written to one typed ring as NUMBERS CAPTURED AT EMISSION, in
emission order, and the host `drain`s after every call it makes on the core.
`Match.relay` is the bodies of the callbacks it used to install, reading the
event where they read the live object: a `damaged` carries the health the blow
left and the respawn clock it armed, a `botDown` the bearing, size and kind of
the killing blow, an `award` whether a person held the slot. **The drain after
EVERY call is what keeps the outgoing order the immediate callbacks' order**:
`Match` drains after each step and at the end of each message it handles, so
nothing it queues itself can land inside one call's events — and the core
writes a person's `hit` LAST of its round's events, where `Match.onShot` used
to queue it, because the shooter's hit credits pair off FIFO. A kind the wire
does not carry (a footstep, a tracer) is drained and dropped undecoded. **A
`hit` of any other cause rides the wire too, but only where the shooter's
screen owes it a mark** (`BABYLON_EXIT.md` X2.5c C4): a blast on a body, a
burn or a hull gun's round that killed one, and the tracks — what the page
predicts none of, which offline had always marked off the core's own `hit`
and a match never had. It carries a `cause`; absent is a round, which is
what an older server sends. `simulate` reads the same ring for its fight hash and
`--events`, folding each event's own `tick`.

**A person reaches the core through ONE door, `SimCore.submit`, and `Match`
VALIDATES while the core DECIDES** (`src/sim/commands.ts`, X2.5a C4a). Each
message handler runs this side's claim gates — `readClientMessage`'s shape,
the sequence number and client clock, the rate buckets, the cones and origin
slips, `validateMove`/`validateDrive` and the `correct`/`hullcorrect` they
answer with — and hands what it accepted over as one `SimCommand`: `move`,
`shot` (the claimed direction normalised, the server's `WeaponSetup` — the
command reads five numbers of it, `ShotWeapon` — and the client's render time
for the rewind), `grenade` and `ordnance` (the kind from
this side's kit record), `deploy`, `kit` (the pouch sizes `setKit` resolves),
`mount`/`dismount`, `drive`, `gun`, `shell`, `mg`. What DECIDES is the core's,
once, for every host: whose body moves, the rewound round (`rewind`, the
authority's `SimCoreOptions`), the POUCH COUNTS (debited only for an item the
pool took — a refused one raises `ordnanceRefused`, a throw included, which
`Match` relays as `refused`), the
SEAT POLICY (the swap, the offer, the named hull, the dismount the hull cannot
make — `mount`/`dismount` around `seat`) and when a person comes back in.
`submit` answers only whether the core acted, which is what the shell, mg and
ordnance buckets spend on; every outcome is an event. **No client reads that
answer**: it lives on the far side of a wire, so a client predicts what it
fires off its own state and the authority's refusal takes it back (a
`refused`, below). `npm run corecheck` drives the same script through
`submit` directly — the TRUSTED door, which no page uses any more and which
survives as the instrument's bare core — and through `Match` (the validated
door), and the two leave the identical event stream.

**Offline the page is a CLIENT OF A MATCH, and the match is its own**
(`BABYLON_EXIT.md` X2.5c C3/C4). There is no core on the page: the offline
round is an OWNED `Match` (`server/localMatch.ts`) that the page hosts itself
— in a Worker (`server/localMatchWorker.ts`), or on a `MessageChannel` in its
own thread when the Worker does not come up or `?simpage` asks
(`src/net/matchHost.ts`, the one code path either way) — and reaches through
the same `NetSession` and `Connection` a remote match is reached through. So
everything this file says about a peer is said about the offline player as
well: **every move and every drive the page reports is VALIDATED**
(`validateMove`/`validateDrive`, every claim gate in `server/wire.ts`), a
person's round is rewound to the frame it was aimed at, a throw the core
refuses comes back as a `refused`, and the bodies are drawn by `NetRoster`
off the snapshot. `Player` is the PREDICTION it is in any match (the sweep,
the ground, regen for the HUD — it keeps its `SIMULATIONS` entry because it
sweeps), and **the driven HULL is predicted on the page too** (X2.5a C4b):
stepped by `Vehicle.update` off the player's sticks and reported as `drive` (a
gunner's ring as `gunner`), the authority posing its copy — no message carries a
stick. What being OWNED changes is the match's, never the door's: the owner
steps its clock (`advance`, `hold`), begins each round with its own seed and
difficulty, plays its one map's
own roster and never rotates. So there is ONE host of the round a person
plays, `Match`, wherever it runs, and the page draws what it relays
(`docs/game.md`).

**A person's death is filed like a bot's** (X2.5a C3): counted at their own
door inside `takeDamage`, as `other`, and AUDITED a moment later in the same
call by the blow's own door — `settleKill`'s `KillLedger.personDown` writes
the cause and whether anybody was paid into that very `death` record, and a
person going up with the hull they rode is `crew`, uncredited, as a bot
crewman is. A death no door settles keeps `other`: the leash. The audit
moves no event and reaches no wire — `Match` relays a person's death off
`damaged`, as it always has. **`npm run corecheck` is the instrument for
everything about a person**, since `simulate` seats nobody: the kill awards
keyed on the victim's flag, a capture, the hull cases, the leash, the respawn
clock and seat/evict, asserted off the drained events with no `Game` — and the
same script through a real `Match` behind a fake transport, the validated door,
which must leave the identical award and death list (it leaves the identical
event stream).

**The authority imports nothing from `@babylonjs/core`, and a build gate says
so** (`BABYLON_EXIT.md` X2.3). It used to run under Babylon's `NullEngine`,
with a scene that existed for one thing at the end — the collider meshes
`buildServerWorld` stood up, which no ray and no sweep read any more (below).
Those went with the scene, the scene with the engine, and
`scripts/check-babylon-free.mjs` now walks the value-import graph from every
file in `server/` and `src/sim/` (and from every simulation module, which a
client builds too) and fails `npm run build` on any path that reaches Babylon. So
`dist-server` loads no Babylon at all, and what the client is gated on — an
adapter, a device, the two WASMs it must never fetch — is the client's alone.
The one place the two sides still have to agree is the world they stand in,
and that is `collision.ts` and `src/world/RayWorld.ts` below, neither of which
is a rendering question.

## The three decisions everything else follows from

**The server is the authority.** Bots, flags, tickets and damage are decided in
one process that no player controls. It is not a relay and there is no host
client — matches are public, played with strangers, and an unpoliced player
would be one with a permanent advantage.

**The authority re-runs the ray.** A shooter fires locally and flashes a
hitmarker; that marker is a *guess*. The round is reported, every target is
rewound to the instant the shooter was looking at, `CombatSystem.fire` is called
again on the server, and only that result deals damage. A client's claim is a
hint, never a fact.

**Movement is client-simulated and server-validated.** Each client runs its own
`Player` exactly as it does offline and reports where it ended up; the server
rejects what is physically impossible. This was chosen over replaying inputs
because `Player.update` reads `InputManager` and `CameraSystem` directly and
mutates some forty fields, and making it a replayable pure step is a refactor of
the largest entity file in the game. The price is stated plainly below.

**How HIGH a body may be is asked of the boxes under it, never of the nav
graph.** The graph samples one point a cell and leaves out what no bot walks, so
on Skarnvik it has no deck along the icebreaker's rail and no parapet on a
terrace, and a check that read it put an honest player back twenty times a
second for walking there. Within 6 m of what `ObstacleField.groundAt` finds —
the client's own ground probe — a body answers for nothing. Over a longer drop
it must be under the arc of a jump it could have left on, timed from the last
sample that had something under it (`BodyArc`, one per peer): **a fall is
always allowed and a hover is not**, for about a second. `npm run corecheck`'s
`skarnvik/high` holds both halves.

**And on a map with no wall, WHERE a player is allowed to be is two questions
rather than one.** `MapLayout.borderland` (Harrowmead; see
[`docs/world.md`](world.md)) carries the floor a margin past the play square,
and standing out there is ordinary rather than a cheat — so `validate.ts`
measures its extent against `map.size / 2 + map.margin`, and what runs a player
back in is `src/world/leash.ts` instead. **The authority holds the one that
counts**: `SimPlayer` owns a `Leash`, `SimCore` steps it against the last
position that player reported and kills through `takeDamage` like any other
death, which is also what makes a player who walks out and then stops sending
anything die out there rather than wait it out. **A person in a flying hull
is leashed too, and is put on foot before the kill** — a seat makes its
person invulnerable, so the kill used to be refused every step and a pilot
past the margin flew on for ever; the core gives up the chair (a `seat` event
saying so), then kills from nobody, and the hull is left where it was. **The client runs the same clock
and only draws it** — the countdown has to be on screen the instant the line is
crossed rather than a round trip later, and being a pure function of movement it
is prediction of exactly the kind this model already allows. **The leash costs
the wire almost nothing**: no message and no event — one existing field changes
MEANING, and one optional flag says what that meaning leaves out. `kill`
carries the killer's TEAM and derives it as `1 - victim.team`, because
friendly fire is excluded by construction and so the side that killed a person
is always the other one; a leash death is the one that breaks that premise
rather than the derivation, and it sends **`killer: -1`** so that sixteen
killfeeds say `OUT OF BOUNDS` instead of blaming the enemy. A client must guard
before indexing `CONFIG.teams` with it. Nobody dealt that blow, so it has no
BEARING either: both events carry the origin as a placeholder `from`, the
victim's own `damage` says so with **`dealt: false`** (no damage arc, and the
death cam's body drops rather than flying off the map's centre), and somebody
else's corpse is thrown from its own centre on `killer: -1` — which is to say
it falls where it stood (X2.5c C4's review: a match's arc and bodies had
always pointed at the origin, and C4 handed offline the same).

## What is NOT defended against

Worth being honest about, because a reader who assumes otherwise will build on
sand.

- **Aimbots.** An aimbot is unusually good input and nothing can distinguish it.
  The shot cone bounds the lie to something a real player could have aimed at,
  and that is all it does.
- **Wallhacks.** Every client is sent every body's position because it has to
  draw them. A dedicated server does not change this; only per-viewer culling
  would, and that is not built.
- **Cheating inside the movement tolerance.** Someone moving at 1.19× sprint
  forever is invisible to the validator. The margin leans deliberately toward
  letting a laggy honest player through, because a legitimate player yanked
  backwards has a worse experience than everyone has from a cheat worth 19%
  speed.
- **A clock bent inside its slack.** Every bound on a reported step is priced
  in the CLIENT's interval — the validators' allowance is a speed times it and
  the crash test's rate is a height over it — so the stamps are bounded: each
  peer's may lead or trail the clock its messages ARRIVE on by `STAMP_SLACK`
  (250 ms) and no further (`Match.onStamp`), on top of the per-sample
  `MAX_MOVE_GAP`. Before it, a client adding half a second to every stamp
  bought ten times the legal ground at `INPUT_HZ` for as long as it liked, and
  one adding a second measured every descent over a second and landed a
  helicopter free; now a stretched stamp spends the slack once and then
  advances at the arrival rate. What is left is the slack itself: a client
  that holds its stamps back by up to 250 ms and spends it on ONE interval
  stretches that interval by up to half a second — one sample's worth of
  extra ground, or one landing measured over 0.55 s instead of 0.05. An honest
  client never moves its lead by more than its network's jitter, and passes
  through to the bit (`npm run corecheck`'s `sarab/clock`).
- **A trajectory nobody flew.** The crash test charges what the reports
  DESCRIBE, and the descent is not bounded (`validateDrive`: falling is
  gravity's), so a client can report a gentle approach it never made and land
  free, or report a drop it never took and wreck its own helicopter — and its
  gunner with it — which is no more than flying it into the ground does. What
  the authority owns is the interval (above), the samples too close together
  to be a rate (`SimCoreOptions.reportGap`, skipped), and its OWN corrections:
  one that stopped the hull vertically is a rebase rather than a landing, and a
  rebase still pays a touchdown it was hiding (`src/sim/reportedLanding.ts`, "A
  broken series"; `sarab/break`).
- **A player who reloads quietly.** The `reload` message is the one thing a
  client tells the authority about itself that nothing can check, so a client
  that simply never sends one changes its magazine in silence and loses the cue
  that says "push me now". It is worth exactly what it costs to take: the
  server would have to own every player's ammunition to close it, and what a
  cheat buys is that fifteen people do not hear a noise.
- **A flood from many addresses at once.** The bounds below are per socket and
  per address, so what they stop is one host spending this process; a thousand
  hosts sending one connection each is a network-layer problem and there is
  nothing in Node that answers it. What the bounds do buy against that is that
  the cost per connection is bounded and known, rather than being whatever the
  attacker chose to send.

## The roster is the feature

`server/Roster.ts` holds **a slot table built once and never resized or
reordered — forty-eight slots on every match the server hosts.** A slot is
never created or destroyed — only who feeds it changes.

- A match starts as soon as one person is present. Every unfilled slot is a bot
  — unless the match was created without them, which fields none and is the one
  thing on this page that makes an unfilled slot mean "empty" (see "A match may
  field no bots at all"). Nothing in this file knows about that: it is a number
  the ROUND fields, and the slot table is the same forty-eight either way.
- A human joining takes the lowest-numbered SEATABLE bot slot on the thinner
  team; the bot there is **benched**.
- A human leaving un-benches it, and the bot rejoins through the ordinary
  respawn queue with its skill and squad intact.

**Benching is not killing, and this matters.** Joining a match must not charge a
team a reinforcement, and neither must leaving, so neither path touches tickets.
`BattleSystem.setBenched` takes the bot off the field without a death.

The bench lives in `BattleSystem`, as a `Set<Bot>`, and **not as a flag on
`Bot`**: which slots hold people is a fact about the roster, and `Bot` is an AI
combatant that has no business knowing a lobby exists. Every loop over `bots` in
that file must skip the bench — respawn, the think budget, `hittablesAgainst`,
`acquire`, `separation`, `hearGunshot` and the squad centroids all do.

**A launcher bot's row SAYS so** (`SlotOccupant.launcher`, absent on every
other row): which bot of a squad carries the tube is fixed when the pool is
built, so it rides the roster rather than every snapshot, and a client switches
that body's slung launcher off it (`NetSoldier.setLauncher`). Additive — an older
client draws no tube, as every client did before it.

**A slot index IS a bot index**, by construction: `Roster` lays slots out team 0
then team 1, `BattleSystem` builds its pool the same way, and both are sized
from ONE number — `Roster.perTeam`, which `Match.startRound` hands the core as
`RoundSpec.pool`: the ceiling, `CONFIG.bots.maxPerTeam`, on every match but an
owned one (see "A match its OWNER drives"). Keep that true or benching needs a
mapping that can disagree with itself.

### The table is the ceiling and the round is the map's

`MapLayout.perTeam` is how many bodies a side a map fields — Sarab and
Cinderhaven are 24 and every other map is 8 — and **a match fields it too**.
What it does NOT do is size the slot table.

- **The TABLE is `CONFIG.bots.maxPerTeam` a side (24, so 48 slots), on every
  map, for the life of the match** — on every match the server hosts; an
  owned one is the exception below, and is sized to the one map it plays. `SimCore`'s constructor calls
  `BattleSystem.setRoster` with it once and never again. It is forty-eight
  `Bot`s and no rig: the bodies' drawing is a client's — `NetRoster`'s
  `NetSoldier`s, off the snapshot, offline as online — which the authority
  never builds (BABYLON_EXIT.md X2.2 C7, X2.5c).
- **The ROUND is the map's**, pushed by `SimCore.startRound` through
  `BattleSystem.setFielded` and mirrored onto the table by
  `Roster.setFielded`. Bots outside it are set aside exactly as a benched one
  is — dead, off the field, no ticket, no target, no squad — through the third
  member of `BattleSystem.aside`.
- **The SEATS are the smallest map in the rotation** (`HUMANS_PER_TEAM`, which
  is `CONFIG.bots.perTeam` — 8 a side, 16 people, unchanged). `Roster.claim`
  will only ever seat a person in the first eight of a team's block, which
  every map fields.

That is what a per-map slot table would have cost, and each of the three is why
the table is the ceiling instead. A match rotates maps under ONE table, and team
1's block begins at the team's own size — so a table sized per map would
**renumber every player on team 1 at every rotation**, and a peer's slot is its
entity id on the wire, its `ScoreBook` row, its rewind history and the key of
eight per-slot tables in `Match`; `RoundStart` exists precisely so that a
rotation re-seats nobody. Capping the seats at the smallest map is what makes a
rotation onto a smaller map take BOTS off the field and never a person out of a
seat — **eviction is impossible by construction**, not prevented by a rule.

So a netplay round on Sarab is 24v24, of whom up to sixteen are people, and a
netplay round anywhere else is the 8v8 it always was. Two things follow from the
round being smaller than the table and both are on the wire: `RosterMessage`
carries `Roster.fielded()` and not the whole table, and the snapshot skips the
slots it does not field — a client pools one `NetSoldier` per slot it is TOLD
about. The arrays indexed BY slot (`scores`, `pings`) are deliberately sent at
full length, because a client indexes those with a slot number.

**A bot's callsign in a match comes from its row's place on the board, not from
its slot** (`Game.scoreRows`). They stopped being the same number here: on a map
fielding eight a side team 1 sits at slots 24-31, and `callsign` laps every
sixteen names, so naming from the slot would have put every unsuffixed name on
one team and every suffixed one on the other. The board is the roster in slot
order and the roster is only the fielded slots, so its index is dense and
team-blocked exactly as the offline one is.

`server/simulate.ts` used to be the one place on this side that asked for the
map's own roster, and it no longer asks at all: `startRound` fields it.

Team balance is corrected by *arrivals*, never by moving anybody. Being
reassigned mid-round is disorienting; `Roster.claim` always takes the thinner
side, so an imbalance left by departures heals on its own.

**Which side the local player is on comes from the welcome and from nowhere
else.** That balance rule puts the SECOND person into a match on team 1, so a
client holding a hardcoded 0 reads every mine/theirs question in the game
backwards at once — the ticket strip, the flag colours, the minimap, the spawns
the deploy screen offers, the killfeed's "was that us", and the colours its own
body falls in. `Game.applyPlayerTeam` is the single funnel, and `buildRound` is
the single caller: `joinMatch` books the local round before the socket is open,
so the value is read off `NetSession.team` on the way through. What the funnel
is for is the short list of things painted ONCE in a side's colours — the death
cam's stand-in body, the minimap backdrop, the HUD strip outside `playing`, the
deploy screen's spawn list. Everything else reads `player.team` live every frame
and needs nothing.

**A welcome that lands AFTER the build no longer repaints anything: it rebuilds
the round.** The reason is that the index the authority seats you at and the
side you LOOK at are now two questions (`src/core/teamView.ts`): every player
sees their own side as amber Valeguard and the other as red Redline, so a match
that seats you on team 1 has to paint every body in it the other way round. That
is a decision taken when a rig is BUILT rather than a coat over one — the two
kits differ in silhouette as well as in hue — so `buildRound` sets the viewer
before `installMap` and the rig pools, and `onSeated` answers a side that
disagrees exactly as it answers a map that disagrees, with `startRound`.

**The rig POOL outlives a round, so the side is half of its identity.**
`NetRoster.setFielded` is a no-op at an unchanged pool, and it
also compares the side it was painted for — without which the rebuild above
reaches nothing, since the pool's size did not move. (It rebuilds RIGS and not
bots: the simulation's pool, `BattleSystem.setRoster`, follows size alone,
since a side is a picture.) Its bodies are built in the CONSTRUCTOR, which
runs when the session opens and therefore before the welcome that says which
way round to paint them. There were two such pools until `BABYLON_EXIT.md`
X2.5c, both held to this rule; the page's own `BattleView` went with the core
the page used to hold, and every round's bodies, the offline one's included,
are this pool's.

**Everything the two clients disagree about is presentation and stops there.**
The team INDEX on the wire, in the target lists, in the score and in the spawn
rules is the authority's on both machines; `teamLook` is only reached by a name,
a palette and a kit. The two absolute readers left are naming the presentation
PAIR rather than a side — the menu's intel plate, which is drawn before there is an
authority to seat anybody, and the round-over card's `mine`/`theirs` slots,
which `Game` now fills in the viewer's order.

## On the client, a bot and a person are the same thing

`NetSoldier` is a `Combatant` with a `SoldierRig`, posed from snapshots. It never
thinks, never moves itself, never fires and never decides it is dead.
`NetRoster` pools one per FIELDED slot, built once per map and never
disposed.

The client is **not told** which slots are people. That is what makes "start
without a full lobby" and "give a leaver's slot back to a bot" one mechanism
instead of two: a slot changing hands touches no mesh, no pool entry and no
index.

Two consequences to preserve:

- **`SoldierMotion` is shared** (`entities/SoldierMotion.ts`). Both `Bot` and
  `NetSoldier` own one and advance its gait by distance travelled over the same
  `strideLength`, read the travel direction off the feet the same way, and
  kick and reload it off the same events (`fire`, `reload`). If they differed, a
  bot and a person moving side by side at the same speed would swing their legs
  at different rates — which is precisely the tell that would give away which
  bodies are AI. (What does differ is a BUILD, which is the slot's whoever is in it:
  `docs/bots.md`, "Weight, and one soldier from the next".) A client kicks a body as its tracers are DRAWN
  (`Game.drawNetShots`, on the tracers' own spacing) and starts its reload off
  the `reload` event — a named weapon's `reloadTime`, or a default-skill bot's
  for a slot that names none.
- **The walk weight is derived server-side**, from ground actually covered, not
  reported by the client. An animation flag a client sets is one it can lie
  about.
- **A person's body falls over on the same field a bot's does.**
  `SimPlayer.deathProgress` is `Bot.deathProgress` derived from the respawn
  clock, and it rides `EntityState.dead`. Both are keyed to `death.hideTime`, and
  what a client does with the field is hide a body when it reaches 1 — so sending
  a bare `1` instead, which is what it did, makes a killed player VANISH on the
  tick they die, and takes the ragdoll with them because the rig is gone before
  the pool is offered it.
- **A stance is a stance whoever is in it.** `animateSoldier` takes a blend and
  three things pass one — a person's key, a bot behind cover (`Bot.stance`), and
  the death cam's stand-in — so one rig and one code path draw all of them, and
  `Match` puts a bot's on the wire in the same field as a person's. See below for
  why the stance is a number rather than the boolean the client sends up; every
  word of it applies to the bot, whose blend the authority is likewise the only
  thing that eases.

## A stance is drawn where the authority has it, or it is worse than not drawn

The client sends `crouching` as a boolean, the authority eases it into
`SimPlayer.crouchBlend`, and **the SNAPSHOT carries the blend** — not the
boolean, and not nothing.

Not nothing, because a drawn body that does not crouch is an invisible
advantage. The authority drops a crouching body's eye to `crouchEyeHeight` and
its hit sphere to `crouchCenterHeight`, half a metre each — a player's in
`SimPlayer`, a bot's in `Bot.syncTransform`, and both ask `entities/stance.ts`
for it; an observer drawing
them upright aims at a helmet the sphere no longer reaches, and the round the
shooter watched land is a miss the server never saw a reason for. The same body
is also drawn head-up over a wall it is genuinely hidden behind. Both are the
`visible but unhittable` failure `config/player.ts` argues at length, arriving
over a wire instead of out of a config.

Not the boolean, because a client cannot ease it. `SimPlayer` runs the same
`crouchBlendSpeed` ease `Player` runs (`easeStance`), so the eye and the sphere
take a quarter of a second to travel — and a client running its own ease against
that one would disagree with it for that whole window, by up to the same half
metre it was sent to fix. Sending the number the authority actually used makes
the disagreement unrepresentable: `NetSoldier` interpolates it between samples
like every other field, poses the rig from it, and derives its own copies of the
centre and the eye from it, so what a shooter aims at and what `LagComp` rewinds
are the same shape at the same instant.

The pose is derived rather than authored for the same reason (`SoldierModel`).
`CROUCH_DROP` is read from `camera.eyeHeight - player.crouchEyeHeight`, the legs
are folded by inverse kinematics to carry the hips exactly that far down with
the boots planted, and the spine's own lean is subtracted from the drop it
buys — so the drawn head lands on the eye the authority is using, at every point
of the blend and not only at its ends. Retune the crouch in `CONFIG` and the
drawing follows; author the pose by hand instead and the two drift apart the
first time anybody does.

`EntityState.crouch` is optional and absent means standing, so it is additive in
the same way `fired` and `present` are and needs no `PROTOCOL_VERSION` bump. It
is omitted while a body is standing, which is most bodies most of the time and
was every bot in the game before one could take the stance.

## Coming into the world is an ASK, and it is the only one

A person chooses where they drop in, in a match exactly as offline: the deploy
screen is the same screen, offering the same list, and the difference is only
who acts on the choice. The client sends `deploy` and the authority puts the
body somewhere; **nothing on the client may place it.** That is the same rule
the rest of this document argues for a bullet, applied to the one question a
shooter cannot afford two opinions about — where somebody is.

**A person is deployed only when they have BOTH waited and asked.** The
reinforcement clock in `SimCore.step` says when and `SimPlayer.deployRequest`
(written by the core's `deploy` command) says where, and neither is enough alone. There is deliberately no timeout into
the world: a player looking at the map is doing the thing the screen is for, and
the alternative is yanking them out of it mid-decision. A slot whose person is
still choosing is simply a slot with nobody on the field — which is what it was
while they were dead anyway.

**The index on the wire is into the MAP's spawn table, not into the offer.**
The offer — `ConquestSystem.deployOptions` — is derived from flag ownership and
re-derived every frame, so its indices renumber the moment a flag changes hands
and the same number means two different places on two machines a round trip
apart. `GameMap.spawns` is the layout module both sides build from and never
moves. `spawnIndex` is the client's half and `deployAt` is the authority's, and
the authority's half is the check: a spawn is honoured only if it is in the list
that team would be offered *now*. The enemy's gatehouse, a flag lost while the
message was in flight and an index that is not a spawn at all are all refused by
that one lookup.

**A refusal costs the position and never the reinforcement.** `spawnPointFor`
falls through to the pick a bot would get, because the player asked to come back
and coming back is not the part they are asking permission for. A refusal that
left them dead would be a client desync — a list a tick out of date — punished
as though it were a cheat.

**The request stands until it is answered, on both sides.** `NetSession` holds
it and re-sends on the next welcome, because the two moments a client is seated
without being in the world are exactly the two where a dropped request strands
somebody: a confirm made before the welcome lands (the local round is booked
before the socket opens), and a reconnect, which seats this client into a fresh
body that is dead until it asks. The server holds an EARLY ask rather than
refusing it, for the mirror reason: the client's countdown is the one the player
watches and it legitimately reaches zero a trip ahead of the server's.

### A SQUADMATE may be asked for instead, and is refused under fire

`DeployMessage.mate` names a roster slot, tried before `spawn`. It is a claim like
the index, and the core judges it when the request is SPENT
(`SimCore.squadmateFor`, the one copy): a different body of the same squad
(`entities/squads.ts`), a person or a bot, alive, fielded, on foot, and **not
under fire** — hit, or a round close by, in the last
`CONFIG.conquest.squadSpawn.underFire` seconds (`underFireT`, one clock a body,
set by the blow and by `CombatSystem.onNearMiss`). Firing at somebody does not
count. No bot's thinking reads that clock: in `BotMemory` it would be a search.

**The ground is `SpawnGround.pickBeside`'s**: every spot within a short WALK of
the mate (`NavGrid.walkAround`, a flood off the graph's links, since a body that
moves has no flow field), asked what a flag's spots are asked. **The one
difference is that it never settles**: where every spot is watched or has an enemy
close, a flag gives its safest and a squadmate gives nothing.

**A refusal costs the position and never the reinforcement**: the body comes back
where `spawn` says. A client sends -1 there, so a server too old to know `mate`
picks for the player, and neither field moves `PROTOCOL_VERSION`.

**What the page may say beforehand is `SquadMessage`**: each squadmate in the round
and `open`, `down`, `hull`, `fire` or `exposed`, by the same questions the ask is
judged by (`SimCore.squadOutlook`, which draws from no stream, so a fight is the
same whoever is looking at a deploy screen). It is addressed, and sent only to a
person who is DEAD: `exposed` is a fact about where enemies are looking.
`Match.squads` asks on the first snapshot of a death and five times a second after
it, 0.2 to 0.3 ms a time and 1 ms at worst on the dev box, and sends what changed.
`corecheck` holds it to the answer the ask then gets. `EntityState.pinned` says under fire alone,
to that body's own side (`Match.sendSnapshot`): whom the other side's rounds are
finding is theirs to guess.

### A squad's LEADER orders it to a flag, and only that squad is told

`OrderMessage.flag` is an index into the map's control points, or -1 to hand the
choice back to the planner. Its shape is all `server/wire.ts` and `Match` ask: who
leads is the core's rule (`SimCore.leaderOf`, `docs/bots.md`), and a refusal is
silent, the page having been told who leads.

**`SquadOrderMessage` is the answer and the standing fact**: the leader's slot, the
flag being worked, and whether the leader chose it or the planner did. `Match.orders`
sends it on the snapshot after it changes, and again after a `roundstart`, **to the
people of that squad and nobody else**, because it says where four bodies of one side
are heading. However fast a leader sends orders, a snapshot carries one answer.

**`LeadMessage` hands the lead over**, or takes it from a bot, and names a roster slot:
the core judges it (`SimCore.appoint`), and the same message is the answer. An owned
match answers both while it is HELD as well (`Match.hold`), no snapshot being due.

**A client that has heard no `SquadOrderMessage` sends no order**
(`NetSession.sendOrder`). An older server calls a message it does not know malformed
and closes the connection, so the message it never sends is what says it cannot take
one. Neither type moves `PROTOCOL_VERSION`.

### The KIT rides the deploy, because it is chosen more than once

**A player picks a loadout at the menu and then picks it again on every death,
and the join only ever says it once.** The kit screen is reachable from the
deploy screen — that is the one moment inside a round when the weapon is
already put away — so a person who switches to the sniper on their third death
has been carrying it locally ever since. `Match.admit` resolved
`Join.weapon` into the slot's loadout at the handshake and nothing ever wrote it
again, and since the authority is what pays a round out
(`SimCore.resolveShot` reads `weapon.damage` and the fall-off off that
entry), every round the player fired for the rest of the match was worth
whatever they had joined with.

**The failure had no symptom anybody could see.** The client resolves its own
shot for the tracer and the hitmarker, so the gun on screen behaved exactly as
the table says; what disagreed was the only opinion that counts. It reads as
the weapons themselves being wrong — a sniper round that does not kill, an LMG
round paying the marksman rifle's fifty — which is a bug report about the
balance table and not about the wire.

So `DeployMessage` carries the two kit ids beside the spawn, and `Match.onDeploy`
resolves them through the same `setKit` the handshake uses. Four things make
that the right door rather than a message of its own:

- **It is the one door every body comes through.** A person enters the world
  only by asking (above), so a kit that rides the ask cannot be missed by a
  path that forgot to send it.
- **The change is only ever made while dead**, which is what `onDeploy` has
  already checked by the time it writes. A living player's loadout still cannot
  change under them, and two things rest on that: `fire`'s `w`, which is read at
  the snapshot rather than remembered at the trigger, and `onReload`'s gate.
- **Ids in, numbers here.** Both are resolved against this side's own tables,
  exactly as the join's are and for the identical reason — a client that could
  state its own damage would state whatever it liked. An id this build has never
  heard of falls back to the default rather than being refused.
- **Absent means unchanged**, so the fields are additive: a client that predates
  them keeps what it joined with, which is what every build before them meant.

**No `PROTOCOL_VERSION` bump, and it does not earn one.** Both fields are
additive in both directions: an older client sends neither and keeps what it
joined with, and an older server reads a `deploy` it does not recognise the
fields of as the spawn ask it always was — `readClientMessage` checks that the
fields a handler will read are there, never that nothing else is.

**`NetSession` holds the kit WITH the standing request** rather than reading it
at the flush, for the reason the request stands at all: a re-send after a
reconnect must carry the loadout the player confirmed that spawn with, not
whatever a kit screen happens to be showing a minute later.

### A round says WHICH of the two weapons it left

`ShotMessage.slot` is `Player`'s own slot index — the numbers the `1` and `2`
keys name, which is why they live in `entities/weapons.ts` beside `SIDEARM`
rather than in `Player`: `server/` names them too and cannot import that file.

Everybody carries the sidearm whatever else is in the kit, and its numbers are
not the primary's. The field was on the wire and read by nothing: the client
sent a literal `0` and `onShot` resolved every round out of the primary, so a
pistol round was paid at the primary's damage and fall-off and gated at the
primary's rate — a sniper's hundred out of a sidearm at one end, and a nerfed
pistol at the other. It is a CLAIM like every other field on that message and is
treated as one: anything that is not the sidearm's index resolves to the
primary, which costs a lying client its own sidearm and buys it nothing.

**What still reads the primary is the `fire` event's `w`**, and that is the
sound and the minimap reveal rather than the round. A swap takes a third of a
second and the event is coalesced per slot per snapshot interval, so one weapon
id per slot per interval is the shape the message has; a player who fires the
pistol is heard firing their primary. Worth knowing before it is read as this
bug again — it costs a cue and no damage.

### The rate gate is a BUCKET, because arrivals are not a cadence

**A client cannot fire faster than its weapon's `shotInterval` — sustained.**
It used to be a minimum SPACING, and that measures the wrong thing: what the
server can see is when rounds arrived, and when they arrived is the network's
schedule and not the shooter's. Ten per cent of an interval is 5 ms on the
carbine, 8 on the SMG and 10 on the LMG, all of them under the jitter of an
ordinary wireless connection — and a burst delivered a few milliseconds tight
lost rounds SILENTLY. No correction, no event, nothing on either screen except
a body that did not fall. Three carbine rounds are a kill and two are 68, so
the symptom is again the weapon quietly not doing what the table says.

Credit accrues in real time, a round spends one interval of it, and the cap is
one interval plus `SHOT_SLACK` (150 ms). The sustained rate is therefore exactly
the weapon's, and what a stall may hand back is 150 ms of rounds and no more —
on the carbine a burst arriving in one packet, which is the case it is for; on
the sniper one round 150 ms early against an interval of 1250. A refused round
still banks what it could not spend, or a client firing into a closed gate would
never accumulate anything. It leans toward letting a laggy honest player
through, exactly as the movement tolerance above does and for the same reason.

**A weapon just DRAWN has no cooldown, and the gate has to know that** —
`Player.completeSwap` drops the fire cooldown with the weapon that earned it,
because the swap has already cost more time than either. A bucket that did not
know it ate the first round out of every gun whose interval is longer than its
own draw, and there is exactly one: the sniper draws in 1.0 s and cycles in
1.25, so "swap and shoot" — which is what the second slot is FOR — lost the
round silently. The swap is INFERRED rather than reported: the hands changed if
this round claims the other slot, and it cost at least the drawn weapon's own
`drawTime`, during which nothing can have fired. That second half is what stops
the refill being a cheat — a client alternating its claims to farm full buckets
must go a whole draw without firing to earn each one, which bounds it at one
round per 0.34 s, slower than any weapon in the kit.

**Every claimed round spends from the same bucket — the rifle, both hull guns
and the AT slot** (`RateGate` in `server/claimGates.ts`, one per slot per gun).
**The direction and the origin are measured ONCE too**: all five claim arms
(shot, grenade, shell, cupola round, ordnance) call `claimGates`' `claimedDir`,
`lookDir`, `withinCone` and `withinSlip`, with one zero-length threshold —
two of the five inline copies refused a direction under 1e-6 and three under
1e-3. Each gate's SIZE stays in `Match`, beside its argument. The
hull guns and the AT slot were minimum spacings until 6c4183e, and at the
cupola gun's nine a second that was 11 ms of slack. **Behind them, the hull's
own clock was a second spacing**: `Vehicle.fireGun`/`fireMg` refuse a round
until the reload has run out on the simulation's 60 Hz tick grid, with no slack
at all, so a gunner firing at exactly 9/s was refused whenever a round landed
six ticks after the last instead of seven. The authority therefore asks that
clock with `HULL_EARLY` (`SHOT_SLACK`, 150 ms) of tolerance for a person's
round (`early` through `SimCore.resolveShell`/`resolveMg`), and **the
bucket is the rate limit for it**. The clock is still asked because it is the
HULL's and a seat changes hands: a person who turns a bot out of the driver's
seat the moment it fired cannot fire through its reload. On the cupola gun
150 ms is longer than the whole interval, so there the clock never refuses what
the bucket passed. A bot crew fires on the hull's clock with no tolerance,
since nothing it does crosses a network.

**A reload announcement is still a plain timestamp**, and should stay that way:
it is not a schedule anybody is trying to keep to the millisecond.

**A reconnect puts the deploy screen back up, over whatever was on it.**
`Game`'s `onSeated` does that from `playing` and `dying` — the client's old slot
is gone, its new one is dead, and every movement sample it sends is dropped as
"a dead player reports nothing worth keeping", so a client that carried on
playing would be a ghost nobody can see or shoot. It deliberately does NOT do it
from `deploy`, where the screen is already up and re-showing it would reset a
selection the player is in the middle of making.

**The deploy screen keeps its place by IDENTITY.** Its list is live in a
netplay round — a flag falling two hundred metres away removes a row — so a
carried index would quietly become a different position under a hand already on
Enter. This is the same rule the lobby follows, arrived at from the other
direction.

**`PROTOCOL_VERSION` is 3 for this**, and it earns the bump: the change is to
who acts first, so a version-2 client against a version-3 server would sit dead
in a live match forever, alive on its own screen and absent from everyone
else's. Refused at the handshake, it is a sentence the lobby prints instead.

**The deploy screen and every lid over it step the netplay frame, and there is
no state left that draws a live round without stepping it.**
`Game.updateNetWorld` is called from `updateWorld` for the states inside the
round and from `updateNetUnderCard` for the ones that are outside it, because a
player waiting to come back — or sitting in a menu — is watching a fight that
has not stopped for them: unstepped, sixteen bodies stand frozen behind the card
and snap on the frame they leave it, the ticket strip under it shows the round
they died in, and the flags the deploy offer is derived from never arrive at all
before the first deploy, so a player joining a match in progress is offered their
home spawn and nothing else. `RagdollSystem` is in that method for a sharper
reason than symmetry: `updateNet` is what raises an interpolated death, and a
death raised while the pool is not stepped is a corpse that takes a rig and hangs
in the air for the rest of the round. It stays out of `menu`, which is a round
that is not running — and `menu` needs no test of its own, because `enterMenu`
calls `leaveMatch` and `this.net` is null in every state that reads back as one.
A `paused` netplay round IS running, which is the whole difference between a lid
here and a lid offline.

**The scoreboard is up on that screen too.** It is where a player spends every
reinforcement clock of every death, watching a round they are not in — the exact moment "how is this going" is worth asking.
`Game.pushScoreboard` runs from `tick` for `playing`, `dying` and `deploy`
alike, so the panel follows the round rather than the weapon in your hands.

**So a networked lid covers the local half of a frame and nothing else**, and
the things a pause normally freezes alongside the world have to be let go with
it. The HUD keeps its real `dt` — a killfeed held at zero stacks the kills that
arrive while the card is up and fades the lot on the resume. The reinforcement
countdown keeps running, because it is the server's `SimPlayer.respawnT` that
gates the deploy and the local copy is a number on a card plus the gate on its
own button: a lid that stops it makes a player wait out time the authority has
already given back. The audio clock is left running, which is the least obvious
of the three: `hit`, `damage` and `explode` sound straight from the message
handler in whatever state the client is in, and against a suspended
`AudioContext` they neither play nor reach `onended`, so each holds a voice
against the cap until the resume and then they all fire on the same instant.

**Four lids — `paused`, `settings`, `loadout` and `lobby` — and `settings` is the
one that can be raised over another**, so what a frame owes cannot be read off
`Game.state` alone: `ScreenStack.under` looks through the stack for the step at
the bottom of it, and `worldHeld` asks the only question the HUD's clock cares
about. **No lid decides any of this for itself.** Each declares `roundBehind` in
`SCREENS` ([`docs/states.md`](states.md)) and `Game.updateRoundBehind` — one call,
from `tick`, for whatever is on screen — is what steps it, so a fifth screen
cannot be written without an answer. It used to be a call each screen had to
remember, under a comment saying the next one owed the same; the kit screen is
the one where that was easiest to skip and worst to skip, its scrim being opaque
but for the stage the weapon turns on, so the freeze behind it is nearly
invisible and the snap on the way out is unattributable.

What a lid still covers is everything that would be a decision — the player does
not move, shoot or upload; `updateNet` asks for `state === "playing"` before it
sends a move sample, so a paused client is already indistinguishable on the wire
from one standing still. **That is the cost of the feature and it is not a
bug**: the body stays in the world, breathing and shootable, for as long as the
menu is up.

## A death, on the side that only watches

The authority decides who died and has already charged the ticket, written the
killfeed line and started the respawn clock before a client hears about it. What
is left is a body falling over, and that is the client's alone — the same
`RagdollSystem` pool and the same single refusal (past the map's body draw
distance — its `fogEnd`, or its `bodyDrawDistance` where it states one) as offline,
with the same eviction of the oldest corpse when the pool is full. Three things
make that work and each has a way of failing quietly.

**The trigger is the interpolated death, not the `kill` event.** `NetRoster`
reads the `alive` edge either side of the one call that can move it and raises
`onDeath`; `Game` wires that to `ragdolls.spawn` — the one trigger for a body
falling, offline and online alike since the page stopped holding a core of its
own (`BABYLON_EXIT.md` X2.5c; until then the offline core's `botDown` event
reached a `Game.botDown`). Two reasons it is not the event. The event arrives in
real time and the body is drawn `interpDelay` behind it, so spawning from the
event throws a corpse a tenth of a second before the round that killed it appears
to land. And every death is in the snapshot stream by construction, whereas an
event is a message a reconnect can drop — a missed killfeed line is a missed
line, but a missed corpse is a body that never falls.

**The `kill` event still has to arrive, because it carries the throw.** `from`,
`amount` and `kind` are the killing blow's origin, size and nature — the triple
`damage` already carried, and the triple `RagdollSystem.applyImpulse` needs — so
the event ARMS a soldier and the interpolated death SPENDS it. An unarmed death
is still a death: a zero-length direction reads as "straight up" and a missing
`kind` reads as a round, so the body falls over where it stood instead of being
thrown, which is what a lost `kill` should look like and is never a body that
fails to fall. **`kind` is OPTIONAL on both events and absent means `bullet`**,
which is what a server built before a blast could throw a body sends and what
every death on this wire used to mean.

**A person reads their OWN death off `damage`, and somebody else's off `kill`.**
That is why the kind is on both: the pair `damage`/`died` is the only thing a
client is told about its own body going down (`kill` names the victim but the
local player has no roster soldier to arm), and `Game` holds the triple in
`netDamageFrom`/`netDamageAmount`/`netDamageKind` from the `damage` until the
`died` that spends it on the death cam.

**One `kill` event per death, and the server has two doors onto that.**
The core's `botDown` event is written for every bot that goes down and its
`damaged` (with `killed`) for every person, whoever dealt it — a rifle, a
blast, another client's round — and `Match.relay` turns each into the `kill`.
A person's round raises only the `hit` besides: a second `kill` from there would put two lines in the
killfeed for one body, and it is the poorer of the two anyway, because it does
not know where a bot's killing blow came from. The killer's team on a person's
death is DERIVED (`1 - victim.team`) rather than carried, because friendly fire
is excluded by construction everywhere in this game.

**`SimCore.resolveShot` is the third way a bot can die, and it is the one
that was not charging for it.** `BattleSystem.onBotKill` fires for a bot shot
by another bot and the grenade handler fires for a blast, but a person's round
reaches `CombatSystem.fire` through `resolveShot` and touches neither — so every
bot a human killed cost that team no reinforcement at all, and the only thing
draining their tickets was the flag bleed. It is charged there now, one line
after the resolve — and it is the offline round's charge too, because the
offline round is the same core (`BABYLON_EXIT.md` X2.5a C4a; since X2.5c, the
same `Match`). The failure mode is worth remembering because it is silent in
both directions: rounds simply ran long, which reads as mistuned
config rather than a missing call.

**While the pool owns a rig, `NetSoldier.update` stands aside entirely** — the
same answer the offline page's own rig gave while it drew bots off a core of
its own (`BotRig.follow`, gone with that core at X2.5c), and for the same
reason: the joints are posed off the solver's pose arrays (`Joint.pose`), and a
second writer on those joints is two things posing one body. `alive` is still read from the samples
ahead of that guard, because it is the pool's own self-defence — a slot whose
subject came back to life releases it on the next step, and it can only know that
from the wire.

**The local player's own death is the death cam, and it runs here too.** The
`died` event routes to `enterDying` rather than straight to the deploy screen: a
death cam decides nothing, so nothing about it belongs to the authority except
the clock, which arrives on the event as `respawnIn`. The bearing and size of the
blow come from the `damage` event the server queues immediately ahead of it —
`died` carries a slot and a clock and nothing to throw a body with. And because
`dying` is a STEP and not a lid, `updateNet` is called from `updateWorld` rather
than from `updateGameplay`: on the other side of that split, the four seconds
spent watching your own body fall were four seconds during which nobody else on
the map moved.

## The client runs none of the simulation and all of its own dressing

`Game.updateWorld` returns early in a netplay round, and the line it draws is
"decides an outcome", not "moves something". Conquest and the bots are the
authority's and are skipped. **`CombatFx`, `GrenadeSystem` and
`RagdollSystem` are still stepped**, because what they hold between frames is
this client's own effects and nobody else advances them.

**A ragdoll is on the near side of that line, and reading it as simulation is
what left multiplayer with no ragdolls at all.** A corpse decides nothing: it is
not in `NavGrid`, not in `ObstacleField`, not in `hittablesAgainst`, and the
authority has already spent the ticket and the kill by the time the news
arrives. Skipping the physics step does not merely stop bodies falling — it
stops them *finishing*, so a body the pool did take would hang mid-tumble for
the rest of the round with its joints posed off bodies nothing is stepping.
The rule is the same one the tracer teaches next door: what this client owns
between frames, this client has to advance.

Getting that line wrong does not look like a missing effect, it looks like a
haunting. A tracer is spawned AT the muzzle a hundredth of a metre long and
`update` is what flies it out to the impact and hides it again — so a round
fired without that step leaves a lit dot floating where the muzzle was, one per
shot, forever. The impact spark, its dust and its sound ride the same clock (they
are spawned when the streak's head arrives, not when the ray resolved), so they
never happen at all; and a thrown grenade hangs at the release point with a fuse
that never runs down.

**The dressing needs targets, and they come from `NetRoster`, never from
`BattleSystem`.** `Game.enemyTargets` is the one place that choice is made, and
both callers that need it — the local shot resolve and the gamepad aim assist —
go through it, because an assist that holds an aim on a body the rounds cannot
find is worse than no assist. Asking `battle` there does not merely return the
wrong list, it returns an EMPTY one that no team check exposes: `buildRound`
calls `battle.reset()`, which leaves every bot in the local pool dead, and
`updateWorld` returns before `battle.update` could ever respawn one, so the only
combatant that side still knows about is the local player — whom the team check
drops. The symptom is a shooter's own screen going quiet: sparks on the wall
behind the man who was hit, no hitmarker until the `hit` event has made the
round trip, and aim assist inert. What the roster hands back are `NetSoldier`s
whose `takeDamage` returns false, so this is a PREDICTION and nothing else —
the authority re-resolves the same round against its own rewound copy, and only
that result deals damage.

**The minimap reads the same substitution, and it is the second place that
empty list had gone unnoticed.** `Game.mapBodies` is the one read of the
round's bodies — `NetRoster.soldiers`, on every round since the page's own
match became one (X2.5c C4) — and before it a netplay round drew no blips at
all: the panel was up, the backdrop was right and the flags moved on it, so
what was missing did not read as a broken list so much as a map of an empty
village. Unlike `enemyTargets` this is a plain READ, so it hands back both
teams and the array as it stands, and the minimap decides for itself which half
it may draw. The local player's own slot is in that array and is left dead for
the life of the session — `NetRoster.applyRoster` resets it and `applySnapshot`
skips it — which is what keeps a friendly blip from sitting under the arrow
that already stands for them.

**Gunfire gives an enemy away, and in a match only the authority can say so.**
No client runs the AI that pulled the trigger and none of them hears another
person's, so the server raises a public `fire` event carrying a slot and
nothing else. A position on it would be a second copy of one the snapshot has
already delivered, on a different clock, and could only disagree with the body
being drawn. `Match.noteFire` is the one door — `onBotFired` for a bot, an
accepted `shot` message for a person, so neither this side nor the far side can
tell the two apart — and it is noted BEFORE the ray is re-run, because a miss
gives a shooter away exactly as loudly as a hit. It is **one event per slot per
snapshot, carrying the rounds that slot spent in the interval**: the message
count is bounded by the roster rather than by the rate of fire (sixteen
automatic weapons at 600 rpm would otherwise be ten times the traffic), while
the count is what keeps the report honest — see the next section, which is the
other half of what this event is for. Nothing is given away by making it public
that the snapshot has not already handed over — every position is in there, and
what the minimap withholds it withholds by choice rather than by ignorance.

**Both ends have an opinion about the same bullet, and it is announced once.**
The local resolve cues the marker and the tick the instant the trigger goes; the
server's `hit` arrives a round trip later saying whether it agrees. Cueing both
does not read as an echo — the gap is far too long — it reads as two hits, which
makes the marker worth less than it was. So a prediction leaves a credit
(`Game.creditPredictedHit`), the event claims it (`claimPredictedHit`), and the
event is silent unless it carries something the prediction could not: a KILL,
which the local resolve can never report and which is the marker that means stop
shooting, or a headshot where this client scored a body hit — the bodies here
are `interpDelay` behind, so the two do not always test the same head zone. The
opposite correction, a predicted headshot the server scored as a body hit, is
deliberately silent: it is a hit either way and the marker is already up.
Credits are a FIFO queue because rounds are re-resolved and reported in the
order they were fired, which pairs them without a shot id on the wire, and they
expire (`CONFIG.net.hitCreditWindow`) because a round the authority scored as a
miss is never followed by any event at all — an unclaimed credit that never went
away would swallow the next genuine correction.

A grenade is deliberately NOT given that list. `hittablesFor` stays wired to
`battle` and so finds nobody, which is right rather than merely harmless: a
bullet owes the shooter a tracer that stops in a body and an immediate marker,
while a blast owes nothing local at all — its light, noise and concussion arrive
on the server's `explode` event — so pointing it at the roster would buy a
line-of-sight ray per body inside the radius and no cue.

The blast is the one place the local copy and the authority both have an opinion,
and the authority wins: **`onExploded` is suppressed in a netplay round**. Every
client — the thrower included — gets the explosion from the server's `explode`
event, so firing the local one as well would flash, bang and shake twice, a
round trip apart, at two points that agree only to within that trip.

## The sound of somebody else

**On the core, everything a body gives off is a callback on `BattleSystem`, and
on a client not one of those callbacks fires** — offline included, since the
offline round became a match the page hosts (`BABYLON_EXIT.md` X2.5c). No
client runs the AI that pulled a trigger and no client hears another person's,
so a networked round was silent in four ways at once: nobody else's weapon, nobody else's boots, nobody else's
magazine, and — the one that decides fights — no crack past your own ear. The
four are answered by whichever side actually knows, and that is deliberately not
the same side in each case. Two flatter cues were missing beside them and are
covered at the end.

**A shot is the authority's, and it rides the `fire` event the minimap reveal
was already getting.** The client plays `Sfx.botShot` at the shooter's own
`eyePos` — the body it is already drawing, which is why no position belongs on
the wire: a report from anywhere else would come from somewhere the rifle
visibly is not. Its own slot is skipped, because `sfx.shoot` played that round
at the player's own ear the frame the trigger went, and the roster's copy of
the local body is never sampled. Both teams are audible and only the enemy is
revealed — on the page's own match exactly as on a server's, since that match
is reached through this same event.

**The count on that event is what stops coalescing costing the report its
rate.** A reveal is a timer being refreshed, so one event is as good as three; a
string of shots is three rounds and has to sound like three. So `n` rides along
and the client lays the rounds back out across the snapshot interval it covers,
on the audio clock — a burst played on one instant is one louder shot, and the
rate is most of what says which weapon is being fired at you. It cannot exceed
`TICK_HZ / SNAPSHOT_HZ` by construction, since a slot fires at most once a tick;
the client bounds it there anyway, because the number came off a socket.

**The WEAPON rides along too, and it is the one thing on the wire that says what
somebody is carrying before they hit you with it.** `Sfx.botShot` takes a
`ReportVoice`, so the client voices the shot through `CONFIG.weapons[w].report`
and a DMR two streets away does not sound like the SMG beside you — which is the
same read the report was rebuilt to give offline (see `docs/weapons.md`). The
`reload` carries it for the sharper version of the cue it already was: what a
listener DOES with a magazine change is decide whether to push, and the answer
differs by three seconds between a pistol and an LMG.

Three details make it free. It is read at snapshot time from the slot's
`SlotRecord.loadout` in `Match` rather than remembered at the trigger, because the authority owns the loadout and
it cannot change under a seated player mid-interval. It is a STRING resolved
against the client's own weapon table exactly as `Join.weapon` is resolved
against the server's, so an id one side has never heard of degrades rather than
indexing a table with it. And it is absent for a bot — which is also what an
older server means by it, and what a slot that left between the trigger and the
snapshot leaves behind — so all three land on the flat round every bot fires off
the same rig, without a second branch anywhere. Additive in both directions, so
no `PROTOCOL_VERSION` bump.

**A footfall is nobody's news — it is DERIVED, on the machine that draws it.**
`NetSoldier` already integrates its walk cycle from ground actually covered
(that is what `EntityState.moving` is for), so a stride crossing is exactly the
test `Bot` makes on its own phase, through the same shared `SoldierMotion`. Sending
steps instead would be sixteen bodies' worth of event at two or three a second
to say something both ends can already compute, for a sound the far end rejects
on distance anyway. The one thing it needs is that a corpse's position is not
somewhere the next frame may measure travel FROM: a body that died at one flag
and respawned at another would otherwise spend the whole distance on its walk
cycle in a single frame, which was a phantom bootfall as well as a half second
of sprinting animation.

**A magazine is the shooter's own, and it is the only thing in this protocol a
client announces about itself.** A bot's reload is the authority's
(`BattleSystem.onBotReloaded`, which only the server runs), but a person's
happens entirely on their own machine — the server counts grenades and not
rounds — so there is nothing for it to re-derive and the client sends a
`reload`. That is acceptable HERE and would not be anywhere else, because a
reload decides nothing: it cannot buy the sender a round, a position or a hit,
and the worst a lie does is make a noise. What is gated is the noise —
`Match.onReload` allows one per shortest reload the peer could plausibly be
performing, primary or sidearm — so a client cannot turn a magazine catch into a
forty-a-second rattle in fifteen people's ears. `Player.onReload` is the one
door on the client, and it exists because a reload begins two ways (the key, and
the last round leaving the magazine inside `tryShot`) and the second is exactly
the one a call site forgets.

**A round going past you is ADDRESSED to you, and the authority is the only
thing that can see one.** The crack is `CombatSystem.onNearMiss` finding the
person inside the target loop of somebody else's shot, and only the core
resolves anybody else's rounds — so `SimCore` wires that callback and writes a
`nearMiss` event, which `Match` relays as a `nearmiss` to the one person it
happened to — the offline player included, whose own match relays it the same
way. It carries the
point of CLOSEST APPROACH and no victim field — the only client it is ever sent
to is the one it is about — and the client spends it on both halves of the
handler the offline page once ran off the core's event, the crack and
`Player.suppress`. Broadcasting it would say in
public that a named player was very nearly hit, which is the read a wallhack
wants; a filter on the far side would be a promise about the client rather than
a property of the server, which is the argument `hit` and `damage` already make
next door.

**Two flat cues were missing for the plainer reason that the events carrying
them were already arriving.** When the page held a core of its own, a
`Game.botDown` played `enemyDie` for every body that went down and
`flagCaptured` played `capture`/`flagLost` when a flag changed hands, both off
the core's events; a client hears no such callback, because no client
registers a kill or steps a `ConquestSystem`. Both hang off the authority's
own `kill` and `captured` events (`onNetKill`, `onNetEvent`), which were
already on screen as a killfeed line and a banner — and since X2.5c that is
the offline round's wiring too. The local player's own death is the one
exception: that is the death cam and `playerHurt`, not somebody else falling
over.

**Two things were missing on the server side of the near-miss path as well, and
neither was about sound.** `SimCore` never wired `onNearMiss` at all, so
the sixteen bots in a match were the only ones in the game that could be sprayed
all day and never flinch — `BattleSystem.suppress` had no caller. And a person's
round reached `CombatSystem.fire` through `resolveShot`, which never called
`hearGunshot`, so bots were deaf to human gunfire specifically: you could empty
a magazine into a squad's backs and nothing would look for you. Both are one
line, both are what the offline page's wiring had always done (the core's
`wire` does both now, for every host), and both are
invisible until you go looking for them — a bot that does not flinch reads as a
bot that is good.

## The sight of somebody else's rounds

**The `fire` event carried a report, a reveal and no bullet, and that is the
half a shooter's screen is actually missing.** On a machine that resolves
every round — the authority, and the offline page while it held a core —
every tracer in the village is `CombatSystem.fire` raising one (`onRound`,
drawn by `CombatFx`) as a side effect of resolving the round. A client resolves
exactly one shooter's — its own — so in a match the other forty-seven fired
rounds that made a noise, moved a minimap blip and left the barrel as nothing
at all. What that costs is the cue a tracer mostly IS: not that somebody is
shooting, which the report says, but WHERE FROM and WHICH WAY, which is what
tells you whether the fire two streets over is meant for you.

`CombatFx.drawRounds` is the answer and it is `drawBlast`'s counterpart
exactly — public for the same reason, that the authority raises the thing with
almost nothing on it and this client owes the picture. It does the wall query
and nothing else: **no target list is walked, no near miss is raised and
`onShotPath` is not called**, so it deals no damage and breaks no glass. All
three of those are the authority's and arrive as `hit`, `damage`, `nearmiss`
and `glass`, and a second opinion here would either double a cue or put a hole
in a window that is intact on every other screen.

**Where a round leaves from is read off the INTERPOLATED pose, never off the
event**, which is `onDeath`'s argument in a second place. The event is real
time and the body is drawn `interpDelay` behind it, so the authority's own aim
at the instant the trigger went belongs to a pose this client will not put on
screen for another tenth of a second — spent, it draws a streak leaving from
beside the gun rather than out of it. So `NetSoldier` keeps the interpolated
`aimYaw`/`aimPitch` it just posed the rig from, the round is cast from that
body's EYE along that aim and the streak is flown from its `muzzleWorld()`,
which is the split `BattleSystem.botFire` already makes in the core.

**An event is not a frame, and this is the difference between a missing effect
and a haunting.** Server messages are dispatched off the socket, so a `fire`
handler runs whenever a packet lands and in whatever state the game is in —
including the menu, the round-over card and the build, none of which step
`CombatFx`. A tracer is a streak `update` flies out of the barrel and hides
again; spawned where nothing flies it, it is a lit dot hanging in the air where
the muzzle was, one per shot, forever. So `Game.onNetFire` QUEUES a slot and
`drawNetShots` draws it inside `updateNetWorld`, one line above the `stepShots`
that will fly it; the queue is capped at the roster's own ceiling and `tick`
drops whatever a frame that never ran left behind, so it can hold at most one
frame's worth and a menu's worth can never all leave the barrel at once on the
frame a round starts.

**A burst is one call and one ray.** A snapshot's worth of rounds off one slot
share an origin and an axis by construction — this client has one pose for them
— so the second cast could only return what the first did. What differs is when
each leaves the barrel, and `spawnTracer` takes that as a delay expressed as
metres the round has yet to fly (a negative head) rather than as a clock of its
own, so the pool stays a pool. It is the same interval the reports are laid back
across, for the same reason: three streaks drawn on one instant are one streak,
and the rate is as much of the read by eye as it is by ear.

**The muzzle flash spends one budget.** Transient lights always win a shader
slot, so `spendMuzzleLightBudget` takes the list as a parameter —
`Game.netFlashes`, filled by a frame's `fire` events, on every round now that
the page's own match is one — and the budget matters more for it rather than
less: the authority's roster is three times a village's. It is one flash per
SHOOTER rather than one per shot, and that is the coalescing showing through
rather than a saving: a light is a position and a lifetime, the three rounds of
a burst go off at one muzzle inside 50 ms, and `pulse` takes no delay to
stagger them with. What the burst is read by is the streaks.

**A hull's two guns go through the same queue, and neither is a `fire`.**
`fire` names a SLOT and is drawn off that slot's rig, and nobody is holding a
hull's gun — so the shell rides `cannon` and the cupola belt rides `mg`, each
naming a HULL, the belt coalesced per snapshot exactly as `fire` is. A queued
hull round is cast from that hull's own muzzle down the gun the snapshot laid
(`VehicleState`'s `tyaw`/`gun` and `mgy`/`mgp`), leaving that hull's collider
out of the cast as `ShotOptions.fromHull` does for the resolved round. **The one
client each is skipped on is the one that PREDICTED it, which is a SEAT and not
a hull**: the driver's seat for `cannon`, the gunner's for `mg`. Skipping on
the hull alone is what once left a driver blind to the gunner above him, and a
gunner deaf to the gun under him — before `mg` existed at all, the belt was on
one screen in the match.

## Interpolation, and the clock underneath it

Remote bodies are drawn `CONFIG.net.interpDelay` behind the newest snapshot, so
every frame is between two samples that have arrived. Before the oldest and
after the newest it **clamps rather than extrapolating**: a body that keeps
walking because its packets stopped is one that has to be yanked back when they
resume.

The clock offset is load-bearing and easy to get backwards. One sample is
`serverNow - localNow` measured when the message is *handled*, which is
`trueOffset - delay` for a delay that is never negative. So every sample
**understates** the offset and the best estimate in a window is the **maximum**.
Taking the minimum picks the worst-delayed sample and drags render time that
much further behind; it read as a 342 ms skew between a server and a client on
the same machine.

**What that estimate is, and how fast it is obeyed, are two questions, and
`Connection` answers them separately.** The maximum settles the first and says
nothing about the second. Applied raw it steps twice for one reason: up the
instant a less-delayed packet arrives, and back down five seconds later when
that packet ages out of the window and a lesser sample becomes the maximum.
`renderTime` is the instant the whole world is posed at, so each step is every
remote body moving together — and on a link whose best case wanders it happens
about once a window, forever. Measured against a wifi-shaped arrival train (a
latency floor re-drawn every seven seconds, ordinary jitter over it, one lucky
packet in a hundred), render time advanced at **0.42x to 1.74x** of real time
on the frames either side of a step. So the applied offset **slews** toward the
estimate at `SLEW` — 2% of real time, never overshooting — which bounds the
same measurement to **0.98x–1.02x** and costs nothing in buffer depth. A
disagreement over `SNAP_MS` is not drift and is taken whole: a reconnect, a
rotation, or the first sample of a session.

**The timeline is the authority's; WHERE ON IT a frame is posed is the
client's, and it is read at the instant the frame is SEEN.** Nothing about
this decides when anything happened — the stamps do, on `SimCore.now`.
What a client's own clock decides is which instant of that history to draw this
frame at, and `renderTime` used to read `Date.now()` whenever `NetSession.update`
got the thread: under a 30 cap, frames shown an even 33.3 ms apart were posed at
instants 31–36 ms apart, every remote body stuttered with it, and `NetSoldier`
read the same jitter as a change of walking pace. `Game.tick` now hands
`Connection.setFrame` the frame's REFRESH timestamp (`FrameCap.refreshAt`) before
anything reads the clock, so every read in a frame is that one instant — the
client's half of the rule the snapshot stamp is the server's half of. It also
makes a shot's `time` exactly the instant the bodies on screen were posed at,
which is what the rewind is owed. **The offset is sampled on `performance.now()`
and never on `Date.now()`**, because the frame timestamp is on that clock and an
offset sampled on another is wrong by whatever separates the two; the move
uploads still stamp `Date.now()`, which is right, because the authority only
ever subtracts two of them. Measured, local match, Hollowmere, 30 cap, headed:
the render clock's step went from 31.5–35.3 ms to 32.8–33.9.

## The stamp on a snapshot is the SIMULATION's clock, never `Date.now()`

`TICK_HZ` must be divisible by `SNAPSHOT_HZ`. A fractional ratio makes the
broadcast alternate between two spacings and a client interpolating on an even
cadence renders it as a limp.

**That is the ratio's half of it, and the timer has a half of its own that the
ratio being whole does not fix.** The loop is a fixed-step accumulator, so
`TICKS_PER_SNAPSHOT` steps advance the world by exactly 50 ms of simulated
time — but `setInterval` drifts and coalesces, so a wake-up runs 0, 1 or 2 of
them, and `Date.now()` read where the snapshot is built moves by however much
wall time the host's scheduler happened to spend. Measured on an idle box:
**31 to 79 ms of stamp for the same 50 ms of motion**. A client interpolates
position against those stamps, so the spread is rendered directly as SPEED —
**0.63x to 1.61x, changing every snapshot**. It is the limp above, reached
through the timer instead of the ratio, and it is invisible in the arithmetic
because every individual number in it is correct.

`SimCore.now` is the answer: a clock advanced by exactly `dt` per step,
which `Match` stamps every `snap`, `welcome` and `roundstart` with, and which
`LagComp` records and clamps its window against. Remeasured through a real
socket it is 50.0 ms at every percentile, min to max, and rendered speed is
1.00x.

Two rules hold it up. **It is anchored to the wall clock and not free-running**,
because the offset estimate on the far side is a maximum over five seconds: a
clock that quietly fell behind would hold a stale maximum for the whole window
and drag every body to the end of its buffer. Every round re-anchors, and does
it at the END of the build rather than the start (a map is seconds of real time
the world is not stepped through, so an anchor taken before it leaves the clock
exactly the build behind the wall — the thing the anchor exists to prevent) —
the HOST's call, `SimCore.anchor(Date.now())` the moment `startRound` returns,
because the core reads no clock of its own (`BABYLON_EXIT.md` X2.5a) — and
`SimCore.drop` takes the backlog the loop discards on a long stall — one
honest jump on the tick the world jumped anyway. **And every stamped message
uses it**, because a client samples the offset from all of them and keeps the
maximum, so one message on a clock running even slightly ahead of the
snapshots' wins the window and drags render time past the samples that have
arrived.

`POLL_MS` is the same story one layer down. The accumulator decides how many
steps a wake-up runs; how often it LOOKS decides how near the wall instant a
tick is executed, and therefore when a snapshot is SENT. Polled at `STEP_MS`
the twenty sends a second land 31–80 ms apart, and a send that is early
shortens the client's interpolation buffer by exactly its earliness — half the
spread came off the budget meant for the network, on a link with none. At 4 ms
the same measurement is 40–66 and the worst-case buffer goes from 36 ms to
51 ms. 2 ms and 1 ms measured no better.

## A match its OWNER drives

`Match` has two clocks and ONE accumulator (`BABYLON_EXIT.md` X2.5c C2). A
match the server hosts FREE-RUNS: its interval polls the wall clock every
`POLL_MS` and hands the elapsed milliseconds to `accrue`. A match built
`owned` (`MatchOptions.owned`) arms no interval: its OWNER — the page, for
the offline round, from X2.5c C4 — calls `advance(dt)`, which hands `dt` to
the same `accrue`. The step is `STEP_MS` either way, and `1 / TICK_HZ`
seconds is exactly `STEP_MS` in floating point, so a `dt` of one tick — the
benchmark's `CONFIG.profiling.bench.dt` — is exactly one step, and any other
cadence is the same steps taken at different moments. Nothing steps between
calls: time the owner does not hand to `advance` is never stepped, which is
what a HOLD is — and what a hold still owes the CLOCK is below.

Everything else an owned match changes follows from it having an owner rather
than a lobby:

- **Its rounds are BEGUN** — `begin`, with a `RoundChoice`: the seed and the
  bots' difficulty, both the owner's. The server's match draws `freshSeed()`
  and plays `MATCH_DIFFICULTY`, which nobody in a shared match may choose. A
  peer admitted before the first `begin` is refused; one arriving inside it
  waits on it, as one arriving inside the server's first build does.
- **It stays on its one map**: no ballot, no rotation. A round that ends is
  HELD — `roundOver`, nothing stepped, the `roundover` event sent like any
  other — until the owner begins the next, which the seated hear as a
  `roundstart` on the same map and which re-seats nobody: the tail is
  `nextRound`, the one a rotation runs. A `begin` over a round still in play
  (a restart) holds that round for the length of the build, as a rotation
  does.
- **Its table is its map's own roster** (`server/Roster.ts`), not the
  ceiling — the one exception to "The table is the ceiling", and the argument
  there is why it may be one: a table sized per map renumbers team 1 at a
  ROTATION, and an owned match never rotates. It must be: every outcome
  stream is keyed by slot and the offline round has always been played on the
  map's own pool, so the ceiling would be a different fight. Measured by
  forcing it: the bench's Greyfen fight `83e8e74ef36916ba` becomes
  `a13c3e2563a98371`, Hollowmere's `549487ba93bceefe` becomes
  `5abe2f117d9287fd`.
- **Empty is not idle.** The last peer leaving stops nothing and arms no
  `IDLE_DISPOSE_MS` — the benchmark drives one with nobody in it at all. It
  ends when the owner calls `close`.
- **A step that throws reaches the owner**, out of `advance`, rather than
  `abandon`ing the match as the server's loop does: the owner is the one with
  somewhere to say so, and it is the one that closes the match.
- **The RESPAWN clock is the core's**, as on a server: the owner runs the world
  behind its deploy screen, so the reinforcement pass spends a `deploy` there on
  the same terms.

`npm run corecheck`'s `greyfen/owned` asserts all of it, and plays the bench's
round three ways — on a bare core, through an owned match a tick an `advance`, and
through one advanced at 144 Hz — which must be one event stream and fold the
bench's own `FightHash` (`src/bench/fightHash.ts`). Through an owned match in
Node, all seven of the bench's banked fight hashes reproduce.

### Holding the world, and what a hold still owes

The page holds an owned match's world whenever a lid of its own says the world
stands still (a pause, the viewer), and there are two things a hold must not
break, each with its own answer.

**The clock offset: a hold is HANDED OVER, as clock and not as steps.**
`Connection` estimates the server's clock as the MAXIMUM of a window of samples
(`serverNow - localNow`), so a server clock that simply STOPPED for a hold of P
seconds would make every sample after it P lower, and the stale maximum would
keep render time P ahead of the server for the length of the window: every body
parked at its newest snapshot, every rewound shot stamped in the future.
Resetting the client's window on release would fix it — for a client that knew
a hold had happened, which is a special path, and a remote client must never
take one. So the fix is on the authority's side of the wire: `Match.hold(dt)`
(owner call `hold`, `LocalMatch.hold`) passes `dt` into the simulation's clock
through `SimCore.drop` — the same honest jump a dropped backlog already is —
and steps nothing. The page posts it every frame for the part of the frame's
real time it did not step (a pause, what `Game.tick`'s
`MAX_FRAME_DT` clamp cut off a long frame, a benchmark vantage), so the
snapshot stamps stay continuous with the wall the client samples against and
nothing on the client can tell a hold happened. It is not an outcome:
`SimCore.now` stamps and rewinds and decides nothing. Refused as `advance` is —
on a match that is not owned, inside a build, with no round standing, on a `dt`
that is not a finite non-negative number.

**The claim gates: they read the wall clock, and a hold is wall time.** The
rate buckets refill over it and `onStamp` bounds a peer's stamps against
when its messages ARRIVE — both on the clock a held page's own stamps are on,
so an honest report after a hold reads as an honest interval, not a stamp
jump, and nothing on that side needed to know.

**An ask made while held waits.** `Match` handles a message on arrival, but what
answers it is a step's, and its event leaves with that step's snapshot. The page
asks for nothing while it holds: the deploy is asked from a screen the round goes
on behind.

`greyfen/local` asserts it: a deploy made while the clock is held is kept, and
answered once the owner steps; and after a one-second hold the next snapshot is
stamped a second past its steps, the offset sample a client takes does not
drop, and an honest `move` is still not corrected.

### A watcher: a connection with no seat

**A peer is a seat** — `admit` claims a slot, benches the bot in it and adds a
person to the core, which is right for a person and is a different FIGHT for
anybody who only wants to see one. The benchmark is that somebody: it draws
the round it measures, and with the page's frame and mirrors gone (X2.5c C4)
the wire is the only picture there is. So an owned match lets its owner dial a
WATCHER (`LocalMatch.dial({ watch: true })`, the `connect` call's `watch`, and
`Match.watch`): the same handshake as a person, and then a welcome at
`slot: -1` and `team: 0`, the table's width, the roster and the board — and
then every broadcast (snapshots, the roster, the scores, the mines, the ping
table) and every SHARED event, never an addressed one. Nothing about it
reaches the core: no `Roster.claim`, no `addPlayer`, no `relay`, so the bench's
fight hash cannot move with it. Watchers live in their own set, so `peers`
stays a map of seats and nothing slot-indexed — the ping table, the ballot, an
addressed event — ever meets one; `close` and `abandon` turn them away with
the seated. What a watcher says is ignored.

**It is the OWNER's door and never a peer's.** It rides the owner channel's
`connect`, not the join, and no `ClientMessage` can ask for it: a public
spectator on a match server would be a client sent every body on the map
while being nobody in it, which is exactly the read a wallhack wants. On the
page's own match, the only one watching is the page. `greyfen/watch` asserts
it: a watcher connected for the whole of the bench's round over the local
transport leaves the fight hash the core's, is sent every snapshot and the
shared events and a ping table with no row for it, and is turned away when
the owner closes; and, on an owned `Match` with fake transports, an addressed
event reaches its person and never the watcher.

### The table's width crosses the wire

An owned match's table is its map's own roster, so team 1 begins at slot
`perTeam` (8 on most maps) where a server's begins at 24 — and a client that
numbers its bodies by `CONFIG` would address every snapshot about team 1 on an
owned match to a hole. So the welcome says it: `Welcome.blockWidth`, the
table's block width a team (`Roster.perTeam`), set by `admit` and by `watch` —
named for the TABLE, since a server's match says 24 there while its map fields
`MapLayout.perTeam`'s 8, and a field called `perTeam` would read as the fielded
count. Absent means the ceiling, the only width a server's match has ever had,
so it went in without a `PROTOCOL_VERSION` bump — and the version is matched
for equality at the handshake, so a page and its own match are always one
build. `NetSession`'s welcome arm hands it to `NetRoster.setBlockWidth` FIRST,
ahead of anything that reads a slot, and that RE-ADDRESSES the pool rather than
rebuilding it: each body's slot becomes `team * width + i`, the slot map is
rebuilt and `riding` cleared, and no rig is touched. Re-addressed because the
welcome and `Game.buildRound` arrive in either order, and rebuilding rigs is
`setFielded`'s, which may only follow a ragdoll reset the build performs; a
body's address is the one thing the welcome knows that the build did not.

### The local transport: an owner's port, and a port per person

An owned match the PAGE hosts is reached over ports, not sockets
(`BABYLON_EXIT.md` X2.5c C3), and there are two kinds of port with nothing in
common but the `postMessage`:

- **The OWNER's channel** (`src/net/LocalMatch.ts` on the page,
  `server/localMatch.ts` hosting, the words both speak in
  `src/net/localWire.ts`): `open` a match on a map, `begin` a round on a seed
  and a difficulty, `advance` it by `dt` or `hold` it for `dt` (above),
  `settle`, `markFight` and read the benchmark's `fight`, `close` it. **It is
  not a `ClientMessage`** — it has its own port and its own words, the host
  reads it with no claim gate, and `server/wire.ts` never sees it, so nothing a
  remote client sends can begin a round or move a clock. The host answers its
  calls ONE AT A TIME, IN ORDER, each after every call before it has finished
  (`begin` builds a world), so ANY answer is a settle (`settle` is the one that
  does nothing else): `fight`'s hash is the fold of every step posted ahead of
  it. `advance` and `hold` are posted and never awaited — the page posts them
  every frame, and EVERY `advance` answer reaches `LocalMatch.onAdvanced`. An
  answer (`Advanced`) carries the steps taken, whether the round ended, and —
  when asked — every step's timing SUMMED on the page's clock, each step added
  as it runs through `MatchOptions.stepped`, since the core's own row is
  overwritten per step. `Game` reads only the timing: it adds each answer's into
  one row (`LocalOwner.timing`) for the next frame that steps to file
  (`docs/profiling.md`), skipping the answers counted off by
  `LocalOwner.timingSkip` (owed when the world was held, or when a benchmark
  segment began) and any that arrive before the round's `begin` was answered
  (`LocalOwner.begun`). Nothing on the page reads `steps` or `ended` — the
  round's end is heard off the wire's `roundover`, on the person's port
  (`Game.endRound`). A `hold`'s `done` finds nobody waiting and is dropped. Each
  of the two is ONE held message rewritten per post, so the per-frame calls
  allocate nothing of their own, and `LocalMatch.behind` sums the SECONDS the
  `advance`s still unanswered carry — the owner's back-pressure, since a host
  slower than the page is otherwise a queue that grows a call a frame. The page
  steps only what fits under `CONFIG.net.localSlack` and holds the rest, so the
  fight is never more than that behind the picture. The fight is folded off
  `MatchOptions.hear`, an in-process ear on every drain, because no wire event
  carries a bot's award.
- **A PERSON's port**, dialled by the owner (`LocalMatch.dial`) and held by
  the page's own `Connection` (`JoinOptions.dial`, `src/net/transport.ts`'s
  `portTransport`): the protocol's JSON text both ways, the `join` read off it
  as `server/index.ts` reads one off a socket (the protocol version checked;
  no handshake window and no per-address cap, because a port exists only
  because its owner dialled it), and then `Match.admit` — every claim gate,
  the rate bucket and `validateMove` exactly as a remote peer meets them — or
  `Match.watch`, when the owner dialled a watcher (above), the one word on
  the `connect` the join never carries. The one word on a port that is not a
  frame is `PORT_CLOSE`: a closed port tells the far end nothing, so
  whichever end closes says so first.

**The two kinds are two ports, and a port promises order only within
itself.** What the page says to the match as a person and what it says as the
owner can arrive in either order — a `deploy` posted before an `advance` may be
read after it. Anything that needs an order across the two must get it from an
answer on one of the two ports, never from the order it posted in.

The host runs in a Worker (`server/localMatchWorker.ts`, which is nothing but
`serveLocalMatch(self)`), on a `MessageChannel` in the page's own thread, or in
Node under `corecheck` — one code path, so **nothing `Match` reaches may import
Node** (`server/README.md`), and from X2.5c C4 that is a GATE:
`scripts/check-babylon-free.mjs` walks the reach of the two entries a second
time, refusing a `node:` specifier, `ws` or a built-in by its bare name, and
`npm run build` fails on one with the chain that brought it in.

**Which of the three the page gets is the boot's choice**
(`src/net/matchHost.ts`, `openMatchHost`): a Worker, proved up by answering a
`settle` inside twenty seconds, or else — or under `?simpage`, for a debugger
— the page's own thread. The fallback reaches `server/localMatch.ts` through
ONE dynamic `import()`, taken only on that path, which is **the one value
import of `server/` anywhere in `src/`**: the Worker path's bundle carries
none of the authority, since the Worker itself is reached as a URL and is a
chunk of its own.

**A port opens whoever is at the far end, so a dead host must be SAID.** A
WebSocket to a dead server closes; a port into a Worker that died or wedged
says nothing, so a person's `Connection` would sit `open` on a join nobody
reads and every awaited owner call would hang for ever. **ONE signal ends it,
and it is SILENCE**: `LocalMatch`'s own watchdog, which calls the host lost
when a call has been owed past its patience — ten seconds for anything but a
build, two minutes while an `open` or `begin` is owed — measured only while
the page's own thread was listening, so a breakpoint or a throttled tab is
never the host's fault, and only once the host has answered something: before
that, whether a Worker is up at all is the boot's race to judge (twenty
seconds, above), and the watchdog's ten would otherwise call a slow
first-visit Worker lost while the boot was still waiting for it. **Something
is always owed** from then on: a look that finds every call answered posts a
HEARTBEAT (a `settle` nobody awaits), so the windows where the page waits on
the host off the owner channel — the welcome on the person's port after
`begin`, and the menu — are watched as a stepping round is. **The Worker's
`onerror` is a LOG LINE, never the match lost** (the boot's handler is
REPLACED, not left — it cancels the event it resolves on, and left standing
it would silence every later error): an error event is one task that threw,
which a Worker survives as the server's process survives it past its
backstop and the page's thread does under `?simpage`, while a Worker that
genuinely dies or wedges raises nothing — only its silence says so.
Lost is final FOR THAT HOST and raised once (`onLost`): every awaited call
rejects, every later call rejects at once and posts nothing, and a later
`dial` hears its port close — what a socket to a dead server hears. **The
page then REPLACES it** (`LocalOwner.rehost`, `MatchHost.replace`): the round
that was on it ends, since its fight lived in the host that died, the old
host is torn down (a wedged Worker terminated, not left spinning a core),
and a new one is opened the boot's way, so the next offline round plays on
it. A round asked for while the new one is coming up fails at once and says
so. **It is bounded** (`CONFIG.net.localRehosts`, 2): a death that is the
build's rather than the moment's would otherwise replace a host every round,
so past it, or when a replacement fails to open, the page asks for a reload.

`npm run corecheck`'s `greyfen/local` runs it on a
`MessageChannel`: the bench's round over the owner channel alone folds the
bench's own Greyfen hash, and a person joining through the page's real
`Connection` is welcomed at slot 0, deploys, sends an honest `move` that is
never corrected, sees every snapshot stamped one interval of the owner's clock
after the last, gets a ping row, and hears `rejected: match closed` when the
owner closes. The same flow in a real browser Worker under `vite dev` gives the
same hash.

## Lag compensation

`src/sim/LagComp.ts` keeps `REWIND_WINDOW_MS` of every body's `center` and
`eyePos` and moves them back around a shot.

**`resolve` takes a callback and restores in a `finally`, and it must stay that
way.** A `rewind()`/`restore()` pair is a thing somebody forgets to balance, and
a throw between them leaves sixteen bodies permanently displaced with nothing to
report it — every later shot, LOS test and capture-zone check would silently use
ghost positions. There is a test that throws inside the callback.

The shooter is never rewound: they are resolving their own shot from where they
say they are now.

The window is clamped, not trusted. Unbounded rewind is a licence to shoot at
where somebody stood a second ago.

## What crosses the wire, and what does not

**Never on the wire:** damage numbers, weapon statistics, health arithmetic, map
geometry. A client names a *weapon id* at join; the server validates it against
the real table and looks up everything it means. The map is built locally on
both sides from the same layout module.

**A broken pane is the one exception to that last clause, and it is an INDEX
rather than geometry.** `glass` carries positions in a list both sides already
hold; nothing about where a pane is, how big it is or what it is made of ever
crosses. That is the same trade the weapon id makes: a name into a table the
authority owns, never the table.

**An event with one audience is ADDRESSED, not broadcast and filtered.** Most of
what `Match` queues is public by nature — a flag changed hands, a body went
down, a grenade went off, a weapon fired — and every client needs it to draw the
same round.
Two are not, and both were broadcast with the client filtering them on arrival:

- **`hit`, to the shooter.** Feedback about one person's trigger. Broadcast, it
  told every client in the match who was hitting whom and, through `killed`,
  that a body was going down a tick before the snapshot would honestly show it.
- **`damage`, to the victim.** The sharper of the two, because it is the only
  message in the protocol carrying a health at all — so every client held every
  player's exact pool, live, with the bearing they were shot from beside it.
  That pair is precisely the read a wallhack is after.

**Two more are addressed and were never anything else**, which is what the
mechanism is for once it exists: `nearmiss`, which says a named player was very
nearly hit, and `score`, which says what one player was just paid and for what.
Neither carries a slot at all — the only client either is ever sent to is the
one it happened to, so there is nothing for a guard to compare. `refused` is a
third of that kind: a throw, rocket or mine the authority turned down — the
core's `ordnanceRefused` or one of `Match`'s own claim gates, through one
`Match.refuse` — sent only while the body is alive and never for an empty
pouch, so the client gives back the item it predicted (capped at its kit).

**`mapvote` is addressed too, and it is the one that is not an event at all.**
It is a whole MESSAGE rather than a queued instant, because a ballot is state
in `ScoresMessage`'s sense — a dropped one is corrected by the next and a peer
that joined mid-window is right on arrival — and it is addressed for the same
reason `damage` is, one field at a time: `choice` is about the reader. See "The
next map is VOTED for" below.

A filter on the far side does not fix either, because it is a promise about the
client rather than a property of the server, and the payload is on the wire
regardless for anything reading the socket. So `PendingEvent` carries the
audience — a slot, or `ALL_PEERS` — and `flushEvents` builds a per-peer payload
on the ticks that have something addressed on them; a tick without one is the
single encoded broadcast it always was.

**The `kill` beside that `damage` stays public, and the pair is where the line
is.** That somebody DIED is everyone's business: the killfeed line and the
corpse are on every screen, and `from`/`amount` ride along because that is what
each client throws the body with. How close they were to dying before it
happened is nobody's business but theirs. `died` is broadcast too and could
equally be addressed to its slot — the client already gates it — but it adds
nothing to what its `kill` has just said in public except a respawn clock.

Two things about that queue are load-bearing. The audience rides on the SAME
list as the events, because a client reads one ordered stream: hit credits are
paired off it FIFO with no shot id on the wire, and `died` is read against the
bearing the `damage` immediately ahead of it left behind. A second list flushed
alongside the first would slide a tick's shared events wholly before or wholly
after that client's own and break both. And the client's `event.shooter ===
net.slot` / `event.victim === net.slot` tests stay, demoted from filters to
guards: client and server ship as separate images, so a rolling deploy can put a
new client in front of a server that still broadcasts, and neither event's shape
changed, so the handshake's version check would not catch it.

**An addressed event is addressed to a SLOT, and a slot changes hands, so a
person LEAVING takes whatever is queued for them with them** (`Match.unqueueTo`,
from `drop`, after its last `relay`). The queue flushes at the end of a tick and
a leaver's slot may be seated again before it does; without that, a `refused` or
a `hit` meant for the leaver reaches the next occupant. It is the wire's half of
the guard the core keeps on a `hit`'s author (`SimCore.markerSlot`).

**The scoreboard is STATE and is sent as state, not added up from events.** The
authority keeps one line per slot — `SimCore.scores`, a `ScoreBook` of
points, kills and deaths — and `Match` broadcasts all three columns whole as a
`scores` message on the ticks it has moved, which it learns by comparing the
book's `version` against what it last sent. A client that instead counted the
`kill` events it saw would be wrong three ways at once: events are a queue a
reconnect drops, a joiner has missed every one of them that happened before they
arrived, and `kill` names the killer's *team* rather than the body, because the
killfeed only ever needed a side. As state it self-corrects — a lost message is
superseded by the next — and a joiner is handed the table on admission, which is
a message to one peer for the same reason `hit` is.

**`points` is optional on that message and the column it fills is not.** It
arrived after the message did, and the two images deploy separately, so a client
in front of a server that predates it shows kills and deaths that are right and
a score column of zeros — a board missing a column rather than one that is
wrong. Bumping `PROTOCOL_VERSION` for it would have refused the match outright
over a number nothing in the simulation reads.

**What each award WAS is a separate, addressed event, and it exists because a
client cannot infer one.** `score` carries a kind and a number to the one slot
that earned it, and it is what the HUD's feed is made of. The board would give a
client the total a moment later, and diffing it would get the number right and
the reason wrong — "+150" once, where the authority paid a kill and then the
attack bonus the flag under the body earned. Addressed rather than broadcast on
`hit` and `nearmiss`'s rule: it is feedback about one person's own round, and
sixteen clients hearing every award anybody earns is a live feed of who is doing
what and where. `Match` queues it only for a slot a person is actually sitting
in (the core's `award` event says so, captured the moment it paid) — bots earn all round with nobody behind them to show a feed to, and queueing
theirs would push every tick with a bot kill on it onto the per-peer flush path
for an event no client would be sent.

**A flag pays the bodies standing on it, so `ConquestSystem`'s two callbacks are
the SIMULATION's and not `Match`'s.** They used to be wired straight to the
event queue; a callback has one owner, and the owner has to be the side that
decides something. `SimCore.wire` takes both, pays everyone of the
capturing side inside the ring (`awardZone`, the same `pointAt` that moved the
meter), and then writes `captured` / `neutralised` events for `Match` to put on
the wire — after the awards, the shape a death's `botDown` already had. `npm run simulate` is the worked example of why that matters: it
took `conquest.onCaptured` for its own tally and would have silently turned the
capture awards off in the one tool that can check them.

**A kill is counted at the KILLER's door and a death at the VICTIM's, once
each.** They are separate facts with separate witnesses: every death in the game
already arrives somewhere (`onKill` for a bot, `SimPlayer.onDamaged` for a
person) while who fired is known only to whatever pulled the trigger, so a
single door would mean one path inventing the half it cannot see. That is what
`SimCore.creditKill` is, and it is why `BattleSystem.onBotKill` hands over
the shooting BOT and any victim rather than the falling bot and a team — the
older shape dropped every kill whose victim was a person, which on a server is
half the roster. Offline it is the same core and the same pair.

**What a kill is WORTH is decided in one place for both sides.**
`ScoreBook.awardKill` is a free function over the book, the killer's team, the
control point the VICTIM was standing in and whether it was a headshot, and
`SimCore.creditKill` — the one door, offline and on the authority alike since
X2.5a C4a — reaches it with those four facts.
The failure it prevents is not a crash but a quiet disagreement: a player who
learns in a single-player round that clearing attackers off a flag pays extra,
taking that into a match where it does not. Keyed on the victim rather than the
killer, and that is the whole of the attack/defend rule — a marksman clearing
attackers off their own flag from the next street is defending it, however far
outside the ring they are standing.

**`paysKiller` is the one that proved it**: guarded by hand at six doors
instead, the client reached for `instanceof Bot` where the authority reached for
`!armoured`, which also excludes a PERSON — so a bot crew crushing or shelling
the player scored online and scored nothing offline. That was while the page
and the authority were two simulations with a ledger each (`Game` offline,
`HeadlessGame` on the authority). Since X2.5a C4a there is one core and one
ledger, the guard is inside `SimCore.creditKill`, and every new door inherits
it — `npm run corecheck`'s bot-crew shell and crush cases are the assertion.

**A team's totals are SUMMED from the rows and stored nowhere.** Two counters
for one fact is two counters that can disagree, and the one that would be wrong
is the one nothing on screen can check. `SimCore.teamScore` is that sum on
the server (`npm run simulate` prints it); `Game.updateHud` does the same on the
client, over the same rows the columns under it are drawn from.

**Flag OCCUPANCY travels beside the meter, because nothing steps
`ConquestSystem` on a client.** `ControlPoint.present` — bodies in the zone this
tick, per team — is written by the occupancy pass at the top of `update`, and in
a netplay round that pass never runs: `updateWorld` hands the frame to
`updateNetWorld` and returns above it. So the pair sat at the `[0, 0]` that
`start` left there while three things read it, and each of them drew a fact the
meter next to it could have contradicted: the capture panel's enemy count — a
contest announced against *nobody*, which is what this was found as — the
CAPTURING/LOSING word under it, since `0 >= 0` reads as "mine" and a flag being
taken off you claimed you were taking it, and the ring's capturing pulse, which
simply never lit. `Match` puts the counts in `PointState` and `applyPoints`
mirrors them exactly where it mirrors `owner`, `meter` and `contested`.

**The authority counts them, for the same reason it holds the stopwatch.** A
client could run the same `pointAt` over the bodies it is drawing, and it would
be counting a picture `CONFIG.net.interpDelay` behind the tick that decided
`contested` — so its tally and that flag would disagree in exactly the frames
the panel exists to explain. Nor is it a new leak: `contested` already says both
sides are standing on that flag, and a snapshot puts every body's position on
every screen regardless. Additive on the wire, like `fire` and `grenades`, so it
carries no version bump — a client that has never heard of the field ignores it,
and a new client against an older server counts the zero it counted before.

**The client sends** its position at `INPUT_HZ`, and — per event — the round it
fired, the grenade it threw, the spawn it picked and the reload it started.
Every one of those is gated before it is acted on. The reload is the only one
the authority cannot re-derive and the only one that decides nothing; see "The
sound of somebody else" for why those two facts are the same fact. The shot's `dir` is the direction the round *actually* flew, spread already
applied, because `CombatSystem.fire` jitters internally and the server has to
re-resolve that bullet rather than a differently jittered one.

**Health REGENERATES on the server, and the client predicts the curve.** Regen
is a rule about a number the authority owns, so `SimPlayer.regen` runs it off the
same `regenDelay` and `regenRate` `Player.update` predicts with — a networked
round whose pool never refilled would be precisely the respawn queue
`config/player.ts` calls that rule load-bearing against, with the twist that only
the multiplayer half of the game had it. Nothing on the wire announces a healed
point: a `damage` event is the only message carrying a health at all, and it is
enough, because a hit is the only thing that can put the client's copy out by
more than a trip's worth of regen. So the client arms its own lock from that
event — `Player.applyServerHealth` is the assignment and the lock together — and
runs the identical curve locally. The drift that leaves is one round trip of
healing and it is on the CLIENT's side: a player may briefly believe they have
less health than the authority says, never more.

**Assigning that health without the lock is the bug the method exists for.** The
client healed straight back to full underneath a server that had never healed it
at all, so the HUD read 100 while the authority held 75 — and nothing looked
wrong until the next round landed and knocked the bar down to where it had
always been. A health that only ever *falls* to the truth is the shape of this
failure, and the cause is a client running half of a two-part rule.

**A position on the wire is the FEET**, and the whole of a body is built up from
it on the far side: the validator asks what is solid at that height, `SimPlayer`
raises the eye and the hit sphere off it, and `NetSoldier` stands a rig on it.
Nothing sends a height twice and nothing sends a height for a part of a body, so
a `y` that means anything else is wrong in three places at once and looks like
one bug in none of them. It has been wrong once: the client uploaded the
collider capsule's position — the body's CENTRE, half a body higher (there is no
capsule any more; that centre is `Player`'s private `mid`) — and
so remote players floated 0.9 m off the ground, their hit spheres floated with
them, and the movement validator asked whether there was room for someone
standing 0.9 m in the air, which is how a **door lintel became a wall** and a
player got stuck walking through cottage doorways. That is why `Player.position`
is the feet and `Combatant` says so: it is a rule about a whole game's worth of
geometry, not a detail of one entity.

**The two ends of a body must agree about its middle, too.** A standing hit
sphere is centred at `height / 2` (0.9), which is what puts its top the 0.05 m
above the eye that `config/player.ts` argues for — and `SoldierModel`'s rig
centre, `Player.center` and `SimPlayer.center` are all that same number. Deriving
it from `eyeHeight` instead is the near miss: it is the *top* of the sphere that
the eye is 0.05 below, not the centre, and reading that comment as a centre put
the authority's idea of a player 0.6 m up their own chest — so the client drew a
body where the server had none and hitmarkers stopped meaning anything.

## The ping column, and who is holding the stopwatch

**A ping is the authority's MEASUREMENT and not a client's report, for the
reason the scoreboard beside it is state rather than events.** A client can time
its own round trip and has no way whatsoever to learn anybody else's, so the
column a client measures for itself is one row filled in and fifteen blanks —
while the server is on both ends of all sixteen connections and already knows
every one of them. `PingsMessage` is that table, broadcast whole: a number per
slot in slot order, and **-1 wherever there is nobody on a connection**, which
is every bot and a peer whose first ping has not come back. Never 0 for a bot: a
zero is the best connection on the board, and a body that has none should not be
sitting at the top of a column measuring them.

**It is measured with the WebSocket's own ping/pong frames, which is why it
costs no protocol surface at all.** Nothing is added to `ClientMessage` — there
is no ping for a client to send wrong, to flood with, or to answer dishonestly,
and nothing new for `server/wire.ts` to gate. It also measures the better thing:
a browser writes the pong from its network stack without waking its JavaScript,
which is the property `server/index.ts`'s liveness sweep already rests on, so
the number is about the CONNECTION rather than about how busy the far end's page
is. Nothing downstream reads it — every round is still re-resolved against
rewound bodies whatever the column says.

Three details are load-bearing, and each is a way of not lying:

- **The ping carries a token and the pong is matched against it** — by the
  socket's `PeerTransport` (`wsTransport`, `server/index.ts`), since `Match`
  reaches a peer through one and never through the socket itself (X2.5c C1).
  The process-wide sweep beside it pings the very same sockets on its own
  fifteen-second clock, and its pongs arrive on the same event — untokened,
  `Match` would time its own ping against somebody else's answer. A pong
  echoes the payload of the ping that caused it (RFC 6455), so the token is the
  whole of the test: only an echo of the latest token reaches `Match` as
  `pong`, and the sweep's own pongs (which carry none) still clear its deadline
  where they are read. A transport that is not shared owes no token. **A
  local match's port answers its own ping** (`portPeer`, `server/localMatch.ts`):
  a port has no connection to measure, and its far end is the page's busy
  thread, which is the one thing this column must not time — so the row reads
  the host's own delay in getting back to it, about 0.
- **One outstanding ping per peer, and a peer that has not answered is not
  re-pinged.** Re-pinging would restart the clock on exactly the connection
  worth showing. Instead `pingFor` reports the WAIT once it passes the last
  estimate, so a peer halfway through a four-second stall reads as four seconds
  and climbing rather than as the 38 ms it last managed. A peer that never
  answers again is dropped by that same process-wide deadline, which is the one
  thing on this server that terminates a socket.
- **The estimate is smoothed by half a sample and the table goes out on a
  CADENCE.** One round trip is one packet that queued behind whatever was in
  front of it, and a display fed the raw number swings between 40 and 180 on a
  connection that is fine. The cadence is the opposite of `scores` and for the
  opposite reason: a score moves a few times a minute, and a latency moves on
  every sample, so "only when it changes" would mean every time.

**The lobby's ping is a different measurement of the same thing, because there
is no socket yet.** `fetchMatches` times its own request — same host, same path,
and an endpoint that does nothing but stringify a Map of at most a handful of
matches. It is taken from the transport's own resource timing
(`responseStart - requestStart`) and falls back to a clock either side of the
`fetch`, and that is not fussiness: the FIRST list a player asks for is the
request that pays for DNS, TCP and TLS, so a naive reading reports three round
trips as one on the one look that forms their impression of the server, and a
third of it on every Refresh after.

**Where it goes is decided by whether the player has a choice to make.** With one
region there is one server behind every row, so the reading belongs to the screen
and sits on the status line — the same number printed four times would read as
though picking a row picked a connection. With more than one that inverts
exactly: the number differs per row, choosing a row IS choosing a connection, and
the reading moves into the list where two of them can be compared. Both forms are
`pingQuality`'s bands, for the reason `ui/ping.ts` exists at all. What the
cross-origin case then costs is a header and a cleared buffer — see "Regions".

## The world the server stands in

The server has no canvas and no engine, so **`MapBuilder` cannot run there at
all** — it builds meshes and materials, and reaches a canvas through
`floorMaterial` (`world/textures.ts` paints the floor on one).

It rebuilds the solid world instead, from `src/world/<map>/collision.ts`
(generated; see `scripts/bake-collision.mjs`), and rebuilds it as DATA. That is
sound because `MapBuilder.collider()` is the only place a collider is made and
the `WorldBox` it records is everything a query needs. Both sides then answer
every ray off that geometry through the same `RayWorld` the client builds, off
the same `colliderBoxes` and `rayGroups` — one ray implementation, not two —
and a driven hull SWEEPS through the same `CollisionField` the client's does,
off the same boxes and in the same tie order (`RayWorld`'s rank, from the baked
`boxGroups`). **There are no collider MESHES on this side**: they were there
first so the server's `scene.pickWithRay` had something to pick, then so a
driven hull's `moveWithCollisions` had something to walk; both became box
queries (`BABYLON_EXIT.md` X2.1), the meshes stood on as an inert mirror of
the client's, and X2.3 took them away with the scene — and X5.3e took the
client's away too, so no collider is a mesh on either side. `visuals`,
`paneGroups` and `terrainGeometry` are EMPTY on the authority — every reader of
any of them is a client view.

**The FLOOR is the one part of that world which is not baked and is no longer
on the layout either.** It is a `TerrainField` over the map's heightfield,
which is pure arithmetic and so cannot go stale — but the heightfield is a lazy
`import()` now (`MapDef.heights`, ENGINE_UPGRADE.md S7), exactly as the bake
beside it is, so `server/world.ts`'s `loadSimWorld` awaits both. Nothing about
what is baked changed, and `sourceHash` still covers `layout.ts` and
`heights.ts`: the two files a map's boxes depend on are the same two files,
wherever they are imported from.

**A baked box carries its `porous` flag as a ninth tuple entry, and the bake
carries a second list beside `boxes` for the `rayOnly` geometry.** Both are what
the shot ray adds up to (`RayWorld.castRound`; see the collider section of
`CLAUDE.md`): a server whose fences are solid eats rounds the shooter watched go
between the rails, and a server with no fence timber gives up hits the shooter
watched stop on a post. Either way it disagrees in the direction that is hardest
to report, because the client drew the outcome and the authority is the only
side that counts.

`rayGroups` stays **grouped as the client groups it**, one inner array per
placement (one collider mesh each until `BABYLON_EXIT.md` X5.3e), because the
server rebuilds the same list from it and `npm run parity` compares it group
by group; `RayWorld` itself flattens it and indexes every strut on its own. The
grouping was measured when every ray was a mesh pick — merged per fence, the
timber cost a shot 0.2%;
merged into one mesh for the map it wrapped a single bounding box around every
fence in the village; not merged at all it cost ~17% on every ray in the
process — and the server is told it rather than inventing one, because it is a
decision the CLIENT made.

**The bake carries a third list, and it is a third VIEW of `boxes` rather than
new geometry.** `boxGroups` is which of them the client groups together (one
merged collider mesh each until X5.3e) — indices, not boxes, because these ARE the solid world and are
already in `boxes`, so the nav grid, the cover bake and the obstacle field on
both sides still read every one of them separately. **What the grouping decides
now is a body's SWEEP's tie order** (`BABYLON_EXIT.md` X2.1): a sweep keeps the
first of two contacts at one distance, `RayWorld` ranks the static boxes in the
order the CLIENT made its collider meshes while it made them — every box no
group names, then each group in turn — and both sides derive that rank from
`boxGroups` alone, so a
hull wedged on two boxes slides the same way on the authority as on the client
that drove it. (Under Babylon the server made its clusters first and broke those
ties apart from the client.) It began as a pick budget, when a ray paid a
bounding test per mesh and Greyfen's ~1,390 one-metre trunks would have been
more collider meshes than the rest of the map put together; the server merged
them too until X2.3, and now reads the grouping and builds nothing from it, as
the client does since X5.3e. Anything named in a group is ranked after every
box no group names, so a box has exactly one place in the order either way —
and nothing porous or glass is ever grouped: only the scatter is, and a pane has
to stay addressable a sheet at a time.

**The bake carries a fourth list, and it is the one with an ORDER that matters.**
`panes` is the glass a round can take AWAY — seven numbers and an index each,
the index being the pane's own position in `boxes`. Not the map's glazing, which
is most of the glass drawn and none of it breakable: a sheet with something
solid behind it opens nothing, so it is not in `GameMap.panes` on either side
and the bake never mentions it (see `PaneSpec.breakable`). Coldharbour draws
6,139 sheets and bakes twenty-four. The authority needs those for two reasons,
and the second is the one with teeth: it resolves every shot, so it has to know
which windows a round crossed; and `validateMove` rejects a client standing
inside `map.obstacles`, so a player who shot out a shopfront and walked through
it is snapped back into the street unless this side broke the same pane.

**A pane's index in that array is its NAME on the wire**, so the array's order is
load-bearing in a way `boxes`' is not merely by convention: both processes build
the list in the same order — placements in layout order, each placement's panes
in the order its builder declared them — and a disagreement means two sides
breaking different windows while every other check passes.

`worldFingerprint` carries `porousBoxes`, `rayGroups`, `rayBoxes`, a hash over
the ray geometry, `boxGroups`/`boxGroupHash`, and `panes`/`paneHash`, because
**the nav graph is blind to all of it** — every other field in that comparison would match while the two
sides resolved different shots. The pane hash includes each pane's `box`,
because a pane pointing at a different collider is two sides agreeing about the
window and not about the wall. The box-group hash is the extreme case of the
same argument: a server that ignored `boxGroups` would agree with the client
about every box on the map and quietly rank them in another order, so a hull
wedged on two boxes would slide one way on the authority and another on the
client that drove it, with nothing visible on either side to say so (it used to
be a hundred times the picking work per shot, before the rays were boxes). Note also that the bake's `sourceHash` covers a map's
`layout.ts` and `heights.ts` — **a `porous` flag, a `strut` and a `pane` all live
in a BUILDER, so changing one is a bake the staleness guard will not notice.
Re-run `npm run collision` by hand after touching a collider's flags, a
builder's collider set, or its glazing.**

**`npm run parity` is the guard on that claim** and should be run after anything
that touches the world layer. It compares the nav GRAPH, not the boxes: a box
count matches while every box sits a metre to the left, whereas the graph is
downstream of every box's position, size and rotation. It has already caught one
real fault — micrometre rounding in the bake moved 15 cells in and out of the
walkable set, because the nav grid rasterizes box tops into surface heights and
compares neighbours against `stepHeight`, so *any* perturbation flips whatever
was sitting exactly on a boundary. The bake emits full precision for that reason;
do not "tidy" it.

**It carries a RIDER that is nothing to do with the server**, and the reason is
that a browser is the expensive part: this is the one gate run as a matter of
routine that already boots a real client and builds every map in the registry,
so it also asks each of them whether the page's readiness ever becomes true
(the frame adapter's `ready`: `scene.isReady()` until `BABYLON_EXIT.md` X6.1h,
`Game.pending` since), and
prints the frame count it took (2-3 on every shipped map). Nothing in `src/`
asks that question — what does is `capture-map-shots.mjs`, which has no other
way to tell a compiled map from a blank canvas — so a scene that can never be
ready is a `npm run shots` that can never succeed, with no symptom in the game
at all, and that has already happened for a day. `npm run build` cannot take
the check, because the build must never need a GPU.

**It asks EVERY FRAME rather than once**, which is what makes the failure report
name the one mesh that is stuck rather than every collider on the map: asking is
what starts a material compiling, so a mesh carrying no material of its own
answers false on the first call and clears itself on later ones. Proved both
ways — with the kit backdrop's paint taken back out, all seven maps fail and
each names `viewmodel_kitBackdrop [kitBackdrop]` and nothing else.

`npm run build` refuses to proceed when a bake is older than the layout it came
from. A stale bake is a server whose walls stand somewhere else from its
clients', and it is invisible until somebody is shot through a house.

## What a tick costs, and how to ask

**A client's budget is a frame and this process's is a TICK**, `1000 / TICK_HZ`
= 16.67 ms, and nothing a browser can be made to report says whether the
authority holds it. `npm run simulate` is the instrument: a whole round, sixteen
bots, no clients, no rendering, and every `step` timed on `performance.now()`.
It prints the distribution and the count over budget, and the mean is printed
LAST on purpose — the think stagger (`CONFIG.bots.thinkRate`) is a mechanism for
producing a tail that a mean cannot see, and a server that fits on average and
misses once a second has stuttered for everybody on it.

**It also files every tick by how many bots held a target during it**, which is
the half that stops a quiet round being read as an answer. A big map's round is
mostly walking — 73-95% of the proving ground's ticks have nobody in contact at
all — so the honest quote is what the CONTESTED ticks cost, not what the round
averaged. `ENGINE_UPGRADE.md` S2 and S8 are the client's two versions of the same
lesson, both of which had to force a fight before the measurement meant
anything.

**What it says today** (`ENGINE_UPGRADE.md` S9, and the numbers to beat): not one tick
of 347,000 crossed the budget on any map in the tree, the 1500 m proving ground
runs a p99 of 0.055 ms — 0.33% of the step — and the two most expensive ticks
belong to the two maps with ARMOUR on them rather than to the two biggest. A
driven hull was `moveWithCollisions` against every collidable mesh in the map,
which was the last O(map) thing this process did per tick and the only term in
it that grew with area: 0.039 ms a call on Coldharbour, 0.402 at 1500 m. It was
narrowed (11 us a call, Sarab's tick p50 0.691 ms to 0.053) and is now the
game's own sweep over `RayWorld`'s boxes, with no scene behind it
(`world/CollisionField.ts`, `docs/vehicles.md`): 10-33 us a move.

**Nothing that instrument reports includes a person.** No rewind runs, no
snapshot is encoded, and `Match`'s own per-tick work — the sockets,
`validateMove`, the interest sets — is outside `SimCore.step` and therefore
outside every number it prints. It measures the SIMULATION, which is the half
that scales with the map; the other half scales with the PEOPLE, and the SEATS
are fixed at sixteen. The bots are not — the simulation fields 48 on Sarab and
Cinderhaven — but they are inside the half it measures.

**The worst ticks are not the simulation.** Every spike over 1 ms is reported
with where it fell and whether a GC pause overlapped it: they cluster in the
first ~6,000 ticks (the JIT), one or two a round land inside one of that round's
10-25 GC pauses, and a whole round's collection is 8-16 ms. The largest tick seen
anywhere here is 10.3 ms — still inside the budget, and a collector pause with a
tick around it.

**And the DEV-only proving ground can be run here at all**, which took three
things it is worth knowing about before reaching for them. It has a collision
bake (`DEV_MAPS` in `scripts/collision-hash.mjs`, `npm run collision --
proving`, and a fourth `check-proving.mjs` sentinel over 473 kB of numbers that
carry no other string). It is reached through `npm run simulate:dev`, a
dev-mode server build into gitignored `dist-server-dev/` — and `--mode
development` on its own does NOT do it, because Vite pins `NODE_ENV` to
production for every build and `import.meta.env.DEV` is resolved from that, so
the flag folds the map away and the script answers "no map". And `npm run
parity` now covers it, at the cost of a second server build, because a 1500 m
world nobody checked is a measurement of the wrong thing.

## Glass

**A pane going in is the only thing a client may DECIDE about the world, and it
may only decide half of it.** The split is the point:

- The **visual** is predicted. `CombatSystem.onShotPath` runs on the client's own
  shot and `GlassSystem.shoot(..., authoritative = false)` breaks the pane on
  the spot — `GlassFx` collapses it off `onBroken` and the shards fly off
  `onBreak` — and leaves the box standing, so the collider waits for the word.
  There is nothing to be wrong about: a sheet that vanished on the shooter's
  screen and not on the server's is pixels, and a
  window that shatters a round trip after the round went through it is a window
  that reads as broken by somebody else.
- The **collider** is not, and every pane has one — a pane that breaks is a pane
  with a room behind it. It keeps blocking a body until the authority's `glass`
  event says otherwise, which is the one round trip that matters: it is not long
  enough to walk through a shopfront, and it is the difference between an early
  break and a client standing where the server still has a wall. `validateMove`
  is the thing that would report it, by snapping the player back into the
  street.

**The event carries the panes, the crossing point and the direction**, because
the shards are thrown from the last two and the authority is the only side that
knows where the round actually was. It is an ARRAY: a round crosses everything in
its path, so a shot along a frontage breaks several bays at once and they share
a direction by construction. `at` is the FIRST crossing, so the panes behind it
throw their glass from a point a few metres off — a wrongness measured in metres,
on an effect lasting a second and a half, against a message per pane.

**A joiner is caught up by STATE, and it is the `scores` argument again.**
Broken glass is cumulative and permanent within a round, so a client five
minutes late has missed every event and would see intact shopfronts the rest of
the match walks through. `Welcome.brokenPanes` is the list, omitted when
empty, and deliberately NOT on `RoundStart` — a rotation rebuilds the map and
puts every pane back, so the empty list is the only correct answer there and
saying nothing is how it is said.

**`NetSession.brokenPanes` is the running list for the whole round, not a
snapshot of the welcome**, and that closes a real race. `?mp` books the round
before the socket is open, so the welcome and `buildRound` arrive in either
order — and every `installMap` resets `GlassSystem`, because a fresh build puts
every pane back. An event landing in the gap was applied to a map about to be
replaced and then lost, which is a client showing intact windows with nothing
wrong anywhere. Every `glass` event appends to that list as well as being shown,
`Game.buildRound` and `onSeated` both call `GlassSystem.catchUp`, and `catchUp`
is idempotent — so exactly one of the two does the work and neither has to know
which. Measured before the fix: two clients in one match disagreeing by fourteen
panes.

## Grenades

Ballistics and damage are the server's; the picture is not. `GrenadeSystem` and
`AntiTankSystem` are SIMULATIONS with no picture in them (`BABYLON_EXIT.md` X2.2
C3), and the server builds nothing else: their pictures, `GrenadeFx` (the
bodies, the molotov's flames and `BlastFx`, the blast's billows) and
`AntiTankFx`, are WGSL and meshes, and only a client constructs them. There is
no flag for it any more — the `{ dust: false }` option that once left the
picture out is gone with the picture.

The pouch is the server's count. There is no resupply in this game — death is
the only refill — so the ammunition IS the limit, and a client tracking its own
would throw as many as it liked.

**A grenade in the air is STATE on the wire, not a throw announced once.** It is
the only object in this game that takes seconds to arrive, and it is the one a
player is owed the sight of: an explosion that appears with no warning is a
different game from one you watched bounce off a wall toward you. So every live
flight rides the snapshot — `Snapshot.grenades`, a `GrenadeState` per grenade,
attached only on the ticks something is flying — and every client interpolates
it on exactly the clock the bodies are drawn on.

Announcing the throw instead and re-simulating it on each client is the design
that does not work, and it fails for a reason worth stating: the flight is
integrated per frame against a frame time nobody shares, and a bounce
multiplies that disagreement rather than damping it. The grenade would come to
rest at your feet on your screen and go off three metres away, because the
blast is the authority's and always has been. Sixteen ballistic solves off one
message is also sixteen chances for one of them to be somewhere no client can
correct.

**The thrower draws their own and the wire's copy of it is skipped**, which is
what `GrenadeState.by` is for. `Game.releaseGrenade` puts a real grenade in the
local `GrenadeSystem` on the frame the hand opens — that is what the thrower
watches arc, with no round trip in it — and the authority's copy of the same
throw comes back a round trip later with their slot on it. Drawing both is two
grenades for one throw. It is the same skip `NetRoster` makes for the local
player's own body, for the same reason and at the same seam.

**Everybody else's are `net/NetGrenades`**, which is `NetSoldier`'s job done
for the one thing on the map that is not a body: a fixed pool the size of the
authority's own, one interpolation buffer per flight, and no ballistics at all.
Two details in it are load-bearing.

- **A flight is named by a monotonic id, never by a pool slot.** A slot is
  reclaimed the instant the grenade in it went off, so a client keying on the
  index takes the next grenade's samples as a continuation of the last one's
  and draws a streak from the detonation to somebody's hand. `GrenadeSystem`
  stamps `Grenade.id` at the throw and never reuses one.
- **A ghost is shown on the frame it is POSED, not the frame it is claimed.**
  The claim happens on a socket callback and the pose on the next frame, so a
  mesh shown at the claim is drawn once at wherever the pool last left it — the
  origin for a slot nobody has used, and the previous grenade's detonation
  point for one that has. Measured in a browser against a live match: every
  first-drawn position was a metre or two off a hand before the fix and the
  map's origin or a dead grenade's grave before it.

A flight that stops appearing in snapshots has gone off, and it is hidden on
the snapshot that drops it rather than played out to the end of its buffer.
`Match` flushes the `explode` event on the same broadcast, so the two arrive
together and the grenade vanishes on the frame the fireball appears. The cost
is the last `interpDelay` of arc, which is nothing for the ordinary detonation
— a grenade that has already come to rest — and a stride for one caught still
bouncing. Playing the tail out instead would draw a grenade flying through the
middle of its own explosion.

## Armour, and the one other thing a person can be inside

Hulls, mines and rockets cross the wire, and the whole design is one sentence:
**the person driving a tank is trusted about it exactly as far as a person
walking is trusted about their own legs, and about nothing else.** The full
argument is in [`docs/vehicles.md`](vehicles.md) under "Armour in a match"; what
belongs here is the wire's half of it.

**The authority's fleet is the SIMULATION alone** (`BABYLON_EXIT.md` X2.2 C9):
`Vehicle` and `VehicleSystem` need no scene and no material factory, and
`SimCore` builds neither — it was holding a `CelMaterialFactory` for the
fleet's rigs and nothing else, and that factory and the whole cel-shader chain
under it left the server's closure with them. The body box, the rig, the belts,
the whips and the charred paint are each hull's `VehicleView`, which only a
client constructs, over the same hulls it poses from the wire. So none of the
picture travels — the lean, the springs, the belts and the masts are worked out
on each screen as they always were — and what a muzzle is replayed off (the
pose, guards and all) is simulated on both sides.

`PROTOCOL_VERSION` went to 4 for this, and it is worth being clear about why,
because every field added was additive in the ordinary sense. A version-3
client would ignore `Snapshot.vehicles`, draw no hulls and send no `mount` —
and what it would be ignoring is a seven-metre SOLID object the authority is
driving across the map, shooting people with, and stopping rounds on. It would
be killed by a shell out of an empty street and watch its own bullets stop in
mid-air. That is not a degraded picture, it is a different game, so the
handshake refuses it.

**It went to 5 for the SECOND SEAT, and the reason is 4's rather than 3's.** A
hull now holds a driver and a gunner, and the fields that carries are additive
to read — `VehicleState.by2`, the cupola gun's two angles, the optional `seat`
on a mount. What a version-4 client would do with them is the problem: it would
send `move` while sitting on a cupola gun, believe it had the sticks after
being granted the gun, fire the wrong weapon down the wrong axis, and be shot
at by a machine gun no hull on its screen is carrying. Every one of those is
the authority and the client disagreeing about what a PERSON IS DOING rather
than about what they can see, which is the line a bump is for.

**What travels, and on which channel, is decided by how often it CHANGES**, and
armour needed all three answers this protocol already has:

| | shape | cadence | why |
| --- | --- | --- | --- |
| hulls | `Snapshot.vehicles` | every snapshot, whole | a driven one changes every tick, and a map states two |
| rockets | `Snapshot.rockets` | every snapshot, absent when empty | `GrenadeState`'s case exactly — it takes a second and a half to arrive |
| mines | `MinesMessage` | when the SET changes | a mine never moves; twenty copies a second of an unchanging table is the one shape this wire should not take |

The mine table is `ScoresMessage`'s trade made again, down to the version
counter (`AntiTankSystem.version`) and to being sent WHOLE: a dropped message
is corrected by the next one, and a client joining mid-round is right on
arrival rather than blind to every mine laid before it connected — which on
that particular object is not a cosmetic difference.

**A driver reports a HULL instead of a body, and a GUNNER reports one
BEARING.** `DriveMessage` and `GunnerMessage` each replace `MoveMessage` for as
long as the seat is held, because neither person has a body of their own to
report: the tank carries them, and both sides slave `Player.position` /
`SimPlayer.position` to it. `Match.onMove` refuses ANY seated player for
exactly that reason — the gate is `seat >= 0` and not which chair — and
`onShot` and `onGrenade` refuse one for a plainer reason: there is no rifle in
either crewman's hands.

**The gunner's message carries an angle where the driver's carries a position,
and that is the whole difference.** A man on the cupola gun moves nothing: no
hull (somebody else may be driving it, or nobody) and no body, so the only
thing about the world he decides is where one gun points. There is
correspondingly nothing to validate — a bearing claims nothing, and the worst a
lying client can do with one is point a machine gun somewhere a ring could not
have swung it, which buys nothing because the ROUND is re-resolved on the
authority against the same cone check every other shot takes. `MgMessage` is
that round, and it is a separate verb from `ShellMessage` because the server's
gate for each is the CHAIR rather than the weapon.

**Offline the page is the same driver, of the same `Match`** (`BABYLON_EXIT.md`
X2.5a C4b, X2.5c C4). The offline round is an owned `Match` the page hosts
itself, so the hull under the player is predicted by the page's
`Vehicle.update` exactly as here and REPORTED exactly as here: a `DriveMessage`
(a gunner's ring a `GunnerMessage`) at `INPUT_HZ` over the same `Connection`,
through `server/wire.ts` and **`validateDrive`, with nothing waived for being
local**. It was once trusted — a frame's `drive` submitted straight to a core
the page held, on the argument that the page steps the hull with the same code
in the same world and has nothing to be caught at — and that argument is
exactly what a validated door does not take on faith: nothing in it knows the
reporter is local, so every report is bounded as a peer's is, and one the
bounds refuse is answered as a peer's is. So **a `hullcorrect` CAN be owed
offline**, and `Vehicle.correctTo` is the offline
round's door as much as a remote one's. The core poses the hull through
`remoteFor` as it poses any peer's, and the person who drives it gets one
machine whichever side of the wire they are on — which is also why a gap in
the remote half is a gap offline too, and why the one it had is closed on both
by one rule: a posed hull charges itself no crash, so the core charges a
person-flown landing off the accepted reports (below, and `FINDINGS.md` 60).

**`validateDrive` is the speed bound that knows what a player is sitting in.**
Running a tank through `validateMove` would reject every honest driver at a
stroke: the bound there is a sprint and a hull at road speed covers three times
it. What it keeps is the speed, the climb, the map's extent and a flying hull's
ceiling; what it drops is the ground test (the authority stands the reported
hull on its own ten track contacts, so a claimed height is never taken) and the
solid test (a hull legitimately stands inside `map.obstacles` — it drives OVER
what a body walks around).

**EVERY ONE OF THE FOUR IS MEASURED FROM THE LAST SAMPLE THIS DRIVER
REPORTED AND THE AUTHORITY ACCEPTED, AND NEVER FROM WHERE THE HULL HAS GOT
TO** — which is `onMove`'s rule, and it arrived late on this half of the wire
because a body's accepted position IS the thing the check reads. `apply`
writes `player.position` on the tick the sample lands, so the body's bound has
always compared one claim with the claim before it. A hull's does not work
that way: `applyDrive` records the sample and `updateRemote` carries the hull
to it on the next TICK, so a second sample that arrives before that tick was
being measured against the position of the one before it — **two steps of
ground over one step of time, which is a refusal by construction at anything
over the 1.35x tolerance.**

It needs no packet loss, no cheat and nothing wrong with the client. A sample
goes out about every 55 ms and a tick runs every 16.7, so anything that puts
two arrivals into one turn of the event loop does it: network jitter, a GC
pause on the host, the 250 ms world build a rotation spends inside — and the
round-over pause does it wholesale, since `Match.step` returns early while
`rotating` and the hull is not carried anywhere for the length of it. Every
refusal costs the driver a `hullcorrect`, which ARRESTS the hull, so what a
legitimate tank felt was an invisible wall it could push through a bit at a
time. Measured by replaying a real hull's own samples through both forms over
an ordered network — a tank at full throttle, and the identical network for
each: at zero jitter, 0 refusals either way; at 60 ms, 2 of 300 against the
hull and 0 against the claim; at 80 ms on Harrowmead, 22 of 300 (21 speed, one
climb) against 0; at 100 ms, 42 of 300 against 0. **Nothing is given away by
it**: the chain is the body's own — each accepted sample within reach of the
accepted sample before it, over the gap the client's own clock reports — and
it is now the only thing the bound depends on, rather than that plus when the
tick happened to run. What is SENT back on a refusal is still the hull's real
position, because that is where the authority actually has it.

**THOSE FOUR ARE NOT ONE KIND OF CHECK, and reading them as one cost a round.**
Speed and climb are things no legitimate client can produce, so they are
REFUSED. The extent and the ceiling are rules of the world the client enforces
too and presses against on purpose — a pilot holding the stick out over the sea,
a pilot at the top of the envelope — so they are LIDS: the step is accepted AT
THE BOUNDARY, `applyDrive` is handed the verdict's position rather than the
message's, and the client is told where it actually ended up. `DriveVerdict`
carries the split, and `Match` is where the policy lives, because
`server/validate.ts` returns a verdict and decides nothing.

**An ACCEPTED sample is also a CRASH TEST, and a refused one is not.** A hull a
person flies is posed from their reports and never stepped, so nothing on the
authority would ever charge it for hitting the ground; `SimCore.applyDrive`
hands every accepted sample — the verdict's position and the peer's BOUNDED
clock (`Match.onStamp`; an honest client's own stamp to the bit, see "What is
NOT defended against") — to `src/sim/reportedLanding.ts`, which asks of
the report series the jolt `Vehicle.update` asks of a stepped hull and charges
it through the same `Vehicle.crash` (`docs/vehicles.md`, "A person's landing
is charged off their REPORTS"). The interval is between ACCEPTED samples, so a
refusal in between is a longer interval rather than a doubled rate, and a
lid's clamped height is the height the test sees. At `INPUT_HZ` it is exact
for a steady descent on an exact clock and moved ±21 points (of ~129) by a
whole-ms `Date.now()` stamp read a millisecond or so late, and it charges a
flare inside the last interval HIGH — `npm run corecheck`'s `sarab/crash`
measures all of it through this door with a fake peer, and holds it equal to
the trusted door's charge. Two samples closer than half an upload interval are
one sample (`SimCoreOptions.reportGap`), so a crowded stamp measures nothing.
**A correction BREAKS the series**: a `hullcorrect` that moved the hull
vertically stopped the client's machine (`Vehicle.correctTo`), so the client's
first drive after one says `resync` (`DriveMessage.resync`, set by
`NetSession`), and `Match` passes it on only while such a correction is
unanswered (`Peer.resyncOwed`) — the core rebases there instead of reading the
stop as a landing in mid-air, and carries the cut descent to the first rate
after it, which a touchdown pays. Before it, a refused sample in a full-rate
descent cost the honest pilot up to ~130 points of the authority's own doing.

**THE CEILING IS A RATE AND NOT A HEIGHT**, which is the specific thing the
first version got wrong. `FlightModel.collective` fades the commanded climb to
nothing as a machine approaches `flight.ceiling`; it never pulls the machine
down. So a helicopter cruising at the top of its envelope and crossing ground
that falls away — a ridge, a caldera wall, a coastline — is legitimately far
higher over the floor than its ceiling and has done nothing whatever to get
there. The rule that IS true of the model is that a machine over its ceiling
cannot GAIN height, which is terrain-independent: over flat ground it pins the
machine at its ceiling and over falling ground it lets the gap open as fast as
the ground drops. It is asked at the last ACCEPTED position, it freezes the
height rather than pulling it toward the lid, and it carries a three-metre
allowance for the overshoot the arrest itself produces.

**And every outcome that is not "applied exactly as sent" is ANSWERED, with
`hullcorrect`.** This is `correct`'s twin and deliberately not the same message:
a `correct` places the local BODY, and a driver's body is written off the hull
every frame by the authority's own step loop, so it says nothing at all about
the only object that client is simulating.

**Without it, one disagreement was permanent.** The one hull a client does not
pose from the wire is the one under its own driver — `Game.vehicleOrders`
answers `remoteFor` null for it, which IS the prediction — so nothing pulled a
refused driver back into step. The authority's hull stopped where it was, every
later sample was measured against that stale position and failed the speed bound
by construction, and the pilot flew a machine nobody else could see: the flag
they were standing on never counted them (the HUD's "capturing" is a local
`pointAt` test and the meter is the authority's), `dismount` was refused in
silence because `dismountable` was asked of a hull frozen in mid-air, and the
whole divergence was finally paid off as a cross-map teleport at whatever
unrelated moment took them out of the driver's chair — a seat swap hands the
hull straight back to `remoteFor`, and `updateRemote` resyncs it. Measured on a
live authority: with the answer, a 200 m jump is corrected on the next sample
and the machine climbs 22.6 m with the authority tracking it to within a
centimetre; without it, no message is sent at all and the authority climbs 0.

`Vehicle.correctTo` is what a client does about one — the third way a hull's
position is written and neither of the other two. It is emphatically not
`placeAt`, which is a hull ARRIVING and resurrects the wreck, refills the
health and zeroes every spring; a correction is a machine that is mid-flight and
stays mid-flight. It ARRESTS the motion it corrected, per axis, which is what
makes a lid feel like a wall rather than a stutter: the map's edge and the
ceiling are both places a pilot arrives at with the stick still held into them,
and a hull left with its velocity re-crosses the line on the very next frame.

No `PROTOCOL_VERSION` bump: the message is additive and server-to-client, so an
old client falls through the switch and behaves exactly as it did before the
field existed — `Join.map`'s own precedent.

**Getting in and getting out are asks the authority answers.** `mount` names a
hardstanding and — optionally — a SEAT, and the core's `mount`
(`SimCore.submit`: `seatOffered` and `seat`) re-derives the whole offer against the server's own copy of the hull, the
team, the distance, which chairs are free and which crew may be turned out. The
seat field is a PREFERENCE and never a claim: asked for one that is taken, the
other is granted if it is free, which is what makes "the first man aboard
drives" a fact about the authority's own fleet at the instant the ask arrives
rather than something a client decided. **A SEAT SWAP is the same message**,
from a peer already in that hull naming the other chair, and it is granted only
when that chair is EMPTY — a swap is not an eviction. `dismount` names nothing,
because the server knows which seat a peer is in. Both are answered
with a `seat` event addressed to the asker — including a refusal, which answers
"you are on foot", and including the seat change nobody asked for, which is the
hull burning underneath them. Where a dismount lands rides on that event: a
client could compute it, but it is a POSITION, and a position is the
authority's for the reason a spawn's is.

**Occupancy is stated once, on the hull — twice over.** `VehicleState.by` and
`by2` are the roster slots in the two chairs and answer every question a client
has — may I get into that one, may I cross to the other chair, and is the man
in that slot drawn standing up — and carrying any of it on `EntityState` as
well would be two copies of one fact with the stale one deciding whether a body
is on screen. Two fields rather than an array because the chairs are not
interchangeable and every question names one of them.
`NetRoster.setRiding` also takes a riding body out of `hittablesAgainst`, for
the reason a mounted player is invulnerable: the tank is what is being shot at,
and a soldier left in the list would stop every predicted round on an invisible
man at the hull's centre.

**One health on the wire is public, and it is the hull's.** `damage` is
addressed to its victim because knowing who is hurt is the read a wallhack
wants; `VehicleState.hp` is broadcast because everybody can already see the
tank burning, it is the gauge on the driver's own HUD, and how many more
rockets it will take is a decision the fight is supposed to be able to make.

**The shell and the AT kit are re-resolved, never trusted.** `ShellMessage`
takes `onShot`'s three gates and then uses none of the claim — the round goes
down the authority's own gun, from its own muzzle, at its own reload — and its
cone is measured against the driver's reported LOOK rather than the gun,
because the gun's bearing is the thing being claimed. `OrdnanceMessage` is ONE
ask for both AT items, because the third slot is one slot and which item is in
it is a fact the server already holds off `Join.equipment`; the pouch is the
server's count exactly as the grenade pouch is.

**What a client predicts, and what it does not, is decided per object.** A
rocket is predicted (a warhead appearing six metres downrange a round trip
later reads as a misfire) and a mine is not (it is laid at the feet and never
moves, so the trip is invisible and a local copy would be a second plate to
reconcile). A shell's tracer is predicted and its BLAST is not, which is where
it parts company with a thrown grenade: a grenade's local copy goes off within
centimetres of the authority's, and a shell's would go off wherever this
client's own ray happened to land — a body the server rewound elsewhere, a pane
it has already broken — which can be a street away.

**`explode` carries a `power` now.** It is the only field on that event that
says what went off, and absent still reads as 1 — which is what every server
before armour meant by it, and what the only blast in the game then was.

**A molotov's FIRE is its own event, `blaze`, and never `explode`** (`fire` is
already a gunshot on this wire). It carries a position and nothing else; every
client draws it — the thrower included, because `GrenadeSystem.predicted` stops
their own local bottle lighting anything — and the burn is the authority's,
arriving as `damage`. WHAT a player throws rides the join and every deploy
(`throwable`, on `equipment`'s terms exactly) and `Match.onGrenade` throws what
it recorded, never anything on the `grenade` message; a bottle in flight is a
`GrenadeState` with `k: "molotov"`. All of it is additive, so no
`PROTOCOL_VERSION` bump. See [`grenades.md`](grenades.md)'s molotov section.

## The lobby, and why there is no central registry

**The registry in `server/index.ts` IS the lobby.** Matches live in that
process's memory, so the list it serves on `GET /matches` is authoritative for
itself: there is nothing for a match server to check in WITH, because it already
knows everything there is to know about the only matches anyone can ask it for.
A master server — the thing dedicated servers heartbeat into so clients can be
handed a list of addresses — solves a problem this deployment does not have, and
building one would be a second source of truth about matches that one process
owns.

**That survived a second server, which is the part worth understanding.** There
are regions now, and there is still nothing central: what a master server would
have held is a list of ADDRESSES, and a deployment already knows its own
addresses — so the client is handed them in a file (`public/regions.json`) and
asks each server directly. Every server is still the only authority on its own
matches, nothing has to be kept in step, and a region that is down is a row that
says so rather than a registry serving stale rows about it. See the section
below.

The ceiling that made a second process necessary is CPU: Node is
single-threaded, so every match in a process shares one core. `MAX_MATCHES`
(env, default 4) is what bounds it, and it exists so that "New match" is a safe
button — a create path with nothing behind it is a way for anyone to spend the
server's memory from a menu.

Three pieces, and the shape is the same one every screen here follows:

- **`GET /matches`** returns a `MatchList`: the protocol version, whether the
  server will create any more, and a `MatchSummary` per match. The version is on
  it because this is the FIRST thing a client asks, so it is the cheapest place
  to find out the server is running a newer build.
- **`Join.matchId`** names a match, and a named match is **never substituted**.
  A peer that asked for `m3` and could be seated in `m4` is refused with a reason
  rather than moved, because it picked that row for something on it and being
  quietly relocated is indistinguishable from the lobby being wrong. An UNNAMED
  join still fills whatever has room — that is `?mp` and every client that
  predates this, neither of which expressed a preference to betray.
- **`LobbyScreen`** renders what `Game` hands it and fetches nothing, the split
  `SettingsScreen` already keeps.

**The reconnect is why `Connection.pinMatch` exists.** A retry re-sends the
original join, so a client that opened with `create: true` would stand up a NEW
match on every dropped socket — abandoning the one it was playing in and walking
through the match cap in a bad minute. `NetSession` reads the match out of the
welcome and pins the connection to it, which also turns a reconnect into a real
rejoin rather than a fresh roll of the dice.

**The name is the one client string other people's screens render**, so it is
bounded on arrival (`cleanName` in `Match.ts`) exactly as the weapon id is
resolved there: truncated to `MAX_NAME_LENGTH`, stripped of the control
characters that hide the rest of a string, and never escaped — escaping belongs
to whatever renders it, and every screen writes a name with `textContent`.

### Regions: the client holds the list, and every server still speaks for itself

**A region is a match server with a hostname, and the client is told about it in
a file.** `public/regions.json` names each one — an id, a short display name, and
the match server's HOST — and `net/regions.ts` reads it once per page and turns
each entry into a resolved `Region`. It is a deploy-time file rather than a table
in the bundle because a region's address is a fact about where the game is
hosted, not a constant about how it plays: adding one, moving one, or taking an
unhealthy one out of the list is then editing a file on the box rather than
shipping a build, which matters most in exactly the case you would least like to
be slow about.

**A `Region` carries BOTH of its urls, resolved together, and that is the whole
of the old `Game.netUrl` invariant.** The socket and the match list are proxied
independently and agree only by convention, so both are named outright from the
host (`wss://host/ws`, `https://host/matches`) in one function. Nothing
downstream derives one from the other, and nothing else holds an address —
which is what keeps "the list I am reading" and "the server I am joining" the
same machine. The SCHEME is the page's, never the file's: an entry states an
authority and nothing more, so a file cannot ask an https page to open a plain
socket (the browser would refuse it as mixed content, and the failure would
arrive as a socket that closes with nothing in it).

**A match id is minted per process, so a row is a REGION and an id.** Every
region has an `m1`; an id alone would send a join to whichever server the client
last spoke to, which would usually find a match of that name and drop the player
into a completely different round on another continent. `LobbyScreen` carries the
region on every row, `onJoin` passes it to `joinMatch`, `sameRow` compares it,
and the "joining" highlight matches on both. `RegionBook.resolve` is the single
funnel: a row's own region, else the standing pick, else the first the file
names.

**The ping is the list fetch, and there is no second endpoint.** Every region is
asked on every refresh, the requests go out together and each row lands when it
lands — so the screen shows what each server is running and how far away it is
from one round trip, and a region that is down costs the others nothing but its
own timeout. Two details are load-bearing and both are about not lying:

- **`timing-allow-origin: *` on `/matches`.** The reading is the transport's own
  `responseStart - requestStart`, which excludes the DNS, TCP and TLS that a
  first request pays for — and cross-origin a browser zeroes those fields unless
  the server allows the reading. A region is by definition cross-origin, so
  without that header every server a player has not fetched from yet reads as
  slower than it is, on the one screen built for comparing them.
- **The resource timing buffer holds 250 entries and then silently stops
  recording**, and a page that has loaded a game spent them all long before the
  lobby opened — the bundle's chunks, the textures, and on an installed build
  the service worker's `cache.addAll` over the whole precache. So the reading
  falls through to a wall clock that measures how busy the main thread was.
  `clearRequestTimings` is called once before each fan-out (once, not per
  request — the regions are asked together, and a clear inside each would drop
  whichever answered first). Measured headless: 683 ms reported for a 3 ms round
  trip to localhost.

**The chosen region is a preference, and not choosing is the interesting case.**
`readRegion`/`writeRegion` remember a pick exactly as the map is remembered.
Nothing remembered means the fastest region that ANSWERS is preselected, on every
visit, and the moment the player steps that row it becomes their pick and is
never moved for them again — `RegionBook.note` is the one place that
distinction is spent, and it deliberately does not persist what it chooses,
because being seated somewhere by a measurement is not a decision to remember.

**All of that lives in `net/RegionBook.ts` and none of it in `Game`.** The list,
the one read of it, the player's pick, the automatic one, the pings it ranks by
and a `?server=` override are a cluster that answers only to itself — no system,
no mesh, no frame — which is what let it out of the orchestrator when the
netplay wiring beside it may not go. Two halves stay behind on purpose, and they
are the two the book is not allowed to do: `writeRegion` is `prefs.ts`'s to
store and `Game.setRegion`'s to spend, and every push at `LobbyScreen` is made
from `Game`. So `choose` and `note` HAND BACK the row to light up rather than
lighting it — a book that could draw would be a second thing writing that
screen, and the screen's whole rule is that it never writes its own state.

**The region row is what a match this client CREATES goes in, and nothing more**
— the same relationship the Map row has to `Join.map`. Joining a listed match
plays where that match is running and does not move the pick, because a round
somebody else started says nothing about where this player wants to start one.

**One region collapses the screen to what it was.** The region column, the ping
column and the region row appear only when the file names more than one, so an
untouched `regions.json` — a single-box deployment, and every dev client running
`?server=` — gets a lobby with no region column on its plates and no region
picker, which is the screen this all replaced.

**What regions do NOT buy is two processes behind one hostname.** That is still
the thing that would break: matches live in memory, so a load balancer in front
of two match servers puts players who joined "the same" match into two different
worlds, and each replica would serve its own half of `/matches` as though it were
all of them. A region is the opposite arrangement — one hostname, one process,
and the client choosing between hostnames — which is why it needs no registry
and no shared state at all.

### The map belongs to the match, and a client never picks it

**A match is played on the map the authority is running, and joining one takes
that map whatever the menu had selected.** This is not a preference the client
gets to hold: the world is built LOCALLY on both sides and no geometry crosses
the wire, so a client on a different map is not playing the same game — its
walls, its flags and its spawns are somewhere else, and every position that
arrives is nonsense in the world it is drawn into. It read exactly like a
multiplayer bug of the ordinary kind: pick Greyfen in the menu, join a match
running Hollowmere, and the round comes up in Greyfen with bodies walking
through hillsides.

The map is stated in the `welcome` and again in every `roundstart`, and
`Game.applyMatchMap` is the single funnel that spends either. It answers three
things, because there are three:

- **`same`** — the ordinary case, and what the lobby's row buys. `LobbyScreen`
  hands the row's `mapId` down with its id (`onJoin`), so `joinMatch` applies it
  BEFORE booking the round and the first build is already the right world.
- **`changed`** — the caller owes a build, and there are three callers.
  `buildRound` reads it when the welcome beat the build (the same two-sided race
  the team has, and settled the same way); `NetSession.onSeated` rebuilds when
  the welcome lost, which is an unnamed `?mp` join or a match that rotated
  between the list and the pick; `onRoundStart` rebuilds on every rotation.
- **`unknown`** — an id this build does not have, from a server one version
  ahead. There is no world to build, so there is no round to play: the session is
  dropped and the player is put back in the lobby with the reason, the same three
  moves a `rejected` makes.

**Rotation was the case that proved the rule was missing.** The client used to
route it through `Game.setMap`, which refuses to run outside the menu — and a
rotation arrives in `roundover`, so *every* map change on the server left the
client rebuilding the map it was already on. `applyMatchMap` may write `mapDef`
from any state precisely because every caller builds within the same frame;
`setMap` keeps the menu guard, because it is the player choosing.

**`setMap` is the PREFERENCE and is remembered; a match's map is neither.**
Nothing on the netplay path calls `writeMap`, and `enterMenu` puts `mapDef` back
to `readMap()` on the way out of a match — so the menu offers what you chose,
not the map of whatever round you last dropped into.

**Creating a match is the one join that carries a map**, as `Join.map`. It is a
REQUEST: the server spends it only on a match this join actually builds (both
create paths in `routeJoin`, including the fallthrough where nothing had room)
and ignores it entirely when the peer lands in an existing match — a preference
cannot move a round sixteen people are already standing in. `Match`'s constructor
resolves it against the real `MAPS` table exactly as `admit` resolves the weapon
id, so an unknown id falls back to the default rather than standing up a match
naming a world the server does not have. Additive on the wire: a client that
sends no `map` gets the default, which is what every client got before the field
existed. The lobby's own Map row is where a player sets it, and it is the same
pick the menu shows — one choice, two places it is on screen.

### The next map is VOTED for, and the ballot is still the authority's

**The rotation used to be a line of arithmetic** — the next id in `MAPS`, wrapped
— **and it is a vote now, which changes who decides and nothing else about how a
round ends.** The window is the round-over pause that was already there
(`ROUND_OVER_MS`, eight seconds), the answer still arrives as a `roundstart`, and
a client that ignores the whole feature plays exactly the round it would have
played before. That is the shape to keep: the vote is a preference collected
inside a pause the match was taking anyway, not a new phase in the match's life.

**The ballot's FIRST candidate is the map the rotation would have picked
anyway, and that one decision settles the two questions a vote otherwise has to
answer separately.** An empty ballot — nobody pressed anything, which is most
rounds on a quiet server — resolves to it, so a match nobody votes in rotates
precisely as it did before this existed. A TIE resolves to the earliest
candidate holding the top count, which is the same sentence again: the rotation
order is the tie-break, rather than a coin toss whose result nobody watching the
card could have predicted. Because the fallback and the tie-break are one rule,
there is no arrangement of votes in which the card shows one map and the server
builds another — and the card can therefore draw the leader honestly at every
moment of the window, including before anybody has voted.

**The other candidates are drawn at RANDOM from the rest of the rotation, and
the map just played is never on the ballot.** Three consecutive maps would be
the same three every time the rotation came round, which is a rotation with
extra steps; drawing the rest means the map five places away is reachable in one
round while the fallback stays exactly where it was. And a ballot that can land
back on the map everybody has spent ten minutes on is one where most of the
vote is a vote to stop playing it — the one map nobody has to be asked about is
that one. `server/MapVote.ts` holds all of it; `Match` does the wire and owns
none of the rules.

**`mapvote` is ADDRESSED rather than broadcast, and the field that makes it so
is `choice`.** A client could remember its own press instead, and then a vote
dropped by the socket, refused for naming a candidate off the ballot, or cleared
because its peer left would leave a button lit under a tally that does not count
it — the same disagreement `ScoresMessage` exists to prevent, on a control the
player is actively pressing. So the tally, the countdown and this client's own
place in it all arrive from the one side that knows, exactly as the board does.

**It is sent on a CADENCE the peers do not control**, which is the one thing
here that is a bound rather than a saving. A ballot is the only state on this
wire a client can make the server re-state at will: a peer alternating between
two candidates moves the tally on every message it sends, and a naive
send-on-change would turn one peer's allowance into sixteen encodes at that
rate. `Match.step` flushes a dirty tally at most once per snapshot interval for
the length of the window, which is the trade `scores` and `mines` already make
against a simulation that cannot be provoked.

**A vote names an INDEX and never a map id.** An index cannot name a map that is
not on the ballot, so `MapVote.vote` is the whole of the check and there is no
lookup to get wrong; a client that has fallen behind the window names a
candidate that has already gone rather than a world the server would have to
resolve. `readClientMessage` asks only that it is an integer, on `deploy`'s
terms — the shape gate is the wire's and the meaning is the ballot's.

**The candidates cross as map IDS and are named on the client**, like every
other map on this wire. A candidate this build has never heard of is still drawn
(as its id) and still votable: the round it wins is one this client cannot
build, and `applyMatchMap` already answers that at the `roundstart` by putting
the player back in the lobby with the reason. Naming it here would be a second
place a build skew could be discovered, with nothing better to do about it.

**Three edges, all of them the same rule — a vote belongs to the window it was
cast in.** A peer that LEAVES has its row cleared, or a match emptying out
rotates on votes cast by nobody. A peer that JOINS inside the window is handed
the standing ballot with its welcome, because it holds a seat and its vote
counts like anybody's — without it, one player in the match is looking at a wait
line while everybody else votes. And the ballot is dropped by `rotate` BEFORE
the next world is built, so a press still in flight is dropped rather than
counted toward a result that has already been spent; the client drops its own
copy on the `roundstart` for the same reason it drops last round's glass.

**The countdown on the card is the one number in this feature the client works
out for itself, and it is allowed to because it decides nothing.**
`MapVoteMessage.ms` is what was LEFT of the window when the message was sent, a
duration rather than a deadline on the server's clock, so it owes the offset
machinery in `Connection` nothing and cannot be read against a position. What
actually shuts the window is `Match`'s own `setTimeout`, on the wall clock —
which is the one place on that server where the wall clock is right rather than
a lapse from `SimCore.now`, because the simulation is not stepped at all
while `rotating` and its clock is frozen for the whole of the pause.

**Additive on both halves, so no `PROTOCOL_VERSION` bump.** An older client has
no case for `mapvote`, waits the rotation out as it always did, and is told the
result by the `roundstart` it already acts on; an older server refuses `vote` in
`readClientMessage` and drops the frame, which is what "this server runs no
vote" should look like from the far side. Nothing about what a NUMBER means
moved, which is the test the roster's bump and the helicopter's both turned on.

### A match may field no bots at all

**`Join.bots` is `Join.map`'s twin, in every respect above.** It is a REQUEST
spent only on a match the join actually builds — both create paths in
`routeJoin`, the explicit one and the fallthrough where nothing had room — and
dropped entirely when the peer lands in a match that already exists, because how
many bodies are in a round is a fact about the round and not a preference a
seventeenth arrival gets to impose on it. It is additive: a client that sends
nothing gets bots, which is what every match before the field existed ran.

**It is stated as a NEGATIVE and read as `!== false`**, which is the whole of
what `wire.ts` does about it — the same nothing it does about `create`. A field
nobody sent, or one that arrived as junk, has to fall through to the game
everybody already had, and a positive `bots: true` would make the safe reading
the one a mangled frame is least likely to produce.

**What it does on the authority is field ZERO bodies a side**, and that is the
point of it: `Match` hands `SimCore.startRound` `fielded: 0` instead of the
map's `perTeamOf` (the pool is the ceiling either way), which `BattleSystem.setFielded` spends exactly
as it spends a map that fields eight out of a pool of twenty-four. Every bot in
the pool is set aside — dead, off the field, thought for by nobody, shootable by
nobody, holding neither a ticket nor a place in a squad's formation, and refused
a seat in any hull by the `aside` test `VehicleCrew` already asks. **Nothing
downstream had to be told**, and that is the reason this is a number and not a
new kind of absence: the target lists, the squads, the tickets, the crews and
the board are all already written against `aside`, and the third member of it
was added the same way (`unfielded`).

**The SEATS are untouched, and a botless match is one people fill.**
`Roster` never hears about any of this: sixteen still fit, `hasBotSlot` still
answers, `claim` still takes the thinner side, and a person joining still
benches the bot in their slot — a bot that was already set aside, so the bench
is a no-op that costs nothing and needs no exception. What a botless match is,
exactly, is a match whose empty slots stay empty.

**The one place the two questions had to be separated is what goes on the
WIRE.** "How many bots are in the fight" and "how many slots hold a body a
client must pool, draw and be shot by" have always been the same number, and
`Match.start` took it from the simulation precisely so the two could not drift.
They are not the same number here: the simulation fields none and the wire
carries the SEATS, `Match.fieldedSlots` is the one line that says so, and
`HUMANS_PER_TEAM` is the right number for two reasons that agree — it is exactly
the set of slots a botless round can ever hold a body in, and it is the smallest
roster any map fields, so it is inside the pool every client built off its own
map and no rotation can take it out of range.

**A LEAVER is the case that pays for it.** Their slot goes back to a bot that is
set aside, and an aside bot's `deathProgress` is frozen wherever its last death
left it — 0 for one that has never died. A client hides a body at `dead >= 1`,
so a slot sent that way would leave the last frame a leaver was alive in
standing in the street for the rest of the round. `broadcastSnapshot` therefore
STATES the empty slot rather than reading it: a bot that is aside and not alive
goes out as `alive: false, dead: 1`. A CREWED bot is aside and **alive**, and is
deliberately not this — it is a body inside a hull, and `VehicleState.by` is
what stops it being drawn beside one. Measured on a live server: a peer seated
at a real spawn reads `alive: true` while it holds the slot and
`alive: false, dead: 1` on the first snapshot after it closes the socket.

**The lobby is where it is chosen and where it is READ BACK.** The Bots row is
the third picker on that screen, beside the map and the region and under both —
the rows are the sentence the Start match button spends, WHERE then WHAT then
WHO — and that button reads all three back under its word, because a row that named only
the map would be silent about the one choice whose wrong answer is invisible
until the round is standing. It is deliberately NOT remembered across sessions
where the map is: the map is a preference and is what the menu offers you again
afterwards, and this is a parameter of one new match. A player who took bots off
once, six weeks ago, and opens the lobby expecting a fight has no way to see
what is about to happen.

**And `MatchSummary.bots` is what a ROW says**, which is the other half. A
botless match with three people in it lists as `3 / 16` exactly as an ordinary
one does, and the difference between the two is thirteen bodies that will never
arrive — the one fact about a row a player cannot find out by joining and
looking, since an empty street is also what a round between two people looks
like from a spawn. `stateLabel` puts it in the state cell, and it INVERTS that
cell's oldest line on the way: `empty` reads "Bots only" because a match with
nobody in it is a fight already happening and joining it is taking a bot's
place, and of a botless match that is the one flatly false thing on the screen.
It reads "Empty" there instead, and every other label carries `· no bots` after
it.

**There is no way to turn bots on in a running match and there should not be
one.** `Match.withBots` is set by the constructor and moved by nothing, a
rotation included: the roster is how a match fills, and a round that grew
sixteen bodies under the four people playing it would not be the row they
picked.

## A match builds one world, and every guard for it sits behind an await

**`Match` does asynchronous work — building a world — while sockets keep
arriving and rounds keep ending.** That is the one seam in the server where two
things genuinely happen at once, and every rule here exists because a test
written on the near side of an `await` and acted on from the far side is not a
guard: the loop turns in between, and whoever else is waiting runs the same test
against the same unchanged state.

**`ensureRunning` hands every concurrent caller the SAME promise, and must go on
doing so.** It is deliberately not `async`: an async wrapper around the same body
gives each caller a fresh promise over a fresh build, which is the thing it
exists to prevent. Two peers landing in an empty match inside the build — one
lobby row two people click on, or a restart everybody reconnects to — each found
`timer` and `map` null and each went on to build a world and start a loop over
it. The failure is not a match that runs slowly: the second assignment to
`timer` orphans the first interval, so `stop` can never clear it, the match
steps twice per tick for the rest of its life, and the orphan goes on calling
`step` after `retire` has disposed the game — a throw inside a timer callback,
which takes every other match in the process down with it. `starting` is cleared
in a `finally`, so a build that FAILED is retried by the next arrival rather
than remembered as permanently in progress.

**`admit` asks whether its peer is still connected on the far side of the
await.** The socket's `close` handler is wired before the build, so a peer that
drops during one has already been through `drop`, which released its roster slot
and put the bot back — and seating it anyway puts a `SimPlayer` nobody owns into
`players` and into the rewind history, with the bot in that slot benched for the
life of the match. Nothing can ever remove either, because the removal has been
and gone. The peer map is the test, because that map is what `drop` empties and
what everything else in the file reads to mean "still connected".

**What `Match` holds about a slot's occupant is ONE record, and a slot changing
hands replaces it** (`SlotRecord`, `freshSlot`): the kit (weapon, third slot,
pouch), every claim gate (the rifle's bucket, the shell, cupola and ordnance
buckets, the reload announcement's clock) and the last snapshot position the
walk cycle is derived from. It was ten tables keyed by slot, cleared by hand in
`drop` — so a new one `drop` forgot would have carried one person's half-spent
bucket or kit into the next person seated there. Both `admit` and `drop` are now
one assignment, and a new per-slot field is a field on the record.

**`rotating` is what says the world is not the match's to touch**, and it gates
`step` as well as the three client messages that reach into it — `move`, `shot`
and `grenade`. For the length of `rotate`'s rebuild, `SimCore.map` points
at the map of the round that ended (the next one is still loading, and
`startRound` swaps it only once the load is in). That has never crashed, and the
reason is worth naming rather than resting on: `conquest.winner` is still set
from the round that ended, so the step returns before it reaches `battle` — a
safety that holds only while a second flag agrees with the first, and that ends
the day anything resets `winner` earlier. `deploy` is deliberately not gated. It
touches no geometry, it writes an integer a later tick spends, and refusing it
would drop a request the client has no reason to send twice.

**A rotation that throws abandons the match rather than freezing it.** That gate
makes `rotating` load-bearing in both directions, since only a completed
rotation clears it: an unhandled build failure would leave sixteen people in a
round that renders and never advances, and an unhandled rejection out of a
`setTimeout` would take the process. `abandon` closes every socket with a reason
instead, and each client's own reconnect puts it in a fresh match a second
later — which is honest, where a live-looking round that never moves is
indistinguishable from a server gone quiet.

**None of this reproduces against the server as it stands, and that is the
reason to write it down rather than to relax about it.** The only yield between
`admit` and its guards is the collision module's dynamic `import()`, which does
not reliably turn the I/O phase, so neither race fires on the build path today;
both were confirmed by forcing the window open with a temporary await inside
`buildServerWorld` (the build `Match` then awaited; it loads with `loadSimWorld`
now), which produced two worlds and a match running at 120.8 ticks
a second, and a peer seated into a slot its own departure had already released.
**Anything that adds a genuinely asynchronous step to a build — a larger map, a
bake read off disk, a fetch — opens that window for free**, and these rules are
what stop it being rediscovered from the symptoms.

## What a socket may SAY, before any handler reads it

**`decode` is not a validator and the `ClientMessage` type is not a fact.** It
answers "is this JSON with a string `t` on it" and then asserts the result to
the union, so every field a handler reads off a client message is a field a
socket chose — the same thing `cleanName`'s `typeof` guard says about a name,
generalised to the whole protocol. `server/wire.ts` is where that is made true
instead of assumed, and **it is the only thing on the server that turns a frame
into a `ClientMessage`**: both callers — the handshake and `Match`'s per-peer
listener — go through `readClientMessage`, so a handler past it can destructure
a `Vec3` without asking, and a fifth message type added to the protocol owes an
arm in that switch rather than a check in its own handler.

**A missing array was a remote kill switch for the whole process.** `onMove`,
`onShot` and `onGrenade` each destructure a `Vec3` straight off the message, and
destructuring `undefined` THROWS — out of the socket's `message` listener,
through ws's receiver, and out of the process, taking every other match in it
down mid-round. `{"t":"move"}` is thirty bytes and needs nothing but a seat.
Only reachable once alive, which is what kept it hidden: a freshly joined player
is dead and all three handlers return early, so it never fires in ordinary
testing. With `restart: unless-stopped` in front of it the result is not an
outage but a repeatable one — one message every few seconds holds the server
down for as long as somebody cares to.

**A non-numeric field was worse, because nothing refused it.** `pos:
["x","y","z"]` passes the whole of `validate.ts`: every test there is a
comparison and every comparison against `NaN` is false, so speed, bounds, ground
and solid all fall through, no `correct` is sent, and the strings are broadcast
to all sixteen clients. It bypasses the shot origin gate for the same reason —
`Math.hypot(NaN, ...) > MAX_ORIGIN_SLIP` is false — so a client that has
poisoned its own position fires accepted rounds from anywhere on the map.
**`Number.isFinite` and never the global `isFinite`**, which coerces: `"3"` is
finite to the global, which would leave the gate open to exactly the strings it
was built to stop.

**The line is drawn at what can crash or poison arithmetic**, which is why that
file checks numbers and arrays and leaves the strings and the booleans alone.
Those already have doors, and a second opinion beside a rule with one owner is
how the two drift: `cleanName` bounds the name, `weaponSetup` and the `MAPS`
lookup resolve an id against a real table, and `crouching`/`sprinting` are only
ever read as the condition of a ternary, so nothing a socket puts in either
reaches arithmetic at all.

**A malformed message is dropped silently and the peer is not punished.** The
token bucket has already charged for the frame, so a flood of unparseable bytes
costs this thread what a flood of `move` does and is closed out by the same
rule — while a log line per bad message hands any socket an unbounded write to
the server's stdout.

**Under all of it, `server/index.ts` installs an `uncaughtException` and
`unhandledRejection` backstop, and it is not a substitute for a single check
above.** Every throw it catches is a bug with a real fix elsewhere; what it
bounds is the blast radius of the next one, because Node's default is to exit
and since 15.x an unhandled rejection is an uncaught exception — so one bad
frame from one socket, or one rejected promise in one timer, drops every match
in the process. It logs loudly rather than swallowing: a server that survives
these quietly is one where the next bug of this shape is invisible.

## What a socket may spend before it has proved anything

**One core runs every match on the box**, which is the sentence the whole of
this section follows from: a connection that can make this thread work without
limit is not a problem for its own match, it is a problem for all four. So
everything an unproven socket can spend is bounded, and the bounds live where
the socket does — `server/index.ts` for the anonymous half, `Match` for the
seated one. They read as a list of unrelated small rules and they are not: each
one is a different way of asking the same question, which is what this
connection can cost before it has proved it is a player.

**Every socket gets an `error` listener the instant it connects, and this one
is not a bound but a crash.** A `ws` WebSocket is an EventEmitter, so an
`error` with no listener is *thrown* — out of ws's own callback, taking the
process and every match in it. `Match.admit` wires one, but an anonymous socket
never reaches `admit`, so until it joined there was nothing listening: one
malformed frame — `RSV1 must be clear`, six bytes, no handshake needed beyond
the upgrade — killed the server. Confirmed by repro against the old listener
set, and against the current one, which survives it. ws raises that event for
an oversized frame (1009), a malformed one and a reset connection alike, and
`close` follows every one of them, so the listener has nothing to do except
exist.

**`maxPayload` is 4 KB, against ws's default of 100 MB.** The largest message
in this protocol is a `join` carrying a display name and the most frequent is a
movement sample of a couple of hundred bytes, so the default is not a generous
ceiling, it is an invitation: buffer a hundred megabytes and hand it to
`JSON.parse`, from a socket that has not yet said who it is. A name longer than
the frame limit takes the socket rather than being truncated, and that is the
right way round — `cleanName` bounds what a name may *contain*, and a kilobyte
of one is not a name that got away from somebody.

**An anonymous socket is on a ten-second clock.** A client sends `join` from
its own `open` handler, so the honest case is one round trip; what the clock
bounds is the socket that connects and then says nothing, which holds no slot
and no match and is therefore the cheapest thing there is to hold open in bulk.
Nothing else in the process would ever close it. The timer is cleared by the
join and by the close, and a socket that got through the handshake is never
touched by it.

**The handshake listener is removed on the way through, not merely stood
down.** It used to fall through its own `if (!joined)` guard, which meant every
`move` and every `shot` for the life of a connection was decoded twice: once
there to discover it was not a `join`, and once by the handler that acts on it.

**A seated peer has an inbound message allowance, and `onShot`'s rate limit was
never it.** A weapon's rate of fire bounds the rounds a client may fire; it says
nothing about how fast the socket may talk, and `move` had no bound at all —
which is the expensive one, because `onMove` spends a nav-graph lookup and an
obstacle resolve per sample and answers a rejected one with a `correct` message
BACK, so an unbounded inbound rate was an unbounded outbound rate too. The
allowance is a token bucket at `(INPUT_HZ + fastest weapon's fireRate) × 2` a
second with a second's worth of burst, and both halves are DERIVED — a weapon
added at thirty rounds a second must not make everyone carrying it look like a
flooder. It is charged per MESSAGE rather than per kind, because what is being
bounded is the socket: the parse comes first, the type is not known until after
it, and a flood of unparseable bytes costs this thread exactly what a flood of
`move` does. The per-kind gates downstream are about the game and all still
apply.

**Over-budget drops the message; five seconds of over-budget drops the peer.**
The ordinary cause of a burst is a connection that bunched rather than a client
misbehaving, and a laggy player who loses a movement sample loses nothing the
next one does not correct — so debt is allowed to accumulate rather than being
clamped at zero, which is what makes "over for a moment" and "over for five
seconds" different states instead of the same one. A peer that reaches the debt
limit is told why, closed, and `drop`ped by hand rather than left to its own
`close` — that arrives a turn later, and until it does every buffered message
comes back through the same door and is refused and logged again.

**The per-address cap counts sockets, defaults to 16, and keys on what a
trusted proxy says.** A forwarded header (`x-real-ip`, then the first
`x-forwarded-for` entry) is read only when the socket's own peer is loopback or
a private address — which is every deployment described here, since the shipped
compose file puts nginx and this process on one bridge network and an edge proxy
reaches it over 127.0.0.1. A socket arriving from a *public* address is a
browser talking to this port directly, and a browser's own claim about where it
is is worth nothing. `TRUST_PROXY=1`/`0` forces the question for a proxy that
is not on this machine. **The cap is the one bound here that can be turned into
a bug by a misconfiguration**: behind a proxy that forwards no client address
at all, every player is one key and the seventeenth is refused — so both
headers are set in `docker/default.conf.template` off an address that survived
TWO proxies (see the edge-proxy block at the bottom of this document, which is
the half that is easy to get wrong), the refusal names the address it counted,
and `MAX_SOCKETS_PER_IP=0` turns it off outright.

**Counts from the environment go through `envCount`.** `Number(process.env.X ??
4)` reads `MAX_MATCHES=four` as `NaN`, and every comparison against `NaN` is
false — so a typo in a compose file does not fall back to the default, it
deletes the cap and leaves a server that builds matches until it runs out of
memory. A bound a typo can delete is not a bound.

### The pong deadline, which is the one thing here that is not about spending

**Every open socket is pinged every fifteen seconds and terminated on the sweep
after the one it did not answer**, so a connection has between one and two
intervals to prove it is still there. Everything else in this section bounds
what a socket may *cost*; this is the only thing that notices a socket that has
stopped existing without saying so.

**Nothing else ever would.** A slot is released by `Match.drop`, which runs off
the socket's `close` or `error`, and both of those need the far end or the
kernel to speak. A laptop lid, a phone leaving wifi, a NAT that dropped the
mapping: none of them says anything at all, and what eventually notices is TCP
keepalive, which Node leaves at the OS default — **two hours** on Linux before
the first probe. Until then that peer's roster slot is held, the bot that would
have backfilled it stays benched (so its team plays the round with a statue in
it), `SimCore` keeps a `SimPlayer` nobody owns in the rewind history, and
the socket counts against `MAX_SOCKETS_PER_IP` for the very address the player
is reconnecting from. `IDLE_DISPOSE_MS` does not help: the match is not idle,
it has a peer in it as far as anything there can tell.

**It is one timer for the process, and deliberately not split the way the
bounds above are.** Those live half in `server/index.ts` and half in `Match`
because an anonymous socket and a seated one can spend different things; a dead
connection is the same dead connection either side of the handshake, and
`wss.clients` is the only place that holds every socket in the process. What
terminating one releases *is* split, and needs no new code on either side: the
roster slot goes back through `Match.drop`, already wired to `close`, and the
per-address quota through the `close` handler that charged it.
**`terminate`, not `close`** — `close` opens a handshake with a far end that has
just proved it is not answering, and ws would hold the socket for its own
thirty-second closing timeout before destroying it anyway.

**The client owes nothing, and could not help if it wanted to.** Browser
JavaScript cannot send a ping frame or write a pong; the browser answers below
the page, which is what makes this the one liveness mechanism that needed
neither a protocol version nor a line in `src/net/`.

**What the deadline actually measures is whether the far end is still READING
its socket**, and that is worth knowing exactly, because the obvious guess —
"a pong comes from the network stack, so anything short of an unplugged cable
answers it" — is only half true. Measured against headless Chromium, with a
bare ws server pinging every three seconds and the page's main thread blocked
solid for twenty:

| the page's socket | pongs during the block |
| --- | --- |
| quiet (no data frames) | every one, on time |
| fed 20 messages a second | on time until ~17 s in, then none until the block ended |

So Chromium does answer from its network service — but only while the renderer
is draining the pipe. A page that has stopped consuming back-pressures the
read, the ping is never taken off the wire, and nothing answers it. A match
socket carries twenty snapshots a second, so "stopped consuming" arrives within
seconds of the page stalling: a real client blocked for thirty-five seconds
against this server was dropped, and a client left alone rode out four sweeps
untouched.

That is the right question rather than a compromise on it. A client that is not
reading snapshots is not drawing the round, whoever is at fault; a client that
is merely paused, hidden or unfocused keeps reading, because `Game` steps the
netplay frame under every lid (see "Pausing" in `CLAUDE.md`) and even a client
that did not would still drain its socket. Fifteen seconds is picked against
that: it is far past any hitch a page recovers from and far short of the two
hours the alternative costs.

### The silence timer, which is the pong deadline's other half

**The deadline frees the SERVER of a client that went quiet; nothing freed the
CLIENT of a server that did** — until `Connection`'s silence timer
(`CONFIG.net.silenceTimeout`, 20 s). A socket can stay open with nothing coming
through it: a network that died without a goodbye (the phone handover and the
laptop lid above, seen from the other end), or a server whose loop has wedged,
which nginx's hour-long `proxy_read_timeout` holds open on the page's side. The
page is shown no ping, so the one thing it can watch is whether anything
ARRIVES. Before it, the player's world froze, their shots went nowhere and
Deploy did nothing, with no message and no reconnect.

**One flat number, above the longest silence a HEALTHY server keeps**, because
`Connection` does not know what phase a round is in: snapshots arrive twenty
times a second, but the round-over card is 8 s of none (`ROUND_OVER_MS`) and a
world build is one synchronous job the server sends nothing through — 0.15 to
0.75 s on the Windows box (`npm run simulate`'s "world built"). So about nine
seconds is the longest a healthy server is quiet, and twenty leaves a slower
server CPU twice that. It is measured from the DIAL, so a retry against a
wedged server whose upgrade nobody answers is let go too, and a look that
arrives late — this page's own long build, a throttled tab — restarts the wait
rather than judging it, as `LocalMatch`'s watchdog does.

**Silence is answered exactly as a close is**: the attempt is let go BEFORE it
is closed (a socket over a dead network may take its time raising `close`, and
the handler then finds an attempt already replaced) and `retry` takes over —
the same backoff, the same `reconnectMax`, the same pinned rejoin. **Only a
`watched` transport**, which is a socket: a local match's port goes silent by
design while its owner holds the clock, and its host has a watchdog of its own.
Measured headless on the Windows box through a proxy that stops forwarding with
both sockets left open: the page let go at 21 s, was welcomed back into the
same match a second later, and the black-holed socket was still not closed —
which is why the let-go comes first. An offline match held for 30 s ran
no timer at all.

## What is not built yet

Stated so nobody assumes otherwise:

- **Choosing your name.** It is `?name=` and a default, because the menu has no
  text entry anywhere in it: a focused input has to be kept from feeding the
  game's own key handling, and neither that nor a pad path exists. `Game.playerName`
  is where it lands.
- **A muzzle flash on somebody else's weapon.** The `fire` event is enough to
  hear a shot and to light the minimap with it, and `EntityState.fired` is
  still the unspent field a remote flash would ride — but a flash is a light
  and a pose on a rig that is drawn `interpDelay` behind the event, so it is a
  question about which clock it belongs on rather than about the wire.
- **Reconnect into your own slot.** A dropped player rejoins as a new peer and
  takes whatever slot is free — on either team, and into a body that is dead
  until it asks, which is why the deploy screen goes back up on a re-seat. The
  match keeps its world for a minute, so the round survives; the seat is not
  reserved, and neither is the position you were standing in.
- **A kill ASSIST.** The board pays the body that landed the last round and
  nothing to whoever put the first eighty damage into it, which is the one part
  of Battlefield's scoring the score system deliberately left out. It is not a
  wire question: `Hittable.takeDamage` takes an amount and an origin and never
  the shooter, so crediting an assist means threading an attacker through the
  hottest path in the game and keeping a per-victim damage ledger that a respawn
  has to clear. Worth doing, and worth doing as its own change.
- **Moving a player between regions, or matching them across regions.** A region
  is chosen before the socket opens and holds for the round: there is no "your
  friends are in US East, come over", no cross-region party, and nothing that
  looks at the two lists together and suggests one. The lobby shows both and the
  player decides.
- **Two match server processes behind ONE hostname.** Regions did not make this
  work and were the way around it — see "Regions" above. Matches live in memory,
  so two replicas behind one proxy put players who joined "the same" match into
  two different worlds, and each would serve its own half of `/matches` as
  though it were all of them. The fix for THAT is a central registry; the fix
  for capacity is another region, or a bigger `MAX_MATCHES` on a bigger box.

## Deploying it

`docker compose up --build` is the whole of it on a development machine: `web`
is nginx serving `dist/` and `match-server` is this process, deliberately
unpublished so the only route in is the proxy. On a server,
`docker-compose.prod.yml` is the same two services from the images CI pushes —
`ghcr.io/greywatch-game/greywatch` and `ghcr.io/greywatch-game/greywatch-server`,
**two images from one Dockerfile, and the workflow needs `target:` on each**;
without it Docker builds the last stage in the file, which is `web`, and the
server image silently never exists.

**The registry is GHCR, which is why the workflow holds no credential**:
`GITHUB_TOKEN` and `packages: write` are the whole of the push, so there is
nothing to rotate and nothing to leak. The price is paid once, by hand, and it is
the thing most likely to make a first deploy fail: **a GHCR package is created
PRIVATE even from a public repository**, so until each of the two is set Public
in its own package settings, `docker compose -f docker-compose.prod.yml pull`
answers `denied` — which reads like a misspelt image name rather than a
permission, and which fails on every region box as well, since each one pulls
both images for itself. Kept private on purpose, the alternative is a
`read:packages` token and a `docker login ghcr.io` on every box, forever.

**Both `/ws` and `/matches` need a `location` block** — anything nginx does not
name falls through to the static root and comes back as a 404, and that failure
is a nasty one because the lobby works perfectly against `npm run server` on a
dev machine, where the client reaches the match server directly and nginx is not
in the picture at all.

### A second region is the same deployment, again, with a name of its own

**There is no separate "region build" and no region-aware server.** A region is
this same pair of containers on a box in that region, behind a hostname that
resolves there. Nothing in `server/` knows which region it is — it does not need
to, because a client picks a hostname and everything past that is one server
talking to the clients that chose it.

1. **Bring the stack up on the new box**, exactly as above. `MATCH_SERVER` and
   `MAX_MATCHES` are per-box settings; give a smaller box a smaller cap.
2. **Point a hostname at it and terminate TLS** — `us-east-1.example.com` — with
   the same `/ws` Upgrade forwarding the main domain needs. Everything under
   "the edge proxy" applies to every region host, because for the players who
   pick it, it *is* the edge.
3. **Add it to the `regions.json` on the box that serves the page**, with `host`
   set to that authority and no scheme:
   ```json
   {
     "regions": [
       { "id": "us-west-1", "name": "US West", "host": "us-west-1.example.com" },
       { "id": "us-east-1", "name": "US East", "host": "us-east-1.example.com" }
     ]
   }
   ```
   That file is `public/regions.json` in the tree and it is baked into the `web`
   image, which is why `docker-compose.prod.yml` **bind-mounts a copy from beside
   itself** over the built one: without the mount there is no box copy to edit,
   and an edit made inside the container dies on the next `pull && up -d`.
   **Create the file before the first `up`** — a bind mount whose source is
   missing makes Docker create a *directory* at that path, which is the one
   reliable way to make this URL fail. With the mount there, no rebuild: it is
   `no-cache` in nginx and network-only in the service worker, so an edit is live
   on the next page load. **Edit it, do not delete it** — it is in the precache
   manifest, and `cache.addAll` fails whole if any precached URL 404s, which
   would leave the worker unable to install at all.
4. **Serve the game from ONE of them.** It is static; the region hosts answer
   `/ws` and `/matches` and nothing about a region has to be the origin the page
   came from. A region that also serves the bundle (which the `web` container
   does anyway) is fine and costs nothing — the worked layout at the end of this
   section is exactly that. What the origin's hostname must not resolve to is
   more than one box, and that is what the layout is mostly about.

**The `/matches` response carries two headers a region depends on**, both from
`server/index.ts`, and an edge proxy that strips response headers will break the
lobby in two different ways: `access-control-allow-origin: *` (without it the
fetch is refused outright, and every region but the one serving the page reads as
unreachable) and `timing-allow-origin: *` (without it the fetch works but its
ping is inflated by a whole connection setup, which is worse — it is wrong rather
than absent).

**A region that goes down needs nothing done to it.** The lobby renders it as a
row that says so, the other regions are unaffected, and a player whose remembered
pick is the dead one is put back on it when it returns. Taking it out of
`regions.json` is for when it is going to stay down.

**The upstream must be reached through a VARIABLE, and this is not a style
choice.** A literal `proxy_pass http://match-server:8080` is resolved when nginx
loads its config, so a `web` container with no match server beside it does not
serve a 502 — it exits, with `host not found in upstream "match-server"`, and
takes the single-player game down with it. That is the deployment this repo had
for most of its life and the one every reader assumes still works. Through
`set $match_server "${MATCH_SERVER}"` the lookup moves to request time, which
is also what makes the address a deploy-time setting; a named upstream then
needs a `resolver`, and `docker/14-resolvers.envsh` is what fills one in with a
fallback so that no DNS is still not a config error.

**The edge proxy in front of the domain needs to know about the WebSocket.** A
site that has only ever served files has never had to forward an Upgrade, and
the symptom when it does not is a socket that opens and closes immediately with
nothing worth reading in it. For nginx:

```nginx
location /ws {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    # Which client this is. See below: this is the FIRST of two hops that has
    # to say so, and it is the one the other cannot work out for itself.
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 1h;
}
```

Caddy needs nothing said: `reverse_proxy 127.0.0.1:8080` carries WebSockets on
its own, and sets `X-Forwarded-For` without being asked. Measured on 2.11: a
browser that sends its own `X-Forwarded-For` has it REPLACED rather than
appended to, because the peer is not in `trusted_proxies`, so what arrives is
Caddy's own observation and not a value anyone chose. (A CDN in front of Caddy
is where `servers { trusted_proxies }` goes; nothing downstream of Caddy can
work that out.)

**What neither form gets for free is the SECOND hop, and it is the one that
eats the header.** The edge proxy forwards to the `web` container's published
port on the host's loopback, and Docker rewrites the source of that connection —
so inside that container `$remote_addr` is the bridge gateway for every player
on the box, and the `proxy_set_header X-Real-IP $remote_addr` on its way to the
match server would overwrite the edge's word with the gateway's. Measured
through the real chain, an edge that forwarded `203.0.113.9` reached the server
as `x-real-ip: 172.20.0.1` — a correctly configured edge proxy and a match
server that counts every player as one person. `docker/default.conf.template`
closes it with `real_ip_header X-Forwarded-For` over the private ranges, which
moves the forwarded address into `$remote_addr` itself; the two `proxy_pass`
blocks then send the browser's address without knowing anything changed, and
the access log stops naming the gateway too. **An edge proxy that sets only
`X-Real-IP` is therefore not enough** — that header is overwritten downstream,
and `X-Forwarded-For` is what the container reads.

**Capacity is one core per process, and it is not the constraint people expect.**
Measured on one container: four concurrent matches — sixty-four bodies, sixteen
of them under a nav graph and a think budget each — cost 13–25% of a core and
278 MB together; one match costs ~9% and 154 MB. `MAX_MATCHES` is what bounds
it, and the interesting limit is memory per match rather than CPU per tick.

In DEV the two are on different origins, which is what `?server=ws://host:port/ws`
is for and why `/matches` answers with `access-control-allow-origin: *`. The
list is public and read-only — it is the same information anyone gets by
connecting — so there is nothing there for an origin check to protect.

**A deploy that moves `PROTOCOL_VERSION` breaks returning players for exactly
one launch, and that is the service worker rather than a bug.** Caching is
cache-first, so a player who already has the app runs the PREVIOUS build once
while the new one installs behind them — against a server that has already
moved. They are refused at the handshake with the server's own words (`protocol
2 but this server speaks 3`), the lobby puts the reason on screen, and a reload
fixes it. Worth knowing before bumping the constant for something cosmetic;
worth saying out loud when you bump it for something real.

**The service worker will eat the lobby if it is let to.** In a deployed build
`/matches` is same-origin, `sw.js` is cache-first over everything same-origin,
and the Cache API ignores `no-store` on both the request and the response — so
the list is served from cache forever after the first fetch. `sw.js` exempts
`/matches` and `/health` by path. It reproduces on the live site only: there is
no worker in dev and none on a first load.

### Two boxes, one origin: the worked layout

**Every box runs BOTH containers, and which one serves the page is a DNS fact
rather than a different deployment.** `web` is not just the bundle — it is the
nginx that proxies `/ws` and `/matches` to the match server beside it, which is
published nowhere else — so a box that only hosts a region needs it exactly as
much as the box the page comes from. Two boxes, one in Oregon and one in
Virginia:

```
greywatch.example.com            → Oregon     the page, and regions.json
us-west-1.greywatch.example.com  → Oregon     same box, same two containers
us-east-1.greywatch.example.com  → Virginia
```

Oregon answers to two names and does double duty; Virginia serves a copy of the
bundle that nobody loads. That copy is not waste, it is the failover: if Oregon
goes down the origin's name moves to Virginia and the page is back, no image to
and nothing to rebuild. Which is the reason to mount `regions.json` on **both**
boxes even though only the origin one is ever asked for it — a failover should
not also be a hunt for what that file said.

**Point the origin hostname at ONE box, not at both.** Round-robin across the
two is the arrangement that suggests itself, and it costs three things that a
single origin simply does not have:

- **The fallback becomes the forbidden arrangement.** `loadRegions` answers
  every failure — a missing file, a half-edited one, a proxy that 200s the wrong
  thing — with `originRegion()`, which is this page's own origin for BOTH urls.
  Behind a round-robin origin that is two match servers behind one hostname: the
  lobby lists one box's matches and the join lands on the other's. It is the one
  case where a `regions.json` mistake gets *worse* instead of degrading.
- **Build skew during a rolling deploy.** A client can take `index.html` from one
  box and then ask the other for an `/assets/<hash>.js` it has not got yet. On a
  content-hashed URL that is a 404, so it fails `cache.addAll` too and the worker
  cannot install. It heals on the next load and it is still an evening.
- **ACME on a name with two A records.** An HTTP-01 challenge is validated
  against whichever address the CA picks, so a renewal driven from one box fails
  when the CA reaches the other. DNS-01 is the way around it; one origin is the
  way around needing DNS-01.

**Make the origin a CNAME to the region host it lives on** —
`greywatch.example.com CNAME us-west-1.greywatch.example.com`. Both names are
then one certificate on one box, moving the page to the other box later is a
one-line DNS change, and the `originRegion()` fallback lands on a single process
BY CONSTRUCTION rather than by nobody having exercised it.

**What one origin costs is that the page has one box under it, and it is worth
being exact about how much that is.** Round-robin only fails over when a box is
properly dead — browsers do retry the other address on a refused connection, but
a box answering slowly, or with 502s, keeps getting picked — so what is traded
away is partial and unreliable failover, in exchange for a DNS flip. And a
returning player with the app installed does not touch the origin to launch at
all: the precache is cache-first and a navigation is answered from the shell, so
the origin is what an UPDATE needs rather than what a launch needs.

**Which box serves the page does not distort the lobby.** The ping is
`responseStart - requestStart` and excludes the DNS, TCP and TLS a first request
pays for (see "The ping is the list fetch"), so a player far from the origin
still reads both regions honestly — being far from the origin costs them one
bundle download per build and nothing at all on the screen built for comparing
servers. Two hostnames on one address under one certificate will have their
HTTP/2 connections coalesced by the browser, and that is fine for the same
reason: the reading starts after the connection either way.

**A release that moves `PROTOCOL_VERSION` wants both match servers moved first,
or in the same breath.** With one origin the new bundle is live the moment that
box's `web` container updates, and a client holding it is refused by any region
still speaking the old number — including the one on the very box that served
it. The refusal is legible and a reload fixes it once the servers are level (see
above), but the width of that window should be something somebody chose.
