"""Real 64 -> 32 (ReLU) -> 16 (ReLU) -> 10 (Softmax) Neural Network trained on sklearn load_digits()."""

from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

SNAPSHOT_EPOCHS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30, 35, 40, 45]

_CACHED_PAYLOAD: dict[str, Any] | None = None


def _relu(x: np.ndarray) -> np.ndarray:
    return np.maximum(0.0, x)


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=1, keepdims=True)


def _round_matrix(arr: np.ndarray, decimals: int = 4) -> list[Any]:
    return np.round(arr, decimals).tolist()


def train_digits_mlp(seed: int = 42, epochs: int = 45, lr: float = 0.012, batch_size: int = 64) -> dict[str, Any]:
    """Train a real 64->32->16->10 MLP with Adam on sklearn's 8x8 handwritten digits dataset."""
    digits = load_digits()
    X = (digits.data / 16.0).astype(np.float64)  # Normalized [0, 1], shape (1797, 64)
    y = digits.target.astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=360, random_state=seed, stratify=y
    )

    rng = np.random.default_rng(seed)
    # He initialization for ReLU layers, Xavier for output
    W1 = rng.normal(0.0, np.sqrt(2.0 / 64), size=(64, 32))
    b1 = np.zeros(32)
    W2 = rng.normal(0.0, np.sqrt(2.0 / 32), size=(32, 16))
    b2 = np.zeros(16)
    W3 = rng.normal(0.0, np.sqrt(1.0 / 16), size=(16, 10))
    b3 = np.zeros(10)

    params = [W1, b1, W2, b2, W3, b3]
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    beta1, beta2, eps = 0.9, 0.999, 1e-8
    step = 0

    n_train = X_train.shape[0]
    y_train_oh = np.eye(10)[y_train]

    history: list[dict[str, Any]] = []
    snapshots: list[dict[str, Any]] = []

    def _forward(x_in: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        z1 = x_in @ params[0] + params[1]
        a1 = _relu(z1)
        z2 = a1 @ params[2] + params[3]
        a2 = _relu(z2)
        z3 = a2 @ params[4] + params[5]
        probs = _softmax(z3)
        return z1, a1, z2, a2, probs

    for epoch in range(1, epochs + 1):
        perm = rng.permutation(n_train)
        for start in range(0, n_train, batch_size):
            idx = perm[start : start + batch_size]
            xb = X_train[idx]
            yb = y_train_oh[idx]
            bsz = float(len(idx))

            z1, a1, z2, a2, probs = _forward(xb)
            dz3 = (probs - yb) / bsz
            dW3 = a2.T @ dz3
            db3 = np.sum(dz3, axis=0)

            da2 = dz3 @ params[4].T
            dz2 = da2 * (z2 > 0)
            dW2 = a1.T @ dz2
            db2 = np.sum(dz2, axis=0)

            da1 = dz2 @ params[2].T
            dz1 = da1 * (z1 > 0)
            dW1 = xb.T @ dz1
            db1 = np.sum(dz1, axis=0)

            grads = [dW1, db1, dW2, db2, dW3, db3]
            step += 1
            for i, g in enumerate(grads):
                m[i] = beta1 * m[i] + (1.0 - beta1) * g
                v[i] = beta2 * v[i] + (1.0 - beta2) * (g * g)
                m_hat = m[i] / (1.0 - beta1**step)
                v_hat = v[i] / (1.0 - beta2**step)
                params[i] -= lr * m_hat / (np.sqrt(v_hat) + eps)

        # Evaluate epoch metrics
        _, _, _, _, tr_probs = _forward(X_train)
        tr_loss = float(-np.mean(np.log(np.clip(tr_probs[np.arange(n_train), y_train], 1e-9, 1.0))))
        tr_acc = float(np.mean(np.argmax(tr_probs, axis=1) == y_train))

        _, _, _, _, te_probs = _forward(X_test)
        te_acc = float(np.mean(np.argmax(te_probs, axis=1) == y_test))

        history.append(
            {
                "epoch": epoch,
                "train_loss": round(tr_loss, 5),
                "train_accuracy": round(tr_acc, 4),
                "test_accuracy": round(te_acc, 4),
            }
        )

        if epoch in SNAPSHOT_EPOCHS or epoch == epochs:
            snapshots.append(
                {
                    "epoch": epoch,
                    "train_loss": round(tr_loss, 5),
                    "train_accuracy": round(tr_acc, 4),
                    "test_accuracy": round(te_acc, 4),
                    "W1": _round_matrix(params[0], 3),
                    "b1": _round_matrix(params[1], 3),
                    "W2": _round_matrix(params[2], 3),
                    "b2": _round_matrix(params[3], 3),
                    "W3": _round_matrix(params[4], 3),
                    "b3": _round_matrix(params[5], 3),
                }
            )

    # Final held-out test samples & real misclassifications
    _, _, _, _, final_test_probs = _forward(X_test)
    final_preds = np.argmax(final_test_probs, axis=1)
    final_test_acc = round(float(np.mean(final_preds == y_test)), 4)

    samples: list[dict[str, Any]] = []
    # Pick 2 clean test samples per digit (0..9)
    for digit_cls in range(10):
        matching = np.where((y_test == digit_cls) & (final_preds == digit_cls))[0]
        for idx in matching[:2]:
            samples.append(
                {
                    "id": int(idx),
                    "true_label": int(y_test[idx]),
                    "predicted_label": int(final_preds[idx]),
                    "confidence": round(float(final_test_probs[idx, final_preds[idx]]), 4),
                    "pixels": np.round(X_test[idx], 3).tolist(),
                }
            )

    mistakes: list[dict[str, Any]] = []
    wrong_indices = np.where(final_preds != y_test)[0]
    for idx in wrong_indices[:12]:
        mistakes.append(
            {
                "id": int(idx),
                "true_label": int(y_test[idx]),
                "predicted_label": int(final_preds[idx]),
                "confidence": round(float(final_test_probs[idx, final_preds[idx]]), 4),
                "pixels": np.round(X_test[idx], 3).tolist(),
            }
        )

    return {
        "architecture": [64, 32, 16, 10],
        "parameter_count": 64 * 32 + 32 + 32 * 16 + 16 + 16 * 10 + 10,
        "train_size": int(n_train),
        "test_size": int(len(X_test)),
        "total_epochs": epochs,
        "final_test_accuracy": final_test_acc,
        "history": history,
        "snapshots": snapshots,
        "samples": samples,
        "mistakes": mistakes,
    }


def get_cached_digits_nn() -> dict[str, Any]:
    global _CACHED_PAYLOAD
    if _CACHED_PAYLOAD is None:
        _CACHED_PAYLOAD = train_digits_mlp(seed=42, epochs=45)
    return _CACHED_PAYLOAD

