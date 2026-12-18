# Deployment Guide — Cloudflare Pages + Google Cloud Run

This guide deploys **Visual AI & ML Studio** for external testing using:
- **Frontend:** Cloudflare Pages (Free tier, global CDN, automatic GitHub deploys)
- **Backend:** Google Cloud Run (`2 vCPU / 2 GiB RAM`, `--max-instances=1` for in-memory session consistency, Always Free tier + GCP credits)

---

## Prerequisites
1. Code pushed to your GitHub repository (`main` branch).
2. A **Google Cloud** project linked to the billing account holding your monthly credits.
3. [Google Cloud CLI (`gcloud`)](https://cloud.google.com/sdk/docs/install) installed and authenticated.
4. A free **Cloudflare** account connected to your GitHub account.

---

## Step 1 — Deploy the Backend to Google Cloud Run

Open a terminal in the `backend/` folder and run:

```bash
# 1. Sign in and select your GCP project
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

# 2. Enable Cloud Run, Cloud Build, and Artifact Registry (one-time)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

# 3. Deploy directly from backend/Dockerfile
gcloud run deploy visual-ml-studio-api \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --cpu 2 \
  --memory 2Gi \
  --concurrency 40 \
  --min-instances 0 \
  --max-instances 1 \
  --timeout 120 \
  --set-env-vars "CORS_ORIGINS=http://localhost:5173,MAX_SESSIONS=80,SESSION_TTL_MINUTES=45,MAX_CSV_ROWS=5000,MAX_CSV_BYTES=3145728"
```

When it finishes, copy the **Service URL**, e.g.:
`https://visual-ml-studio-api-xxxxxxxxxx-uc.a.run.app`

Verify it is live by visiting:
`https://visual-ml-studio-api-xxxxxxxxxx-uc.a.run.app/api/health`

> **Why `--max-instances 1`?** Experiment sessions currently live in Python memory (`ExperimentSessionManager`). Pinning to 1 instance guarantees every external tester hits the same container and never gets a `404 SessionNotFound` from a second replica.

---

## Step 2 — Deploy the Frontend to Cloudflare Pages

1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Select your `Visual-AI-ML-Studio` repository and `main` branch.
3. Configure build settings:
   - **Framework preset:** `Vite`
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add an **Environment Variable** (for both Production and Preview):
   - **Variable name:** `VITE_API_BASE_URL`
   - **Value:** `https://visual-ml-studio-api-xxxxxxxxxx-uc.a.run.app` *(no trailing slash)*
5. Click **Save and Deploy**.

Cloudflare Pages will publish your site at:
`https://<your-project-name>.pages.dev`

*(SPA deep links like `/labs/digits` and `/experiments/<id>` are handled automatically by `frontend/public/_redirects`.)*

---

## Step 3 — Lock Down CORS on Google Cloud Run

Now that you have your exact Cloudflare Pages URL, update `CORS_ORIGINS` (and optionally `CORS_ORIGIN_REGEX` for branch previews) on Cloud Run:

```bash
gcloud run services update visual-ml-studio-api \
  --region us-central1 \
  --update-env-vars "CORS_ORIGINS=https://<your-project-name>.pages.dev,CORS_ORIGIN_REGEX=https://.*\.your-project-name\.pages\.dev"
```

---

## Step 4 — Recommended Billing Safety Net (1 Minute)

In **Google Cloud Console → Billing → Budgets & Alerts**:
- Create a monthly budget of **\$10** with email alerts at 50%, 90%, and 100%.
- With `--min-instances 0`, idle cost is **\$0**, and the Cloud Run Always Free tier covers ~25 hours of active 2-vCPU request execution/month before touching your credits.
- For an important live demo day where you want zero cold starts, temporarily set `--min-instances 1`, then switch back to `--min-instances 0` afterward.

---

## Step 5 — External-Testing Smoke Checklist

1. Open `https://<your-project-name>.pages.dev` and confirm the Home Page loads with zero console/CORS errors.
2. Open `/labs/digits` and hard-refresh the browser (`Ctrl+R`) — confirm no Cloudflare `404` and digits draw + predict smoothly.
3. Launch **House Price Prediction**, complete Phases 1–8, and verify Live Inference responds in <200 ms.
4. Upload a real CSV from the Home Page, verify the bottom bar shows `uploaded CSV (<filename>)`, and train a model.

