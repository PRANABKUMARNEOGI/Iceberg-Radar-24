/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        abyss: '#040b12',
        hull: '#07131e',
        bulkhead: '#0b1b29',
        deck: '#0f2436',
        chartline: '#17344d',
        glacier: '#5ce1e6',
        sonar: '#38bdf8',
        beacon: '#f59e0b',
        kelp: '#34d399',
        kelvin: '#fb7185',
        frost: '#e2eef7',
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Fira Code"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};