---
updated: '2026-12-14'
description: 'Why the Primordial Particle System needs α = 180°, why nucleation is a rare density fluctuation, and what four 8,000-step runs of my implementation show.'
---

## Life-like structure from one turning rule

Schmickl, Stefanec and Crailsheim (Sci. Rep. **6**, 37969, 2016) proposed a particle model that is almost too simple to be interesting. Every particle has a position and a heading. Every step it counts its neighbours on the left and on the right, turns by an amount that depends only on those two counts, and moves a fixed distance forward. There is no attraction, no repulsion, no internal state and no notion of a cell. Yet from a uniform random start, the system forms compact clusters that grow, move and take up free particles, and the paper reports that they replicate. The paper calls this the Primordial Particle System (PPS).

My first version, written years ago, never showed any of this. It did not even compile, and once it did, the particles behaved like a gas. The rewrite reimplements the paper's model exactly. This post explains why the details matter so much: the 180° turn that makes empty space static, a back-of-the-envelope view of nucleation as a density fluctuation, and what the colour statistics look like over 8,000 steps.

## The motion law, two steps at a time

With $L$ and $R$ the numbers of particles within radius $r$ on the left and right, and $N = L + R$, each particle turns right by

$$
\Delta\phi = \alpha + \beta\,N\,\operatorname{sign}(R - L)
$$

and then moves $v$ along its new heading. The paper's parameters are $r = 5$, $\alpha = 180^\circ$, $\beta = 17^\circ$, $v = 0.67$, on a torus, with particles updated one after another.

The key is $\alpha = 180^\circ$. An isolated particle ($N = 0$) reverses every step: it moves $v$ forward, turns around, moves $v$ back, and is exactly where it started after two steps. Empty space is therefore static. Consider now a particle with a few neighbours. Its first turn is $\pi + \delta$ with $\delta = \beta N s$ and $s = \pm1$. Because it now faces nearly the opposite way, its neighbours have swapped sides, so if $N$ has not changed, the second turn is $\pi - \delta$. The heading returns to its start $\phi_0$, but the two steps no longer cancel:

$$
\Delta p = v\,e^{i\phi_0}\big(1 + e^{i(\pi+\delta)}\big) = v\,e^{i\phi_0}\big(1 - e^{i\delta}\big),
\qquad |\Delta p| = 2v\,\Big|\sin\frac{\beta N}{2}\Big| .
$$

For small $\delta$ this displacement points roughly sideways, perpendicular to the heading. Each particle thus becomes a slow sideways crawler whose speed is set by how many neighbours it has. With three neighbours, $2 \cdot 0.67 \cdot \sin 25.5^\circ \approx 0.58$ per two steps. With one neighbour it is $0.20$. Motion exists *only because of* other particles, which is why particles can gather into stable, self-maintaining clusters instead of streaming past each other.

The old code is a useful negative control here. It integrated the turn as $\phi \mathrel{+}= \Delta\phi\,dt$ with $dt \approx 0.05$, so $\alpha = 180^\circ$ became a 9° turn per step. Isolated particles then walk in wide circles, empty space is no longer static, and no structure forms. It also reset the neighbour count inside the inner loop, so every particle saw at most one neighbour. It computed $\operatorname{sign}(L - R)$ in `unsigned int`, which can never be negative, and with the opposite sign to the paper's. And it derived left and right from `atan(y/x)`, which loses the quadrant. The new code decides the side from the sign of the cross product of the heading and the direction to the neighbour.

## Nucleation as a density fluctuation

The paper colours particles by local density, and the colours work as a phase diagram:

| colour | condition |
|---|---|
| green | otherwise ($N \le 12$; free particles) |
| brown | $13 \le N \le 15$ |
| blue | $15 < N \le 35$ |
| yellow | $N > 35$ |
| magenta | $N_{r=1.3} > 15$ |

A random start at density $\rho$ gives each particle a Poisson number of neighbours with mean $\lambda = \rho\pi r^2$. At the default $\rho = 0.08$ that mean is $\lambda \approx 6.3$, far below the blue threshold. The chance that a given particle starts blue is

$$
P(N > 15 \mid \lambda = 6.3) \approx 8\times10^{-4},
$$

so a 150×150 world (1,800 particles) has about 1.5 blue particles at the start; my seed-1 run had exactly one. Raising the density to 0.12 changes $\lambda$ to 9.4 and the tail probability to 0.032, a factor of 38. A 100×100 world at 0.08 has only 800 particles and an expected 0.66 blue ones.

The repository's nucleation table matches this pattern: 1 of 6 seeds formed structures within 3,000 steps at 100×100 and density 0.08, against 6 of 6 at 100×100 and 0.12 and 6 of 6 at 150×150 and 0.08. The initial tail is only a proxy, since clusters also form later from fluctuations created by the dynamics. Still, the logic is the same: nucleation needs a rare local excess of about $2.5\lambda$, the probability of such an excess rises steeply with density, and the number of chances grows with area. This is why the default world is 150×150 rather than the 100×100 of my first tests.

## Four runs to 8,000 steps

For this post I ran the default configuration (150×150, density 0.08, sequential updates) for 8,000 steps with seeds 1 to 4, recording the colour counts every step with `--stats`.

<figure><img src="/media/primordial-particle-system/post-nucleation.webp" alt="Share of blue plus yellow particles against step for four seeds, rising from zero to about 0.53" width="1413" height="477" loading="lazy" decoding="async" /><figcaption>Share of particles in blue or yellow (clustered) states, seeds 1 to 4, default world. <a href="https://github.com/fekoester/PPS">Source ↗</a></figcaption></figure>

The onset time varies a lot from seed to seed: the first step with at least 100 clustered particles is 75 for seed 1, 328 for seed 2, 576 for seed 4 and 579 for seed 3. The growth rate after onset varies too: the blue count reaches 900 at step 3,081 for seed 1 but only after 5,599 to 6,193 steps for the others. The end state, however, is almost the same in all four runs. At step 8,000 the blue counts are 940, 925, 954 and 925, the yellow counts 23 to 30, and green 775 to 808. That is about 52 % of all particles in clusters and about 44 % still free, whatever the seed. Variable onset with a reproducible plateau is what one expects from a nucleation process followed by growth that saturates once clusters have taken up the free particles within reach.

<figure class="dark"><img src="/media/primordial-particle-system/post-step8000.webp" alt="Snapshot of the particle system at step 8000: blue ring-shaped clusters, some with yellow cores, scattered in a sea of evenly spaced green particles" width="1110" height="1110" loading="lazy" decoding="async" /><figcaption>Seed 1 at step 8,000. Blue clusters, several with a dense yellow core, sit in a sea of free green particles. The green particles are spaced almost on a lattice. <a href="https://github.com/fekoester/PPS">Source ↗</a></figcaption></figure>

The snapshot shows what the counts cannot. Clusters are rings or crescents of blue around a nearly empty interior, often with a small yellow core, and they are surrounded by a region with no green particles at all. The green particles that remain are spaced unusually evenly. A plausible reading from the two-step picture above: a particle with neighbours drifts, so free particles keep moving until each one has almost no neighbours and becomes static. The free phase would then be a frozen, nearly crystalline arrangement, and clusters could grow only by sweeping into it, which would explain the plateau. The paper reports structures that grow and replicate. My runs show the growth; I did not track individual clusters, so they say nothing yet about division rates.

## Limitations

- **Four seeds, one parameter set.** The plateau of about 52 % holds for these four runs at density 0.08; I have not mapped how it depends on density or world size.
- **Colour is a proxy.** Counting blue and yellow particles detects dense regions, not cells. A structure-level analysis, such as clustering particles and tracking clusters over time, would be needed to measure growth and division rates, and to compare them with the paper.
- **Sequential updates.** The default follows the paper's pseudo-code, so the result depends on the update order. `--sync` updates all particles simultaneously; I have not compared the two systematically.
- **Speed.** A cell grid makes each step O(N), at about 2.3 million particle-steps per second on one core. That is enough for the default world, but large worlds over long times will need parallelism.

## Build and run

```bash
sudo apt install libsfml-dev        # the viewer (optional)
make                                # viewer + headless runner;  `make headless` builds without SFML
./PPS                               # window, paper parameters
./PPS --size 200x200 --density 0.12 --seed 3 --scale 4
./PPS --headless --steps 5000 --stats stats.csv                 # colour counts after every step
./PPS --headless --steps 3000 --dump-every 30 --dump-dir frames # particle snapshots
python tools/render_gif.py frames --size 150x150 --out pps.gif
```

The simulation is header-only (`include/pps.hpp`) with no graphics dependency. `--alpha`, `--beta`, `--v` and `--r` change the motion law, `--walls` replaces the torus with reflecting walls, and `--seed` makes runs reproducible. The tests check the left/right geometry, the two-step return of an isolated particle, the grid search against brute force, and that structures emerge at the paper's parameters.

Reference: T. Schmickl, M. Stefanec, K. Crailsheim, *How a life-like system emerges from a simple particle motion law*, Sci. Rep. **6**, 37969 (2016), [doi:10.1038/srep37969](https://doi.org/10.1038/srep37969).

Code: [github.com/fekoester/PPS](https://github.com/fekoester/PPS)
