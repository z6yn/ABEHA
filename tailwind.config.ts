import type { Config } from 'tailwindcss'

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
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        // Healthcare brand colors — medical blue (used for medical record icons, badges)
        medical: {
          50: 'hsl(210, 100%, 97%)',
          100: 'hsl(210, 96%, 93%)',
          200: 'hsl(210, 94%, 86%)',
          300: 'hsl(210, 87%, 75%)',
          400: 'hsl(210, 80%, 62%)',
          500: 'hsl(210, 79%, 51%)',
          600: 'hsl(212, 80%, 43%)',
          700: 'hsl(214, 79%, 36%)',
          800: 'hsl(215, 72%, 30%)',
          900: 'hsl(217, 66%, 25%)',
        },
        // Purple brand palette — ABEHA primary identity
        brand: {
          50:  'hsl(258, 100%, 97%)',
          100: 'hsl(258, 96%, 93%)',
          200: 'hsl(258, 90%, 86%)',
          300: 'hsl(258, 82%, 76%)',
          400: 'hsl(258, 74%, 64%)',
          500: 'hsl(258, 68%, 54%)',
          600: 'hsl(258, 64%, 46%)',
          700: 'hsl(258, 62%, 38%)',
          800: 'hsl(258, 58%, 30%)',
          900: 'hsl(258, 56%, 22%)',
        },
        // Emergency system colors
        emergency: {
          50:  'hsl(0, 100%, 97%)',
          100: 'hsl(0, 94%, 94%)',
          400: 'hsl(0, 84%, 62%)',
          500: 'hsl(0, 72%, 51%)',
          600: 'hsl(0, 74%, 42%)',
          700: 'hsl(0, 72%, 35%)',
        },
        success: {
          50:  'hsl(142, 76%, 97%)',
          500: 'hsl(142, 71%, 45%)',
          600: 'hsl(142, 76%, 36%)',
        },
        warning: {
          50:  'hsl(45, 100%, 97%)',
          500: 'hsl(38, 92%, 50%)',
          600: 'hsl(32, 95%, 44%)',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, hsl(258, 68%, 54%), hsl(258, 64%, 38%))',
        'brand-gradient-soft': 'linear-gradient(135deg, hsl(258, 100%, 97%), hsl(258, 80%, 92%))',
        'dashboard-bg': 'radial-gradient(ellipse at 80% 0%, hsl(258, 100%, 97%) 0%, transparent 60%)',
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
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in-fast': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-left': {
          from: { opacity: '0', transform: 'translateX(-12px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        'pulse-emergency': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.5' },
        },
        'shimmer': {
          from: { backgroundPosition: '-200% 0' },
          to: { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 0.35s ease-out',
        'fade-in-fast': 'fade-in-fast 0.2s ease-out',
        'slide-in-left': 'slide-in-left 0.3s ease-out',
        'scale-in': 'scale-in 0.25s ease-out',
        'pulse-emergency': 'pulse-emergency 1.5s ease-in-out infinite',
        'shimmer': 'shimmer 2s linear infinite',
      },
      boxShadow: {
        'card': '0 1px 3px 0 rgba(0,0,0,0.07), 0 1px 2px -1px rgba(0,0,0,0.05)',
        'card-hover': '0 4px 12px 0 rgba(0,0,0,0.10), 0 2px 4px -2px rgba(0,0,0,0.06)',
        'brand': '0 4px 14px 0 hsl(258 68% 54% / 0.30)',
        'brand-lg': '0 8px 28px 0 hsl(258 68% 54% / 0.25)',
        'emergency': '0 4px 14px 0 hsl(0 72% 51% / 0.30)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}

export default config
