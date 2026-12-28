import type { Config } from 'tailwindcss';

// AB Vigor Precision LLP palette, with a compact type scale and small radii for data-dense ERP screens.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1.5rem', screens: { '2xl': '1440px' } },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        success: 'hsl(var(--success))',
        warning: 'hsl(var(--warning))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
      },
      borderRadius: {
        '3xl': '0.5rem',
        '2xl': '0.5rem',
        xl: 'var(--radius)',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 3px)',
      },
      fontSize: {
        xs: ['0.71875rem', '1rem'],
        sm: ['0.8125rem', '1.1875rem'],
        base: ['0.875rem', '1.25rem'],
        lg: ['0.9375rem', '1.375rem'],
        xl: ['1.0625rem', '1.5rem'],
        '2xl': ['1.1875rem', '1.625rem'],
        '3xl': ['1.5rem', '1.875rem'],
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(180deg, #D91C2A 0%, #C1151F 100%)',
      },
      boxShadow: {
        // Not named after a colour: `shadow-card` would also tint the shadow with the card colour.
        panel: '0 1px 2px 0 rgb(16 42 67 / 0.05)',
        lift: '0 1px 3px 0 rgb(16 42 67 / 0.12)',
        overlay: '0 8px 24px -8px rgb(16 42 67 / 0.25), 0 2px 6px -2px rgb(16 42 67 / 0.12)',
      },
      fontFamily: {
        // Poppins is the website's face; Inter carries dense tables because its digits align.
        heading: ['"Poppins"', '"Inter"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'nudge-left': { '0%, 100%': { transform: 'translateX(0)' }, '50%': { transform: 'translateX(-2px)' } },
        'nudge-right': { '0%, 100%': { transform: 'translateX(0)' }, '50%': { transform: 'translateX(2px)' } },
        // Keeps the -50% centring translate in every frame, so the dialog never jumps.
        'dialog-in': {
          from: { opacity: '0', transform: 'translate(-50%, -50%) scale(0.97)' },
          to: { opacity: '1', transform: 'translate(-50%, -50%) scale(1)' },
        },
        'overlay-in': { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        'fade-in': 'fade-in 220ms ease-out',
        'nudge-left': 'nudge-left 0.9s ease-in-out infinite',
        'nudge-right': 'nudge-right 0.9s ease-in-out infinite',
        'dialog-in': 'dialog-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'overlay-in': 'overlay-in 160ms ease-out both',
      },
    },
  },
  plugins: [],
} satisfies Config;
