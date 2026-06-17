import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ComposedChart, Line, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, ResponsiveContainer,
} from 'recharts'
import { api } from '../api'

const fmt  = (n, d=2) => n == null ? '—' : Number(n).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d})
const fmtC = n => n == null ? '—' : `₹${fmt(n)}`
const fmtCr= n => n == null ? '—' : `₹${fmt(n,0)} Cr`
const pct  = n => n == null ? '—' : `${n>=0?'+':''}${fmt(n)}%`

function getBlacklist() { return JSON.parse(localStorage.getItem('blacklist')||'[]') }
function getWatchlist()  { return JSON.parse(localStorage.getItem('watchlist') ||'[]') }
function setWatchlist(w) { localStorage.setItem('watchlist',JSON.stringify(w)) }

function Spinner() {
  return <div className="flex justify-center h-40 items-center">
    <div className="w-10 h-10 border-4 border-surface2 border-t-green rounded-full animate-spin" />
  </div>
}

function Check({ label, pass }) {
  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${pass ? 'border-green/30 bg-green/5' : 'border-red/30 bg-red/5'}`}>
      <span className={`text-2xl font-bold ${pass ? 'text-green' : 'text-red'}`}>{pass ? '✓' : '✗'}</span>
      <span className={`text-sm font-medium ${pass ? 'text-green' : 'text-red'}`}>{label}</span>
    </div>
  )
}

export default function StockDetail() {
  const { symbol } = useParams()
  const navigate   = useNavigate()
  const [snap, setSnap] = useState(null)
  const [hist, setHist] = useState(null)
  const [news, setNews] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  const blacklist   = getBlacklist()
  const isBlacklisted = blacklist.some(b => b.symbol === symbol)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const [s, h, n] = await Promise.all([
          api.snapshot(symbol),
          api.history(symbol, 10),
          api.news(symbol),
        ])
        setSnap(s); setHist(h); setNews(n)
      } catch (e) { setError(e.message) }
      finally { setLoading(false) }
    }
    load()
  }, [symbol])

  const addToWatchlist = () => {
    const wl = getWatchlist()
    if (wl.some(w => w.symbol === symbol)) { alert('Already in watchlist'); return }
    wl.push({ symbol, addedPrice: snap?.price, addedDate: new Date().toISOString().slice(0,10), note: '' })
    setWatchlist(wl)
    alert(`${symbol} added to watchlist`)
  }

  const addToBlacklist = () => {
    const bl = getBlacklist()
    if (bl.some(b => b.symbol === symbol)) { alert('Already blacklisted'); return }
    bl.push({ symbol, addedDate: new Date().toISOString().slice(0,10) })
    localStorage.setItem('blacklist', JSON.stringify(bl))
    alert(`${symbol} blacklisted`)
  }

  const chartData = hist ? hist.dates.map((d, i) => ({
    date:   d.slice(5),
    close:  hist.closes[i],
    volume: hist.volumes[i],
  })) : []

  const checks = snap ? [
    { label: `Price ₹${fmt(snap.price)} in range ₹75–₹500`,            pass: snap.price >= 75 && snap.price <= 500 },
    { label: `Volume ratio ${fmt(snap.volume_ratio)}x (>1x average)`,  pass: snap.volume_ratio >= 1 },
    { label: `Momentum positive today (${pct(snap.change_pct)})`,       pass: snap.change_pct >= 0.5 },
    { label: `Not blacklisted`,                                          pass: !isBlacklisted },
    { label: `Market cap ₹${fmt(snap.market_cap_crore,0)} Cr in range`, pass: snap.market_cap_crore >= 500 && snap.market_cap_crore <= 15000 },
    { label: `In PEAD window (earnings within 5 days)`,                 pass: snap.earnings_recent },
    { label: `Volume spike (≥2x average)`,                              pass: snap.volume_spike },
  ] : []

  if (loading) return <div className="max-w-4xl mx-auto px-4 py-8"><Spinner /></div>
  if (error) return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <button onClick={() => navigate(-1)} className="text-muted hover:text-text mb-4 flex items-center gap-1">← Back</button>
      <div className="p-4 bg-red/10 border border-red/40 rounded-xl text-red">⚠️ {error}</div>
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 fade-in">
      {/* Back + actions */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <button onClick={() => navigate(-1)} className="text-muted hover:text-text flex items-center gap-1 text-sm">← Back</button>
        <div className="flex gap-2 flex-wrap">
          <button onClick={addToWatchlist} className="px-4 py-2 text-sm bg-blue/10 border border-blue/30 text-blue rounded-lg font-semibold hover:bg-blue/20">⭐ Watch</button>
          <button onClick={() => navigate(`/analyse/${symbol}`)} className="px-4 py-2 text-sm bg-green/10 border border-green/30 text-green rounded-lg font-semibold hover:bg-green/20">🔬 Analyse</button>
          <button onClick={addToBlacklist} className="px-4 py-2 text-sm bg-red/10 border border-red/30 text-red rounded-lg font-semibold hover:bg-red/20">🚫 Blacklist</button>
        </div>
      </div>

      {/* Symbol header */}
      <div className="mb-6">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h1 className="text-4xl font-bold font-mono">{symbol}</h1>
          <span className="text-xl text-muted">{snap?.name}</span>
          {isBlacklisted && <span className="px-2 py-0.5 bg-red/20 text-red text-xs rounded-full font-semibold">Blacklisted</span>}
        </div>
        <div className="flex items-baseline gap-4 mt-2">
          <span className="text-4xl font-bold font-mono">{fmtC(snap?.price)}</span>
          <span className={`text-2xl font-bold ${snap?.change_pct >= 0 ? 'text-green' : 'text-red'}`}>
            {pct(snap?.change_pct)}
          </span>
        </div>
      </div>

      {/* 10-day chart */}
      <div className="bg-surface2 border border-border rounded-xl p-5 mb-6">
        <div className="text-muted text-sm mb-3">10-Day Price & Volume</div>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={chartData} margin={{ top:5, right:10, left:10, bottom:5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#30363d" />
            <XAxis dataKey="date" tick={{ fill:'#8b949e', fontSize:11 }} />
            <YAxis yAxisId="p" orientation="left" tick={{ fill:'#8b949e', fontSize:11 }} tickFormatter={v=>`₹${v}`} domain={['auto','auto']} />
            <YAxis yAxisId="v" orientation="right" tick={{ fill:'#8b949e', fontSize:10 }} tickFormatter={v=>(v/1000).toFixed(0)+'K'} />
            <Tooltip formatter={(v,n) => n==='close' ? `₹${fmt(v)}` : v.toLocaleString()} />
            <Bar yAxisId="v" dataKey="volume" fill="#30363d" opacity={0.7} />
            <Line yAxisId="p" type="monotone" dataKey="close" stroke="#10b981" dot={false} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Key stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label:'52-Wk High',   value: fmtC(snap?.week_52_high),           color:'text-blue' },
          { label:'52-Wk Low',    value: fmtC(snap?.week_52_low),            color:'text-red' },
          { label:'Avg Vol (5d)', value: snap?.avg_volume_5d?.toLocaleString(), color:'text-text' },
          { label:'Market Cap',   value: fmtCr(snap?.market_cap_crore),       color:'text-text' },
          { label:'P/E Ratio',    value: snap?.pe_ratio ? fmt(snap.pe_ratio) : 'N/A', color:'text-text' },
          { label:'Sector',       value: snap?.sector || 'N/A',               color:'text-text' },
          { label:'Vol Ratio',    value: snap?.volume_ratio ? `${fmt(snap.volume_ratio)}x` : '—', color: snap?.volume_ratio>=2?'text-green':'text-blue' },
          { label:'Earnings Date',value: snap?.earnings_date || 'Unknown',    color: snap?.earnings_recent?'text-green':'text-muted' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-surface2 border border-border rounded-xl p-4">
            <div className="text-muted text-xs mb-1">{label}</div>
            <div className={`text-xl font-bold font-mono ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      {/* Entry checklist */}
      <div className="mb-6">
        <h2 className="text-lg font-bold mb-3 border-l-4 border-green pl-3">Entry Checklist</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {checks.map((c, i) => <Check key={i} {...c} />)}
        </div>
      </div>

      {/* NSE Announcements */}
      {news?.announcements?.length > 0 && (
        <div className="bg-surface2 border border-border rounded-xl p-5 mb-4">
          <div className="text-muted text-sm mb-3">NSE Announcements</div>
          <ul className="space-y-3">
            {news.announcements.map((a, i) => (
              <li key={i} className="text-sm border-b border-border/50 pb-2 last:border-0 last:pb-0">
                <a href={a.link} target="_blank" rel="noreferrer" className="text-text hover:text-green">{a.title}</a>
                <div className="text-muted text-xs mt-0.5">{a.date}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* News */}
      {news?.headlines?.length > 0 && (
        <div className="bg-surface2 border border-border rounded-xl p-5">
          <div className="text-muted text-sm mb-3">Recent News</div>
          <ul className="space-y-3">
            {news.headlines.map((h, i) => (
              <li key={i} className="text-sm border-b border-border/50 pb-2 last:border-0 last:pb-0">
                <a href={h.link} target="_blank" rel="noreferrer" className="text-text hover:text-green">{h.title}</a>
                <div className="text-muted text-xs mt-0.5">{h.publisher} · {h.published}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
