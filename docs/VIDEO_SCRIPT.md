# 2-minute video script

Roughly 270 spoken words at a calm pace. The screen cue for each segment is in brackets.

**0:00–0:15 · The problem** [README title, then figure 2, top-left target]
"In electron-beam lithography, the dose you write gets blurred by electron scattering. The resist then develops wherever exposure crosses a threshold. TwinLitho asks for a dose map that prints a given nanopattern, scored by IoU on held-out layouts, unseen bowties, and a shifted process."

**0:15–0:45 · The key idea** [figure 2, host vs our columns]
"The baseline pushes exposure toward a fixed value with squared error. But development is a threshold: a pixel is either printed or not. So we only penalise pixels on the wrong side of the threshold, with a small safety margin, and solve with bounded L-BFGS. On this ring array, that's the difference between IoU 0.05 and 0.83."

**0:45–1:05 · Results** [figure 1]
"Across the benchmark, held-out IoU goes from 0.32 to 0.93, and bowties from 0.80 to 0.98. We then trained a small U-Net through a differentiable copy of the simulator, with no labels. It reaches 0.95 in 13 milliseconds, and 0.99 on bowties with 20 refinement steps."

**1:05–1:35 · Process shift** [figure 3]
"Under the shifted process, every planner collapses, including ours. The reason is a one-nanometre beam drift on two-nanometre features. Averaging over possible drifts doesn't help either; we show that as a negative result. What does help is what a lab would do: print one calibration pattern, fit drift, gain and blur to it, and replan. That recovers the drift exactly and lifts IoU from 0.20 to 0.82, against 0.83 if you knew the true process."

**1:35–1:55 · Physics check** [figure 4]
"Finally, we ran our own electron Monte Carlo on silicon. Real substrate backscatter at 30 keV spreads over microns, not 13 nanometres. Inside a 40 nm field it acts like a pattern-dependent gain change of up to 50 percent: one more physical reason to calibrate."

**1:55–2:00 · Close** [repo link]
"All code, per-layout results and a trained model are in the repo. Thanks."
