/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg:        '#0d1117',
        surface:   '#161b22',
        surface2:  '#21262d',
        border:    '#30363d',
        green:     '#10b981',
        amber:     '#f59e0b',
        red:       '#ef4444',
        blue:      '#3b82f6',
        text:      '#e6edf3',
        muted:     '#8b949e',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
    },
  },
  plugins: [],
}
