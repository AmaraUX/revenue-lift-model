/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // Every colour resolves through a custom property so the whole
      // palette swaps on one attribute. See src/index.css.
      colors: {
        ground: "var(--c-ground)",
        panel: "var(--c-panel)",
        rule: "var(--c-rule)",
        ruleHi: "var(--c-rule-hi)",
        ink: "var(--c-ink)",
        dim: "var(--c-dim)",
        faint: "var(--c-faint)",
        brass: "var(--c-accent)",
      },
      fontFamily: {
        fig: ["'IBM Plex Sans'", "system-ui", "sans-serif"],
        sans: ["'IBM Plex Sans'", "system-ui", "sans-serif"],
        mono: ["'IBM Plex Mono'", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
