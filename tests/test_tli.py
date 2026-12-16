import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from tli import geometry, metrics, margin_inverse
from tli.bench import twins
from tli.solver import margin_loss
from tli.shift import calibration_pattern, calibrate

nominal, shifted = twins()


def test_solver_respects_bounds_and_beats_baseline():
    t = geometry('rings', 55, 80, 0.5)          # validation seed, not a test seed
    d, info = margin_inverse(nominal, t)
    assert np.isfinite(d).all() and d.min() >= 0 and d.max() <= nominal.process.cap
    ours = metrics(nominal.forward(d) >= 1, t, .5)['IoU']
    base = metrics(nominal.forward(nominal.inverse(t)[0]) >= 1, t, .5)['IoU']
    assert ours > base


def test_gradient_matches_finite_difference():
    t = geometry('dots', 51, 80, 0.5)
    d = np.random.default_rng(1).uniform(0, 2, t.shape)
    v, g = margin_loss([nominal], t, d, 24.0, 0.1, 1e-3)
    i = (40, 41); h = 1e-5
    dp = d.copy(); dp[i] += h
    vp, _ = margin_loss([nominal], t, dp, 24.0, 0.1, 1e-3)
    assert abs((vp - v) / h - g[i]) < 1e-4 * max(1, abs(g[i]))


def test_calibration_recovers_shift():
    pat = calibration_pattern()
    dose = margin_inverse(nominal, pat)[0]
    fit, _ = calibrate(nominal.process, shifted.forward(dose) >= 1, dose)
    p = shifted.process
    assert (fit.dx, fit.dy) == (p.dx, p.dy)
    assert abs(fit.gain - p.gain) < 0.03 and abs(fit.core - p.core) < 0.1


def test_torch_twin_matches_numpy():
    import torch
    from tli.cnn import TorchTwin
    d = np.random.default_rng(0).uniform(0, 4, (80, 80))
    a = nominal.forward(d)
    b = TorchTwin(nominal)(torch.tensor(d, dtype=torch.float32)[None, None])[0, 0].numpy()
    assert np.abs(a - b).max() < 1e-5
