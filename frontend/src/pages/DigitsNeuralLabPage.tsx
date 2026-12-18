import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { Link } from "react-router-dom";
import { fetchDigitsNn, type DigitsSample } from "../api/digitsNn";
import { ErrorState, LoadingState } from "../components/ui/StateFeedback";
import { ThemeToggleButton } from "../components/ui/ThemeToggleButton";
import { useStudioStore } from "../store/useStudioStore";
import {
  DEMO_DIGIT_STROKES,
  downsampleCanvasTo8x8,
  runDigitsForwardPass,
} from "../utils/digitsForward";

const CANVAS_SIZE = 224;

export function DigitsNeuralLabPage() {
  const theme = useStudioStore((s) => s.theme);
  const isPaper = theme === "paper";

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["digits-nn"],
    queryFn: fetchDigitsNn,
    staleTime: Infinity,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [pixels, setPixels] = useState<number[]>(() => new Array<number>(64).fill(0));
  const [snapIdx, setSnapIdx] = useState<number>(16); // Latest epoch (Epoch 45)
  const [isReplayingEpochs, setIsReplayingEpochs] = useState(false);
  const [isPlayingDemo, setIsPlayingDemo] = useState(true);
  const [sampleCursor, setSampleCursor] = useState(0);
  const [mistakeCursor, setMistakeCursor] = useState(0);
  const [selectedWeight, setSelectedWeight] = useState<{ h2: number; digit: number }>({
    h2: 8,
    digit: 3,
  });
  const [recentTests, setRecentTests] = useState<{ trueLabel: string; pred: number }[]>([]);

  // Keep snapIdx clamped when data loads
  useEffect(() => {
    if (data && data.snapshots.length > 0) {
      setSnapIdx(data.snapshots.length - 1);
    }
  }, [data]);

  const activeSnap = data?.snapshots[Math.min(snapIdx, (data?.snapshots.length ?? 1) - 1)] ?? null;

  const forward = useMemo(() => {
    if (!activeSnap) return null;
    return runDigitsForwardPass(pixels, activeSnap);
  }, [pixels, activeSnap]);

  const strokeColor = isPaper ? "#1c1b18" : "#f8fafc";

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setPixels(new Array<number>(64).fill(0));
  }, []);

  const renderSampleToCanvas = useCallback(
    (sample: DigitsSample) => {
      setIsPlayingDemo(false);
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const cell = canvas.width / 8;
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              const v = sample.pixels[y * 8 + x];
              if (v > 0.02) {
                ctx.fillStyle = isPaper
                  ? `rgba(28, 27, 24, ${Math.min(1, v)})`
                  : `rgba(248, 250, 252, ${Math.min(1, v)})`;
                ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
              }
            }
          }
        }
      }
      setPixels(sample.pixels);
      setRecentTests((prev) => [
        { trueLabel: String(sample.true_label), pred: sample.predicted_label },
        ...prev.slice(0, 7),
      ]);
    },
    [isPaper],
  );

  // Keyboard shortcut: 'C' clears canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setIsPlayingDemo(false);
        clearCanvas();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearCanvas]);

  // Progressive stroke-by-stroke auto-draw demo loop
  useEffect(() => {
    if (!isPlayingDemo || !data) return;

    let cancelled = false;
    let demoIdx = 0;
    let frameId = 0;

    const runOneDigit = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setPixels(new Array<number>(64).fill(0));

      const item = DEMO_DIGIT_STROKES[demoIdx % DEMO_DIGIT_STROKES.length];
      demoIdx++;

      // Flatten segments with dense interpolation
      const pts: { x: number; y: number; breakBefore: boolean }[] = [];
      for (const stroke of item.strokes) {
        for (let i = 0; i < stroke.length - 1; i++) {
          const [x0, y0] = stroke[i];
          const [x1, y1] = stroke[i + 1];
          const steps = 6;
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            pts.push({
              x: (x0 + (x1 - x0) * t) * CANVAS_SIZE,
              y: (y0 + (y1 - y0) * t) * CANVAS_SIZE,
              breakBefore: i === 0 && s === 0,
            });
          }
        }
      }

      let cursor = 0;
      let holdFrames = 0;

      const stepFrame = () => {
        if (cancelled) return;
        if (cursor < pts.length) {
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.lineWidth = 22;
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
          frameId = window.requestAnimationFrame(stepFrame);
        } else if (holdFrames < 95) {
          holdFrames++;
          frameId = window.requestAnimationFrame(stepFrame);
        } else {
          runOneDigit();
        }
      };

      frameId = window.requestAnimationFrame(stepFrame);
    };

    runOneDigit();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [isPlayingDemo, data, strokeColor]);

  // Training Replay Epoch Scrubber (Epoch 1 -> 45)
  useEffect(() => {
    if (!isReplayingEpochs || !data) return;
    const id = window.setInterval(() => {
      setSnapIdx((prev) => {
        if (prev >= data.snapshots.length - 1) {
          setIsReplayingEpochs(false);
          return prev;
        }
        return prev + 1;
      });
    }, 240);
    return () => window.clearInterval(id);
  }, [isReplayingEpochs, data]);

  // Pointer drawing handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setIsPlayingDemo(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext("2d");
    if (ctx && canvasRef.current) {
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
      ctx.fill();
      setPixels(downsampleCanvasTo8x8(canvasRef.current));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    const prev = lastPointRef.current ?? pt;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 22;
    ctx.strokeStyle = strokeColor;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
    setPixels(downsampleCanvasTo8x8(canvasRef.current));
  };

  const handlePointerUp = () => {
    if (drawingRef.current && forward && pixels.some((p) => p > 0.1)) {
      setRecentTests((prev) => [
        { trueLabel: "✎", pred: forward.predictedDigit },
        ...prev.slice(0, 7),
      ]);
    }
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  if (isLoading) {
    return (
      <div className="lab-paper-dots flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingState label="Training 64 → 32 → 16 → 10 Neural Network on 1,797 digits..." />
        </div>
      </div>
    );
  }

  if (isError || !data || !activeSnap || !forward) {
    return (
      <div className="lab-paper-dots flex min-h-screen items-center justify-center p-6">
        <ErrorState
          title="Neural Network Lab unavailable"
          message={error instanceof Error ? error.message : "Could not load trained MLP weights."}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  // Color palette adapting seamlessly between Warm Paper and Dark Lab
  const posGlow = isPaper ? "#c96a12" : "#f59e0b";
  const negGlow = isPaper ? "#2b6cb0" : "#38bdf8";
  const idleNode = isPaper ? "#dfd8c8" : "#242b38";
  const nodeBorder = isPaper ? "#2c2a26" : "#475569";

  // Precompute SVG node positions for 8x8 -> 32 -> 16 -> 10
  const svgW = 540;
  const svgH = 340;
  const xGrid = 14;
  const xH1 = 195;
  const xH2 = 345;
  const xOut = 485;

  const h1Y = (j: number) => 18 + (j / 31) * (svgH - 36);
  const h2Y = (k: number) => 30 + (k / 15) * (svgH - 60);
  const outY = (c: number) => 42 + (c / 9) * (svgH - 84);

  // Build top active Bezier edges so 60 FPS rendering stays crisp and legible
  const edgesInToH1: { d: string; color: string; opacity: number; width: number }[] = [];
  const activeInputs = pixels
    .map((val, idx) => ({ val, idx }))
    .filter((item) => item.val > 0.12)
    .sort((a, b) => b.val - a.val)
    .slice(0, 18);

  for (const inp of activeInputs) {
    const gx = inp.idx % 8;
    const gy = Math.floor(inp.idx / 8);
    const sx = xGrid + gx * 11 + 5;
    const sy = 122 + gy * 11 + 5;
    for (let j = 0; j < 32; j++) {
      if (forward.h1[j] <= 0.15) continue;
      const sig = inp.val * activeSnap.W1[inp.idx][j];
      if (Math.abs(sig) < 0.24) continue;
      const ty = h1Y(j);
      const cx1 = sx + 62;
      const cx2 = xH1 - 62;
      edgesInToH1.push({
        d: `M${sx} ${sy} C${cx1} ${sy}, ${cx2} ${ty}, ${xH1} ${ty}`,
        color: sig >= 0 ? posGlow : negGlow,
        opacity: Math.min(0.85, 0.14 + Math.abs(sig) * 0.55),
        width: Math.min(2.2, 0.6 + Math.abs(sig) * 1.1),
      });
    }
  }

  const edgesH1ToH2: { d: string; color: string; opacity: number; width: number }[] = [];
  for (let j = 0; j < 32; j++) {
    const a1 = forward.h1[j] / forward.maxH1;
    if (a1 < 0.12) continue;
    const sy = h1Y(j);
    for (let k = 0; k < 16; k++) {
      if (forward.h2[k] <= 0.1) continue;
      const sig = a1 * activeSnap.W2[j][k];
      if (Math.abs(sig) < 0.22) continue;
      const ty = h2Y(k);
      edgesH1ToH2.push({
        d: `M${xH1} ${sy} C${xH1 + 58} ${sy}, ${xH2 - 58} ${ty}, ${xH2} ${ty}`,
        color: sig >= 0 ? posGlow : negGlow,
        opacity: Math.min(0.88, 0.16 + Math.abs(sig) * 0.5),
        width: Math.min(2.4, 0.65 + Math.abs(sig) * 1.1),
      });
    }
  }

  const edgesH2ToOut: { d: string; color: string; opacity: number; width: number }[] = [];
  for (let k = 0; k < 16; k++) {
    const a2 = forward.h2[k] / forward.maxH2;
    if (a2 < 0.12) continue;
    const sy = h2Y(k);
    for (let c = 0; c < 10; c++) {
      const sig = a2 * activeSnap.W3[k][c];
      if (Math.abs(sig) < 0.18) continue;
      const ty = outY(c);
      edgesH2ToOut.push({
        d: `M${xH2} ${sy} C${xH2 + 54} ${sy}, ${xOut - 54} ${ty}, ${xOut} ${ty}`,
        color: sig >= 0 ? posGlow : negGlow,
        opacity: Math.min(0.95, 0.18 + Math.abs(sig) * 0.55),
        width: Math.min(2.8, 0.7 + Math.abs(sig) * 1.2),
      });
    }
  }

  // Selected weight trajectory across recorded snapshots
  const weightSeries = data.snapshots.map((s) => s.W3[selectedWeight.h2][selectedWeight.digit]);
  const currentWeightVal = activeSnap.W3[selectedWeight.h2][selectedWeight.digit];
  const prevWeightVal =
    snapIdx > 0 ? data.snapshots[snapIdx - 1].W3[selectedWeight.h2][selectedWeight.digit] : currentWeightVal;
  const weightDelta = currentWeightVal - prevWeightVal;

  const wMin = Math.min(...weightSeries, -0.5);
  const wMax = Math.max(...weightSeries, 0.5);
  const weightPolyline = weightSeries
    .map((val, i) => {
      const x = (i / Math.max(1, weightSeries.length - 1)) * 180;
      const y = 42 - ((val - wMin) / Math.max(0.001, wMax - wMin)) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  // Training loss sparkline across all 45 epochs
  const maxLoss = Math.max(...data.history.map((h) => h.train_loss), 0.1);
  const lossPolyline = data.history
    .map((h, i) => {
      const x = (i / Math.max(1, data.history.length - 1)) * 180;
      const y = 42 - (h.train_loss / maxLoss) * 36;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const currentLossX = ((activeSnap.epoch - 1) / Math.max(1, data.total_epochs - 1)) * 180;
  const currentLossY = 42 - (activeSnap.train_loss / maxLoss) * 36;

  return (
    <div className="lab-paper-dots flex min-h-screen flex-col text-lab-text">
      {/* Header */}
      <header className="border-b-2 border-lab-borderStrong/25 bg-lab-surface px-5 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-elevated px-2.5 py-1.5 text-xs font-medium text-lab-text hover:text-lab-cyan"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Gallery
            </Link>
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-base font-bold tracking-tight text-lab-text">
                Handwritten Digits
              </h1>
              <span className="font-mono text-[11px] font-semibold text-lab-amber">
                NEURAL NETWORK / 64 → 32 → 16 → 10
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.mistakes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const m = data.mistakes[mistakeCursor % data.mistakes.length];
                  setMistakeCursor((c) => c + 1);
                  renderSampleToCanvas(m);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-surface px-3 py-1.5 font-mono text-[11px] font-medium text-lab-rose"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                View a mistake
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const s = data.samples[sampleCursor % data.samples.length];
                setSampleCursor((c) => c + 1);
                renderSampleToCanvas(s);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-lab-borderStrong bg-lab-surface px-3 py-1.5 font-mono text-[11px] font-medium text-lab-text"
            >
              Next sample
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsPlayingDemo((p) => !p)}
              className={`lab-brutal-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold ${
                isPlayingDemo
                  ? "bg-lab-amber/25 text-lab-amber"
                  : "bg-lab-emerald/25 text-lab-emerald"
              }`}
            >
              {isPlayingDemo ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlayingDemo ? "Pause demo" : "Play demo"}
            </button>

            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Main 3-Column Neural Network Stage */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-5 py-6">
        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
          {/* LEFT: Drawing Canvas */}
          <section className="flex flex-col justify-between rounded-xl border border-lab-border bg-lab-surface p-4 lg:col-span-3">
            <div className="mb-3 flex items-center justify-between font-mono text-[11px]">
              <span className="font-semibold text-lab-muted">INPUT CANVAS</span>
              <button
                type="button"
                onClick={() => {
                  setIsPlayingDemo(false);
                  clearCanvas();
                }}
                className="inline-flex items-center gap-1 rounded border border-lab-borderStrong bg-lab-elevated px-2 py-0.5 text-[10px] text-lab-text"
              >
                <RotateCcw className="h-3 w-3" />
                Clear
              </button>
            </div>

            <div className="lab-graph-canvas relative mx-auto aspect-square w-full max-w-[240px] overflow-hidden rounded-lg border-2 border-lab-borderStrong">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="h-full w-full cursor-crosshair touch-none"
              />
            </div>

            <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-lab-dim">
              <span>Draw with mouse or touch</span>
              <span>Press C to clear</span>
            </div>
          </section>

          {/* CENTER: 8x8 Grid + Curved Bezier Neural Network */}
          <section className="flex flex-col justify-between rounded-xl border border-lab-border bg-lab-surface p-4 lg:col-span-6">
            <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
              <span className="font-semibold text-lab-text">Live forward propagation</span>
              <span className="text-lab-muted tabular-nums">
                {forward.activeH1} / 32 active · {forward.activeH2} / 16 active
              </span>
            </div>

            <div className="lab-graph-canvas overflow-hidden rounded-lg border border-lab-border px-2 py-2">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-[310px] w-full"
                role="img"
                aria-label="Live 64 to 32 to 16 to 10 neural network activation diagram"
              >
                {/* Curved Bezier Connections */}
                <g>
                  {edgesInToH1.map((e, idx) => (
                    <path
                      key={`e1-${idx}`}
                      d={e.d}
                      fill="none"
                      stroke={e.color}
                      strokeOpacity={e.opacity}
                      strokeWidth={e.width}
                    />
                  ))}
                  {edgesH1ToH2.map((e, idx) => (
                    <path
                      key={`e2-${idx}`}
                      d={e.d}
                      fill="none"
                      stroke={e.color}
                      strokeOpacity={e.opacity}
                      strokeWidth={e.width}
                    />
                  ))}
                  {edgesH2ToOut.map((e, idx) => (
                    <path
                      key={`e3-${idx}`}
                      d={e.d}
                      fill="none"
                      stroke={e.color}
                      strokeOpacity={e.opacity}
                      strokeWidth={e.width}
                    />
                  ))}
                </g>

                {/* 8x8 Downsampled Input Pixel Matrix */}
                <g>
                  {pixels.map((val, idx) => {
                    const gx = idx % 8;
                    const gy = Math.floor(idx / 8);
                    return (
                      <rect
                        key={`px-${idx}`}
                        x={xGrid + gx * 11}
                        y={122 + gy * 11}
                        width={9.5}
                        height={9.5}
                        rx={1.5}
                        fill={
                          val > 0.05
                            ? isPaper
                              ? `rgba(28, 27, 24, ${Math.min(1, 0.15 + val * 0.85)})`
                              : `rgba(248, 250, 252, ${Math.min(1, 0.15 + val * 0.85)})`
                            : idleNode
                        }
                        stroke={nodeBorder}
                        strokeOpacity={0.25}
                        strokeWidth={0.6}
                      />
                    );
                  })}
                  <text
                    x={xGrid + 44}
                    y={svgH - 8}
                    textAnchor="middle"
                    fill={isPaper ? "#545047" : "#94a3b8"}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    8 × 8 pixels
                  </text>
                </g>

                {/* Hidden Layer 1 (32 ReLU) */}
                <g>
                  {forward.h1.map((act, j) => {
                    const intensity = act / forward.maxH1;
                    return (
                      <circle
                        key={`h1-${j}`}
                        cx={xH1}
                        cy={h1Y(j)}
                        r={3.2 + intensity * 2.2}
                        fill={intensity > 0.08 ? posGlow : idleNode}
                        fillOpacity={intensity > 0.08 ? 0.35 + intensity * 0.65 : 0.7}
                        stroke={nodeBorder}
                        strokeWidth={0.8}
                      />
                    );
                  })}
                  <text
                    x={xH1}
                    y={svgH - 8}
                    textAnchor="middle"
                    fill={isPaper ? "#545047" : "#94a3b8"}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    32 ReLU
                  </text>
                </g>

                {/* Hidden Layer 2 (16 ReLU) */}
                <g>
                  {forward.h2.map((act, k) => {
                    const intensity = act / forward.maxH2;
                    return (
                      <circle
                        key={`h2-${k}`}
                        cx={xH2}
                        cy={h2Y(k)}
                        r={4.2 + intensity * 3}
                        fill={intensity > 0.08 ? posGlow : idleNode}
                        fillOpacity={intensity > 0.08 ? 0.35 + intensity * 0.65 : 0.7}
                        stroke={nodeBorder}
                        strokeWidth={1}
                      />
                    );
                  })}
                  <text
                    x={xH2}
                    y={svgH - 8}
                    textAnchor="middle"
                    fill={isPaper ? "#545047" : "#94a3b8"}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    16 ReLU
                  </text>
                </g>

                {/* Output Layer (10 Softmax) */}
                <g>
                  {forward.probs.map((prob, c) => {
                    const isWinner = c === forward.predictedDigit && pixels.some((p) => p > 0.05);
                    return (
                      <g key={`out-${c}`}>
                        <circle
                          cx={xOut}
                          cy={outY(c)}
                          r={isWinner ? 8.5 : 5.5 + prob * 2.5}
                          fill={isWinner ? posGlow : prob > 0.12 ? negGlow : idleNode}
                          fillOpacity={isWinner ? 1 : 0.35 + prob * 0.65}
                          stroke={isWinner ? nodeBorder : nodeBorder}
                          strokeWidth={isWinner ? 1.8 : 1}
                        />
                        <text
                          x={xOut + 16}
                          y={outY(c) + 3.5}
                          fill={isWinner ? posGlow : isPaper ? "#545047" : "#94a3b8"}
                          fontSize="11"
                          fontWeight={isWinner ? 700 : 500}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {c}
                        </text>
                      </g>
                    );
                  })}
                  <text
                    x={xOut}
                    y={svgH - 8}
                    textAnchor="middle"
                    fill={isPaper ? "#545047" : "#94a3b8"}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Softmax
                  </text>
                </g>
              </svg>
            </div>
          </section>

          {/* RIGHT: Live Prediction & Softmax Confidence Bars */}
          <section className="flex flex-col justify-between rounded-xl border border-lab-border bg-lab-surface p-4 lg:col-span-3">
            <div>
              <div className="font-mono text-[11px] font-semibold text-lab-muted">PREDICTION</div>
              <div className="mt-2 flex items-baseline justify-between border-b border-lab-border pb-3">
                <span className="font-mono text-6xl font-bold leading-none text-lab-amber tabular-nums">
                  {pixels.some((p) => p > 0.05) ? forward.predictedDigit : "—"}
                </span>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xl font-bold text-lab-text">
                    {pixels.some((p) => p > 0.05) ? `${(forward.confidence * 100).toFixed(1)}%` : "0.0%"}
                  </div>
                  <div className="text-[10px] text-lab-dim">confidence</div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5 font-mono text-[11px] tabular-nums">
                {forward.probs.map((prob, digit) => {
                  const isTop = digit === forward.predictedDigit && pixels.some((p) => p > 0.05);
                  const pct = prob * 100;
                  return (
                    <div key={digit} className="grid grid-cols-12 items-center gap-2">
                      <span
                        className={`col-span-1 font-semibold ${
                          isTop ? "text-lab-amber" : "text-lab-muted"
                        }`}
                      >
                        {digit}
                      </span>
                      <div className="col-span-7 h-2 overflow-hidden rounded-full bg-lab-elevated">
                        <div
                          className={`h-full rounded-full transition-all duration-150 ${
                            isTop ? "bg-lab-amber" : "bg-lab-cyan/60"
                          }`}
                          style={{ width: `${Math.max(1.5, pct)}%` }}
                        />
                      </div>
                      <span
                        className={`col-span-4 text-right text-[10px] ${
                          isTop ? "font-bold text-lab-amber" : "text-lab-dim"
                        }`}
                      >
                        {pct < 0.1 ? "<0.1%" : `${pct.toFixed(1)}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* BOTTOM: TRAINING REPLAY DASHBOARD */}
        <section className="grid grid-cols-1 gap-4 rounded-xl border border-lab-border bg-lab-surface p-5 lg:grid-cols-12">
          {/* Epoch Scrubber */}
          <div className="flex flex-col justify-between space-y-3 lg:col-span-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold text-lab-muted">
                TRAINING REPLAY
              </span>
              <button
                type="button"
                onClick={() => {
                  if (isReplayingEpochs) {
                    setIsReplayingEpochs(false);
                  } else {
                    setSnapIdx(0);
                    setIsReplayingEpochs(true);
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-lab-borderStrong bg-lab-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-lab-amber"
              >
                {isReplayingEpochs ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {isReplayingEpochs ? "Pause" : "Replay"}
              </button>
            </div>

            <div className="font-mono text-2xl font-bold text-lab-text tabular-nums">
              Epoch {activeSnap.epoch} / {data.total_epochs}
            </div>

            <div>
              <input
                type="range"
                min={0}
                max={data.snapshots.length - 1}
                value={snapIdx}
                onChange={(e) => {
                  setIsReplayingEpochs(false);
                  setSnapIdx(Number(e.target.value));
                }}
                className="w-full accent-lab-amber"
              />
              <div className="mt-1 font-mono text-[10px] text-lab-dim">
                Recorded weights · Adam · {data.parameter_count.toLocaleString()} params
              </div>
            </div>
          </div>

          {/* Output Weights Heatmap (10 x 16) */}
          <div className="lg:col-span-4">
            <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
              <span className="font-semibold text-lab-muted">OUTPUT WEIGHTS (10 × 16)</span>
              <span className="text-lab-dim">Click cell to inspect</span>
            </div>
            <div className="grid grid-cols-16 gap-0.5 rounded-md border border-lab-border bg-lab-elevated p-1.5" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>
              {Array.from({ length: 10 }, (_, digit) =>
                Array.from({ length: 16 }, (_, h2) => {
                  const w = activeSnap.W3[h2][digit];
                  const mag = Math.min(1, Math.abs(w) / 1.4);
                  const isSel = selectedWeight.h2 === h2 && selectedWeight.digit === digit;
                  return (
                    <button
                      key={`${digit}-${h2}`}
                      type="button"
                      onClick={() => setSelectedWeight({ h2, digit })}
                      title={`H2[${h2}] → ${digit}: ${w.toFixed(4)}`}
                      className="h-3 w-full rounded-[2px] transition-transform hover:scale-125"
                      style={{
                        backgroundColor:
                          w >= 0
                            ? `rgba(201, 106, 18, ${0.14 + mag * 0.86})`
                            : `rgba(43, 108, 176, ${0.14 + mag * 0.86})`,
                        outline: isSel ? `2px solid ${isPaper ? "#1c1b18" : "#f8fafc"}` : "none",
                      }}
                    />
                  );
                }),
              )}
            </div>
          </div>

          {/* Selected Weight Trajectory */}
          <div className="flex flex-col justify-between lg:col-span-2">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-lab-muted">
                H₂[{selectedWeight.h2}] → {selectedWeight.digit}
              </span>
              <span className="text-lab-dim tabular-nums">
                Δ {weightDelta >= 0 ? "+" : ""}
                {weightDelta.toFixed(3)}
              </span>
            </div>
            <div className="font-mono text-lg font-bold text-lab-cyan tabular-nums">
              {currentWeightVal >= 0 ? "+" : ""}
              {currentWeightVal.toFixed(4)}
            </div>
            <svg viewBox="0 0 184 48" className="h-12 w-full">
              <polyline
                points={weightPolyline}
                fill="none"
                stroke={negGlow}
                strokeWidth="2"
              />
            </svg>
          </div>

          {/* Training Loss & Held-out Accuracy */}
          <div className="flex flex-col justify-between lg:col-span-3">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="font-semibold text-lab-muted">TRAINING LOSS</span>
              <span className="font-semibold text-lab-emerald tabular-nums">
                {(activeSnap.train_accuracy * 100).toFixed(1)}% train acc
              </span>
            </div>
            <div className="font-mono text-lg font-bold text-lab-text tabular-nums">
              {activeSnap.train_loss.toFixed(5)}
            </div>
            <svg viewBox="0 0 184 48" className="h-12 w-full">
              <polyline points={lossPolyline} fill="none" stroke={posGlow} strokeWidth="2" />
              <circle cx={currentLossX} cy={currentLossY} r="3.5" fill={posGlow} />
            </svg>
          </div>
        </section>

        {/* Bottom Status / Recent Tests Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-lab-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lab-dim">MY TESTS:</span>
            {recentTests.length === 0 ? (
              <span className="text-lab-dim">Draw a digit or click Next sample to log tests</span>
            ) : (
              recentTests.map((t, idx) => (
                <span
                  key={idx}
                  className="rounded border border-lab-border bg-lab-surface px-2 py-0.5 tabular-nums"
                >
                  {t.trueLabel} → <strong className="text-lab-amber">{t.pred}</strong>
                </span>
              ))
            )}
          </div>
          <span className="font-semibold text-lab-emerald tabular-nums">
            {(data.final_test_accuracy * 100).toFixed(1)}% accuracy on {data.test_size} held-out
            digits
          </span>
        </div>
      </main>
    </div>
  );
}

