import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

const fmt  = (n, d=2) => n == null ? '—' : Number(n).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d})
const fmtC = n => n == null ? '—' : `₹${fmt(n)}`
const pct  = n => n == null ? '—' : `${n>=0?'+':''}${fmt(n)}%`

function getWatchlist()  { return JSON.parse(localStorage.getItem('watchlist') ||'[]') }
function saveWatchlist(w){ localStorage.setItem('watchlist', JSON.stringify(w)) }

function daysSince(dateStr) {
  if (!dateStr) return null
  const d = (Date.now() - new Date(dateStr).getTime()) / 86400000
  return Math.floor(d)
}

export default function Watchlist() {
  const navigate = useNavigate()
  const [items,     setItems]     = useState(getWatchlist)
  const [prices,    setPrices]    = useState({})
  const [loading,   setLoading]   = useState(false)
  const [notes,     setNotes]     = useState({})

  // Sort by % change desc
  const sorted = [...items].sort((a, b) => {
    const ca = prices[a.symbol]?.change_pct ?? -9999
    const cb = prices[b.symbol]?.change_pct ?? -9999
    return cb - ca
  })

  // Load current prices
  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const results = {}
      await Promise.allSettled(
        items.map(async item => {
          try {
            const snap = await api.snapshot(item.symbol)
            results[item.symbol] = snap
          } catch {}
        })
      )
      setPrices(results)
      setLoading(false)
    }
    if (items.length > 0) load()
  }, []) // eslint-disable-line

  const remove = sym => {
    const updated = items.filter(i => i.symbol !== sym)
    setItems(updated)
    saveWatchlist(updated)
  }

  const updateNote = (sym, note) => {
    setNotes(n => ({ ...n, [sym]: note }))
    const updated = items.map(i => i.symbol === sym ? { ...i, note } : i)
    setItems(updated)
    saveWatchlist(updated)
  }

  const changeSinceAdded = (item, snap) => {
    if (!item.addedPrice || !snap?.price) return null
    return (snap.price - item.addedPrice) / item.addedPrice * 100
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-text mb-1">Watchlist</h1>
          <p className="text-muted text-sm">{items.length} stocks · sorted by today's % change</p>
        </div>
        {loading && (
          <div className="flex items-center gap-2 text-muted text-sm">
            <div className="w-4 h-4 border-2 border-surface2 border-t-green rounded-full animate-spin" />
            Loading prices…
          </div>
        )}
      </div>

      {items.length === 0 && (
        <div className="text-center py-20 text-muted">
          <div className="text-5xl mb-4">⭐</div>
          <div className="text-xl">Your watchlist is empty</div>
          <div className="text-sm mt-2">Add stocks from the Scanner or Analyser</div>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="bg-surface2 border border-border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm tbl">
              <thead>
                <tr className="text-muted text-xs border-b border-border">
                  <th className="text-left px-4 py-3 font-semibold">Symbol</th>
                  <th className="text-right px-4 py-3 font-semibold">Added At</th>
                  <th className="text-right px-4 py-3 font-semibold">Current</th>
                  <th className="text-right px-4 py-3 font-semibold">Today</th>
                  <th className="text-right px-4 py-3 font-semibold">Since Added</th>
                  <th className="text-right px-4 py-3 font-semibold">Days</th>
                  <th className="text-left px-4 py-3 font-semibold">Note</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map(item => {
                  const snap = prices[item.symbol]
                  const sinceAdded = changeSinceAdded(item, snap)
                  const days = daysSince(item.addedDate)
                  return (
                    <tr key={item.symbol} className="border-b border-border/50 hover:bg-surface transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold font-mono text-text">{item.symbol}</div>
                        <div className="text-muted text-xs">{snap?.name || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted text-xs">
                        {item.addedPrice ? `₹${fmt(item.addedPrice)}` : '—'}
                        <div className="text-muted/60">{item.addedDate}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {fmtC(snap?.price)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${
                        (snap?.change_pct ?? 0) >= 0 ? 'text-green' : 'text-red'
                      }`}>
                        {snap ? pct(snap.change_pct) : loading ? '…' : '—'}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono font-bold ${
                        sinceAdded == null ? 'text-muted' : sinceAdded >= 0 ? 'text-green' : 'text-red'
                      }`}>
                        {sinceAdded != null ? pct(sinceAdded) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-muted text-sm">
                        {days != null ? `${days}d` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={notes[item.symbol] ?? item.note ?? ''}
                          onChange={e => updateNote(item.symbol, e.target.value)}
                          placeholder="Add note…"
                          className="w-full bg-surface border border-border rounded px-2 py-1 text-xs text-text placeholder-muted focus:outline-none focus:border-green"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => navigate(`/analyse/${item.symbol}`)}
                            className="px-2.5 py-1 text-xs bg-green/10 border border-green/30 text-green rounded hover:bg-green/20 font-semibold"
                          >
                            Analyse →
                          </button>
                          <button
                            onClick={() => remove(item.symbol)}
                            className="px-2.5 py-1 text-xs bg-red/10 border border-red/30 text-red rounded hover:bg-red/20"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
