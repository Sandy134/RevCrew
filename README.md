# RevCrew

One-stop bikers app: ride rooms, expense splitting, AI itineraries, live group GPS and a gear marketplace.

| Folder | What |
| --- | --- |
| `mobile/` | Expo (TypeScript) app: Expo Router + NativeWind |
| `backend/` | FastAPI service: push alerts and AI itineraries |
| `supabase/` | `schema.sql`: tables, PostGIS functions, RLS, storage buckets |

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

## Checks

```powershell
cd mobile;  npm run typecheck; npm run lint; npx expo-doctor
cd backend; .venv\Scripts\python -m pytest; .venv\Scripts\python -m ruff check .
```
