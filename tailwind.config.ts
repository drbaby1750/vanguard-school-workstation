import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: 'class',
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-dm-sans)', 'DM Sans', 'sans-serif'],
        body: ['var(--font-dm-sans)', 'DM Sans', 'sans-serif'],
      },
      colors: {
        sys: {
          primary: 'var(--primitive-color-key-primary)', // #0d3091
          secondary: 'var(--primitive-color-key-secondary)', // #357df9
          tertiary: 'var(--primitive-color-key-tertiary)', // #ebf3ff
          dark: 'var(--primitive-color-neutral-10)', // #0f172a
          card: 'var(--primitive-color-neutral-100)', // #ffffff
          border: 'var(--primitive-color-neutral-80)', // #e2e8f0
        },
        pearl: {
          50: '#f7f9fe',
          100: '#edf2fe',
          200: '#dbe4fd',
          300: '#b4c7fa',
          400: '#84a2f6',
          500: '#357df9',
          600: '#2558eb',
          700: '#1240c0',
          800: '#0d3091', // Main Vanguard School Navy
          900: '#092166',
          950: '#05133d',
        },
      },
      boxShadow: {
        hard: 'var(--effect-hard-shadow)',
        medium: 'var(--effect-medium-shadow)',
        soft: 'var(--effect-soft-shadow)',
      },
    },
  },
  plugins: [],
};

export default config;
