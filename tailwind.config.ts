import type { Config } from 'tailwindcss'

/** Theme-aware colour step: resolves to a CSS variable so it flips in dark mode. */
const v = (name: string) => `hsl(var(--${name}) / <alpha-value>)`

const config: Config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    './services/**/*.{ts,tsx}',
  ],
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      colors: {
        border: {
          DEFAULT: v('border'),
          strong: v('border-strong'),
        },
        input: v('input'),
        ring: v('ring'),
        background: v('background'),
        foreground: v('foreground'),
        sunken: v('surface-sunken'),
        primary: {
          DEFAULT: v('primary'),
          foreground: v('primary-foreground'),
        },
        secondary: {
          DEFAULT: v('secondary'),
          foreground: v('secondary-foreground'),
        },
        destructive: {
          DEFAULT: v('destructive'),
          foreground: v('destructive-foreground'),
        },
        muted: {
          DEFAULT: v('muted'),
          foreground: v('muted-foreground'),
        },
        accent: {
          DEFAULT: v('accent'),
          foreground: v('accent-foreground'),
        },
        popover: {
          DEFAULT: v('popover'),
          foreground: v('popover-foreground'),
        },
        card: {
          DEFAULT: v('card'),
          foreground: v('card-foreground'),
        },
        // Informational blue — record/document affordances and neutral info notices.
        // Steps 50/100/200/600/700 are theme-aware; the rest are fixed.
        medical: {
          50: v('medical-50'),
          100: v('medical-100'),
          200: v('medical-200'),
          300: 'hsl(212, 80%, 74%)',
          400: 'hsl(212, 78%, 62%)',
          500: 'hsl(212, 76%, 50%)',
          600: v('medical-600'),
          700: v('medical-700'),
          800: 'hsl(216, 70%, 28%)',
          900: 'hsl(218, 64%, 22%)',
        },
        // Clinical teal — ABEHA primary identity
        brand: {
          50: v('brand-50'),
          100: v('brand-100'),
          200: v('brand-200'),
          300: 'hsl(186, 60%, 68%)',
          400: 'hsl(186, 58%, 54%)',
          500: 'hsl(186, 66%, 40%)',
          600: v('brand-600'),
          700: v('brand-700'),
          800: 'hsl(186, 70%, 19%)',
          900: 'hsl(187, 66%, 14%)',
        },
        // Emergency / destructive status
        emergency: {
          50: v('emergency-50'),
          100: v('emergency-100'),
          200: v('emergency-200'),
          400: 'hsl(2, 80%, 62%)',
          500: 'hsl(2, 72%, 50%)',
          600: v('emergency-600'),
          700: v('emergency-700'),
        },
        success: {
          50: v('success-50'),
          100: v('success-100'),
          200: v('success-200'),
          500: 'hsl(146, 64%, 38%)',
          600: v('success-600'),
          700: v('success-700'),
        },
        warning: {
          50: v('warning-50'),
          100: v('warning-100'),
          200: v('warning-200'),
          500: 'hsl(36, 92%, 48%)',
          600: v('warning-600'),
          700: v('warning-700'),
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'ui-monospace', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, hsl(186, 70%, 34%), hsl(186, 74%, 24%))',
        'brand-gradient-soft': 'linear-gradient(135deg, hsl(var(--brand-50)), hsl(var(--brand-100)))',
        'dashboard-bg': 'none',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in-fast': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-in-left': {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'translateX(0)' },
        },
        'slide-out-left': {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(-100%)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.98)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        'pulse-emergency': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
        shimmer: {
          from: { backgroundPosition: '-200% 0' },
          to: { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 0.2s var(--ease-standard)',
        'fade-in-fast': 'fade-in-fast 0.15s var(--ease-standard)',
        'slide-in-left': 'slide-in-left 0.22s var(--ease-standard)',
        'slide-out-left': 'slide-out-left 0.18s var(--ease-standard)',
        'scale-in': 'scale-in 0.18s var(--ease-standard)',
        'pulse-emergency': 'pulse-emergency 2s ease-in-out infinite',
        shimmer: 'shimmer 2s linear infinite',
      },
      boxShadow: {
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        card: 'var(--shadow-xs)',
        'card-hover': 'var(--shadow-sm)',
        brand: 'var(--shadow-sm)',
        'brand-lg': 'var(--shadow-md)',
        emergency: 'var(--shadow-sm)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}

export default config
