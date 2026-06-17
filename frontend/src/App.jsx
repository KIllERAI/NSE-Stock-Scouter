import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import Nav from './components/Nav'
import Scanner    from './screens/Scanner'
import StockDetail from './screens/StockDetail'
import Watchlist  from './screens/Watchlist'
import Blacklist  from './screens/Blacklist'
import Analyser   from './screens/Analyser'

// Pre-seed watchlist from trade history (only on first load)
const SEED_SYMBOLS = [
  'MODISON','STALLION','MITSUCHEM','GOCL','TGV','RSYSTEMS',
  'IDBI','NIVA','STOVEKRAFT','EMAMI','LATENTVIEW','MOSCHIP',
  'PRICOL','VIKRAN','KILITCH','PRAKASHPIPES','STEELSTRIPS',
  'TRANSFORMERS','TRANSPORT',
]

function seedWatchlist() {
  const existing = JSON.parse(localStorage.getItem('watchlist') || '[]')
  if (existing.length > 0) return   // already seeded or user has their own list

  const seeded = SEED_SYMBOLS.map(sym => ({
    symbol:     sym,
    addedPrice: null,
    addedDate:  new Date().toISOString().slice(0, 10),
    note:       'Pre-seeded from trade history',
  }))
  localStorage.setItem('watchlist', JSON.stringify(seeded))
}

export default function App() {
  useEffect(() => {
    seedWatchlist()
  }, [])

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-bg text-text">
        <Nav />
        <main className="pt-14">
          <Routes>
            <Route path="/"          element={<Navigate to="/scanner" replace />} />
            <Route path="/scanner"   element={<Scanner />} />
            <Route path="/stock/:symbol" element={<StockDetail />} />
            <Route path="/watchlist" element={<Watchlist />} />
            <Route path="/blacklist" element={<Blacklist />} />
            <Route path="/analyse"   element={<Analyser />} />
            <Route path="/analyse/:symbol" element={<Analyser />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
