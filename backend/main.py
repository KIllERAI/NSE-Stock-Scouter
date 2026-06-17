"""
Stock Scouter — FastAPI Backend
NSE stock data via yfinance | IST-aware market hours | TTL cache

Performance notes:
- Uses fast_info instead of info (no Yahoo auth, ~10x faster)
- 52-week high/low from fast_info fields, not 1-year history download
- Scanner uses yf.download() batch (one request for all tickers)
- TTL cache: 3 min during market hours, 1 hr when closed
"""

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
import yfinance as yf
import feedparser
import json
import os
import threading
import time
from datetime import datetime, timedelta, date
from typing import List
import pytz

app = FastAPI(title="Stock Scouter API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

IST = pytz.timezone("Asia/Kolkata")
DEFAULT_POSITION = 900_000   # Rs 9 lakh
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ─────────────────────────── TTL Cache ────────────────────────────────────────

class TTLCache:
    def __init__(self):
        self._store: dict = {}
        self._lock = threading.Lock()

    def get(self, key: str):
        with self._lock:
            entry = self._store.get(key)
            if entry and time.monotonic() < entry["exp"]:
                return entry["val"]
            if entry:
                del self._store[key]
        return None

    def set(self, key: str, value, ttl: int = 300):
        with self._lock:
            self._store[key] = {"val": value, "exp": time.monotonic() + ttl}

_cache = TTLCache()

# ─────────────────────────── Helpers ──────────────────────────────────────────

def ist_now() -> datetime:
    return datetime.now(IST)

def is_market_open() -> bool:
    now = ist_now()
    if now.weekday() >= 5:
        return False
    mo = now.replace(hour=9,  minute=15, second=0, microsecond=0)
    mc = now.replace(hour=15, minute=30, second=0, microsecond=0)
    return mo <= now <= mc

def cache_ttl() -> int:
    return 180 if is_market_open() else 3600

def ns(symbol: str) -> str:
    s = symbol.upper().strip()
    return s if s.endswith(".NS") else f"{s}.NS"

def load_symbols() -> List[dict]:
    with open(os.path.join(BASE_DIR, "nse_symbols.json"), encoding="utf-8") as f:
        return json.load(f)

def safe_float(val, default=0.0) -> float:
    try:
        v = float(val)
        return v if v == v else default
    except (TypeError, ValueError):
        return default

def safe_int(val, default=0) -> int:
    try:
        return int(val)
    except (TypeError, ValueError):
        return default

def calc_momentum_score(change_pct: float, volume_ratio: float, earnings_recent: bool) -> float:
    price_score = min(max(change_pct / 5.0 * 40, 0), 40)
    vol_score   = min(max((volume_ratio - 1) / 2.0 * 40, 0), 40)
    earn_score  = 20 if earnings_recent else 0
    return round(price_score + vol_score + earn_score, 1)

def check_earnings_recent(ticker_obj, window_days: int = 5):
    """Return (is_recent, date_str). Uses earnings_dates DataFrame."""
    try:
        ed_df = ticker_obj.earnings_dates
        if ed_df is not None and not ed_df.empty:
            past = ed_df[ed_df.index.tz_convert(IST).date <= date.today()]
            if not past.empty:
                latest_date = past.index[0].date()
                delta = (date.today() - latest_date).days
                return 0 <= delta <= window_days, str(latest_date)
    except Exception:
        pass
    try:
        cal = ticker_obj.calendar
        if isinstance(cal, dict):
            ed = cal.get("Earnings Date")
            if ed:
                if isinstance(ed, (list, tuple)):
                    ed = ed[0]
                if hasattr(ed, "date"):
                    ed = ed.date()
                elif isinstance(ed, str):
                    ed = date.fromisoformat(ed[:10])
                delta = (date.today() - ed).days
                return 0 <= delta <= window_days, str(ed)
    except Exception:
        pass
    return False, None

# ─────────────────────────── Routes ───────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status": "ok",
        "market_open": is_market_open(),
        "server_time_ist": ist_now().strftime("%Y-%m-%d %H:%M:%S"),
    }

@app.get("/symbols")
def get_symbols():
    ckey = "symbols"
    cached = _cache.get(ckey)
    if cached:
        return cached
    result = {"symbols": load_symbols()}
    _cache.set(ckey, result, ttl=86400)   # symbols list changes rarely
    return result

@app.get("/stock/{symbol}/snapshot")
def get_snapshot(symbol: str):
    sym  = symbol.upper().strip()
    ckey = f"snap:{sym}"
    cached = _cache.get(ckey)
    if cached:
        return cached

    try:
        ticker = yf.Ticker(ns(sym))

        # ── fast_info: no Yahoo auth, returns in ~200ms ──────────────────────
        fi = ticker.fast_info

        current_price = safe_float(getattr(fi, "last_price", None))
        prev_close    = safe_float(getattr(fi, "previous_close", None))
        if prev_close <= 0:
            prev_close = current_price

        change_pct = (current_price - prev_close) / prev_close * 100 if prev_close else 0
        change_abs = current_price - prev_close

        today_volume  = safe_int(getattr(fi, "last_volume", None))
        avg_vol_3m    = safe_float(getattr(fi, "three_month_average_volume", None))
        avg_vol_10d   = safe_float(getattr(fi, "ten_day_average_volume", None))
        # Prefer 10-day avg; fall back to 3-month
        avg_volume_5d = avg_vol_10d if avg_vol_10d > 0 else avg_vol_3m
        volume_ratio  = today_volume / avg_volume_5d if avg_volume_5d > 0 else 1.0

        # 52-week from fast_info — no extra network call
        w52_high = safe_float(getattr(fi, "year_high", None))
        w52_low  = safe_float(getattr(fi, "year_low",  None))

        pct_from_high = (current_price - w52_high) / w52_high * 100 if w52_high else 0
        pct_from_low  = (current_price - w52_low)  / w52_low  * 100 if w52_low  else 0

        mc_raw   = safe_float(getattr(fi, "market_cap", None))
        mc_crore = mc_raw / 1e7

        # ── 20-day OHLCV — one network call ──────────────────────────────────
        hist = ticker.history(period="1mo")   # 1mo gives ~21 trading days
        hist = hist.dropna(subset=["Close"])

        if hist.empty or len(hist) < 2:
            raise HTTPException(404, f"No price data for {sym}")

        # If fast_info didn't give us price, use history
        if current_price == 0:
            current_price = safe_float(hist["Close"].iloc[-1])
        if prev_close == 0:
            prev_close = safe_float(hist["Close"].iloc[-2])
            change_pct = (current_price - prev_close) / prev_close * 100 if prev_close else 0
            change_abs = current_price - prev_close

        # Volume from history (more accurate 5-day avg)
        hist_vol5 = hist["Volume"].tail(5)
        avg_vol_hist = safe_float(hist_vol5.mean())
        if avg_vol_hist > 0:
            avg_volume_5d = avg_vol_hist
            if today_volume == 0:
                today_volume = safe_int(hist["Volume"].iloc[-1])
            volume_ratio = today_volume / avg_volume_5d if avg_volume_5d > 0 else 1.0

        # Support / resistance (10-day)
        h10     = hist.tail(10)
        support    = safe_float(h10["Close"].min())
        resistance = safe_float(h10["Close"].max())
        rng = resistance - support
        price_pos_pct = (current_price - support) / rng * 100 if rng > 0 else 50

        # Moving averages
        ma5  = safe_float(hist.tail(5)["Close"].mean())
        ma10 = safe_float(hist.tail(10)["Close"].mean())

        # Volatility
        rets = h10["Close"].pct_change().dropna()
        volatility_pct = safe_float(rets.abs().mean()) * 100

        # Volume trend
        vol_5d = [safe_int(v) for v in hist["Volume"].tail(5).tolist()]
        vol_trend = "increasing" if len(vol_5d) >= 2 and vol_5d[-1] > vol_5d[0] else "decreasing"

        # Earnings (quick attempt — may not always succeed)
        earnings_recent, earnings_date = False, None
        try:
            earnings_recent, earnings_date = check_earnings_recent(ticker)
        except Exception:
            pass

        # Name / sector from fast_info where available, else static symbols list
        name   = getattr(fi, "exchange", sym)   # fast_info has no name; use static below
        sector = "N/A"
        try:
            syms_list = load_symbols()
            meta = next((s for s in syms_list if s["symbol"] == sym), None)
            if meta:
                name   = meta.get("name",   sym)
                sector = meta.get("sector", "N/A")
        except Exception:
            name = sym

        default_qty = round(DEFAULT_POSITION / current_price / 100) * 100 if current_price > 0 else 0

        result = {
            "symbol":             sym,
            "name":               name,
            "price":              round(current_price, 2),
            "prev_close":         round(prev_close, 2),
            "change_pct":         round(change_pct, 2),
            "change_abs":         round(change_abs, 2),
            "volume":             today_volume,
            "avg_volume_5d":      safe_int(avg_volume_5d),
            "volume_ratio":       round(volume_ratio, 2),
            "volume_5d":          vol_5d,
            "volume_trend":       vol_trend,
            "volume_spike":       volume_ratio >= 2.0,
            "week_52_high":       round(w52_high, 2),
            "week_52_low":        round(w52_low,  2),
            "pct_from_52w_high":  round(pct_from_high, 1),
            "pct_from_52w_low":   round(pct_from_low,  1),
            "market_cap_crore":   round(mc_crore, 0),
            "sector":             sector,
            "industry":           "N/A",
            "pe_ratio":           None,
            "support_10d":        round(support, 2),
            "resistance_10d":     round(resistance, 2),
            "price_position_pct": round(price_pos_pct, 1),
            "ma5":                round(ma5,  2),
            "ma10":               round(ma10, 2),
            "momentum_above_ma":  ma5 > ma10,
            "volatility_pct":     round(volatility_pct, 2),
            "earnings_date":      earnings_date,
            "earnings_recent":    earnings_recent,
            "default_quantity":   default_qty,
            "momentum_score":     calc_momentum_score(change_pct, volume_ratio, earnings_recent),
        }

        _cache.set(ckey, result, ttl=cache_ttl())
        return result

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Error fetching {sym}: {str(e)}")


@app.get("/stock/{symbol}/history")
def get_history(symbol: str, days: int = Query(30, ge=5, le=365)):
    sym  = symbol.upper().strip()
    ckey = f"hist:{sym}:{days}"
    cached = _cache.get(ckey)
    if cached:
        return cached

    try:
        ticker = yf.Ticker(ns(sym))
        period = "1mo" if days <= 30 else ("3mo" if days <= 90 else "1y")
        hist   = ticker.history(period=period)

        if hist.empty:
            raise HTTPException(404, f"No history for {sym}")

        hist = hist.tail(days)
        result = {
            "symbol":  sym,
            "dates":   [d.strftime("%Y-%m-%d") for d in hist.index],
            "opens":   [round(safe_float(v), 2) for v in hist["Open"]],
            "highs":   [round(safe_float(v), 2) for v in hist["High"]],
            "lows":    [round(safe_float(v), 2) for v in hist["Low"]],
            "closes":  [round(safe_float(v), 2) for v in hist["Close"]],
            "volumes": [safe_int(v) for v in hist["Volume"]],
        }
        _cache.set(ckey, result, ttl=cache_ttl())
        return result

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/stock/{symbol}/news")
def get_news(symbol: str):
    sym  = symbol.upper().strip()
    ckey = f"news:{sym}"
    cached = _cache.get(ckey)
    if cached:
        return cached

    ticker    = yf.Ticker(ns(sym))
    headlines = []
    announcements = []

    try:
        raw_news = ticker.news or []
        cutoff   = ist_now() - timedelta(hours=48)
        for item in raw_news[:10]:
            ts  = item.get("providerPublishTime", 0)
            pub = datetime.fromtimestamp(ts, tz=IST)
            headlines.append({
                "title":     item.get("title", ""),
                "publisher": item.get("publisher", ""),
                "link":      item.get("link", ""),
                "published": pub.strftime("%d %b %Y, %H:%M IST"),
                "recent":    pub >= cutoff,
            })
    except Exception:
        pass

    try:
        feed = feedparser.parse(
            f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={sym}.NS&region=IN&lang=en-IN"
        )
        for entry in (feed.entries or [])[:5]:
            announcements.append({
                "title": entry.get("title", ""),
                "date":  entry.get("published", ""),
                "link":  entry.get("link", ""),
            })
    except Exception:
        pass

    result = {"symbol": sym, "headlines": headlines[:5], "announcements": announcements[:3]}
    _cache.set(ckey, result, ttl=600)
    return result


@app.get("/scanner/top-momentum")
def get_top_momentum(
    min_price:        float = Query(75.0),
    max_price:        float = Query(500.0),
    min_volume_ratio: float = Query(1.0),
    min_market_cap:   float = Query(500.0),
    max_market_cap:   float = Query(15000.0),
    limit:            int   = Query(60),
):
    ckey = f"scanner:{min_price}:{max_price}:{min_volume_ratio}:{min_market_cap}:{max_market_cap}"
    cached = _cache.get(ckey)
    if cached:
        return cached

    symbols_data = load_symbols()
    # Scan top 200 symbols — balances coverage vs speed
    scan_symbols = symbols_data[:200]
    sym_meta = {
        s["symbol"]: {
            "name":             s.get("name",             s["symbol"]),
            "sector":           s.get("sector",           "N/A"),
            "market_cap_crore": s.get("market_cap_crore", 0),
        }
        for s in scan_symbols
    }

    tickers_ns = [ns(s["symbol"]) for s in scan_symbols]

    try:
        raw = yf.download(
            tickers=tickers_ns,
            period="10d",
            group_by="ticker",
            auto_adjust=True,
            threads=True,
            progress=False,
            show_errors=False,
        )
    except Exception as e:
        return {
            "stocks": [], "error": str(e),
            "last_updated": ist_now().strftime("%Y-%m-%d %H:%M:%S IST"),
            "market_open": is_market_open(), "total_scanned": 0,
        }

    results = []
    for sym_info in scan_symbols:
        sym = sym_info["symbol"]
        tkey = ns(sym)
        try:
            hist = raw[tkey] if len(tickers_ns) > 1 else raw
            hist = hist.dropna(subset=["Close", "Volume"])
            if hist.empty or len(hist) < 2:
                continue

            current_price = safe_float(hist["Close"].iloc[-1])
            if not (min_price <= current_price <= max_price):
                continue

            prev_close = safe_float(hist["Close"].iloc[-2])
            if prev_close <= 0:
                continue

            change_pct   = (current_price - prev_close) / prev_close * 100
            today_volume = safe_float(hist["Volume"].iloc[-1])
            avg_vol_5d   = safe_float(hist["Volume"].tail(5).mean())
            volume_ratio = today_volume / avg_vol_5d if avg_vol_5d > 0 else 1.0

            if volume_ratio < min_volume_ratio:
                continue

            mc = sym_meta[sym]["market_cap_crore"]
            if mc > 0 and not (min_market_cap <= mc <= max_market_cap):
                continue

            score = calc_momentum_score(change_pct, volume_ratio, False)
            if score < 1.0:
                continue

            results.append({
                "symbol":           sym,
                "name":             sym_meta[sym]["name"],
                "price":            round(current_price, 2),
                "change_pct":       round(change_pct, 2),
                "volume":           safe_int(today_volume),
                "avg_volume_5d":    safe_int(avg_vol_5d),
                "volume_ratio":     round(volume_ratio, 2),
                "momentum_score":   score,
                "market_cap_crore": mc,
                "sector":           sym_meta[sym]["sector"],
                "earnings_flag":    False,
                "news_flag":        False,
            })
        except Exception:
            continue

    results.sort(key=lambda x: x["momentum_score"], reverse=True)
    result = {
        "stocks":        results[:limit],
        "last_updated":  ist_now().strftime("%Y-%m-%d %H:%M:%S IST"),
        "market_open":   is_market_open(),
        "total_scanned": len(scan_symbols),
        "total_results": len(results),
    }
    _cache.set(ckey, result, ttl=900 if is_market_open() else 3600)
    return result
