# Threshold-aware inverse dose design for e-beam lithography

**MIC Hackathon 3 · Challenge 3.21 TwinLitho (host: K. Elibol, MPI-FKF)**
**Code:** github.com/prathampatil/twinlitho-inverse

## Problem

Electron-beam lithography writes a pattern by depositing dose. Electron scattering blurs it, and the resist develops wherever exposure crosses a threshold. The inverse problem is to find a bounded dose map that prints a given target. TwinLitho scores this on 80 × 80 targets (0.5 nm pixels, 1–4 nm features) by mean IoU on three splits: 12 held-out lines/dots/rings layouts, 8 never-seen bowties, and the held-out layouts under a shifted process (1 nm beam drift, gain 0.87, wider blur) that the planner isn't told about.

## Approach

1. **Margin loss.** The host baseline drives exposure toward 1.4 × target with squared error. That target is unreachable near edges, and it wastes effort on pixels that are already correct. Because development is a threshold, we instead penalise each pixel only when it falls on the wrong side of the threshold or within a margin of it. We use a smooth hinge, softplus(k·z)/k, solved with bounded L-BFGS-B using the simulator's adjoint. Hyperparameters (k = 24, margin 0.10, dose cost 1e-3) were tuned on separate validation layouts.
2. **Physics-loss CNN.** A small U-Net predicts the dose in one pass. It is trained by back-propagating the same margin loss through a differentiable PyTorch copy of the simulator (agreement to within 5e-7), with no dose labels. Optionally, 20 solver steps refine its output.
3. **One-print calibration for process shift.** Expose a fixed calibration pattern (lines of three widths plus dots), read the developed result, fit drift, gain and core width by grid search, then replan. This uses one extra exposure, so it is reported apart from the protocol-compliant results.
4. **Monte Carlo physics check.** Our own validated electron-scattering Monte Carlo (buried-bse) measures how substrate backscatter re-exposes resist on Si.

## Results (mean IoU)

| | Held-out | Bowties | Shift | ms/layout |
|---|---:|---:|---:|---:|
| Host physics, 35 steps | 0.320 | 0.795 | 0.082 | 52 |
| Host ML (+ refine) | 0.207 (0.240) | 0.794 (0.762) | 0.097 (0.069) | 1–12 |
| **Margin solver** | **0.928** | **0.979** | 0.198 | 45 |
| **Physics-loss CNN** | **0.949** | 0.935 | 0.222 | 13 |
| **CNN + 20 steps** | **0.954** | **0.985** | 0.223 | 31 |
| *One calibration print (extra exposure)* | | | ***0.818*** | 49 |
| *Oracle, true process known* | | | *0.830* | |

- Our methods leave no missing contours on held-out layouts or bowties. The host physics baseline misses 4 of 12. Mean contour error falls from 0.79 nm to 0.04–0.08 nm.
- The CNN is more accurate than the solver it stands in for (0.949 vs 0.928) and 3.5× faster. On the unseen bowtie family it needs 20 refinement steps to reach 0.985.
- **Process shift is a measurement problem, not a planning problem.** A 1 nm drift on 2 nm features ruins IoU whatever the dose. Averaging the loss over plausible drifts (a robust ensemble) does not help: 0.25 on the test shift, and 0.45 vs 0.46 on validation, a negative result. One calibration print recovers the drift exactly and gain to within 0.6 %, which lifts IoU from 0.20 to 0.82, within 0.012 of the known-process ceiling. On 8 other prior-sampled shifts it matches the ceiling (0.914 vs 0.914).
- **The 13 nm "halo" is not substrate backscatter.** At 30 keV our Monte Carlo gives a backscatter-to-forward energy ratio of η_E = 0.49 (η = 0.163). The halo spreads over σ ≈ 2.5 µm, and only 0.07 % of it lands inside the 40 nm field. At these scales substrate backscatter is a near-uniform, pattern-density-dependent offset, equivalent to a gain change of up to ~1.5×. That is the same kind of perturbation as the benchmark's process shift, and a physical reason to calibrate per layout rather than trust one fixed model.

## Failure case

The worst held-out layout is a sparse array of 1.8 nm dots (IoU 0.81). The features are close to the 1.1 nm core blur, so each wrong edge pixel costs a lot of IoU (figure 2, bottom row).

## Reproducibility and data use

The host splits, seeds, processes, metrics and timing rule are unchanged, and our reproduction of the host baselines matches their reference CSV exactly. Tuning used validation seeds 50–61 only. The CNN was trained on 2000 layouts (seeds 1000–2999) from the host's own generator, with no bowties. Per-layout CSV, scripts, seeds, a trained model and tests are in the repository. Everything runs on a 4-core CPU in about 25 minutes. Not attempted: the v2.0 drive-mode (dwell-recipe) extension.
