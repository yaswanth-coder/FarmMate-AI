import { nextDue } from "@/lib/core";
import dynamic from "next/dynamic";
import { useState } from "react";
import {
  Plus,
  X,
  ArrowUpRight,
  ArrowRight,
  MapPinned,
  ScanLine,
  CalendarPlus,
  Droplets,
  Sun,
  CloudSun,
  CloudRain,
  Check,
  Layers,
  Leaf,
  Pencil,
  Trash2,
  FileDown,
  ClipboardList,
  Satellite,
  Cloud,
  ChevronRight,
  NotebookPen,
} from "lucide-react";
import {
  Ctx,
  Item,
  blank,
  Point,
  areaLabel,
  units,
  error,
  money,
  stats,
  specs,
  labels,
  names,
  num,
  litres,
  today,
  csv,
  download,
  api,
} from "@/lib/core";
import { Button } from "./ui/button";
export const MapView = dynamic(() => import("./Map"), {
  ssr: false,
  loading: () => <p>Opening map…</p>,
});
export function Editor({ c, item }: { c: Ctx; item: Item }) {
  const d = item.data,
    k = item.kind,
    isField = k === "field",
    isFarm = k === "farm",
    unit = c.user.prefs.unit || "acres";
  const [method, set] = useState(d.method || "rectangle"),
    [resetMap, resetPin] = useState(0),
    [pin, mark] = useState<Point | undefined>(d.pin),
    [loc, L] = useState(d.location || ""),
    [accuracy, A] = useState<number | undefined>(
      typeof d.accuracy === "number" ? d.accuracy : undefined,
    ),
    [points, draw] = useState<Point[]>(d.points || []),
    [parent, select] = useState(item.parent || ""),
    [busy, B] = useState(false),
    [err, M] = useState(""),
    [u, U] = useState(unit),
    [l, Len] = useState(String(d.length || "")),
    [w, W] = useState(String(d.width || "")),
    [lengthUnit, LU] = useState("m");
  const parentRecord = c.items.find((i) => i.id === parent);
  const close = () => c.edit(null);
  const t = c.t;
  const line = (key: string, name: string, type = "text", req = false) => (
    <label key={key}>
      {name}
      {type.includes(",") ? (
        <select name={key} defaultValue={String(d[key] || type.split(",")[0])}>
          {type.split(",").map((s) => (
            <option value={s} key={s}>
              {s}
            </option>
          ))}
        </select>
      ) : (
        <input
          name={key}
          type={type}
          step={type === "number" ? "any" : undefined}
          min={type === "number" && key !== "temperature" ? 0 : undefined}
          defaultValue={String(d[key] ?? "")}
          required={req}
        />
      )}
    </label>
  );
  return (
    <div className="veil">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={labels[k]}
        className={"modal " + (isFarm || isField ? "wide" : "")}
      >
        <div className="between">
          <h2>
            {item.version ? "Edit" : "Add"} {labels[k]}
          </h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            M("");
            const f = Object.fromEntries(
              new FormData(e.currentTarget),
            ) as Record<string, string>;
            const data = { ...d, ...f, name: f.name.trim() };
            if (isFarm)
              Object.assign(data, {
                pin: pin || null,
                location: loc,
                accuracy,
              });
            if (isField)
              Object.assign(data, {
                method,
                points,
                length: num(l) * (lengthUnit === "m" ? 1 : 0.3048),
                width: num(w) * (lengthUnit === "m" ? 1 : 0.3048),
                area: num(f.size) * units[u],
              });
            try {
              await c.mutate({ ...item, parent: parent || null, data });
              close();
            } catch (e) {
              M(error(e));
            } finally {
              B(false);
            }
          }}
        >
          <div className="grid2">
            {line(
              "name",
              isFarm
                ? "Farm name"
                : isField
                  ? "Field name"
                  : k === "watch"
                    ? "Commodity"
                    : t("Name"),
              "text",
              true,
            )}
            {!isFarm && (
              <label>
                {isField ? "Farm" : "Field"}
                <select
                  value={parent}
                  required={isField}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">
                    {isField ? "Choose farm" : "General record"}
                  </option>
                  {(isField ? c.farms : c.fields).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.data.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isFarm && (
              <label>
                Village / district
                <input value={loc} onChange={(e) => L(e.target.value)} />
              </label>
            )}
          </div>
          {isFarm && (
            <>
              <MapView
                c={c}
                key={resetMap}
                onAddress={(s) =>
                  L((old) => (old === "GPS position" ? s : old))
                }
                center={pin}
                onPin={(p, s, a) => {
                  mark(p);
                  L(s);
                  A(a);
                }}
              />
              <div className="between wrap">
                <small>Only saved when you press Save farm.</small>
                {pin && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      mark(undefined);
                      L("");
                      A(undefined);
                      resetPin(resetMap + 1);
                    }}
                  >
                    Clear location
                  </button>
                )}
              </div>
            </>
          )}
          {isField && (
            <>
              <div className="segments">
                {["rectangle", "polygon", "area"].map((m, i) => (
                  <button
                    type="button"
                    aria-pressed={method === m}
                    key={m}
                    onClick={() => set(m)}
                  >
                    {["Length × width", "Draw field", "Area only"][i]}
                  </button>
                ))}
              </div>
              {method === "polygon" ? (
                <MapView
                  c={c}
                  center={parentRecord?.data.pin}
                  points={points}
                  draw
                  setPoints={draw}
                />
              ) : method === "area" ? (
                <div className="grid2">
                  <label>
                    Area
                    <input
                      type="number"
                      step="any"
                      min=".000001"
                      name="size"
                      defaultValue={d.area ? d.area / units[u] : ""}
                      required
                    />
                  </label>
                  <label>
                    Unit
                    <select value={u} onChange={(e) => U(e.target.value)}>
                      {Object.keys(units).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <>
                  <div className="grid3">
                    <label>
                      Length
                      <input
                        type="number"
                        min=".01"
                        step="any"
                        required
                        value={l}
                        onChange={(e) => Len(e.target.value)}
                      />
                    </label>
                    <label>
                      Width
                      <input
                        type="number"
                        min=".01"
                        step="any"
                        required
                        value={w}
                        onChange={(e) => W(e.target.value)}
                      />
                    </label>
                    <label>
                      Unit
                      <select
                        value={lengthUnit}
                        onChange={(e) => LU(e.target.value)}
                      >
                        <option>m</option>
                        <option>ft</option>
                      </select>
                    </label>
                  </div>
                  {num(l) > 0 && num(w) > 0 && (
                    <div className="tint">
                      {Object.keys(units)
                        .map((v) =>
                          areaLabel(
                            num(l) *
                              num(w) *
                              (lengthUnit === "m" ? 1 : 0.09290304),
                            v,
                          ),
                        )
                        .join(" · ")}{" "}
                      · {2 * (num(l) + num(w))} {lengthUnit} perimeter
                    </div>
                  )}
                </>
              )}
              <div className="grid2">
                {line("crop", "Crop")}
                {line("variety", "Variety")}
                {line("date", "Planting date", "date")}
                {line("texture", "Soil")}
                {line("water", "Water source")}
                {line("zone", "Irrigation zone")}
                {line("cultivated", "Cultivated area (m²)", "number")}
              </div>
            </>
          )}
          {!isField && !isFarm && (
            <div className="grid2">
              {line("date", t("Date"), "date", true)}
              {[
                "finance",
                "tasks",
                "soil",
                "irrigation",
                "harvest",
                "season",
                "inventory",
                "equipment",
              ].includes(k) && (
                <label>
                  Season
                  <input
                    name="cycle"
                    list="season-list"
                    placeholder="e.g. Kharif 2026"
                    defaultValue={String(d.cycle || "")}
                  />
                  <datalist id="season-list">
                    {Array.from(
                      new Set(
                        c.items
                          .filter((i) => i.data.cycle)
                          .map((i) => String(i.data.cycle)),
                      ),
                    ).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </label>
              )}
              {specs[k]?.split(";").map((x) => {
                const [key, label, type] = x.split("|");
                return line(
                  key,
                  label,
                  type,
                  ["amount", "stock", "threshold"].includes(key) &&
                    k !== "irrigation",
                );
              })}
            </div>
          )}
          <label>
            {t("Notes")}
            <textarea name="notes" defaultValue={d.notes} rows={2} />
          </label>
          {err && (
            <p className="warn" role="alert">
              {err}
            </p>
          )}
          <div className="row wrap end">
            <button type="button" className="soft" onClick={close}>
              {t("Cancel")}
            </button>
            <Button disabled={busy}>
              <Check size={17} />
              {busy ? "Saving…" : t("Save") + " " + labels[k]}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
function FieldSummary({ c }: { c: Ctx }) {
  const recent = (kind: string) =>
    c.rows
      .filter((r) => r.kind === kind)
      .sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)))[0]
      ?.data;
  const soil = recent("soil"),
    water = recent("irrigation"),
    leaf = recent("observation"),
    sat = recent("satellite"),
    season = recent("season");
  const watch = c.rows
    .filter((r) => r.kind === "watch")
    .map((r) => r.data.name);
  const details = [
    [
      "season",
      "Current crop",
      season
        ? [season.crop, season.stage, season.date].filter(Boolean).join(" · ")
        : c.field?.data.crop || "Start a crop cycle",
    ],
    [
      "soil",
      "Soil test",
      soil ? "pH " + (soil.ph || "—") + " · " + soil.date : "Record a reading",
    ],
    [
      "irrigation",
      "Water applied",
      water
        ? (water.amount || "—") + " L · " + water.date
        : "Calculate water needs",
    ],
    [
      "doctor",
      "Leaf observations",
      leaf
        ? (leaf.analysis?.finding || leaf.name) + " · " + leaf.date
        : "Check a photo",
    ],
    [
      "satellite",
      "Satellite observation",
      sat ? sat.name + " · " + sat.date?.slice(0, 10) : "View field map",
    ],
    [
      "market",
      "Market watch",
      watch.length ? watch.join(", ") : "Set a price alert",
    ],
  ];
  return (
    <section className="card stack">
      <h2>Field journal</h2>
      <div className="grid3">
        {details.map(([route, label, text]) => (
          <button key={route} className="tint left" onClick={() => c.go(route)}>
            <small>{label} ↗</small>
            <b>{text}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
export function Dashboard({ c }: { c: Ctx }) {
  const { user, rows, farms, weather: w, t } = c;
  const { tasks, income, expense } = stats(rows),
    hour = new Date().getHours();
  const active = rows.filter((x) => x.kind === "field"),
    total = active.reduce((a, x) => a + num(x.data.area), 0);
  const farm = c.farm || farms[0],
    first = !farms.length;
  const quick = [
    { name: "Crop Doctor", icon: ScanLine, go: () => c.go("doctor") },
    { name: "Satellite", icon: Satellite, go: () => c.go("satellite") },
    {
      name: "Add task",
      icon: CalendarPlus,
      go: () => c.edit(blank("tasks", c.field?.id)),
    },
    { name: "Irrigation", icon: Droplets, go: () => c.go("irrigation") },
  ];
  const WeatherIcon =
    w && w.current.precipitation > 0
      ? CloudRain
      : w &&
          w.current.weather_code !== (w.source === "WeatherAPI.com" ? 1000 : 0)
        ? CloudSun
        : Sun;
  return (
    <div className="stack dash">
      <div className="between wrap">
        <div>
          <div className="eyebrow">
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
          <h1>
            {t(
              hour < 12
                ? "Good morning"
                : hour < 17
                  ? "Good afternoon"
                  : "Good evening",
            )}
            , {user.name.split(" ")[0]}
          </h1>
        </div>
        <Button
          onClick={() => c.edit(blank(first ? "farm" : "field", farm?.id))}
        >
          <Plus size={18} />
          {t(first ? "Add farm" : "Add field")}
        </Button>
      </div>
      <div className="heroGrid">
        <section className="hero">
          <div className="between">
            <span className="glass">
              <Leaf size={15} />
              {first
                ? "Field journal"
                : active.length + (active.length === 1 ? " field" : " fields")}
            </span>
            <button
              className="round"
              aria-label="Open farm map"
              onClick={() => c.go("farms")}
            >
              <ArrowUpRight />
            </button>
          </div>
          <div>
            <h2>
              {first
                ? "Map your first farm"
                : c.field?.data.name || c.farm?.data.name || "Farm overview"}
            </h2>
            <p>
              {first
                ? "Choose a location and mark the land you grow on."
                : areaLabel(total, user.prefs.unit) +
                  " · " +
                  (c.field?.data.crop ||
                    (c.farm || farms.length === 1
                      ? "1 farm"
                      : farms.length + " farms")) +
                  " · " +
                  tasks.length +
                  (tasks.length === 1 ? " open task" : " open tasks")}
            </p>
            <button
              className="glass"
              onClick={() => (first ? c.edit(blank("farm")) : c.go("farms"))}
            >
              <MapPinned size={17} />
              {first ? "Get started" : "View my farms"} <ArrowRight size={16} />
            </button>
          </div>
        </section>
        <section className="weatherTile">
          <div className="between">
            <h3>{t("Weather")}</h3>
            <button aria-label="Forecast" onClick={() => c.go("weather")}>
              <ArrowUpRight />
            </button>
          </div>
          <WeatherIcon className="weatherIcon" />
          {w ? (
            <>
              <strong>{Math.round(w.current.temperature_2m)}°</strong>
              <p>
                {w.stale ? "Cached · " : ""}
                {c.farm?.data.location || "Farm"} ·{" "}
                {w.current.time.split("T")[1]} {w.timezone}
                <br />
                <a
                  className="link"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    w.source === "Google Weather"
                      ? "https://developers.google.com/maps/documentation/weather"
                      : w.source === "WeatherAPI.com"
                        ? "https://www.weatherapi.com/"
                        : "https://open-meteo.com/"
                  }
                >
                  {w.source}
                  {w.fallback ? " · fallback" : ""}
                </a>
              </p>
              <div className="between">
                <span>{w.daily.precipitation_probability_max[0]}% rain</span>
                <span>{w.current.relative_humidity_2m}% humidity</span>
              </div>
            </>
          ) : (
            <>
              <h3>
                {c.point
                  ? c.weatherError || "Checking forecast…"
                  : "Local forecast"}
              </h3>
              <p>
                {c.point
                  ? c.config.googleWeather
                    ? "Google Weather / Open-Meteo"
                    : c.config.weatherapi
                      ? "WeatherAPI.com / Open-Meteo"
                      : "Open-Meteo"
                  : first
                    ? "Set a farm location for a daily outlook."
                    : "Choose a farm with a location."}
              </p>
              <button
                className="link"
                onClick={() => (c.point ? c.go("weather") : c.go("farms"))}
              >
                {c.point ? "View forecast" : "My farms"}{" "}
                <ArrowRight size={16} />
              </button>
            </>
          )}
        </section>
      </div>
      <div className="quick">
        {quick.map(({ icon: I, name, go }) => (
          <button key={name} onClick={go}>
            <span className="tile">
              <I size={23} />
            </span>
            {t(name)}
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
      <div className="split">
        <section className="card stack">
          <div className="between">
            <h2>
              {t("Open tasks")} <span className="pill">{tasks.length}</span>
            </h2>
            <button className="link" onClick={() => c.go("tasks")}>
              {t("Calendar")} <ArrowUpRight size={16} />
            </button>
          </div>
          {tasks.length ? (
            tasks.slice(0, 4).map((i) => <Entry c={c} key={i.id} item={i} />)
          ) : (
            <Empty
              title="No tasks due"
              detail="Plan an inspection, watering or harvest."
              onClick={() => c.edit(blank("tasks", c.field?.id))}
              label={t("Add task")}
            />
          )}
        </section>
        <section className="card stack">
          <div className="between">
            <h2>Daily briefing</h2>
            <SproutIcon />
          </div>
          <p>
            {first
              ? "Add your first plot to bring together your crops, photos and upcoming work."
              : tasks.length
                ? "Next · " + tasks[0].data.name + " on " + tasks[0].data.date
                : "No pending work recorded."}{" "}
            {c.alerts.slice(0, 2).join(". ")}
          </p>
          <div className="between line">
            <span>Crop photos</span>
            <b>{rows.filter((x) => x.kind === "observation").length}</b>
          </div>
          <div className="between line">
            <span>Net income</span>
            <b>{money(income - expense)}</b>
          </div>
          <button className="link" onClick={() => c.go("copilot")}>
            Ask FarmMate <ArrowRight size={16} />
          </button>
        </section>
      </div>
      {c.field && <FieldSummary c={c} />}
    </div>
  );
}
function SproutIcon() {
  return (
    <span className="tile">
      <Leaf size={20} />
    </span>
  );
}
export function Empty({
  title,
  detail,
  label,
  onClick,
}: {
  title: string;
  detail: string;
  label?: string;
  onClick?: () => void;
}) {
  return (
    <div className="empty">
      <span className="tile">
        <ClipboardList />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {label && (
        <button className="link" onClick={onClick}>
          <Plus size={15} />
          {label}
        </button>
      )}
    </div>
  );
}
function Actions({ c, item }: { c: Ctx; item: Item }) {
  return (
    <div className="row">
      <button
        className="icon"
        aria-label={"Edit " + item.data.name}
        onClick={() => c.edit(item)}
      >
        <Pencil size={16} />
      </button>
      <button
        className="icon"
        aria-label={"Delete " + item.data.name}
        onClick={() => c.remove(item)}
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}
export function Farms({ c }: { c: Ctx }) {
  const [q, Q] = useState("");
  return (
    <div className="stack">
      <div className="between">
        <input
          placeholder="Find a farm or field"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <Button onClick={() => c.edit(blank("farm"))}>
          <Plus size={16} />
          {c.t("Add farm")}
        </Button>
      </div>
      {!c.farms.length && (
        <div className="card">
          <Empty
            title="Where do you grow?"
            detail="Start with a farm, then add your fields and crops."
            label="Create first farm"
            onClick={() => c.edit(blank("farm"))}
          />
        </div>
      )}
      {c.farms
        .filter((f) =>
          [f, ...c.fields.filter((x) => x.parent === f.id)].some((x) =>
            x.data.name.toLowerCase().includes(q.toLowerCase()),
          ),
        )
        .map((f) => (
          <section key={f.id} className="card stack">
            <div className="between">
              <div>
                <h2>{f.data.name}</h2>
                <p>{f.data.location || "Location not set"}</p>
              </div>
              <Actions c={c} item={f} />
            </div>
            {c.fields
              .filter((x) => x.parent === f.id)
              .map((g) => (
                <div key={g.id} className="between wrap line">
                  <button
                    className="left"
                    onClick={() => {
                      c.select(g.id);
                      c.go("satellite");
                    }}
                  >
                    <b>{g.data.name} ↗</b>
                    <small>
                      {g.data.crop} ·{" "}
                      {areaLabel(g.data.area, c.user.prefs.unit)}{" "}
                      {g.data.perimeter
                        ? " · " +
                          num(g.data.perimeter).toFixed(1) +
                          " m perimeter"
                        : ""}
                    </small>
                  </button>
                  <div className="row">
                    <button
                      className="link"
                      onClick={() => {
                        c.select(g.id);
                        c.go("home");
                      }}
                    >
                      Select
                    </button>
                    <Actions c={c} item={g} />
                  </div>
                </div>
              ))}
            <div className="between wrap">
              <button
                className="soft"
                onClick={() => {
                  c.select(f.id);
                  c.go("satellite");
                }}
              >
                <MapPinned size={17} /> Farm map
              </button>
              <Button onClick={() => c.edit(blank("field", f.id))}>
                <Plus size={17} />
                {c.t("Add field")}
              </Button>
            </div>
          </section>
        ))}
      <Records c={c} kind="note" />
    </div>
  );
}
export function Entry({ c, item: i }: { c: Ctx; item: Item }) {
  const d = i.data;
  async function toggle() {
    try {
      await c.mutate({ ...i, data: { ...d, done: !d.done } });
      if (!d.done && d.repeat && d.repeat !== "Once") {
        const day = nextDue(String(d.date), d.repeat);
        if (!c.items.some((n) => n.data.origin === i.id && n.data.date === day))
          await c.mutate({
            ...blank("tasks", i.parent),
            data: { ...d, date: day, origin: i.id, done: false },
          });
      }
    } catch (e) {
      c.notify(error(e));
    }
  }
  return (
    <div className="between entry">
      <div className="row">
        {i.kind === "tasks" && (
          <button
            className={"check " + (d.done ? "done" : "")}
            aria-label="Complete task"
            onClick={toggle}
          >
            {d.done && <Check size={16} />}
          </button>
        )}
        <div>
          <b>{d.name}</b>
          <small>
            {d.date} {c.fields.find((f) => f.id === i.parent)?.data.name}{" "}
            {d.amount != null && i.kind === "finance"
              ? money(num(d.amount))
              : ""}
          </small>
          <p>
            {specs[i.kind]
              ?.split(";")
              .map((k) => k.split("|"))
              .filter(([k]) => d[k] !== undefined && d[k] !== "")
              .map(([k, v]) => v + " " + d[k])
              .join(" · ")}
          </p>
          {d.notes && <p>{d.notes}</p>}
        </div>
      </div>
      <Actions c={c} item={i} />
    </div>
  );
}
export function Records({ c, kind: k }: { c: Ctx; kind: string }) {
  const [q, Q] = useState(""),
    [date, setDate] = useState(""),
    [depth, H] = useState(5),
    [rain, R] = useState(0),
    [flow, F] = useState(0),
    [token, T] = useState("");
  const rows = c.rows.filter(
    (i) =>
      i.kind === k &&
      JSON.stringify(i.data).toLowerCase().includes(q.toLowerCase()) &&
      (!date || i.data.date === date),
  );
  const litresNeeded = litres(num(c.field?.data.area), depth, rain),
    { income, expense } = stats(rows);
  return (
    <div className="stack">
      {k === "soil" && c.field && (
        <section className="card stack">
          <h2>Soil pH history</h2>
          <small>Readings for {c.field.data.name} · pH 0–14</small>
          {!rows.some((i) => String(i.data.ph ?? "") !== "") && (
            <p>Enter a lab reading to start a trend.</p>
          )}
          {rows
            .filter((i) => String(i.data.ph ?? "") !== "")
            .sort((a, b) =>
              String(a.data.date).localeCompare(String(b.data.date)),
            )
            .map((i) => (
              <div key={i.id} className="between">
                <small>{i.data.date}</small>
                <meter
                  min={0}
                  max={14}
                  value={num(i.data.ph)}
                  aria-label={i.data.name}
                  style={{ width: "50%" }}
                />
                <b>{String(i.data.ph)}</b>
              </div>
            ))}
          <small>
            Crop suitability also depends on soil texture, water, local climate
            and variety. Confirm with a local adviser.
          </small>
        </section>
      )}
      {k === "irrigation" && (
        <section className="card stack">
          <h2>Water planner</h2>
          {c.field ? (
            <>
              <p>
                {c.field.data.name} ·{" "}
                {areaLabel(c.field.data.area, c.user.prefs.unit)}
              </p>
              <div className="grid3">
                {["Depth (mm)", "Effective rain (mm)", "Flow (L/min)"].map(
                  (label, i) => (
                    <label key={label}>
                      {label}
                      <input
                        type="number"
                        min="0"
                        value={[depth, rain, flow][i]}
                        onChange={(e) =>
                          [H, R, F][i](Math.max(0, num(e.target.value)))
                        }
                      />
                    </label>
                  ),
                )}
              </div>
              <h3>
                {litresNeeded.toLocaleString()} litres{" "}
                {flow > 0
                  ? " · " + (litresNeeded / flow).toFixed(1) + " min"
                  : ""}
              </h3>
              <small>
                Estimate before delivery losses. Forecast rainfall is not
                automatically deducted.
              </small>
            </>
          ) : (
            <p>Select an individual field in the header to calculate litres.</p>
          )}
        </section>
      )}
      {k === "sensors" && (
        <div className="card stack">
          <p>
            Read-only telemetry ·{" "}
            {c.config.mqtt ? "Broker configured" : "MQTT not connected"}
          </p>
          {c.field && (
            <button
              className="soft"
              onClick={async () => {
                try {
                  T(
                    JSON.stringify(
                      await api("pair", { field: c.field?.id, name: "ESP32" }),
                    ),
                  );
                  await c.refresh();
                } catch (e) {
                  c.notify(error(e));
                }
              }}
            >
              Pair ESP32
            </button>
          )}
          <small>{token}</small>
          {c.rows
            .filter((i) => i.kind === "device")
            .map((i) => (
              <button key={i.id} onClick={() => c.remove(i)}>
                Unpair {i.data.name} · {i.id.slice(0, 6)}
              </button>
            ))}
        </div>
      )}
      {k === "finance" && (
        <div className="grid3">
          {[
            ["Income", income],
            ["Spent", expense],
            ["Net", income - expense],
          ].map(([label, n]) => (
            <div className="card" key={label}>
              <small>{label}</small>
              <h2>{money(num(n))}</h2>
            </div>
          ))}
        </div>
      )}
      <section className="card stack">
        <div className="between wrap">
          <h2>
            {k === "note"
              ? "Field notes"
              : k === "watch"
                ? "Watchlist"
                : "Records"}{" "}
            · {rows.length}
          </h2>
          <div className="row">
            <button
              className="icon"
              aria-label="Download CSV"
              disabled={!rows.length}
              onClick={() => download(csv(rows), k + ".csv")}
            >
              <FileDown size={18} />
            </button>
            <Button onClick={() => c.edit(blank(k, c.field?.id))}>
              <Plus size={17} /> {c.t("Add " + labels[k])}
            </Button>
          </div>
        </div>
        <div className="grid2">
          <input
            aria-label="Search"
            value={q}
            placeholder="Filter by name or notes"
            onChange={(e) => Q(e.target.value)}
          />
          <input
            aria-label="Filter by date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        {!rows.length && (
          <Empty
            title="No matching records"
            detail="Add a record or change the filters."
          />
        )}
        {rows
          .sort((a, b) =>
            String(a.data.date).localeCompare(String(b.data.date)),
          )
          .map((i) => (
            <Entry key={i.id} item={i} c={c} />
          ))}
      </section>
    </div>
  );
}
