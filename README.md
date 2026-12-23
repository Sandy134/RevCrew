# RevCrew

One-stop bikers app: ride rooms, expense splitting, AI itineraries, live group GPS and a gear marketplace.

| Folder | What |
| --- | --- |
| `mobile/` | Expo (TypeScript) app: Expo Router + NativeWind |
| `backend/` | FastAPI service: the AI trip planner |
| `supabase/` | `schema.sql`: tables, PostGIS functions, RLS, storage buckets. `migrations/`: changes to run on a project that already exists. `functions/`: Edge Functions |

## Run it (Windows)

Copy each `.env.example` to `.env` in the same folder and fill it in first.

```powershell
# Terminal 1: backend
cd backend
py -3.12 -m venv .venv                                   # first time only
.venv\Scripts\python -m pip install -r requirements-dev.txt  # first time only
.venv\Scripts\python scripts\check_setup.py              # verifies accounts and keys
.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0

# Terminal 2: app
cd mobile
npm install                                              # first time only
npx expo start -c
```

Google sign-in and push alerts need native code, so the phone runs RevCrew's own test app instead of Expo Go.
Open it and pick this PC, or scan the QR code from inside it.

## Build the test app

Only needed the first time, and after adding a library with native code or changing `app.json`.
Needs JDK 17 and the Android SDK.

```powershell
cd mobile
npx expo prebuild --platform android --clean
cd android
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew app:assembleDebug -PreactNativeArchitectures=arm64-v8a
# -> app\build\outputs\apk\debug\app-debug.apk : copy it to the phone and install it
```

It is signed with `mobile/credentials/revcrew-debug.keystore`, which is not in git. If it is missing, create a new one:

```powershell
cd mobile
keytool -genkeypair -keystore credentials\revcrew-debug.keystore -storetype PKCS12 -alias androiddebugkey -storepass android -keypass android -keyalg RSA -validity 10950 -dname "CN=RevCrew Debug"
keytool -list -v -keystore credentials\revcrew-debug.keystore -storepass android
```

Then register its SHA-1 in Google Cloud -> Clients -> Create client -> Android, package `com.revcrew.app`, in the same
project as the Web client. Uninstall the old test app before installing one signed with a new key.

The build also needs `mobile/google-services.json` (Firebase -> Project settings -> Your apps), which is not in git.

## Ride alerts

A new ride makes the database call the `ride-alert` Edge Function, which sends the alerts through Expo Push. Set up once per Supabase project:

1. SQL Editor: on a project that already exists, run `supabase/migrations/004_ride_alerts.sql`.
2. SQL Editor: tell the database its own address:
   `select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');`
3. Edge Functions: deploy `supabase/functions/ride-alert/index.ts` as `ride-alert`, with **Verify JWT** off.

Expo needs the Firebase service account key: `npx eas-cli@latest credentials -p android` -> Google Service Account.
If alerts don't arrive, look at the function's logs first, then at `select * from net._http_response order by created desc`.

## Ride Room, reports and blocks

On a project that already exists, run `supabase/migrations/005_ride_room.sql` in the SQL Editor. Chat needs nothing else: Supabase Realtime sends new messages.

Every night at 2:00 am (India), the `delete-old-chats` job deletes the messages of rides that ended more than 7 days ago. See it under Integrations -> Cron.

Reports arrive in Table Editor -> `reports` (`status` = `open`). `evidence` is a copy of the reported message, ride or profile, kept even if the
original is deleted. Set `status` to `actioned` or `dismissed` when done.

## Ride photos

On a project that already exists, run `supabase/migrations/009_ride_photo.sql` in the SQL Editor. Hosts can add a photo to a ride; it is kept in the `ride-photos` bucket.
The `evidence` of a reported ride holds the photo's file name (`photo_path`), but the file itself is gone once the host changes or removes the photo.

## RideSplit

On a project that already exists, run `supabase/migrations/006_ridesplit.sql` in the SQL Editor. Nothing else to set up.

## Trip planner

On a project that already exists, run `supabase/migrations/007_trip_planner.sql` and then `008_plan_preview.sql` in the SQL Editor. Give the OpenRouter key a monthly limit.

The app sends the host's message to the backend (`backend/app/planner`), which takes a credit, asks the AI once, and then checks the
answer without AI: it finds every halt on the map (`app/tools/places.py`), measures the roads (`app/tools/roads.py`) and works out the
times. A plan with days that are too long, halts far off the way or no fuel goes back to the AI, at most twice.

- Limits: 20 credits per rider per month (India time), $0.10 a day for the whole app (`AI_DAILY_USD`), and the limit on the OpenRouter key.
- What it costs: `select date(created_at), count(*), sum(usd) from ai_usage group by 1 order by 1 desc;`
- Place names come from `backend/app/data/landmarks.tsv.gz`, made by `backend/scripts/make_landmarks.py` from
  © OpenStreetMap contributors (ODbL) and GeoNames (CC BY 4.0), and from Open-Meteo (CC BY 4.0).

### Put the backend online (Render, free)

On this PC the planner only works at home, while the backend runs. To use it anywhere:

1. Push the project to GitHub, then on render.com: New -> Web Service -> pick the repository.
2. Root Directory `backend`, Build Command `pip install -r requirements.txt`,
   Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check Path `/health`, Instance Type Free.
3. Environment: `PYTHON_VERSION` = `3.12.10`, and `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `OPENROUTER_API_KEY` from `backend/.env`.
4. Put the address Render gives you in `mobile/.env` as `EXPO_PUBLIC_API_URL` and restart Expo with `npx expo start -c`.

The free server sleeps after 15 minutes. The app wakes it when the planner opens, which takes up to a minute.

## Checks

```powershell
cd mobile;  npm run typecheck; npm run lint; npx expo-doctor
cd backend; .venv\Scripts\python -m pytest; .venv\Scripts\python -m ruff check .
```
