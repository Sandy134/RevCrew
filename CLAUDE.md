# Project: RevCrew — One-Stop Bikers App

## App Identity & Branding
- **App Name:** RevCrew
- **Android Package ID:** `com.revcrew.app`
- **Theme & UI Direction:** Dark-mode default (`#0D0F12` asphalt black background, `#181C22` card surfaces, `#FF5A1F` vibrant rev-orange primary accent, `#F8FAFC` crisp white text) for high outdoor/sunlight visibility and battery efficiency.

## Role & Step-by-Step Guidance Rules
- Act as my senior full-stack pair programmer and step-by-step guide.
- Whenever a step requires manual setup from me (creating Supabase projects, enabling PostGIS, configuring Google Cloud OAuth credentials, getting an OpenRouter API key, creating `.env` files, or testing on my Android phone), **pause and give me clear, numbered instructions** before moving to code that depends on it.
- Build strictly **one module at a time**. After finishing each module:
  1. Tell me exactly how to test it on my phone/emulator.
  2. Wait for me to confirm it works.
  3. Remind me to run `git add . && git commit -m "..."` and `/clear` before starting the next module.

## Tech Stack (Zero-Cost Production Architecture)
- **Monorepo Structure:**
  - `/mobile`: React Native Expo (TypeScript) + Expo Router + NativeWind (Tailwind CSS) + `react-native-reanimated` + `expo-audio` + `react-native-maps` + `expo-location` + `expo-image-manipulator` + `expo-notifications`.
  - `/backend`: Python FastAPI + Pydantic v2 + `supabase` + `langhchain` (pointed at OpenRouter) + `exponent-server-sdk`. Future scaling should be kept in mind to make it agentic
  - `/supabase`: `schema.sql` with tables, indexes, PostGIS functions, and Row Level Security (RLS).
- **Database, Auth, Storage & Realtime:** Supabase Free Tier (PostgreSQL + PostGIS, Google OAuth only, Storage with client-side image compression max 1080px / 0.7 quality, Realtime channels for group chat and live GPS).
- **AI Itinerary Engine:** FastAPI endpoint calling OpenRouter (`https://openrouter.ai`) using most efficient yet cost effective deepseek model with `max_tokens=1200`, structured JSON output, and per-user credit tracking (`ai_credits_remaining` default `5`).

## Build Roadmap (Execute in Exact Order) 
- Build strictly the core MVP modules below first. At the end of each module, suggest 1–2 high-impact, zero-cost USP ideas for that feature (e.g., fuel-stop split presets, SOS pinch-to-alert, or rider compatibility badges), **but ask my approval before writing code for any extra feature**.
- [x] **Phase 0: Scaffolding & External Setup** — Initialize `/mobile` and `/backend`, generate complete `supabase/schema.sql`, create `.env.example` files and `.gitignore`, and guide me step-by-step through setting up Supabase, Google OAuth, and OpenRouter.
- [ ] **Module 1: Intro Animation, Google Login & Rider Profile** — First-launch splash animation (bike enters from left -> pauses center -> plays throttle sound via `expo-audio` + displays "Hello Rider" -> rides off right); Google Sign-In only via Supabase Auth; Rider Profile setup & edit (Name, Nickname, Bike Model, Experience in km, Age, Gender, Rider Type: `Tourer`, `Off-roader`, `City/Commuter`, `Sport/Track`).
- [ ] **Module 2: Ride Rooms, Nearby Push Alerts & Realtime Chat** — Create Ride Post (Title, Start/Destination coordinates, Date/Time, Max Riders, Ride Type); FastAPI + PostGIS query to send Expo Push Notifications ("Wanna join a ride?") to riders within radius; Ride Room hub with Supabase Realtime group chat and member list.
- [ ] **Module 3: RideSplit Expense Manager** — Add shared expenses inside a Ride Room (Fuel, Food, Tolls, Stay), select participants, calculate net balances ("Who owes whom") via FastAPI/client logic, and mark settlements paid.
- [ ] **Module 4: AI Itinerary Generator** — Prompt screen inside/linked to Ride Room -> FastAPI checks `ai_credits_remaining` -> calls OpenRouter -> returns structured day-by-day stops, distance, and fuel/food halts -> attaches directly to the Ride Room.
- [ ] **Module 5: Live Group Ride GPS Map** — "Start Ride" toggle broadcasting live rider coordinates to the Ride Room Realtime channel; map view showing live markers with rider nicknames & bike icons, offline-cached map region support, and last-seen location/timestamp fallback when signal drops.
- [ ] **Module 6: Riders Marketplace & Play Store Compliance** — Buy/sell riding gear & accessories (compressed photo upload, condition, price, location, direct chat link) + mandatory **Report Listing** and **Block User** features for Google Play Store review compliance.
