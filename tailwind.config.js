/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./script.js", "./perso/**/*.{html,js}", "./src/**/*.js"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Jost', 'sans-serif'],
        serif: ['"Cormorant Garamond"', 'serif'],
      },
      colors: {
        ivory: '#F6F1EA',   // fond de page, papier
        linen: '#EDE4D8',   // aplats doux
        sand: '#D9C7B2',    // filets, bordures
        rose: '#A65E68',    // accent bois de rose (texte blanc AA)
        ink: '#141414',     // noir Elora
        muted: '#6E6259',
      },
      boxShadow: {
        card: '0 30px 80px -20px rgba(60, 40, 30, 0.25)',
      },
      animation: {
        'fade-in-up': 'fadeInUp 0.7s ease both',
      },
      keyframes: {
        fadeInUp: {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
