# docs/audio.md

The audio pipeline: what a sound costs, what the budget is, and how a recording
gets from a session file into the game. Split out of
[`CLAUDE.md`](../CLAUDE.md), which carries the rules that reach other
subsystems; this file is the contract for `audio/`, `scripts/encode-audio.mjs`,
`scripts/measure-audio.mjs`, `scripts/check-audio.mjs` and
`src/core/samples.ts` — and, because the budget
below is what decides it, for the world's SUSTAINED synthesized voices as well:
`src/systems/AmbienceSystem.ts` and `Sfx.ambience`.

**Read [`docs/weapons.md`](weapons.md) for what a sample means to a WEAPON**
(`ReportVoice.sample`, the four rules about what it replaces, and why
`report.pitch` is not spent on one), and [`docs/build.md`](build.md) for the
test every asset in the tree has to pass.

## Everything is synthesized, and a recording is laid over the top

`src/core/Sfx.ts` generates every sound in the game from a shared noise buffer,
a handful of filters and one shared convolution reverb — the two SUSTAINED
kinds in classes of their own behind it (`EngineVoices.ts`, `AmbienceVoices.ts`),
lent only what `sfxCore.ts`'s `AudioCore` names and reached only through
`Sfx`'s delegates. That is not a
constraint anybody is working around — it is why a firefight of eighty rounds a
second costs no memory, why every weapon is a row of eight scalars, and why the
game shipped for its whole life with no audio assets at all.

**Seventeen files sit on top of it: one report per weapon in the kit, the
cupola gun all three hulls mount, the shoulder tube the third slot carries, the
two halves of the player's own magazine change, the four beats of a bolt cycle
and the two BLASTS — the one explosion this game has and the tank gun that is
the same physics at the other end. Nothing else in the game is recorded at
all.** 72.3 KB downloaded once, 4.61 of the 44 mono-seconds the budget below
allows.

**That boundary is a decision and not a waiting list**, and the six mechanism
rows are what makes it readable rather than theoretical. What the arithmetic
below refuses is a LIBRARY — thirty one-shots, five footstep variants per
surface, an ambient bed that alone costs ten times this whole list — not the
idea of a sound that is not a gunshot. The six are 1.244 mono-seconds cut from
TWO masters with no round robin behind either, they are the player's own rather
than every body's, and they pass the admissibility test in full: delete
`audio/` and `Sfx.reload` is the clacks it always was and `Sfx.boltCycle`
the five clacks and two sweeps it always was. **A footstep still cannot make
that second claim** without bringing a surface table and a variant set with it,
which is the whole argument and is unchanged — and an ambient bed cannot make
it at all.

**A RECORDING CAN ALSO BE A MODEL RATHER THAN A ROW, and `Sfx.nearMiss` is
the case that says so.** Its five layers were fitted against a recorded flyby
— an untracked reference, so the measurement rather than the file is what is
written down in that method: a whistle swelling for ~55 ms, a snap at 500–1300
Hz under a shelf flat out to 13 kHz, a body around 320 Hz for the 60 ms after
it, and a hiss departing over a further ~200 ms. The summed envelope tracks
that recording within 2–4 dB from the snap to silence, and NOTHING WAS ADDED
TO `audio/` — no eighteenth file, no budget spent, no fallback to argue about.
**Reach for this before reaching for a row**: a cue whose problem is its SHAPE
is a cue synthesis can still answer, and the boundary above only has to be
tested by a sound whose problem is its TIMBRE.

**What it did cost is VOICES, which is the other budget**, and that is why
`audio.nearMissInterval` exists. Five layers over 300 ms is a fifth of
`maxVoices` per round, and a burst walked onto the player is a string of them
— so past that interval the swell, the body and the departure are dropped and
the SNAP always plays. A cue that gets LONGER owes this question; one that
only gets a different filter does not.

**`Sfx.playerHurt` is the second, and it answered both questions the same
way.** A ROUND landing on the player (`DamageKind` `"bullet"` only — never a
burn, a blast, a shell or a crush) was one sawtooth; it is now five layers
fitted to a recorded hit — a held smack, a sine sliding from ~100 Hz through
the floor under a hard clip, a rumble under its tail and a second of crackle
— with the measurements in the method and the reference again untracked. The
fit was made by RENDERING rather than by ear: the graph run in an
`OfflineAudioContext` in headless Chromium and compared with the recording in
20 ms windows per band, which is how the body's sweep came to be solved
against Chromium's own output (integrating the rows by hand put every zero
crossing ~20 ms early). It is a second-long cue fired on every hit, so it
owes the voice question in full: `audio.hurt.interval` drops the three long
layers and never the thump, exactly as `nearMissInterval` does.

**It also makes the one departure a fit here should make on purpose: it
leaves out what nobody can HEAR.** Most of the recording's energy is a 5–9 Hz
swing at -6 dB for a third of a second — inaudible, but not harmless, because
in this graph it would ride the master soft clip and pump everything else
with it. A 20 Hz highpass on the body keeps the clip's edges, which are the
thumps, and drops the swing. **A fit is to what reaches an ear, and a
reference recorded for a cinema's subwoofer is not.**

**And it makes a second departure, by ear: the SMACK.** Fitted as recorded
(noise crossing at 600–850 Hz, a 2.5 kHz top) it read in a round as a SLAP —
a hand on a table rather than a blow to the body. The weight moved under
260 Hz, the mid and top were cut to a trace, a clean 120 → 42 Hz sine
punches under it on every hit, and the body's clipped edges are rounded by a
320 Hz lowpass. Rendered, the first 60 ms gained 5.6 dB under 400 Hz and lost
10.5 over 1.5 kHz; the peak after the soft clip went from 0.60 to 0.72.

**The two BLAST rows are the cheapest answer that boundary has ever given to
"one more sound", and they are cheap for a structural reason rather than a
lucky one.** There is ONE blast in this game — `blastAt` takes a `power`, the
grenade passes 1 and the tank shell 1.85 of the same eight layers — so one
recording is every explosion in the game and there is no second one to want.
The cannon is the other half of the same coin: `Sfx.cannon` is the one report
here with no row in `CONFIG.weapons` behind it, so it is one file for a gun the
weapon table has never held. Two rows, two masters, no round robin, and the
admissibility test in full: delete `audio/` and `Sfx.explosion` is the four
layers it always was and `Sfx.cannon` the three it always was.

**And the two mechanisms together are what the boundary is actually made of,
because the second one is where the money went.** The bolt cycle is four rows
where the magazine change is two and it is the most expensive gesture in the
directory, 0.808 mono-seconds against the eight reports' 1.804 between them —
and it is admissible for the same three reasons every other row is, not for
being cheap: one master, no variants, the player's own weapon rather than
sixteen bodies', and a per-BEAT fallback that leaves the method sounding
exactly as it did before the recording existed. **The thing that would break
the boundary is a SECOND performance of the same gesture**, because that is a
round robin with extra steps.

**A sample is a thing laid over that, and it is held as a PREFERENCE.** The
fetch is fire-and-forget off `Sfx.unlock`; a round fired before the decode
lands, or on a device where the fetch failed, or in a browser that cannot
decode the container, is the synthesized report, and no caller anywhere is told
which it got. That is the whole of what makes an authored asset admissible
here: **the game is still whole with every file in `audio/` deleted.** A new
sound that cannot make that claim does not belong in this pipeline.

**A sample belongs to a VOICE, never to a weapon**, which is what keeps
seventeen files serving everything that makes a noise: to a `ReportVoice` (one
file is the tank's cupola, the truck's remote station and the gunship's chin
turret — one gun on three mounts), to a MOMENT (every weapon in the kit plays
the same magazine change, told apart by `actionPitch`/`actionVol`), to a BEAT
(a gesture placed as fractions of a `shotInterval` cannot be one file), or to a
BLAST, of which this game has exactly ONE — `blastAt` takes a `power`, so one
recording is every explosion in the game: a grenade, a tank shell, a rocket and
a mine. **A weapon's `report.pitch` is NOT spent on its own sample**, the eight
scalars being deviations from the reference report that a recording of that
weapon has already made — **and a SHARED recording inverts that**, which is the
rule rather than an exception to it: the magazine change, the bolt's four and
the grenade's one have said nothing about what they are going into, so the
scalars ARE spent on them.

## The budget is SECONDS, not bytes, and the measurement is why

A decoded `AudioBuffer` costs

```
duration × ctx.sampleRate × channels × 4 bytes
```

and **nothing else**. The container, the bitrate and the file's own sample rate
do not appear. Measured, decoding the same shot four ways in the game's own
browser:

| file | download | decoded RAM |
| --- | --- | --- |
| 48 kHz stereo | 17.5 KB | **255 KB** |
| 48 kHz mono | 5.9 KB | **127.5 KB** |
| 22 kHz stereo | 9.2 KB | **255.5 KB** |
| 22 kHz mono | 9.2 KB | **127.7 KB** |

The 22 kHz file was **resampled back up to the context rate on decode** — it
saved 47% of the download and nothing at all of the memory. Halving the
channels halved the memory exactly.

So at 48 kHz, **one second of mono is 187.5 KB and one second of stereo is
375 KB**, whatever you encode it as. `audio/manifest.json` states the ceiling in
that unit: **44 mono-seconds ≈ 8 MB**, about 5% of the 157 MB heap
[`docs/profiling.md`](profiling.md) measures on Hollowmere. A stereo row spends
two of those seconds per second of audio.

### Three budgets, and a file can pass one while failing another

- **Download** — 12.6 MB is precached at install today, 7.7 MB of it the JS
  entry. Audio is the roomiest of the three, and roomier still because an audio
  file **imports nothing**, so its content hash survives a deploy and is copied
  out of the old cache rather than refetched (see [`docs/pwa.md`](pwa.md): the
  entry re-hashed 43 of 52 asset names on one measured deploy; what survives is
  the ~2.7 MB that imports nothing). An audio download is paid once, ever.
  **This is also why `vite.config.ts` refuses to inline a sound** — see below.
- **RAM** — the binding one, invisible in build output, and the reason for the
  gate.
- **Voices** — `CONFIG.audio.maxVoices` (24), with `impactReserve` (6) held
  back. A voice is counted for as long as it is **scheduled**, so a long sample
  spends more of this budget than the short synthesized layers it replaces;
  `Sfx.botShot`'s comment carries the arithmetic.

## Where the money should go

Price the categories before choosing what to record:

| | decoded RAM |
| --- | --- |
| every weapon in the kit, 0.5 s mono each | ~0.56 MB |
| thirty one-shots (steps, impacts, reloads) at 0.3 s mono | ~1.7 MB |
| **one 30-second ambient loop, mono** | **5.5 MB** |

**One ambient bed costs ten times the entire sampled gun kit**, and the whole
recorded magazine change is a quarter of one of those thirty one-shots. That
gap is the shape of the boundary: what is expensive here is a CATALOGUE, and
the cost of one more sound is almost never the reason to refuse it. Ambience is
exactly where the synthesis is strongest — crickets, wind and fire crackle
genuinely *are* filtered noise and oscillators, which is what `Sfx` is good at,
and a loop point is a defect a one-shot cannot have. **Sample the guns, never
the ambience.** That is the opposite of where the intuition points and it is
most of the budget problem solved.

If a sustained sound ever is sampled, the engine graph is the precedent for
holding one: a `sources` list so teardown cannot leak a voice, and
`Sfx.enginesOff` / `Game.fleetStepped` for the voice left running under a card
that holds the world. **What the rule above actually bought is one section
down** — the world's own noise is synthesized and held, and what it costs is
slots rather than memory.

### Three rules that keep a library from ballooning

1. **Mono for anything only ever heard through a panner.** A `PannerNode` makes
   the stereo; a stereo source through one is double the RAM for nothing. The
   exception is a short sound the player hears UNPANNED — their own report —
   where the width is audible and the seconds are few.

   **Six of the seventeen rows take that exception and the eleven that do not
   fail it three different ways**, which is what makes the rule readable rather
   than theoretical. `mountedGun` fails it on WHERE, and the test there is not
   what the sound IS but where it is heard:
   `Game.resolveMg` reaches `Sfx.botShot` and never `shoot`, deliberately and
   with the argument on the line — in a chase view the gun is twelve metres
   from the listener — so the player firing a hull's own machine gun hears it
   panned exactly as a bot's is. No unpanned path, no exception, mono. It
   costs 0.112 mono-seconds where the same cut in stereo would cost 0.224.

   **What the crew of a hull does NOT inherit from that is the twelve metres.**
   Placed at the muzzle and heard from the chase camera, a crew's own gun was
   ~10 dB down with the top filtered off it, and back at full the moment a
   gunner put the sight up — the eye going onto the gun. So every report and
   every shell from the hull the listener is riding, whoever pulled the
   trigger and offline or on the wire, is pulled in to `refDistance` on the
   same bearing (`Sfx.aboard`): the level, the air absorption, the delay and
   the roll of a gun beside you, still panned, still mono, still `worldGun`.
   **And exempt from the voice cap**, on the player's own report's argument
   (`docs/weapons.md`): one hull, two guns, ~7 voices at worst, never at the
   same time as the carried weapon's ten.

   **The six MECHANISM rows are heard exactly where the exception applies and
   are mono anyway, because there is no width in either master to keep.** The
   side channel peaks 21.6 dB under the mid on the magazine change and 13.7 to
   23.3 dB under on the bolt cycle's four (RMS 22 and 15.9–19.6), against the
   sniper's 3.8 — that is dual-mono with a room mic's worth of drift on it, and
   a second channel would be double the RAM for a difference nothing can hear.
   **The exception is for width that EXISTS**, and measuring the side channel
   is how you find out. On the bolt cycle it is also the difference between
   0.808 mono-seconds and 1.616, which is the largest single row-shape decision
   in this directory.

   **The third way of failing it is the one the assault rifle now fails on, and
   it is a warning about where these measurements live.** That row claimed the
   exception on a master measuring 10.8 dB of peak width with a tail that went
   genuinely wide (r = 0.15 past 150 ms). Its master was later REPLACED, and
   the replacement was dual-mono through the whole of the cut — r = 0.99–1.00,
   side 16.2 dB under the mid at peak and 27.0 in RMS — so the row went mono
   and the seventeen are six-eleven rather than seven-nine. (It has been
   replaced twice since: the third take was narrower still, r = 1.00, 18.9
   and 29.6, and the fourth is r = 1.00, 14.5 and 26.2.) Nothing about the
   game changed and
   nothing about the rule did; what changed is the file the rule was measured
   against. **A row's shape is a claim about ITS master, so a replaced master
   re-opens every one of these questions and not only the trim.**

   **The two BLAST rows fail the exception on WHERE as well, and the tank gun
   is the sharpest case of that test here.** Neither `Sfx.explosion` nor
   `Sfx.cannon` has an unpanned path at all — the shell a player fires from
   their own tank is spatialised exactly like everybody else's — so neither has
   any claim, which is `mountedGun`'s argument twice more — three times over
   with `rocketLauncher`, whose panner is built for the player's own tube as
   much as for a bot's. `explosion` would have been mono regardless: side
   14.0 dB under the mid in RMS and 9.1 at peak with the channels 0.92
   correlated across the cut, which is the mechanism rows' measurement again
   and is the master it replaced (14.7, 10.3, 0.93) to within a decibel. So
   would the launcher, at 22.5 and 15.9 with r = 0.99. `tankCannon` would NOT
   — it is the WIDEST master in the directory, its side channel 4.4 dB under
   the mid in RMS across its cut and 2.9 at peak, against the sniper's 13.0 and
   3.8 — and it is mono anyway, because the exception is for width heard
   UNPANNED rather than for width.

   **And the downmix then found something no envelope in that file shows.**
   Past 230 ms its two channels go NEGATIVELY correlated (r = −0.84 at 240), so
   from there the mono sum does not narrow the master, it CANCELS it: anything
   cut past that point would arrive thinner in the game than it measures on
   disk. That is where the row's cut ends, and the general rule is that **a
   stereo master is measured for what the SUM does to it as well as for what
   the width is worth** — a second measurement that only matters to a row the
   first one has already sent to mono, which is every row heard through a
   panner.
2. **No round-robin files.** Libraries balloon on five footstep variants per
   surface. Variation here comes from the graph: `playbackRate` jitter (already
   in `Sfx.sample`), the shared noise buffer, and layering.
3. **Sample the transient, synthesize the body.** A 60 ms recorded crack is
   11 KB of RAM and the existing filtered-noise layers carry the tail *and* the
   per-shot variation for free. Recording a whole sound is paying RAM for
   variation you then have to buy back with more files.

## The world's own noise, which is where that rule gets spent

The paragraph above is a claim about a budget; `systems/AmbienceSystem.ts` and
`Sfx.ambience` are what it buys. A burning drum is a SUSTAINED synthesized
voice, there is no file behind it and there is not going to be one, and the
whole design falls out of what the cost actually is once the RAM question is
off the table.

**The budget is not RAM and not the one-shot cap — it is SLOTS.** Synthesis
costs no memory, and a held-open graph is not counted against
`CONFIG.audio.maxVoices` for the same reason the engine's is not: that cap is
about eighty gunshots a second competing for a scheduler, and a fire is not
competing with anything. What a fire costs is six buffer sources and about a
dozen filters and gains, held open for as long as it is in earshot, and the two
water kinds cost the same to within a filter — so the thing that has to be
bounded is HOW MANY, and a range test does not bound it. Stand between four
drums and a range test holds four graphs open; dress a burning quarter and it
holds twenty.

**So it is a RANKING, and it is `LightingSystem`'s answer to
`LightingSystem`'s problem.** A shader has sixteen light slots and a village
has more torches than that, so the nearest sixteen win each frame and the rest
are dark; here the nearest `CONFIG.audio.ambience.maxVoices` (3) win a voice
each frame and the rest are silent. What loses is already most of a rolloff
away in both cases. The ceiling is then stated once, in config, and **a layout
can never raise it** — which is the property worth having, because dressing is
exactly the thing that grows without anybody deciding it should.

**An emitter's INDEX is its identity**, because it is the key `Sfx` hangs the
held-open graph on. Two rules follow and both are in the header of that file:
`add` may only append within a map, and a map being torn down owes
`Sfx.ambienceAllOff` *beside* `AmbienceSystem.clear` — a registry emptied
without it leaves a fire crackling at a coordinate on a map that no longer
exists, under whatever the next one builds there.

**The hysteresis is on the RANKING and not on the range**, which is one number
(`swapMargin`, 2.5 m) rather than two that have to agree. An emitter already
holding a voice is scored that much closer than it is, so it is both harder to
displace and kept a little past its own `range`; `Sfx.ambience`'s own 1.15 gate
is deliberately wider and is the general guard for any other caller. Measured
by injecting six emitters 6 m apart and walking 36 m along the line in 1.5 m
steps: **the cap held at 3 at every step, and four voices were dropped over the
whole walk** — one per genuine hand-off, no oscillation. That case is not
reachable on a shipped map, which is the point of having measured it: every
drum on Hollowmere, Sarab and Cinderhaven is more than one `range` from the
next, so in play the ranking has only ever been handed a list of one.

### It is the engine's graph, with the opposite conclusion about a held world

`Sfx.ambience` is `hullEngine` line for line (`AmbienceVoices` and
`EngineVoices`, behind it) — a graph behind a panner, keyed by whatever the
caller uses to tell one emitter from another, **called every frame rather than
when something starts**, with the range gate and its hysteresis inside the voice
class rather than at the call site. What is being tracked is not
somebody lighting a fire; it is a fire being within earshot. **Nothing in it is
scheduled**, `Sfx`'s own invariant.

**Where the two part company is what a held world is owed, and the difference
is the whole argument for where the push lives.** `enginesOff` exists because a
hull's voice is driven by a load that a lid freezes — a stopped fleet droning at
a throttle nobody is holding — so `Game.fleetStepped` stands those down and a
frame that did not step the fleet owes them silence. A fire is driven by
nothing at all. It is a property of the map being installed and the ear being
somewhere, and both of those are true of a deploy card over a live view.
**A village does not go quiet because a kit screen is up**, so
`Game.pushAmbience` runs in every state that renders and `ambienceAllOff` is
owed by exactly one caller, the teardown (`Game.teardownMap`) — which the menu
now runs too, so a quit leaves no map behind the title card to be heard. The offline pause is the one held
world that reaches it, and not from here: that card suspends the audio context,
which holds the graph exactly as it holds the tail of the last shot.

**That is also what moved `sfx.setListener` out of the world step and into
`tick`.** A listener placed only by the frames that simulate sits wherever the
last live frame stood — the ORIGIN, before there has ever been one — which is
`mats.updateCamera`'s own bug with a different symptom: a fire in the village
panned from the map's corner while the menu is up over it. It still runs after
the camera update and after `lighting.update`; it is now last in the FRAME
rather than last in the world step.

### The fire, and how it was fitted

The first version of this graph sounded like **distant gunfire**, and it was
measured before it was rebuilt. `reference-media/fire.wav` — a 3 s recording of
a real drum fire, gitignored, never shipped, a measuring stick and not an asset
— was analysed for the four things that decide whether a noise reads as fire,
and the synth was rendered offline and put through the same analysis until the
numbers met.

| | reference | first version | shipped |
| --- | --- | --- | --- |
| crest factor | 23.5 dB | 11.1 | **23.0** |
| events over the bed | 9.8 dB | 2.0 | **9.0** |
| bed breathing (env p50/p10) | 2.49x | 1.10 | **2.21** |
| onsets a second | 24.7 | 9.4 | **23.8** |
| inter-onset CV | 0.62 | 0.43 | **0.66** |
| attack, median | 0.15 ms | ~2 ms | **0.08 ms** |
| decay to -20 dB | 3.9 ms | 40 ms | **4.4 ms** |
| event centroid | 7026 Hz | 1500 Hz | **5943 Hz** |
| peak spread p90/p10 | 5.0x | 1.2x | **5.1x** |

**The diagnosis was in the octave bands, and it is the thing to know before
touching any of this.** A fire's long-term spectrum is TWO HUMPS with a hole
between them — 63 Hz -4.1 dB, 125 -5.2, 250 -10.2, **500 -21.2, 1k -19.5**, 2k
-14.8, 4k -11.8, 8k -11.5, 16k -17.3 — and the first version put its crackles at
1500 Hz, directly in the hole, with a soft attack and a fixed pitch at an even
rate. **That is not a near-miss for a crackle; it is a good imitation of a rifle
two streets away**, because a soft-attacked mid-band transient is exactly what
distance does to a report. The graph was building the wrong thing twice over.

| layer | what it is for |
| --- | --- |
| roar — lowpassed noise | the column of air the drum is moving |
| bands — humps on their own source; a fire needs ONE | sap, ash and small stuff |
| breath — a slow modulator on all of them, at their own depths | a fire is not steady |
| sparks — impulses ringing resonators | the crackles |

**A CRACKLE IS AN IMPULSE RINGING A RESONATOR**, which is what a snapping fibre
physically is, and replacing the gate with that is the fix rather than a tuning
of it. The shared noise buffer is thresholded sample by sample with no filter in
front of it, so a single sample survives as a single-sample impulse; that train
excites a bandpass whose ring is the decay. The attack is then exact by
construction, and the impulse heights are uniform on (0, 1], which is where the
14 dB of level spread comes from without a term for it.

#### Four things that were only found by rendering it

1. **A spark row's `rate` must be a negative power of two, or the row is
   SILENT.** A threshold within a thousandth of full scale selects isolated
   single samples, and a read position that does not land on the sample grid
   interpolates between an extreme sample and an ordinary neighbour — always
   under the threshold. Measured, one row stated at 15 events a second gave
   107% of that at rate 1 and 110% at 0.5, then 57% at 0.2, 44% at 1/7, 21% at
   1/3, and **nothing at all at 0.37 or 0.61.** 1/3 is not exactly 0.333… in a
   float, so the position drifts off the grid. A cut of this graph shipped with
   its second row at 0.61 — that row was silent, the fire was one pitch
   repeated, and the numbers still measured well because the surviving row was
   carrying them. `buildAmbience` warns about it in a DEV build.
2. **`loop` is what stops a row repeating.** The buffer is one second, so a row
   at rate 1 replays its whole pattern of crackles every second, which is a
   rhythm. Each row reads a different whole number of SAMPLES — a fractional
   loop leaves the read position on a fraction after its first wrap, which is
   failure 1 arriving by another door — so the rows cycle at 1.94, 3.56 and
   5.68 s and the composite at about fourteen hours.
3. **A modulator spent on one layer cannot move the mix.** The breath was on
   the sizzle alone, and taking its depth from 0.8 to 1.4 moved the bed's
   envelope ratio from 1.69 to 1.74 — the roar carries most of the energy, so
   the sum barely noticed. It is spent on both now, at different depths,
   because they are different quantities.
4. **A number that is not normalised is not a level.** A single-sample impulse
   into a bandpass comes out at `alpha / (1 + alpha)` of its height — about
   0.036 at 7 kHz and Q 11 — so a stated level of 0.5 put the crackles 12 dB
   UNDER the bed. Both the spark gain and the breath depth divide their own
   transfer back out now, so the config numbers mean what they say and retuning
   a resonance or a modulator's corner does not silently retune the mix.

#### Two deliberate departures from the reference

**The roar is about 4 dB under it** (63 Hz lands at -8 against -4). Nearly four
fifths of that recording's power is below 250 Hz, which is partly the fire and
partly a close mic, and the game plays this through a panner at a distance on
laptop and phone speakers where 63 Hz does not exist. Matching it exactly ships
a drum that is a boom on headphones and silence on a phone, and spends the
headroom the crackles need.

**And most of the mid-high energy is EVENTS rather than bed**, which is the
most transferable thing here. Matching the reference's 2k-8k octaves with the
sizzle gets the bands right and the crest badly wrong — that version rendered at
17.6 dB against 23.5 — because in a real fire that energy is the crackles.
Moving it out of the bed and into `sparks` fixes both numbers at once, and it is
the difference between a fire and a hiss with ticks over it.

**The tools are throwaway and the numbers are not.** The analysis, the offline
render and the sweep harness were written to the scratchpad, not the repo; what
is worth keeping is in the table above and in `CONFIG.audio.ambience.fire`,
which carries the argument for every value beside it. A rebuild that changes the
mechanism owes the same table, measured the same way.

### Water, which is the fire's spectrum turned inside out

`reference-media/water.wav` is 2 s of running water and the same measuring
stick — gitignored, never shipped — and the first thing it said was that the
two ambiences in this game occupy **complementary octaves**.

| octave | 63 | 125 | 250 | 500 | 1k | 2k | 4k | 8k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fire | -4.8 | -5.4 | -9.9 | **-20.2** | **-17.9** | -13.4 | -10.6 | -10.3 | -16.1 |
| water | -25.3 | -33.2 | -28.1 | -10.5 | **-2.9** | -5.3 | -12.9 | -15.4 | -16.9 |

A fire is two humps with a fifteen-decibel hole at 500 Hz–1 kHz. **Water is one
hump sitting exactly in that hole**, with nothing at either end. So a burning
drum on a quayside does not mask the sea beside it; and the trap that made the
first fire read as a rifle — a soft mid-band transient at an even rate — is not
available to water at all, because for water that band is the whole point.

**Those figures are normalised over the AUDIBLE band, and doing that is not
tidying.** **41.6% of the water reference's power is below 20 Hz** and none of
it is water — it is a microphone in the open air. Normalised against total
power every band reads 2.4 dB lower, which is 2.4 dB of systematic error handed
to a fit that has nothing subsonic in it to compare. The synth reproduces none
of that rumble, deliberately, for the reason the fire's roar is 4 dB under its
own reference: it would spend the emitter's whole headroom on something a
laptop speaker cannot make. (The fire's reference has 43.5% below 20 Hz too,
and its octave figures above are re-normalised the same way — they are the
numbers in `CONFIG.audio.ambience.fire`'s prose shifted by that constant, not a
retuning.)

#### A HUMP IS A ROW, and that is what the second kind actually cost

The graph needed no new layer for water and one new piece of STRUCTURE:
`AmbienceKind.bands` is a list where `sizzleHz`/`sizzleQ`/`sizzleLevel` used to
be three fields. The fire is one row and unchanged — proved by rendering the
old graph and the new one over the same noise buffer, **worst sample difference
6e-8, 139 dB below peak**, which is float32 addition order and not a sound.

**Two things forced the list, and both were measured rather than foreseen.**

1. **A brook has two humps.** Its rush is at 1 kHz and there is a second, much
   flatter shelf running 2.5–16 kHz that a single bandpass cannot reach from
   there. The first fit tried to carry that shelf on dense SPARK rows instead,
   which is the fire's own lesson ("most of the mid-high energy is events")
   applied in the wrong direction. It cannot work: an impulse train dense
   enough to read as a bed is no longer isolated impulses — the threshold that
   selects them widens into clusters, and the buffer those clusters are cut
   from is band-limited by its own playback rate. Rendered, the top three
   octaves came in **4 to 8 dB under** a fit whose arithmetic said they were
   right. Adding a second `BandSpec` took the whole curve from **2.9 dB rms
   error to 1.1**.
2. **A brook's skirts are ASYMMETRIC**, about 18 dB an octave below 500 Hz and
   7 above 2 kHz, and a single biquad's is 6 dB an octave whatever its Q — Q
   buys a narrow PEAK, never a steep skirt. So a band states `stages`, how many
   of itself in series. Fitted at third-octave resolution: **one stage 0.88 dB
   rms out, two 0.31, three 0.27.** Two is the knee, and what the single stage
   buys its accuracy with is a Q of 2.9 poking an audible tone through the
   middle of the plateau.

**Water inverts the fire's own headline finding, and the pair is the useful
part.** In a fire most of the mid-high energy is EVENTS: crackles stand 14.7 dB
over the bed at a crest of 23.5. In water it is almost all BED: gurgles stand
9.3 dB over at a crest of 17.4, which is barely above modulated noise. Carrying
water's energy the fire's way rendered events **15.8 dB over the bed at a crest
of 25.3** — a brook that ticks. The mechanism is identical either way; what
differs is which side of it the energy sits on, and the reference says which.

#### The brook, fitted

| | reference | shipped |
| --- | --- | --- |
| third-octave, 198 Hz–16 kHz | — | **1.15 dB rms** (worst +2.3 at 315 Hz) |
| crest factor (2 s windows) | 17.4 dB | **18.3** |
| bed breathing (env p50/p10) | 1.48x | **1.49** |
| events a second (2.5x bed) | 12.5 | **11.3** |
| events over the bed | 9.3 dB | **9.2** |
| event spread p10..p90 | 3.1 dB | **2.7** |

**Its gurgles are the fire's crackles' mechanism spent on different physics.**
A bubble in water is a resonator struck once and left to ring, exactly as a
snapping fibre is, so the rows differ from the fire's in nothing but where they
ring and how often. The ringdowns are Minnaert's — a bubble's note is about
`3.26 / r` — so the plop row at 560 Hz and Q 14 is a 6 mm bubble ringing for
18 ms.

**One deliberate departure, and it is the fire's departure again in a different
octave.** The top two thirds are about 2 dB under the reference, because that
recording is a close mic on a brook and the game plays this at five to thirty
metres through a panner with no air-absorption term anywhere. 16 kHz loses a
decibel or two over that distance in real air.

#### The shore, which is DERIVED and says so

There is one water master and it is running water, so the still-water kind has
no recording behind it. What it has instead is an argument, stated here so what
the numbers are worth is the same as what the argument is worth.

**The spectrum is the brook's moved down 0.85 of an octave.** Minnaert again: a
brook entrains air around 3 mm across and a wave folding onto a shore entrains
a great deal more, so the whole bubble population shifts down together and the
hump lands near 600 Hz. Fitted against that shifted curve the graph lands
**1.56 dB rms from 198 Hz up**, with the two departures named — +3.9 dB at
198 Hz, which is the surf rumble below, and -3.1 at 6.35 kHz.

**The time structure is where it actually differs, and it is the SWASH.** A
brook is steady; a shore ARRIVES.

| | brook | shore |
| --- | --- | --- |
| hump | 1090 Hz | 600 Hz |
| crest factor | 18.3 dB | **20.4** |
| bed breathing | 1.49x | **2.86** |
| breath peaks at | 0.78 Hz | **0.39 Hz** (a swell every 2.6 s) |
| bottom (`roarLevel`) | 0.0125 | **0.030** |

Three of those are one decision. `breathHz` drops to 0.28, the depths roughly
triple, and — the part worth carrying elsewhere — **the two depths come within
a third of each other where the fire's differ by 3.4x**, because a wave moves
the whole body of water at once while a fire's draught moves the small stuff
and the column of air barely notices. **How far apart a kind's breath depths
are is itself a claim about what the sound is.** And unlike the brook a shore
has a BOTTOM, which is the one number here that is about mechanics rather than
bubbles: a wave is a mass of water moving and a brook is only its own surface.

#### And the swell is BAKED, because 0.28 Hz is past what a biquad can hold

**The shore's `breathHz` is the number that broke this graph in a shipped
build, and the failure was numerical rather than musical.** The breath was a
`BiquadFilterNode` lowpass on the shared noise, one per voice, running at the
context's own rate. At 0.28 Hz against 48 kHz both poles sit within 3.7e-5 of
z = 1 — a double integrator with float32 rounding going into it — so the state
performs a random walk with almost no restoring force. Measured over
300-second renders of that filter ALONE, **three of six diverged**: a DC
offset that appears after ten or fifteen seconds and then climbs without
bound, past ±4 by the end. Neither the fire's 1.2 Hz nor the brook's 1.8 did
it in six renders each, and 0.6 Hz was already clear.

**What it cost is the makeup gain, which is the whole reason a DC offset here
is not a small thing.** The breath is spent on the band and roar gains as
`depth / rms`, 26x on the shore's swash, so a DC of 4 arrives as a band gain
of 105 against a nominal 0.46: the water comes up some 40 dB hot and goes on
rising for as long as the voice is held. **And this is the ONE voice in the
game that can hold long enough**, which is why it took a match to see it — a
fire is torn down and rebuilt as you walk past it, resetting the filter, while
a waterline emitter on a marsh map never loses its slot. Measured on Greyfen,
**67% of the play square is inside `shore`'s 46 m range and 9% is at its
plateau**, against 15–30% and 1–2% on every other map with water.

So the wander is built ONCE, in doubles, and read as a BUFFER
(`AmbienceVoices.buildBreathBuffer`): two one-pole passes, which is exactly what the
biquad was (a lowpass at Q 0.5 is two coincident real poles), run cyclically
so the loop has no seam. `breathHz` is the source's playback rate now — the
same trick the bed plays on the shared noise buffer — and a rate is nothing a
buffer can be unstable about. Twelve 300-second renders of the shipped code at
48 and 44.1 kHz hold their level end to end.

Two things fell out of it and both are improvements. **`breathRate` is gone**:
the loop is `BREATH_SECONDS / (breathHz / BREATH_WANDER_HZ)`, so the fire's
1.2 keeps its twenty seconds and a slower swell repeats proportionally later,
which is the right way round. And the makeup no longer divides by an ESTIMATE
of the filter's noise bandwidth (4–10% out where it was measured) — the buffer
is normalised to unit RMS, so `BandSpec.breath` and `breathRoarDepth` are
exactly the fraction of their own level that they claim to be.

#### Where water is HEARD, which is not where the rect is

**A lake makes no noise in the middle of itself**, so a `WaterRect` cannot hang
an emitter at its own centre. On Cinderhaven that is wrong twice over: the bay
rect is 1,380 m across, its centre is four hundred metres of open water from
any beach, and it CONTAINS the island — so a listener in the middle of the town
would be at zero distance from the sea. Both failures are one failure: a rect is
an EXTENT and the edge is not in it anywhere.

**So `MapBuilder.waterAmbience` derives the waterline from the FLOOR**, which
is the rule `docs/world.md` already states for Cinderhaven's own generator. It
marches each rect on a `shorelineStep` (6 m) grid and keeps a flooded cell with
an unflooded four-neighbour. Three rules, and each was found by getting it
wrong:

- **Flooded is asked of the whole LIST, not of one rect.** Asked of the terrain
  alone, a pool whose surrounding moor lies below its own surface has no edge
  anywhere and falls silent — Hollowmere's mire did. Asked of one rect's
  bounds, the seam between two rects of one sea reads as a shore, and
  Cinderhaven's water is a pinwheel of eight whose inner four meet in open
  water. Water is the UNION of the rects.
- **Past the floor there is no edge, only the end of the world.** Beyond the
  play square plus its borderland an unflooded neighbour is not a shore, it is
  a query `TerrainField` answered by clamping. Without that rule Cinderhaven's
  outer ring of ocean — which exists only to put a horizon past the fog —
  contributes ~1,300 points of waterline at 2,300 m from anything that can
  hear, to be scanned every frame for the life of the map.
- **A BODY of water is a connected group of rects, not a rect.** How water is
  drawn and what it IS are different questions: the sea is eight rects because
  a rect's bed map is 512 texels a side however big it is and because each one
  stands a reflection probe. Left as eight it would also be RANKED as eight —
  two or three of them win slots together near the island's west coast, where
  their edges meet, and a brazier on the quay behind you loses to a second copy
  of the same water. Rects join when they touch *and* agree what they sound
  like, so a mill race running into a pond stays two things you can hear at
  once.

**Then a body is ONE emitter that MOVES.** `AmbienceSystem`'s emitter is a run
of points rather than a place, it scores itself on the nearest one and hands
`Sfx` that point — a fire is a place and a shore is a line, and the honest way
to hear a line is from whichever part of it is nearest. The nearest point can
jump, and the only place it can is where two points are exactly equidistant, so
the level is continuous across the swap and only the bearing moves.

What the maps actually carry, and what it costs:

| map | bodies | waterline points | `AmbienceSystem.update` | build |
| --- | --- | --- | --- | --- |
| Hollowmere | 3 (creek, bog, mire) | 47 | 0.70 us | — |
| Harrowmead | 1 (the stream) | 147 | 1.60 us | — |
| Sarab | 4 (three wadi pools, the birkat) | 81 | 1.40 us | 0.5 ms |
| Cinderhaven | 1 (the sea) | 1,161 | 2.25 us | 18.2 ms of a 2,230 ms build |

The whole scan is in squared metres with the root taken once per emitter that
survives the reach test, which is what makes 1,161 candidates cost two
microseconds in a frame that also runs in every menu.

**Which of the two a map gets is DECLARED, because flow is not a shape.**
`WaterRect.sound` defaults to `"shore"` — the one optional field on a layout
whose default is not "unaffected", since silent water is a bug and not a
neutral choice — and a map states `"stream"` for water that runs. Geometry
cannot decide it: Hollowmere's creek is 6.6 m wide and Sarab's birkat is 54,
but Sarab's wadi pools are 75 m of standing water and a mountain beck would be
narrower than either. Hollowmere's creek and Harrowmead's stream are the two
that say so.

### Thunder, which is weather and therefore synthesized

A lightning strike (`systems/LightningStrikes.ts`) raises `onStrike` with its
distance and `Sfx.thunder` answers it: a highpassed CRACK for a strike under a
kilometre and a half, then a ROLL of six overlapping lowpassed swells, each
later one lower and quieter, because a stroke is kilometres long and its sound
arrives from the near end first. Six swells rather than one long layer because
the noise buffer is one second long; the reverb send is what joins them. It is
**not positional** — a panned point would put a storm in one ear — and it is
delayed by `distance / speedOfSound`, so flash and thunder are two events the
player counts between. It rides `keep`, like the player's own report, because
a strike is rare and a roll refused by the voice cap in a firefight is the
storm going silent. **The delay is QUEUED in `Sfx` and not scheduled on the
audio clock**, which is the one place a delayed layer here is: a source counts
against `maxVoices` from the moment it is scheduled, silence included, and a
strike 2-5 km off is 6-15 s of silence — six of twenty-four voices held
through a firefight by a sound nobody could hear yet. `thunderStep` (pushed
from `Game.pushLightning`, every state) starts each layer when it falls due,
and `thunderAllOff` drops what is owed when a map is installed. Its channel is `thunder`, under
`ambience`. **It is the rule this section argues, applied**: weather is
filtered noise and never a recording.

### What a prop owes, and what a second kind would

**Three things can carry a sound, and two of them say so beside the LIGHT they
already carry.** A scatter prop names one in `SCATTER_AMBIENCE` — a table keyed
by prop kind, directly beside `SCATTER_LIGHTS` and the same shape (`fireDrum`
is its only row) — and a STRUCTURE names one with `Build.sound(...)`,
`Build.light`'s twin, which puts a `LocalSound` on the structure exactly as
`light` puts a `LocalLight`. `MapBuilder` walks `s.sounds` through the same
rotation and the same origin as `s.lights`, because a placement can be turned
and the brazier on the far side of a watchtower has to end up on the far side
of it.

**The third is a `WaterRect`, and it is the one that names WHAT without naming
WHERE.** Every other carrier is a thing at a point, so stating the id is the
whole of it; a body of water is an area whose audible part is its edge, and
where that edge runs is a question only the floor can answer. So `sound` is on
the rect and the position is not — see below.

**A sound is named by ID, never by reaching for the audio config.** `AmbienceId`
is the union and `MapBuilder`'s `AMBIENCE_KINDS` is a `Record` over it — the
`WEAPON_BUILDERS` pattern, so a second kind does not compile half-added — and
it is the ONE place the world layer and `CONFIG.audio.ambience` meet. That is
what lets a building kit write `b.sound("fire", x, y, z)` beside its `b.glow`
and its `b.light` without knowing the audio config exists: **what is drawn as
burning is heard burning, in three lines that are one object.** The watchtower's
signal brazier is the first structure in the tree to take it.

**The position is taken at BUILD time or not at all.** `MapBuilder` flattens a
scatter prop's placement into its vertices and the merge then takes the mesh
away entirely, so there is no per-prop node left at runtime to hang an emitter
on — the registration is one line beside the light's, and an emitter not
recorded there has no second chance to be. A `LocalSound` also reaches nothing
else: the collision bake has never heard of it, because the server has no ears.

**THE RANKING IS REACHED NOW AND STILL NEVER EXCEEDED, and water is what
changed that.** With drums alone it was never handed a list of one: Hollowmere's
closest two emitters were 56.8 m apart against a `range` of 24. Water is a much
bigger object with a longer reach, so it competes for real. Sampled every 4 m
over each map's playable ground, counting emitters in range at once:

| map | ground within earshot | most at once | share at the cap |
| --- | --- | --- | --- |
| Hollowmere | 56.5% | **3** | 0.75% |
| Greyfen | 65.9% | 1 | — |
| Harrowmead | 23.1% | 2 | — |
| Sarab | 6.7% | 1 | — |
| Cinderhaven | 30.0% | 2 | 0.33% at two |

So the cap of three is TOUCHED on one map and exceeded on none, which is the
answer worth having in both directions: the ranking is exercised in play rather
than only by the synthetic walk above, and no shipped map is losing a sound to
it. The number to watch if a map dresses more water is that Hollowmere column —
and the reason it is 3 rather than 5 is `waterAmbience` joining touching rects
into one body, without which Cinderhaven's sea alone would put two or three
copies of itself in every one of those counts.

**A second KIND is a row in `CONFIG.audio.ambience` and no code, and water
found where the LIMIT of that is.** The kind is still a row — `stream` and
`shore` add no branch anywhere, and `buildAmbience` is one method for a
diesel-and-turbine reason, so the moment it grows an `if` asking which kind it
is holding, that is broken. What the old version of this paragraph got wrong is
what a row can be made of. It said a stream was "the same three layers with the
crackle gate wound shut", and both halves are false: a stream's gurgles are the
crackle mechanism working exactly as designed, and its second hump is a thing
three fixed fields could not express. A second KIND is a row; a second HUMP had
to become a row too.

**What does NOT belong here is the other shape of ambient sound: the random
one-shot** — a frog, a dog, a creaking sign. Those are not a sustained voice and
must not become one. They are one-shots fired by a countdown in the CALLER, the
rule footsteps already obey (`Sfx`'s header: *"footsteps are one-shots fired by
the caller's own gait phase… never by a timer in here"*), and the countdown has
to be in seconds rather than a per-frame probability — a per-frame chance fires
eight times as often at 240 Hz as at 30.

**A kind may state some, and they are still one-shots** (`AmbienceKind.knocks`): the plate that
knocks in a mill, a ropeway's creak, the groan of fjord ice. `AmbienceSystem` counts each row down
in seconds while the emitter holds a voice, and `AmbienceVoices.knock` strikes it through that
voice, so it is where the emitter is and counted against `maxVoices` like any other. **Never a
`sparks` row read slowly**: at a playback rate low enough to be rare, two neighbouring samples of
the noise near full scale hold the gate open the whole way between them, and one event in
twenty-six rang twelve times as loud as the rest.

**Skarnvik's four (`works`, `genset`, `creak`, `ice`) are not fits**, there being no recording
behind them. They were set by rendering against the rows above, at the plateau: the fire is 0.027
rms, a mill's hum and a ship's generator 0.011, the ice 0.010 and a creak 0.004. They are what a
STANDING plant sounds like, because nothing in it is drawn moving.

## The mixer: two faders over every sound, and what each tier is for

`CONFIG.mix` ([`src/config/mix.ts`](../src/config/mix.ts)) is two tables that
multiply. **`groups`** is ten FAMILIES — the weapon in your hands, gunfire out
in the world, reloads and handling, impacts, explosions, footsteps, engines,
ambience, hit feedback, objective stings — and **`channels`** is forty-four
SOUNDS inside them: the rifle, the carbine, the sniper; the reload, the bolt
cycle, the swap; a round on glass against a round on stone. **1 is "as
built"**, and all but two of them ship there: `reload` and `nearMiss` are the
two a live round has moved so far, a magazine change and the crack of a round
going past both having been lost under everything else.

**A fader is a DEVIATION and nothing here is balanced with one.** A sound that
is wrong against ITSELF — one layer of a report against another — is wrong in
`CONFIG.audio` or in `Sfx`, and moving a fader to paper over that puts one
number in front of the argument that set the others.

### Why two tiers and not one

**The coarse tier answers "against the rest of the game" and the fine tier
answers "against its own neighbours", and neither question can be asked with
the other's fader.**

A group fader moves a family and everything it is being compared against
inside that family, by the same amount — which is exactly right for "my gun is
too loud against the village" and exactly useless for "the reload is quiet but
the bolt cycle beside it is fine". Those two are one gesture apart and 0.8
seconds apart in the same round, and no arrangement of family levels can tell
them apart. The same is true of one weapon sitting quiet against the other six.

Going the other way is no better: forty-four sliders with no family above them
means "everybody else's guns are too loud" is nine separate drags that have to
stay in proportion afterwards.

**A GROUP IS A PLACE A SOUND IS HEARD; A CHANNEL IS THE SOUND.** That is why
the player's own report and somebody else's are two groups while a rifle and a
pistol are one group and two channels — and it is why `Sfx.shoot` and
`Sfx.botShot` take the same `ReportVoice` and put it under different families.

**A channel is one thing a player would point at**, which is judgement and
always will be. The four impact kinds are four channels because a round hitting
a man and a round hitting a window are two sounds people have opinions about; a
report's five LAYERS are one channel because nobody has an opinion about the low
roll on its own. The test is whether you could hear the difference and say what
it was.

### The two tiers are not a TREE, and a weapon is why

A weapon is heard two ways and is ONE slider: "the sniper is quiet" is a fact
about the sniper wherever it is fired, and "everybody else's guns are loud" is a
fact about the far field. Different axes. So `CHANNEL_GROUPS` gives each channel
a LIST of the families it is heard in — one for almost everything, both gun
families for the nine weapon channels — and `Sfx` builds a bus per declared
PAIR. One fader value, two places in the graph, and `setChannelMix` writes to
every bus that channel has. The panel draws such a row in both families with a
`⇄` on it, and both copies redraw from the one number.

A pair nobody declared is a pair nothing can play through: `Sfx.bus` returns
null and the layer helpers refuse, the same refusal they make before `unlock`.

### A fader is a NODE, and it has to be TWO of them

Each bus is a `dry` gain and a `wet` gain. **The second is the whole point
rather than symmetry.** `send` taps a layer PRE-panner — which is what lets a
distant shot keep its tail while the panner takes its direct sound away — so
the wet path bypasses anything sitting between a panner and the master. A fader
folded into `vol`, or hung on the dry side alone, would take a sound's direct
level down and leave the village still answering it, and at these send levels a
distant shot is mostly what the village is saying.

Measured on the Windows box with an analyser on `master` and a second on
`reverb`, firing the sniper with its two faders swept (integrated energy over
three shots per condition, because `shoot` wobbles each shot's playback rate by
±8% and a sampled 7 ms peak swings by a third on that alone):

| family × channel | dry | wet |
| --- | --- | --- |
| 1 × 1 | 103.6 | 46.5 |
| 1 × 0.5 | 53.5 | 22.7 |
| 0.5 × 1 | 54.3 | 23.0 |
| 0.5 × 0.5 | 27.6 | 11.3 |
| 0 × 1 and 1 × 0 | 0 | 0 |

Either tier alone halves it, together they quarter it, and the tail follows on
every row. Two consequences follow from it being a node:

- **A fader is live on the SUSTAINED voices too.** An engine and an ambient bed
  are graphs held open for minutes, so a scalar spent at build time would only
  reach the next one built. `setGroupMix`/`setChannelMix` are `setTargetAtTime`
  writes (10 ms) rather than assignments — a `gain.value` write lands between
  two samples and a slider dragged across a held voice is otherwise a string of
  clicks — and the fire you are standing next to moves with the slider.
- **The bus is a LOCAL and never a field on `Sfx`.** Every public method here
  reads its bus on its first line and hands that local to every layer it
  builds. A field would be wrong for any gesture that finishes on a timer —
  `capture` schedules its second tone 130 ms later, by which time a field is
  holding whatever went off in between — and it is the kind of wrong that is
  silent.

**One caution when introspecting this from a script**: a `GainNode` with no
live source upstream is not pulled by the render graph, so `gain.value` freezes
at whatever it read when it last WAS pulled. The automation is scheduled and
correct; it has simply not been evaluated. Play something through the bus
before believing a reading.

### Who names a channel

A channel that belongs to a THING is stated on that thing, for the reason
`ReportVoice.sample` is: the caller says what it is and this file says what
that sounds like.

- **`ReportVoice.mix`** — the seven kit weapons and the cupola gun all three
  hulls mount. Optional, defaulting to the shared `otherGun`, so a weapon added
  tomorrow compiles, is audible and is mixable as gunfire. **It is not
  `ReportVoice.level` restated**: `level` is one of the eight DEVIATIONS from
  the reference report, a claim about the weapon spent on the synthesis and the
  recording alike, where this is what that gun turned out to be worth against
  the other six once they were all in one firefight. Different evidence, and
  this is the one you move by ear.
- **`EngineKind.mix`** and **`AmbienceKind.mix`** — one per powerplant and one
  per bed, so a fourth vehicle or a fourth bed carries its own fader and `Sfx`
  never asks which one it is holding.
- Everything else is named at the one call site that plays it, and `impact`'s
  four are an `IMPACT_CHANNEL` `Record` over the same union the method takes.

### F4: setting them, and writing them back

The panel is [`src/dev/mixer/`](../src/dev/mixer/), dev-only behind the same
dynamic `import()` gate as the map viewer, and it is the reason these numbers can be
set honestly at all: you cannot mix a shooter from a spreadsheet, and the only
useful place to judge a footstep is under fire.

- **It does not take a screen down**, and is no lid either, unlike the
  viewer's `F2` (`docs/states.md`). There is no state
  transition, no map rebuild and nothing to put back — the round carries on
  underneath it, which is the entire workflow. It sits at `z-index: 40`, over
  the whole `src/ui/` ladder, so the menu's ambience and the kit screen's
  weapon can both be mixed with their own screen up.
- **It releases the pointer lock and does not take it back.** Under a lock a
  click reaches no element, so a panel that kept it would be sliders nothing
  can drag; clicking the canvas re-locks and leaves the panel standing. Move a
  slider, go and listen, come back.
- **Families are COLLAPSED by default**, because fifty-one rows open at once is
  a wall rather than a tool. A collapsed family still says that something under
  it has moved (its count goes yellow and gains a `*`), which is what makes
  hiding them safe: the one thing this panel exists to tell you is what you
  have changed.
- **The sliders are in dB** (−36…+12, quarter-decibel steps) because that is
  the unit a mix is argued in, and the value written to the file is the
  multiplier. Clicking a row's readout is its own reset to 0 dB — the gesture
  you want most often and the one position out of 193 a mouse cannot find.
- **Mute and solo are per TIER and they intersect.** Soloing a channel silences
  its neighbours and leaves its family's own fader where it was, which is what
  "let me hear this one thing, in place" has to mean. Both are the PANEL's and
  never the file's: `Sfx.mixGains` answers what a fader is PLAYING at, the
  panel holds what it is WORTH, and it saves the latter. A mixer that saved
  what it was playing would write a zero into `mix.ts` the first time somebody
  soloed a row and forgot.
- **Every channel auditions**, and a weapon auditions TWICE — in your hands and
  then across the street — because that channel is one fader living under both
  gun families and the two are the whole reason it is one fader. World-space
  ones play ten metres out along the eye, since the panner is most of what a
  distance sound IS here; `nearMiss` plays at two, because a round going past
  at ten metres is a different sound entirely. The sustained ones are held for
  three seconds. The engines borrow the DRIVEN voice (`engineOn`) rather than a
  hull's, because `Game.pushHullEngines` stands every hull voice down on any
  frame that did not step the fleet — on a map with no vehicles that is every
  frame.
- **SAVE patches `src/config/mix.ts` and does not regenerate it.** Only the
  value lines in the two tables change and every other byte comes back
  untouched, which is what lets the argument for a family or a sound live in
  the config beside its number instead of being frozen inside a generator. The
  patch is SCOPED to each `export const` block rather than applied to the whole
  file — `CHANNEL_GROUPS` is a third table of the same shape at the same
  indent, and a key appearing in two of the three would otherwise be patched in
  whichever came first. The baseline is READ off disk at save time (`GET
  /__layout?path=…`, the same literal-table lookup the write uses) rather than
  imported `?raw`, so a second save cannot re-apply the first one's numbers on
  top of a file somebody has since hand-edited. A block or a key that cannot be
  found is a refusal, never a partial write. **The block finder is anchored
  with `^`/`$` and not searched for as a literal `\n`**: working copies here are
  CRLF, and a bare newline in the needle finds nothing on the machine the tool
  runs on — which failed as a refusal, so the mixer would never have written at
  all.

**A new family or a new sound is a member of `MixGroup`/`MixChannel`, a row in
`groups`/`channels`, a row in `CHANNEL_GROUPS`, and a label** — and the first
three of those are all that compiles: both tables are `satisfies Record<…>`,
`MIX_GROUPS`/`MIX_CHANNELS` and the panel's `UNDER` are derived from them, and
the panel's `LABELS` and `AUDITIONS` are `Record`s over the unions. It cannot
reach the game half-added.

#### The dev write endpoint it saves through

`vite.config.ts` holds the dev-only write endpoint. It is deliberately outside
`tsconfig.json`'s `include` (the root tsconfig pins its `types`, so no Node
global reaches the browser compile), so it stays trivial and the real logic
lives in `src/dev/mixer/source.ts` under the typecheck. Its `handleHotUpdate`
swallows the mixer's own writes: `mix.ts` has no `import.meta.hot.accept`, so
an update would propagate to `main.ts`, find no accepting module, and
full-reload the page on every save.

**Both sides of that swallow go through `norm`, and they have to.** The written
path comes from `resolve`, which uses the platform's own separators, while Vite
normalises the `ctx.file` it hands `handleHotUpdate` to POSIX ones — so on Windows
the Set was keyed on `C:\...\layout.ts` and probed with `C:/.../layout.ts` and never
matched. Nothing throws and no save fails; the page simply full-reloads on every
save, taking the camera and the whole session with it, which reads as the tool
crashing on save rather than as a path bug — and it cannot reproduce for anyone
authoring on Linux. Normalising both sides rather than adopting Vite's spelling
is what stops the two drifting apart again.

**`vite.config.ts`'s `WRITABLE` stays a literal table — one row, the mixer's.**
Path safety comes from the client's path only ever being *looked up* in it and
never used to build a path, so a regex or a directory listing trades the
guarantee for convenience in the tools here that write to disk.

**That endpoint has one CLIENT and a second ARM, and neither loosens the
table.** The mixer patches `src/config/mix.ts` through it, the one row in
`WRITABLE` (the map editor's rows, three a map, went with it at
`BABYLON_EXIT.md` X5.3c, and the URL keeps the name it gave it); and `GET
/__layout?path=…` hands back a writable file's current text, because a tool
that PATCHES needs the bytes it is patching and the alternative — a `?raw`
import — is frozen at module load and would silently re-apply a stale baseline
after the first save. The GET goes through the *same* literal lookup as the
write, so it can no more read an arbitrary path than the write can reach one.

## The pipeline

```
reference-media/          gitignored — raw session recordings, local only
audio/
  src/<name>.wav          committed MASTER: 48 kHz, 16-bit PCM, as delivered
  <name>.webm             committed OUTPUT of `npm run audio`
  manifest.json           what to cut, from what, to what — and the budget
src/core/samples.ts       the id union and the url table the game imports
src/config/mix.ts         the mixer: ten FAMILY faders, 41 SOUND faders, and
                          the CHANNEL_GROUPS table that pairs them up
src/dev/mixer/            the F4 panel that sets them and patches that file
scripts/ffmpeg.mjs        where ffmpeg is found, and what a MASTER may be
scripts/measure-audio.mjs where the numbers in a `trim` come from
scripts/encode-audio.mjs  `npm run audio` — cuts and encodes every row
scripts/check-audio.mjs   the build gate: stale, budget, wired, present, counted
```

**Every cut below was argued from a measurement, and `npm run audio:measure` is
where those measurements come from.** For most of this directory's life they
were made in throwaway scripts and thrown away, which is the one thing a
committed master and a reviewable `trim` were supposed to prevent — **a
decision nobody can re-run is a decision nobody can review**. It prints the
envelope, the octave bands, the width and the sum, where the onset is against
`Sfx`'s own floor and where the channels stop being correlated; `--row <id>`
measures a shipped row over its own trim, `--against <file>` answers whether a
replacement master is a different take or a longer copy of the one it replaces,
and `--all` prints every row on ONE basis, which is how a row quoting a
whole-master figure against another row's cut figure gets caught. It DECIDES
nothing: what the width exception is for and when a plateau is a room are
arguments, and they are above.

**`--decode` is the half that is not arithmetic.** It boots the real game in
the real browser and asks whether every row decoded, because a container this
repo can encode is not necessarily one `decodeAudioData` accepts and the fetch
is fire-and-forget — nothing in the game complains, and the sound is silently
the synthesis forever. **A new CALLER owes one check that cannot make**: ring
it and watch `Sfx.voices` rise by exactly ONE, since the synthesis it stands in
for is three or four layers and three voices means the sample arm never fired.

**A master is not a file, it is a SOURCE**: thirteen masters carry seventeen rows,
because `reload.wav` is cut twice and `bolt-cycle.wav` four times. `sourceHash`
is per ROW rather than per file, so the two performances have the same hash
repeated across their rows and editing either master restages every cut off it.

**The CUT lives in the manifest, never in the master.** A master is the
recording as delivered; what ships is a `trim` of start, end and fade stated as
numbers a reviewer reads in a diff. A trim baked into a binary is a decision
nobody can see, re-run or argue with — and the trims here are load-bearing.

**Every master in `audio/src/` was GENERATED, with Adobe Firefly on a paid
account**, and "as delivered" means as Firefly delivered it. That is the
provenance the README's license section rests on when it puts these files under
the repository's one license, so **a new master states where it came from**,
here, in the commit that adds it — a sound nobody can say the source of is one
the license cannot be said to cover.

`npm run audio` cuts and encodes every row and writes `sourceHash` and
`decoded` back. `npm run build` runs `scripts/check-audio.mjs`, which refuses:

- a master edited without re-encoding (**the build would ship the old sound and
  the diff would look right**) — the same guard `check-collision.mjs` puts on a
  bake older than its layout;
- a total over the manifest's ceiling;
- an encoded file `samples.ts` does not import, or an import with no row behind
  it — either direction means a shipped sound with no generator, which is the
  problem the pipeline exists to retire.

### The seek has to be an INPUT seek, and it shipped wrong

`-ss` goes BEFORE `-i` in `encode-audio.mjs`, and that is load-bearing rather
than a style. An output seek discards frames AFTER the filter graph has run, so
the graph still sees the master's own timeline while `afade`'s `st` is measured
from the start of the CUT — the fade therefore lands `start` seconds early and
takes everything after it to **digital silence**.

It shipped that way and the failure was invisible, because **a row starting at 0
is unaffected**: five of the first eight rows start at 0 and were always
correct, and the three with a lead were all truncated. The LMG lost the worst of
it — its row above argues for the direct sound running to ~140 ms and a fade
over the next 30, and the file was silent from 90, so 40 of its 130 ms were
gone. The carbine lost its last 20 ms and the mounted gun its last 34. Nothing
in the manifest, the budget or `check-audio.mjs` could see it: the numbers a
reviewer reads are the INPUT, and a diff of the trims looked exactly right.

Input seeking is exact on PCM — there are no keyframes in a WAV — so the fix
costs nothing. **There is no gate on this**, which is the honest state of it: a
filter chain that quietly eats part of a cut is caught today only by decoding
the output and comparing it to the master, which the pipeline does not do.

**`npm run audio` needs ffmpeg and ffprobe on PATH; the build does not.**
`/tools/` is gitignored, so the binaries on one machine are not in the repo.
That is the same bargain `npm run shots` makes by needing a real GPU and a
display: a requirement of the GENERATOR, and a clean checkout never runs it
because the output is committed.

### Never inline a sound

`vite.config.ts` sets `build.assetsInlineLimit` to refuse anything under
`audio/`. Vite's default base64s any asset under 4 kB into the importing chunk,
and the rifle's 3.4 kB report silently landed inside the 7.7 MB entry bundle as
a `data:video/webm` string instead of being emitted as its own hashed file.

That is the wrong side of the distinction the download budget above rests on.
Inlined, every sound is re-downloaded whenever the game's code changes, and
base64 charges 33% on top. At seven files that is 29 kB of nothing; at forty it is
half a megabyte moved from the cache-forever pile to the
re-download-every-deploy pile, for no benefit at all.

### Master conventions

- **48 kHz, 16-bit PCM**, enforced by the generator. Mono or stereo is the
  row's choice. This is checked rather than trusted because git never forgets a
  binary: a 96 kHz 24-bit master is six times the bytes for information
  `decodeAudioData` discards on the way to the context rate, and by the time
  anybody notices it is in the history for good.
- **Normalized to peak near 0 dBFS.** `Sfx`'s `SAMPLE_LEVEL` is the single
  place a recording is levelled against the synthesis, and one number can only
  serve every sample if they all arrive at a comparable level. The fix for a
  quiet recording is the recording.
- **Leave ~1 dB of headroom if you can.** A lossy encoder overshoots: the
  rifle's master peaks at −0.03 dBFS and its Opus decodes at **1.067**. WebAudio
  is float and the master soft clip absorbs it, so this is a note rather than a
  rule.
- Downmixing is `pan=mono|c0=0.5*c0+0.5*c1`, not `-ac 1` — ffmpeg's own matrix
  can sum correlated channels past full scale, and a gunshot's two channels are
  highly correlated.

### Container

**WebM/Opus, 96k**, set in the manifest's `defaults`. Measured on the same mono
shot: Opus 8.0 KB, Vorbis 8.8, AAC 9.3, MP3 11.7 — and identical decoded RAM for
all of them, so this is a download-only decision. All eight formats tried
decoded in Chromium, none with any leading padding.

The container is a cheap bet precisely because of the preference rule above: a
browser that cannot decode it falls back to the synthesized report, which is the
game as it shipped. If iOS is ever confirmed as a target, AAC `.m4a` is
universally supported, 26% larger, and one manifest field away.

**A global lever that is deliberately not pulled**: constructing the
`AudioContext` at 32 kHz would cut every decoded buffer and the graph's CPU by a
third, and the synthesis (which tops out near 5.2 kHz) would not notice — but a
recorded gunshot's crack lives at 15–20 kHz, which is the thing samples are
bought for.

## What each trim is, and why they are all that short

Thirteen masters and seventeen cuts. Ten of the masters are 1.0 s of 48 kHz
stereo as delivered: eight are reports and their cuts run 96 to 180 ms, one is
the launcher's, cut to 326, and one is the tank gun, cut to 210 for a reason of
its own below. `explosion.wav` is 2.0 s and is cut to 950. The two 3.0 s files
are `reload.wav`, which two rows are cut from, and `bolt-cycle.wav`, which four
are. **Between 48 and 95% of every master is discarded**, and the discarded
part is almost always the same thing: a baked room this engine already has one
of. The two PERFORMANCES, the blast and the launcher are the exceptions, and
all four are instructive rather than a lapse — see below.

### The assault rifle, which is the reference

The master is 1.0 s. **The shipped cut is 161 ms**, from 0 to 161, and what the
other 839 ms is has changed THREE times — which is the most useful thing about
this row.

**The master this row was written for** was one round with a room on it: the
report to 130 ms, a 15 dB cliff, a nearly flat plateau at −18 to −24 dB out to
385, then a slow decay to −68. That tail measured a **crest factor of 6 dB with
no window 5 dB above it** — dense noise, no discrete reflection, no mechanism —
so cutting at 150 lost nothing, and shipping it would have been wrong four ways,
all four about this engine rather than about the recording. `Sfx` already
answers every gunshot with a **shared `ConvolverNode` on a send**, which costs
no voice and no per-shot memory. A baked room would double-reverb the shot; put
one fixed room on six maps that include a desert town and a harbour at night;
defeat `botShot`'s reverb send climbing with distance, which is what makes a
shot across the valley "nearly all tail"; and hold a voice for 865 ms instead of
150, at up to eighty shots a second.

**The second master was a BURST**: a 23 ms lead with a mechanical tick in it,
then three rounds 90 and 91 ms apart, the second only 3.4 dB under the first
above 4 kHz. It was cut 21–111, the trough in front of the first round to the
trough in front of the second — the carbine's rule arriving on the reference
gun.

**The third master was a CRACK and then a BOOM**, 14 ms apart after 3 ms of
silence, and it was cut 2–77: in front of two high-band arrivals at 79 and 104
ms, the second BRIGHTER above 8 kHz than the crack it followed. A reflection
cannot come back brighter than its direct sound, so neither was the room.

**The master in the tree now is a CRACK RIDING a BOOM**, and it is the first
cut here that was set by EAR against the measurement rather than by it:

- 0 ms — **the file opens on the shot.** The first millisecond is already over
  `Sfx`'s −54 dBFS floor and the first sample is −42 dB, so there is no lead to
  cut and no trough to cut in, and none is needed: a −42 dB first sample
  cannot click under a report at full scale 2 ms later.
- 0–30 ms — **the crack**, the band above 8 kHz at −14 to −18 dB, while the
  band under 150 Hz arrives from ~16 ms.
- 16–146 ms — **the boom**, at full scale by 38 and held there as a heavy
  flutter of ~8.5 ms half-cycles, while above 8 kHz the report decays to −58
  by 58.5.
- 59.2 ms — a zero crossing of that flutter, −22 dB peak in its half
  millisecond, with the 8 kHz band in its trough. **The measured cut ended
  here.**
- 59–64 ms — the band above 8 kHz climbs 20 dB, then at 67 it steps **13 dB in
  half a millisecond**, to −18 by 69: within 4 dB of the crack it follows,
  after 40 dB of decay.
- 161.2 ms — the flutter's last zero crossing, −27 dB peak in its half
  millisecond. **The shipped cut ends here.**
- ~160 ms on — the waveform goes irregular and the channels come apart (r 0.49
  at 160, a late field by 180) under a −12 to −20 dB tail: the room.

The arrival is 67 ms after the crack, which is not this weapon's 106, so it is
either a further round at somebody else's rate or the action cycling — and by
rules 1 and 2 below both readings cut in front of it, at 59. **That cut shipped
and sounded CUT OFF in a live round**: its fade landed in the middle of a body
still at full scale, which is a gun with its low end amputated rather than a
short report. So the row keeps the arrival — the one report here that does —
and ends where the BOOM ends, at the flutter's last zero crossing, with a
30 ms fade over its last three half-cycles from 131, where it is already
falling. **If sustained fire ever reads as a double tap, that arrival is the
cause and 59 is the fallback.** The rules below are the default and the ear is
allowed to overrule one; what it may not do is overrule it silently, which is
why the measurement is still written down here.

Octave for octave over the cut, each against its own RMS, this take is 2–3 dB
up on the last from 1 to 4 kHz, 5 at 8k and 11.5 at 16k, and 2–4 dB down under
63 Hz — a brighter, harder crack on a body of about the same weight — and its
level lands inside the spread the last cuts shipped at: 0.547 RMS mono over
the cut against 0.518 and 0.483, measured the same way, so `SAMPLE_LEVEL` does
not move.

**The general rule survived all three replacements and the row's own numbers
did not: a sample is the DIRECT sound, the room is the game's, and what a
sample may contain is one call's worth of sound.** A master is a fact about a
file rather than about a weapon, so a replaced one re-opens the trim, the
channel count and the level together — the first swap took this row from
stereo to mono, for the reason under rule 1 above, the second from a 23 ms lead
to none, and the third from 75 ms to 161.

### The other six, and the three rules they added

The rifle's ORIGINAL cut needed one test — where does the report end — because
that master handed one over: a 15 dB cliff at 130 ms with a flat plateau after
it. The six that followed each broke that in a different way, and each break is
a rule rather than a detail of one file. (The rifle's replacement master then
broke two of the three itself, which is why its row above reads like theirs.)

| id | weapon | cut | of master | what the trim is fighting |
| --- | --- | --- | --- | --- |
| `assaultRifle` | rifle | 0 – 161 ms | 16% | the room from ~160 — **by ear**: it KEEPS a bright arrival at 67 |
| `burstRifle` | carbine | 24 – 120 ms | 10% | **a second and third ROUND**, and a 32 ms lead |
| `smg` | SMG | 0 – 140 ms | 14% | a discrete arrival at 152 ms |
| `dmr` | DMR | 0 – 180 ms | 18% | an early field from 160, a late arrival at 224 |
| `sniperRifle` | sniper | 0 – 130 ms | 13% | **no cliff anywhere in the file** |
| `lmg` | LMG | 40 – 170 ms | 13% | a 50 ms lead, then low roll the room was holding |
| `pistol` | sidearm | 0 – 125 ms | 13% | a floor from 130, a late arrival at 220 |
| `mountedGun` | all three hulls' `mg` | 34 – 146 ms | 11% | a 28 ms mechanical lead, then room |
| `rocketLauncher` | the AT launcher | 4 – 330 ms | 33% | a 4 ms lead, then room from 320 |
| `magOut` | every weapon's reload | 172 – 334 ms | 5% | **a second gesture 140 ms in front of it** |
| `magIn` | every weapon's reload | 2712 – 2986 ms | 9% | nothing — the master was already dry |
| `boltLift` | the bolt gun's cycle | 56 – 292 ms | 8% | **the beat in front of it**, which is 0.16 of a shot |
| `boltBack` | the bolt gun's cycle | 476 – 686 ms | 7% | nothing — it is one gesture, ends and all |
| `boltHome` | the bolt gun's cycle | 2544 – 2758 ms | 7% | nothing |
| `boltLock` | the bolt gun's cycle | 2814 – 2962 ms | 5% | nothing |
| `explosion` | **every blast there is** | 0 – 950 ms | 48% | a step at 900, then the SUM |
| `tankCannon` | the tank's main gun | 0 – 210 ms | 21% | **the MONO SUM**, and an arrival at 220 |

**1. A master of a BURST weapon is a burst — and so, it turns out, is a master
of an automatic one.** `Sfx.shoot` is called once per ROUND — the carbine's
three leave 50 ms apart and each one is its own call — so a sample carrying the
burst fires nine shots for every three. The carbine's second round is on its
master at 216 ms at −4 dB and a third rides the tail out past 330; the cut ends
at 120 and none of that is a matter of taste. **The assault rifle's second
master took this rule too** — three rounds 90 ms apart, the same arithmetic on a
weapon whose trigger is not the reason for it — and its third was cut in front
of a bright arrival at 79 ms that was either this rule or rule 2, the cut being
the same whichever it was. (Its fourth has one at 67 and keeps it, by ear; see
the rifle's own section for why and what to do if that ever reads as a double
tap.) This
is the one rule here that is about CORRECTNESS rather than about a room, and it
generalises: what a sample may contain is one call's worth of sound.

**2. A mechanism on the tape is cut whichever end it is on, and the front end
is the expensive one.** Three of the eight masters lead with one (the assault
rifle's second did, 23 ms, and its third and fourth do not). The carbine's
report starts 32 ms into its master, the
LMG's 50 ms into its, and the mounted
gun's 40 ms into its — that last is the plainest of the three, a discrete clack
at 8–16 ms (−6 dB above 4 kHz) followed by near-silence to −61 before the
report arrives. Everything before an onset is −23 to −61 dB of pre-noise.
Shipped whole that is 32 to 50 ms of latency between the trigger and the
sound — a third of the carbine's whole burst, half the LMG's cycle — and it
cannot be recovered downstream, because
`Sfx`'s own `trimSample` only skips what is under −54 dBFS and every one of
these is far louder than that. **Every start point sits in a TROUGH rather than
hard against the onset** (−41 dB at 24 ms on the carbine, −50 at 40 on the
mounted gun; the rifle's fourth take opens on its onset and starts at 0, on a
−42 dB first sample), which is what lets the pipeline stay a
start/end/fade with no fade-in in it: a cut made at a trough cannot click, and
the transient keeps a foot.

The back end is the same rule and is cheaper to get wrong. The SMG's master has
a bolt-shaped event at 152 ms, 40 dB up on the trough in front of it; that
weapon's `actionVol` is **1.55, the highest in the kit**, precisely because a
blowback SMG is mostly the sound of its own bolt — so shipping the recorded one
plays the mechanism twice. Cut at 140. The rifle's third master was the same
cut made earlier and for a stronger reason: its arrivals at 79 and 104 ms were
BRIGHTER above 8 kHz than the report in front of them, so they were the gun and
not the room, and one call's worth of report ended at 77.

**3. A master with no cliff is cut with a FADE, and the fade is measured off
the HIGH BAND.** The sniper's file is one long boom: still only 6 dB down at
296 ms, with no step anywhere and no straight-line decay until ~400. There is
no moment to cut on, so the cut has to be made, and its `fadeOut` is 40 ms —
nearly a third of its length, against the 15–25 ms every other row uses.

**Where to put it is a question the broadband envelope cannot answer and the
band above 4 kHz can.** A shot's high band DECAYS; a room's early field
PLATEAUS. Measured on the seven, that single test placed every cut in this
table:

- the sniper's band is over by ~90 ms and then sits at −21 dB ±2 for the next
  hundred milliseconds — dense early field, so the shot is 0–90 and the fade
  spends 90–130 handing it to the convolver;
- the DMR's stays live between −9 and −20 dB all the way to 156 ms before
  dropping to −26 and going flat, so that report genuinely IS the longest here
  and 180 ms is the master earning it rather than the weapon being indulged;
- the LMG's falls cleanly from −7 dB at 116 ms to −55 by 180 while the
  broadband is still −13, because what is left is low roll — which is
  `report.weight` and `length`'s job, and the shot is not owed it twice.

**The corollary is that a long cut has to be read against the weapon's RATE.**
The SMG ships 140 ms against a 77 ms gap, so two rounds always overlap; the
carbine's 96 ms is the shortest but one in the table because three of its rounds
leave in 0.1 s, which is the same argument `report.length: 0.75` already makes
for it in `config/weapons.ts`. A cut that runs past the next round is a burst
you cannot count. **The rifle is the case where the MASTER decided this instead
of the weapon** on its second and third masters: 90 and 75 ms against a 106 ms gap
were the only report rows that did not overlap their own next round, because
the recording's second arrival was where the cut had to end. The fourth keeps
its arrival and runs 161 ms, 55 past the next round, as the SMG does. Where a
cut stops short of the next round, what fills the gap is the convolver's tail off `report.tail` —
the game's room rather than the recording's.

**4. A master that is a PERFORMANCE is cut to the game's BEATS, and the thing
being fought is not a room.** `reload.wav` and `bolt-cycle.wav` are the two
masters here that are not one event, and between them they carry six of the
seventeen rows. Neither has a tail to hand to the convolver: the first arrived
GATED to digital silence between its gestures, and the second decays 55 to
63 dB monotonically with no plateau anywhere in it over a −72 dB preamp floor,
which is the same test that placed the eight reports saying the same thing. So
both are already the direct sound, and what has to be discarded is TIME.

For the reload that is 2.4 seconds of a hand FETCHING a magazine, which is real
and is not the game's: `Sfx.reload` places its beats as FRACTIONS of a
weapon's `reloadTime`, from a 1.05 s sidearm to a 3.4 s machine gun, and no
take is the length of all seven. It reads those fractions from
`CONFIG.viewmodel.reload` rather than restating them, and it is told how the
reload ENDS (`Player.reloadCue`): a tactical one closes no action and plays no
last beat, and a dry bolt gun opens and shuts its bolt on `bolt-cycle.wav`'s own
four cuts at the two ends of the reload — still two recorded mechanisms, the
second heard in two places.

The same argument cuts inside the removal. That gesture is two events 140 ms
apart with a −65 to −71 dB trough between them — the catch pressed and the
magazine rocking loose at 24–135 ms, then it stripped clear at 175–330, ending
on the master's loudest moment at 0 dBFS at 249. **Shipped together they would
agree at exactly one reload speed**: the pair is a fixed 140 ms apart while the
beats they answer to are 189 ms apart on the sidearm and 612 on the LMG. So the
catch is cut and stays the clack it always was, and `magOut` is one beat's
worth of sound — which is the burst rifle's rule (`what a sample may contain is
one call's worth of sound`) read one level down.

**And `magIn` is the row that made PEAK scheduling the rule for a mechanism.**
A magazine going home is an ARRIVAL, with 188 ms of it rising and rocking into
the well ahead of the slap, and `CONFIG.viewmodel.reload` draws exactly that
approach — offered to the mouth at `fresh.index`, driven home by `magSeat`.
`Sfx` starts the file
`MAG_IN_PEAK / actionPitch` before the beat so the recorded slap lands on the
drawn one; scheduled by its start it would arrive 188 ms late. **Those offsets
are measured off the trims in this table**, which makes a `trim.start` here and
a constant in `Sfx.ts` one decision in two files — the same contract the beats
already have with `CONFIG.viewmodel.reload`.

### The bolt cycle: one performance, four rows, and where the travel went

`bolt-cycle.wav` is that same argument at four beats instead of two, and it is
the one place a recording replaces a gesture's TRAVEL rather than only its
arrivals. The take is four gestures in two pairs — the handle lifted
(12–292 ms) and the bolt drawn to its stop (476–688), then **1.86 seconds of
the action held open**, then it driven home (2548–2750) and the handle turned
down (2820–2960) — which is `CONFIG.viewmodel.cycle`'s `lift`, `back`, `home`
and `lock` in the order the viewmodel draws them. Four beats, four rows, 0.808
mono-seconds.

**Why four and not one** is `magOut`'s rule with more to lose. `Sfx.boltCycle`
places its beats as fractions of `shotInterval`, and the take's own beats are a
fixed number of milliseconds apart: shipped whole it would agree with the drawn
gesture at exactly one `fireRate` and at no other, and its 1.86 s hold is not
any weapon's. Cut into four it agrees at every rate, because each row is landed
on its own beat by its own peak.

**The two synthesized SLIDES retire into two of those rows rather than playing
under them**, which is the SMG's rule read from the other end — a mechanism must
not be played twice, whichever half of it is the recording. `boltBack` carries
115 ms of the bolt travelling ahead of the rear stop and `boltHome` 133 ms of it
running forward over the magazine, so each sweep now lives inside its beat's
fallback arm. The recorded pair also does for free what the synthesized pair was
shaped to do: the opening one brightens to 46% of its energy above 8 kHz at the
stop, the closing one arrives at a 5.1 kHz centroid, because one ends on air and
the other on a locked breech.

**`boltBack` also swallows the CASE**, which is a fifth synthesized event and
not a fourth beat. The synthesis puts the stop at 0.42 and the brass at 0.47
because filtered noise cannot be steel and a cartridge case at once; on the tape
they are the same millisecond, and that 46% above 8 kHz is what the brass is.

**`BOLT_LIFT_PEAK` is the tightest scheduling constraint in the directory**, and
it is what set that row's trim. `mechanism` starts a file `peak / actionPitch`
before its beat, so a beat at `f × duration` fits only while
`f × duration ≥ peak / actionPitch` — and `cycle.lift` is 0.16, the shortest
window either gesture has. Cut at the master's own 12 ms onset the approach is
153 ms against the 200 available at the sniper's 0.68 and 0.8/s: nine
milliseconds of room, and any raise to `fireRate` would clamp it and put the
lugs late. The trim starts 44 ms further in, at the −46 dB trough between the
take's first tick and its first hit, which buys 40 ms and holds to a
`fireRate` of 1.0/s. The other five mechanism rows have between two and eight
times that room.

**The four cover the wait, which is what `boltCycle` exists to do.** At the
sniper's rate they play 40–361, 356–632, 654–926 and 852–1035 ms of a 1250 ms
cycle: one 22 ms gap in the whole gesture, and that gap is the bolt sitting at
the rear stop — the one moment in a cycle that genuinely is silent. Everything
is off 165 ms before `cycle.tiltOut[1]` finishes the picture and 215 before the
trigger is live again.

**`mountedGun` is where the rate DECIDED the cut rather than merely bounding
it.** Its 112 ms is the tank cupola's own 111 ms gap at `fireRate: 9` to within
a millisecond, so one round finishes as the next leaves and no two ever stack —
which is the claim `report.length: 0.72` already makes for that gun in
`config/vehicles.ts` ("almost no ring, because the next one is 110 ms away").
The truck's 133 ms gap and the gunship's 118 are looser still, so the tightest
of the three sized it and the other two are free.

### The launcher, and the second report with no weapon behind it

`rocket-launcher.wav` is a 1.0 s master like the eight reports, and its row is
the only one here that is a weapon somebody CARRIES with no `ReportVoice`
behind it: an AT item is `equipmentSetup`'s plain `WeaponSetup` with every
field that would make it a gun set to a constant saying it is not
([`docs/antitank.md`](antitank.md)), so it is voiced by `Sfx.launcher` rather
than by `shoot` and there is nothing here for a `pitch` or a `level` to be a
deviation from. It shares that with `tankCannon` and with nothing else.

**Its 326 ms is the second-longest cut in the directory, and what it is keeping
is the MOTOR.** A launch is the one report in this game whose loudest part is
not at its front. The envelope is full scale to 160 ms, then a knee at 170-190
(-5.3, -7.3, -10.2 dB broadband), then a SECOND shelf at -8 to -11 dB holding
out to 310 - which is the rocket receding, and is the layer `Sfx.launcher`
sweeps its filter UP for while everything else in a launch is a pressure wave
spreading down. From 320 it is a smooth exponential in every band at once
(-13.7 at 320, -16.3 at 400, -21.8 at 500, -33.8 at 700: about 20 dB over the
380 ms after the knee, an RT60 near 1.1 s), which is the room and not the
rocket. The cut ends at 330 on a 50 ms fade laid over the knee - the sniper's
rule again, there being no cliff - and the tail is the convolver's at a send of
1.3, which is the same fraction of its own four layers' sends that `explosion`
and `tankCannon` each take of theirs.

**The start is the trough rule with almost nothing in front of it**: digital
silence to 2 ms (-68 dB), the leading edge at 5, the motor lit by 12, full
scale at 40. Cut at 4 ms - under `Sfx`'s own -54 dBFS floor, so it needs no
fade in and `trimSample` would have found it anyway, and stated in the manifest
regardless, because a trim made by accident downstream is still a decision
nobody can read.

**Nothing bounds the other end**, for the reason the tank gun's row gives:
`muzzleLoad` lays a second and a half of loader across every shot, so the rate
argument that sized `mountedGun` has no work to do here.

**What levels it is `LAUNCH_LEVEL` (0.7)**, the fourth of these constants and
the only one that sits between families rather than naming one: a shoulder tube
is neither a rifle at 0.5 nor a hundred and twenty millimetres at 0.9. Reasoned
the way the other three were - the ignition is a highpass over a noise slice at
0.7 and a highpass passes nearly all of one, so the synthesis peaks near 0.66,
where a blast's crack lands at that same 0.66 but on top of a body and a chest
thump each half again as loud - and the master's own cut measures 0.35 RMS at a
peak of 0 dBFS.

### The two blasts: one file for every explosion, and the cut a downmix made

`explosion.wav` and `tank-cannon.wav` are the last two masters and the only
ones that are not a gun in anybody's hands. The cannon is 1.0 s of 48 kHz
stereo like the eight reports and the blast is 2.0 s, both are essentially
instantaneous (onsets at 4–5 ms, peaks within 16 ms of the head), and both are
cut from 0 — so neither has a lead to recover and neither meets the input-seek
trap above.

**`explosion` is the third reading of "a sample belongs to a ⟨thing⟩", and
here the thing is a BLAST — of which this game has exactly one.** `blastAt`
takes a `power`, the grenade passes 1 and is the reference exactly as the rifle
is for a report, the tank shell is 1.85 of the same eight layers, and the
rocket and the mine each carry their own. So one recording is every explosion
in the game — a grenade, a shell, a rocket and a mine — and `power` is
therefore spent ON the file —
`Sfx.explosion` divides `rate` by `sqrt(power)`, which is playbackRate and so
pitch and length together, and which is precisely what the synthesis does by
hand to its own layers. That is `magOut`'s inversion for `magOut`'s reason: a
per-weapon report has already made its deviation, and a shared recording has
said nothing at all about which blast it is going into.

**This master REPLACED `grenade.wav`, and what it is is the same event
recorded BIGGER rather than a second take of it** — peak cross-correlation with
the old master is 0.15 over the first 500 ms. The two agree to within 2 dB in
every octave below 1 kHz and this one is 4.6 dB darker at 2 and 4 kHz. Where
they part company is the two things the row is for. It runs 2 s against 1,
holding within 8 dB of peak out to 850 ms where the old one was 5 dB down by
520 and −24 by 740. And it gives up the FRONT: 3.6 dB of crest in the first
50 ms against 8.9, with the band above 3.5 kHz sitting 24 dB under the sub band
there against the old master's 16, because it is limited flat where the old one
had a leading edge.

**That trade is the one this game wants, and it is worth writing down because
it is the OPPOSITE of what a report row would choose.** Rule 3 above — sample
the transient, synthesize the body — is a rule about a gun, and it is exactly
what a row with a `ReportVoice` behind it can afford. This row has none: it
stands in for all four layers, `Sfx.explosion`'s crack is 40 ms of a sound that
runs for a second, and a shell plays the file at rate 0.74, where a front
matters least of all. A blast that is SHORT is the one thing no amount of level
fixes, and length is what a `power` of 1.85 is supposed to buy.

**Its 950 ms is the longest cut in this directory by nearly three times, and
the reason is that a blast is not a transient.** The roll holds within 4 dB of
peak to 400 ms and within 8 to 850, then steps down about 5 dB into a −11 dB
shelf at 900. **And that is where the channels COME APART**: r falls from 0.90
at 1050 to 0.28 at 1100 and never settles again, oscillating between 0.12 and
0.90 through the rest of the file where the cut in front of it averages 0.88.
That is a room's late field decorrelating — the same test that set
`tankCannon`'s end one paragraph down, and the same test read the other way
that says the 950 ms in FRONT of it is not a room at all. **It is a MEAN and
not a floor**, and the distinction is here because the first version of this
paragraph claimed the correlation stayed under 0.6 after 1100 and it does not:
`npm run audio:measure -- --row explosion` is what caught that, which is most
of the argument for having it. The level agrees, another 6 dB down at
1100. So the cut ends in front of both, on a 120 ms fade over live material
because there is no cliff to cut on (the sniper's rule, spent on 13% of the
file — which is what the row it replaces spent it on, to the percent).

**Nothing in what is kept is there for the shared convolver to fight**, and the
roll is kept because it HAS to be: a sample stands in for all four layers of
`Sfx.explosion` and there is no `ReportVoice` behind this sound to hand a roll
back to, which is the one thing separating it from the LMG's row. What the
convolver adds is the valley, at a send of 1.3. The last 300 ms is also what
stands in for the synthesized DEBRIS layer, which goes with the other three;
`BlastDebrisSystem` still draws the rubble. **The SUM costs nothing here**,
which is not automatic and is the next paragraph's whole subject: the mono
downmix measures 0.17 dB under the channel average across the cut.

**`tankCannon` is the other half of the same coin: `Sfx.cannon` is a report
with no row in `CONFIG.weapons` behind it**, no magazine and no `ReportVoice`,
so it is a deviation from nothing at all — which it shares with the launcher
above and with nothing else. Its direct blast runs 0–120 ms with every band live at a
centroid of 150–270 Hz; from 130 it is pure low roll (everything above 400 Hz
falls 12–17 dB by 160 while 20–120 Hz holds −16 to −21 out to 210, centroid
93–120); and at 220–235 there is a discrete arrival, the band above 3.5 kHz
14 dB up on the trough in front of it with nothing under 120 Hz in it — a hard
reflection off something about 37 m away, which is the room. Its roll is kept
for the grenade's reason and cut at 210, in the trough 10 ms in front of that
arrival, with a 35 ms fade. Nothing bounds it from the other end: the gun fires
every few seconds, so the rate argument that sized `mountedGun` has no work to
do here.

**And the mono downmix is what actually set that end**, which is the rule this
pair added to the directory. See the width note under rule 1 above: past 230 ms
the master's channels go negatively correlated (r = −0.84 at 240), so the sum
cancels rather than narrows, and a longer cut would have arrived thinner in the
game than it measures on disk. **A stereo master is measured for what the SUM
does to it as well as for what the width is worth.**

**What levels them is `BLAST_LEVEL` (0.9) rather than `SAMPLE_LEVEL`**, and the
third constant is there for `MECHANISM_LEVEL`'s reason: a blast is not a report
and the two families do not sit at the same place. Measured against the
synthesis these files replace — the crack's highpass passes nearly all of a
noise slice and lands near 0.66, the body's lowpass at 900 Hz leaves about 0.11
RMS of its 1.0, and the chest thump is a sine that peaks at its gain exactly —
a close blast sums to roughly 0.5 RMS at the crack, where a full-scale master
measures 0.4 through its own loud half. So a recorded blast sits just under
unity where a recorded report sits at half. `explosion`'s own `gain` is still
spent on top of it, because how much bigger a shell is than a grenade is the
game's claim and not the recording's.
