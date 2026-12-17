# AirKind — Local Air & Weather Planner

AirKind is a Python-backed, full-stack local air-quality and weather planner. Its static responsive frontend searches locations and presents model-based air and weather conditions. Python handles geocoding, provider requests, caching, AQI interpretation, forecast shaping, and best-effort official weather alerts.

**Live app:** [airkind-swart.vercel.app](https://airkind-swart.vercel.app/)

## Features

- Search cities and towns with selectable location suggestions, or use browser location permission and latitude/longitude.
- Select a location first, then press **Find my air** to request its outlook.
- Current conditions, feels-like temperature, daily highs and lows, sunrise/sunset, wind, humidity, a 24-hour forecast, and a seven-day temperature chart/list.
- Celsius/Fahrenheit display, light/dark themes, and weather-driven animated backgrounds that respect reduced-motion preferences.
- Modelled U.S. AQI, pollutant estimates, an hourly AQI outlook, an estimated lower-AQI time, and general activity guidance.
- A warning card when supported official warning feeds return a matching active/local warning. Coverage varies by country; check local authorities for authoritative alerts.

## Technology

- **Frontend:** semantic HTML, CSS, and browser JavaScript; no framework or npm build is required.
- **Backend:** Python 3.12 standard library; no third-party Python packages are required.
- **Data:** [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api), [weather](https://open-meteo.com/en/docs), and [air-quality](https://open-meteo.com/en/docs/air-quality-api) APIs. U.S. alerts use the [National Weather Service alerts API](https://www.weather.gov/documentation/services-web-alerts); India warning lookup uses the [IMD API](https://api.imd.gov.in/public/api_reference.html). Availability and terms vary by provider and use.
- No dataset, database, account, API key, or user profile storage is required.

## Run locally

From this project directory:

```powershell
python app.py
```

Open <http://127.0.0.1:8765>. Stop the server with `Ctrl+C`. Live lookups require an internet connection.

## Deploy to Vercel

The root HTML, CSS, and JavaScript are static assets. The `api/` directory contains Vercel Python Functions for `/api/health`, `/api/search`, and `/api/air`; they share the same business logic as the local Python server through `app.py`.

1. Push this project directory to a Git provider such as GitHub. The repository root should contain `vercel.json`, `index.html`, and `api/`.
2. Import that repository into Vercel. If the repository contains an outer folder, set Vercel's Root Directory to the subfolder containing those files.
3. Select **Other** as the framework preset. No build command, output directory, environment variables, or dependency installation is needed.
4. Deploy. Vercel’s Python runtime is currently documented as Beta; check its current [Python runtime guidance](https://vercel.com/docs/functions/runtimes/python) if runtime behavior or support changes.

`vercel.json` sets a 30-second function maximum and basic browser security headers. The weather and air API calls run concurrently; provider response caching is in-memory and best-effort per Python process instance, not persistent storage. The app does not retain searched locations. Application logs omit query strings.

For local Vercel emulation, install the Vercel CLI and run `vercel dev` from this directory. The simple `python app.py` server is also available for frontend and API development without the CLI.

## Python backend map

- `app.py` — provider HTTP client, short-lived cache, geocoding/weather/AQI transforms, alert lookups, shared API routing, and local development server.
- `vercel_adapter.py` — adapts shared API responses to Vercel’s Python request handler.
- `api/health.py`, `api/search.py`, `api/air.py` — deployable function entry points.
- `index.html`, `styles.css`, `app.js` — client interface, responsive layouts, forecast visualization, and interaction logic.
- `vercel.json`, `.python-version`, `.gitignore` — deployment/runtime configuration and local-file exclusions.

## Data, privacy, and health limits

Location search goes to Open-Meteo Geocoding. When **Find my air** is pressed, the selected coordinates are sent by the Python backend to the forecast providers. Browser location is only requested after the user presses **Use my location**. The selected guidance preference is request-scoped, while the theme preference is stored in browser local storage. The app has no account or persistent location storage.

AirKind displays model estimates, not sensor measurements. AQI category bands follow the U.S. AQI convention and can differ from local national indices. Official weather-alert integrations are limited and can fail or omit an alert; this app is not an emergency-alert service or medical device. Follow local authority and clinician guidance.
