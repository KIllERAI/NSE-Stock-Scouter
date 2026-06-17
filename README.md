# Stock Scouter — NSE Trading Companion

A morning scanner and trade analyser for active NSE traders. Built for earnings + momentum trading in the ₹75–₹500 small/mid-cap space.

---

## Quick Start (Local — Docker)

### Prerequisites
- Docker Desktop installed and running

### 1. Clone / navigate to the project
```bash
cd "stock soucter"
```

### 2. Start with Docker Compose
```bash
docker-compose up --build
```

The app is live at **http://localhost:3000**  
The API is live at **http://localhost:8000**

### 3. Test the API
```bash
# Health check
curl http://localhost:8000/health

# Snapshot for MODISON
curl http://localhost:8000/stock/MODISON/snapshot | python -m json.tool

# 30-day history
curl "http://localhost:8000/stock/MODISON/history?days=30"

# News
curl http://localhost:8000/stock/MODISON/news

# Top momentum scanner
curl "http://localhost:8000/scanner/top-momentum?min_price=75&max_price=500"
```

---

## Local Development (No Docker)

### Backend
```bash
cd backend
pip install -r requirements.txt

uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install

# Point to local backend
echo "VITE_API_URL=http://localhost:8000" > .env.local

npm run dev
```

Frontend runs at **http://localhost:3000**, backend at **http://localhost:8000**.

---

## Deploy to Railway

1. Push the repo to GitHub
2. Go to [railway.app](https://railway.app) → **New Project → Deploy from GitHub Repo**
3. Railway auto-detects `docker-compose.yml` and deploys both services
4. Set environment variables in Railway dashboard:
   - Backend: none required
   - Frontend build arg: `VITE_API_URL` → `/api` (uses nginx proxy)

---

## Deploy to Render

### Backend (Web Service)
- **Root directory**: `backend`
- **Build command**: `pip install -r requirements.txt`
- **Start command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment**: Python 3.11

### Frontend (Static Site)
- **Root directory**: `frontend`
- **Build command**: `npm install && npm run build`
- **Publish directory**: `dist`
- **Environment variable**: `VITE_API_URL` → your Render backend URL  
  e.g. `https://stock-scouter-backend.onrender.com`

---

## Architecture

```
stock-scouter/
├── backend/
│   ├── main.py           # FastAPI app — all endpoints
│   ├── nse_symbols.json  # 300+ NSE symbols (weekly refresh)
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── App.jsx              # Router + watchlist seed
│   │   ├── api.js               # API client
│   │   ├── screens/
│   │   │   ├── Scanner.jsx      # Screen 1 — Morning scanner
│   │   │   ├── StockDetail.jsx  # Screen 2 — Stock detail
│   │   │   ├── Watchlist.jsx    # Screen 3 — Watchlist
│   │   │   ├── Blacklist.jsx    # Screen 4 — Blacklist sync
│   │   │   └── Analyser.jsx     # Screen 5 — Trade analyser (hero)
│   │   └── components/
│   │       └── Nav.jsx
│   ├── Dockerfile
│   └── nginx.conf
└── docker-compose.yml
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Server health + market hours status |
| GET | `/symbols` | Full NSE symbol list (for autocomplete) |
| GET | `/stock/{sym}/snapshot` | Live price, volume, support/resistance, MA, earnings |
| GET | `/stock/{sym}/history?days=30` | OHLCV history |
| GET | `/stock/{sym}/news` | yfinance news + NSE announcements |
| GET | `/scanner/top-momentum` | Ranked momentum list with filters |

## Strategy Parameters (can be tuned in `main.py`)

| Parameter | Default |
|-----------|---------|
| Price range | ₹75 – ₹500 |
| Market cap | ₹500 – ₹15,000 Cr |
| Portfolio size | ₹1.2 Cr |
| Max position | ₹18 lakh |
| Default position | ₹9 lakh |
| PEAD window | 5 days |
| Volume spike threshold | 2× |
| Default stop loss | 3% |
| Default target | 6% |

## Notes

- All market data sourced via **yfinance** (Yahoo Finance) — free, no API key needed
- NSE symbols use `.NS` suffix internally (e.g. `MODISON.NS`)
- The scanner batches all 300+ symbol downloads in a single `yf.download()` call for speed
- TTL cache: 3 minutes during market hours, 1 hour when closed
- Watchlist and blacklist stored in **browser localStorage** — no account needed
- Watchlist is pre-seeded with 19 historically traded symbols on first load
