/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    // extend: {},
    extend: {
      // [themes] tokens set by src/themes/ThemeProvider (CSS variables)
      colors: {
        // [wp4] pink = Tailwind's default pink unless --ed-pink-* is set (the
        // editor sets them for seasonal themes; everything else is unchanged)
        pink: {
          50: "rgb(var(--ed-pink-50, 253 242 248) / <alpha-value>)",
          100: "rgb(var(--ed-pink-100, 252 231 243) / <alpha-value>)",
          200: "rgb(var(--ed-pink-200, 251 207 232) / <alpha-value>)",
          300: "rgb(var(--ed-pink-300, 249 168 212) / <alpha-value>)",
          400: "rgb(var(--ed-pink-400, 244 114 182) / <alpha-value>)",
          500: "rgb(var(--ed-pink-500, 236 72 153) / <alpha-value>)",
          600: "rgb(var(--ed-pink-600, 219 39 119) / <alpha-value>)",
          700: "rgb(var(--ed-pink-700, 190 24 93) / <alpha-value>)",
          800: "rgb(var(--ed-pink-800, 157 23 77) / <alpha-value>)",
          900: "rgb(var(--ed-pink-900, 131 24 67) / <alpha-value>)",
          950: "rgb(var(--ed-pink-950, 80 7 36) / <alpha-value>)",
        },
        theme: {
          bg: "var(--c-bg)",
          primary: "var(--c-primary)",
          accent: "var(--c-accent)",
          text: "var(--c-text)",
        },
      },
      backgroundImage: {
        "theme-gradient": "var(--c-gradient)",
      },
      fontFamily: {
        "theme-display": "var(--font-display)",
        "theme-body": "var(--font-body)",
      },
    },
  },
  plugins: [
    function ({ addUtilities }) {
      addUtilities({
        ".scrollbar-hide": {
          /* IE and Edge */
          "-ms-overflow-style": "none",
          /* Firefox */
          "scrollbar-width": "none",
          /* Safari and Chrome */
          "&::-webkit-scrollbar": {
            display: "none",
          },
        },
      });
    },
  ],
};
