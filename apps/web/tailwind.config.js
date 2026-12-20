/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    // extend: {},
    extend: {
      // [themes] tokens set by src/themes/ThemeProvider (CSS variables)
      colors: {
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
