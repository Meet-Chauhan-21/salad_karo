import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  // Light UI only: `dark:` utilities stay inert unless a "dark" class is added on purpose.
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Figtree', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['11px', '14px'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(2, 6, 12, 0.04), 0 2px 10px rgba(2, 6, 12, 0.06)',
        raise: '0 4px 20px rgba(2, 6, 12, 0.10)',
        add: '0 3px 8px rgba(40, 44, 63, 0.14)',
        sheet: '0 -6px 24px rgba(2, 6, 12, 0.08)',
      },
      colors: {
        // Brand green (Blinkit / Zepto style)
        brand: {
          50: '#EEF8F0',
          100: '#D8F0DD',
          200: '#B1E0BB',
          300: '#7CC98C',
          400: '#3FAE57',
          500: '#1A9634',
          600: '#0C831F',
          700: '#0A6E1A',
          800: '#085A16',
          900: '#0A3D17',
          950: '#062610',
        },
        // Neutral greys
        ink: {
          50: '#F7F7F9',
          100: '#F0F0F5',
          200: '#E9E9EB',
          300: '#D4D5D9',
          400: '#93959F',
          500: '#686B78',
          600: '#4A4D59',
          700: '#3D4152',
          800: '#282C3F',
          900: '#02060C',
        },
        rating: '#1BA672',
        // shadcn / Radix primitives
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "fade-in-up": { from: { opacity: "0", transform: "translateY(20px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        float: { "0%, 100%": { transform: "translateY(0px)" }, "50%": { transform: "translateY(-20px)" } },
        "sheet-in": { from: { transform: "translateX(100%)" }, to: { transform: "translateX(0)" } },
        "pop-in": { from: { opacity: "0", transform: "scale(0.97) translateY(6px)" }, to: { opacity: "1", transform: "scale(1) translateY(0)" } },
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out",
        "fade-in-up": "fade-in-up 0.6s ease-out",
        float: "float 6s ease-in-out infinite",
        "float-delayed": "float 6s ease-in-out infinite 2s",
        "sheet-in": "sheet-in 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
        "pop-in": "pop-in 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
