# Visual AI & ML Studio — Product Audit & Roadmap

> **Document Purpose:** Aligns the *Interactive Visual AI & Machine Learning Studio ("Glass-Box" Platform)* product vision with the current working implementation, identifies gaps, and defines a prioritized execution roadmap.

---

## 1. Current State vs. Product Vision

### What Is Built & Working Today

| Vision Pillar | Status | Current Implementation |
| :--- | :--- | :--- |
| **"Glass-Box" 8-Phase Tabular Workflow** | **Built** | Real end-to-end Scikit-learn pipeline: Data Understanding → Cleaning (with Undo) → EDA + Interactive Analysis Builder → Leakage-Safe Split & Preprocessing → Feature Engineering → Model Training → Evaluation & Comparison → Live Inference, with strict backend downstream invalidation. |
| **Multi-Task, Multi-Algorithm Engine** | **Built** | Declarative 13-algorithm Scikit-learn registry (`GET /api/algorithms`) spanning **Regression (5)**, **Classification (5)**, and **Clustering (3)** with automatic algorithm-aware `StandardScaler`. |
| **Classical ML & Tree Visualisation** | **Built** | Interactive D3 Decision Tree extracted directly from `model.tree_` (zoom, pan, node inspector, animated root-to-leaf path), Random Forest member-tree inspector (`Tree #1..N`) + ensemble spread, and Linear/Logistic signed coefficient charts. |
| **Curated Gallery + "Bring Your Own Data" (CSV)** | **Built** | 3 live interactive synthetic labs (House Price Regression, Customer Churn Classification, Customer Segmentation Clustering) plus drag-and-drop CSV upload (`POST /api/sessions/upload-csv`) with automatic schema/target/mode inference and live Mode/Target switching in Phase 1. |
| **Live Side-by-Side Inference Playground** | **Built** | Dedicated full-screen **Live Inference Studio** with auto-generated feature sliders streaming real-time predictions, animated tree paths, class probability bars, additive linear breakdowns, or cluster centroid distances. |
| **Foundational Visual Diagnostics** | **Built** | Overfitting/underfitting fit diagnosis, Confusion Matrix heatmap, ROC curve & AUC, Actual vs. Predicted scatter, Residual histogram, 2D PCA Cluster Projection, and cross-algorithm benchmark table. |
| **Editorial / Notebook Aesthetic** | **Built** | Warm Paper / Soft Neobrutalist default theme with dot-grid/graph-paper canvases, bold ink framing, and a persistent Paper ↔ Dark toggle. |

---

## 2. Gap Analysis (Vision Document vs. Current Site)

| Gap Area | Vision Requirement | Current State |
| :--- | :--- | :--- |
| **Live Training Replay (Play / Pause / Scrub)** | Training behaves like a media timeline — watch weights, boundaries, and error gradients evolve; pause and scrub backward to compare early vs. final states. | Single `.fit()` call showing only the final trained state. |
| **Neural Networks (MLP & CNN) + Visual Inputs** | Dense Neural Networks (weighted web + pulsing activations), CNN filter maps, handwritten digit drawing canvas, and image archive uploads. | Strictly tabular data + classical ML (Trees, Forests, Boosting, Linear/Logistic, KNN, Clustering). |
| **Natural-Language Blueprint Generation** | Describe an objective in plain English (*"Explain why a decision tree separates credit risks"*) and generate a ready-to-run dataset + model blueprint. | Gallery card selection + CSV upload only. |
| **Interactive Diagnostic Drill-Down** | Clickable Confusion Matrix cells revealing exact misclassified rows; dormant/redundant node highlighting on trees; Gradient Boosting stepwise residual relay; Random Forest parallel vote counter. | Static confusion matrix; Gradient Boosting shows metrics/importances only; Random Forest inspects one tree at a time. |
| **Guided 5-Step Beginner Mode** | Simplified 5-step conceptual walkthrough (*Data Observation → Initial Inference → Error Measurement → Internal Adjustment → Unseen Validation*) alongside full experimentation. | Single 8-phase practitioner workflow. |
| **Complete Product Landing / Home Page** | Editorial front page clearly communicating the "Glass-Box" thesis, interactive visual preview, model coverage, and smooth entry into experiments or CSV upload. | Minimal gallery header jumping straight into experiment cards. |
| **Future Horizons** | Collaborative classrooms, shareable snapshots, community hubs, and gamified diagnostic challenges. | Intentionally out of initial PoC scope. |

---

## 3. Prioritized Roadmap

### Phase A — Complete Editorial Home Page & Entry Flow (Next)
- Transform `/` into a cohesive **Warm Paper / Soft Neobrutalist** product homepage that communicates the "Glass-Box" mission while letting visitors immediately explore or launch experiments (or drop a CSV).
- Keep the gallery seamlessly integrated (either on `/` as a dedicated section or split cleanly between Home `/` and Gallery `/gallery`).

### Phase B — Live Training Replay & Dense Neural Network (MLP)
- Add `MLPRegressor` / `MLPClassifier` (or lightweight NumPy MLP) with epoch-by-epoch snapshots.
- Build an interactive **Play / Pause / Scrub Timeline** for both **MLP** (animated weighted web + pulsing activations + live loss curve) and **Gradient Boosting** (`staged_predict` stepwise residual correction).

### Phase C — Deep "Glass-Box" Diagnostics
- **Clickable Confusion Matrix** (click any cell to inspect the exact misclassified test rows and trace their decision path / feature contributions).
- **Dormant / Low-Gain Node Highlighting** directly on the D3 Decision Tree canvas.
- **Random Forest Parallel Vote Counter** showing individual tree votes side by side during live inference.

### Phase D — Natural-Language Blueprint Launcher & 5-Step Guided Mode
- Prompt bar on the Homepage/Gallery that maps natural-language goals to a pre-configured experiment blueprint.
- Optional toggle between **Guided Mode (5 steps)** and **Full Lab Mode (8 phases)**.

### Phase E — Visual / Canvas ML (2D Boundaries & Digit Recognition)
- Interactive 2D coordinate playground (click to place points and watch decision boundaries deform live).
- 28×28 handwritten digit drawing canvas with live MLP/CNN activation visualization.

