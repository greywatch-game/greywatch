# SQUAD_ORDERS_PLAN.md — your squad has a leader, and the leader picks its flag

Stage two of the squad work. Stage one (`plans/done/squad.md`) gave you three named
squadmates you can find and spawn on. This gives the squad a **leader**, who sets
its **objective**, and a squad that goes there.

Two phases. **Phase 1** makes one person the leader automatically and lets them
give orders. **Phase 2** adds the squad screen, where the lead is handed over.
Each step can land and be played alone. `CLAUDE.md` and the companions under
`docs/` stay the contract; a step that changes one rewrites it in the same commit.

> **LANDED 2027-01-01, merged to develop as `e242ab9b`. This is a record, not a plan.**
> Both phases are built and the user has played them. O4's look-to-choose was hard to
> use, nothing in the field marking a flag, so the order button brings up a WHEEL of the
> flags instead (`docs/ui.md`), played too. The contracts are `docs/bots.md`,
> `docs/multiplayer.md`, `docs/ui.md` and `docs/states.md`. "What comes after" is not started.
> Written 2027-01-01 from reading the code, not from measuring it.
> Rows marked **DECIDED** are the user's. The rest are proposals.

**Not in this plan:** an "enemy there" call, squadmates following you about,
moving between squads, score for following orders. See "What comes after".

---

## What is already there

- **Every squad already has an objective: one flag.** `BattleSystem.updateSquads`
  re-plans both sides twice a second through `ConquestSystem.planSquads`, and
  `applyOrder` copies the answer onto each bot when it thinks. Nobody is told.
- **Attack and defend are one order.** A squad goes to the same flag either way, and
  `defend` is only whether its side owns it. So an order is a FLAG and nothing else.
- **Bots can only be sent to a flag.** There is one precomputed flow field per
  objective and bots never run their own pathfinding. "Go to that house" is not a
  small addition.
- **The planner does not count people.** It measures from the middle of the squad's
  living bots, so a squad can work the far side of Sarab from you.
- **Much already follows a squad's flag:** where its bots come back in (`spawnBotAt`)
  and where a tank goes with one of them in it (`VehicleCrew`).
- **`simulate` and the benchmark seat nobody.** If only a PERSON can change an
  order, every banked fight hash must stay where it is. That is this plan's best
  check, and it holds for every step.

---

## Decisions

| question | answer | why |
| --- | --- | --- |
| Does a squad have a leader who sets the objective? | **Yes. DECIDED** | |
| A screen to assign a new leader? | **Yes, in phase 2. DECIDED** | |
| Who leads to begin with? | **DECIDED.** The person who has been in the squad longest. With no person in it, nobody: the planner picks, as now | Offline that is always you |
| The leader leaves? | The next longest-seated person. With none, the planner | A squad is never stuck |
| The leader dies? | They keep the lead and the order stands | Deaths are too frequent to pass it each time |
| Who may hand over the lead? | **Only the leader, to any squadmate. DECIDED** | Otherwise it can be taken from you mid-fight |
| May a bot be made leader? | **Yes. DECIDED.** It means "let the squad choose", and any person in the squad may then take the lead | Without it the squad screen has nothing to assign offline |
| How long does an ATTACK order last? | **DECIDED.** Until the flag is ours and has been quiet for 30 s. Then the planner resumes | Otherwise a forgotten order parks three bots on a flag all round |
| How long does a DEFEND order last? | **DECIDED.** Until it is changed or cancelled, the flag being lost included: they go and take it back | You asked for that flag to be held |
| Do people have to obey? | No. They are shown the objective | |
| Do orders survive a new round? | No. The lead does, in a server's match | The flags are different |

---

# Phase 1 — A leader who can give orders

## O1 — The core knows who leads, and obeys them

The rule, with no screen for it.

- **The lead is the core's**, one a squad. `addPlayer` gives it to a person joining a
  squad no person leads, `removePlayer` passes it on. `SimCore.players` is kept in
  the order people joined, which is "longest in the squad".
- **A new command, `order`: a flag's index, or -1 to cancel.** Refused unless the
  sender leads their squad and the flag exists. Attack or defend is fixed when the
  order is GIVEN, off who owned the flag, because the two end differently.
- **An order wins over the planner** in `planSquads`, and is claimed BEFORE the other
  squads choose, so they spread round it. `claimPenalty` already does that.
- **It reaches the squad at once, the dead included.** `applyOrder` runs only for a
  living bot that is thinking, so a dead one would otherwise choose where to come
  back from its old flag.
- Cleared on a new round, and when the lead passes to a bot.

**Checks added to `corecheck`, through both doors:** the first person in leads; a
second does not take it; leaving passes it on; a non-leader, an enemy and a bad index
are refused; an order moves that squad's objective and no other's directly; an attack
ends 30 s after the flag goes quiet; a defend survives the flag being lost; a bot that
was dead when the order came is spawned toward the new flag.

**Done when:** those pass and every fight hash is unmoved.

**As built:** the leader is worked out from the join order and not stored, so there is
nothing to pass on; M1 will need a stored choice beside it. The respawn pass already
applied a squad's order to the dead, so only the order itself had to arrive at once.
The checks are on the bare core: a `Match` cannot be sent an order until O2 gives it
the message, so **the validated door's checks are O2's**. All eight maps' `simulate`
fights and every banked `corecheck` line are unmoved. The benchmark was not re-run in a
browser; it seats nobody, and `corecheck` plays its Greyfen fight.

## O2 — The page is told, and can ask

- **Telling:** a new message to each person in a squad, saying who leads, which flag
  the squad is working, and whether that was ordered or the planner's choice. Sent on
  a change, a join and a round start. **Never to the other side:** it says where three
  enemies are heading. It is not added to `SquadMessage`, which is sent only to the
  dead and whose absence already means something.
- **Asking:** a new `ClientMessage`, with an arm in `server/wire.ts` and a rate gate
  in `Match`.
- **The trap is an older server.** It refuses a message it does not know as malformed.
  So the page offers orders only after a server has named a leader, and no
  `PROTOCOL_VERSION` bump is needed.

- `SimCore.squadStanding` already answers all three things to tell.

**Done when:** `corecheck` sends orders through the validated door, and it works
offline, in a server's match, and for somebody joining a round
already going.

**As built:** no rate gate. A snapshot carries one answer however many orders arrive,
the planner runs once a step at most, and the message allowance bounds the rest. The
message does not say attack or defend, the page reading that off who owns the flag. An
order came back in about 40 ms in a browser, in the page's own match and through a
server process.

## O3 — You can see what your squad is doing

Worth having alone: it shows you the planner's choice before you can change it.

- **The squad strip** under the minimap gains a line, "Attack C" or "Defend C", and a
  mark beside the leader's name. The player is not in that strip today, so the line
  also says when the leader is you.
- **On the flag itself:** the squad's flag is marked on the HUD's flag strip, the
  minimap and the deploy map, by one SHAPE. Colour means ownership on all of them.
- **In the field:** one mark over the objective with its distance. It keeps
  `SquadHud`'s rule and fades out near the middle of the screen and under a sight.
- A new order plays a short synthesized cue and a line of text, for everybody in the
  squad. The planner changing its mind plays nothing.

**Done when:** photographed in a round on a desktop and a phone viewport, and no mark
is drawn in the middle of the screen or inside the aimed picture.

**As built:** the shape is a white wedge pointing at the flag. The mark is also gone
from inside the flag's ring, where the capture panel says it all. Being handed the lead
says so in a line of text.

## O4 — The order button

- **Hold, look, release.** While the button is held, the flag nearest the way you are
  looking lights up on the flag strip at the top. Letting go orders it. Letting go
  looking at no flag does nothing. Ordering the flag already ordered cancels it.
- **The choice is shown on the strip and not over the flag**, because you choose by
  looking at it, and that would put a mark in the middle of the screen.
- Flags are chosen by direction alone, through walls. It is a list of five, picked by
  pointing, and costs no ray.
- **Keys:** `Q`, and the left bumper on a pad. Both are free in a round and used only
  by menus today. On glass, a button that is there only while you lead. It works in
  every seat of a vehicle.
- A press that began in a menu must not become an order, and a hold that a death or
  a pause interrupts is dropped.

**Done when:** driven by mouse, pad and touch, on foot and in both seats of a hull; a
non-leader's press does nothing but say who leads.

**As built:** looking at no flag while standing in one orders that one, since "hold this"
is otherwise hard to say from inside it. The line under the strip says what letting go
will do. The leader's line on the squad strip names the button until an order is given.

## O5 — With no order, the squad stays near its leader

- When a person leads and has given no order, the planner measures from THEM and not
  from the middle of the bots.
- **That may not be enough.** Distance is worth at most 85 points across the whole
  map, against 70 for an enemy flag. If the squad still wanders, add a bonus for the
  flag the leader is standing on. Start without it.
- A dead leader: measure from the bots, as now.

**Done when:** fight hashes are unmoved, and a scripted person walking between flags
on Sarab and Cinderhaven ends up with the squad at the same flag clearly more often
than before. Record the before and after in `docs/bots.md`.

**As built:** the place alone was not enough, so the bonus is in, at 110. The numbers,
and a first look at whether orders win rounds too easily (they do not, given by a simple
rule), are in `docs/bots.md`.

## Stop here and play it

Phase 2 waits for the user to have played phase 1. What to look for: whether the squad
feels like it obeys quickly enough, whether 30 s is right, and whether orders win
rounds too easily against bots who have no leader.

---

# Phase 2 — The squad screen

## M1 — The lead can be handed over

- **A new command, `lead`: a roster slot.** The leader may name any squadmate, bot or
  person. When a bot leads, any person in the squad may name themselves. Everything
  else is refused, and the core judges it.
- **An order stands when the lead goes to a person** and is cleared when it goes to a
  bot.
- A bot made leader keeps the lead when another person joins. The joiner can take it.
  This differs from O1, where a squad nobody has been given leads itself, so the core
  must hold the two apart.
- In a botless match an empty slot cannot be named.

**Checks added to `corecheck`:** each of those, through both doors, and two people
handing over in the same tick leaving exactly one leader.

**As built:** a stored hand-over beside O1's worked-out leader, cleared with the squad's
last person. Somebody who sits down in a leading bot's slot has its lead.

## M2 — The screen

Use the `ui-screen` skill.

- **A lid over the deploy screen and the pause**, and so one row in `SCREENS`. It is
  not raised straight from a fight: the pause gets a "Squad" row, and the deploy
  screen a button. It holds nothing itself; a pause under it still holds your own
  match, and nothing holds a server's.
- **The list:** the four of you, leader marked, each with how they are and whether they
  are a bot. Confirm on a squadmate makes them leader. With a bot leading, your own row
  says "Take the lead".
- **For somebody who does not lead**, the same screen with nothing to confirm but who
  leads and where the squad is going.
- The cursor holds by IDENTITY. People join, leave and die while it is up, and the
  lead can change under it: a confirm on a row that stopped being true does nothing.
- The way out stays a fixed place, and a name is a stranger's string.

**Done when:** photographed at every viewport and driven by mouse, pad and touch, in
both kinds of round, with the lead changing while it is up.

## M3 — Orders from the same screen

- The five flags as a row, the current objective marked, one confirm to order and
  again to cancel. **Being dead is the natural time to give an order**, and the order
  button does not work there.
- It sends O2's message and adds no rule.

**Done when:** an order given while dead is where the squad's bots come back in toward.

---

**As built (M2 and M3 together, being one screen):** the flags are over the people, an
order being the commoner act. `Q` and the left bumper open it from the deploy screen. A
held match had to be made to answer, or an order from the offline pause looked ignored.

---

## Contracts owed

`docs/bots.md` (O1, O5), `docs/multiplayer.md` (O1, O2, M1), `docs/ui.md` (O3, O4, M2,
M3), `docs/states.md` (M2), `FILES.md` for new modules, and a line in `CLAUDE.md`'s
Conquest section on who may set an objective. `CLAUDE.md` is already over its own
length limit, so that line should replace something.

## Risks

- **Your side may win more.** One squad that does the sensible thing is worth a lot at
  8 a side, where it is half the team. Hashes cannot show this, because they seat
  nobody. Use a scripted leader and compare the winner's share with and without
  orders. If it is large, raise it with the user before tuning.
- **Obeying is not arriving.** Bots stop to fight on the way, and should. If that reads
  as being ignored, the answer is showing it, not making them run past enemies.
- **Online, most people in a squad are not its leader.** With up to four people a
  squad and the lead only given away, an idle leader leaves the rest with no orders.
  Accepted for now; a vote or a timeout is the fix if it happens.

## What comes after

- **"Enemy there"**, a call anybody in the squad may make. `SquadRadio` already carries
  a squad's contact calls, and its rule is that a call is a cue and never a target, so
  it is a separate piece of work.
- Score for taking the ordered flag, and moving between squads online.
