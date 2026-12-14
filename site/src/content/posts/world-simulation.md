---
updated: '2026-12-14'
description: 'Neural-net organisms on a noise island: the heat and energy budget that decides who lives, why the 2018 version never evolved, and what one parameter changed.'
---

## Organisms that have to earn their keep

World-Simulation is an artificial-life sandbox in the tradition of Polyworld (Yaeger, 1994): simple bodies, each steered by a small neural network, on a grid world where food is scarce and the climate is hostile. Nothing in the code rewards a behaviour directly. There is no fitness function. An organism that eats enough to pay for its body and stays warm enough to function lives long enough to breed, and its children inherit a mutated copy of its brain and body. Everything else is supposed to emerge from that.

I started the project in 2018 and left it with a note in `docs/log.md` that reads, verbatim, "Organisms still don't have a real evolution. Have to find the right parameters." The 2026 rewrite kept the model and its parameters. It fixed the bugs, made runs reproducible from a seed, and measured what happens. This post looks at the model as a set of coupled budgets, heat and energy, because those budgets explain both why the original version did not evolve and why a single parameter change makes it evolve.

## The heat budget

Each organism carries a body temperature $T$, a heat production $P$ and a heat-loss coefficient $k$; both $P$ and $k$ are heritable. With the time factor $h$ = `Heat_time_factor` = 0.07, the update is

$$
T \leftarrow T + h\,P - h\,k\,(T - T_\text{tile}),
$$

a discretised Newton cooling law with a constant source. Its fixed point and relaxation time are

$$
T^\ast = T_\text{tile} + \frac{P}{k}, \qquad \tau = \frac{1}{h k}.
$$

The initial values are $P = 0.058$ and $k = 0.017$, so a body sits $P/k \approx 3.4$ degrees above the tile under it and relaxes there over $\tau \approx 840$ steps. Death comes at $T \le 20$ or $T \ge 42$. The viable range of tile temperatures for an organism that stays put is therefore roughly $16.6 < T_\text{tile} < 38.6$. Land is warmest, at `Opt_temperature` = 32, at a middle height. It cools linearly towards −2 at the top, and water sits near 3. A large part of the island is therefore lethal on a time scale of a few hundred steps, and an organism that wanders uphill or into the sea dies of cold long before it starves.

Temperature also sets performance. The efficiency

$$
\eta = \operatorname{clip}\!\Big(1 - \frac{|T - 37|}{37},\,0,\,1\Big)
$$

scales speed, turning and eating. On the warmest tile the fixed point is $T^\ast = 35.4$ and $\eta \approx 0.96$. At the end of both runs below, the mean body temperature is about 29 (28.6 and 29.2), so a typical organism runs at $\eta \approx 0.78$.

## The energy budget

Per step an organism pays

$$
\Delta E_\text{cost} = c_s\,\text{size}^2 + P + c_m\,w\,v^2 ,
$$

with $c_s = 5\times10^{-5}$ and $c_m = 0.05$; $w$ is 1.5 in water and 1 on land. The outputs lie in $(-\tfrac12, \tfrac12)$ with the default $Y = 1$, so the largest speed is $0.025\,\eta$. At size 1 the size and movement terms then stay below $10^{-4}$. So almost the whole upkeep, 0.058 per step, is heat production. **Heat and energy are the same budget**: an organism that evolves a lower $P$ burns less energy but runs colder, at lower efficiency and closer to cold death. Heat-loss $k$ trades the other way. This is the most interesting trade-off in the model, and it is not visible in the code unless you write out the fixed point.

Eating gives $4\,\eta\,0.15\,(1 - |o_0|)$ energy per step at most, where $o_0$ is the speed output: an organism that runs eats less. At $\eta \approx 0.78$ that is about 0.47 per step, eight times the upkeep, but only while the tile has food. A tile holds on the order of 10 food units (`Max_food_on_tile` = 10, modulated by noise), and an empty tile regrows by

$$
f \leftarrow \min\!\big(f_{\max},\; f + U(0,1)\,(f_{\max} - f)\,g\big).
$$

With the default $g = 9\times10^{-5}$, the expected regrowth of an empty tile is $\tfrac12 g f_{\max} \approx 4.5\times10^{-4}$ food per step, so it takes over 2,000 steps to regain a single unit. Breeding costs 500 energy, which is about 125 food units or a dozen full tiles. The child starts with 250.

## The brain and what it sees

The network is fully connected with `Num_layers` = 3: an input layer, one hidden layer of half the input size, and 5 outputs. The inputs, all in the organism's own frame, are an $R\times R$ view grid of tiles ahead (temperature, food, crowding), the $N$ nearest organisms (relative position, size and colour), and the own body. With $R = 3$ and $N = 4$, that is $3R^2 + 7N + 7 = 62$ inputs, so the network is 62→31→5 with 2,113 weights and biases. The activation is $Y(\sigma(-Xs) - \tfrac12)$, which maps into $(-Y/2, Y/2)$, with $Y = 1$ by default. The outputs are speed, turning, a breed flag (> 0), an unused channel, and an attack flag (> 0). Weights are fixed for life. A child's weights are copied, then each is perturbed by ±15 % with probability $p$ and replaced by a fresh random value with probability $p$ = 0.07.

Before the rewrite, the brain was considerably smaller than it looked. The nearest-neighbour search tested `find(...) != end()` the wrong way round, so it only accepted organisms that were already chosen, and all 28 neighbour inputs were always 0. All layers also read their weights from offset 0, so every layer shared the same weights. The 2018 organisms were blind to each other, with a brain that had far fewer free parameters than its size suggested. The rewrite also found that breeding wrote the child's mutated heat production back into the parent, that a negative efficiency made cold organisms move backwards and eat negative food, and that about half of all new organisms spawned in the sea and froze. Each of these alone could explain a population that does not evolve.

## What 150,000 steps show

The repository has two 150,000-step runs on seed 2. One uses the default `Constants.ini`. The other uses `configs/evolving.ini`, which differs in a single value: `Food_growth_factor` is 0.0009 instead of 0.00009, ten times faster regrowth.

<figure><img src="/media/world-simulation/post-deaths.webp" alt="Stacked horizontal bars of deaths by cause, energy, temperature, attack and age, for the default and evolving runs" width="1413" height="425" loading="lazy" decoding="async" /><figcaption>Deaths by cause after 150,000 steps on seed 2, from <code>results/*.csv</code>. Temperature is the largest cause in both runs. <a href="https://github.com/fekoester/World-Simulation">Source ↗</a></figcaption></figure>

| after 150,000 steps | default | evolving preset |
|---|---|---|
| population | 101 | 1,059 |
| births / respawns | 721 / 1,159 | 8,144 / 33 |
| mean (max) generation | 1.2 (6) | 12.5 (27) |
| deaths: energy / temperature | 822 / 1,029 | 3,002 / 3,372 |
| deaths: attack / age | 27 / 1 | 812 / 32 |

With the default parameters the population sits at the floor of 100 and survives only through random respawns: 1,159 respawns against 721 births. Mean generation 1.2 means the population is mostly first-generation random brains, so selection never gets started. The total food on the map at the end is about 110,900 units in the default run and 106,900 in the evolving one, so globally food is not short. The shortage is local. An organism empties the few tiles it can reach and then has to cross regrowing ground for thousands of steps, while its heat production drains it at 0.058 per step and the terrain threatens to freeze it. With ten times faster regrowth, an emptied tile regains a unit of food in about 220 steps instead of 2,200. Births then outnumber respawns 8,144 to 33, the population settles near 1,000, and lineages reach generation 27.

Both runs die mostly of temperature. In the evolving run, attack deaths rise from 27 to 812, which is what one expects when organisms are dense enough to meet each other and the neighbour inputs actually work. Mean heat production drifts down about 3 % and mean size up about 2 % over the evolving run. Lower $P$ is the direction the energy budget favours, but this is a single run. Without several seeds and a neutral control, such as mutations with selection switched off, drift cannot be ruled out, and I do not claim adaptation.

## Limitations

- **One seed per configuration.** The results are two runs. Any statement about selection needs replicate runs and a neutral baseline.
- **Parameters chosen by hand.** The 2018 parameters were kept on purpose, so the rewrite tests the original model rather than a tuned one. Different parameters would likely tell a different story.
- **Unused capacity.** One of the five outputs does nothing, and the attack is a fixed fraction (`Attack_damage` = 0.2 times size) with no defence. There is no learning within a lifetime; brains change only between generations.
- **Speed.** A spatial hash grid replaced the $O(N^2)$ neighbour queries, and 1,000 organisms run at about 250 steps/s on one core. That is enough for runs of $10^5$ steps, but not for the large parameter sweeps that would settle the open questions.

## Build and run

You need a C++17 compiler. SFML (2.5+ or 3) is needed for the viewer only, and doctest for the tests.

```bash
sudo apt install libsfml-dev doctest-dev     # Debian / Ubuntu
make            # ./wsim (viewer + headless)
make headless   # ./wsim-headless, no SFML needed
make test

./wsim --config configs/evolving.ini --seed 2
./wsim --no-window --steps 150000 --seed 2 --csv stats.csv --every 500
python tools/plot_stats.py "default=stats.csv" --out evolution.png
```

In the viewer, space pauses, the arrow keys change steps per frame, 1/2/3 switch between terrain, food and temperature overlays, and a left click inspects an organism, down to each neuron's activation. One seed reproduces a whole run, because all four of the original unseeded generators were replaced by one seeded generator.

Code: [github.com/fekoester/World-Simulation](https://github.com/fekoester/World-Simulation)
