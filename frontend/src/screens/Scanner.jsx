import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

const fmt  = (n, d=2) => n == null ? '—' : Number(n).toLocaleString('en-IN',{ minimumFractionDigits:d, maximumFractionDigits:d })
const fmtC = n => n == null ? '—' : `₹${fmt(n)}`
const pct  = n => n == null ? '—' : `${n>=0?'+':''}${fmt(n)}%`

function getBlacklist() { return JSON.parse(localStorage.getItem('blacklist') || '[]') }
function getWatchlist()  { return JSON.parse(localStorage.getItem('watchlist')  || '[]') }
function setWatchlist(w) { localStorage.setItem('watchlist', JSON.stringify(w)) }

function isMarketHours() {
  const now = new Date()
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  const day = ist.getDay()
  if (day === 0 || day === 6) return false
  const h = ist.getHours(), m = ist.getMinutes()
  const mins = h * 60 + m
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30
}

const REFRESH_INTERVAL = 15 * 60 * 1000   // 15 minutes

function ScoreBar({ score }) {
  const w = Math.min(score, 100)
  const color = score >= 60 ? '#10b981' : score >= 30 ? '#f59e0b' : '#8b949e'
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-surface rounded-full overflow-hidden">
        <div style={{ width: `${w}%`, background: color }} className="h-full rounded-full transition-all" />
      </div>
      <span className="text-xs font-mono" style={{ color }}>{fmt(score,1)}</span>
    </div>
  )
}

export default function Scanner() {
  const navigate = useNavigate()
  const [data,       setData]       = useState(null)
  const [loading,    setLoading]    = useState(false)
  const [error,      setError]      = useState(null)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [marketOpen, setMarketOpen] = useState(false)
  const [showBlacklisted, setShowBlacklisted] = useState(false)

  // Filters
  const [minPrice,    setMinPrice]    = useState(75)
  const [maxPrice,    setMaxPrice]    = useState(500)
  const [minVolRatio, setMinVolRatio] = useState(1.0)
  const [capFilter,   setCapFilter]   = useState({ small: true, mid: true, large: false })

  const blacklist = getBlacklist()
  const watchlist = getWatchlist()
  const blSymbols = blacklist.map(b => b.symbol)
  const wlSymbols = watchlist.map(w => w.symbol)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      let minMc = 500, maxMc = 15000
      if (capFilter.small && capFilter.mid && capFilter.large) { minMc = 0; maxMc = 9999999 }
      else if (capFilter.small && capFilter.mid)  { minMc = 500;   maxMc = 15000  }
      else if (capFilter.small && capFilter.large) { minMc = 0;    maxMc = 999999 }
      else if (capFilter.mid && capFilter.large)   { minMc = 5000; maxMc = 999999 }
      else if (capFilter.small)  { minMc = 500;   maxMc = 5000  }
      else if (capFilter.mid)    { minMc = 5000;  maxMc = 15000 }
      else if (capFilter.large)  { minMc = 15000; maxMc = 999999 }

      const res = await api.scanner({
        min_price:        minPrice,
        max_price:        maxPrice,
        min_volume_ratio: minVolRatio,
        min_market_cap:   minMc,
        max_market_cap:   maxMc,
        limit:            80,
      })
      setData(res)
      setMarketOpen(res.market_open)
      setLastUpdate(new Date())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [minPrice, maxPrice, minVolRatio, capFilter])

  // Initial load
  useEffect(() => { fetchData() }, []) // eslint-disable-line

  // Auto-refresh every 15 min during market hours
  const timerRef = useRef(null)
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      if (isMarketHours()) fetchData()
    }, REFRESH_INTERVAL)
    return () => clearInterval(timerRef.current)
  }, [fetchData])

  const addToWatchlist = (sym, price) => {
    const wl = getWatchlist()
    if (wl.some(w => w.symbol === sym)) { alert(`${sym} already in watchlist`); return }
    wl.push({ symbol: sym, addedPrice: price, addedDate: new Date().toISOString().slice(0,10), note: '' })
    setWatchlist(wl)
    alert(`${sym} added to watchlist`)
  }

  const stocks = data?.stocks || []
  const displayed = stocks.filter(s => {
    if (!showBlacklisted && blSymbols.includes(s.symbol)) return false
    return true
  })

  const CapToggle = ({ cap, label }) => (
    <button
      onClick={() => setCapFilter(f => ({ ...f, [cap]: !f[cap] }))}
      className={`px-3 py-1.5 rounded text-sm font-semibold border transition-colors ${
        capFilter[cap]
          ? 'bg-blue/20 border-blue/50 text-blue'
          : 'border-border text-muted hover:text-text'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text mb-1">Morning Scanner</h1>
          <p className="text-muted text-sm">
            Top NSE momentum stocks ranked by composite score (price 40% + volume 40% + earnings 20%)
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Market status */}
          <div className={`flex items-center gap-2 px-4 py-2 rounded-full border font-semibold text-sm ${
            marketOpen
              ? 'border-green/50 bg-green/10 text-green'
              : 'border-border bg-surface2 text-muted'
          }`}>
            <span className={`w-2 h-2 rounded-full ${marketOpen ? 'bg-green pulse-green' : 'bg-muted'}`} />
            {marketOpen ? 'NSE Open' : 'Market Closed'}
          </div>
          {lastUpdate && (
            <span className="text-muted text-xs">
              Updated {lastUpdate.toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})} IST
            </span>
          )}
          <button
            onClick={fetchData}
            disabled={loading}
            className="px-4 py-2 bg-green text-bg rounded-lg font-bold text-sm hover:bg-green/90 disabled:opacity-50 transition-colors"
          >
            {loading ? '⟳ Scanning…' : '⟳ Refresh'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface2 border border-border rounded-xl p-5 mb-6">
        <div className="flex flex-wrap gap-6 items-start">
          {/* Price range */}
          <div className="flex-1 min-w-48">
            <label className="block text-muted text-xs mb-2">
              Price Range: ₹{minPrice} – ₹{maxPrice}
            </label>
            <div className="flex gap-3 items-center">
              <input
                type="number" value={minPrice} min={1} max={maxPrice-1}
                onChange={e => setMinPrice(+e.target.value)}
                className="w-20 bg-surface border border-border rounded px-2 py-1.5 text-sm text-center font-mono"
              />
              <input
                type="range" min={75} max={2000} step={25} value={maxPrice}
                onChange={e => setMaxPrice(+e.target.value)}
                className="flex-1"
              />
              <input
                type="number" value={maxPrice} min={minPrice+1} max={5000}
                onChange={e => setMaxPrice(+e.target.value)}
                className="w-24 bg-surface border border-border rounded px-2 py-1.5 text-sm text-center font-mono"
              />
            </div>
          </div>

          {/* Volume ratio */}
          <div className="min-w-40">
            <label className="block text-muted text-xs mb-2">
              Min Volume Ratio: {fmt(minVolRatio,1)}x
            </label>
            <input
              type="range" min={0.5} max={3} step={0.1} value={minVolRatio}
              onChange={e => setMinVolRatio(+e.target.value)}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted mt-1"><span>0.5x</span><span>3x</span></div>
          </div>

          {/* Market cap */}
          <div>
            <label className="block text-muted text-xs mb-2">Market Cap</label>
            <div className="flex gap-2">
              <CapToggle cap="small" label="Small (<₹5K Cr)" />
              <CapToggle cap="mid"   label="Mid (₹5–15K Cr)" />
              <CapToggle cap="large" label="Large (>₹15K Cr)" />
            </div>
          </div>

          {/* Blacklist toggle */}
          <div>
            <label className="block text-muted text-xs mb-2">Blacklisted stocks</label>
            <button
              onClick={() => setShowBlacklisted(v => !v)}
              className={`px-3 py-1.5 rounded text-sm font-semibold border transition-colors ${
                showBlacklisted
                  ? 'bg-red/20 border-red/50 text-red'
                  : 'border-border text-muted hover:text-text'
              }`}
            >
              {showBlacklisted ? 'Showing' : 'Hidden'}
            </button>
          </div>

          <button
            onClick={fetchData}
            className="self-end px-4 py-2 bg-surface border border-green text-green rounded-lg font-semibold text-sm hover:bg-green/10 transition-colors"
          >
            Apply Filters
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="p-4 mb-4 bg-red/10 border border-red/40 rounded-xl text-red">⚠️ {error}</div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-14 bg-surface2 rounded-xl animate-pulse" />
          ))}
        </div>
      )}

      {/* Table */}
      {!loading && displayed.length > 0 && (
        <div className="bg-surface2 border border-border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full tbl text-sm">
              <thead>
                <tr className="text-muted text-xs border-b border-border">
                  <th className="text-left px-4 py-3 font-semibold w-6">#</th>
                  <th className="text-left px-4 py-3 font-semibold">Symbol</th>
                  <th className="text-right px-4 py-3 font-semibold">Price</th>
                  <th className="text-right px-4 py-3 font-semibold">Change</th>
                  <th className="text-right px-4 py-3 font-semibold">Vol Ratio</th>
                  <th className="text-left px-4 py-3 font-semibold">Score</th>
                  <th className="text-center px-4 py-3 font-semibold">Flags</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((s, i) => {
                  const isBlacklisted = blSymbols.includes(s.symbol)
                  const inWatchlist   = wlSymbols.includes(s.symbol)
                  return (
                    <tr
                      key={s.symbol}
                      className={`border-b border-border/50 hover:bg-surface transition-colors ${
                        isBlacklisted ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="px-4 py-3 text-muted">{i + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {isBlacklisted && (
                            <span className="w-2.5 h-2.5 rounded-full bg-red flex-shrink-0" title="Blacklisted" />
                          )}
                          <div>
                            <div className="font-bold font-mono text-text">{s.symbol}</div>
                            <div className="text-muted text-xs truncate max-w-32">{s.name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {fmtC(s.price)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${
                        s.change_pct >= 0 ? 'text-green' : 'text-red'
                      }`}>
                        {pct(s.change_pct)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-semibold ${
                        s.volume_ratio >= 2 ? 'text-green' : s.volume_ratio >= 1 ? 'text-blue' : 'text-muted'
                      }`}>
                        {fmt(s.volume_ratio, 1)}x
                      </td>
                      <td className="px-4 py-3">
                        <ScoreBar score={s.momentum_score} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {s.earnings_flag && <span title="Recent earnings" className="px-1.5 py-0.5 bg-amber/20 text-amber text-xs rounded font-mono">E</span>}
                          {s.news_flag     && <span title="Recent news"     className="px-1.5 py-0.5 bg-blue/20  text-blue  text-xs rounded font-mono">N</span>}
                          {s.volume_ratio >= 2 && <span title="Volume spike" className="px-1.5 py-0.5 bg-green/20 text-green text-xs rounded font-mono">V</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {!inWatchlist && (
                            <button
                              onClick={() => addToWatchlist(s.symbol, s.price)}
                              className="px-2.5 py-1 text-xs bg-blue/10 border border-blue/30 text-blue rounded hover:bg-blue/20 transition-colors"
                            >
                              + Watch
                            </button>
                          )}
                          {inWatchlist && (
                            <span className="px-2.5 py-1 text-xs text-muted border border-border rounded">★</span>
                          )}
                          <button
                            onClick={() => navigate(`/analyse/${s.symbol}`)}
                            className="px-2.5 py-1 text-xs bg-green/10 border border-green/30 text-green rounded hover:bg-green/20 transition-colors font-semibold"
                          >
                            Analyse →
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-border text-muted text-xs">
            Showing {displayed.length} stocks · {data?.total_scanned} scanned ·{' '}
            Auto-refreshes every 15 min during NSE hours
          </div>
        </div>
      )}

      {/* Empty */}
      {!loading && !error && displayed.length === 0 && data && (
        <div className="text-center py-20 text-muted">
          <div className="text-5xl mb-4">📭</div>
          <div className="text-xl">No stocks matched your filters</div>
          <div className="text-sm mt-2">Try relaxing the price range or volume ratio</div>
        </div>
      )}
    </div>
  )
}
