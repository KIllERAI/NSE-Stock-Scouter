import { useState } from 'react'

function getBlacklist() { return JSON.parse(localStorage.getItem('blacklist') || '[]') }
function saveBlacklist(bl) { localStorage.setItem('blacklist', JSON.stringify(bl)) }

const EXPIRY_DAYS = 14

function daysLeft(addedDate) {
  if (!addedDate) return EXPIRY_DAYS
  const added = new Date(addedDate)
  const expiry = new Date(added.getTime() + EXPIRY_DAYS * 86400000)
  const left = Math.ceil((expiry - Date.now()) / 86400000)
  return Math.max(0, left)
}

function CountdownBar({ days }) {
  const pct = (days / EXPIRY_DAYS) * 100
  const color = days <= 3 ? '#ef4444' : days <= 7 ? '#f59e0b' : '#8b949e'
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-1.5 bg-surface rounded-full overflow-hidden">
        <div style={{ width:`${pct}%`, background: color }} className="h-full rounded-full transition-all" />
      </div>
      <span className="text-xs font-mono" style={{ color }}>{days}d left</span>
    </div>
  )
}

export default function Blacklist() {
  const [items,    setItems]    = useState(getBlacklist)
  const [pasteIn,  setPasteIn]  = useState('')
  const [copied,   setCopied]   = useState(false)
  const [confirm,  setConfirm]  = useState(null)

  const remove = sym => {
    const updated = items.filter(i => i.symbol !== sym)
    setItems(updated)
    saveBlacklist(updated)
    setConfirm(null)
  }

  const removeExpired = () => {
    const updated = items.filter(i => daysLeft(i.addedDate) > 0)
    setItems(updated)
    saveBlacklist(updated)
  }

  const handlePaste = () => {
    const syms = pasteIn
      .split(/[\s,;]+/)
      .map(s => s.trim().toUpperCase())
      .filter(Boolean)

    const existing = new Set(items.map(i => i.symbol))
    const toAdd = syms.filter(s => !existing.has(s))

    const updated = [
      ...items,
      ...toAdd.map(symbol => ({
        symbol,
        addedDate: new Date().toISOString().slice(0, 10),
      })),
    ]
    setItems(updated)
    saveBlacklist(updated)
    setPasteIn('')
  }

  const copyExport = () => {
    const text = items.map(i => i.symbol).join(', ')
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const expiredCount = items.filter(i => daysLeft(i.addedDate) === 0).length
  const sorted = [...items].sort((a, b) => daysLeft(a.addedDate) - daysLeft(b.addedDate))

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-text mb-1">Blacklist</h1>
        <p className="text-muted text-sm">
          Stocks expire automatically after {EXPIRY_DAYS} days — stays in sync with your trading dashboard.
        </p>
      </div>

      {/* Add stocks */}
      <div className="bg-surface2 border border-border rounded-xl p-5 mb-6">
        <div className="text-text font-semibold mb-3">Add Stocks</div>
        <p className="text-muted text-xs mb-3">Paste comma-separated NSE symbols from your dashboard:</p>
        <div className="flex gap-3">
          <textarea
            value={pasteIn}
            onChange={e => setPasteIn(e.target.value)}
            placeholder="MODISON, EMAMI, RSYSTEMS, …"
            rows={2}
            className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-sm font-mono text-text placeholder-muted focus:outline-none focus:border-red resize-none"
          />
          <button
            onClick={handlePaste}
            disabled={!pasteIn.trim()}
            className="px-5 py-2 bg-red/20 border border-red/40 text-red rounded-lg font-semibold text-sm hover:bg-red/30 disabled:opacity-40 self-start"
          >
            🚫 Add
          </button>
        </div>
      </div>

      {/* Export */}
      <div className="bg-surface2 border border-border rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="text-text font-semibold mb-0.5">Export to Dashboard</div>
            <div className="text-muted text-xs">Copy all blacklisted symbols and paste into your trading dashboard</div>
          </div>
          <button
            onClick={copyExport}
            disabled={items.length === 0}
            className={`px-5 py-2 rounded-lg font-semibold text-sm border transition-colors ${
              copied
                ? 'bg-green/20 border-green/40 text-green'
                : 'bg-surface border-border text-text hover:bg-surface2 disabled:opacity-40'
            }`}
          >
            {copied ? '✓ Copied!' : '📋 Copy All Symbols'}
          </button>
        </div>
        {items.length > 0 && (
          <div className="mt-3 p-3 bg-surface rounded-lg font-mono text-xs text-muted break-all">
            {items.map(i => i.symbol).join(', ')}
          </div>
        )}
      </div>

      {/* Sync instructions */}
      <div className="bg-blue/5 border border-blue/20 rounded-xl p-5 mb-6">
        <div className="text-blue font-semibold mb-2">Sync Instructions</div>
        <ol className="text-muted text-sm space-y-1 list-decimal list-inside">
          <li>Open your trading dashboard</li>
          <li>Click <strong className="text-text">Copy All Symbols</strong> above</li>
          <li>Paste into your dashboard's blacklist / avoid-list field</li>
          <li>Stocks expire after {EXPIRY_DAYS} days — re-sync periodically</li>
        </ol>
      </div>

      {/* Expired cleanup */}
      {expiredCount > 0 && (
        <div className="mb-4 p-3 bg-amber/5 border border-amber/30 rounded-lg flex items-center justify-between">
          <span className="text-amber text-sm">{expiredCount} stock{expiredCount > 1 ? 's' : ''} expired (14-day window passed)</span>
          <button onClick={removeExpired} className="px-3 py-1 text-xs bg-amber/20 border border-amber/40 text-amber rounded font-semibold hover:bg-amber/30">
            Clear Expired
          </button>
        </div>
      )}

      {/* List */}
      {items.length === 0 ? (
        <div className="text-center py-20 text-muted">
          <div className="text-5xl mb-4">🚫</div>
          <div className="text-xl">No stocks blacklisted</div>
          <div className="text-sm mt-2">Paste symbols above or blacklist from the Analyser</div>
        </div>
      ) : (
        <div className="bg-surface2 border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted text-xs border-b border-border bg-surface2">
                <th className="text-left px-4 py-3 font-semibold">Symbol</th>
                <th className="text-left px-4 py-3 font-semibold">Added</th>
                <th className="text-left px-4 py-3 font-semibold">Expires</th>
                <th className="text-right px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(item => {
                const left = daysLeft(item.addedDate)
                const expired = left === 0
                return (
                  <tr key={item.symbol} className={`border-b border-border/50 hover:bg-surface transition-colors ${expired ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3 font-mono font-bold text-text">
                      {item.symbol}
                      {expired && <span className="ml-2 text-xs text-muted">(expired)</span>}
                    </td>
                    <td className="px-4 py-3 text-muted text-xs">{item.addedDate}</td>
                    <td className="px-4 py-3">
                      <CountdownBar days={left} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {confirm === item.symbol ? (
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-xs text-muted">Remove?</span>
                          <button onClick={() => remove(item.symbol)} className="px-2 py-0.5 text-xs bg-red/20 text-red rounded border border-red/30">Yes</button>
                          <button onClick={() => setConfirm(null)} className="px-2 py-0.5 text-xs text-muted border border-border rounded">No</button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirm(item.symbol)} className="px-3 py-1 text-xs text-muted border border-border rounded hover:text-red hover:border-red/40">
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t border-border text-muted text-xs">
            {items.length} stocks · {expiredCount} expired
          </div>
        </div>
      )}
    </div>
  )
}
