import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Sliders,
  Upload,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { fetchExperimentCatalog, uploadCsvExperimentSession } from "../api/experiments";
import {
  BlackBoxAnimation,
  GlassBoxAnimation,
  WorkflowStageAnimation,
} from "../components/home/HomeAnimations";
import { DigitsNnSpotlight } from "../components/home/DigitsNnSpotlight";
import { ErrorState, LoadingState } from "../components/ui/StateFeedback";
import { ThemeToggleButton } from "../components/ui/ThemeToggleButton";
import type { ExperimentMetadata } from "../types/experiment";
import { useChartTheme } from "../utils/chartTheme";

interface PreviewExperimentCard {
  id: string;
  title: string;
  category: "Supervised" | "Unsupervised" | "Time Series";
  taskType: string;
  algorithm: string;
  difficulty: string;
  estimatedTime: string;
  summary: string;
  schematic: "forest" | "forecast" | "mlp";
}

const COMING_SOON_EXPERIMENTS: PreviewExperimentCard[] = [
  {
    id: "credit-risk-random-forest",
    title: "Credit Default Risk",
    category: "Supervised",
    taskType: "Classification",
    algorithm: "Calibrated Ensembles",
    difficulty: "Intermediate",
    estimatedTime: "~25–30 min",
    summary:
      "Evaluate cost-sensitive thresholds, probability calibration curves, and imbalanced default risk.",
    schematic: "forest",
  },
  {
    id: "retail-demand-forecasting",
    title: "Retail Demand Forecasting",
    category: "Time Series",
    taskType: "Forecasting",
    algorithm: "Gradient Boosting",
    difficulty: "Advanced",
    estimatedTime: "~30–40 min",
    summary:
      "Build chronological train/validation splits, engineer lag features, and compare horizon error bands.",
    schematic: "forecast",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    short: "Understand",
    title: "Data Understanding",
    detail:
      "Profile raw records, inspect column sparklines, flag nulls, duplicates, and anomalies, and choose Regression, Classification, or Clustering.",
  },
  {
    num: "02",
    short: "Clean",
    title: "Data Cleaning",
    detail:
      "Standardise inconsistent labels, impute missing values, deduplicate rows, cap IQR outliers, and undo any step safely.",
  },
  {
    num: "03",
    short: "Explore",
    title: "Exploratory Data Analysis",
    detail:
      "Inspect histograms, correlation heatmaps, box plots, and run custom bivariate slices in the interactive Analysis Builder.",
  },
  {
    num: "04",
    short: "Split",
    title: "Splitting & Preprocessing",
    detail:
      "Split train and test sets before fitting imputers, one-hot encoders, or scalers — preventing test-set data leakage.",
  },
  {
    num: "05",
    short: "Features",
    title: "Feature Engineering",
    detail:
      "Preview derived features with division-by-zero guards and verify the exact encoded feature matrix sent to the model.",
  },
  {
    num: "06",
    short: "Train",
    title: "Model Training & Structure",
    detail:
      "Fit real Scikit-learn estimators and inspect extracted D3 decision trees, signed linear weights, forest trees, or 2D PCA clusters.",
  },
  {
    num: "07",
    short: "Evaluate",
    title: "Evaluation & Comparison",
    detail:
      "Diagnose overfitting with Confusion Matrices, ROC curves, residuals, or Silhouette scores, and benchmark multiple algorithms side by side.",
  },
  {
    num: "08",
    short: "Infer",
    title: "Live Inference Studio",
    detail:
      "Drag auto-generated feature sliders in a full-screen playground and watch decision paths, probabilities, or cluster assignments stream live.",
  },
];

const MODEL_GROUPS = [
  {
    mode: "Tabular Regression",
    badgeTone: "text-lab-cyan bg-lab-cyan/15 border-lab-cyan/40",
    visuals: "D3 Decision Tree · Signed Coefficients · Residual Plots",
    models: [
      "Decision Tree Regressor",
      "Linear & Ridge Regression",
      "Random Forest Regressor",
      "Gradient Boosting Regressor",
      "K-Nearest Neighbors Regressor",
    ],
  },
  {
    mode: "Classification",
    badgeTone: "text-lab-violet bg-lab-violet/15 border-lab-violet/40",
    visuals: "Confusion Matrix · ROC Curve · Live Class Probabilities",
    models: [
      "Decision Tree Classifier",
      "Logistic Regression",
      "Random Forest Classifier",
      "Gradient Boosting Classifier",
      "K-Nearest Neighbors Classifier",
    ],
  },
  {
    mode: "Unsupervised Clustering",
    badgeTone: "text-lab-emerald bg-lab-emerald/15 border-lab-emerald/40",
    visuals: "2D PCA Cluster Map · Centroid Profiles · Silhouette Score",
    models: [
      "K-Means Clustering",
      "DBSCAN Density Clustering",
      "Agglomerative Hierarchical Clustering",
    ],
  },
];

const AUDIENCE_PILLARS = [
  {
    title: "Students & Self-Learners",
    detail:
      "Build concrete visual intuition for splits, regularization, and generalization before wrestling with boilerplate code.",
  },
  {
    title: "Educators & Bootcamps",
    detail:
      "Replace static slides with live laboratories — change a hyperparameter on screen and watch model structure respond.",
  },
  {
    title: "Product & Domain Teams",
    detail:
      "Audit feature importance, failure modes, and class confusions without needing a local notebook setup.",
  },
  {
    title: "Prototyping Engineers",
    detail:
      "Drop a CSV, screen 13 classical models on the exact same split, and inspect diagnostics in minutes.",
  },
];

function HeroInteractivePreview() {
  const chartTheme = useChartTheme();
  const tc = chartTheme.tree;

  const [area, setArea] = useState(178);
  const [dist, setDist] = useState(6);

  const goRightRoot = area > 150;
  const goLeftChild = dist <= 10;
  // Leaf index: 0 ($275k), 1 ($390k), 2 ($515k), 3 ($685k)
  const activeLeaf = !goRightRoot ? (goLeftChild ? 1 : 0) : goLeftChild ? 3 : 2;
  const leafPrices = ["$275k", "$390k", "$515k", "$685k"];
  const activeHeroPath =
    activeLeaf === 0
      ? "M180 40 C180 68, 95 62, 95 88 L95 118 C95 138, 48 134, 48 152"
      : activeLeaf === 1
        ? "M180 40 C180 68, 95 62, 95 88 L95 118 C95 138, 142 134, 142 152"
        : activeLeaf === 2
          ? "M180 40 C180 68, 265 62, 265 88 L265 118 C265 138, 218 134, 218 152"
          : "M180 40 C180 68, 265 62, 265 88 L265 118 C265 138, 312 134, 312 152";

  return (
    <div className="overflow-hidden rounded-xl border-2 border-lab-borderStrong bg-lab-surface shadow-brutal">
      {/* Mini Toolbar */}
      <div className="flex items-center justify-between border-b border-lab-border bg-lab-elevated px-4 py-2 font-mono text-[11px]">
        <span className="font-semibold text-lab-text">Interactive glass-box preview</span>
        <span className="rounded border border-lab-emerald/50 bg-lab-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-lab-emerald tabular-nums">
          Output: {leafPrices[activeLeaf]}
        </span>
      </div>

      {/* Live Graph-Paper Tree Canvas */}
      <div className="lab-graph-canvas px-4 py-4">
        <svg
          viewBox="0 0 360 190"
          className="w-full"
          role="img"
          aria-label="Interactive mini decision tree preview"
        >
          {/* Root -> Level 1 Edges */}
          <path
            d="M180 40 C180 68, 95 62, 95 88"
            fill="none"
            stroke={!goRightRoot ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={!goRightRoot ? 2.8 : 1.4}
          />
          <path
            d="M180 40 C180 68, 265 62, 265 88"
            fill="none"
            stroke={goRightRoot ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={goRightRoot ? 2.8 : 1.4}
          />

          {/* Level 1 -> Leaves Edges */}
          <path
            d="M95 118 C95 138, 48 134, 48 152"
            fill="none"
            stroke={activeLeaf === 0 ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={activeLeaf === 0 ? 2.8 : 1.3}
          />
          <path
            d="M95 118 C95 138, 142 134, 142 152"
            fill="none"
            stroke={activeLeaf === 1 ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={activeLeaf === 1 ? 2.8 : 1.3}
          />
          <path
            d="M265 118 C265 138, 218 134, 218 152"
            fill="none"
            stroke={activeLeaf === 2 ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={activeLeaf === 2 ? 2.8 : 1.3}
          />
          <path
            d="M265 118 C265 138, 312 134, 312 152"
            fill="none"
            stroke={activeLeaf === 3 ? tc.edgeActive : tc.edgeDefault}
            strokeWidth={activeLeaf === 3 ? 2.8 : 1.3}
          />

          {/* Animated streaming overlay & signal pulse travelling along the active decision path */}
          <path
            d={activeHeroPath}
            fill="none"
            stroke={chartTheme.amber}
            strokeWidth="2"
            className="tree-edge-stream"
          />
          <circle key={activeLeaf} r="4.5" fill={chartTheme.primary}>
            <animateMotion dur="1.7s" repeatCount="indefinite" path={activeHeroPath} />
          </circle>

          {/* Root Node */}
          {chartTheme.isPaper && (
            <rect x="112.5" y="12.5" width="138" height="30" rx="6" fill="#1e1d1a" fillOpacity="0.85" />
          )}
          <rect
            x="111"
            y="11"
            width="138"
            height="30"
            rx="6"
            fill={tc.activeSplitFill}
            stroke={tc.activeStroke}
            strokeWidth="2"
          />
          <text
            x="180"
            y="30"
            textAnchor="middle"
            fill={tc.textPrimary}
            fontSize="10"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            area_sqm ≤ 150
          </text>

          {/* Left Split Node */}
          <rect
            x="33"
            y="88"
            width="124"
            height="30"
            rx="6"
            fill={!goRightRoot ? tc.activeSplitFill : tc.splitFill}
            stroke={!goRightRoot ? tc.activeStroke : tc.splitStroke}
            strokeWidth={!goRightRoot ? 2 : 1.3}
          />
          <text
            x="95"
            y="107"
            textAnchor="middle"
            fill={tc.textPrimary}
            fontSize="9.5"
            fontWeight={!goRightRoot ? 600 : 500}
            fontFamily="JetBrains Mono, monospace"
          >
            dist_km &gt; 10
          </text>

          {/* Right Split Node */}
          <rect
            x="203"
            y="88"
            width="124"
            height="30"
            rx="6"
            fill={goRightRoot ? tc.activeSplitFill : tc.splitFill}
            stroke={goRightRoot ? tc.activeStroke : tc.splitStroke}
            strokeWidth={goRightRoot ? 2 : 1.3}
          />
          <text
            x="265"
            y="107"
            textAnchor="middle"
            fill={tc.textPrimary}
            fontSize="9.5"
            fontWeight={goRightRoot ? 600 : 500}
            fontFamily="JetBrains Mono, monospace"
          >
            dist_km &gt; 10
          </text>

          {/* 4 Leaf Nodes */}
          {[
            { idx: 0, x: 48, label: "$275k" },
            { idx: 1, x: 142, label: "$390k" },
            { idx: 2, x: 218, label: "$515k" },
            { idx: 3, x: 312, label: "$685k" },
          ].map((leaf) => {
            const isHit = activeLeaf === leaf.idx;
            return (
              <g key={leaf.idx}>
                {chartTheme.isPaper && isHit && (
                  <rect x={leaf.x - 31.5} y="154" width="66" height="26" rx="5" fill="#1e1d1a" />
                )}
                <rect
                  x={leaf.x - 33}
                  y="152"
                  width="66"
                  height="26"
                  rx="5"
                  fill={isHit ? tc.activeLeafFill : tc.splitFill}
                  stroke={isHit ? tc.leafStroke : tc.splitStroke}
                  strokeWidth={isHit ? 2 : 1.1}
                  opacity={isHit ? 1 : 0.6}
                />
                <text
                  x={leaf.x}
                  y="169"
                  textAnchor="middle"
                  fill={isHit ? tc.textLeaf : tc.textMuted}
                  fontSize="10"
                  fontWeight={isHit ? 700 : 500}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {leaf.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Sliders */}
      <div className="space-y-2.5 border-t border-lab-border bg-lab-surface px-4 py-3">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold text-lab-muted">
          <Sliders className="h-3 w-3 text-lab-cyan" />
          Drag to watch the decision path shift live
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-lab-muted">area_sqm</span>
              <span className="font-semibold text-lab-cyan tabular-nums">{area} m²</span>
            </div>
            <input
              type="range"
              min={60}
              max={260}
              value={area}
              onChange={(e) => setArea(Number(e.target.value))}
              className="mt-1 w-full accent-lab-cyan"
            />
          </div>
          <div>
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-lab-muted">distance_km</span>
              <span className="font-semibold text-lab-cyan tabular-nums">{dist} km</span>
            </div>
            <input
              type="range"
              min={1}
              max={24}
              value={dist}
              onChange={(e) => setDist(Number(e.target.value))}
              className="mt-1 w-full accent-lab-cyan"
            />
          </div>
        </div>
        <p className="font-mono text-[10px] text-lab-dim">
          Interactive illustration · Real Scikit-learn models are fitted &amp; extracted in the workspace.
        </p>
      </div>
    </div>
  );
}

function MiniSchematic({ kind }: { kind: "tree" | "churn" | "clusters" | PreviewExperimentCard["schematic"] }) {
  const chartTheme = useChartTheme();
  const c1 = chartTheme.primary;
  const c2 = chartTheme.secondary;
  const c3 = chartTheme.emerald;
  const stroke = chartTheme.tree.edgeDefault;
  const boxFill = chartTheme.tree.splitFill;

  if (kind === "tree") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full" aria-hidden="true">
        <path d="M120 22 C120 38, 68 36, 68 50" fill="none" stroke={stroke} strokeWidth="1.4" />
        <path d="M120 22 C120 38, 172 36, 172 50" fill="none" stroke={c1} strokeWidth="1.8" />
        <path d="M172 64 C172 72, 146 72, 146 78" fill="none" stroke={stroke} strokeWidth="1.2" />
        <path d="M172 64 C172 72, 198 72, 198 78" fill="none" stroke={c1} strokeWidth="1.6" />
        <rect x="82" y="8" width="76" height="16" rx="4" fill={boxFill} stroke={c1} strokeWidth="1.4" />
        <rect x="38" y="48" width="60" height="16" rx="4" fill={boxFill} stroke={stroke} strokeWidth="1.2" />
        <rect x="142" y="48" width="60" height="16" rx="4" fill={boxFill} stroke={c1} strokeWidth="1.4" />
        <circle cx="146" cy="79" r="4" fill={stroke} />
        <circle cx="198" cy="79" r="4.5" fill={c3} />
      </svg>
    );
  }

  if (kind === "churn") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full" aria-hidden="true">
        <line x1="28" y1="74" x2="212" y2="74" stroke={stroke} strokeWidth="1.2" />
        <line x1="28" y1="14" x2="28" y2="74" stroke={stroke} strokeWidth="1.2" />
        <path d="M32 70 C85 70, 96 18, 206 18" fill="none" stroke={c2} strokeWidth="2.2" />
        <line x1="120" y1="14" x2="120" y2="74" stroke={c1} strokeDasharray="3 3" strokeWidth="1.4" />
        <circle cx="120" cy="44" r="4.5" fill={c1} />
      </svg>
    );
  }

  if (kind === "clusters") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full" aria-hidden="true">
        {[
          [56, 32], [68, 24], [62, 42], [48, 36],
          [124, 58], [136, 52], [130, 66], [116, 62],
          [184, 28], [194, 38], [176, 36], [188, 22],
        ].map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="3.8"
            fill={idx < 4 ? c1 : idx < 8 ? c2 : c3}
            fillOpacity="0.88"
          />
        ))}
      </svg>
    );
  }

  if (kind === "forest") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-65" aria-hidden="true">
        {[58, 120, 182].map((x) => (
          <g key={x}>
            <line x1={x} y1="22" x2={x - 16} y2="52" stroke={stroke} strokeWidth="1.2" />
            <line x1={x} y1="22" x2={x + 16} y2="52" stroke={stroke} strokeWidth="1.2" />
            <circle cx={x} cy="22" r="5" fill={boxFill} stroke={c2} strokeWidth="1.4" />
            <circle cx={x - 16} cy="52" r="4" fill={boxFill} stroke={stroke} />
            <circle cx={x + 16} cy="52" r="4" fill={boxFill} stroke={stroke} />
          </g>
        ))}
      </svg>
    );
  }

  if (kind === "forecast") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-65" aria-hidden="true">
        <polyline points="24,62 54,54 84,58 114,42 144,46" fill="none" stroke={c1} strokeWidth="1.8" />
        <polyline points="144,46 174,34 204,28 220,24" fill="none" stroke={c2} strokeDasharray="4 3" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 240 88" className="h-24 w-full opacity-65" aria-hidden="true">
      {[24, 44, 64].map((y1) =>
        [20, 44, 68].map((y2) => (
          <line key={`${y1}-${y2}`} x1="62" y1={y1} x2="120" y2={y2} stroke={stroke} strokeWidth="1" />
        )),
      )}
      {[20, 44, 68].map((y2) =>
        [34, 54].map((y3) => (
          <line key={`${y2}-${y3}`} x1="120" y1={y2} x2="178" y2={y3} stroke={stroke} strokeWidth="1" />
        )),
      )}
      {[24, 44, 64].map((y) => (
        <circle key={`l1-${y}`} cx="62" cy={y} r="4" fill={boxFill} stroke={c1} strokeWidth="1.2" />
      ))}
      {[20, 44, 68].map((y) => (
        <circle key={`l2-${y}`} cx="120" cy={y} r="4" fill={boxFill} stroke={c2} strokeWidth="1.2" />
      ))}
      {[34, 54].map((y) => (
        <circle key={`l3-${y}`} cx="178" cy={y} r="4" fill={boxFill} stroke={c3} strokeWidth="1.2" />
      ))}
    </svg>
  );
}

function schematicForExperiment(exp: ExperimentMetadata): "tree" | "churn" | "clusters" {
  if (exp.ml_task === "classification") return "churn";
  if (exp.ml_task === "clustering") return "clusters";
  return "tree";
}

type CategoryFilter = "All" | "Supervised" | "Unsupervised" | "Time Series";

export function ExperimentGalleryPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<CategoryFilter>("All");
  const [activeStepIdx, setActiveStepIdx] = useState<number>(5);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const {
    data: liveExperiments,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["experiments"],
    queryFn: fetchExperimentCatalog,
  });

  const csvMutation = useMutation({
    mutationFn: uploadCsvExperimentSession,
    onSuccess: (session) => {
      setUploadError(null);
      navigate(`/workspace/${session.session_id}`);
    },
    onError: (err: unknown) => {
      setUploadError(err instanceof Error ? err.message : "Failed to upload CSV dataset.");
    },
  });

  const processCsvFile = (file: File | null | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setUploadError("Please select a valid .csv file.");
      return;
    }
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      csvMutation.mutate({
        filename: file.name,
        csv_content: content,
      });
    };
    reader.onerror = () => setUploadError("Could not read the selected file.");
    reader.readAsText(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    processCsvFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    processCsvFile(e.dataTransfer.files?.[0]);
  };

  const visibleLive = (liveExperiments ?? []).filter((exp) => {
    if (filter === "All") return true;
    if (filter === "Unsupervised") return exp.ml_task === "clustering";
    if (filter === "Supervised") return exp.ml_task !== "clustering";
    return false;
  });

  const visiblePreviews =
    filter === "All"
      ? COMING_SOON_EXPERIMENTS
      : COMING_SOON_EXPERIMENTS.filter((c) => c.category === filter);

  const activeStep = WORKFLOW_STEPS[activeStepIdx];

  return (
    <div className="lab-paper-dots min-h-screen text-lab-text">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Sticky Editorial Navigation */}
      <header className="sticky top-0 z-30 border-b-2 border-lab-borderStrong/25 bg-lab-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-lab-borderStrong bg-lab-emerald/20 font-mono text-xs font-bold text-lab-emerald">
              ML
            </span>
            <span className="text-sm font-semibold tracking-tight text-lab-text">
              Visual AI &amp; ML Studio
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-lab-muted md:flex">
            <a href="#how-it-works" className="transition-colors hover:text-lab-text">
              Glass-Box
            </a>
            <a href="#workflow" className="transition-colors hover:text-lab-text">
              Workflow
            </a>
            <a href="#experiments" className="transition-colors hover:text-lab-text">
              Experiments
            </a>
            <a href="#models" className="transition-colors hover:text-lab-text">
              Models
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggleButton />
            <a
              href="#experiments"
              className="lab-brutal-btn inline-flex items-center gap-1.5 rounded-lg bg-lab-emerald/25 px-3.5 py-1.5 text-xs font-semibold text-lab-emerald"
            >
              Launch a Lab
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl space-y-16 px-6 py-12">
        {/* SECTION 1: HERO */}
        <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-md border border-lab-borderStrong bg-lab-surface px-2.5 py-1 font-mono text-[11px] font-medium text-lab-cyan">
              GLASS-BOX MACHINE LEARNING STUDIO
            </div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-lab-text sm:text-4xl">
              Turn black-box machine learning into an observable laboratory.
            </h1>
            <p className="text-sm leading-relaxed text-lab-muted">
              Inspect real data defects, clean and split without leakage, fit 13 real Scikit-learn
              models across Regression, Classification, and Clustering, and watch predictions trace
              through internal model structures live in your browser.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#experiments"
                className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-emerald/25 px-5 py-2.5 text-xs font-semibold text-lab-emerald"
              >
                Explore Experiments
                <ArrowRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                disabled={csvMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-surface px-4 py-2.5 text-xs font-semibold text-lab-text"
              >
                <Upload className="h-3.5 w-3.5 text-lab-cyan" />
                {csvMutation.isPending ? "Loading CSV..." : "Upload a CSV"}
              </button>
            </div>

            {uploadError && (
              <p className="rounded-lg border border-lab-rose bg-lab-rose/10 px-3 py-2 text-xs text-lab-rose">
                {uploadError}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <HeroInteractivePreview />
          </div>
        </section>

        {/* SECTION 2: BLACK BOX VS GLASS BOX */}
        <section id="how-it-works" className="scroll-mt-20 space-y-4">
          <div className="max-w-2xl">
            <div className="font-mono text-[11px] font-semibold text-lab-cyan">
              WHY GLASS-BOX LEARNING
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-lab-text">
              Move beyond single benchmark scores
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <article className="space-y-4 rounded-xl border border-lab-border bg-lab-surface p-6">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold text-lab-rose">
                <EyeOff className="h-4 w-4" />
                Standard Black-Box Workflow
              </div>
              <BlackBoxAnimation />
              <p className="text-xs leading-relaxed text-lab-muted">
                One-line library abstractions hide silent train/test leakage, label drift, skewed
                outliers, and why individual inputs trigger confident errors.
              </p>
            </article>

            <article className="space-y-4 rounded-xl border border-lab-border bg-lab-surface p-6">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold text-lab-emerald">
                <Eye className="h-4 w-4" />
                Visual AI &amp; ML Studio (Glass Box)
              </div>
              <GlassBoxAnimation />
              <p className="text-xs leading-relaxed text-lab-muted">
                Every preprocessing fill value, split threshold, linear coefficient, confusion
                matrix, and live inference path is extracted directly from fitted Scikit-learn
                estimators and surfaced interactively.
              </p>
            </article>
          </div>
        </section>

        {/* SECTION 3: INTERACTIVE 8-PHASE PIPELINE STRIP */}
        <section id="workflow" className="scroll-mt-20 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="font-mono text-[11px] font-semibold text-lab-cyan">
                THE 8-PHASE WORKSPACE
              </div>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-lab-text">
                Every stage connected with automatic dependency tracking
              </h2>
            </div>
            <span className="font-mono text-[11px] text-lab-dim">
              Click any step to preview what happens
            </span>
          </div>

          <div className="rounded-xl border border-lab-border bg-lab-surface p-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isSelected = idx === activeStepIdx;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`rounded-lg border px-2.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-lab-borderStrong bg-lab-emerald/20 text-lab-emerald"
                        : "border-lab-border bg-lab-bg/60 text-lab-muted hover:text-lab-text"
                    }`}
                  >
                    <div className="font-mono text-[10px] font-bold">{step.num}</div>
                    <div className="mt-0.5 text-xs font-semibold">{step.short}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-1 items-center gap-5 border-t border-lab-border pt-5 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-5">
                <div className="font-mono text-xs font-semibold text-lab-text">
                  Phase {activeStep.num} · {activeStep.title}
                </div>
                <p className="text-xs leading-relaxed text-lab-muted">{activeStep.detail}</p>
                <p className="font-mono text-[10px] text-lab-dim">
                  Editing an upstream phase automatically invalidates stale downstream results.
                </p>
              </div>
              <div className="lg:col-span-7">
                <WorkflowStageAnimation stepIndex={activeStepIdx} />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: FULL FILTERABLE EXPERIMENT GALLERY + CSV UPLOAD */}
        <section id="experiments" className="scroll-mt-20 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-lab-border pb-4">
            <div>
              <div className="font-mono text-[11px] font-semibold text-lab-emerald">
                INTERACTIVE LABORATORIES
              </div>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-lab-text">
                Choose an experiment or bring your own CSV
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-lab-borderStrong bg-lab-surface p-1">
              {(["All", "Supervised", "Unsupervised", "Time Series"] as CategoryFilter[]).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilter(cat)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      filter === cat
                        ? "bg-lab-elevated font-semibold text-lab-cyan"
                        : "text-lab-muted hover:text-lab-text"
                    }`}
                  >
                    {cat}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Drag-and-Drop CSV Banner */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-5 transition-colors ${
              isDragging
                ? "border-lab-cyan bg-lab-cyan/10"
                : "border-lab-borderStrong bg-lab-surface hover:border-lab-cyan"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-lab-borderStrong bg-lab-amber/20 text-lab-amber">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-lab-text">
                    Bring your own CSV dataset
                  </h3>
                  <p className="mt-0.5 text-xs text-lab-muted">
                    Drop any <code className="text-lab-cyan">.csv</code> file here (up to 5 MB).
                    Column types, target candidate, and task mode are inferred automatically and
                    editable in Phase 1.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={csvMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-amber/25 px-4 py-2 text-xs font-semibold text-lab-amber disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                {csvMutation.isPending ? "Loading CSV..." : "Select CSV & Start"}
              </button>
            </div>
          </div>

          {isLoading && <LoadingState label="Loading experiment gallery..." />}

          {isError && (
            <ErrorState
              title="Could not reach the ML Studio backend"
              message={
                error instanceof Error
                  ? error.message
                  : "Ensure the FastAPI server is running on port 8000."
              }
              onRetry={() => refetch()}
            />
          )}

          {!isLoading && !isError && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {visibleLive.map((exp) => (
                <Link
                  key={exp.id}
                  to={`/experiments/${exp.id}`}
                  className="group flex flex-col justify-between overflow-hidden rounded-xl border border-lab-borderStrong bg-lab-surface shadow-brutal-sm transition-all hover:-translate-y-0.5 hover:shadow-brutal"
                >
                  <div>
                    <div className="lab-graph-canvas border-b border-lab-border px-4 py-2">
                      <MiniSchematic kind={schematicForExperiment(exp)} />
                    </div>

                    <div className="p-5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span
                          className={
                            exp.ml_task === "clustering"
                              ? "font-semibold text-lab-emerald"
                              : exp.ml_task === "classification"
                                ? "font-semibold text-lab-violet"
                                : "font-semibold text-lab-cyan"
                          }
                        >
                          {exp.task_type}
                        </span>
                        <span className="rounded border border-lab-emerald/50 bg-lab-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-lab-emerald">
                          Interactive
                        </span>
                      </div>

                      <h3 className="mt-2.5 text-base font-semibold tracking-tight text-lab-text group-hover:text-lab-cyan">
                        {exp.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-lab-muted">
                        {exp.description}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-lab-dim">
                        <span>{exp.difficulty}</span>
                        <span>·</span>
                        <span>~{exp.estimated_minutes} min</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-lab-border px-5 py-3 text-xs">
                    <span className="font-mono text-[11px] text-lab-dim">
                      {exp.dataset.record_count} synthetic rows
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-lab-cyan">
                      View details
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              ))}

              {/* Promoted Interactive Neural Network Card */}
              {(filter === "All" || filter === "Supervised") && (
                <Link
                  to="/labs/digits"
                  className="group flex flex-col justify-between overflow-hidden rounded-xl border border-lab-borderStrong bg-lab-surface shadow-brutal-sm transition-all hover:-translate-y-0.5 hover:shadow-brutal"
                >
                  <div>
                    <div className="lab-graph-canvas border-b border-lab-border px-4 py-2">
                      <MiniSchematic kind="mlp" />
                    </div>
                    <div className="p-5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-lab-amber">Neural Network</span>
                        <span className="rounded border border-lab-emerald/50 bg-lab-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-lab-emerald">
                          Interactive
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-semibold tracking-tight text-lab-text group-hover:text-lab-amber">
                        Handwritten Digit Explorer
                      </h3>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-lab-muted">
                        Draw digits live and watch a real 64 → 32 → 16 → 10 neural network activate
                        layer by layer, replay Epochs 1–45, and inspect 2,778 learned weights.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-lab-dim">
                        <span>Adam MLP</span>
                        <span>·</span>
                        <span>Intermediate</span>
                        <span>·</span>
                        <span>~10 min</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-lab-border px-5 py-3 text-xs">
                    <span className="font-mono text-[11px] text-lab-dim">
                      1,797 real 8×8 digits
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-lab-amber">
                      Open Neural Lab
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              )}

              {visiblePreviews.map((card) => (
                <article
                  key={card.id}
                  aria-disabled="true"
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-lab-border bg-lab-surface/75 opacity-80"
                >
                  <div>
                    <div className="lab-graph-canvas border-b border-lab-border px-4 py-2 opacity-75">
                      <MiniSchematic kind={card.schematic} />
                    </div>

                    <div className="p-5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-lab-dim">{card.taskType}</span>
                        <span className="rounded border border-lab-border bg-lab-elevated px-2 py-0.5 text-[10px] text-lab-dim">
                          Coming soon
                        </span>
                      </div>

                      <h3 className="mt-2.5 text-base font-semibold tracking-tight text-lab-text">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-lab-muted">
                        {card.summary}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-lab-dim">
                        <span>{card.algorithm}</span>
                        <span>·</span>
                        <span>{card.difficulty}</span>
                        <span>·</span>
                        <span>{card.estimatedTime}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-lab-border px-5 py-3 font-mono text-[11px] text-lab-dim">
                    <span>Planned laboratory</span>
                    <span>In development</span>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Dedicated Neural Network Lab Subsection under Interactive Laboratories */}
          <div className="pt-2">
            <DigitsNnSpotlight />
          </div>
        </section>

        {/* SECTION 5: MODEL COVERAGE */}
        <section id="models" className="scroll-mt-20 space-y-4">
          <div className="max-w-2xl">
            <div className="font-mono text-[11px] font-semibold text-lab-violet">
              ALGORITHM REGISTRY · 13 LIVE ESTIMATORS
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-lab-text">
              Classical ML literacy across all three learning modes
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {MODEL_GROUPS.map((group) => (
              <article
                key={group.mode}
                className="flex flex-col justify-between rounded-xl border border-lab-border bg-lab-surface p-5"
              >
                <div>
                  <span
                    className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${group.badgeTone}`}
                  >
                    {group.mode}
                  </span>
                  <ul className="mt-4 space-y-2 font-mono text-xs text-lab-text">
                    {group.models.map((m) => (
                      <li key={m} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-lab-borderStrong" />
                        {m}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5 border-t border-lab-border pt-3 font-mono text-[10px] text-lab-dim">
                  {group.visuals}
                </div>
              </article>
            ))}
          </div>

          <div className="rounded-xl border border-lab-border bg-lab-elevated/60 px-5 py-3.5 text-xs text-lab-muted">
            <strong className="font-mono text-lab-text">On the horizon:</strong> Interactive
            epoch-by-epoch Training Replay (Play / Pause / Scrub), Dense Neural Network (MLP) weight
            webs, and 2D coordinate &amp; handwritten digit canvases.
          </div>
        </section>

        {/* SECTION 6: WHO IT'S BUILT FOR */}
        <section className="border-t border-lab-border pt-10">
          <div className="mb-4 font-mono text-[11px] font-semibold text-lab-dim">
            BUILT FOR ACTIVE DISCOVERY
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCE_PILLARS.map((item) => (
              <div key={item.title} className="rounded-xl border border-lab-border bg-lab-surface p-4">
                <h3 className="text-xs font-semibold text-lab-text">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-lab-muted">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer (no stack tags) */}
      <footer className="mt-10 border-t border-lab-border bg-lab-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-xs text-lab-muted">
          <div>
            <span className="font-semibold text-lab-text">Visual AI &amp; ML Studio</span>
            <span className="mx-2 text-lab-borderStrong">·</span>
            <span>A glass-box laboratory for observing and understanding machine learning.</span>
          </div>
          <a
            href="https://github.com/hermes13002/Visual-AI-ML-Studio"
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[11px] font-medium text-lab-cyan hover:underline"
          >
            GitHub Repository →
          </a>
        </div>
      </footer>
    </div>
  );
}
