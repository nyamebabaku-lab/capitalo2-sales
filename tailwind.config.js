import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        slate: colors.stone,
        // Capital O2 green (#2e7d32) with the lime leaf accent (#9bd21c).
        brand: { 50: '#eef7ee', 100: '#d6ecd7', 200: '#afd9b1', 300: '#7fc083', 400: '#4fa555', 500: '#388e3c', 600: '#2e7d32', 700: '#25662a', 800: '#1f5123', 900: '#1a431e', 950: '#0c2510' },
        accent: { 300: '#c4ec6c', 400: '#aee03a', 500: '#9bd21c', 600: '#7fae12' },
        ink: { 700: '#1f2a26', 800: '#161f1c', 900: '#101714', 950: '#0a0f0d' },
      },
      boxShadow: { soft: '0 1px 2px rgba(16,24,20,.04), 0 4px 18px rgba(16,24,20,.06)' },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in .25s ease-out', 'slide-up': 'slide-up .25s cubic-bezier(.2,.8,.2,1)' },
    },
  },
  plugins: [],
};
