/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        asphalt: '#0D0F12', // screen background
        surface: '#181C22', // cards
        rev: '#FF5A1F', // primary accent
        crisp: '#F8FAFC', // main text
        muted: '#94A3B8', // secondary text
      },
    },
  },
};
