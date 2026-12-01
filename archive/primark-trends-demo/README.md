# Primark Trend-to-Shelf Radar PoC

An enterprise-grade fashion intelligence PoC built for **Primark** to automate garment design discovery and demand validation. The system listens to live pop-culture media and sports signals on social media, translates these trends using Google Gemini AI, validates the demand curve via real-time Google Trends metrics, generates dynamic vector mockups, and automatically compiles manufacturing-ready Tech Packs.

---

## 🏗️ Core Technology Stack

The project is structured as a monorepo containing a high-fidelity client dashboard and an integrated AI analysis backend.

### 1. Frontend Dashboard (`/frontend`)
* **Framework**: Next.js 16.2 (App Router) & React 19.2.
* **Styling**: Tailwind CSS v4 with custom variable-based Theme Sync (supporting smooth Light / Dark mode transitions).
* **Branding**: Customized to the official **Primark Teal (`#009BCB`)** palette. Featured Google Gemini and GCP integrations.
* **Data Visualization**: Customized interactive statistical plots modeled on the Python **Seaborn** library (supporting `lineplot`, `histplot`, and `scatterplot` views with fitted linear regressions and active hover tooltips).
* **Icons**: Lucide React.

### 2. Backend Orchestrator (`/backend`)
* **Server**: Express.js (Node.js) on port 3001.
* **AI Ingestion & Translation**: Powered by the **Google Gen AI SDK (Gemini 2.5 Flash)** to synthesize social conversations, classify aesthetics, and generate raw vector apparel designs.
* **Google Trends API**: Python 3 subprocess bridge using the `pytrends` library.
* **Data Engineering**: Pandas downsampling (resampling hourly, daily, and monthly records to exact intervals).

---

## 🔄 Dynamic Pipeline Architecture

The dashboard visualizes a sequential 5-step pipeline:

```mermaid
graph TD
    A[1. Social Ingestion] -->|Listen signals| B[2. AI Translation]
    B -->|Determine aesthetic| C[3. Google Trends Validation]
    C -->|Quantify interest| D[4. Generative Mockup]
    D -->|Visualize garment| E[5. Vendor Action & Tech Pack]
```

1. **Social Ingestion**: Pulls real-time/fallback social feeds (X/Twitter, TikTok, Instagram, Reddit, Spotify) tracking cultural events (e.g. Euros 2024, Formula 1, tennis championships).
2. **AI Translation**: Gemini 2.5 Flash processes the social noise to output a structured design concept, a broad search keyword, and a specific apparel product title.
3. **Demand Verification**: Google Trends Python service queries the search keyword and returns a factual interest index downsampled based on the lookback range (24 Hours, 7 Days, 30 Days, 12 Months).
4. **Generative Mockup**: Gemini generates a custom, responsive vector SVG flat-sketch mockup matching the aesthetic styling and colorways.
5. **Procurement Action**: Compiles target pricing, bill of materials (BOM), specs, and sizes into an interactive Tech Pack sheet.

---

## 🚀 Running Locally

### Prerequisites
* **Node.js** (v18+)
* **Python 3** with `pandas` and `pytrends` installed.
* **Google Gemini API Key** (set in environment).

### 1. Environment Configuration
Create a `.env` file under `/backend`:
```env
PORT=3001
CORS_ORIGIN=http://localhost:3000
GEMINI_API_KEY=your_gemini_api_key_here
```

### 2. Installation
To install dependencies in both project directories:
```bash
# Install root, backend, and frontend packages
npm install
cd backend && npm install
cd ../frontend && npm install
```

To install the Python requirements:
```bash
pip3 install pandas pytrends
```

### 3. Execution
Start both services in development mode:
```bash
# From root workspace directory
npm run dev
```
* **Frontend Dashboard**: [http://localhost:3000](http://localhost:3000)
* **Backend API**: [http://localhost:3001](http://localhost:3001)

---

## ☁️ Google Cloud (GCP) Deployment

Both frontend and backend are containerized with multi-stage Dockerfiles optimized for deployment to **Google Cloud Run**.

### Deploy Backend
```bash
cd backend
gcloud builds submit --tag gcr.io/[PROJECT_ID]/primark-trends-backend
gcloud run deploy primark-trends-backend \
  --image gcr.io/[PROJECT_ID]/primark-trends-backend \
  --platform managed \
  --allow-unauthenticated \
  --port 3001
```

### Deploy Frontend
Ensure the environment variable `CORS_ORIGIN` in the deployed backend configuration points to the frontend service URL.
```bash
cd frontend
gcloud builds submit --tag gcr.io/[PROJECT_ID]/primark-trends-frontend
gcloud run deploy primark-trends-frontend \
  --image gcr.io/[PROJECT_ID]/primark-trends-frontend \
  --platform managed \
  --allow-unauthenticated \
  --port 3000
```
