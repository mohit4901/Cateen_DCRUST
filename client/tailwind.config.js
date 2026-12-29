/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        display: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
      colors: {
        brand: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          400: '#F0505C',
          500: '#E23744',
          600: '#CB202D',
          700: '#B01924',
        },
        zgreen: {
          50: '#EDF9F0',
          600: '#24963F',
          700: '#1D7A32',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(28, 28, 28, 0.04), 0 4px 14px rgba(28, 28, 28, 0.05)',
        elevated: '0 8px 28px rgba(226, 55, 68, 0.16), 0 2px 8px rgba(28, 28, 28, 0.08)',
        search: '0 2px 10px rgba(28, 28, 28, 0.06)',
      },
    },
  },
  plugins: [],
};
