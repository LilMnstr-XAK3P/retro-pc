/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Editorial / academic type system. Both faces are serifs:
        //   display → Fraunces (expressive, high-contrast masthead serif)
        //   sans    → Newsreader (screen-optimized reading serif; this is the
        //             DEFAULT body face, so most text inherits it)
        // Adjust here to re-type the whole site.
        display: ['"Fraunces Variable"', 'Georgia', 'ui-serif', 'serif'],
        sans: ['"Newsreader Variable"', 'Georgia', 'ui-serif', 'serif'],
        serif: ['"Newsreader Variable"', 'Georgia', 'ui-serif', 'serif'],
      },
      colors: {
        // Warm "paper" background the whole site sits on (light mode).
        paper: '#f7f4ec',
        // Single restrained accent: a deep botanical/ink green.
        // Swap this scale (or replace with an oxblood) to rebrand.
        brand: {
          50: '#eef4f0',
          100: '#d6e5db',
          200: '#aecbb9',
          300: '#7dac90',
          400: '#4f8a69',
          500: '#356f50',
          600: '#2b5c43',
          700: '#234b37',
          800: '#1d3c2d',
          900: '#183125',
        },
      },
      maxWidth: {
        content: '72rem',
      },
    },
  },
  plugins: [],
};
