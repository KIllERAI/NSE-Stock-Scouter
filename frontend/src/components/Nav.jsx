import { NavLink } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { api } from '../api'

const links = [
  { to: '/scanner',   label: '📡 Scanner'   },
  { to: '/watchlist', label: '⭐ Watchlist'  },
  { to: '/blacklist', label: '🚫 Blacklist'  },
  { to: '/analyse',   label: '🔬 Analyser'  },
]

export default function Nav() {
  const [marketOpen, setMarketOpen] = useState(null)
  const [time, setTime] = useState('')

  useEffect(() => {
    const check = async () => {
      try {
        const { market_open } = await api.health()
        setMarketOpen(market_open)
      } catch {
        setMarketOpen(false)
      }
    }
    check()
    const iv = setInterval(check, 60_000)
    return () => clearInterval(iv)
  }, [])

  useEffect(() => {
    const tick = () => {
      const ist = new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
      setTime(ist)
    }
    tick()
    const iv = setInterval(tick, 1000)
    return () => clearInterval(iv)
  }, [])

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 h-14 bg-surface border-b border-border flex items-center px-4 gap-1">
      {/* Logo */}
      <span className="text-green font-bold text-lg mr-6 tracking-tight">
        📈 Stock Scouter
      </span>

      {/* Nav links */}
      {links.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `px-4 py-1.5 rounded text-sm font-medium transition-colors ${
              isActive
                ? 'bg-green text-bg'
                : 'text-muted hover:text-text hover:bg-surface2'
            }`
          }
        >
          {label}
        </NavLink>
      ))}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Market status */}
      <div className="flex items-center gap-3 text-sm">
        {marketOpen !== null && (
          <span className="flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                marketOpen ? 'bg-green pulse-green' : 'bg-muted'
              }`}
            />
            <span className={marketOpen ? 'text-green font-semibold' : 'text-muted'}>
              {marketOpen ? 'NSE Open' : 'Market Closed'}
            </span>
          </span>
        )}
        <span className="font-mono text-muted text-xs">{time} IST</span>
      </div>
    </nav>
  )
}
