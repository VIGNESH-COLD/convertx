/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#6C63FF",
          light: "#8B85FF",
          dark: "#5248E5",
        },
        secondary: {
          DEFAULT: "#00C2A8",
          light: "#2CE2CA",
          dark: "#009E89",
        },
        surface: {
          light: "#F7F8FC",
          card: "#FFFFFF",
          dark: "#111827",
          darkCard: "#1F2937",
          darkElevated: "#283548",
        },
      },
      borderRadius: {
        card: "20px",
      },
    },
  },
  plugins: [],
};
