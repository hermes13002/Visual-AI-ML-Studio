import type { DigitsEpochSnapshot } from "../api/digitsNn";

export interface ForwardPassResult {
  input: number[]; // 64
  h1: number[];    // 32
  h2: number[];    // 16
  probs: number[]; // 10
  predictedDigit: number;
  confidence: number;
  activeH1: number;
  activeH2: number;
  maxH1: number;
  maxH2: number;
}

/** Real 64 -> 32 (ReLU) -> 16 (ReLU) -> 10 (Softmax) forward pass in < 0.2ms. */
export function runDigitsForwardPass(
  pixels: number[],
  snap: DigitsEpochSnapshot,
): ForwardPassResult {
  const h1 = new Array<number>(32);
  let activeH1 = 0;
  let maxH1 = 1e-6;

  for (let j = 0; j < 32; j++) {
    let sum = snap.b1[j];
    for (let i = 0; i < 64; i++) {
      const p = pixels[i];
      if (p > 0.001) {
        sum += p * snap.W1[i][j];
      }
    }
    const act = sum > 0 ? sum : 0;
    h1[j] = act;
    if (act > 0.05) activeH1++;
    if (act > maxH1) maxH1 = act;
  }

  const h2 = new Array<number>(16);
  let activeH2 = 0;
  let maxH2 = 1e-6;

  for (let k = 0; k < 16; k++) {
    let sum = snap.b2[k];
    for (let j = 0; j < 32; j++) {
      if (h1[j] > 0) {
        sum += h1[j] * snap.W2[j][k];
      }
    }
    const act = sum > 0 ? sum : 0;
    h2[k] = act;
    if (act > 0.05) activeH2++;
    if (act > maxH2) maxH2 = act;
  }

  const logits = new Array<number>(10);
  let maxLogit = -Infinity;
  for (let c = 0; c < 10; c++) {
    let sum = snap.b3[c];
    for (let k = 0; k < 16; k++) {
      if (h2[k] > 0) {
        sum += h2[k] * snap.W3[k][c];
      }
    }
    logits[c] = sum;
    if (sum > maxLogit) maxLogit = sum;
  }

  const probs = new Array<number>(10);
  let expSum = 0;
  for (let c = 0; c < 10; c++) {
    const e = Math.exp(logits[c] - maxLogit);
    probs[c] = e;
    expSum += e;
  }

  let predictedDigit = 0;
  let confidence = 0;
  for (let c = 0; c < 10; c++) {
    probs[c] = expSum > 0 ? probs[c] / expSum : 0.1;
    if (probs[c] > confidence) {
      confidence = probs[c];
      predictedDigit = c;
    }
  }

  return {
    input: pixels,
    h1,
    h2,
    probs,
    predictedDigit,
    confidence,
    activeH1,
    activeH2,
    maxH1,
    maxH2,
  };
}

/** Downsample a square HTML5 canvas into an 8x8 normalized [0, 1] array matching sklearn load_digits. */
export function downsampleCanvasTo8x8(canvas: HTMLCanvasElement): number[] {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Array<number>(64).fill(0);

  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h).data;

  // Read alpha channel (strokes are drawn on a transparent stroke layer!)
  const out = new Array<number>(64).fill(0);
  const cellW = w / 8;
  const cellH = h / 8;

  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.floor((gx + 1) * cellW);
      const y0 = Math.floor(gy * cellH);
      const y1 = Math.floor((gy + 1) * cellH);
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const alpha = img[(y * w + x) * 4 + 3] / 255;
          sum += alpha;
          count++;
        }
      }
      out[gy * 8 + gx] = Math.min(1, count > 0 ? (sum / count) * 1.45 : 0);
    }
  }

  return out;
}

/** Normalized [0..1] polyline stroke paths for progressive auto-draw demos of handwritten digits. */
export const DEMO_DIGIT_STROKES: { label: number; strokes: [number, number][][] }[] = [
  {
    label: 3,
    strokes: [
      [
        [0.26, 0.22], [0.46, 0.18], [0.68, 0.20], [0.72, 0.32], [0.58, 0.46],
        [0.42, 0.48], [0.64, 0.52], [0.74, 0.66], [0.66, 0.80], [0.44, 0.84], [0.26, 0.76],
      ],
    ],
  },
  {
    label: 8,
    strokes: [
      [
        [0.50, 0.18], [0.32, 0.24], [0.30, 0.38], [0.50, 0.48], [0.70, 0.60],
        [0.68, 0.78], [0.50, 0.84], [0.30, 0.76], [0.32, 0.58], [0.50, 0.48],
        [0.68, 0.36], [0.66, 0.22], [0.50, 0.18],
      ],
    ],
  },
  {
    label: 5,
    strokes: [
      [[0.70, 0.20], [0.34, 0.20], [0.30, 0.46], [0.54, 0.46], [0.72, 0.58], [0.66, 0.78], [0.44, 0.84], [0.26, 0.78]],
    ],
  },
  {
    label: 2,
    strokes: [
      [[0.28, 0.28], [0.46, 0.18], [0.68, 0.22], [0.72, 0.38], [0.54, 0.56], [0.28, 0.80], [0.74, 0.80]],
    ],
  },
  {
    label: 0,
    strokes: [
      [
        [0.50, 0.18], [0.30, 0.28], [0.26, 0.52], [0.32, 0.76], [0.50, 0.84],
        [0.68, 0.76], [0.74, 0.50], [0.68, 0.26], [0.50, 0.18],
      ],
    ],
  },
  {
    label: 7,
    strokes: [
      [[0.26, 0.22], [0.74, 0.22], [0.58, 0.48], [0.46, 0.82]],
    ],
  },
];

