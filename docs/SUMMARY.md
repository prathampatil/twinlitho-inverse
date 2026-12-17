# Threshold-aware inverse dose design for e-beam lithography

**MIC Hackathon 3 · Challenge 3.21 TwinLitho (host: K. Elibol, MPI-FKF)**  
**Code:** github.com/prathampatil/twinlitho-inverse · **Monte Carlo:** github.com/prathampatil/buried-bse

## Problem

Electron-beam lithography writes a pattern by depositing dose. Electron scattering blurs it, and the resist develops wherever exposure crosses a threshold. The inverse problem is to find a bounded dose map that prints a given target. TwinLitho scores this on 80 × 80 targets (0.5 nm pixels, 1–4 nm features) by IoU, on held-out layouts, never-seen bowties, a shifted process the planner isn't told about, and (in v2) an evaluation portal that also rounds the dose to whole dwell ticks.

## Approach

1. **Margin loss.** The host baseline drives exposure toward 1.4 × target with squared error. Because development is a threshold, only which side of it each pixel lands on matters. We penalise a pixel only when it is on the wrong side or within a margin m = 0.10 of it (smooth hinge softplus(k·z)/k, k = 24, dose cost 1e-3), solved with bounded L-BFGS-B using the simulator's adjoint. Tuned on validation seeds only.
2. **One interface for every simulator.** Each engine (host v1, host v2, a shifted process, a PyTorch copy) answers `forward(dose)` and `adjoint(residual)`. The same loss therefore runs everywhere, including inside CNN training and the v2 portal export, where the dose is snapped to the dwell-tick grid so planned and delivered scores match.
3. **Physics-loss CNN.** A small U-Net trained, with no dose labels, by back-propagating the margin loss through the differentiable simulator. Optionally 20 solver steps refine it.
4. **Fast writing.** Remove the faintest shots and re-solve, keeping only cuts that hold the portal IoU; order shots shape by shape to shorten blanked jumps.
5. **Robust planner.** Plans against 9 processes (dose ×0.9/1.0/1.1 × blur ×0.9/1.0/1.3), minimising a soft worst case.
6. **Closed loop.** Print a fixed calibration pattern twice (dose 1.3 and 2.2; one threshold print cannot separate a dose error from a blur error), fit drift, gain and blur by grid search (~1 s), then plan robustly around the fit.

## Results

**Host v1 benchmark (mean IoU).** Our reproduction of the host's baselines matches their reference CSV exactly.

| | Held-out | Bowties | Shift | ms/layout |
|---|---:|---:|---:|---:|
| Host physics, 35 steps | 0.320 | 0.795 | 0.082 | 52 |
| Host ML | 0.207 | 0.794 | 0.097 | 1–12 |
| **Margin solver** | **0.928** | **0.979** | 0.198 | 45 |
| **Physics-loss CNN** | 0.949 | 0.935 | 0.222 | 13 |
| **CNN + 20 steps** | **0.954** | **0.985** | 0.223 | 31 |
| *One calibration print (extra exposure)* | | | ***0.818*** | 49 |
| *Oracle, true process known* | | | *0.830* | |

**Host v2 portal.** On the portal's default case (SEM PMMA/Si, bowtie seed 2026, 10 pA) the host scores 0.756, we score 0.967, and 0.982 with the robust planner, verified with the portal's own JavaScript. Over an unseen sweep (4 instrument presets × 8 shape families × 3 new seeds) the host scores 0.56 on its own shape families and 0.70 on crosses, L-bends, letters and polygons; we score 0.955 and 0.978. Per shape family on unseen portal layouts, the host ranges from 0.34 (dots) to 0.83 (bowties) and we range from 0.92 to 0.99, on all 13 families including five the host never generates (README figures `compare_all.png`, `before_after_all.png`).

**Faster writing on the digital twin.** The host's write-time model charges a 0.1 µs settle per shot, more than the dwell for a whole unit of dose, so shots, not dose, set the time. Our fast planner switches off the faintest shots and re-solves on the rest, keeping each cut only if the portal IoU holds. On 96 unseen layouts it cuts shots from 1418 to 782 and estimated write time from 292 to 223 µs (median −25 %), never losing IoU (0.979 → 0.980). The host's instrument settings are untouched and total dwell (dose) changes by under 5 % at the median; the saving is settle on removed shots. A second check on 60 layouts of five new shape families (spirals, combs, stars, checkerboards, wires with dots) agrees: IoU 0.975 → 0.976, time −27 %. The cost is a little robustness (about −0.01 IoU under lab errors, −0.24 on one checkerboard), so we offer it as an option, not the default. A shape-by-shape serpentine order also cuts long blanked jumps by ~40 %, which matters if a real pattern generator settles only after long jumps (our assumption; the host's score ignores order).

**Stress test: is it just gaming the scorer?** We score plans with an independently written FFT simulator under physics the planner never sees: gain ±8 %, beam 25 % blurrier, half-pixel drift, 5 % shot noise, 3 % resist threshold spread, 0.5 nm acid diffusion, an 8 % exponential PSF tail, and all together (176 cases, 16 unseen layouts). We are never worse than the host (the 5 ties are 0 vs 0, 1.5 nm dots under a blurrier beam). Removing the margin lowers every row, most for a dose 8 % low (0.82 → 0.68), so the margin does real work. But the numbers are honest about limits: 0.94 nominal falls to 0.69 with a blurrier beam and 0.65 with all errors combined, and the dose window for IoU ≥ 0.9 is only about ±5 %.

**Sealed robustness tests.** Every setting below was chosen on validation layouts by a rule fixed in advance and frozen to a file; the test stage refuses to run without it and ran once, on new seeds.

| Mean IoU | Host | Ours, nominal | Ours, robust | Calibrate + robust |
|---|---:|---:|---:|---:|
| No error | 0.30 | 0.85 | 0.87 | |
| Random lab errors | 0.24 | 0.62 | **0.71** | |
| Worst of 6 lab errors | 0.17 | 0.45 | **0.58** | |
| Beam 25 % blurrier | 0.19 | 0.54 | **0.69** | |
| Lab errors + unknown drift (−2..+3 px) | 0.23 | 0.45 | 0.49 | **0.83** (worst 0.76) |
| Time | 44 ms | 37 ms | 3.0 s | 3.9 s + 2 prints |

- The robust planner buys robustness at 80× the time and slightly worse results on 3 of 16 layouts (worst: an L-bend, 0.91 → 0.84); on a perfect beam it gives up some accuracy on tiny dots (1.00 → 0.94). Its gains come mostly from errors inside its own grid; on drift and diffusion they are small or none.
- **Process shift is a measurement problem, not a planning problem.** A 1 nm drift on 2 nm features ruins IoU whatever the dose. The closed loop is the single biggest gain (0.45 → 0.83) and is never worse than any open-loop method on any of the 16 test layouts.

**Monte Carlo physics check.** Our own electron Monte Carlo (buried-bse, built at this hackathon) answered one modelling question: should the dose model include substrate backscatter? At 30 keV in bulk Si it gives backscatter yield η = 0.163 (energy-weighted 0.49), spread over σ ≈ 2.5 µm, with only 0.07 % of it inside 20 nm. So the benchmark's 13 nm, 18 % halo is not substrate backscatter. Real backscatter acts as a pattern-density-dependent gain change of up to ~1 + 0.49 × local density: the same kind of error as the benchmark's process shift, and one more reason to calibrate. With the new secondary-electron model (Lin & Joy 2005), SE escaping the Si add only 0.1-2 % to the resist exposure (SE yield 0.057 at 30 keV), against 49 % from backscatter, so the conclusion stands. This check changed no score; it tells us the host's short-range kernel is the right model at this scale.

**Literature check (via Valency).** Each method has a precedent in optical inverse lithography: resist-image costs (Yu & Yu, Opt. Express 2010), label-free physics-trained networks (Chen et al., Opt. Express 2022), process-robust ILT (Shen et al., Opt. Express 2011), shot-count reduction (Wu et al., Opt. Express 2015). Our contribution is the e-beam benchmark application and its sealed tests. Measured e-beam PSFs follow a power law, not a double Gaussian (Hougs et al., Nanotechnology 2026), so we added a power-law-tail stress test: with 15 % of the energy in the tail, nominal IoU falls 0.95 → 0.92 and the robust plan holds 0.94. Write order affects charging (Mun et al. 2004), so we do not recommend our short beam path. Details and links: `docs/RELATED_WORK.md`.

## Negative results and failure cases

- Averaging the loss over plausible drifts (a robust ensemble) lowers validation IoU (0.45 vs 0.46) at 10× the cost: it blurs the plan instead of hedging it.
- Switching to the nominal planner for small features, to recover the robust planner's occasional loss on tiny dots, does not help: on 32 fresh validation layouts every feature-size threshold scored below always planning robustly (perfect beam 0.922, lab errors 0.740), and features under 2.5 nm also do better robust (0.59 vs 0.51 under lab errors).
- The worst held-out layout is a sparse array of 1.8 nm dots (IoU 0.81), close to the 1.1 nm core blur.

## Reproducibility

Host code is vendored unchanged (upstream 54b9523); splits, seeds, metrics and timing rule are the host's. All tuning used validation seeds; test stages read a frozen choice file and tune nothing. The CNN was trained on 2000 generator layouts with no bowties. Per-layout CSVs, one script per experiment, a trained model and tests are in the repository. Everything runs on a 4-core CPU in about 25 minutes.
