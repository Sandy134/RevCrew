# RevCrew

One-stop bikers app: ride rooms, expense splitting, AI itineraries, live group GPS and a gear marketplace.

| Folder | What |
| --- | --- |
| `mobile/` | Expo (TypeScript) app: Expo Router + NativeWind |
| `backend/` | FastAPI service: push alerts and AI itineraries |
| `supabase/` | `schema.sql`: tables, PostGIS functions, RLS, storage buckets. `migrations/`: changes to run on a project that already exists |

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

## Checks

```powershell
cd mobile;  npm run typecheck; npm run lint; npx expo-doctor
cd backend; .venv\Scripts\python -m pytest; .venv\Scripts\python -m ruff check .
```
