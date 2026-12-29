# The gait data — its source and licence

How a soldier walks and runs is MEASURED. `scripts/tables/gait-strides.json` is
an average of human strides out of two public gait-laboratory data sets, and
`src/entities/gaitTable.ts` is worked out from it (`npm run gait`). Both sets are
published under the **Creative Commons Attribution 4.0 International** licence
(<https://creativecommons.org/licenses/by/4.0/>), which asks for the credit and
the statement of changes below.

**Running** at 2.5, 3.5 and 4.5 m/s:

> Fukuchi RK, Fukuchi CA, Duarte M (2017). *A public dataset of running
> biomechanics and the effects of running speed on lower extremity kinematics and
> kinetics.* PeerJ 5:e3298. <https://doi.org/10.7717/peerj.3298>. Data:
> <https://doi.org/10.6084/m9.figshare.4543435>

**Walking**, treadmill trials between 0.39 and 1.88 m/s:

> Fukuchi CA, Fukuchi RK, Duarte M (2018). *A public dataset of overground and
> treadmill walking kinematics and kinetics in healthy individuals.* PeerJ
> 6:e4640. <https://doi.org/10.7717/peerj.4640>. Data:
> <https://doi.org/10.6084/m9.figshare.5722711>

**What was changed.** The marker recordings of six runners and six walkers were
reduced to the paths of one ankle, its foot and the pelvis, scaled to the length
of the leg, cut into strides, and averaged over the people and over both legs to
one stride a speed; the walks were interpolated to 0.6, 1.0, 1.4 and 1.8 m/s
(`scripts/lib/gaitLab.mjs`). Those strides were then fitted to the game's own leg
and boot, the boot's path on the ground was replaced by a straight line, and a
sprint was extrapolated from the two fastest (`scripts/fit-gait.mjs`). None of
the recordings themselves is in this repository, and nobody in them is
identified here. The authors have not endorsed any of this.
