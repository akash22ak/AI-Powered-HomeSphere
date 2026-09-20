/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eefdf3",
          100: "#d6fae1",
          200: "#aef3c6",
          300: "#75e6a3",
          400: "#3fd07d",
          500: "#1ab660",
          600: "#0f9450",
          700: "#0e7642",
          800: "#0f5e37",
          900: "#0d4d2f",
        },
      },
      fontFamily: {
        display: ['"Poppins"', "sans-serif"],
        body: ['"Inter"', "sans-serif"],
      },
    },
  },
  plugins: [],
}
