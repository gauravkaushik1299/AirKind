"""Local air quality and outdoor activity planner.

Uses Open-Meteo's free, keyless geocoding and air-quality endpoints. This is a
planning aid; it is not a medical device or a substitute for official local data.
"""
from __future__ import annotations

import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError, HTTPError
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
HOST, PORT = "127.0.0.1", int(os.environ.get("PORT", "8765"))
CACHE: dict[str, tuple[float, object]] = {}
CACHE_LOCK = threading.Lock()
CACHE_TTL = 15 * 60


def fetch_json(url: str, *, timeout: float = 8, headers: dict | None = None) -> dict:
    with CACHE_LOCK:
        cached = CACHE.get(url)
        if cached and cached[0] > time.time():
            return cached[1]  # type: ignore[return-value]
    request_headers = {"User-Agent": "AirKind/1.0 (local air and weather planner)"}
    request_headers.update(headers or {})
    req = Request(url, headers=request_headers)
    with urlopen(req, timeout=timeout) as response:
        payload = json.loads(response.read().decode("utf-8"))
    with CACHE_LOCK:
        CACHE[url] = (time.time() + CACHE_TTL, payload)
    return payload


def category(aqi: int) -> dict:
    bands = [
        (50, "Good", "#22a06b", "Air quality is satisfactory for most people."),
        (100, "Moderate", "#d69e16", "Sensitive people may want to reduce prolonged, strenuous outdoor activity if symptoms occur."),
        (150, "Unhealthy for sensitive groups", "#e87828", "Sensitive groups should consider reducing prolonged or strenuous outdoor activity."),
        (200, "Unhealthy", "#d84c4c", "Consider limiting prolonged or strenuous outdoor activity."),
        (300, "Very unhealthy", "#8b5cc7", "Avoid prolonged outdoor exertion and follow local health guidance."),
        (500, "Hazardous", "#7c334f", "Avoid outdoor exertion and follow official local health instructions."),
    ]
    for ceiling, label, color, advice in bands:
        if aqi <= ceiling:
            return {"label": label, "color": color, "advice": advice}
    return {"label": "Beyond index range", "color": "#532843", "advice": "Avoid outdoor exertion and follow official local health instructions."}


def aqi_advice(aqi: int, profile: str) -> list[str]:
    result = category(aqi)
    tips = [result["advice"]]
    if profile != "general":
        if aqi > 50:
            tips.append("Because you selected a more sensitive profile, consider moving strenuous activity indoors or choosing a cleaner time.")
        else:
            tips.append("Keep your usual health plan available and pay attention to symptoms during outdoor activity.")
    else:
        tips.append("If you notice symptoms, take a break indoors and check your local official air-quality service.")
    tips.append("Follow advice from your clinician for personal medical decisions.")
    return tips


def weather_kind(code: int, is_day: bool = True) -> tuple[str, str]:
    if code == 0:
        return ("Clear", "clear" if is_day else "night")
    if code in {1, 2}:
        return ("Mostly clear" if code == 1 else "Partly cloudy", "clouds")
    if code == 3:
        return ("Overcast", "clouds")
    if code in {45, 48}:
        return ("Foggy", "fog")
    if code in {51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82}:
        return ("Rain showers" if code >= 80 else "Rain", "rain")
    if code in {71, 73, 75, 77, 85, 86}:
        return ("Snow", "snow")
    if code in {95, 96, 99}:
        return ("Thunderstorm", "storm")
    return ("Variable conditions", "clouds")


def compass(degrees: float | None) -> str:
    if degrees is None:
        return "—"
    directions = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")
    return directions[round(float(degrees) / 45) % 8]


def weather_report(lat: float, lon: float) -> dict:
    url = ("https://api.open-meteo.com/v1/forecast?"
           f"latitude={lat}&longitude={lon}"
           "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m"
           "&hourly=temperature_2m,weather_code,precipitation_probability,is_day"
           "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,wind_speed_10m_max,wind_direction_10m_dominant"
           "&forecast_days=7&timezone=auto")
    data = fetch_json(url)
    current = data.get("current", {})
    current_code = int(current.get("weather_code", 0))
    is_day = bool(current.get("is_day", 1))
    hourly = data.get("hourly", {})
    daily = data.get("daily", {})
    h_times = hourly.get("time", [])
    h_values = [hourly.get(key, []) for key in ("temperature_2m", "weather_code", "precipitation_probability", "is_day")]
    current_time = current.get("time", "")
    hours = []
    for row in zip(h_times, *h_values):
        stamp, temp, code, rain_chance, daylight = row
        if stamp >= current_time and temp is not None:
            desc, kind = weather_kind(int(code or 0), bool(daylight))
            hours.append({"time": stamp, "temperature": round(float(temp)), "code": int(code or 0), "condition": desc, "kind": kind, "precipitation_probability": rain_chance})
        if len(hours) == 24:
            break
    days = []
    fields = ("weather_code", "temperature_2m_max", "temperature_2m_min", "sunrise", "sunset", "wind_speed_10m_max", "wind_direction_10m_dominant")
    for row in zip(daily.get("time", []), *(daily.get(key, []) for key in fields)):
        day, code, high, low, sunrise, sunset, wind, direction = row
        desc, kind = weather_kind(int(code or 0))
        days.append({"date": day, "code": int(code or 0), "condition": desc, "kind": kind,
                     "high": round(float(high)) if high is not None else None,
                     "low": round(float(low)) if low is not None else None,
                     "sunrise": sunrise, "sunset": sunset,
                     "wind_max": round(float(wind)) if wind is not None else None,
                     "wind_direction": compass(direction)})
    return {
        "observed_at": current.get("time"), "timezone": data.get("timezone", "Local time"),
        "current": {"temperature": current.get("temperature_2m"), "feels_like": current.get("apparent_temperature"),
                    "humidity": current.get("relative_humidity_2m"), "precipitation": current.get("precipitation"),
                    "wind_speed": current.get("wind_speed_10m"), "wind_direction": compass(current.get("wind_direction_10m")),
                    "weather_code": current_code, "is_day": is_day,
                    "condition": weather_kind(current_code, is_day)[0], "kind": weather_kind(current_code, is_day)[1]},
        "hourly": hours, "daily": days, "units": data.get("current_units", {}),
    }


def official_weather_link(country: str, lat: float, lon: float) -> str:
    code = country.strip().lower()
    if code in {"india", "in"}:
        return "https://mausam.imd.gov.in/"
    if code in {"united states", "united states of america", "us", "usa"}:
        return f"https://forecast.weather.gov/MapClick.php?lat={lat:.4f}&lon={lon:.4f}"
    if code in {"united kingdom", "uk", "gb"}:
        return "https://www.metoffice.gov.uk/weather/forecast/"
    return "https://worldweather.wmo.int/"


def local_alerts(place: dict, lat: float, lon: float) -> list[dict]:
    country = str(place.get("country", "")).lower()
    try:
        if country in {"united states", "united states of america", "us", "usa"}:
            url = f"https://api.weather.gov/alerts/active?point={lat:.4f},{lon:.4f}"
            payload = fetch_json(url, timeout=5, headers={"Accept": "application/geo+json"})
            alerts = []
            for feature in payload.get("features", [])[:4]:
                item = feature.get("properties", {})
                alerts.append({"title": item.get("headline") or item.get("event") or "Weather warning",
                               "message": item.get("instruction") or item.get("description") or item.get("event", "Check the official alert."),
                               "source": "National Weather Service", "url": item.get("uri") or "https://www.weather.gov/alerts"})
            return alerts
        if country in {"india", "in"}:
            # IMD's public district warning feed is best-effort; the card stays hidden if the feed is unavailable.
            payload = fetch_json("https://api.imd.gov.in/api/v1/districtwarning", timeout=5, headers={"Accept": "application/json"})
            rows = payload if isinstance(payload, list) else payload.get("data", payload.get("warnings", []))
            names = {str(place.get(key, "")).strip().lower() for key in ("name", "admin1")}
            names = {name for name in names if name}
            matches = [row for row in rows if str(row.get("District", "")).strip().lower() in names]
            alerts = []
            for row in matches[:2]:
                for day in range(1, 6):
                    value = str(row.get(f"Day_{day}", "")).strip()
                    codes = [code.strip() for code in value.split(",") if code.strip() and code.strip() not in {"1", "0", "None"}]
                    if codes:
                        alerts.append({"title": f"IMD district warning · {row.get('District', place.get('name', 'local area'))}",
                                       "message": f"A weather warning is listed for forecast day {day}. Check the official IMD bulletin for warning type and latest advice.",
                                       "source": "India Meteorological Department", "url": "https://mausam.imd.gov.in/"})
                        break
            return alerts
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError, AttributeError, TypeError):
        return []
    return []


def air_report(place: dict, profile: str) -> dict:
    lat, lon = float(place["latitude"]), float(place["longitude"])
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Coordinates are outside the valid range.")
    variables = "us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide"
    hourly = "us_aqi,pm2_5,ozone"
    url = ("https://air-quality-api.open-meteo.com/v1/air-quality?"
           f"latitude={lat}&longitude={lon}&current={variables}&hourly={hourly}"
           "&forecast_days=2&timezone=auto")
    with ThreadPoolExecutor(max_workers=3) as executor:
        air_future = executor.submit(fetch_json, url)
        weather_future = executor.submit(weather_report, lat, lon)
        alert_future = executor.submit(local_alerts, place, lat, lon)
        data = air_future.result()
    current = data.get("current", {})
    if current.get("us_aqi") is None:
        raise ValueError("The air-quality service did not return a current US AQI for this location.")
    aqi = int(round(current["us_aqi"]))
    times = data.get("hourly", {}).get("time", [])
    aqis = data.get("hourly", {}).get("us_aqi", [])
    now = current.get("time", "")
    future = [(t, int(round(v))) for t, v in zip(times, aqis) if v is not None and t >= now]
    # Give an early estimate of a cleaner window using hourly model output.
    window = min(future[:12], key=lambda item: item[1]) if future else None
    series = [{"time": t, "aqi": round(v) if v is not None else None}
              for t, v in zip(times, aqis) if t >= now][:24]
    loc = ", ".join(x for x in [place.get("name"), place.get("admin1"), place.get("country")] if x and str(x).lower() not in {"none", "null", "undefined"})
    country = str(place.get("country", ""))
    weather = None
    weather_error = None
    try:
        weather = weather_future.result()
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
        weather_error = f"Weather details are temporarily unavailable: {exc}"
    try:
        alerts = alert_future.result()
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError):
        alerts = []
    return {
        "location": loc, "latitude": lat, "longitude": lon,
        "timezone": data.get("timezone", "Local time"), "observed_at": now,
        "aqi": aqi, "category": category(aqi), "guidance": aqi_advice(aqi, profile),
        "cleaner_window": ({"time": window[0], "aqi": window[1]} if window else None),
        "hourly": series,
        "pollutants": {
            "PM2.5": current.get("pm2_5"), "PM10": current.get("pm10"),
            "Ozone": current.get("ozone"), "NO₂": current.get("nitrogen_dioxide"),
            "SO₂": current.get("sulphur_dioxide"), "CO": current.get("carbon_monoxide"),
        },
        "units": data.get("current_units", {}),
        "weather": weather, "weather_error": weather_error,
        "alerts": alerts,
        "weather_source": official_weather_link(country, lat, lon),
        "source": "Open-Meteo Air Quality API · CAMS model data",
        "notice": "Modelled outdoor air-quality estimate, not a nearby sensor reading or medical advice.",
    }


def api_response(path: str, params: dict[str, list[str]]) -> tuple[dict, int]:
    """Shared API routing for the local server and Vercel Python functions."""
    if path == "/api/health":
        return {"status": "ok", "service": "AirKind"}, 200
    if path == "/api/search":
        query = params.get("q", [""])[0].strip()
        if len(query) < 1:
            return {"error": "Enter a city or town."}, 400
        if len(query) > 100:
            return {"error": "Location searches must be 100 characters or fewer."}, 400
        try:
            result = fetch_json("https://geocoding-api.open-meteo.com/v1/search?name=" + quote(query) + "&count=6&language=en&format=json")
            places = [{key: row.get(key) for key in ("id", "name", "admin1", "country", "latitude", "longitude", "timezone")} for row in result.get("results", [])]
            return {"places": places}, 200
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            return {"error": f"Location lookup failed: {exc}"}, 502
    if path == "/api/air":
        try:
            place = {key: params[key][0] for key in ("name", "admin1", "country", "latitude", "longitude") if params.get(key)}
            if not all(key in place for key in ("latitude", "longitude", "name")):
                return {"error": "Choose a location from the search results."}, 400
            profile = params.get("profile", ["general"])[0]
            if profile not in {"general", "asthma", "heart_lung", "child_older", "pregnancy"}:
                profile = "general"
            return air_report(place, profile), 200
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError, KeyError, OSError) as exc:
            return {"error": f"Could not load air quality: {exc}"}, 502
    return {"error": "API route not found."}, 404


class Handler(BaseHTTPRequestHandler):
    server_version = "AirKind/1.0"

    def log_message(self, fmt, *args):
        # Never print location query parameters (including precise coordinates).
        request_line = args[0] if args else ""
        safe_path = urlparse(request_line.split(" ")[1]).path if " " in request_line else "/"
        print(f"[{self.log_date_time_string()}] {safe_path}")

    def send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        if parsed.path.startswith("/api/"):
            payload, status = api_response(parsed.path, params)
            return self.send_json(payload, status)
        path = "/index.html" if parsed.path == "/" else parsed.path
        target = (ROOT / path.lstrip("/")).resolve()
        if ROOT.resolve() not in target.parents or not target.is_file():
            return self.send_error(404)
        content_type = "text/html; charset=utf-8" if target.suffix == ".html" else "text/css; charset=utf-8" if target.suffix == ".css" else "application/javascript; charset=utf-8" if target.suffix == ".js" else "application/octet-stream"
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print(f"AirKind running locally at http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
