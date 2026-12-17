# Interactive Visual AI & Machine Learning Studio

A browser-based proof-of-concept machine-learning laboratory where users perform real Pandas and Scikit-learn operations end to end and observe every transformation, split, tree node, metric, and prediction path interactively.

## Featured Experiment
**House Price Prediction using `sklearn.tree.DecisionTreeRegressor`**
- **Dataset:** Reproducible 600-row **synthetic** housing dataset (`seed=42`) with controlled missing values, exact duplicates, anomalies, and inconsistent categorical labels.
- **8-Phase Workflow:**
  1. Data Understanding
  2. Data Cleaning (with undo stack & live re-profiling)
  3. Exploratory Data Analysis (standard charts + Interactive Analysis Builder)
  4. Data Splitting & Preprocessing (leakage-safe train-only imputation & one-hot encoding, no unnecessary scaling)
  5. Feature Engineering (guarded derived ratios & brackets with pre-apply preview)
  6. Model Training & Interactive D3.js Decision Tree Visualisation
  7. Model Evaluation & Hyperparameter Comparison
  8. Live Inference with Traced Decision Path

## Setup & Run Instructions

### Prerequisites
- Python 3.12+
- Node.js 20+ and npm 10+

### 1. Backend (FastAPI + Pandas + Scikit-learn)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (React + TypeScript + Vite + Tailwind + D3 + Recharts)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173` in your browser. Vite proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 3. Running Tests & Production Build
```powershell
# Backend test suite
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check & production bundle
cd frontend
npm run build
```

