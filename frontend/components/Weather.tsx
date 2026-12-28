import { useState, useRef } from "react";
import { MapPin, RefreshCw, Search, ArrowUpRight } from "lucide-react";
import { api, type Ctx, type Point, type Weather, error } from "@/lib/core";
import { Button } from "./ui/button";
import { Empty } from "./Journal";

type Place = { name: string; pin: Point; placeId?: string };

function mapsLink(place: Place) {
  const [lon, lat] = place.pin;
  const params = new URLSearchParams({ api: "1", query: lat + "," + lon });
  if (place.placeId) params.set("query_place_id", place.placeId);
  return "https://www.google.com/maps/search/?" + params;
}

export function Forecast({ c }: { c: Ctx }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [chosen, setChosen] = useState<Place>();
  const [data, setData] = useState<Weather>();
  const [loadError, setLoadError] = useState("");
  const request = useRef(0);
  const google = c.config.geocoding;
  const match = query
    .trim()
    .match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))$/);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setResults([]);
    setSearchError("");
    try {
      const places = await api<Place[]>("weather/locations", {
        query: query.trim(),
      });
      setResults(places);
      if (!places.length)
        setSearchError(
          "No matches. Try a district or enter latitude, longitude.",
        );
    } catch (err) {
      setSearchError(error(err));
    } finally {
      setSearching(false);
    }
  }

  async function select(place?: Place) {
    const seq = ++request.current;
    setChosen(place);
    setLoadError("");
    setSearchError("");
    setData(undefined);
    setResults([]);
    if (!place) {
      setQuery("");
      return;
    }
    try {
      const forecast = await api<Weather>("weather/forecast", {
        pin: place.pin,
      });
      if (seq === request.current) setData(forecast);
    } catch (err) {
      if (seq === request.current) setLoadError(error(err));
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div className="between wrap">
          <h2>Check another location</h2>
          {chosen && (
            <button
              className="link"
              disabled={searching}
              onClick={() => select()}
            >
              {c.point ? "Reset to farm" : "Clear location"}
            </button>
          )}
        </div>
        <form onSubmit={search} className="stack">
          <label>
            Village, PIN code or coordinates
            <input
              value={query}
              type="search"
              placeholder="Chennai or 13.0827, 80.2707"
              disabled={searching}
              required
              minLength={2}
              maxLength={160}
              autoComplete="off"
              onChange={(e) => {
                setQuery(e.target.value);
                setResults([]);
                setSearchError("");
              }}
            />
          </label>
          <div className="row wrap">
            <Button disabled={searching || c.offline}>
              <Search size={17} />
              {searching
                ? "Searching…"
                : google
                  ? "Search Google Maps"
                  : "Search"}
            </Button>
            {match && (
              <Button
                type="button"
                variant="secondary"
                disabled={searching || c.offline}
                onClick={() =>
                  select({
                    name: query.trim(),
                    pin: [Number(match[2]), Number(match[1])],
                  })
                }
              >
                Use coordinates directly
              </Button>
            )}
          </div>
        </form>
        {searchError && <p role="alert">{searchError}</p>}
        {!!results.length && (
          <div className="stack" aria-label="Locations">
            {results.map((place, index) => (
              <button
                className="result"
                key={place.placeId || index}
                onClick={() => select(place)}
              >
                {place.name}
              </button>
            ))}
          </div>
        )}
        <div>
          <small>
            {google ? (
              <span
                style={{
                  fontFamily: "Arial, sans-serif",
                  fontSize: 14,
                  fontWeight: 500,
                  whiteSpace: "nowrap",
                }}
              >
                Google Maps
              </span>
            ) : (
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                © OpenStreetMap contributors
              </a>
            )}{" "}
            · Searches stay separate from your farm records.{" "}
            <a
              className="link"
              target="_blank"
              rel="noreferrer"
              href="/location-privacy.html"
            >
              Terms and privacy
            </a>
          </small>
        </div>
        {chosen && (
          <div className="between wrap line">
            <b>
              <MapPin size={16} style={{ display: "inline" }} /> {chosen.name}
            </b>
            {chosen.placeId && (
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href={mapsLink(chosen)}
              >
                Open in Google Maps <ArrowUpRight size={16} />
              </a>
            )}
          </div>
        )}
      </section>
      {chosen ? (
        <ForecastPanel
          w={data}
          location={chosen.name}
          failure={loadError}
          refresh={() => select(chosen)}
        />
      ) : c.point ? (
        <ForecastPanel
          w={c.weather}
          location={c.farm?.data.location || c.farm?.data.name || "Farm"}
          failure={c.weatherError}
          refresh={c.weatherReload}
        />
      ) : (
        <div className="card">
          <Empty
            title="No farm selected"
            detail="Search above or choose a farm to see its forecast."
            label="My farms"
            onClick={() => c.go("farms")}
          />
        </div>
      )}
    </div>
  );
}

function ForecastPanel({
  w,
  location,
  failure,
  refresh,
}: {
  w?: Weather;
  location: string;
  failure: string;
  refresh: () => void;
}) {
  if (!w)
    return (
      <div className="card stack" role="status">
        {failure || "Checking weather…"}
        {failure && <button onClick={refresh}>Retry</button>}
      </div>
    );
  const source = w.source || "Open-Meteo";
  const link =
    source === "Google Weather"
      ? "https://developers.google.com/maps/documentation/weather"
      : source === "WeatherAPI.com"
        ? "https://www.weatherapi.com/"
        : "https://open-meteo.com/";
  const x = w.current,
    d = w.daily,
    h = w.hourly;
  const rainProb = d.precipitation_probability_max[0] ?? 0,
    rainSum = d.precipitation_sum[0] ?? 0,
    tmax = d.temperature_2m_max[0] ?? x.temperature_2m,
    uvMax = d.uv_index_max[0];
  const tips: string[] = [];
  if (x.wind_speed_10m > 15)
    tips.push("Wind > 15 km/h: avoid foliar spraying to prevent drift.");
  else
    tips.push("Wind is calm enough for foliar spraying if leaves are dry.");
  if (rainProb >= 60 || rainSum >= 5)
    tips.push(
      "High rain chance today: delay irrigation and fertilizer/spray application.",
    );
  if (tmax >= 36 || (uvMax != null && uvMax >= 8))
    tips.push(
      "High daytime heat/UV: schedule transplanting and fieldwork for early morning or evening.",
    );
  return (
    <div className="stack">
      <section className="weatherTile big">
        <div className="between">
          <h2>{location}</h2>
          <button aria-label="Refresh" onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
        <strong>{x.temperature_2m}°C</strong>
        <p>
          {x.condition && <>{x.condition} · </>}Feels like{" "}
          {x.apparent_temperature}° · Humidity {x.relative_humidity_2m}% · Wind{" "}
          {x.wind_speed_10m} km/h · Rain {x.precipitation} mm
        </p>
        <small>
          {w.stale ? "Cached · " : ""}
          {source} {w.fallback && "(Primary weather unavailable)"} ·{" "}
          {x.time.replace("T", " ")} {w.timezone} · checked{" "}
          {new Date(w.checked * 1000).toLocaleString()}
        </small>
      </section>
      <section className="card stack">
        <h2>Fieldwork advisory</h2>
        <ul>
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
      <section className="card stack">
        <h2>Hourly forecast</h2>
        {!h.time.some((t) => t >= x.time) && (
          <p>No further hourly data available.</p>
        )}
        <div className="scroll">
          {h.time
            .map((time, i) => (time >= x.time ? { time, i } : null))
            .filter((v) => v !== null)
            .slice(0, 12)
            .map(({ time, i }) => (
              <div className="tint" key={time}>
                <small>{time.slice(11)}</small>
                <b>{h.temperature_2m[i]}°</b>
                <small>{h.precipitation_probability[i]}%</small>
              </div>
            ))}
        </div>
        <h2>{d.time.length}-day forecast</h2>
        <p>Check actual rainfall and field moisture before irrigation.</p>
        {d.time.map((time, i) => (
          <div className="between wrap line" key={time}>
            <b>{time}</b>
            <span>
              {d.temperature_2m_min[i]}° – {d.temperature_2m_max[i]}°
            </span>
            <span>
              {d.precipitation_probability_max[i]}% · {d.precipitation_sum[i]}{" "}
              mm
            </span>
            {d.uv_index_max[i] != null && <small>UV {d.uv_index_max[i]}</small>}
          </div>
        ))}
        <a className="link" href={link} target="_blank" rel="noreferrer">
          Weather data by {source}
        </a>
      </section>
    </div>
  );
}
