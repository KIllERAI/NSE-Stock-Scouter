const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function get(path) {
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }
  return res.json()
}

export const api = {
  health:    ()                    => get('/health'),
  symbols:   ()                    => get('/symbols'),
  snapshot:  (sym)                 => get(`/stock/${sym}/snapshot`),
  history:   (sym, days = 30)      => get(`/stock/${sym}/history?days=${days}`),
  news:      (sym)                 => get(`/stock/${sym}/news`),
  scanner:   (params = {})         => {
    const q = new URLSearchParams(params).toString()
    return get(`/scanner/top-momentum${q ? '?' + q : ''}`)
  },
}
