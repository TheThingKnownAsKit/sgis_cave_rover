/** Colors come from CSS variables so the theme (dark / red-light) can swap at runtime. */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        panel: "var(--panel)",
        line: "var(--line)",
        cream: "var(--cream)",
        dim: "var(--dim)",
        scarlet: "var(--scarlet)",
        ok: "var(--ok)",
        warn: "var(--warn)",
        stop: "var(--stop)",
      },
    },
  },
  plugins: [],
};
