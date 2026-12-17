# 2-minute video script

Roughly 290 spoken words at a calm pace. The screen cue for each segment is in brackets. Slides: `docs/video_slides.pdf` (1920 × 1080, one page per slide; record full screen at 1080p).

**0:00–0:12 · The problem** [slide 1 for 2 s, then slide 2]
"In electron-beam lithography, the dose you write gets blurred by electron scattering, and the resist develops wherever exposure crosses a threshold. TwinLitho asks for the dose map that prints a given nanopattern."

**0:12–0:35 · The key idea** [slide 3, then slide 4 from "Across eight shape families"]
"The baseline pushes exposure toward a fixed value with squared error. But development is a threshold: a pixel is printed or it isn't. So we only penalise pixels on the wrong side of the threshold, with a small safety margin, and solve with bounded L-BFGS. Across eight shape families, dots go from IoU 0.25 to 1.0, letters from 0.41 to 0.91."

**0:35–0:55 · Benchmark and portal** [slide 5, then slide 6 from "A small U-Net"]
"On the benchmark, held-out IoU goes from 0.32 to 0.93, bowties from 0.80 to 0.98. A small U-Net trained through the simulator with no labels does it in 13 milliseconds. On the host's v2 portal we score 0.97 against 0.76, and 0.98 on shapes neither of us tuned on."

**0:55–1:20 · Is it gaming the scorer?** [slide 7]
"To check, we wrote an independent simulator with physics the planner never saw: gain errors, a blurrier beam, drift, shot noise, diffusion. We're never worse than the host, and the margin clearly helps. But honestly, a 25 percent blurrier beam drops us from 0.94 to 0.69."

**1:20–1:45 · Robust planning and the closed loop** [slide 8]
"So we plan against nine possible processes at once. On a fresh, sealed test set that lifts our worst case from 0.45 to 0.58. The biggest gain is what a lab would do: print a calibration pattern at two doses, fit drift, gain and blur, then plan. In a sealed test on unknown machines that takes us from 0.45 to 0.83."

**1:45–1:55 · Physics check** [slide 9]
"Our own Monte Carlo shows real substrate backscatter spreads over microns: it acts like a gain change, one more reason to calibrate."

**1:55–2:00 · Close** [slide 10]
"Code, per-layout results and a trained model are in the repo. Thanks."
