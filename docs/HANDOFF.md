# TwinLitho challenge — handoff summary

## The challenge

MIC Hackathon 3 (Dec 15–17, 2026), challenge 3.21 "TwinLitho", host Kenan Elibol (MPI-FKF).
Host repo: https://github.com/KenanElibol/TwinLitho
Deadline: Dec 17, 11:59 PM EST = Dec 18, 5:59 AM Vienna time.
Submission needs: a ~2 min video, a 1–2 page summary, and a public code link with a README.

**The problem.** E-beam lithography on an 80 × 80 nm field at 0.5 nm pitch. A dose map is
blurred by a two-Gaussian point spread function (core ~1.1–1.4 nm at 82 %, halo 13 nm at 18 %),
shifted by whole-pixel beam drift, scaled by a gain, then developed by a hard threshold at
exposure ≥ 1. Given a target shape, find the dose map that prints it. Scored by IoU.

## Our repo

https://github.com/prathampatil/twinlitho-inverse (branch `main`).
**Still private — it must be made public before submitting.**
Local working copy: `/home/user/twinlitho-inverse`. Deliverables also in `/mnt/project-files/twinlitho/`.

### The core idea

The host's baseline fits exposure to 1.4 × target with a squared error. That is the wrong
objective: development is a threshold, so only which side of 1 each pixel lands on matters.
We use a **margin (smooth-hinge) loss**: inside pixels want exposure ≥ 1 + m, outside pixels
≤ 1 − m, with m = 0.10, plus a small dose cost. Solved with bounded L-BFGS-B using the
simulator's own adjoint. Tuned on validation seeds 50–61 only (k = 24, m = 0.10, λ = 1e-3, 200 iters).

### The architecture

Every simulator is wrapped to answer two questions: `forward(dose) → exposure` and
`adjoint(residual) → dose gradient`. The solver, the CNN, calibration and the portal export only
ever call those two, so one loss runs on the host v1 engine, the host v2 engine, a shifted
process, and inside PyTorch training.

### Files

- `tli/solver.py` — the margin loss and `margin_inverse`. The heart of the repo.
- `tli/bench.py` — host splits, nominal/shifted processes, scoring, CSV.
- `tli/cnn.py` — `TorchTwin` (the physics in PyTorch), a physics-loss U-Net trained with no labels.
- `tli/shift.py` — process-shift prior, robust ensemble (dropped), calibration pattern and fit.
- `tli/v2.py` — `V2Sim` adapter for the host's v2 engine, dwell-tick refinement, portal JSON export,
  and a Python port of the portal's own `evaluatePair` scoring.
- `tli/robust.py` — plans against a grid of 9 gain/blur variants (mean or soft worst case).
- `tli/closedloop.py` — two calibration prints, fit drift/gain/blur, then plan.
- `scripts/` — one per experiment; each writes a CSV to `results/` or a figure to `figures/`.
  `external_eval.py` (portal case / unseen sweep / blind), `stress_test.py`, `robust_eval.py`,
  `closedloop_eval.py`, `before_after.py`, `make_figures.py`, `mc_psf.py`, `tune_solver.py`,
  `run_benchmark.py`, `process_shift.py`, `train_cnn.py`, `run_cnn_benchmark.py`.
- `third_party/twinlitho/` — host code, unchanged, pinned at upstream 54b9523.
- `third_party/bse_sim/` — Pratham's Monte Carlo electron package, vendored.
- `tests/test_tli.py` — 5 tests, all pass.

## Results

### Host v1 benchmark (mean IoU: held-out / bowties / shifted process)

| Method | Held-out | Bowties | Shifted | Time |
|---|---|---|---|---|
| Uniform | 0.129 | 0.652 | 0.003 | — |
| Host Physics 35 | 0.320 | 0.795 | 0.082 | 52 ms |
| Host ML | 0.207 | 0.794 | 0.097 | — |
| Margin L-BFGS (ours) | 0.928 | 0.979 | 0.198 | 45 ms |
| CNN (physics loss) | 0.949 | 0.935 | 0.222 | 12.6 ms |
| CNN + refine 20 | 0.954 | 0.985 | 0.223 | 31 ms |
| Calibrated (one test print) | — | — | 0.818 | — |
| Oracle (true process known) | — | — | 0.830 | — |

Our reproduction of the host's Uniform and Physics 35 rows matches their reference CSV exactly.

### Host v2 evaluation portal (`challenge.html` in the host repo)

It scores a pair of JSON files: planned dose (inverse IoU) and the dose after a virtual
instrument rounds it to whole dwell ticks (virtual IoU); the score is the mean. Our
`quantized_refine` snaps the dose to the tick grid, so both scores come out equal.

- Portal default case (SEM PMMA/Si, bowtie seed 2026, 10 pA): host **0.756**, ours **0.967**,
  ours with the robust planner **0.982**. Verified with the portal's own JavaScript in headless Chromium.
- Unseen sweep, 4 presets × (4 host families + crosses, L-bends, letters, polygons) × 3 new seeds:
  host 0.557 / 0.703, ours 0.955 / 0.978 (host families / novel shapes).
- Submission files ready at `/mnt/project-files/twinlitho/portal/` (both the nominal and the
  `robust_` pair). Upload the `_inverse.json` to the inverse slot and the `_digital_twin.json`
  to the digital twin slot.

### Stress test (is it just gaming the scorer?)

`scripts/stress_test.py` scores plans with an **independent FFT simulator**, written separately,
under physics the planner was never told about: gain ±8 %, beam 25 % blurrier, half-pixel drift,
5 % shot noise, 3 % resist threshold variation, 0.5 nm acid diffusion, an 8 % exponential PSF
tail, and all of them together. 176 cases, 16 unseen layouts.

Our method is never worse than the host's. The 5 ties are all at 0 for both (1.5 nm dots under a
blurrier beam, which nothing can print). Removing the safety margin lowers every row, most for a
dose 8 % low (0.82 → 0.68), which is evidence the margin is doing real work.

But the absolute numbers are optimistic: a beam 25 % blurrier takes us from 0.94 to 0.69, and
all errors together to 0.65. The process window (dose scales 0.80–1.20 reaching IoU ≥ 0.9) is
only about ±5 %.

### Robust planner (sealed test)

`tli/robust.py` plans against 9 processes (dose ×0.9/1.0/1.1 × blur ×0.9/1.0/1.3), minimising a
soft maximum. Protocol: 8 settings tried on validation layouts (seeds 12000+, RNG seed 1), a
selection rule fixed in advance froze the winner (wide grid, worst case, margin 0.10) to
`results/robust_choice.json`; the test stage refuses to run without it, then ran **once** on
seeds 13000+ with RNG seed 4.

| | Host | Ours, nominal | Ours, robust |
|---|---|---|---|
| No error | 0.30 | 0.85 | 0.87 |
| Random lab errors | 0.24 | 0.62 | **0.71** |
| Worst of 6 | 0.17 | 0.45 | **0.58** |
| Beam 25 % blurrier | 0.19 | 0.54 | 0.69 |
| Time | 44 ms | 37 ms | 3.0 s |

Costs: 80× slower, and slightly worse on 3 of 16 layouts (worst: an L-bend, 0.91 → 0.84). On a
perfect beam it gives up accuracy on tiny dots (1.00 → 0.94).

### Closed loop (the biggest gain, sealed test)

`tli/closedloop.py`: print a fixed calibration pattern twice (dose 1.3 and 2.2) on the real
machine — two doses are needed because one threshold print cannot separate a dose error from a
blur error — fit drift, gain and blur by grid search (~1 s), then plan robustly around the fitted
values. Each trial is a new hidden machine with lab errors **plus** an unknown whole-pixel drift
(dx −2..+3, dy −2..+2). Validation on seeds 14000+ (RNG 3) froze "calibrate + robust narrow";
the test ran once on seeds 15000+ (RNG 4), 16 layouts × 4 machines.

| Planner | Mean IoU | Worst | Time |
|---|---|---|---|
| Host v2 inverse | 0.23 | 0.19 | 51 ms |
| Ours, nominal (open loop) | 0.45 | 0.30 | 46 ms |
| Ours, robust (open loop) | 0.49 | 0.32 | 3.3 s |
| **Calibrate, then robust plan** | **0.83** | **0.76** | 3.9 s + 2 test prints |

Never worse than any open-loop method on any of the 16 layouts.

### Monte Carlo physics check

Pratham's `bse_sim` at 30 keV in bulk Si: backscatter yield η = 0.163, energy-weighted 0.487,
halo σ ≈ 2.5 µm, only 0.07 % of backscattered energy within 20 nm. So the benchmark's 13 nm,
18 % halo is **not** substrate backscatter. Substrate backscatter instead acts like a
density-dependent gain change of up to ~1 + 0.49 × local density — the same kind of error as the
host's 0.87 gain, and another argument for a calibration print.

### Negative results we report honestly

- The robust **ensemble** in `tli/shift.py` (averaging over drift) *lowers* validation IoU
  (0.45 vs 0.46) and costs 10× the time. Averaging over drift blurs the plan instead of hedging it.
- The robust planner's gains come mostly from errors inside its own grid; on drift and diffusion
  the gain is small or none.
- Worst held-out case: dots seed 103 (1.8 nm dots, IoU 0.81) — near the beam's resolution.

## Figures and deliverables

- `figures/fig1`–`fig4` — the main README figures (method, held-out results, process shift, MC halo).
- `figures/before_after.png` — host vs ours, 8 geometries, target + dose + printed overlay.
  IoU host → ours: lines 0.68→0.99, dots 0.25→1.00, rings 0.35→0.85, bowtie 0.76→0.97,
  cross 0.65→0.98, L-bend 0.60→0.98, letters 0.41→0.91, polygons 0.61→0.92.
- `figures/before_after_robust.png` — nominal vs robust planner, normal beam and 25 % blurrier.
- `docs/SUMMARY.md` and `docs/VIDEO_SCRIPT.md` — **both still describe the pre-robustness state
  and need updating** with the stress test, robust planner and closed loop.
- Explainer page: https://claude.ai/artifact/39CiRBostmbT98gX7yUeXN
- Code map page: https://claude.ai/artifact/E17aDZyB7EgL21ZsKsyPDn

## What is left to do

1. **Make the repo public** (only Pratham can). The submission needs a public link.
2. **Record the ~2 min video** — script in `docs/VIDEO_SCRIPT.md`, needs a refresh for the new results.
3. **Update `docs/SUMMARY.md`** with the stress test, robust planner and closed loop (~20 min).
4. **Submit** via the hackathon form, with the two portal JSONs if they want them.
5. Optional: Valency MCP sponsor prize. Pratham would need to make a free academic account at
   app.valency.io and add it as a **custom** connector (it is not in Claude's directory). Then
   ~1 hour to check our physics claims against real papers and add a cited related-work section.
6. Optional: beam-path optimisation for the v2 digital twin (dwell order, settle time) — the
   host's v2 brief asks for it and we have not touched it.

## Reproducing

Python 3.10+, CPU only, ~25 min total (most of it CNN training). `pip install -r requirements.txt`,
then the scripts listed in the README's Reproduce section. `python -m pytest -q tests` → 5 pass.
A trained model ships at `models/unet_nominal.pt`.

## Conventions

- Commit on `main` as Pratham (`33487517+prathampatil@users.noreply.github.com`), with the
  Co-Authored-By and Claude-Session trailers.
- All tuning happens on validation data; test stages read a frozen choice file and tune nothing.
- Host code in `third_party/` is never edited, so scores stay comparable.
