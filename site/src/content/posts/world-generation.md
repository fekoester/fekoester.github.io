---
updated: '2026-12-14'
description: 'How PWG turns one seed into a continent: fractal noise, rivers that may only flow downhill from their source, a noise-built climate, and towns that split.'
---

## A world from one seed

Games like Dwarf Fortress start with an invented world that has its own geography and its own history. Valleys, deserts and coastlines come first; then peoples settle, found towns and spread until the map fills up. I wrote PWG in that spirit. It is a small C++17 generator in which every step, from the height map to the last town, is driven by one seeded `std::mt19937_64`, so the same seed always produces the same continent and the same history.

The interesting part is not any single algorithm. Every step is crude on its own: noise for the terrain, a greedy walk for rivers, a weighted sum of noise fields for climate, and a coin flip per town and year for history. What makes the result worth studying is how these crude rules interact. This post goes through the pipeline layer by layer, with the actual constants from `include/pwg/world.hpp` and `history.hpp`, and then looks at what the history model does over a longer run than the default 25 years.

## Terrain: noise, a sunken edge and greedy rivers

The height map is FastNoise's fractal Perlin noise (Perlin, 1985; Perlin, 2002) at frequency 0.01 with 6 octaves, sampled on the default 1024×780 tile map. Each octave doubles the frequency and lowers the amplitude, which gives the self-similar, $1/f$-like roughness of real terrain. Raw noise fills the whole rectangle, so the map would just be cut off at its borders. To get a continent, the generator subtracts a linear ramp over the outer fraction $e = 0.2$ of each axis:

$$
h(x) \;\leftarrow\; h(x) - h_{\max}\,\frac{eX - x}{eX}\quad\text{for } x < eX,
$$

and likewise for the other three edges. After that the heights are normalised to $[0,1]$. Tiles with $h < 0.6$ are ocean and tiles with $h > 0.8$ are mountains. For seed 42 this gives 41.95 % ocean and 9.93 % mountain.

Rivers start on mountain tiles. Their number is drawn uniformly from $[0.4m+2,\;0.6m+5]$, where $m$ is the number of mountain tiles divided by 100. Sources must be at least 16 tiles apart. Each river then walks greedily: from the current tile it steps to the lowest of the 8 neighbours that is not already water and lies *below the source height*. It stops when it touches the ocean. If it gets stuck, the dead end becomes a lake.

The comparison with the source height rather than the current height is the one non-obvious choice. With a strict "always go downhill" rule, a river would stop in every small dip of the noise and the map would be full of tiny lakes. Measured against the source, a river can climb out of a dip as long as it stays below where it started, so it tends to reach the sea. The cost is that rivers sometimes run briefly uphill, which a careful eye notices. Seed 42 ends up with 336 rivers.

## Climate from three noise fields

Real climate comes from circulation, latitude and orography. PWG fakes all three with noise. Three domain-warped value-noise fields are generated: wind (frequency 0.015, 2 octaves, warp amplitude 45), heat (0.004, 3 octaves, 35) and rain (0.03, 2 octaves, 20). Domain warping (FastNoise's gradient perturbation) shifts the sample point by another noise field before sampling, which turns round blobs into stretched, frontal shapes.

<figure><img src="/media/world-generation/post-climate-fields.webp" alt="Three panels showing the heat, wind and rain noise fields for seed 42" width="1335" height="418" loading="lazy" decoding="async" /><figcaption>The three raw climate fields for seed 42, before they are combined. Heat has the lowest frequency and sets the large warm and cold regions; rain has the highest. <a href="https://github.com/fekoester/PWG">Source ↗</a></figcaption></figure>

Temperature is a weighted combination of these fields and the height:

$$
T = \text{heat} - 0.15\,|\text{wind}| - 0.75\,|h| - 0.2\,|\text{rain}| - 0.5\,[\text{ocean}],
$$

so altitude dominates and the sea is cool. A latitude term follows. With a fourth perturbed noise field $n$, the code subtracts $\max\!\big(0,\; n + 1 - 1.4\,(Y-y)/Y\big)$, which cools one side of the map more and more, with a ragged rather than straight boundary. Then $T$ is normalised. Moisture is

$$
M = -T - h + 2\,\text{rain},
$$

normalised and then raised by $0.001$ for every fresh-water tile within a 31×31 square around it. A river therefore makes its banks wetter, and a lake does so even more.

Biomes are thresholds on these two numbers:

- Glacier: $T < 0.10$. This includes sea ice.
- Snow: dry land with $T < 0.25$.
- Forest: the wettest 12 % of the remaining non-mountain land.
- Desert: grassland with $M < 0.15$ and $T > 0.2$.
- Grassland: everything else.

For seed 42 after 25 years the shares are:

| Biome | Share |
|---|---|
| Ocean | 41.95 % |
| River or lake | 4.24 % |
| Grassland | 32.74 % |
| Mountain | 9.93 % |
| Forest | 4.99 % |
| Desert | 3.96 % |
| Glacier | 2.00 % |
| Snow | 0.18 % |

Defining forest by a quantile rather than a fixed moisture value is a useful design choice. However wet or dry a seed turns out, the map always gets the same amount of forest. Deserts use fixed thresholds, so their share varies more from seed to seed.

## History: towns that split

Civilisations are placed at one per 25,000 tiles, so the default map gets 31. Each starts as a single town of 20 people on a land tile, at least 35 tiles from the others, and is one of five races (humans, orcs, elves, dwarfs, halflings). The history model then has exactly one rule, applied to every town once per year:

1. The population grows by 10 %: $P \leftarrow 1.1P$.
2. With probability $p(P) = e^{-100/P}$ the town tries to found a daughter town. It picks a random direction and a distance of 25 to 50 tiles. The site must be land and at least 15 tiles from any other town. If the site fails, it tries again, up to 12 times.
3. If it succeeds, the daughter takes a share $s \sim U(0.1, 0.2)$ of the parent's people.

<figure><video src="/media/world-generation/post-history.mp4" poster="/media/world-generation/post-history.webp" muted loop playsinline autoplay width="640" height="488"></video><figcaption>Seed 42, years 0 to 40, one frame every two years. Squares are towns coloured by civilisation. <a href="https://github.com/fekoester/PWG">Source ↗</a></figcaption></figure>

Three consequences follow from this rule, and none of them is written down anywhere in the code.

**Population is conserved by splitting.** The daughter's people are subtracted from the parent, and every town grows at the same rate. So the total of each civilisation is deterministic: $20\cdot 1.1^t$, or 217 people at year 25, for every civilisation and every seed. Randomness decides *where* people live, never *how many* there are.

**Founding has a soft threshold.** $e^{-100/P}$ is tiny for small towns and approaches 1 for large ones. A fresh civilisation of 20 people founds with probability $e^{-5}\approx 0.7\,\%$ per year. Growing at 10 %, it reaches $P = 100$ after $\ln 5/\ln 1.1 \approx 16.9$ years, where the probability is already $e^{-1}\approx 0.37$. This is why maps look almost static for the first decade and then fill quickly.

**Town size has a mean-field fixed point.** Averaging over the share, a town changes by about $\Delta P \approx 0.1P - 0.15\,P\,e^{-100/P}$ per year. This is zero at $e^{-100/P^\ast} = 2/3$, that is at $P^\ast = 100/\ln 1.5 \approx 247$. Towns above that size shed people faster than they grow. Once the size distribution settles, the number of towns rather than their size should take over the 10 % growth.

<figure><img src="/media/world-generation/post-towns.webp" alt="Left: founding probability against years since a town of 20 was founded. Right: number of towns against year for seed 42 up to year 60" width="1543" height="503" loading="lazy" decoding="async" /><figcaption>Left: founding probability for a single town of 20 that never splits. Right: total towns for seed 42 in runs of the headless binary that I made for this post. <a href="https://github.com/fekoester/PWG">Source ↗</a></figcaption></figure>

A 60-year run for seed 42 shows these regimes. The map has 31 towns at year 0, 44 at year 10 and 174 at year 25. Between years 20 and 40 the count grows by about 1.47× every five years, a little below the 1.61× of the population itself, because the size distribution is still filling in. After that, growth slows sharply: 737 towns at year 45, 888 at year 50, 998 at year 55 and 1,113 at year 60, only 1.12× per five years. The population keeps compounding (civilisation 0 has 6,090 people in 55 towns at year 60, exactly $20\cdot 1.1^{60}$), so the slowdown has to come from geography. With 15-tile spacing and only 12 attempts at 25 to 50 tiles distance, a town in a settled region usually finds no free site, so its people pile up instead. In short, the history model ends up limited by space, and the coastline shapes the late map more than the founding rule does.

The two other seeds I ran look similar but not the same. At year 40, seed 7 has 239 rivers and 565 towns, and seed 13 has 175 rivers and 592 towns. More rivers do not mean more towns, because rivers count as water and are not available as sites.

## Limitations

- Civilisations never interact. There is no war, trade, migration or border, and a town of one civilisation can be founded right next to a town of another as long as it is 15 tiles away.
- Growth ignores the land. A town in the desert grows at the same 10 % as one on a river. Moisture is used for drawing the map and for nothing else.
- Rivers do not erode and do not join into larger rivers: a river avoids tiles that are already water and ends only at the ocean or in a lake. Hydraulic erosion would give much more convincing valleys, but it would cost far more than the roughly 1.7 s that a world plus 25 years of history took in my runs.
- The climate is a weighted sum chosen by eye. It looks plausible, but nothing in it is physical; for example there is no rain shadow behind mountains.

## Build and run

The project needs a C++17 compiler and zlib; SFML (2.5+ or 3) is needed only for the viewer, and doctest only for the tests.

```bash
sudo apt install libsfml-dev zlib1g-dev doctest-dev   # Debian / Ubuntu
make                 # ProcWorld (viewer + export)
make headless        # ProcWorld-headless, no SFML needed
make test            # unit tests

./ProcWorld --seed 42 --years 25                                     # viewer
./ProcWorld --seed 42 --years 25 --export map.png --no-window --stats # PNG and biome statistics
```

In the viewer, keys 1 to 7 switch between the full map and the height, temperature, moisture, rain, wind and heat layers, and a right click advances one year. Everything is header-only under `include/pwg/`, so the generator can also be used as a library. The README has a short API example.

Code: [github.com/fekoester/PWG](https://github.com/fekoester/PWG)
