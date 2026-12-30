import type { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';
import plugin from 'tailwindcss/plugin';

/** A design token (an RGB triple in a CSS variable), usable with Tailwind's opacity modifiers. */
const token = (name: string) => `rgb(var(--ui-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // `dark:` is the app's own dark mode (`<html class="dark">`), not the computer's
  darkMode: 'selector',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', ...defaultTheme.fontFamily.sans],
      },
      // Semantic colours (styles/globals.css): light and dark come from the same classes
      colors: {
        ui: {
          bg: token('bg'),
          surface: token('surface'),
          sunken: token('sunken'),
          hover: token('hover'),
          border: token('border'),
          'border-strong': token('border-strong'),
          fg: token('fg'),
          muted: token('muted'),
          subtle: token('subtle'),
          accent: token('accent'),
          'accent-hover': token('accent-hover'),
          'accent-soft': token('accent-soft'),
          'accent-fg': token('accent-fg'),
          danger: token('danger'),
          success: token('success'),
          warning: token('warning'),
          code: token('code'),
          'code-fg': token('code-fg'),
        },
      },
      boxShadow: {
        // Floating islands over the canvas, and what pops up from them
        float: 'var(--ui-shadow-float)',
        pop: 'var(--ui-shadow-pop)',
        dialog: 'var(--ui-shadow-dialog)',
      },
      borderRadius: {
        island: '12px',
      },
      // A bare `border` is the token's colour, in both themes
      borderColor: {
        DEFAULT: 'rgb(var(--ui-border) / <alpha-value>)',
      },
      keyframes: {
        'pop-in': {
          from: { opacity: '0', transform: 'translateY(4px) scale(0.98)' },
          to: { opacity: '1', transform: 'none' },
        },
        'dialog-in': {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.97)' },
          to: { opacity: '1', transform: 'none' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(12px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'none' },
        },
        shimmer: { from: { backgroundPosition: '200% 0' }, to: { backgroundPosition: '-200% 0' } },
        // What an apply just did: shown, then gone
        'change-flash': {
          '0%': { opacity: '0' },
          '8%, 75%': { opacity: '1' },
          '100%': { opacity: '0' },
        },
      },
      animation: {
        'pop-in': 'pop-in 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        'dialog-in': 'dialog-in 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        'fade-in': 'fade-in 160ms ease-out',
        'slide-in-right': 'slide-in-right 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-up': 'slide-up 240ms cubic-bezier(0.16, 1, 0.3, 1)',
        shimmer: 'shimmer 1.6s linear infinite',
        'change-flash': 'change-flash 4s ease-out forwards',
      },
    },
  },
  // A finger doesn't hover: the last thing tapped would stay lit
  future: { hoverOnlyWhenSupported: true },
  plugins: [
    // A finger, or a mouse: `coarse:h-11`
    plugin(({ addVariant }) => {
      addVariant('coarse', '@media (pointer: coarse)');
      addVariant('fine', '@media (pointer: fine)');
    }),
  ],
} satisfies Config;
