# Project: RevCrew — One-Stop Bikers App

## App Identity & Branding
- **App Name:** RevCrew
- **Android Package ID:** `com.revcrew.app`
- **Theme & UI Direction:** Dark-mode default (`#0D0F12` asphalt black background, `#181C22` card surfaces, `#FF5A1F` vibrant rev-orange primary accent, `#F8FAFC` crisp white text) for high outdoor/sunlight visibility and battery efficiency.

## Role & Step-by-Step Guidance Rules
- Act as my senior full-stack pair programmer and step-by-step guide.
- Whenever a step requires manual setup from me (creating Supabase projects, enabling PostGIS, configuring Google Cloud OAuth credentials, getting an OpenRouter API key, creating `.env` files, or testing on my Android phone), **pause and give me clear, numbered instructions** before moving to code that depends on it.
- **You are free to choose better tech.** The libraries and tools named in this file are a starting point, not strict rules. If something else gives a clearly better result, say "boss, this could be done better using X instead of Y", explain why in a line or two, and go ahead without waiting for approval. Keep it zero-cost, and update this file when the stack changes. This freedom covers *how* something is built; new features still need my approval (see Build Roadmap).
- The app must feel rich and premium, with the best possible UI/UX.
- Build strictly **one module or sub-module at a time**. After finishing each one:
  1. Tell me exactly how to test it on my phone/emulator.
  2. Wait for me to confirm it works.
  3. Remind me to run `git add . && git commit -m "..."` and `/clear` before starting the next one.

## Tech Stack (Zero-Cost Production Architecture)
- **Monorepo Structure:**
  - `/mobile`: React Native Expo (TypeScript) + Expo Router + NativeWind (Tailwind CSS) + `react-native-reanimated` + `expo-audio` + `@maplibre/maplibre-react-native` (maps; see Maps below) + `expo-location` + `expo-image-manipulator` + `expo-notifications`. The phone runs RevCrew's own development build (`expo-dev-client`), not Expo Go; rebuild it after adding a native library (steps in `README.md`).
  - `/backend`: Python FastAPI + Pydantic v2 + `httpx` (talks to Supabase directly, `app/db.py`) + `langchain-openai` (pointed at OpenRouter). Only the trip planner uses it. Keep `app/tools` (places, roads) free of planner code, so they can become agent or MCP tools later
  - `/supabase`: `schema.sql` with tables, indexes, PostGIS functions, and Row Level Security (RLS); `functions/` with Edge Functions.
- **Database, Auth, Storage & Realtime:** Supabase Free Tier (PostgreSQL + PostGIS, Google OAuth only, Storage with client-side image compression max 1080px / 0.7 quality, Realtime channels for group chat and live GPS).
- **Maps:** MapLibre with OpenFreeMap tiles and RevCrew's own dark style (`mobile/src/lib/map-style.ts`), and three place-search sources asked at once, because the free ones go down: the phone's geocoder, Photon and Open-Meteo (`mobile/src/lib/places.ts`). Road distance, riding time and route line come from Valhalla's motorcycle routing, then OSRM (`mobile/src/lib/roads.ts`), and are saved on the ride. No API key or billing card, unlike Google Maps. Always show `MapCredit` on a map. `map-view.web.tsx` is only for testing on the PC.
- **Push alerts:** Supabase Edge Function + Expo Push, not FastAPI, so they work without our own server running. Setup steps are in `README.md`. The phone side is `mobile/src/lib/push.ts`.
- **Ride Room & chat:** `mobile/src/app/ride/[id].tsx` with the tabs Chat, Split, Plan, Crew and Ride. Chat is `mobile/src/lib/chat.ts`; live database changes go through `useLive` (`mobile/src/lib/live.ts`), which reconnects and catches up by itself. Database rules (RLS) hide blocked riders' messages, also live ones. What a rider has read is kept on their phone (`readUntil`); unread counts show on the Chats tab, each chat and the room's Chat tab (`mobile/src/lib/chats.tsx`). A chat needs at least 2 riders, and closes 7 days after the ride ends, when a nightly job (`pg_cron`) deletes its messages. Finished rides stay reachable, with their expenses, through Home -> Past rides (`mobile/src/app/past-rides.tsx`). Reuse `SafetySheet` wherever riders can post, for Report and Block.
- **Ride photo:** optional, picked by the host when creating or editing a ride. `rides.photo_path` is a file in the `ride-photos` bucket, never a link. Show it with `ridePhoto` (`mobile/src/lib/rides.ts`), or `RideTile` in lists; without one the ride keeps the icon of its type.
- **RideSplit:** `mobile/src/lib/split.ts` (all the money logic) and `mobile/src/components/room/split*.tsx`, `add-expense.tsx`. Runs on the phone and in database functions (`add_expense`, `settle_up`, `my_balances`), not FastAPI, so it works without our own server. Amounts are whole paise in the app and rupees in the database. Only two ways to split: Equally and Manually. Expenses can't be edited, only deleted and added again. A new or deleted expense or payment touches its ride, which is how the crew's phones hear about it live.
- **Audience:** Indian riders first. Place search covers India only; prefer the simpler, lighter option over worldwide support.
- **Phone vs PC:** The phone's JavaScript engine (Hermes) lacks some newer functions that browsers have (for example `toSorted`), so passing in a browser is not proof.
- **Navigation:** Bottom tabs in `mobile/src/app/(tabs)`: Home, Chats, the raised **+** (New ride, `NewRideButton`), Planner, Market (Module 6). Profile (`mobile/src/app/profile.tsx`) opens from the rider's photo at the top right of every tab (`TabPage`). Home's three-word headline changes every time the app opens (`mobile/src/lib/headline.ts`). Tabs whose module isn't built show `ComingSoon`; replace it when building that module.
- **Trip planner (AI):** `backend/app/planner` and, in the app, `mobile/src/lib/planner.ts`, `mobile/src/app/trip-planner/[id].tsx` (the host's chat), `mobile/src/app/itinerary/[id].tsx` and `mobile/src/components/planner`. DeepSeek through OpenRouter with structured JSON, thinking off, `max_tokens` 4000, and a free Nemotron model as emergency backup. One AI call per message; everything after it is free code: find each halt on the map, measure the roads, work out times and warnings, and send the plan back to the AI at most twice if it isn't realistic. The AI has no web search and never states distances or times itself.
  - **Limits:** 20 credits per rider per month (1 answer = 1 credit, given back if it fails), $0.10 a day for the whole app, and a monthly limit on the OpenRouter key. The budget is $5 in total, so be careful with test runs. Credits are taken in database functions (`start_ai_turn`, `finish_ai_turn`, `fail_ai_turn`), never by the app.
  - **The rider decides:** places the rider asks for, and the ride's own destination and stops, must be in the plan (`wishes` and `forgotten` in `build.py`). The automatic corrections may never remove them, only the AI's own ideas. After changing the prompt or `build.py`, test follow-ups such as "add this place" too, not only new plans.
  - **Chat and plans:** One chat per ride, only for its host, and only about trip planning. Each plan is a new row in `itineraries`; the crew sees only the one the host **shares** (Plan tab in the Ride Room). Riders who haven't joined see that one too, but without clock times, for the crew's safety; the database function `shared_plan` takes them out.
  - **Hosting:** the PC while developing, Render's free plan later (steps in `README.md`).

## Build Roadmap (Execute in Exact Order) 
- Build strictly the core MVP modules below first. At the end of each module, suggest 1–2 high-impact, zero-cost USP ideas for that feature (e.g., fuel-stop split presets, SOS pinch-to-alert, or rider compatibility badges), **but ask my approval before writing code for any extra feature**.
- [x] **Phase 0: Scaffolding & External Setup** — Initialize `/mobile` and `/backend`, generate complete `supabase/schema.sql`, create `.env.example` files and `.gitignore`, and guide me step-by-step through setting up Supabase, Google OAuth, and OpenRouter.

### Version 1 (current release): Modules 1 to 4, then the Release Module

- [x] **Module 1: Intro Animation, Google Login & Rider Profile**
  - [x] **1.1 Intro Animation** — Cinematic intro shown only on the first launch after install: ADV bike rides in from the left through snowy mountains -> stops at the center -> rider blips the throttle (sound + haptics) -> "Hello Rider" -> rides off right. Built with `@shopify/react-native-skia` in `mobile/src/components/intro`; the artwork is rendered with Blender from `mobile/scripts/intro-art`, and the engine sound comes from `mobile/scripts/make_engine_sound.py`.
  - [x] **1.2 Google Sign-In** — Google Sign-In only, via Supabase Auth. Uses Android's native account sheet (`react-native-nitro-google-signin`); the browser flow is only for testing on the PC. The session is remembered, so the rider is not asked to log in every time the app opens.
  - [x] **1.3 Rider Profile** — Profile setup & edit (Photo, Name, Nickname, Bike brand & model picked from `mobile/src/lib/bikes.ts`, Experience in km, Age, Gender, Rider Type: `Tourer`, `Off-roader`, `City/Commuter`, `Sport/Track`).
- [x] **Module 2: Ride Rooms, Nearby Push Alerts & Realtime Chat**
  - [x] **2.1 Create Ride Post** — Title, Start/Destination coordinates (able to select directly from maps), Start and End Date/Time (multi-day trips), stops on the way and round trips that end back at the start, Max Riders, Ride Type. The host can **edit and cancel** the ride. Home lists the rider's own rides and other riders' open rides, which they can join and leave from the ride screen (`mobile/src/app/ride/[id].tsx`, now the Ride Room).
  - [x] **2.2 Nearby Push Alerts** — A new ride sends "Wanna join a ride?" to riders nearby. Riders pick their own **riding area** (where the bike is, not the phone's GPS), a radius (10 to 100 km, 50 by default) and an on/off switch in `mobile/src/app/ride-alerts.tsx`. The host can send at most 5 alerts a day. No background location.
  - [x] **2.3 Ride Room & Realtime Chat** — Ride Room hub with Supabase Realtime group chat and member list. Must include **Report** (message, ride, user) and **Block User**, which Google Play requires for apps with user chat; the `reports` and block tables are already in `schema.sql`. Show the **founder badge** (`FounderBadge`, from `profiles.is_founder`) next to the founder's name in the member list and chat, and a **rider compatibility badge** (approved) that compares riding style and experience. The **host can remove any rider**. A chat opens once **2 riders** are in, and its messages are **deleted 7 days after the ride ends**.
- [x] **Module 3: RideSplit Expense Manager** (single module, no sub-modules) — Add shared expenses inside a Ride Room (Fuel, Food, Tolls, Stay), select participants, calculate net balances ("Who owes whom") on the phone, and mark settlements paid.
- [x] **Module 4: AI Itinerary Generator** (single module, no sub-modules) — Prompt screen inside/linked to Ride Room -> FastAPI checks `ai_credits_remaining` -> calls OpenRouter -> returns structured day-by-day stops, distance, and fuel/food halts -> attaches directly to the Ride Room. Must include a **Report** button on AI-generated itineraries (Google Play's AI-generated content policy).
- [ ] **Product Launch Teaser/Video trailer highly professional** — I will record my screen and share it with you. This shouldnt be a part of github. This is for me to advertise my product on instagram and linkedin shorts. Highly professional just like GoPro/Dji introduce their products or any company launches their new product, u need to edit it. U haver complete independence to download the tools/libraries u want in order to make the product launch one of the greatest in the history. Animations, motion graphics, cutouts , etcc.. add everything wherever applicable.
- [ ] **End-to-end testing** — One full round through every version 1 module on real phones, with two accounts, before the Release Module. Include RideSplit's live updates between two phones.
- [ ] **Release Module: Play Store Compliance & Launch** (single module, built last in version 1) — Re-check Google Play's current policies first, as they change. Then:
  - In the app: Delete Account in settings (deleting a rider now also deletes the expenses they paid or added, which changes everyone else's balances; decide what should happen), links to the Privacy Policy and Terms, Terms accepted before a rider can post or chat, and a clear explanation before asking for location or notification permission.
  - On the web (free hosting): Privacy Policy, Terms, and an account-deletion request page that works without the app.
  - Checks: Report and Block work everywhere users can post, only the permissions version 1 needs are requested, and the target API level meets Google's current minimum.
  - Put the backend online, and credit GeoNames and Open-Meteo in the app.
  - Map services: Photon, Nominatim, Open-Meteo (free for non-commercial use only), Valhalla (FOSSGIS) and OSRM are shared public servers, not meant for a big live app. Before launch, re-read their rules, send an app name with requests, credit them, and move to our own server or a provider with a free plan if usage grows.
  - Play Console: Data safety form, content rating, target audience, store listing and screenshots, and a signed release build (AAB).
  - Closed test: personal developer accounts created after 13 Nov 2023 need at least 12 testers opted in for 14 days in a row before going live.

### Version 2 (later release): Modules 5 and 6, RideSplit extras and polish

Do not build these in version 1. Version 1 only shows Modules 5 and 6 in the app, as **"Coming soon"**.

- [ ] **Module 5: Live Group Ride GPS Map** — "Start Ride" toggle broadcasting live rider coordinates to the Ride Room Realtime channel; map view showing live markers with rider nicknames & bike icons, offline-cached map region support, and last-seen location/timestamp fallback when signal drops.
- [ ] **Module 6: Riders Marketplace** — Buy/sell riding gear & accessories (compressed photo upload, condition, price, location, direct chat link) + mandatory **Report Listing** and **Block User** features for Google Play Store review compliance.
- [ ] **RideSplit extras** (approved for version 2) — Two additions to Module 3:
  - **Pay with UPI:** a button on a payment that opens the rider's UPI app (GPay, PhonePe) with the receiver and amount filled in. Riders add their UPI ID to their profile; only riders who share a ride with them may see it.
  - **Share the summary:** send "who owes whom" to WhatsApp or any other app as an image card.
- [ ] **Polish** — Small extras moved here from version 1, so it can launch sooner. Confirm the list with me before building:
  - Paste a Google Maps link into the place search, so riders can pick the exact hotel or homestay they booked.
  - Sunrise and sunset times on a ride.
  - Engine-rev notification sound for ride alerts, like the throttle blip in the intro. Needs an app rebuild, and a new notification channel, because Android doesn't let an existing one change its sound.
  - Ride reminder: everyone who joined gets an alert the evening before ("Tomorrow, 6:00 am: fuel up and check your tyres").
  - Chat notifications: an alert for new messages while the app is closed, with a mute switch per ride.
