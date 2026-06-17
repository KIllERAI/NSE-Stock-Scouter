import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ComposedChart, Line, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, ResponsiveContainer, ReferenceLine, Legend,
} from 'recharts'
import { api } from '../api'

// ─── Constants ────────────────────────────────────────────────────────────────
const PORTFOLIO  = 12_000_000
const MAX_POS    = 1_800_000
const DEFAULT_SL_PCT = 3.0     // 3% stop loss
const DEFAULT_TGT_PCT = 6.0    // 6% target

// ─── Utilities ────────────────────────────────────────────────────────────────
const fmt  = (n, d = 2) => (n == null ? '—' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }))
const fmtC = (n)        => (n == null ? '—' : `₹${fmt(n)}`)
const fmtCr= (n)        => (n == null ? '—' : `₹${fmt(n, 0)} Cr`)
const pct  = (n)        => (n == null ? '—' : `${n >= 0 ? '+' : ''}${fmt(n)}%`)

function getBlacklist() { return JSON.parse(localStorage.getItem('blacklist') || '[]') }
function getWatchlist()  { return JSON.parse(localStorage.getItem('watchlist')  || '[]') }
function setWatchlist(w) { localStorage.setItem('watchlist', JSON.stringify(w)) }

// ─── Sub-components ───────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="flex items-center justify-center h-40">
      <div className="w-10 h-10 border-4 border-surface2 border-t-green rounded-full animate-spin" />
    </div>
  )
}

function CheckItem({ label, pass, bonus = false }) {
  return (
    <div className={`flex items-center gap-4 p-4 rounded-lg border ${
      pass
        ? 'border-green/30 bg-green/5'
        : 'border-red/30 bg-red/5'
    }`}>
      <span className={`text-4xl font-bold leading-none ${pass ? 'text-green' : 'text-red'}`}>
        {pass ? '✓' : '✗'}
      </span>
      <div>
        <div className={`text-lg font-semibold ${pass ? 'text-green' : 'text-red'}`}>
          {label}
        </div>
        {bonus && (
          <div className="text-xs text-muted mt-0.5">Bonus signal</div>
        )}
      </div>
    </div>
  )
}

function StatCard({ label, value, sub, color }) {
  return (
    <div className="bg-surface2 rounded-xl p-5 border border-border">
      <div className="text-muted text-sm mb-1">{label}</div>
      <div className={`text-3xl font-bold font-mono ${color || 'text-text'}`}>{value}</div>
      {sub && <div className="text-xs text-muted mt-1">{sub}</div>}
    </div>
  )
}

function SectionTitle({ children }) {
  return (
    <h2 className="text-xl font-bold text-text border-l-4 border-green pl-3 mb-5 mt-8">
      {children}
    </h2>
  )
}

// ─── Symbol Search ────────────────────────────────────────────────────────────

function SymbolSearch({ onSearch, initialSymbol }) {
  const [input, setInput]       = useState(initialSymbol || '')
  const [symbols, setSymbols]   = useState([])
  const [filtered, setFiltered] = useState([])
  const [showDrop, setShowDrop] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    api.symbols().then(d => setSymbols(d.symbols || [])).catch(() => {})
  }, [])

  useEffect(() => {
    if (input.length < 1) { setFiltered([]); return }
    const q = input.toUpperCase()
    setFiltered(
      symbols
        .filter(s => s.symbol.startsWith(q) || s.name?.toLowerCase().includes(input.toLowerCase()))
        .slice(0, 8)
    )
  }, [input, symbols])

  // Close dropdown on outside click
  useEffect(() => {
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setShowDrop(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const submit = sym => {
    const s = sym || input
    if (!s.trim()) return
    setInput(s.toUpperCase())
    setShowDrop(false)
    onSearch(s.toUpperCase())
  }

  return (
    <div ref={ref} className="relative flex gap-3 items-start">
      <div className="relative flex-1 max-w-sm">
        <input
          value={input}
          onChange={e => { setInput(e.target.value.toUpperCase()); setShowDrop(true) }}
          onKeyDown={e => { if (e.key === 'Enter') submit() }}
          onFocus={() => setShowDrop(true)}
          placeholder="NSE symbol e.g. MODISON"
          className="w-full bg-surface2 border border-border rounded-lg px-4 py-3 text-lg font-mono text-text placeholder-muted focus:outline-none focus:border-green"
        />
        {showDrop && filtered.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-surface border border-border rounded-lg overflow-hidden z-50 shadow-xl">
            {filtered.map(s => (
              <button
                key={s.symbol}
                onMouseDown={() => submit(s.symbol)}
                className="w-full text-left px-4 py-2.5 hover:bg-surface2 flex items-center justify-between"
              >
                <span className="font-mono font-bold text-text">{s.symbol}</span>
                <span className="text-muted text-xs truncate ml-3">{s.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        onClick={() => submit()}
        className="px-8 py-3 bg-green text-bg font-bold rounded-lg text-lg hover:bg-green/90 transition-colors"
      >
        Analyse
      </button>
    </div>
  )
}

// ─── Price History Chart ──────────────────────────────────────────────────────

function PriceChart({ histData, support, resistance }) {
  if (!histData?.dates?.length) return null

  const chartData = histData.dates.map((d, i) => ({
    date:   d.slice(5),   // MM-DD
    close:  histData.closes[i],
    volume: histData.volumes[i],
  }))

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    return (
      <div className="bg-surface border border-border rounded-lg p-3 text-sm">
        <div className="text-muted mb-1">{label}</div>
        {payload.map(p => (
          <div key={p.name} style={{ color: p.color }} className="font-mono">
            {p.name === 'close' ? `₹${fmt(p.value)}` : `Vol: ${p.value?.toLocaleString()}`}
          </div>
        ))}
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={340}>
      <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
        <XAxis dataKey="date" tick={{ fill: '#8b949e', fontSize: 11 }} />
        <YAxis
          yAxisId="price"
          orientation="left"
          tick={{ fill: '#8b949e', fontSize: 11 }}
          tickFormatter={v => `₹${v}`}
          domain={['auto', 'auto']}
        />
        <YAxis
          yAxisId="vol"
          orientation="right"
          tick={{ fill: '#8b949e', fontSize: 10 }}
          tickFormatter={v => (v / 1000).toFixed(0) + 'K'}
        />
        <Tooltip content={<CustomTooltip />} />
        <Bar yAxisId="vol" dataKey="volume" fill="#30363d" opacity={0.6} name="volume" />
        <Line yAxisId="price" type="monotone" dataKey="close" stroke="#10b981" dot={false} strokeWidth={2} name="close" />
        {support    && <ReferenceLine yAxisId="price" y={support}    stroke="#ef4444" strokeDasharray="4 4" label={{ value: `S ₹${fmt(support)}`,    fill: '#ef4444', fontSize: 11, position: 'left' }} />}
        {resistance && <ReferenceLine yAxisId="price" y={resistance} stroke="#3b82f6" strokeDasharray="4 4" label={{ value: `R ₹${fmt(resistance)}`, fill: '#3b82f6', fontSize: 11, position: 'left' }} />}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

// ─── Volume Bar Chart ─────────────────────────────────────────────────────────

function VolumeChart({ vol5d, avgVol }) {
  if (!vol5d?.length) return null
  const labels = ['5d ago','4d ago','3d ago','2d ago','Today']
  const data = vol5d.map((v, i) => ({ day: labels[i], volume: v }))
  return (
    <ResponsiveContainer width="100%" height={140}>
      <ComposedChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
        <XAxis dataKey="day" tick={{ fill: '#8b949e', fontSize: 11 }} />
        <YAxis tick={{ fill: '#8b949e', fontSize: 10 }} tickFormatter={v => (v/1000).toFixed(0)+'K'} />
        <Tooltip formatter={v => v.toLocaleString()} />
        <Bar dataKey="volume" fill="#3b82f6" radius={[3,3,0,0]} />
        {avgVol && <ReferenceLine y={avgVol} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Avg', fill: '#f59e0b', fontSize: 11 }} />}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

// ─── Main Analyser Screen ─────────────────────────────────────────────────────

export default function Analyser() {
  const { symbol: urlSymbol } = useParams()
  const navigate = useNavigate()

  const [data, setData]       = useState(null)
  const [hist, setHist]       = useState(null)
  const [news, setNews]       = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)
  const [symbol, setSymbol]   = useState(urlSymbol || '')

  // Trade math state
  const [quantity,   setQuantity]   = useState(0)
  const [entryPrice, setEntryPrice] = useState(0)
  const [slPct,      setSlPct]      = useState(DEFAULT_SL_PCT)
  const [tgtPct,     setTgtPct]     = useState(DEFAULT_TGT_PCT)
  const [tradeType,  setTradeType]  = useState('intraday')

  const blacklist = getBlacklist()

  const analyse = useCallback(async sym => {
    if (!sym) return
    setLoading(true)
    setError(null)
    setData(null)
    setHist(null)
    setNews(null)
    setSymbol(sym)
    navigate(`/analyse/${sym}`, { replace: true })
    try {
      const [snap, h, n] = await Promise.all([
        api.snapshot(sym),
        api.history(sym, 30),
        api.news(sym),
      ])
      setData(snap)
      setHist(h)
      setNews(n)
      // Pre-fill trade math
      const qty = Math.round(9_00_000 / snap.price / 100) * 100 || 100
      setQuantity(qty)
      setEntryPrice(snap.price)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [navigate])

  // Auto-analyse if URL has symbol
  useEffect(() => {
    if (urlSymbol && urlSymbol !== symbol) {
      analyse(urlSymbol)
    }
  }, [urlSymbol]) // eslint-disable-line

  // Derived trade math
  const slPrice    = +(entryPrice * (1 - slPct  / 100)).toFixed(2)
  const tgtPrice   = +(entryPrice * (1 + tgtPct / 100)).toFixed(2)
  const totalCap   = entryPrice * quantity
  const maxLoss    = (entryPrice - slPrice) * quantity
  const tgtProfit  = (tgtPrice  - entryPrice) * quantity
  const rrRatio    = (tgtPrice - entryPrice) / (entryPrice - slPrice) || 0
  const posPct     = (totalCap / PORTFOLIO) * 100
  const exceedsMax = totalCap > MAX_POS
  const isBlacklisted = symbol ? blacklist.some(b => b.symbol === symbol) : false

  // Entry checklist
  const checks = data ? [
    {
      label: `Price in range (₹75–₹500): ₹${fmt(data.price)}`,
      pass:  data.price >= 75 && data.price <= 500,
      bonus: false,
    },
    {
      label: `Volume above 5-day average (ratio: ${fmt(data.volume_ratio)}x)`,
      pass:  data.volume_ratio >= 1.0,
      bonus: false,
    },
    {
      label: `Momentum positive today (${pct(data.change_pct)})`,
      pass:  data.change_pct >= 0.5,
      bonus: false,
    },
    {
      label: `Not on blacklist`,
      pass:  !isBlacklisted,
      bonus: false,
    },
    {
      label: `Market cap in range ₹500–₹15,000 Cr (${fmtCr(data.market_cap_crore)})`,
      pass:  data.market_cap_crore >= 500 && data.market_cap_crore <= 15000,
      bonus: false,
    },
    {
      label: `In PEAD window — earnings within last 5 days${data.earnings_date ? ` (${data.earnings_date})` : ''}`,
      pass:  data.earnings_recent,
      bonus: true,
    },
    {
      label: `Volume spike — today is 2x+ average (${fmt(data.volume_ratio)}x)`,
      pass:  data.volume_spike,
      bonus: true,
    },
  ] : []

  const corePasses  = checks.filter((c, i) => !c.bonus && c.pass).length
  const totalPasses = checks.filter(c => c.pass).length
  const coreCount   = checks.filter(c => !c.bonus).length

  const signal = corePasses >= 5
    ? { label: 'Strong candidate', color: 'green', bg: 'bg-green/10 border-green/40' }
    : corePasses >= 3
    ? { label: 'Possible — check news', color: 'amber', bg: 'bg-amber/10 border-amber/40' }
    : { label: 'Does not meet criteria', color: 'red', bg: 'bg-red/10 border-red/40' }

  const plainEnglish = data ? (() => {
    const parts = []
    if (data.earnings_recent) parts.push('recent earnings beat within PEAD window')
    if (data.volume_spike)    parts.push('strong volume spike')
    if (data.change_pct >= 0.5) parts.push(`positive momentum (${pct(data.change_pct)})`)
    if (data.price >= 75 && data.price <= 500) parts.push('price in target range')
    if (isBlacklisted) parts.push('⚠️ currently on your blacklist')

    const midStr = parts.length > 0
      ? parts.join(', ') + '. '
      : 'No major signals detected. '

    return `${data.symbol} is showing ${midStr}Meets ${totalPasses} of ${checks.length} criteria (${corePasses} of ${coreCount} core criteria).`
  })() : ''

  const addToWatchlist = () => {
    if (!data) return
    const wl = getWatchlist()
    if (wl.some(w => w.symbol === data.symbol)) {
      alert(`${data.symbol} is already in your watchlist.`)
      return
    }
    wl.push({
      symbol:     data.symbol,
      addedPrice: data.price,
      addedDate:  new Date().toISOString().slice(0, 10),
      note:       '',
    })
    setWatchlist(wl)
    alert(`${data.symbol} added to watchlist.`)
  }

  const addToBlacklist = () => {
    if (!data) return
    const bl = getBlacklist()
    if (bl.some(b => b.symbol === data.symbol)) {
      alert(`${data.symbol} is already blacklisted.`)
      return
    }
    bl.push({ symbol: data.symbol, addedDate: new Date().toISOString().slice(0, 10) })
    localStorage.setItem('blacklist', JSON.stringify(bl))
    alert(`${data.symbol} added to blacklist.`)
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-text mb-2">Stock Analyser</h1>
        <p className="text-muted">Enter any NSE symbol for a full trade analysis in seconds.</p>
      </div>

      {/* Search */}
      <SymbolSearch onSearch={analyse} initialSymbol={urlSymbol} />

      {/* Error */}
      {error && (
        <div className="mt-6 p-4 bg-red/10 border border-red/40 rounded-xl text-red">
          ⚠️ {error}
        </div>
      )}

      {/* Loading */}
      {loading && <div className="mt-10"><Spinner /></div>}

      {/* Results */}
      {data && !loading && (
        <div className="fade-in">
          {/* Blacklist warning */}
          {isBlacklisted && (
            <div className="mt-6 p-4 bg-red/10 border border-red/50 rounded-xl text-red font-semibold text-lg">
              🚫 {data.symbol} is on your blacklist
            </div>
          )}

          {/* Action buttons */}
          <div className="flex gap-3 mt-6 flex-wrap">
            <button onClick={addToWatchlist} className="px-5 py-2 bg-blue/20 border border-blue/40 text-blue rounded-lg font-semibold hover:bg-blue/30 transition-colors">
              ⭐ Add to Watchlist
            </button>
            <button onClick={addToBlacklist} className="px-5 py-2 bg-red/10 border border-red/30 text-red rounded-lg font-semibold hover:bg-red/20 transition-colors">
              🚫 Blacklist
            </button>
          </div>

          {/* ── SECTION A: Live Snapshot ─────────────────────────────── */}
          <SectionTitle>A — Live Snapshot</SectionTitle>

          <div className="mb-4">
            <span className="text-4xl font-bold font-mono">{data.name || data.symbol}</span>
            <span className="ml-3 text-muted text-xl font-mono">{data.symbol}</span>
            {data.sector && data.sector !== 'N/A' && (
              <span className="ml-3 text-xs bg-surface2 border border-border px-2 py-1 rounded-full text-muted">{data.sector}</span>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <StatCard
              label="Current Price"
              value={fmtC(data.price)}
              sub={`Prev close ₹${fmt(data.prev_close)}`}
              color="text-text"
            />
            <StatCard
              label="Today's Change"
              value={pct(data.change_pct)}
              sub={`₹${fmt(Math.abs(data.change_abs))} ${data.change_abs >= 0 ? 'up' : 'down'}`}
              color={data.change_pct >= 0 ? 'text-green' : 'text-red'}
            />
            <StatCard
              label="Volume vs 5d Avg"
              value={`${fmt(data.volume_ratio)}x`}
              sub={`${data.volume.toLocaleString()} shares today`}
              color={data.volume_ratio >= 2 ? 'text-green' : data.volume_ratio >= 1 ? 'text-blue' : 'text-muted'}
            />
            <StatCard
              label="Market Cap"
              value={fmtCr(data.market_cap_crore)}
              sub={data.sector}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              label="52-Week High"
              value={fmtC(data.week_52_high)}
              sub={`${fmt(Math.abs(data.pct_from_52w_high))}% below high`}
              color="text-blue"
            />
            <StatCard
              label="52-Week Low"
              value={fmtC(data.week_52_low)}
              sub={`${fmt(data.pct_from_52w_low)}% above low`}
              color="text-green"
            />
            <StatCard
              label="P/E Ratio"
              value={data.pe_ratio ? fmt(data.pe_ratio) : 'N/A'}
              sub="Trailing twelve months"
            />
            <StatCard
              label="Momentum Score"
              value={fmt(data.momentum_score, 1)}
              sub="0–100 composite"
              color={data.momentum_score >= 60 ? 'text-green' : data.momentum_score >= 30 ? 'text-amber' : 'text-red'}
            />
          </div>

          {/* ── SECTION B: Trade Math ─────────────────────────────────── */}
          <SectionTitle>B — Trade Math</SectionTitle>

          <div className="bg-surface2 border border-border rounded-xl p-6">
            {/* Warnings */}
            {exceedsMax && (
              <div className="mb-4 p-3 bg-red/10 border border-red/40 rounded-lg text-red font-semibold">
                ⚠️ Position size ₹{fmt(totalCap, 0)} exceeds max allowed ₹18 lakh
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Inputs */}
              <div className="space-y-5">
                <div>
                  <label className="block text-muted text-sm mb-1">Trade Type</label>
                  <div className="flex gap-2">
                    {['intraday','delivery'].map(t => (
                      <button
                        key={t}
                        onClick={() => setTradeType(t)}
                        className={`px-4 py-2 rounded-lg font-semibold capitalize transition-colors ${
                          tradeType === t
                            ? 'bg-green text-bg'
                            : 'bg-surface border border-border text-muted hover:text-text'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-muted text-sm mb-1">Quantity (shares)</label>
                  <input
                    type="number"
                    value={quantity}
                    onChange={e => setQuantity(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-2xl font-mono font-bold text-text focus:outline-none focus:border-green"
                  />
                </div>

                <div>
                  <label className="block text-muted text-sm mb-1">Entry Price (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={entryPrice}
                    onChange={e => setEntryPrice(parseFloat(e.target.value) || 0)}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-2xl font-mono font-bold text-text focus:outline-none focus:border-green"
                  />
                </div>

                <div>
                  <label className="block text-muted text-sm mb-2">
                    Stop Loss: {fmt(slPct)}% below → ₹{fmt(slPrice)}
                  </label>
                  <input
                    type="range" min="0.5" max="10" step="0.5"
                    value={slPct}
                    onChange={e => setSlPct(parseFloat(e.target.value))}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-muted mt-1"><span>0.5%</span><span>10%</span></div>
                </div>

                <div>
                  <label className="block text-muted text-sm mb-2">
                    Target: {fmt(tgtPct)}% above → ₹{fmt(tgtPrice)}
                  </label>
                  <input
                    type="range" min="1" max="20" step="0.5"
                    value={tgtPct}
                    onChange={e => setTgtPct(parseFloat(e.target.value))}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-muted mt-1"><span>1%</span><span>20%</span></div>
                </div>
              </div>

              {/* Outputs */}
              <div className="space-y-4">
                {[
                  { label: 'Total Capital',       value: `₹${fmt(totalCap, 0)}`,    color: exceedsMax ? 'text-red' : 'text-text' },
                  { label: 'Stop Loss Price',      value: `₹${fmt(slPrice)}`,        color: 'text-red'   },
                  { label: 'Max Loss (₹)',          value: `₹${fmt(maxLoss, 0)}`,     color: 'text-red'   },
                  { label: 'Target Price',         value: `₹${fmt(tgtPrice)}`,       color: 'text-green' },
                  { label: 'Target Profit (₹)',    value: `₹${fmt(tgtProfit, 0)}`,   color: 'text-green' },
                  { label: 'Reward / Risk',        value: `${fmt(rrRatio)}:1`,       color: rrRatio >= 2 ? 'text-green' : rrRatio >= 1 ? 'text-amber' : 'text-red' },
                  { label: '% of ₹1.2Cr Portfolio', value: `${fmt(posPct, 1)}%`,    color: posPct > 15 ? 'text-red' : 'text-muted' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="flex justify-between items-center py-3 border-b border-border last:border-0">
                    <span className="text-muted">{label}</span>
                    <span className={`text-2xl font-mono font-bold ${color}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── SECTION C: Price History ──────────────────────────────── */}
          <SectionTitle>C — 30-Day Price & Volume</SectionTitle>

          <div className="bg-surface2 border border-border rounded-xl p-5 mb-4">
            <PriceChart
              histData={hist}
              support={data.support_10d}
              resistance={data.resistance_10d}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              label="10-Day Support"
              value={fmtC(data.support_10d)}
              color="text-red"
            />
            <StatCard
              label="10-Day Resistance"
              value={fmtC(data.resistance_10d)}
              color="text-blue"
            />
            <StatCard
              label="Price Position in Range"
              value={`${fmt(data.price_position_pct, 0)}%`}
              sub={`${data.price_position_pct < 33 ? 'Near support' : data.price_position_pct > 66 ? 'Near resistance' : 'Mid-range'}`}
              color={data.price_position_pct > 70 ? 'text-amber' : 'text-green'}
            />
            <StatCard
              label="Daily Volatility (10d)"
              value={`${fmt(data.volatility_pct)}%`}
              sub="Average |daily move|"
              color={data.volatility_pct > 3 ? 'text-amber' : 'text-muted'}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-4">
            <StatCard
              label="5-Day MA"
              value={fmtC(data.ma5)}
              sub="Short-term trend"
              color={data.momentum_above_ma ? 'text-green' : 'text-muted'}
            />
            <StatCard
              label="10-Day MA"
              value={fmtC(data.ma10)}
              sub="Medium-term trend"
            />
            <StatCard
              label="Short vs Medium MA"
              value={data.momentum_above_ma ? 'Bullish ↑' : 'Bearish ↓'}
              sub={`MA5 ${data.momentum_above_ma ? '>' : '<'} MA10`}
              color={data.momentum_above_ma ? 'text-green' : 'text-red'}
            />
          </div>

          {/* ── SECTION D: Volume Analysis ───────────────────────────── */}
          <SectionTitle>D — Volume Analysis</SectionTitle>

          {data.volume_spike && (
            <div className="mb-4 p-4 bg-green/10 border-2 border-green rounded-xl flex items-center gap-3">
              <span className="text-3xl">📊</span>
              <div>
                <div className="text-green font-bold text-xl">Volume Spike — Strong Signal</div>
                <div className="text-muted text-sm">Today's volume is {fmt(data.volume_ratio)}× the 5-day average</div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <StatCard
              label="Today's Volume"
              value={data.volume.toLocaleString()}
              sub="Shares traded"
            />
            <StatCard
              label="5-Day Avg Volume"
              value={data.avg_volume_5d.toLocaleString()}
              sub="Baseline"
            />
            <StatCard
              label="Volume Ratio"
              value={`${fmt(data.volume_ratio)}x`}
              sub={data.volume_trend === 'increasing' ? '↑ Volume trending up' : '↓ Volume trending down'}
              color={data.volume_ratio >= 2 ? 'text-green' : data.volume_ratio >= 1 ? 'text-blue' : 'text-muted'}
            />
          </div>

          <div className="bg-surface2 border border-border rounded-xl p-5">
            <div className="text-muted text-sm mb-3">5-Day Volume History</div>
            <VolumeChart vol5d={data.volume_5d} avgVol={data.avg_volume_5d} />
          </div>

          {/* ── SECTION E: Earnings & News ───────────────────────────── */}
          <SectionTitle>E — Earnings & News</SectionTitle>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="bg-surface2 border border-border rounded-xl p-5">
              <div className="text-muted text-sm mb-3">Earnings</div>
              {data.earnings_date ? (
                <>
                  <div className="text-2xl font-mono font-bold mb-1">{data.earnings_date}</div>
                  {data.earnings_recent ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-green/10 border border-green/40 rounded-full text-green font-semibold text-sm">
                      ✓ In PEAD Window
                    </div>
                  ) : (
                    <div className="text-muted text-sm">Outside PEAD window (5-day threshold)</div>
                  )}
                </>
              ) : (
                <div className="text-muted">No recent earnings data found</div>
              )}
            </div>

            <div className="bg-surface2 border border-border rounded-xl p-5">
              <div className="text-muted text-sm mb-3">NSE Announcements</div>
              {news?.announcements?.length > 0 ? (
                <ul className="space-y-3">
                  {news.announcements.map((a, i) => (
                    <li key={i} className="text-sm">
                      <a href={a.link} target="_blank" rel="noreferrer" className="text-text hover:text-green">
                        {a.title}
                      </a>
                      <div className="text-muted text-xs mt-0.5">{a.date}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-muted text-sm">No recent announcements found</div>
              )}
            </div>
          </div>

          {/* News headlines */}
          {news?.headlines?.length > 0 && (
            <div className="bg-surface2 border border-border rounded-xl p-5">
              <div className="text-muted text-sm mb-3">Recent News (48h)</div>
              <ul className="space-y-4">
                {news.headlines.filter(h => h.title).map((h, i) => (
                  <li key={i} className="flex items-start gap-3">
                    {h.recent && <span className="w-2 h-2 mt-2 rounded-full bg-green flex-shrink-0" />}
                    <div>
                      <a href={h.link} target="_blank" rel="noreferrer" className="text-text hover:text-green text-sm font-medium">
                        {h.title}
                      </a>
                      <div className="text-muted text-xs mt-0.5">{h.publisher} · {h.published}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ── SECTION F: Entry Recommendation ─────────────────────── */}
          <SectionTitle>F — Entry Recommendation</SectionTitle>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
            {checks.map((c, i) => (
              <CheckItem key={i} label={c.label} pass={c.pass} bonus={c.bonus} />
            ))}
          </div>

          {/* Overall signal — the most prominent element */}
          <div className={`border-2 rounded-2xl p-8 ${signal.bg}`}>
            <div className={`text-5xl font-black mb-3 text-${signal.color}`}>
              {signal.label}
            </div>
            <div className={`text-sm text-muted mb-6`}>
              {corePasses} of {coreCount} core criteria · {totalPasses} of {checks.length} total (including bonus signals)
            </div>
            {/* Plain English summary — the most important element */}
            <div className="text-xl leading-relaxed text-text font-medium bg-surface2 rounded-xl p-5 border border-border">
              {plainEnglish}
            </div>
            <div className="mt-4 text-xs text-muted italic">
              This is a decision support tool. "Candidate" means worth reviewing — not a buy signal. Always verify with your own analysis.
            </div>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!data && !loading && !error && (
        <div className="mt-16 text-center text-muted">
          <div className="text-6xl mb-4">🔬</div>
          <div className="text-xl">Enter an NSE symbol above to analyse</div>
          <div className="text-sm mt-2">Pulls live price, volume, earnings and news data in one view</div>
        </div>
      )}
    </div>
  )
}
