/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class', // the app is always dark; 'media' makes NativeWind throw in browsers
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        asphalt: '#0D0F12', // screen background
        surface: '#181C22', // cards
        rev: '#FF5A1F', // primary accent
        crisp: '#F8FAFC', // main text
        muted: '#94A3B8', // secondary text
        founder: '#FFC83D', // only for the founder badge
        gain: '#4ADE80', // money coming to the rider
      },
      // Loaded in src/app/_layout.tsx. The weight is part of the font, so don't add font-bold etc.
      fontFamily: {
        body: ['Kanit_400Regular'],
        strong: ['Kanit_500Medium'],
        display: ['Kanit_800ExtraBold_Italic'],
      },
    },
  },
};
