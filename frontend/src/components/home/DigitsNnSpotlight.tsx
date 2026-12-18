import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchDigitsNn } from "../../api/digitsNn";
import { useStudioStore } from "../../store/useStudioStore";
import {
  DEMO_DIGIT_STROKES,
  downsampleCanvasTo8x8,
  runDigitsForwardPass,
} from "../../utils/digitsForward";

const MINI_CANVAS = 144;

/** Compact live auto-drawing Neural Network preview embedded under Interactive Laboratories. */
export function DigitsNnSpotlight() {
  const theme = useStudioStore((s) => s.theme);
  const isPaper = theme === "paper";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pixels, setPixels] = useState<number[]>(() => new Array<number>(64).fill(0));

  const { data } = useQuery({
    queryKey: ["digits-nn"],
    queryFn: fetchDigitsNn,
    staleTime: Infinity,
  });

  const finalSnap = data?.snapshots[data.snapshots.length - 1] ?? null;
  const strokeColor = isPaper ? "#1c1b18" : "#f8fafc";

  // Progressive stroke-by-stroke auto-draw loop
  useEffect(() => {
    if (!finalSnap) return;
    let cancelled = false;
    let demoIdx = 0;
    let frameId = 0;

    const runDigit = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setPixels(new Array<number>(64).fill(0));

      const item = DEMO_DIGIT_STROKES[demoIdx % DEMO_DIGIT_STROKES.length];
      demoIdx++;

      const pts: { x: number; y: number; breakBefore: boolean }[] = [];
      for (const stroke of item.strokes) {
        for (let i = 0; i < stroke.length - 1; i++) {
          const [x0, y0] = stroke[i];
          const [x1, y1] = stroke[i + 1];
          for (let s = 0; s <= 5; s++) {
            const t = s / 5;
            pts.push({
              x: (x0 + (x1 - x0) * t) * MINI_CANVAS,
              y: (y0 + (y1 - y0) * t) * MINI_CANVAS,
              breakBefore: i === 0 && s === 0,
            });
          }
        }
      }

      let cursor = 0;
      let hold = 0;

      const tick = () => {
        if (cancelled) return;
        if (cursor < pts.length) {
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.lineWidth = 14;
          ctx.strokeStyle = strokeColor;
          const p = pts[cursor];
          if (!p.breakBefore && cursor > 0) {
            const prev = pts[cursor - 1];
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
          cursor += 2;
          setPixels(downsampleCanvasTo8x8(canvas));
          frameId = window.requestAnimationFrame(tick);
        } else if (hold < 80) {
          hold++;
          frameId = window.requestAnimationFrame(tick);
        } else {
          runDigit();
        }
      };

      frameId = window.requestAnimationFrame(tick);
    };

    runDigit();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [finalSnap, strokeColor]);

  const forward = useMemo(() => {
    if (!finalSnap) return null;
    return runDigitsForwardPass(pixels, finalSnap);
  }, [pixels, finalSnap]);

  const posGlow = isPaper ? "#c96a12" : "#f59e0b";
  const negGlow = isPaper ? "#2b6cb0" : "#38bdf8";
  const idleNode = isPaper ? "#dfd8c8" : "#242b38";
  const nodeBorder = isPaper ? "#2c2a26" : "#475569";
  const hasInk = pixels.some((p) => p > 0.05);

  return (
    <div className="rounded-xl border-2 border-lab-borderStrong bg-lab-surface p-5 shadow-brutal">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-lab-border pb-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="font-semibold text-lab-amber">NEURAL NETWORK LABORATORY</span>
            <span className="rounded border border-lab-emerald/50 bg-lab-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-lab-emerald">
              Live · 64 → 32 → 16 → 10
            </span>
          </div>
          <h3 className="mt-1 text-base font-semibold tracking-tight text-lab-text">
            Handwritten Digit Explorer — Watch a Real Neural Network Activate
          </h3>
        </div>

        <Link
          to="/labs/digits"
          className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-amber/25 px-4 py-2 text-xs font-semibold text-lab-amber"
        >
          Open Neural Network Lab
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
        {/* Mini Auto-Drawing Canvas */}
        <div className="flex flex-col items-center lg:col-span-3">
          <div className="lab-graph-canvas aspect-square w-36 overflow-hidden rounded-lg border-2 border-lab-borderStrong">
            <canvas
              ref={canvasRef}
              width={MINI_CANVAS}
              height={MINI_CANVAS}
              className="h-full w-full"
            />
          </div>
          <span className="mt-2 font-mono text-[10px] text-lab-dim">
            Auto-drawing live digits
          </span>
        </div>

        {/* Mini Curved Network Activation View */}
        <div className="lab-graph-canvas overflow-hidden rounded-lg border border-lab-border px-2 py-2 lg:col-span-6">
          <svg viewBox="0 0 360 156" className="h-36 w-full" aria-label="Live mini neural network">
            {forward &&
              finalSnap &&
              Array.from({ length: 16 }, (_, j) => {
                const a1 = forward.h1[j * 2] / forward.maxH1;
                if (a1 < 0.14) return null;
                const y1 = 14 + (j / 15) * 128;
                return Array.from({ length: 8 }, (__, k) => {
                  const a2 = forward.h2[k * 2] / forward.maxH2;
                  if (a2 < 0.14) return null;
                  const w = finalSnap.W2[j * 2][k * 2];
                  if (Math.abs(w) < 0.25) return null;
                  const y2 = 22 + (k / 7) * 112;
                  return (
                    <path
                      key={`m1-${j}-${k}`}
                      d={`M110 ${y1} C152 ${y1}, 168 ${y2}, 210 ${y2}`}
                      fill="none"
                      stroke={w >= 0 ? posGlow : negGlow}
                      strokeOpacity={Math.min(0.85, 0.15 + a1 * 0.55)}
                      strokeWidth={1.3}
                    />
                  );
                });
              })}

            {forward &&
              finalSnap &&
              Array.from({ length: 8 }, (_, k) => {
                const a2 = forward.h2[k * 2] / forward.maxH2;
                if (a2 < 0.14) return null;
                const y2 = 22 + (k / 7) * 112;
                return Array.from({ length: 10 }, (__, c) => {
                  const w = finalSnap.W3[k * 2][c];
                  if (Math.abs(w) < 0.3) return null;
                  const y3 = 16 + (c / 9) * 124;
                  return (
                    <path
                      key={`m2-${k}-${c}`}
                      d={`M210 ${y2} C250 ${y2}, 268 ${y3}, 310 ${y3}`}
                      fill="none"
                      stroke={w >= 0 ? posGlow : negGlow}
                      strokeOpacity={Math.min(0.9, 0.15 + a2 * 0.55)}
                      strokeWidth={1.5}
                    />
                  );
                });
              })}

            {/* Mini 8x8 pixel block */}
            {pixels.map((val, idx) => {
              const gx = idx % 8;
              const gy = Math.floor(idx / 8);
              return (
                <rect
                  key={`mp-${idx}`}
                  x={12 + gx * 8}
                  y={44 + gy * 8}
                  width={6.8}
                  height={6.8}
                  rx={1}
                  fill={
                    val > 0.05
                      ? isPaper
                        ? `rgba(28, 27, 24, ${Math.min(1, 0.2 + val * 0.8)})`
                        : `rgba(248, 250, 252, ${Math.min(1, 0.2 + val * 0.8)})`
                      : idleNode
                  }
                />
              );
            })}

            {/* Sampled H1, H2, Output nodes */}
            {Array.from({ length: 16 }, (_, j) => {
              const intensity = forward ? forward.h1[j * 2] / forward.maxH1 : 0;
              return (
                <circle
                  key={`mh1-${j}`}
                  cx={110}
                  cy={14 + (j / 15) * 128}
                  r={3 + intensity * 1.5}
                  fill={intensity > 0.1 ? posGlow : idleNode}
                  stroke={nodeBorder}
                  strokeWidth={0.7}
                />
              );
            })}

            {Array.from({ length: 8 }, (_, k) => {
              const intensity = forward ? forward.h2[k * 2] / forward.maxH2 : 0;
              return (
                <circle
                  key={`mh2-${k}`}
                  cx={210}
                  cy={22 + (k / 7) * 112}
                  r={4 + intensity * 2}
                  fill={intensity > 0.1 ? posGlow : idleNode}
                  stroke={nodeBorder}
                  strokeWidth={0.9}
                />
              );
            })}

            {Array.from({ length: 10 }, (_, c) => {
              const prob = forward?.probs[c] ?? 0;
              const isWin = hasInk && forward?.predictedDigit === c;
              return (
                <g key={`mo-${c}`}>
                  <circle
                    cx={310}
                    cy={16 + (c / 9) * 124}
                    r={isWin ? 6.5 : 4}
                    fill={isWin ? posGlow : prob > 0.12 ? negGlow : idleNode}
                    stroke={nodeBorder}
                    strokeWidth={isWin ? 1.5 : 0.8}
                  />
                  <text
                    x={323}
                    y={20 + (c / 9) * 124}
                    fill={isWin ? posGlow : isPaper ? "#545047" : "#94a3b8"}
                    fontSize="9"
                    fontWeight={isWin ? 700 : 500}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {c}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Mini Live Prediction Readout */}
        <div className="space-y-2 lg:col-span-3">
          <div className="flex items-baseline justify-between border-b border-lab-border pb-2">
            <span className="font-mono text-4xl font-bold text-lab-amber tabular-nums">
              {hasInk && forward ? forward.predictedDigit : "—"}
            </span>
            <div className="text-right font-mono tabular-nums">
              <div className="text-sm font-bold text-lab-text">
                {hasInk && forward ? `${(forward.confidence * 100).toFixed(1)}%` : "0.0%"}
              </div>
              <div className="text-[10px] text-lab-dim">Softmax</div>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-lab-muted">
            Draw your own digits, inspect <strong className="text-lab-text">2,778</strong> real
            weights, replay <strong className="text-lab-text">Epoch 1 → 45</strong>, and click{" "}
            <em>View a mistake</em> on 360 held-out digits.
          </p>
        </div>
      </div>
    </div>
  );
}

