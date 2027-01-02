# SQUAD_PLAN.md — you are in a squad, and you can come back in on it

Stage one of putting the player in a squad: **three named squadmates you can
find, and spawn on.** Six steps, each landable and playable alone.
`CLAUDE.md` and the companions under `docs/` stay the contract; a step that
changes one rewrites it in the same commit.

> **LANDED 2027-01-01, merged to develop as `addd4956`. This is a record, not a plan.**
> All six steps are built and the user has played them: S6's rule stands as built.
> The contracts are `docs/multiplayer.md`, `docs/ui.md`, `docs/states.md` and
> `docs/bots.md`. Still owed: a look at the deploy screen on a phone. Orders, under
> "What comes after", are `squad-orders.md` beside this. Where a step was built differently it says so.
> Written 2027-01-01 from reading the code, not from measuring it.
> The user decided the three rows marked **DECIDED** below the same day.

**In this stage:** a world that keeps going behind the deploy screen, squad
membership, names and markers, spawning on a squadmate for people and bots.
**Not in this stage:** giving orders, squadmates following you, reviving, squad
score. "What comes after" says why orders wait.

---

## What is already there

- **Squads are four bodies, cut by slot.** `BattleSystem.buildPool` sets
  `bot.squad = floor(i / CONFIG.bots.squadSize)`, `i` being the place in the
  team's block. 8 a side is two squads, 24 is six.
- **You already sit in one and nothing says so.** A person benches the bot in
  their slot, and a slot index IS a bot index, so the other three slots of that
  four are your squad. Offline you hold slot 0. In a server's match seats fill
  from the lowest slot, so people on one side land in one squad with no new code.
- **Your squad's orders ignore you.** `updateSquads` plans from the centroid of
  the living BOTS in the squad. This stage leaves that alone.
- **A spawn is asked for and never decided by the page.** `DeployMessage.spawn`
  is an index into the map's spawns, `Match.onDeploy` submits it, and
  `SimCore.spawnPointFor` resolves it. `deployPerson` is the one door.
- **`SpawnGround` already finds hidden ground round a flag**, and falls back to
  the safest spot when all of it is watched. A squadmate needs the same question
  asked about a place that moves.
- **Offline the deploy screen HOLDS the world**, and that is wired in on both
  sides. `tick`'s deploy arm never reaches `LocalOwner.step`, the one place the
  match is advanced. So the respawn clock is the page's (`hostHoldsRespawn`), a
  deploy is honoured at submit, and `Match.onDeploy` flushes its answer at once
  because no step is coming to send it.
- **The core already hears every near miss** (`combat.onNearMiss`) and every blow,
  for bots and people, with no extra rays.
- **The page has most of the facts it needs**: each body's position and `alive` from the
  snapshot, and who is in a hull from `VehicleState.by` and `by2`.

---

## Decisions

| question | answer | why |
| --- | --- | --- |
| A squadmate under fire? | **No spawn. DECIDED** | |
| Do bots spawn on squadmates? | **Yes, on bots and on people. DECIDED** | Both sides get it, so it tilts neither |
| The world behind the deploy screen, offline? | **Keeps going. DECIDED** | One client model. It is also what makes the first row fair: a mate under fire can get clear while you watch |
| What counts as "under fire"? | **Hit, or a round passed close, in the last 4 s** | Both are facts the core already has. Firing at somebody does not count, and neither does merely being seen |
| The FIRST deploy of a round? | **The world runs there too**, as it does in a server's match | The bots set off while you choose. One rule, not two |
| A pause over the deploy screen? | **Still holds the world** | A pause is a pause |
| A squadmate in a vehicle? | **No** | The ground beside a moving hull is no place to put a body |
| Markers through walls? | **Squad only** | Finding your squad is the point. Enemies never get one |
| A squad colour? | **No, a SHAPE** | On the maps colour means ownership (`docs/ui.md`) |

---

## S1 — The world keeps going behind the deploy screen

Worth having alone, and it changes no fight.

- `Game.updateRoundBehind` returns at once in the page's own match today. It now
  steps that match (`LocalOwner.step`) and then draws the same frame a server's
  round gets there, under the deploy screen and under the kit or settings screen
  raised over it. The question becomes `worldHeld` and not who hosts the round:
  `paused` and the dev viewer go on holding, over the deploy screen included.
- **The respawn clock goes back to the core and `hostHoldsRespawn` is deleted**,
  with the owned flush in `onDeploy`. Both exist only because the world was held.
  Leaving them would let an owner deploy ahead of a clock that now runs, and keep
  a second trigger on the one spawn door for no reason.
- The page's `respawnT` becomes what it is in a server's match: a countdown on the
  card. It runs under the kit screen too, and stops under a pause.
- Look for what assumed stillness: a round that ENDS while the screen is up, a
  rocket or a fire in the air as it opens, hull engines and ambience (pushed as
  silent for a fleet nobody stepped), and the profiler's step timing, which is
  dropped for a held frame.
- It now costs a simulation step on frames that had none, while the deploy map
  redraws every frame. A server's match pays the drawing already, never the step.
  **Take a phone reading.**

**As built:** scripts that photograph or read a map from the deploy screen relied
on it being still, and now ask for that (`holdDeploy`, `scripts/browser.mjs`).
`plans/sim-ref`'s banks were stale before this step (every map, and 9 `corecheck`
lines), so it was graded against its parent's own event lists instead, which
matched on all eight maps. S6 retakes the banks. Contracts
owed: `docs/states.md`, `docs/game.md`, `docs/multiplayer.md`, `CLAUDE.md`'s line
that the deploy screen holds the world.

**Done when:** bots fight, tickets fall and flags turn behind the offline deploy
screen; a pause there stops all of it, the countdown included; a round can end
there cleanly; and every `simulate` and bench hash is unmoved.

## S2 — One rule for who is in a squad, and one for what a body is called

Nothing a player can see.

- A small module in `src/entities/` (`squads.ts`): `squadOf(slot, blockWidth)`
  and `sameSquad(a, b, blockWidth)`, off `CONFIG.bots.squadSize`. Pure, so the
  core, `server/` and the page share it. `buildPool` uses it.
- **The block width is the trap.** It is the map's roster offline and the ceiling
  (24) in a server's match. The page takes it from `Welcome.blockWidth`, which
  `NetRoster` holds privately today; the core takes it from its pool.
- Pull the naming out of `Game.scoreRows`, so the board, the markers and the
  deploy screen cannot name one body three ways. It must keep naming by place on
  the BOARD and not by slot, for the reason in that method's header.

**Done when:** typecheck and `corecheck` pass and every fight hash is unmoved.

## S3 — The core can put a person down beside a squadmate

The rule, with no screen for it yet.

- **Under fire** is a clock per roster slot, in simulation time, held by the core
  for bots and people alike and cleared on a spawn and a new round. Two things set
  it: a blow from an enemy (a round, a blast, a burn) and `onNearMiss`. The window
  is a tunable in `CONFIG.conquest`. It reads the fight and never feeds back into
  it here: not into `BotMemory`, where it would become a search.
- **One question, `canSpawnOn(asker, mate)`**, which people and bots both go
  through: fielded, same squad, not the asker, alive, on foot, not under fire.
- **The ground:** `SpawnGround.pickNear(at, team, rand)`, on the rules flags use:
  standable, dry, clear of colliders, outside every ring, uncrowded, unseen.
  - **With no unseen spot it answers null**, where a flag settles for the safest.
    A mate standing in an enemy's view is refused in effect, which is the same
    intent as the rule above.
  - What is new is WALKABLE FROM. Flags have a flow field and a moving body does
    not, so it is a short flood over the nav graph's links from the mate's
    surface, bounded by radius, and owes `NavGrid` one query. A spot merely near
    as the crow flies may be through a wall or a floor up. Start at 15 m.
- **Wire, asking:** `DeployMessage.mate?: number`, a roster slot, sent with
  `spawn: -1` so an older server picks for the player. `server/wire.ts` checks its
  shape, and the core judges it when it is SPENT.
- **Wire, telling:** `EntityState.pinned?: true` while that clock runs, so the
  screen can say so before the player asks. Both fields are additive: no
  `PROTOCOL_VERSION` bump. It goes to everybody, as every position already does.
- **A claim that fails at the last moment falls through to the ordinary pick**, as
  a lost flag does. Nobody is refused a respawn.

**Checks added to `corecheck`, through both doors:** a mate is honoured; wrong
team, wrong squad, self, dead, in a hull, out of range and under fire each fall
through and still spawn; a near miss alone is enough; the mate is good again when
the window ends; the spot is outside every ring and walkable to the mate.

**Done when:** those pass and every fight hash is unmoved, the spawn stream being
drawn from only for a request that names a mate.

## S4 — The deploy screen offers them

- The list is `SpawnPointDef[]` today. It becomes a union of a spawn and a
  squadmate, and **the cursor still holds by IDENTITY**.
- **A living mate who cannot be used stays in the list, dimmed, saying why**:
  "Under fire" or "In a vehicle". Dropping the row would throw the cursor to the
  home base every time a round went past them. Deploy waits while the cursor is on
  one. A DEAD mate leaves the list, as a lost flag does.
- **A mate with no hidden ground is not known to the page, and it is common enough
  to owe it.** `corecheck` stands a mate round a flag with three or four enemies
  about: 7% of asks on Greyfen and 37% on Coldharbour are refused for it. So the
  screen needs that answer before the ask, not by asking: the core tells each
  person which of their three squadmates have ground, on a slow timer and only
  while that person is dead. Say "No cover near them".
- Order: home, squad, flags. Every map has five flags, so the list grows from six
  rows at most to nine. **That is the layout risk on a phone.**
- On the map a mate is a distinct shape and moves. The Deploy button stays the one
  pointer confirm.

**Built differently in three places.** The squad is a row of its own under the
plates and outside their scroller, so the order is home, flags, squad and no number
of flags hides it. A DEAD mate keeps the tile and says "Down", because a tile that
left would move the others under the cursor every few seconds. And all of a mate's
states arrive in one message (`SquadMessage`), not only the hidden ground.

Use the `ui-screen` skill. **Done when:** photographed at every viewport with nine
rows, driven by mouse, pad and touch, and a mate has been watched going under fire,
coming clear and dying under the cursor, in both kinds of round.

## S5 — You can find them in the field

- **A marker over each mate**: name and distance, projected as `pushGunMarker`
  projects, its behind-the-camera test included. Three elements built once and
  written only when they change.
- **The middle of the screen stays empty.** A marker fades out near the centre and
  is gone while aiming down a sight, so it can never cover a target or read as an
  aim. This is the rule in this stage most easily broken.
- **A squad strip** in the HUD: three names, each alive, under fire, down or in a
  vehicle. Sized off `--hud-u`. Every list that hides the chrome (`#hud.deploying`,
  the kit, settings and lobby rules, the portrait trim) owes it a look.
- **The minimap** draws mates in the S4 shape, and **the scoreboard** marks their
  rows. All of it is read off the wire, so both kinds of round get the same.

**Done when:** typecheck and build pass, it is photographed in a round on a desktop
and a phone viewport, and no marker is drawn inside the aimed picture.

## S6 — Bots spawn on their squad too

Last, and a commit of its own, because **it is the one step that changes the
fight**: every banked hash moves, and its parent must be a tree where none did.

- `SimCore.spawnPointFor` for a bot tries its squad first, through S3's
  `canSpawnOn` and `pickNear`. People count, so **bots will come back on you.**
- **When it prefers a mate is the design question.** Start with: only when the mate
  is nearer the squad's objective than the flag it would have been given, and take
  the nearest such mate. Otherwise the flag, as now.
- Keep `spawnJitter`, and let `crowded` space arrivals out, so that a squad does
  not come back as a clump on one man.
- **Measure before and after with `simulate`, 90 or more rounds a map**; smaller
  batches have swung several points on identical rules. Read the winner's share,
  round length, captures, and how much of each side spawns on mates.
- What would be wrong: a squad that can never be cleared off a flag, or rounds that
  end much sooner. Levers in order: a longer window, a wait between spawns on one
  mate, then no spawning on a mate inside an enemy-held ring.
- Re-bank `plans/sim-ref`, the bench hashes included.

**As built:** the rule as first written here, with no lever on it. 960 rounds each
side of it (`docs/bots.md`, "Squads and objectives"): flags change hands about twice
as often, rounds last about as long and finish closer, and a squad's stay on an enemy
flag is no longer than it was. Nearer is measured by the walk, not the straight line.

**Done when:** the numbers are in `docs/bots.md`, the banks are retaken, and the
user has played it.

Contracts owed besides S1's: `docs/multiplayer.md` (S3), `docs/ui.md` (S4, S5),
`docs/bots.md` (S2, S6), `FILES.md` for the new module, `CLAUDE.md`'s spawn lines.

---

## Risks

- **Flags may become harder to clear**, now for both sides. S6's measurements and
  levers are for this. Bot rounds cannot say how it FEELS, so it also needs playing.
- **Your squad may be nowhere useful.** Its orders ignore you, so on Sarab it can
  be across the map. S5 makes that visible. If it is common, it is the argument
  for stage two and not a reason to patch this one.
- **You take the squad's launcher.** A squad's FIRST body carries it, and offline
  that is the slot you sit in, so on vehicle maps your squad has no bot with a
  rocket. True today. If it is to move, S6 is the step to do it beside, the banks
  being retaken there anyway.

## What comes after

**Stage two is orders**: one context button for attack, defend or enemy there,
and a squad that acts on it. It waits because it changes where bots GO, which
should not be tuned in the same breath as where they come back. S2's membership rule and S5's markers
are what it will stand on.
