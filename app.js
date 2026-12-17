const $ = (selector) => document.querySelector(selector);
const searchForm = $("#search-form");
const searchInput = $("#city");
const suggestions = $("#suggestions");
const statusLine = $("#status");
const results = $("#results");
let selectedPlace = null;
let searchTimer = null;
let searchSequence = 0;
let weatherCache = null;
let useFahrenheit = false;
const quickPlaces = [
  "Amsterdam",
  "Auckland",
  "Bangkok",
  "Bengaluru",
  "Berlin",
  "Boston",
  "Cape Town",
  "Cairo",
  "Chennai",
  "Chicago",
  "Delhi",
  "Dubai",
  "Dublin",
  "Edinburgh",
  "Eindhoven",
  "Florence",
  "Frankfurt",
  "Geneva",
  "Glasgow",
  "Hyderabad",
  "Istanbul",
  "Jakarta",
  "Jaipur",
  "Kolkata",
  "Kyoto",
  "London",
  "Los Angeles",
  "Lima",
  "Madrid",
  "Mumbai",
  "Nairobi",
  "Nagpur",
  "Nashville",
  "New Delhi",
  "New York",
  "Noida",
  "Oslo",
  "Paris",
  "Prague",
  "Quito",
  "Rome",
  "San Francisco",
  "Singapore",
  "Sydney",
  "Seoul",
  "Taipei",
  "Tokyo",
  "Toronto",
  "Ulaanbaatar",
  "Vienna",
  "Wellington",
  "Xi'an",
  "Yokohama",
  "Zurich",
];

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function setStatus(message, error = false) {
  statusLine.textContent = message;
  statusLine.classList.toggle("error", error);
  statusLine.hidden = false;
}
function locName(place) {
  return [place.name, place.admin1, place.country]
    .filter(
      (v) => v && !["null", "undefined"].includes(String(v).toLowerCase()),
    )
    .join(", ");
}
let selectedProfile = "general";
function profile() {
  return selectedProfile;
}
function temp(value) {
  if (value == null) return "—";
  return `${Math.round(useFahrenheit ? (value * 9) / 5 + 32 : value)}°`;
}
function hourLabel(stamp) {
  return stamp.slice(11, 16);
}

function choosePlace(place) {
  selectedPlace = place;
  searchInput.value = locName(place);
  suggestions.hidden = true;
  setStatus(
    `Selected ${locName(place)}. Click Find my air to load its outlook.`,
  );
}

async function findPlaces(query) {
  const seq = ++searchSequence;
  if (!query.trim()) {
    suggestions.hidden = true;
    return;
  }
  if (query.trim().length === 1) {
    const matches = quickPlaces
      .filter((name) =>
        name.toLocaleLowerCase().startsWith(query.trim().toLocaleLowerCase()),
      )
      .slice(0, 7);
    if (!matches.length) {
      suggestions.hidden = true;
      return;
    }
    suggestions.innerHTML =
      `<div class="suggestion-caption">POPULAR PLACES STARTING WITH ${esc(query.trim().toUpperCase())}</div>` +
      matches
        .map(
          (name) =>
            `<button type="button" class="suggestion quick-suggestion">${esc(name)}</button>`,
        )
        .join("");
    suggestions.hidden = false;
    suggestions.querySelectorAll(".quick-suggestion").forEach((button, i) =>
      button.addEventListener("click", () => {
        searchInput.value = matches[i];
        selectedPlace = null;
        findPlaces(matches[i]);
      }),
    );
    return;
  }
  try {
    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query.trim())}`,
    );
    const payload = await response.json();
    if (seq !== searchSequence) return;
    if (!response.ok)
      throw new Error(payload.error || "Location lookup failed.");
    const places = payload.places || [];
    if (!places.length) {
      suggestions.hidden = true;
      return;
    }
    suggestions.innerHTML = places
      .map(
        (place, i) =>
          `<button type="button" class="suggestion" role="option" data-index="${i}">${esc(place.name)} <small>${esc([place.admin1, place.country].filter(Boolean).join(", "))}</small></button>`,
      )
      .join("");
    suggestions.hidden = false;
    suggestions
      .querySelectorAll(".suggestion")
      .forEach((button, i) =>
        button.addEventListener("click", () => choosePlace(places[i])),
      );
  } catch (error) {
    if (seq === searchSequence && !results.hidden)
      setStatus(error.message, true);
  }
}

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const q = searchInput.value.trim();
  if (!q) return;
  suggestions.hidden = true;
  if (selectedPlace && searchInput.value === locName(selectedPlace))
    return loadPlace(selectedPlace);
  searchForm.classList.add("loading");
  setStatus("Looking up places…");
  try {
    const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const payload = await response.json();
    if (!response.ok)
      throw new Error(payload.error || "Location lookup failed.");
    if (!payload.places?.length)
      throw new Error(
        "No matching places found. Try another spelling or search with coordinates.",
      );
    if (payload.places.length === 1) return await loadPlace(payload.places[0]);
    suggestions.innerHTML = payload.places
      .map(
        (place, i) =>
          `<button type="button" class="suggestion" role="option">${esc(place.name)} <small>${esc([place.admin1, place.country].filter(Boolean).join(", "))}</small></button>`,
      )
      .join("");
    suggestions.hidden = false;
    suggestions
      .querySelectorAll(".suggestion")
      .forEach((button, i) =>
        button.addEventListener("click", () => choosePlace(payload.places[i])),
      );
    setStatus("Choose the matching place from the list.");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    searchForm.classList.remove("loading");
  }
});

searchInput.addEventListener("input", () => {
  selectedPlace = null;
  clearTimeout(searchTimer);
  const query = searchInput.value.trim();
  if (!query) {
    suggestions.hidden = true;
    return;
  }
  searchTimer = setTimeout(() => findPlaces(query), 280);
});
document.addEventListener("click", (event) => {
  if (
    !event.target.closest(".search-wrap") &&
    !event.target.closest(".suggestions")
  )
    suggestions.hidden = true;
});

async function loadPlace(place) {
  selectedPlace = place;
  suggestions.hidden = true;
  if (
    place.latitude != null &&
    place.name !== "Your current location" &&
    place.name !== "Coordinates"
  )
    searchInput.value = locName(place);
  searchForm.classList.add("loading");
  const label =
    locName(place) ||
    `${Number(place.latitude).toFixed(3)}, ${Number(place.longitude).toFixed(3)}`;
  setStatus(`Loading air and weather for ${label}…`);
  const params = new URLSearchParams({ ...place, profile: profile() });
  try {
    const response = await fetch(`/api/air?${params}`);
    const payload = await response.json();
    if (!response.ok)
      throw new Error(payload.error || "Air quality lookup failed.");
    renderReport(payload);
    results.hidden = false;
    if (weatherCache) drawTemperatureChart(weatherCache.daily || []);
    statusLine.hidden = true;
    results.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    searchForm.classList.remove("loading");
  }
}

function renderReport(report) {
  $("#location-name").textContent = report.location;
  $("#updated").textContent =
    `Air model time: ${report.observed_at.replace("T", " ")} · ${report.timezone}`;
  renderAQI(report);
  $("#guidance").innerHTML = report.guidance
    .map((tip) => `<li>${esc(tip)}</li>`)
    .join("");
  const win = report.cleaner_window;
  $("#window-content").innerHTML = win
    ? `<span class="window-time">${esc(hourLabel(win.time))}</span><span class="window-detail">Lowest forecast AQI in the next 12 hours<br>AQI ${win.aqi} · local time</span>`
    : '<span class="window-none">No hourly outlook is available for a cleaner-time estimate.</span>';
  const units = report.units || {};
  $("#pollutants").innerHTML = Object.entries(report.pollutants)
    .map(([name, value]) => {
      const unit =
        name === "CO"
          ? units.carbon_monoxide || "μg/m³"
          : name === "Ozone"
            ? units.ozone || "μg/m³"
            : name === "NO₂"
              ? units.nitrogen_dioxide || "μg/m³"
              : name === "SO₂"
                ? units.sulphur_dioxide || "μg/m³"
                : name === "PM10"
                  ? units.pm10 || "μg/m³"
                  : units.pm2_5 || "μg/m³";
      return `<div class="pollutant"><strong>${value == null ? "—" : Number(value).toFixed(1)}</strong><span>${esc(name)} · ${esc(unit)}</span></div>`;
    })
    .join("");
  renderAirChart(report.hourly || []);
  const alertCard = $("#alerts-card");
  const alerts = report.alerts || [];
  alertCard.hidden = alerts.length === 0;
  if (alerts.length) {
    const alert = alerts[0];
    $("#alert-title").textContent = alert.title || "Weather warning";
    $("#alert-message").textContent =
      alert.message || "Check the official source for local advice.";
    $("#alert-source").href = alert.url || report.weather_source;
    $("#alert-source").textContent = `${alert.source || "Official warning"} ↗`;
  }
  $("#data-footnote").textContent =
    `${report.notice} Source: ${report.source}. Forecast and current estimates can differ from official monitoring stations.`;
  document.querySelectorAll(".weather-official-link").forEach((link) => {
    link.href = report.weather_source || "https://worldweather.wmo.int/";
  });
  if (report.weather) renderWeather(report.weather);
  else
    $("#weather-condition").textContent =
      report.weather_error || "Weather details unavailable";
}

function renderAQI(report) {
  $("#aqi-card").style.setProperty("--aqi-color", report.category.color);
  $("#aqi").textContent = report.aqi;
  $("#category").textContent = report.category.label;
  $("#aqi-advice").textContent = report.category.advice;
  $("#aqi-marker").style.left =
    `${Math.min(98, Math.max(1, (report.aqi / 500) * 100))}%`;
}

function renderAirChart(points) {
  const data = points.filter((point) => point.aqi !== null);
  if (!data.length) {
    $("#chart").textContent = "Hourly outlook not available.";
    return;
  }
  const w = 800,
    h = 98,
    pad = 8;
  const max = Math.max(100, ...data.map((point) => point.aqi));
  const coords = data.map((point, i) => ({
    x: pad + (i * (w - 2 * pad)) / Math.max(1, data.length - 1),
    y: h - pad - (point.aqi / max) * (h - 2 * pad),
  }));
  const line = coords
    .map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${coords.at(-1).x} ${h} L ${coords[0].x} ${h} Z`;
  const labels = [
    data[0],
    data[Math.floor(data.length / 3)],
    data[Math.floor((data.length * 2) / 3)],
    data.at(-1),
  ];
  $("#chart").innerHTML =
    `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Hourly US AQI forecast"><defs><linearGradient id="airfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#78ad8e" stop-opacity=".3"/><stop offset="1" stop-color="#78ad8e" stop-opacity=".02"/></linearGradient></defs><path d="${area}" fill="url(#airfill)"/><path d="${line}" fill="none" stroke="#548d72" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${coords.map((p, i) => (i % 4 === 0 ? `<circle cx="${p.x}" cy="${p.y}" r="3.3" fill="#fff" stroke="#548d72" stroke-width="2" vector-effect="non-scaling-stroke"><title>${esc(data[i].time)} · AQI ${data[i].aqi}</title></circle>` : "")).join("")}</svg><div class="chart-labels">${labels.map((p) => `<span>${esc(hourLabel(p.time))}</span>`).join("")}</div>`;
}

function conditionIcon(code, day = true) {
  let shape =
    '<circle cx="12" cy="12" r="4"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2m17 0h2M4.6 4.6 6 6m12 12 1.4 1.4m0-14.8L18 6m-12 12-1.4 1.4"/>';
  if ([1, 2, 3, 45, 48].includes(Number(code)))
    shape =
      '<path d="M6 17h11a4 4 0 0 0 .5-8A6 6 0 0 0 6 10a3.5 3.5 0 0 0 0 7Z"/>';
  if (
    [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(Number(code))
  )
    shape =
      '<path d="M6 13h11a4 4 0 0 0 .5-8A6 6 0 0 0 6 6a3.5 3.5 0 0 0 0 7Zm1 3-1 3m6-3-1 3m6-3-1 3"/>';
  if ([71, 73, 75, 77, 85, 86].includes(Number(code)))
    shape =
      '<path d="M6 13h11a4 4 0 0 0 .5-8A6 6 0 0 0 6 6a3.5 3.5 0 0 0 0 7Zm1 3v4m-2-2h4m5-2v4m-2-2h4"/>';
  if ([95, 96, 99].includes(Number(code)))
    shape =
      '<path d="M6 13h11a4 4 0 0 0 .5-8A6 6 0 0 0 6 6a3.5 3.5 0 0 0 0 7Zm6 1-3 5h3l-1 4 5-7h-3l1-2"/>';
  if (Number(code) === 0 && !day)
    shape = '<path d="M19 15.5A7 7 0 0 1 8.5 5 7.5 7.5 0 1 0 19 15.5Z"/>';
  return `<svg class="weather-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
}

function renderWeather(weather) {
  weatherCache = weather;
  const current = weather.current;
  document.body.dataset.weather = current.kind;
  const scene = $(".weather-bg");
  if (scene) {
    const code = Number(current.weather_code);
    const condition = [95, 96, 99].includes(code)
      ? "storm"
      : [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)
        ? "rain"
        : [71, 73, 75, 77, 85, 86].includes(code)
          ? "snow"
          : [45, 48].includes(code)
            ? "mist"
            : [1, 2, 3].includes(code)
              ? "clouds"
              : "clear";
    scene.dataset.condition = condition;
    scene.dataset.time = current.is_day ? "day" : "night";
  }
  $("#weather-condition").textContent = current.condition;
  $("#weather-glyph").innerHTML = conditionIcon(
    current.weather_code,
    current.is_day,
  );
  $("#current-temperature").textContent = temp(current.temperature);
  $("#feels-like").textContent = temp(current.feels_like);
  const today = weather.daily?.[0] || {};
  $("#today-high").textContent = temp(today.high);
  $("#today-low").textContent = temp(today.low);
  $("#sunrise").textContent = today.sunrise ? hourLabel(today.sunrise) : "—";
  $("#sunset").textContent = today.sunset ? hourLabel(today.sunset) : "—";
  const speedUnit = weather.units?.wind_speed_10m || "km/h";
  $("#wind").textContent =
    `${current.wind_speed ?? "—"} ${speedUnit} ${current.wind_direction || ""}`;
  $("#humidity").textContent = `${current.humidity ?? "—"}%`;
  renderHourly(weather.hourly || []);
  renderDaily(weather.daily || []);
}

function renderHourly(items) {
  $("#hourly-weather").innerHTML = items
    .slice(0, 24)
    .map(
      (item, i) =>
        `<div class="hour-item"><div class="hour-time">${i === 0 ? "Now" : esc(hourLabel(item.time))}</div><div class="hour-symbol">${conditionIcon(item.code, item.kind !== "night")}</div><div class="hour-temp">${temp(item.temperature)}</div><div class="hour-rain">${item.precipitation_probability == null ? "" : `${item.precipitation_probability}% rain`}</div></div>`,
    )
    .join("");
}

function dateLabel(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
  });
}
function renderDaily(days) {
  $("#daily-list").innerHTML = days
    .map(
      (day, i) =>
        `<div class="daily-row"><span class="daily-day">${i === 0 ? "Today" : esc(dateLabel(day.date))}</span><span class="daily-condition">${conditionIcon(day.code)} ${esc(day.condition)}</span><span class="daily-range">${temp(day.high)} <span style="color:#95a49c">/</span> ${temp(day.low)}</span><span class="daily-wind">${esc(day.wind_max)} km/h ${esc(day.wind_direction)}</span></div>`,
    )
    .join("");
  drawTemperatureChart(days);
}

function drawTemperatureChart(days) {
  const data = days.filter((d) => d.high != null && d.low != null);
  if (!data.length) {
    $("#temperature-chart").textContent =
      "Seven-day temperature data is not available.";
    return;
  }
  const w = Math.max(
      220,
      Math.floor($("#temperature-chart").clientWidth || 800),
    ),
    h = 144,
    padX = Math.min(24, w * 0.07),
    padY = 20;
  const min = Math.min(...data.map((d) => d.low)) - 2,
    max = Math.max(...data.map((d) => d.high)) + 2;
  const x = (i) => padX + (i * (w - 2 * padX)) / Math.max(1, data.length - 1);
  const y = (v) =>
    h - padY - ((v - min) / Math.max(1, max - min)) * (h - 2 * padY);
  const highPath = data
    .map((d, i) => `${i ? "L" : "M"} ${x(i)} ${y(d.high)}`)
    .join(" ");
  const lowPath = data
    .map((d, i) => `${i ? "L" : "M"} ${x(i)} ${y(d.low)}`)
    .join(" ");
  const rangePath = `${highPath} ${data
    .slice()
    .reverse()
    .map((d, ri) => `L ${x(data.length - 1 - ri)} ${y(d.low)}`)
    .join(" ")} Z`;
  const labels = data
    .map(
      (d, i) =>
        `<text x="${x(i)}" y="${h - 1}" text-anchor="middle" class="svg-label">${esc(i === 0 ? "Today" : dateLabel(d.date))}</text>`,
    )
    .join("");
  const tempSize = w < 330 ? 9 : w < 460 ? 10 : 12;
  const daySize = w < 330 ? 8 : 10;
  const points = data
    .map(
      (d, i) =>
        `<circle cx="${x(i)}" cy="${y(d.high)}" r="3" class="high-point"/><text x="${x(i)}" y="${y(d.high) - 8}" text-anchor="middle" class="temp-label" style="font-size:${tempSize}px">${temp(d.high)}</text><circle cx="${x(i)}" cy="${y(d.low)}" r="3" class="low-point"/><text x="${x(i)}" y="${y(d.low) + 14}" text-anchor="middle" class="temp-label low-text" style="font-size:${tempSize}px">${temp(d.low)}</text>`,
    )
    .join("");
  const icons = `<div class="day-icon-row">${data.map((day, i) => `<span style="left:${(x(i) / w) * 100}%">${conditionIcon(day.code)}</span>`).join("")}</div>`;
  $("#temperature-chart").innerHTML =
    `${icons}<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Seven-day forecast with weather icons and high and low temperatures"><path d="${rangePath}" class="range-fill"/><path d="${highPath}" class="high-line"/><path d="${lowPath}" class="low-line"/>${points}${labels.replaceAll('class="svg-label"', 'class="svg-label" style="font-size:' + daySize + 'px"')}</svg>`;
}

$("#refresh").addEventListener(
  "click",
  () => selectedPlace && loadPlace(selectedPlace),
);
const profileButton = $("#profile-button"),
  profileMenu = $("#profile-menu");
profileButton.addEventListener("click", () => {
  profileMenu.hidden = !profileMenu.hidden;
  profileButton.setAttribute("aria-expanded", String(!profileMenu.hidden));
});
profileMenu.querySelectorAll("[data-value]").forEach((item) =>
  item.addEventListener("click", () => {
    selectedProfile = item.dataset.value;
    profileButton.querySelector("span").textContent = item.textContent;
    profileMenu.hidden = true;
    profileButton.setAttribute("aria-expanded", "false");
    if (selectedPlace) loadPlace(selectedPlace);
  }),
);
document.addEventListener("click", (event) => {
  if (!event.target.closest(".profile-control")) {
    profileMenu.hidden = true;
    profileButton.setAttribute("aria-expanded", "false");
  }
});
$("#use-location").addEventListener("click", () => {
  if (!navigator.geolocation)
    return setStatus(
      "Location services are unavailable in this browser. Search for a city or enter coordinates instead.",
      true,
    );
  const button = $("#use-location");
  button.disabled = true;
  setStatus("Waiting for location permission…");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      $("#latitude").value = latitude.toFixed(5);
      $("#longitude").value = longitude.toFixed(5);
      const place = { name: "Your current location", latitude, longitude };
      loadPlace(place).finally(() => {
        button.disabled = false;
      });
    },
    (error) => {
      const message =
        error.code === 1
          ? "Location access was not granted. You can search for a city or enter coordinates."
          : "Could not determine your location. You can search for a city or enter coordinates.";
      setStatus(message, true);
      button.disabled = false;
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
  );
});

$("#coordinate-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const latitude = Number($("#latitude").value),
    longitude = Number($("#longitude").value);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  )
    return setStatus(
      "Enter a valid latitude (−90 to 90) and longitude (−180 to 180).",
      true,
    );
  searchInput.value = "";
  loadPlace({ name: "Coordinates", latitude, longitude });
});

$("#units-toggle").addEventListener("click", () => {
  useFahrenheit = !useFahrenheit;
  $("#unit-current").textContent = useFahrenheit ? "°F" : "°C";
  $("#unit-next").textContent = useFahrenheit ? "°C" : "°F";
  $("#units-toggle").classList.toggle("fahrenheit", useFahrenheit);
  $("#units-toggle").setAttribute(
    "aria-label",
    `Switch to ${useFahrenheit ? "Celsius" : "Fahrenheit"}`,
  );
  if (weatherCache) {
    renderWeather(weatherCache);
    renderDaily(weatherCache.daily || []);
  }
});
document.querySelectorAll(".segmented button").forEach((button) =>
  button.addEventListener("click", () => {
    const group = button.closest(".segmented");
    const active = group.querySelector(".active");
    const viewName =
      active === button
        ? button.dataset.view === "line"
          ? "list"
          : "line"
        : button.dataset.view;
    group
      .querySelectorAll("button")
      .forEach((item) =>
        item.classList.toggle("active", item.dataset.view === viewName),
      );
    group.dataset.active = viewName;
    const listView = viewName === "list";
    $("#daily-list").hidden = !listView;
    $("#temperature-chart").hidden = listView;
    const view = listView ? $("#daily-list") : $("#temperature-chart");
    view.classList.remove("view-enter");
    void view.offsetWidth;
    view.classList.add("view-enter");
    view.addEventListener(
      "animationend",
      () => view.classList.remove("view-enter"),
      { once: true },
    );
  }),
);

let chartResizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(chartResizeTimer);
  chartResizeTimer = setTimeout(() => {
    if (weatherCache) drawTemperatureChart(weatherCache.daily || []);
  }, 120);
});

const themeToggle = $("#theme-toggle");
function setTheme(theme) {
  document.body.dataset.theme = theme;
  themeToggle.textContent = theme === "dark" ? "☼" : "☾";
  themeToggle.setAttribute(
    "aria-label",
    `Switch to ${theme === "dark" ? "light" : "dark"} theme`,
  );
  try {
    localStorage.setItem("airkind-theme", theme);
  } catch (_) {}
}
let savedTheme = "light";
try {
  savedTheme = localStorage.getItem("airkind-theme") || "light";
} catch (_) {}
setTheme(savedTheme);
themeToggle.addEventListener("click", () => {
  document.body.classList.remove("theme-fade");
  void document.body.offsetWidth;
  setTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
  document.body.classList.add("theme-fade");
  setTimeout(() => document.body.classList.remove("theme-fade"), 1000);
});

fetch("/api/health")
  .then((r) => r.json())
  .then((data) => {
    if (data.status !== "ok")
      setStatus("Python service is not responding.", true);
  })
  .catch(() =>
    setStatus(
      "Python service is not responding. Start the app with: python app.py",
      true,
    ),
  );
