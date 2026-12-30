import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ['var(--font-serif)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      colors: {
        ivory: '#FAF8F5',
        charcoal: '#17202A',
        emerald: {
          DEFAULT: '#0E5A43',
          light: '#147054',
          soft: '#EBF3F0',
        },
        champagne: {
          DEFAULT: '#C5A059',
          light: '#DFC58E',
          soft: '#FBF7EE',
        },
      },
    },
  },
  plugins: [],
};

export default config;
