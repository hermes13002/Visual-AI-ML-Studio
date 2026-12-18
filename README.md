<p align="center">
  <img src="docs/klarsyn-logo.jpg" alt="Klarsyn — Glass-Box Visual Machine Learning Studio" width="520" />
</p>

<h1 align="center">Klarsyn — Glass-Box Visual Machine Learning Studio</h1>

<p align="center">
  An interactive, browser-based machine learning laboratory where users inspect real data, prevent leakage, train 13 real Scikit-learn models, trace decision paths, and watch a real neural network classify handwritten digits live.
</p>

<p align="center">
  <a href="https://klarsyn.omnilink.sbs/"><strong>Live App: klarsyn.omnilink.sbs →</strong></a>
</p>

---

## Why Klarsyn?

Standard ML workflows hide learning behind black-box terminals and single summary scores. **Klarsyn** (*Nordic for "clear sight"*) turns the full ML lifecycle into a transparent **glass box**:

- **Zero fake metrics or hardcoded trees** — every profile, chart, split, tree node, metric, and prediction is computed live by Pandas, NumPy, and Scikit-learn.
- **Strict downstream dependency invalidation** — changing an upstream cleaning step, split ratio, or engineered feature automatically resets dependent downstream phases on both backend and frontend.
- **Warm Paper & Dark Lab themes** — an editorial engineering-notebook aesthetic with full light/dark parity.

---

## Key Capabilities

### 1. Multi-Task Tabular Engine + Bring Your Own CSV
- **3 Built-in Interactive Laboratories** (clearly labelled synthetic datasets with controlled data-quality defects):
  - **House Price Prediction** *(Regression)*
  - **Customer Churn Prediction** *(Classification)*
  - **Customer Segmentation** *(Clustering)*
- **Custom CSV Upload:** Drag and drop your own CSV file (`<= 3 MB`, `<= 5,000 rows`) with automatic schema profiling, task/target suggestion, and live configuration.
- **13 Real Scikit-learn Estimators:**
  - **Regression (5):** Decision Tree, Linear / Ridge Regression, Random Forest, Gradient Boosting, K-Nearest Neighbors
  - **Classification (5):** Decision Tree, Logistic Regression, Random Forest, Gradient Boosting, K-Nearest Neighbors
  - **Clustering (3):** K-Means, DBSCAN, Agglomerative Clustering

### 2. Full 8-Phase Interactive Workflow
1. **Data Understanding** — Interactive data grid with inline column sparklines, profiling charts, and column inspector.
2. **Data Cleaning** — Missing-value imputation/removal, duplicate removal, IQR outlier handling, domain anomaly cleanup, and generic categorical label standardisation with an undo stack.
3. **Exploratory Data Analysis** — Histograms, correlation heatmaps, box plots, group comparisons, and an interactive Analysis Builder.
4. **Splitting & Preprocessing** — Leakage-safe train/test splitting with train-only imputers, one-hot encoders, and algorithm-aware scaling.
5. **Feature Engineering** — Guarded derived ratios and brackets with pre-application previews and live model-input matrix inspection.
6. **Model Training & Structure Inspection** — Live hyperparameter tuning, D3.js zoom/pan decision tree topology extracted directly from `model.tree_`, Random Forest tree explorer, linear coefficients, and PCA cluster scatter plots.
7. **Evaluation & Hyperparameter Comparison** — Train vs. test metrics, residuals, confusion matrices, silhouette/Davies-Bouldin scores, and side-by-side saved run comparison.
8. **Live Inference & Full-Screen Inference Studio** — Dynamic schema-driven sliders/inputs that score custom records through the fitted pipeline and animate the active decision path in real time.

### 3. Handwritten Digits Neural Network Lab (`/labs/digits`)
- Real `64 → 32 (ReLU) → 16 (ReLU) → 10 (Softmax)` Adam MLP (**2,778 learned parameters**, **97.78% test accuracy** on 360 held-out digits from `sklearn.datasets.load_digits()`).
- **60 FPS interactive drawing canvas** with live signal propagation across curved layer connections.
- **Epoch 1–45 Training Replay scrubber**, interactive `10 × 16` output weights heatmap, training loss sparkline, and real held-out mistake explorer.

---

## Architecture & Tech Stack

| Layer | Stack |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Zustand, D3.js, Recharts, TanStack Table |
| **Backend** | Python 3.12, FastAPI, Pydantic, Pandas, NumPy, Scikit-learn |
| **Deployment** | Cloudflare Workers Static Assets (Frontend) · Google Cloud Run (Backend Docker container) |
| **Production Guardrails** | Session TTL & LRU eviction, bounded undo snapshots, $O(n^2)$ clustering guards (`silhouette_score` sampling & Agglomerative row cap), per-IP rate limiting, React `ErrorBoundary` |

---

## Local Development

### Prerequisites
- Python 3.12+
- Node.js 20+ and npm 10+

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 3. Tests & Production Build
```powershell
# Backend test suite (40 tests)
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend TypeScript check & production bundle
cd frontend
npm run build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full Cloudflare + Google Cloud Run deployment guide.
