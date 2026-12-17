import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { fetchExperimentCatalog } from "../api/experiments";
import { ErrorState, LoadingState } from "../components/ui/StateFeedback";

interface PreviewExperimentCard {
  id: string;
  title: string;
  category: "Supervised" | "Unsupervised" | "Time Series";
  taskType: string;
  algorithm: string;
  difficulty: string;
  estimatedTime: string;
  summary: string;
  schematic: "churn" | "clusters" | "forest" | "forecast" | "mlp";
}

const COMING_SOON_EXPERIMENTS: PreviewExperimentCard[] = [
  {
    id: "customer-churn-logistic",
    title: "Customer Churn Classification",
    category: "Supervised",
    taskType: "Classification",
    algorithm: "Logistic Regression",
    difficulty: "Beginner",
    estimatedTime: "~15–20 min",
    summary:
      "Inspect class imbalance, tune decision thresholds, and explore ROC curves and confusion matrices.",
    schematic: "churn",
  },
  {
    id: "customer-segmentation-kmeans",
    title: "Customer Segmentation",
    category: "Unsupervised",
    taskType: "Clustering",
    algorithm: "K-Means",
    difficulty: "Intermediate",
    estimatedTime: "~20–25 min",
    summary:
      "Standardise behavioural features, evaluate elbow & silhouette scores, and inspect 2D cluster centroids.",
    schematic: "clusters",
  },
  {
    id: "credit-risk-random-forest",
    title: "Credit Default Risk",
    category: "Supervised",
    taskType: "Classification",
    algorithm: "Random Forest",
    difficulty: "Intermediate",
    estimatedTime: "~25–30 min",
    summary:
      "Compare single trees against bagged ensembles, analyse calibration, and inspect feature importances.",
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
  {
    id: "digit-classifier-mlp",
    title: "Handwritten Digit Explorer",
    category: "Supervised",
    taskType: "Classification",
    algorithm: "Neural Network (MLP)",
    difficulty: "Advanced",
    estimatedTime: "~25–35 min",
    summary:
      "Inspect hidden-layer activations, training loss curves, and misclassified digit samples.",
    schematic: "mlp",
  },
];

const EXPLORATION_PILLARS = [
  {
    title: "Work with data",
    detail: "Audit schema defects, clean real Pandas frames, and prevent leakage.",
  },
  {
    title: "Visualise patterns",
    detail: "Inspect distributions, correlations, and custom bivariate slices.",
  },
  {
    title: "Inspect models",
    detail: "Explore extracted Scikit-learn tree splits, impurities, and leaves.",
  },
  {
    title: "Run experiments",
    detail: "Compare hyperparameters and trace live predictions step by step.",
  },
];

function MiniSchematic({ kind }: { kind: "tree" | PreviewExperimentCard["schematic"] }) {
  if (kind === "tree") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full" aria-hidden="true">
        <path d="M120 22 C120 38, 68 36, 68 50" fill="none" stroke="#2b3a57" strokeWidth="1.4" />
        <path d="M120 22 C120 38, 172 36, 172 50" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
        <path d="M172 64 C172 72, 146 72, 146 78" fill="none" stroke="#2b3a57" strokeWidth="1.2" />
        <path d="M172 64 C172 72, 198 72, 198 78" fill="none" stroke="#22d3ee" strokeWidth="1.6" />
        <rect x="82" y="8" width="76" height="16" rx="4" fill="#101829" stroke="#22d3ee" strokeWidth="1.3" />
        <rect x="38" y="48" width="60" height="16" rx="4" fill="#101829" stroke="#2b3a57" strokeWidth="1.1" />
        <rect x="142" y="48" width="60" height="16" rx="4" fill="#162138" stroke="#22d3ee" strokeWidth="1.3" />
        <circle cx="146" cy="79" r="4" fill="#2b3a57" />
        <circle cx="198" cy="79" r="4.5" fill="#34d399" />
      </svg>
    );
  }

  if (kind === "churn") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-60" aria-hidden="true">
        <line x1="28" y1="74" x2="212" y2="74" stroke="#2b3a57" strokeWidth="1" />
        <line x1="28" y1="14" x2="28" y2="74" stroke="#2b3a57" strokeWidth="1" />
        <path d="M32 70 C85 70, 96 18, 206 18" fill="none" stroke="#818cf8" strokeWidth="1.8" />
        <line x1="120" y1="14" x2="120" y2="74" stroke="#475569" strokeDasharray="3 3" strokeWidth="1" />
      </svg>
    );
  }

  if (kind === "clusters") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-60" aria-hidden="true">
        {[
          [56, 32], [68, 24], [62, 42], [48, 36],
          [124, 58], [136, 52], [130, 66], [116, 62],
          [184, 28], [194, 38], [176, 36], [188, 22],
        ].map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="3.2"
            fill={idx < 4 ? "#22d3ee" : idx < 8 ? "#818cf8" : "#34d399"}
            fillOpacity="0.7"
          />
        ))}
      </svg>
    );
  }

  if (kind === "forest") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-60" aria-hidden="true">
        {[58, 120, 182].map((x) => (
          <g key={x}>
            <line x1={x} y1="22" x2={x - 16} y2="52" stroke="#2b3a57" strokeWidth="1.2" />
            <line x1={x} y1="22" x2={x + 16} y2="52" stroke="#2b3a57" strokeWidth="1.2" />
            <circle cx={x} cy="22" r="5" fill="#162138" stroke="#818cf8" strokeWidth="1.2" />
            <circle cx={x - 16} cy="52" r="4" fill="#101829" stroke="#2b3a57" />
            <circle cx={x + 16} cy="52" r="4" fill="#101829" stroke="#2b3a57" />
          </g>
        ))}
      </svg>
    );
  }

  if (kind === "forecast") {
    return (
      <svg viewBox="0 0 240 88" className="h-24 w-full opacity-60" aria-hidden="true">
        <polyline
          points="24,62 54,54 84,58 114,42 144,46"
          fill="none"
          stroke="#22d3ee"
          strokeWidth="1.6"
        />
        <polyline
          points="144,46 174,34 204,28 220,24"
          fill="none"
          stroke="#818cf8"
          strokeDasharray="4 3"
          strokeWidth="1.6"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 240 88" className="h-24 w-full opacity-60" aria-hidden="true">
      {[24, 44, 64].map((y1) =>
        [20, 44, 68].map((y2) => (
          <line key={`${y1}-${y2}`} x1="62" y1={y1} x2="120" y2={y2} stroke="#2b3a57" strokeWidth="0.9" />
        )),
      )}
      {[20, 44, 68].map((y2) =>
        [34, 54].map((y3) => (
          <line key={`${y2}-${y3}`} x1="120" y1={y2} x2="178" y2={y3} stroke="#2b3a57" strokeWidth="0.9" />
        )),
      )}
      {[24, 44, 64].map((y) => (
        <circle key={`l1-${y}`} cx="62" cy={y} r="4" fill="#162138" stroke="#22d3ee" strokeWidth="1" />
      ))}
      {[20, 44, 68].map((y) => (
        <circle key={`l2-${y}`} cx="120" cy={y} r="4" fill="#162138" stroke="#818cf8" strokeWidth="1" />
      ))}
      {[34, 54].map((y) => (
        <circle key={`l3-${y}`} cx="178" cy={y} r="4" fill="#0f2e28" stroke="#34d399" strokeWidth="1" />
      ))}
    </svg>
  );
}

type CategoryFilter = "All" | "Supervised" | "Unsupervised" | "Time Series";

export function ExperimentGalleryPage() {
  const [filter, setFilter] = useState<CategoryFilter>("All");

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

  const showLive = filter === "All" || filter === "Supervised";
  const visiblePreviews =
    filter === "All"
      ? COMING_SOON_EXPERIMENTS
      : COMING_SOON_EXPERIMENTS.filter((c) => c.category === filter);
  const availableCount = liveExperiments?.length ?? 0;

  return (
    <div className="min-h-screen bg-lab-bg text-lab-text">
      <header className="border-b border-lab-border bg-lab-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-baseline gap-3">
            <h1 className="text-sm font-semibold tracking-tight text-lab-text">
              Visual AI &amp; ML Studio
            </h1>
            <span className="font-mono text-[11px] text-lab-dim">
              FastAPI · Pandas · Scikit-learn
            </span>
          </div>
          <span className="font-mono text-[11px] text-lab-muted">PoC v0.2</span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {/* Product Introduction */}
        <section className="mb-10 max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-lab-text sm:text-3xl">
            Understand how machines learn.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-lab-muted">
            Explore machine learning beyond the predictions. Experiment with data, understand
            algorithms, inspect model behaviour, and discover how intelligent systems learn.
          </p>
        </section>

        {/* Gallery Header & Filters */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-lab-border pb-4">
          <div className="flex items-baseline gap-3">
            <h3 className="text-sm font-semibold text-lab-text">Explore experiments</h3>
            <span className="font-mono text-[11px] text-lab-emerald">
              {availableCount} available
            </span>
            <span className="hidden text-xs text-lab-dim sm:inline">
              · Choose an experiment to inspect its details and enter the workspace.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-lab-border bg-lab-surface p-1">
            {(["All", "Supervised", "Unsupervised", "Time Series"] as CategoryFilter[]).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    filter === cat
                      ? "bg-lab-elevated text-lab-cyan"
                      : "text-lab-muted hover:text-lab-text"
                  }`}
                >
                  {cat}
                </button>
              ),
            )}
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
            {/* Live Interactive Experiment Card(s) */}
            {showLive &&
              liveExperiments?.map((exp) => (
                <Link
                  key={exp.id}
                  to={`/experiments/${exp.id}`}
                  className="group flex flex-col justify-between overflow-hidden rounded-xl border border-lab-cyan/40 bg-lab-surface transition-all hover:border-lab-cyan hover:bg-lab-elevated/35"
                >
                  <div>
                    <div className="border-b border-lab-border bg-[#070b13] px-4 py-2">
                      <MiniSchematic kind="tree" />
                    </div>

                    <div className="p-5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="text-lab-cyan">Regression</span>
                        <span className="font-medium text-lab-emerald">Interactive</span>
                      </div>

                      <h4 className="mt-2 text-base font-semibold tracking-tight text-lab-text group-hover:text-lab-cyan">
                        {exp.title}
                      </h4>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-lab-muted">
                        Explore how decision trees learn patterns in property data and predict house
                        prices across an 8-phase workflow.
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-lab-dim">
                        <span>Decision Tree</span>
                        <span>·</span>
                        <span>{exp.difficulty}</span>
                        <span>·</span>
                        <span>~20–30 min</span>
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

            {/* Planned / Coming Soon Preview Cards */}
            {visiblePreviews.map((card) => (
              <article
                key={card.id}
                aria-disabled="true"
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-lab-border bg-lab-surface/65 opacity-80"
              >
                <div>
                  <div className="border-b border-lab-border bg-[#070b13]/70 px-4 py-2">
                    <MiniSchematic kind={card.schematic} />
                  </div>

                  <div className="p-5">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-lab-dim">{card.taskType}</span>
                      <span className="text-lab-dim">Coming soon</span>
                    </div>

                    <h4 className="mt-2 text-base font-semibold tracking-tight text-lab-text">
                      {card.title}
                    </h4>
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
                  <span>Coming soon</span>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Quiet, flat "Built for exploration" strip */}
        <section className="mt-12 border-t border-lab-border pt-8">
          <div className="mb-4 text-xs font-medium text-lab-muted">Built for exploration</div>
          <div className="grid grid-cols-1 divide-y divide-lab-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {EXPLORATION_PILLARS.map((item) => (
              <div key={item.title} className="py-3 sm:px-4 sm:py-1 first:sm:pl-0">
                <div className="text-xs font-semibold text-lab-text">{item.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-lab-dim">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
