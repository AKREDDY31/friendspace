import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#111111',
        cream: '#fcfaf6',
        coral: '#ff6b5f',
        teal: '#0f766e',
        gold: '#f5b700',
      },
      boxShadow: {
        card: '0 12px 40px rgba(0, 0, 0, 0.08)',
      },
      backgroundImage: {
        'mesh-glow':
          'radial-gradient(circle at 15% 20%, rgba(255, 107, 95, 0.32), transparent 45%), radial-gradient(circle at 80% 10%, rgba(15, 118, 110, 0.26), transparent 40%), radial-gradient(circle at 50% 80%, rgba(245, 183, 0, 0.20), transparent 35%)',
      },
    },
  },
  plugins: [],
};

export default config;
