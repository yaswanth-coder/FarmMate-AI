"use client";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { area } from "@turf/area";
import { distance } from "@turf/distance";
import { kinks } from "@turf/kinks";
import { Crosshair, Maximize2, Search, Undo2, Redo2 } from "lucide-react";
import { api, Point, Ctx, error, areaLabel, download } from "@/lib/core";

const ll = ([x, y]: Point): L.LatLngTuple => [y, x];
const pos = (p: L.LatLng): Point => [p.lng, p.lat];
type Place = { pin: Point; name: string };

type GoogleLatLng = { lat: () => number; lng: () => number };
type GoogleMapMouseEvent = { latLng: GoogleLatLng | null };
type GoogleListener = { remove: () => void };
type GoogleLatLngBounds = {
  extend: (latLng: { lat: number; lng: number }) => void;
};
type GoogleMap = {
  setCenter: (center: { lat: number; lng: number }) => void;
  setZoom: (zoom: number) => void;
  setMapTypeId: (id: string) => void;
  fitBounds: (bounds: GoogleLatLngBounds, padding?: number) => void;
  addListener: (
    event: string,
    handler: (e: GoogleMapMouseEvent) => void,
  ) => GoogleListener;
};
type GoogleOverlay = {
  setMap: (map: GoogleMap | null) => void;
  addListener?: (
    event: string,
    handler: (e: GoogleMapMouseEvent) => void,
  ) => GoogleListener;
};
type GoogleMapsNS = {
  Map: new (
    el: HTMLElement,
    opts: Record<string, unknown>,
  ) => GoogleMap;
  Marker: new (opts: Record<string, unknown>) => GoogleOverlay;
  Polygon: new (opts: Record<string, unknown>) => GoogleOverlay;
  Polyline: new (opts: Record<string, unknown>) => GoogleOverlay;
  GroundOverlay: new (
    url: string,
    bounds: { north: number; south: number; east: number; west: number },
    opts?: Record<string, unknown>,
  ) => GoogleOverlay;
  LatLngBounds: new () => GoogleLatLngBounds;
  MapTypeId: { ROADMAP: string; HYBRID: string; SATELLITE: string };
  ControlPosition: { TOP_LEFT: number };
  SymbolPath: { CIRCLE: number };
  event: {
    trigger: (instance: unknown, eventName: string) => void;
    clearInstanceListeners: (instance: unknown) => void;
    removeListener: (listener: GoogleListener) => void;
  };
};

declare global {
  interface Window {
    google?: { maps?: GoogleMapsNS };
    gm_authFailure?: () => void;
  }
}

let googlePromise: Promise<GoogleMapsNS> | null = null;
let googleLoadedKey = "";

function loadGoogleMaps(key: string): Promise<GoogleMapsNS> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Browser required"));
  if (window.google?.maps?.Map && googleLoadedKey === key)
    return Promise.resolve(window.google.maps);
  if (googlePromise && googleLoadedKey === key) return googlePromise;
  googleLoadedKey = key;
  googlePromise = new Promise<GoogleMapsNS>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      "script[data-farmmate-gmaps]",
    );
    if (existing) existing.remove();
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.farmmateGmaps = "1";
    script.onload = () => {
      if (window.google?.maps?.Map) resolve(window.google.maps);
      else {
        googlePromise = null;
        reject(new Error("Google Maps failed to initialize"));
      }
    };
    script.onerror = () => {
      googlePromise = null;
      reject(new Error("Could not load Google Maps"));
    };
    document.head.appendChild(script);
  });
  return googlePromise;
}

export function geometry(p: Point[]) {
  return { type: "Polygon" as const, coordinates: [[...p, p[0]]] };
}
export function check(p: Point[]) {
  if (
    p.length < 3 ||
    p.length > 1000 ||
    p.some(
      (x) =>
        !Array.isArray(x) ||
        x.length !== 2 ||
        !x.every(Number.isFinite) ||
        Math.abs(x[0]) > 180 ||
        Math.abs(x[1]) > 90,
    )
  )
    throw Error("Use 3 to 1,000 valid corners.");
  const g = geometry(p);
  if (
    new Set(p.map(String)).size !== p.length ||
    kinks(g).features.length ||
    area(g) < 0.1
  )
    throw Error("Check for repeated corners or crossing edges.");
  return g;
}
type Props = {
  c: Ctx;
  center?: Point;
  points?: Point[];
  draw?: boolean;
  setPoints?: (p: Point[]) => void;
  onPin?: (p: Point, name: string, accuracy?: number) => void;
  onAddress?: (name: string) => void;
  overlay?: { image: string; box: number[] };
  sat?: boolean;
  all?: boolean;
};
const none: Point[] = [];
export default function Map({
  c,
  center,
  points = none,
  draw = false,
  setPoints,
  onPin,
  onAddress,
  overlay,
  sat = false,
  all = false,
}: Props) {
  const googleKey = c.config.googleMaps || "";
  const [googleFailed, setGoogleFailed] = useState(false);
  const useGoogle = Boolean(googleKey) && !googleFailed;
  const [layer, setLayer] = useState(sat),
    [failed, fail] = useState(false),
    [reload, retry] = useState(0),
    [googleReady, setGoogleReady] = useState(false),
    [worldwide, setWorldwide] = useState(false),
    [full, focus] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]),
    [query, Q] = useState(""),
    [msg, M] = useState(""),
    [pending, P] = useState(false),
    [searchPin, mark] = useState<Point>();
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    gmap = useRef<GoogleMap | null>(null),
    seq = useRef(0);
  const [back, setBack] = useState<Point[][]>([]),
    [next, setNext] = useState<Point[][]>([]);
  const pin = searchPin || center;

  function change(p: Point[]) {
    seq.current++;
    P(false);
    setBack((prev) => [...prev, points].slice(-100));
    setNext([]);
    setPoints?.(p);
  }
  function focusPoint(p: Point) {
    if (useGoogle) {
      gmap.current?.setCenter({ lat: p[1], lng: p[0] });
      gmap.current?.setZoom(15);
    } else {
      map.current?.setView(ll(p), 15, { animate: false });
    }
  }
  function fitPolygon(pts: Point[]) {
    if (useGoogle) {
      const g = window.google?.maps;
      if (!g || !gmap.current || !pts.length) return;
      const bounds = new g.LatLngBounds();
      pts.forEach(([lng, lat]) => bounds.extend({ lat, lng }));
      gmap.current.fitBounds(bounds, 28);
    } else if (pts.length) {
      map.current?.fitBounds(L.latLngBounds(pts.map(ll)), {
        animate: false,
        padding: [28, 28],
      });
    }
  }
  function choose(p: Point, label: string, accuracy?: number) {
    seq.current++;
    setPlaces([]);
    P(false);
    M(
      accuracy === undefined
        ? ""
        : "Accuracy ±" +
            Math.round(accuracy) +
            " m" +
            (accuracy > 40
              ? " · Low accuracy. Adjust your pin before saving."
              : ""),
    );
    Q(label);
    if (onPin) onPin(p, label, accuracy);
    else mark(p);
    focusPoint(p);
  }

  useEffect(() => {
    if (!host.current) return;
    if (useGoogle) {
      let active = true;
      let ro: ResizeObserver | null = null;
      const prevAuthFail = window.gm_authFailure;
      const el = host.current;
      window.gm_authFailure = () => {
        if (active) {
          setGoogleFailed(true);
          M("Google Maps key/billing unavailable; using fallback map.");
        }
        prevAuthFail?.();
      };
      loadGoogleMaps(googleKey)
        .then((g) => {
          if (!active || !host.current) return;
          const m = new g.Map(host.current, {
            center: { lat: 20.6, lng: 78.9 },
            zoom: 5,
            mapTypeId: sat ? g.MapTypeId.HYBRID : g.MapTypeId.ROADMAP,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            zoomControl: true,
            zoomControlOptions: { position: g.ControlPosition.TOP_LEFT },
            gestureHandling: "greedy",
          });
          gmap.current = m;
          setGoogleReady(true);
          ro = new ResizeObserver(() => g.event.trigger(m, "resize"));
          ro.observe(host.current);
        })
        .catch(() => {
          if (active) {
            setGoogleFailed(true);
            M("Could not load Google Maps; using fallback map.");
          }
        });
      const activeSeq = seq;
      return () => {
        active = false;
        activeSeq.current++;
        ro?.disconnect();
        if (gmap.current && window.google?.maps?.event)
          window.google.maps.event.clearInstanceListeners(gmap.current);
        gmap.current = null;
        setGoogleReady(false);
        el.replaceChildren();
        el.removeAttribute("style");
        if (window.gm_authFailure) window.gm_authFailure = prevAuthFail;
      };
    }

    const m = L.map(host.current, {
      maxZoom: 20,
      zoomAnimation: false,
      fadeAnimation: false,
    }).setView([20.6, 78.9], 5);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(host.current);
    const active = seq;
    return () => {
      active.current++;
      ro.disconnect();
      m.stop();
      m.remove();
      map.current = null;
    };
  }, [useGoogle, googleKey, reload, sat]);

  useEffect(() => {
    if (useGoogle) {
      const g = window.google?.maps;
      if (!g || !gmap.current || !googleReady) return;
      gmap.current.setMapTypeId(
        layer ? g.MapTypeId.HYBRID : g.MapTypeId.ROADMAP,
      );
      return;
    }
    const m = map.current;
    if (!m) return;
    const base = layer
      ? c.config.tiles ||
        "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"
      : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const by = layer
      ? c.config.tiles
        ? c.config.credit.replace(/[<>]/g, "")
        : '<a href="https://maps.eox.at/">EOX Maps</a> · <a href="https://s2maps.eu/">Sentinel-2 cloudless 2024</a> © <a href="https://eox.at/">EOX</a> · modified Copernicus data 2024 · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA</a>'
      : '© <a href="https://openstreetmap.org/copyright">OpenStreetMap contributors</a>';
    const b = L.tileLayer(base, {
      maxNativeZoom: layer && !c.config.tiles ? 14 : 19,
      maxZoom: 20,
      attribution: by,
      keepBuffer: 1,
    }).addTo(m);
    b.on("tileerror", () => fail(true));
    return () => {
      b.remove();
      b.off();
    };
  }, [layer, c.config, reload, useGoogle, googleReady]);

  const x = pin?.[0],
    y = pin?.[1];
  useEffect(() => {
    if (x === undefined || y === undefined) return;
    if (useGoogle) {
      const g = window.google?.maps;
      const m = gmap.current;
      if (!g || !m || !googleReady) return;
      m.setCenter({ lat: y, lng: x });
      m.setZoom(15);
      const marker = new g.Marker({
        position: { lat: y, lng: x },
        map: m,
        title: "Selected location",
        icon: {
          path: g.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: "#ea7531",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
      });
      return () => {
        marker.setMap(null);
      };
    }
    const m = map.current;
    if (!m) return;
    const p = L.latLng(y, x);
    m.setView(p, 15, { animate: false });
    const marker = L.marker(p, {
      pmIgnore: true,
      icon: L.divIcon({ className: "map-pin", iconSize: [20, 20] }),
    }).addTo(m);
    return () => {
      marker.remove();
    };
  }, [x, y, useGoogle, googleReady]);

  const init = useRef(false);
  useEffect(() => {
    if (useGoogle) {
      const g = window.google?.maps;
      const m = gmap.current;
      if (!g || !m || !googleReady) return;
      const items: GoogleOverlay[] = [];
      const listeners: GoogleListener[] = [];

      if (points.length > 2) {
        const poly = new g.Polygon({
          paths: points.map(([lng, lat]) => ({ lat, lng })),
          strokeColor: layer ? "#dcff68" : "#007447",
          strokeOpacity: 1,
          strokeWeight: 3,
          fillColor: layer ? "#dcff68" : "#007447",
          fillOpacity: 0.22,
          clickable: false,
          map: m,
        });
        items.push(poly);
        if (!init.current) {
          const bounds = new g.LatLngBounds();
          points.forEach(([lng, lat]) => bounds.extend({ lat, lng }));
          m.fitBounds(bounds, 28);
          init.current = true;
        }
      } else if (points.length) {
        items.push(
          new g.Polyline({
            path: points.map(([lng, lat]) => ({ lat, lng })),
            strokeColor: "#e28124",
            strokeWeight: 3,
            clickable: false,
            map: m,
          }),
        );
      }

      if (draw) {
        points.forEach((p, i) => {
          const mk = new g.Marker({
            position: { lat: p[1], lng: p[0] },
            draggable: true,
            map: m,
            label: {
              text: String(i + 1),
              color: "#143a21",
              fontSize: "10px",
              fontWeight: "700",
            },
            icon: {
              path: g.SymbolPath.CIRCLE,
              scale: 9,
              fillColor: "#ffffff",
              fillOpacity: 1,
              strokeColor: "#15452a",
              strokeWeight: 2,
            },
          });
          items.push(mk);
          if (mk.addListener) {
            listeners.push(
              mk.addListener("dragend", (e) => {
                if (!e.latLng) return;
                const pt: Point = [e.latLng.lng(), e.latLng.lat()];
                change(points.map((v, j) => (j === i ? pt : v)));
              }),
            );
            listeners.push(
              mk.addListener("click", () =>
                change(points.filter((_, j) => j !== i)),
              ),
            );
          }
        });
      }

      if (all) {
        c.fields
          .filter((f) => f.data.points?.length)
          .forEach((f) => {
            const fp = new g.Polygon({
              paths: f.data.points!.map(([lng, lat]) => ({ lat, lng })),
              strokeColor: "#fcda65",
              strokeWeight: 2,
              fillColor: "#fcda65",
              fillOpacity: 0.25,
              map: m,
            });
            items.push(fp);
            if (fp.addListener)
              listeners.push(fp.addListener("click", () => c.select(f.id)));
          });
      }

      if (overlay) {
        const [w, s, e, n] = overlay.box;
        const go = new g.GroundOverlay(
          overlay.image,
          { north: n, south: s, east: e, west: w },
          { opacity: 0.82, clickable: false },
        );
        go.setMap(m);
        items.push(go);
      }

      listeners.push(
        m.addListener("click", (e) => {
          if (!e.latLng) return;
          const pt: Point = [e.latLng.lng(), e.latLng.lat()];
          if (draw) change([...points, pt]);
          else choose(pt, "Map pin");
        }),
      );

      return () => {
        listeners.forEach((ls) => g.event.removeListener(ls));
        items.forEach((it) => it.setMap(null));
      };
    }

    const m = map.current;
    if (!m) return;
    const layers = L.layerGroup().addTo(m);
    if (points.length > 2) {
      const poly = L.polygon(points.map(ll), {
        color: layer ? "#dcff68" : "#007447",
        weight: 3,
        fillOpacity: 0.22,
      }).addTo(layers);
      if (!init.current) {
        m.fitBounds(poly.getBounds(), { animate: false, padding: [28, 28] });
        init.current = true;
      }
    } else if (points.length)
      L.polyline(points.map(ll), { color: "#e28124" }).addTo(layers);
    if (draw)
      points.forEach((p, i) => {
        const mk = L.marker(ll(p), {
          draggable: true,
          icon: L.divIcon({
            className: "vertex",
            iconSize: [16, 16],
            html: String(i + 1),
          }),
        }).addTo(layers);
        mk.on("dragend", () =>
          change(points.map((v, j) => (j === i ? pos(mk.getLatLng()) : v))),
        );
        mk.on("click", () => change(points.filter((_, j) => j !== i)));
      });
    if (all)
      c.fields
        .filter((f) => f.data.points?.length)
        .forEach((f) => {
          const label = document.createElement("span");
          label.textContent = f.data.name;
          L.polygon(f.data.points!.map(ll), { color: "#fcda65" })
            .bindTooltip(label)
            .on("click", () => c.select(f.id))
            .addTo(layers);
        });
    if (overlay) {
      const [w, s, e, n] = overlay.box;
      L.imageOverlay(
        overlay.image,
        [
          [s, w],
          [n, e],
        ],
        { opacity: 0.82 },
      ).addTo(layers);
    }
    function click(e: L.LeafletMouseEvent) {
      if (draw) change([...points, pos(e.latlng)]);
      else choose(pos(e.latlng), "Map pin");
    }
    m.on("click", click);
    return () => {
      m.off("click", click);
      layers.remove();
    };
  });

  async function search(ignoreSaved = false) {
    const q = query.trim();
    if (pending || q.length < 2) return M("Enter at least two characters.");
    const id = ++seq.current;
    setPlaces([]);
    const coords = q.match(
      /^([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*,\s*|\s+)([+-]?(?:\d+\.?\d*|\.\d+))$/,
    );
    if (coords) {
      const lat = Number(coords[1]),
        lon = Number(coords[2]);
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
        return M("Check latitude and longitude.");
      return choose([lon, lat], q);
    }
    if (q.includes(",") && /^[+\d.,\s-]+$/.test(q))
      return M("Enter both latitude and longitude.");
    const saved = [...c.farms, ...c.fields]
      .filter((i) => i.data.name.toLowerCase().includes(q.toLowerCase()))
      .map((i) => ({
        name: i.data.name + " · Saved " + i.kind,
        pin: i.data.pin ?? c.farms.find((f) => f.id === i.parent)?.data.pin,
      }))
      .filter((p): p is Place => !!p.pin);
    if (saved.length && !ignoreSaved) {
      setPlaces(saved);
      M("Saved locations");
      return;
    }
    P(true);
    M("");
    try {
      const list = await api<Place[]>(
        "places?q=" + encodeURIComponent(q) + "&worldwide=" + worldwide,
      );
      if (id !== seq.current) return;
      setPlaces(list);
      if (!list.length)
        M("No match. Try a nearby town, map pin or coordinates.");
    } catch (e) {
      if (id === seq.current) M(error(e) + " Try a pin or coordinates.");
    } finally {
      if (id === seq.current) P(false);
    }
  }
  function gps(corner = false) {
    if (!navigator.geolocation || !window.isSecureContext)
      return M(
        "GPS requires HTTPS and location access. Use a pin or coordinates instead.",
      );
    const request = ++seq.current;
    setPlaces([]);
    P(false);
    M("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords: p }) => {
        if (request !== seq.current) return;
        const fix: Point = [p.longitude, p.latitude];
        choose(fix, "GPS position", p.accuracy);
        if (corner) return change([...points, fix]);
        if (onAddress) {
          const revision = seq.current;
          try {
            const label = await api<{ name: string | null }>(
              "location/reverse?lon=" +
                p.longitude.toFixed(3) +
                "&lat=" +
                p.latitude.toFixed(3),
            );
            if (revision === seq.current && label.name) {
              Q(label.name);
              onAddress(label.name);
            }
          } catch {
            // The GPS fix remains usable without an address lookup.
          }
        }
      },
      (e) => {
        if (request !== seq.current) return;
        M(
          e.code === 1
            ? "Permission denied. Use search or a map pin."
            : e.code === 3
              ? "Location timed out. Try outdoors or use a pin."
              : "Location unavailable. Check GPS or enter coordinates.",
        );
      },
      { enableHighAccuracy: true, timeout: 14000 },
    );
  }
  const sides =
    points.length >= 2
      ? points.map((a, i) =>
          distance(a, points[(i + 1) % points.length], { units: "meters" }),
        )
      : [];
  if (points.length === 2) sides.pop();
  let desc =
    "Tap the map to add corners. Drag to move or tap a corner to remove it.";
  if (points.length >= 3)
    try {
      desc =
        areaLabel(area(check(points)), c.user.prefs.unit) +
        " · " +
        sides.reduce((a, b) => a + b, 0).toFixed(1) +
        " m around";
    } catch (e) {
      desc = error(e);
    }
  return (
    <div className={"mapWrap " + (full ? "full" : "")}>
      <div className="row">
        <input
          aria-label="Search location"
          placeholder="Village, PIN or lat, lon"
          maxLength={130}
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            seq.current++;
            M("");
            Q(e.target.value);
            setPlaces([]);
            P(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
        />
        <button
          type="button"
          disabled={pending || query.trim().length < 2}
          className="btn"
          onClick={() => search()}
        >
          <Search size={17} />
          {pending ? "Finding…" : "Search"}
        </button>
      </div>
      <div className="between wrap">
        <label className="row">
          <input
            type="checkbox"
            checked={worldwide}
            onChange={(e) => {
              seq.current++;
              P(false);
              setWorldwide(e.target.checked);
              setPlaces([]);
              M("");
            }}
          />
          Search outside India too
        </label>
        {msg === "Saved locations" && (
          <button type="button" className="link" onClick={() => search(true)}>
            Search online
          </button>
        )}
      </div>
      {places.map((v, i) => (
        <button
          className="result"
          type="button"
          key={String(v.pin) + v.name + i}
          onClick={() => choose(v.pin, v.name)}
        >
          {v.name}
        </button>
      ))}
      <small>
        FarmMate uses a one-time location for mapping and local forecasts.
        {onAddress
          ? " A rounded position is sent to the map provider to find your village."
          : ""}
      </small>
      <div className="row wrap">
        <button type="button" className="link" onClick={() => gps()}>
          <Crosshair size={16} />
          Use my location
        </button>
        <small>
          {useGoogle ? "Search © Google Maps" : "Search © OpenStreetMap"}
        </small>
      </div>
      {msg && <small role="status">{msg}</small>}
      <div className="mapBox">
        <div ref={host} className="leaf" aria-label="Field map" />
        <div className="mapTools">
          {["Map", "Satellite"].map((v, i) => (
            <button
              type="button"
              aria-pressed={layer === !!i}
              key={v}
              onClick={() => {
                if (layer === !!i) return;
                fail(false);
                setLayer(!!i);
              }}
            >
              {v}
            </button>
          ))}
          <button
            type="button"
            aria-label={full ? "Exit fullscreen" : "Fullscreen"}
            aria-pressed={full}
            onClick={() => focus(!full)}
          >
            <Maximize2 size={16} />
          </button>
        </div>
      </div>
      <div className="between">
        <small>
          {pin
            ? pin[1].toFixed(5) + ", " + pin[0].toFixed(5)
            : "Choose your location"}{" "}
          {layer
            ? useGoogle
              ? " · Google Satellite"
              : c.config.tiles
                ? " · Imagery mosaic"
                : " · 2024 satellite mosaic"
            : useGoogle
              ? " · Google Maps"
              : ""}
        </small>
        <button
          type="button"
          className="link"
          onClick={() => {
            if (points.length > 2) fitPolygon(points);
            else if (pin) focusPoint(pin);
          }}
        >
          Recenter
        </button>
      </div>
      {failed && (
        <small>
          Some map tiles did not load. Check your connection or switch layers.
          <button
            type="button"
            className="link"
            onClick={() => {
              fail(false);
              googlePromise = null;
              retry((r) => r + 1);
            }}
          >
            Retry map
          </button>
        </small>
      )}
      {draw && (
        <>
          <b>{desc}</b>
          <small>
            GPS estimate · not a survey.{" "}
            {sides.map((v) => v.toFixed(1) + " m").join(" / ")}
          </small>
          <div className="row wrap">
            {["Undo", "Redo", "Clear", "GPS corner"].map((v, i) => (
              <button
                type="button"
                className="soft"
                key={v}
                disabled={
                  i === 0
                    ? !back.length
                    : i === 1
                      ? !next.length
                      : i === 2 && !points.length
                }
                onClick={() => {
                  seq.current++;
                  P(false);
                  if (i === 2) change([]);
                  else if (i === 3) gps(true);
                  else {
                    const val = (i === 0 ? back : next).at(-1);
                    if (val) {
                      (i === 0 ? setBack : setNext)((prev) =>
                        prev.slice(0, -1),
                      );
                      (i === 0 ? setNext : setBack)((prev) => [
                        ...prev,
                        points,
                      ]);
                      setPoints?.(val);
                    }
                  }
                }}
              >
                {i === 0 ? (
                  <Undo2 size={14} />
                ) : i === 1 ? (
                  <Redo2 size={14} />
                ) : null}
                {v}
              </button>
            ))}
            <label className="link">
              Import GeoJSON
              <input
                hidden
                type="file"
                accept=".geojson,.json"
                onChange={async (e) => {
                  try {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    e.target.value = "";
                    if (f.size > 1024 * 1024)
                      throw Error("GeoJSON must be under 1 MB.");
                    const o = JSON.parse(await f.text()),
                      g = o.geometry || o;
                    if (
                      g.type !== "Polygon" ||
                      g.coordinates.length !== 1 ||
                      String(g.coordinates[0][0]) !==
                        String(g.coordinates[0].at(-1))
                    )
                      throw Error("Choose one closed polygon without holes.");
                    const p = g.coordinates[0].slice(0, -1);
                    check(p);
                    change(p);
                    fitPolygon(p);
                  } catch (err) {
                    M(error(err));
                  }
                }}
              />
            </label>
          </div>
        </>
      )}
      {points.length >= 3 && (
        <button
          className="link"
          type="button"
          onClick={() => {
            try {
              download(JSON.stringify(check(points)), "field.geojson");
            } catch (e) {
              M(error(e));
            }
          }}
        >
          Export GeoJSON
        </button>
      )}
    </div>
  );
}
