---
updated: '2026-12-14'
description: 'An ant colony that forages with a single pheromone whose deposit grows with distance from the nest: why that works, and why colony growth comes out linear.'
---

## Foraging without a map

An ant colony finds food without any ant knowing where the food is. Scouts wander, a successful forager marks its way home with pheromone, and nestmates that pick up the trail follow it, reinforcing it on the way. In experiments with Argentine ants this positive feedback is enough for a colony to pick the shorter of two bridges to a food source (Goss et al., 1989; Deneubourg et al., 1990), and the same mechanism became the template for ant colony optimisation (Dorigo, Maniezzo and Colorni, 1996).

Most ant simulations implement this with two pheromones, one meaning "food this way" and one meaning "home this way". I wrote Ant-Simulation in 2017 with a single pheromone instead. Its strength encodes the direction: the further from the nest an ant is when it lays pheromone, the more it lays. In 2026 I rewrote the code, fixed the bugs, and ran a controlled comparison to check that the trails help at all. This post explains why one pheromone is enough, what the experiment shows, and what the colony's growth curve reveals about the search.

## The model

The world is a 160×160 grid with the nest in the centre. Each tile has a 3 % chance of a food pile of 500 to 1,000 units, which means about 768 piles on average; the five seeds used below start with 582,000 units of food on average. The colony starts with 2 ants and the nest makes one new ant for every 150 units delivered. Each ant is in one of three states:

- **Searching.** The ant looks for food within Chebyshev distance 3 and targets the nearest pile. If it sees no pile and there is no pheromone around, it random-walks, changing $x$ and $y$ independently by −1, 0 or +1. If there is pheromone, it steps to one of the 9 tiles around it, its own included, with probability proportional to each tile's pheromone. After 4 to 8 such following steps it takes a 3 to 8 step random-walk break, so that it cannot get stuck on a trail.
- **To food.** The ant walks to the pile while laying pheromone and takes what it can carry, 20 to 33 units, a fixed capacity per ant. If another ant has emptied the pile first, it goes back to searching.
- **To nest.** The ant walks home laying pheromone and drops the food.

## One pheromone, read as a gradient

An ant at Euclidean distance $d$ from the nest deposits

$$
\phi(d) = \phi_0 \cdot 1.25^{\,d}, \qquad \phi_0 = 50 \text{ on the way to food},\; 10 \text{ on the way home},
$$

spread over a 5×5 block: $\phi$ on its own tile, $\phi/3$ within Manhattan distance 2, and $\phi/9$ on the corners. Every tile then loses 25 % of its pheromone per step, and anything below 0.5 is set to 0.

Consider a straight trail carrying uniform traffic. Ignoring the kernel for a moment, a tile's pheromone is proportional to $1.25^{d}$, so the next tile outward has 1.25 times as much and the next tile inward $1/1.25 = 0.8$ times as much. The 5×5 kernel does not change this ratio. Convolution is linear and translation-invariant, and an exponential profile $a^{d}$ along a straight line is an eigenfunction of any such operator:

$$
\sum_{j} K_j\, a^{\,d - j} = \Big(\sum_j K_j\, a^{-j}\Big)\, a^{d},
$$

so the smoothed trail is still exponential with the same base. In an idealised one-dimensional picture where the ant can step back, stay, or step forward with weights $0.8 : 1 : 1.25$, it moves outward with probability $1.25/3.05 \approx 0.41$ and inward with probability $0.8/3.05 \approx 0.26$. That is a mean drift of about 0.15 tiles per step away from the nest, along the trail, towards the food at its end. The bias is weak, but the follower is not trying to find the nest: returning ants walk home directly. It only has to drift outward along an existing trail, and the drift does that.

Two other numbers matter. First, evaporation of 25 % per step gives pheromone a half-life of $\ln 2 / \!-\!\ln 0.75 \approx 2.4$ steps. A trail is therefore not a lasting memory; it exists only while ants keep walking on it. Second, the deposit grows fast: $1.25^{40} \approx 7.5\times10^{3}$, and at the corner of the map ($d \approx 113$) the factor is about $10^{11}$. This is harmless in double precision, but it means that comparisons are only meaningful between neighbouring tiles. A trail far from the nest always outweighs one close to it, whatever the traffic.

## Do the trails help?

The experiment runs the same five seeds for 5,000 steps with pheromone following switched on and off. In the control, ants still lay pheromone but ignore it, so the only difference is the behaviour of searching ants.

| seed | food delivered, with pheromones | random walk only | ratio |
|---|---|---|---|
| 1 | 138,454 | 97,340 | 1.42 |
| 2 | 98,586 | 76,075 | 1.30 |
| 3 | 118,497 | 90,826 | 1.30 |
| 4 | 162,845 | 112,759 | 1.44 |
| 5 | 122,279 | 87,899 | 1.39 |

Following delivers 30 to 44 % more food on every seed, 38 % more on average (128,132 against 92,980 units). At step 5,000 the mean colony has 856 ants with trails and 621 without.

<figure><img src="/media/ant-simulation/post-states.webp" alt="Two panels: share of ants on a food run against step, and colony size against step, with pheromone following (solid) and random walk only (dashed)" width="1542" height="521" loading="lazy" decoding="async" /><figcaption>Mean of the five seeds in <code>results/</code>. Left: fraction of the colony walking to food or home. Right: colony size. <a href="https://github.com/fekoester/Ant-Simulation">Source ↗</a></figcaption></figure>

Two features of these curves are worth explaining.

**Most ants are searching most of the time.** After an initial burst in which the first few ants find the piles next to the nest, the share of the colony on a food run falls to 4 to 6 %. At step 5,000 that is about 52 ants out of 856 with trails and 26 out of 621 without. The trails roughly double the number of ants that are actively carrying food, but the colony as a whole is dominated by searchers.

**The colony grows linearly, not exponentially.** One ant per 150 units would suggest compounding growth: more ants, more food, more ants. Instead, both curves are close to straight lines, at about 26 units per step with trails and 18 without between steps 1,000 and 5,000. Total food is not the limit; by step 5,000 the colony has harvested only 22 % of the food on the map. A scaling argument for diffusive search gives the linear growth. Suppose the colony has emptied a disc of radius $R$ around the nest, so the harvest is $H \approx \rho\pi R^2$ for a food density $\rho$, and the number of ants is $N = H/150$. A searching ant leaving the nest is a random walker and needs a time of order $R^2/D$ to reach unharvested ground, so each ant delivers at a rate of order $c\,D/R^2$. Then

$$
\frac{dH}{dt} \sim N\,\frac{cD}{R^2} = \frac{H}{150}\cdot\frac{cD\,\rho\pi}{H} = \text{const}.
$$

The growing colony and the growing search time cancel exactly, and $H$ grows linearly in $t$. Pheromone following raises the constant by speeding up the return to known piles, but it cannot change the scaling, because a trail forms only after a scout has found a pile by random walk. This is a heuristic, not a fit, but it matches the shape of both curves.

## What the 2017 code got wrong

The rewrite kept the model and its constants, and fixed several bugs that changed the dynamics:

- **The phase timers broke after the first cycle.** The follow and random-walk timers were decremented below zero and compared with `== 0`, so after one cycle ants never switched phase again.
- **Food was created from nothing.** An ant always took its full capacity, even from a smaller pile, and could still collect from a pile another ant had emptied.
- **Food detection was biased.** The range was asymmetric ($-r \dots r-1$), and the ant chose the last pile scanned rather than the nearest.
- **Out-of-bounds reads.** Food detection had no bounds check near the edge, and the random walk allowed `x == width`.

There were also three RNGs seeded with `time(NULL)`; they are now a single seeded generator. Any comparison between the 2017 version and the experiment above would therefore compare different models.

## Limitations

- The gradient trick depends on the nest being the reference point. It works for a single central nest. With several nests, or food that moves, the sign of the gradient would no longer mean anything.
- Following does not use the ant's own heading, so it can step sideways or backwards along a trail. Real ants combine trails with path integration and visual cues.
- The control removes only following, so the 38 % gain measures the value of reading trails, not of laying them. The deposit constants (1.25, 50, 10) were set by hand in 2017 and never tuned.
- Five seeds and one map size. The linear-growth argument predicts how the rate should scale with map size and food density, but I have not tested those predictions.

## Build and run

You need a C++17 compiler. SFML (2.5+ or 3) is needed for the viewer only, and doctest for the tests.

```bash
sudo apt install libsfml-dev doctest-dev     # Debian / Ubuntu
make            # ./ants (viewer + headless)
make headless   # ./ants-headless, no SFML needed
make test

./ants --seed 4                          # viewer; press P to toggle pheromone following
./ants --seed 4 --no-pheromones          # control: searching ants only random-walk
./ants --no-window --steps 5000 --seed 1 --csv stats.csv
```

The CSV columns are `step, ants, delivered, nest_food, food_in_world, carried, pheromone_total, searching, to_food, to_nest`. `tools/experiment.sh` reruns the five-seed comparison, and `tools/plot_foraging.py` plots it. All model parameters are in `ants::Params` in `include/ants/colony.hpp`.

Code: [github.com/fekoester/Ant-Simulation](https://github.com/fekoester/Ant-Simulation)
