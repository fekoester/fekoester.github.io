---
updated: '2026-12-14'
description: 'Networks of SNIPER oscillators: where the R ≈ 0.3 baseline comes from, why a locked cluster breathes, and a closed formula for periods under Pyragas feedback.'
---

## Oscillators near a SNIPER bifurcation

Most synchronisation studies use the Kuramoto model, in which each oscillator's phase advances at a constant natural frequency (Kuramoto, 1984). Many real oscillators are not like that. Neurons, lasers with injection and some chemical oscillators sit close to a *saddle-node on invariant circle* (SNIPER) bifurcation. There the phase crawls through a bottleneck, where a stable and an unstable fixed point have just collided, and then races around the rest of the cycle. The active rotator (Shinomoto and Kuramoto, 1986) is the minimal model of this. On its limit cycle the phase obeys $\dot\varphi = b - \cos\varphi$: for $|b| < 1$ the oscillator is excitable and rests at a fixed point, and for $|b| > 1$ it oscillates.

Oscillator-Network-Simulation integrates networks of such rotators in Cartesian form, with diffusive coupling and optional Pyragas delayed feedback. I wrote the first version in 2017. The 2026 rewrite found that it had never actually integrated anything (more on that below), so all the results here are from the new code. The post covers three things that follow from the non-uniform phase speed: an analytic explanation of the order-parameter baseline that the page reports, why a locked cluster "breathes", and a closed formula for the periods under delayed feedback that matches the simulation to within 2 % over most of a delay sweep.

## Checking the clock

The period of an uncoupled rotator follows from separating variables:

$$
T(b) = \int_0^{2\pi} \frac{d\varphi}{b - \cos\varphi} = \frac{2\pi}{\sqrt{b^2 - 1}}, \qquad
T \approx \frac{2\pi}{\sqrt{2\mu}} \quad (b = 1 + \mu,\ \mu \to 0^+).
$$

The $\mu^{-1/2}$ divergence is the signature of a SNIPER bifurcation: almost all the time is spent in the bottleneck near $\varphi = 0$. That makes $T(b)$ a sharp test of an integrator, because close to $b = 1$ small errors in the slow region build up over a long period.

<figure><img src="/media/oscillator-networks/post-period.webp" alt="Period against b: analytic curve 2π/sqrt(b²−1) and simulated points that lie on it; the excitable region b below 1 is shaded" width="1283" height="503" loading="lazy" decoding="async" /><figcaption>Period of a single rotator, measured from <code>oscnet</code> runs made for this post (points) against 2π/√(b²−1) (line). <a href="https://github.com/fekoester/Oscillator-Network-Simulation">Source ↗</a></figcaption></figure>

The measured periods agree with the formula to the resolution of the output, which was written every 0.01 time units: 19.6256 against 19.6254 at $b = 1.05$, 9.4721 against 9.4723 at $b = 1.2$, and 2.2215 against 2.2214 at $b = 3$. The integrator is classical RK4. Delayed values at the intermediate stage times $t + c\,h - \tau$ come from cubic Hermite interpolation of the stored trajectory and its derivatives, which keeps the scheme fourth order when $\tau$ is a multiple of $dt$. The one known loss is the derivative jump where the constant history meets the delay equation at $t = 0$. It reappears as a kink at $t = \tau$, and when that falls inside a step it causes a local error of about $10^{-7}$ at $dt = 0.004$.

The 2017 code had none of this. Its final RK4 update ran in a loop `for (i = 0; i < 1; i++)`, so only oscillator 0 ever moved; the other 99 stayed at their initial conditions. The run lasted $1750 \times 0.001 = 1.75$ time units, shorter than the delay $\tau = 2$, so the feedback never switched on. The delayed term used linear interpolation, and the Euler fallback coupled every oscillator to itself instead of to its neighbours. The test suite now checks the analytic period to $10^{-6}$, RK4 convergence order with and without delay, and Pyragas non-invasiveness on the exact periodic orbit.

## Where the R ≈ 0.3 baseline comes from

The order parameter $R = |\langle e^{i\varphi_j}\rangle|$ of an uncoupled network does not fall to $1/\sqrt N$ as it would for Kuramoto oscillators. An oscillator spends time in proportion to $1/\dot\varphi$, so its phase is distributed as

$$
\rho_b(\varphi) = \frac{\sqrt{b^2-1}}{2\pi}\,\frac{1}{b - \cos\varphi}.
$$

Its first circular moment follows from the same integral as the period:

$$
\int_0^{2\pi} e^{i\varphi}\rho_b(\varphi)\,d\varphi
= \frac{\sqrt{b^2-1}}{2\pi}\int_0^{2\pi}\frac{\cos\varphi}{b-\cos\varphi}\,d\varphi
= b - \sqrt{b^2 - 1},
$$

which is real and positive. The sine part vanishes by symmetry, and the cosine integral is $2\pi\big(b/\sqrt{b^2-1} - 1\big)$. Every oscillator is biased towards the bottleneck at $\varphi = 0$. For $b = 2$ the bias is $2 - \sqrt3 \approx 0.27$. Averaged over the experiment's $b_i \sim U(1.7, 2.3)$ it is 0.271. With $N = 50$ independent oscillators, finite-size fluctuations add on top. Sampling each oscillator at a uniformly random time in its own period (using the exact solution $\tan(\varphi/2) = \sqrt{(b+1)/(b-1)}\,\tan(\sqrt{b^2-1}\,t/2)$) gives $\mathbb E[R] = 0.290 \pm 0.092$ over 4,000 draws. The repository's sweep reports $R = 0.294$ at $\varepsilon = 0$. So the baseline is a one-line consequence of the bottleneck, not a sign of residual coupling. It also means that $R$ alone exaggerates coherence for this model. The frequency spread, which the sweep also reports, is the better locking criterion.

## Locking, and why a locked cluster breathes

With 50 oscillators, all-to-all coupling normalised by the degree, and natural frequencies $\sqrt{b_i^2-1}$ between 1.37 and 2.07, the sweep shows the transition between $\varepsilon = 0.4$ and 0.6. There, $R$ rises from 0.597 to 0.926 and the frequency spread drops from 0.2 to $10^{-4}$. I reran $\varepsilon = 0.2$ and $0.6$ and recorded both coordinates of every oscillator.

<figure><img src="/media/oscillator-networks/post-phases.webp" alt="Phases of 50 oscillators on the unit circle at t = 100 for coupling 0.2 (spread) and 0.6 (one cluster), and R(t) for both runs" width="1600" height="500" loading="lazy" decoding="async" /><figcaption>Left and middle: phases at <i>t</i> = 100, coloured by oscillator index. Right: <i>R</i>(<i>t</i>). In the locked run, <i>R</i> oscillates between about 0.84 and 0.97 at the collective frequency. <a href="https://github.com/fekoester/Oscillator-Network-Simulation">Source ↗</a></figcaption></figure>

At $\varepsilon = 0.2$ the phases are spread out but still crowd on one side, as the baseline predicts. At $\varepsilon = 0.6$ they form one cluster, and $R(t)$ does not settle but oscillates regularly. The reason is again the non-uniform speed. In a locked state the oscillators follow nearly the same orbit with small, fixed *time* lags $\delta t_j$. A fixed time lag becomes a phase lag

$$
\delta\varphi_j \approx \dot\varphi\,\delta t_j = (b - \cos\varphi)\,\delta t_j ,
$$

which is smallest when the cluster passes the bottleneck and largest on the fast side, a ratio of $(b+1)/(b-1) = 3$ for $b = 2$. The cluster therefore compresses and stretches once per cycle, and $R$ follows. The snapshot at $t = 100$ happens to catch it stretched ($R = 0.84$). The sweep's value at $\varepsilon = 0.6$, 0.926, is a time average over the second half of the run. For Kuramoto oscillators, whose phases rotate uniformly, a locked state has constant $R$. Here a locked state has a breathing $R$, and comparisons with Kuramoto-type results have to account for that.

## Delayed feedback: one formula for all branches

Pyragas control adds $\kappa\big(\mathbf x(t-\tau) - \mathbf x(t)\big)$ to the equations (Pyragas, 1992). The term vanishes on any orbit whose period divides $\tau$, so it can stabilise an orbit without changing it. I swept $\tau$ from 1 to 20 for a single rotator with $b = 1.2$ ($T_0 = 9.47$) and $\kappa \in \{0.1, 0.3\}$, starting from the constant history that `oscnet` uses, and measured the period of the attractor.

<figure><img src="/media/oscillator-networks/post-pyragas.webp" alt="Left: attractor period against delay for two feedback gains, with points following straight line segments that jump between branches. Right: minimal radius of the orbit against delay" width="1543" height="503" loading="lazy" decoding="async" /><figcaption>Single rotator with Pyragas feedback, 78 runs of <code>oscnet</code> made for this post. Lines: the first-order prediction <i>T<sub>m</sub></i>(τ), drawn where the points lie within 2 % of it. <a href="https://github.com/fekoester/Oscillator-Network-Simulation">Source ↗</a></figcaption></figure>

The period follows straight-line segments that jump from one branch to the next. A first-order argument explains every segment. Suppose the attractor has period $T$ and $\tau$ is close to $mT$ for some integer $m$, so that the delay spans about $m$ cycles. Then

$$
\mathbf x(t - \tau) = \mathbf x(t - \tau + mT) \approx \mathbf x(t) + (mT - \tau)\,\dot{\mathbf x}(t),
$$

and the feedback becomes $\kappa(mT - \tau)\,\dot{\mathbf x}$. Moving it to the left-hand side gives $\big[1 - \kappa(mT - \tau)\big]\dot{\mathbf x} = \mathbf f(\mathbf x)$. This is the unperturbed system with time rescaled, so the orbit keeps its shape and only its period changes: $T = T_0\big[1 - \kappa(mT - \tau)\big]$, or

$$
T_m(\tau) = T_0\,\frac{1 + \kappa\tau}{1 + m\kappa T_0}, \qquad \frac{dT_m}{d\tau} = \frac{\kappa T_0}{1 + m\kappa T_0}.
$$

At $\tau = mT_0$ this gives back $T_0$, which is the non-invasiveness. Away from it the period is pulled towards $\tau/m$ with slope $\kappa T_0/(1 + m\kappa T_0)$: 0.49 for $m = 1$, $\kappa = 0.1$, and 0.74 for $m = 1$, $\kappa = 0.3$. The formula has no free parameters. For $\tau \ge 6$ at $\kappa = 0.1$, 26 of 29 measured periods lie within 2 % of one of the branches $m = 1, 2$; the three misses are at the jump near $\tau = 12.5$. For $\tau \ge 4.5$ at $\kappa = 0.3$, 31 of 32 lie within 2 % of a branch $m = 1, 2, 3$. One example: at $\kappa = 0.3$, $\tau = 8.5$ the formula gives 8.753 and the simulation gives 8.753. The right panel shows that the orbit stays on the unit circle exactly where the formula is most accurate, close to $\tau = mT_0$, and deforms as $|mT - \tau|$ grows.

The jumps between branches are a reminder that "non-invasive" does not mean "attracting". At $\tau = T_0$ the original orbit solves the delayed system for any $\kappa$. Yet with $\kappa = 0.3$ and the constant initial history, the rotator ends up on the $m = 2$ branch with period 5.6 and radius down to 0.65, while for $\kappa \le 0.2$ it stays on the original orbit. Which branch wins depends on $\kappa$, $\tau$ and the history. For short delays ($\tau \lesssim 4$) the first-order picture fails altogether, because there $|mT - \tau|$ is never small.

## Limitations

- **One seed per configuration** in the network experiments; the topology comparison (all-to-all, random with $p = 0.1$, ring) is indicative only.
- **Phase definition.** $R$ uses the geometric phase $\operatorname{atan2}(y, x)$, which has the bias derived above. A proper asymptotic phase (isochrons) would remove both the baseline and the breathing, but it is not implemented.
- **The feedback sweep** covers one $b$, two gains and a constant history. The branch formula is first order in $|mT - \tau|$ and says nothing about which branch is stable; that needs a Floquet analysis of the delay equation.
- **Legacy forms.** `--coupling legacy` and `--feedback legacy` reproduce the 2017 right-hand side for comparison, but no 2017 results survive to compare against, since the old code never integrated the network.

## Build and run

```bash
sudo apt install doctest-dev   # only for the tests
make && make test

./oscnet --n 50 --b 2 --b-spread 0.3 --topology all --normalize --init circle --eps 0.6 --t 100 --out run.csv
python tools/plot_run.py run.csv --out run.png
./oscnet --n 50 --b 2 --b-spread 0.3 --topology all --normalize --init circle --t 100 --sweep eps:0:1.5:16
./oscnet --n 100 --b 9 --eps 0.1 --tau 2 --kappa 0.5 --t 50 --out run.csv
```

`--topology` takes `all`, `ring:K`, `random:P` or `file:PATH`, and `--sweep` scans `eps`, `kappa`, `tau` or `b-spread`, printing the mean $R$ over the second half of each run and the spread of mean frequencies. For the feedback sweep above I used single-oscillator runs of the form `./oscnet --n 1 --b 1.2 --tau 8.5 --kappa 0.3 --t 400 --dt 0.002 --init circle --write-y --out run.csv` and measured the period from phase crossings after $t = 250$.

References: Y. Kuramoto, *Chemical Oscillations, Waves, and Turbulence* (Springer, 1984); S. Shinomoto and Y. Kuramoto, Prog. Theor. Phys. **75**, 1105 (1986); K. Pyragas, Phys. Lett. A **170**, 421 (1992).

Code: [github.com/fekoester/Oscillator-Network-Simulation](https://github.com/fekoester/Oscillator-Network-Simulation)
