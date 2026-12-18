import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { createExperimentSession, fetchExperimentCatalog } from "../api/experiments";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/StateFeedback";
import { ThemeToggleButton } from "../components/ui/ThemeToggleButton";
import { useStudioStore } from "../store/useStudioStore";

const WORKFLOW_STAGES = [
  "01 Data Understanding",
  "02 Data Cleaning",
  "03 Exploratory Data Analysis",
  "04 Splitting & Preprocessing",
  "05 Feature Engineering",
  "06 Model Training & Tree",
  "07 Evaluation & Comparison",
  "08 Live Inference",
];

const LEARNING_OBJECTIVES = [
  "Understand how tabular regression models estimate continuous prices.",
  "Identify and resolve real data-quality issues (nulls, duplicates, anomalies, label drift).",
  "Explore numerical distributions, correlations, and categorical price hierarchies.",
  "Prevent data leakage by splitting before fitting imputers and encoders.",
  "Observe how decision trees partition data into axis-aligned split rules.",
  "Evaluate generalisation error and trace individual predictions root-to-leaf.",
];

const DATASET_OVERVIEW = [
  "600 deterministic synthetic property observations (seed 42).",
  "6 input features: area, bedrooms, bathrooms, age, location, city-centre distance.",
  "1 continuous regression target: property sale price.",
  "Mixed numerical and categorical variables.",
  "Controlled missing values, exact duplicates, outliers, and inconsistent location labels.",
];

const PRACTICAL_INTERACTIONS = [
  "Clean, deduplicate, cap outliers, and undo transformations on the working dataset.",
  "Run custom univariate, bivariate, and correlation analyses in the EDA builder.",
  "Preview and toggle derived domain features before model fitting.",
  "Adjust DecisionTreeRegressor hyperparameters and retrain on demand.",
  "Zoom, pan, and inspect every node in the extracted D3 decision tree.",
  "Stream live predictions and watch the decision path animate in real time.",
];

function IllustrativeTreePreview() {
  return (
    <div className="lab-graph-canvas flex h-full flex-col justify-between rounded-lg border border-lab-border p-4">
      <div className="flex items-center justify-between font-mono text-[10px] text-lab-dim">
        <span>Illustrative decision tree</span>
        <span className="text-lab-muted">Example visualisation</span>
      </div>

      <svg
        viewBox="0 0 320 175"
        className="my-2 w-full"
        role="img"
        aria-label="Illustrative example of a Decision Tree Regressor structure"
      >
        <path d="M160 36 C160 62, 86 58, 86 84" fill="none" stroke="#2b3a57" strokeWidth="1.5" />
        <path d="M160 36 C160 62, 234 58, 234 84" fill="none" stroke="#f59e0b" strokeWidth="2" />
        <path d="M86 112 C86 130, 48 128, 48 144" fill="none" stroke="#2b3a57" strokeWidth="1.4" />
        <path d="M86 112 C86 130, 124 128, 124 144" fill="none" stroke="#2b3a57" strokeWidth="1.4" />
        <path d="M234 112 C234 130, 196 128, 196 144" fill="none" stroke="#2b3a57" strokeWidth="1.4" />
        <path d="M234 112 C234 130, 272 128, 272 144" fill="none" stroke="#f59e0b" strokeWidth="2" />

        <rect x="96" y="8" width="128" height="28" rx="5" fill="#101829" stroke="#f59e0b" strokeWidth="1.5" />
        <text x="160" y="25" textAnchor="middle" fill="#edf2f7" fontSize="9" fontFamily="JetBrains Mono, monospace">
          area_sqm ≤ 148.5
        </text>

        <rect x="30" y="84" width="112" height="28" rx="5" fill="#101829" stroke="#2b3a57" strokeWidth="1.2" />
        <text x="86" y="101" textAnchor="middle" fill="#a9b8ce" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          dist_km ≤ 11.4
        </text>

        <rect x="178" y="84" width="112" height="28" rx="5" fill="#162138" stroke="#f59e0b" strokeWidth="1.5" />
        <text x="234" y="101" textAnchor="middle" fill="#edf2f7" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          Waterfront ≤ 0.5
        </text>

        <rect x="14" y="144" width="68" height="24" rx="4" fill="#0c1f1c" stroke="#2b3a57" strokeWidth="1" />
        <text x="48" y="159" textAnchor="middle" fill="#8494ad" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          $264k
        </text>

        <rect x="90" y="144" width="68" height="24" rx="4" fill="#0c1f1c" stroke="#2b3a57" strokeWidth="1" />
        <text x="124" y="159" textAnchor="middle" fill="#8494ad" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          $388k
        </text>

        <rect x="162" y="144" width="68" height="24" rx="4" fill="#0c1f1c" stroke="#2b3a57" strokeWidth="1" />
        <text x="196" y="159" textAnchor="middle" fill="#8494ad" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          $512k
        </text>

        <rect x="238" y="144" width="68" height="24" rx="4" fill="#0f2e28" stroke="#34d399" strokeWidth="1.6" />
        <text x="272" y="159" textAnchor="middle" fill="#34d399" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          $694k
        </text>
      </svg>

      <div className="text-[10px] leading-snug text-lab-dim">
        Preview of model visualisation. Real tree topology is extracted from the fitted
        Scikit-learn model in Phase 6.
      </div>
    </div>
  );
}

export function ExperimentDetailPage() {
  const { experimentId } = useParams<{ experimentId: string }>();
  const navigate = useNavigate();
  const { setActiveSessionId, setSelectedPhase } = useStudioStore();

  const {
    data: experiments,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["experiments"],
    queryFn: fetchExperimentCatalog,
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => createExperimentSession(id),
    onSuccess: (session) => {
      setActiveSessionId(session.session_id);
      setSelectedPhase(session.current_phase);
      navigate(`/workspace/${session.session_id}`);
    },
  });

  const exp = experiments?.find((item) => item.id === experimentId);

  return (
    <div className="lab-paper-dots min-h-screen text-lab-text">
      <header className="border-b border-lab-border bg-lab-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-lab-muted transition-colors hover:bg-lab-elevated hover:text-lab-text"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Gallery
            </Link>
            <div className="h-4 w-px bg-lab-border" />
            <span className="text-sm font-semibold tracking-tight text-lab-text">
              Visual AI &amp; ML Studio
            </span>
          </div>
          <ThemeToggleButton />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        {isLoading && <LoadingState label="Loading experiment specification..." />}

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

        {!isLoading && !isError && !exp && (
          <EmptyState
            title="Experiment not found"
            description="Return to the gallery to choose an available interactive experiment."
          />
        )}

        {!isLoading && !isError && exp && (
          <div className="space-y-8 animate-phase-in">
            {/* Primary Experiment Detail Card */}
            <article className="overflow-hidden rounded-xl border border-lab-border bg-lab-surface">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="flex flex-col justify-between p-6 lg:col-span-7">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-lab-muted">
                      <span className="text-lab-cyan">{exp.ml_category}</span>
                      <span className="text-lab-borderStrong">/</span>
                      <span>{exp.task_type}</span>
                      <span className="text-lab-borderStrong">/</span>
                      <span>{exp.difficulty}</span>
                      <span className="text-lab-borderStrong">/</span>
                      <span className="text-lab-amber">Synthetic dataset</span>
                    </div>

                    <h2 className="mt-3 text-2xl font-semibold tracking-tight text-lab-text">
                      {exp.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-lab-muted">
                      {exp.description}
                    </p>

                    <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-lab-border py-4 text-xs sm:grid-cols-4">
                      <div>
                        <dt className="text-[11px] text-lab-dim">Algorithms</dt>
                        <dd className="mt-0.5 font-mono text-[11px] font-medium text-lab-text">
                          {exp.algorithm}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-lab-dim">Records</dt>
                        <dd className="mt-0.5 font-mono font-medium text-lab-text tabular-nums">
                          {exp.dataset.record_count} (seed {exp.dataset.random_seed})
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-lab-dim">Schema</dt>
                        <dd className="mt-0.5 font-mono font-medium text-lab-text tabular-nums">
                          {exp.dataset.target_column
                            ? `${exp.dataset.feature_columns.length} features → ${exp.dataset.target_column}`
                            : `${exp.dataset.feature_columns.length} features (unsupervised)`}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-lab-dim">Est. time</dt>
                        <dd className="mt-0.5 font-mono font-medium text-lab-text tabular-nums">
                          ~{exp.estimated_minutes} min
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-4 text-[11px] leading-relaxed text-lab-dim">
                      {exp.dataset.disclaimer}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={startMutation.isPending}
                      onClick={() => startMutation.mutate(exp.id)}
                      className="lab-brutal-btn inline-flex items-center gap-2 rounded-lg bg-lab-emerald/25 px-5 py-2.5 text-sm font-semibold text-lab-emerald disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {startMutation.isPending ? "Initializing session..." : "Start Experiment"}
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    {startMutation.isError && (
                      <span className="text-xs text-lab-rose">
                        {startMutation.error instanceof Error
                          ? startMutation.error.message
                          : "Failed to initialize experiment session."}
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-t border-lab-border bg-lab-bg/40 p-5 lg:col-span-5 lg:border-l lg:border-t-0">
                  <IllustrativeTreePreview />
                </div>
              </div>
            </article>

            {/* 3-Column Structured Overview: Learning Objectives / Dataset / Interactions */}
            <section className="grid grid-cols-1 divide-y divide-lab-border overflow-hidden rounded-xl border border-lab-border bg-lab-surface lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              <div className="p-5">
                <h3 className="text-xs font-semibold text-lab-text">Learning objectives</h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-lab-muted">
                  {LEARNING_OBJECTIVES.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-lab-cyan">·</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-5">
                <h3 className="text-xs font-semibold text-lab-text">What you&apos;ll be working with</h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-lab-muted">
                  {DATASET_OVERVIEW.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-lab-amber">·</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-5">
                <h3 className="text-xs font-semibold text-lab-text">What you&apos;ll be able to do</h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-lab-muted">
                  {PRACTICAL_INTERACTIONS.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-lab-emerald">·</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* 8-Phase Syllabus Strip */}
            <section className="space-y-3">
              <h3 className="text-xs font-medium text-lab-muted">Included workflow phases</h3>
              <div className="grid grid-cols-2 divide-y divide-lab-border overflow-hidden rounded-lg border border-lab-border bg-lab-surface sm:grid-cols-4 sm:divide-x">
                {WORKFLOW_STAGES.map((stage) => (
                  <div key={stage} className="px-3.5 py-2.5 font-mono text-[11px] text-lab-muted">
                    {stage}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
