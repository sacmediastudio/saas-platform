import type { Config } from "tailwindcss";
import { palette } from "./lib/colors";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // Panel del negocio (ver lib/colors.ts)
        ...palette,
        // Página de inicio (ver app/globals.css)
        lime: "hsl(var(--lime))",
        forest: "hsl(var(--forest))",
        coral: "hsl(var(--coral))",
        graphite: "hsl(var(--graphite))",
      },
    },
  },
  plugins: [],
};

export default config;
