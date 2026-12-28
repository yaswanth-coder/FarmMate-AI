"use client";
import { useEffect, useCallback, useState, useRef } from "react";
import {
  LayoutDashboard,
  Map,
  CloudSun,
  ScanLine,
  Satellite,
  TrendingUp,
  CalendarDays,
  Droplets,
  FlaskConical,
  Wheat,
  Wallet,
  Package,
  Tractor,
  Beef,
  ChartNoAxesCombined,
  Bot,
  Settings,
  Search,
  Bell,
  Menu,
  X,
  LogOut,
  Sprout,
  Users,
  Store,
  Headphones,
  Radio,
  ChevronDown,
} from "lucide-react";
import {
  api,
  ApiError,
  Item,
  User,
  names,
  routes,
  Config,
  Ctx,
  Weather,
  error,
  today,
  num,
  stats,
} from "@/lib/core";
import { clear, load, getLocal, queue, translate } from "@/lib/local";
import Auth from "./Auth";
import { Dashboard, Editor, Records, Farms } from "./Journal";
import { Doctor, Markets, Sky, Chat } from "./Insights";
import { Forecast } from "./Weather";
import { Board, Profile, Reports } from "./More";
export function Loader() {
  return (
    <div className="loader">
      <Sprout size={42} />
      <b>FarmMate AI</b>
    </div>
  );
}
const icons = [
  LayoutDashboard,
  Map,
  Satellite,
  ScanLine,
  CloudSun,
  CalendarDays,
  Sprout,
  FlaskConical,
  Droplets,
  Wheat,
  TrendingUp,
  Wallet,
  Package,
  Tractor,
  Beef,
  Radio,
  ChartNoAxesCombined,
  Bot,
  Users,
  Store,
  Headphones,
  Settings,
  Bell,
];
export default function Shell({ initial }: { initial: string }) {
  const [state, set] = useState<{ user: User; items: Item[] }>(),
    [config, K] = useState<Config>(),
    [ready, R] = useState(false),
    [page, nav] = useState(initial),
    [drawer, D] = useState(false),
    [editing, E] = useState<Item | null>(null),
    [selected, choose] = useState(""),
    [message, M] = useState(""),
    [search, Q] = useState<string | null>(null),
    [offline, O] = useState(false),
    [sync, S] = useState(""),
    [weather, W] = useState<Weather>(),
    [weatherError, WE] = useState(""),
    [wave, reload] = useState(0);
  function select(value: string) {
    choose(value);
    if (state?.user) sessionStorage.setItem("selected-" + state.user.id, value);
  }
  function restore(data: { user: User; items: Item[] }) {
    const k = "selected-" + data.user.id,
      sel = sessionStorage.getItem(k) || "";
    if (sel === "all" || data.items.some((i) => i.id === sel)) choose(sel);
    else {
      choose("");
      sessionStorage.removeItem(k);
    }
    set(data);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((s: string) => {
    M(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => M(""), 4600);
  }, []);
  const go = useCallback((id: string) => {
    if (process.env.NODE_ENV === "development") {
      location.assign(id === "home" ? "/" : "/" + id);
      return;
    }
    history.pushState({}, "", id === "home" ? "/" : "/" + id + "/");
    nav(id);
    D(false);
    E(null);
    Q(null);
    window.scrollTo(0, 0);
  }, []);
  const refresh = useCallback(async () => {
    try {
      const data = await load();
      restore(data);
      O(false);
      S("");
    } catch (e) {
      if (e instanceof ApiError && e.code === 401) {
        await clear();
        set(undefined);
        choose("");
        S("");
        E(null);
        Q(null);
        return;
      }
      if (!navigator.onLine) {
        const data = await getLocal();
        if (data) {
          restore(data);
          O(true);
          return;
        }
      }
      S("Sync failed · " + error(e));
      throw e;
    }
  }, []);
  useEffect(() => {
    async function start() {
      try {
        if (location.hash.startsWith("#verify=")) {
          await api("auth/verify", { token: location.hash.split("=")[1] });
          history.replaceState({}, "", "/");
          notify("Email verified");
        }
        if (location.hash.startsWith("#reset=")) await api("auth/logout", {});
        const cfg = await api<Config>("config");
        K(cfg);
        localStorage.setItem("fm-config", JSON.stringify(cfg));
        if (!cfg.signedIn) {
          await clear();
          R(true);
          return;
        }
      } catch (e) {
        K(JSON.parse(localStorage.getItem("fm-config") || "null"));
        notify(error(e));
      }
      try {
        await refresh();
      } catch {
      } finally {
        R(true);
      }
    }
    void start();
    const pop = () => {
      const route = location.pathname.split("/")[1];
      nav(routes.includes(route) ? route : "home");
      E(null);
      D(false);
      Q(null);
    };
    const connect = () => {
      S("Syncing…");
      void refresh().catch((e) => notify(error(e)));
    };
    const lost = () => O(true);
    window.addEventListener("popstate", pop);
    window.addEventListener("online", connect);
    window.addEventListener("offline", lost);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .catch(() => notify("Offline shell unavailable"));
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", lost);
    };
  }, [notify, refresh]);
  const { items = [], user } = state || {};
  const prefs = user?.prefs || {},
    t = translate(prefs.language);
  const farms = items.filter((i) => i.kind === "farm"),
    fields = items.filter((i) => i.kind === "field");
  const chosen = selected || prefs.farm;
  const field = fields.find((i) => i.id === chosen),
    farm = farms.find((i) => i.id === (field?.parent || chosen));
  const rows = items.filter(
    (x) =>
      !farm ||
      x.id === farm.id ||
      (!field && x.parent === farm.id) ||
      (field
        ? x.parent === field.id || x.id === field.id
        : fields.some((f) => f.parent === farm.id && f.id === x.parent)),
  );
  const point = field?.data.pin || farm?.data.pin;
  const lon = point?.[0],
    lat = point?.[1];
  useEffect(() => {
    let live = true;
    async function get() {
      W(undefined);
      WE("");
      if (lon == null || lat == null) return;
      try {
        const next = await api<Weather>("weather?lon=" + lon + "&lat=" + lat);
        if (live) W(next);
      } catch (e) {
        if (live) WE(error(e));
      }
    }
    void get();
    const id = setInterval(get, 1800000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [lon, lat, wave]);
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme || "light";
    document.documentElement.lang = prefs.language || "en";
    document.documentElement.dataset.large = prefs.large;
    document.documentElement.dataset.still = prefs.still;
  }, [prefs.theme, prefs.language, prefs.large, prefs.still]);
  const alerts = rows.flatMap((x) => {
    const v = x.data;
    if (
      x.kind === "inventory" &&
      num(v.stock) < num(v.threshold) &&
      prefs.inventory !== "no"
    )
      return ["Low stock · " + v.name];
    if (
      x.kind === "tasks" &&
      !v.done &&
      String(v.date) <= today() &&
      prefs.tasks !== "no"
    )
      return ["Task due · " + v.name];
    const date = v.service || v.follow || v.vaccination || v.expiry;
    return date && String(date) <= today() && prefs.follow !== "no"
      ? ["Review · " + v.name + " · " + date]
      : [];
  });
  if (prefs.weather !== "no" && weather && !weather.stale) {
    if (weather.daily.precipitation_sum[0] >= 10)
      alerts.push("Rain forecast · review drainage");
    if (weather.current.wind_speed_10m >= 25)
      alerts.push("Strong wind · check equipment");
  }
  const alertBody = alerts.join("\n");
  useEffect(() => {
    if (
      !user ||
      !alertBody ||
      prefs.push !== "yes" ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    )
      return;
    const hour = new Date().getHours();
    if (hour < 7 || hour >= 20) return;
    const key = "shown-" + user.id + "-" + today();
    if (localStorage.getItem(key) !== alertBody.length.toString()) {
      try {
        new Notification("FarmMate AI", { body: alertBody.slice(0, 140) });
      } catch {}
      localStorage.setItem(key, String(alertBody.length));
    }
  }, [alertBody, prefs.push, user]);
  if (!ready) return <Loader />;
  if (!config)
    return (
      <main className="loader">
        Server unavailable
        <button className="btn" onClick={() => location.reload()}>
          Retry
        </button>
      </main>
    );
  const toast = message && (
    <div role="status" className="toast">
      {message}
    </div>
  );
  if (!user)
    return (
      <>
        <Auth config={config} refresh={refresh} />
        {toast}
      </>
    );
  async function mutate(item: Item) {
    if (offline) {
      if (
        prefs.offline !== "yes" ||
        !["note", "tasks", "finance"].includes(item.kind) ||
        item.version
      )
        throw Error(
          "Offline mode supports new notes, tasks and expenses on a trusted device.",
        );
      const count = await queue({
        path: "records",
        payload: { ...item, data: { ...item.data, nonce: item.id } },
        owner: user!.id,
      });
      S(count + " pending · reconnect to sync");
      notify("Draft queued on this device");
      return;
    }
    await api("records", item);
    await refresh();
    if (!item.version && (item.kind === "farm" || item.kind === "field")) {
      select(item.id);
    }
    notify("Saved");
  }
  async function remove(item: Item) {
    if (!confirm("Delete " + item.data.name + " and all linked records?"))
      return;
    try {
      await api(
        "records/" + item.id + "?version=" + item.version,
        undefined,
        "DELETE",
      );
      await refresh();
      notify("Deleted");
    } catch (e) {
      notify(error(e));
    }
  }
  async function signout() {
    try {
      if (offline) throw Error("Reconnect and sync before signing out.");
      await api("auth/logout", {});
      await clear();
      sessionStorage.removeItem("selected-" + user!.id);
      location.replace("/");
    } catch (e) {
      notify(error(e));
    }
  }
  const c: Ctx = {
    user,
    config,
    items,
    rows,
    farms,
    fields,
    farm,
    field,
    point,
    weather,
    weatherError,
    weatherReload: () => reload(wave + 1),
    offline,
    alerts,
    go,
    edit: E,
    select,
    mutate,
    remove,
    refresh,
    signout,
    notify,
    t,
  };
  const screens: Record<string, React.ReactNode> = {
    home: <Dashboard c={c} />,
    farms: <Farms c={c} />,
    satellite: <Sky key={chosen} c={c} />,
    doctor: <Doctor key={chosen} c={c} />,
    weather: <Forecast key={chosen} c={c} />,
    market: <Markets c={c} />,
    reports: <Reports c={c} />,
    copilot: <Chat c={c} />,
    settings: <Profile c={c} />,
    notifications: (
      <div className="card stack">
        {alerts.length
          ? alerts.map((a, i) => <p key={i}>{a}</p>)
          : "You’re all caught up."}
        <button className="link" onClick={() => go("settings")}>
          Alert preferences
        </button>
      </div>
    ),
  };
  function link(id: string, label?: string) {
    const Icon = icons[routes.indexOf(id)];
    return (
      <button
        key={id}
        className={id === page ? "active" : ""}
        onClick={() => go(id)}
      >
        <Icon size={19} />
        <span>{label || t(names[id])}</span>
      </button>
    );
  }
  return (
    <div className="shell">
      {drawer && (
        <button
          className="shade"
          aria-label="Close menu"
          onClick={() => D(false)}
        />
      )}
      <aside className={drawer ? "open" : ""}>
        <button className="brand" onClick={() => go("home")}>
          <span className="logo" />
          FarmMate <em>AI</em>
        </button>
        <nav>
          {routes.map((id, i) => (
            <div key={id}>
              {[0, 6, 11, 17].includes(i) && (
                <h6>
                  {
                    (
                      {
                        0: "WORKSPACE",
                        6: "CULTIVATION",
                        11: "MANAGEMENT",
                        17: "CONNECT",
                      } as Record<number, string>
                    )[i]
                  }
                </h6>
              )}
              {link(id)}
            </div>
          ))}
        </nav>
        <button className="person" onClick={() => go("settings")}>
          <Avatar c={c} />
          <span>
            {user.name}
            <small>{t("Profile")}</small>
          </span>
          <Settings size={17} />
        </button>
      </aside>
      <div className="main">
        <header>
          <button
            aria-label="Menu"
            className="mobile icon"
            onClick={() => D(true)}
          >
            <Menu />
          </button>
          <div className="selector">
            <Map size={18} />
            <select
              aria-label="Farm or field"
              value={chosen || "all"}
              onChange={(e) => select(e.target.value)}
            >
              <option value="all">{t("All farms")}</option>
              {farms.map((f) => (
                <optgroup label={f.data.name} key={f.id}>
                  <option value={f.id}>{f.data.name}</option>
                  {fields
                    .filter((g) => g.parent === f.id)
                    .map((g) => (
                      <option value={g.id} key={g.id}>
                        ↳ {g.data.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            <ChevronDown size={15} />
          </div>
          <div className="row">
            <button
              className="topSearch"
              aria-label="Search records"
              onClick={() => Q("")}
            >
              <Search size={18} />
              <span>Search farm journal</span>
            </button>
            <button
              aria-label="Notifications"
              className="icon relative"
              onClick={() => go("notifications")}
            >
              <Bell size={19} />
              {!!alerts.length && <i />}
            </button>
            <button
              className="desktop icon"
              aria-label="Sign out"
              onClick={signout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main>
          {(offline || sync) && (
            <div className="warn">
              {offline ? "Offline · " : ""}
              {sync}{" "}
              <button onClick={() => refresh().catch((e) => notify(error(e)))}>
                Retry sync
              </button>
            </div>
          )}
          {page !== "home" && (
            <div className="pageTitle">
              <h1>{t(names[page])}</h1>
              <small>
                {field?.data.name || farm?.data.name || t("All farms")}
              </small>
            </div>
          )}
          {screens[page] ||
            (["community", "listing", "expert"].includes(page) ? (
              <Board key={page} c={c} kind={page} />
            ) : (
              <Records key={page} c={c} kind={page} />
            ))}
        </main>
      </div>
      <footer>
        {link("home")}
        {link("satellite")}
        {link("farms", t("Farm"))}
        {link("copilot", "AI")}
        {link("settings")}
      </footer>
      {editing && <Editor key={editing.id} c={c} item={editing} />}
      {search !== null && (
        <div className="veil">
          <section className="modal stack">
            <div className="between">
              <h2>Search</h2>
              <button aria-label="Close" onClick={() => Q(null)}>
                <X />
              </button>
            </div>
            <input
              autoFocus
              value={search}
              onChange={(e) => Q(e.target.value)}
              placeholder="Pages, fields, records…"
            />
            {routes
              .filter((k) =>
                names[k].toLowerCase().includes(search.toLowerCase()),
              )
              .map((id) => (
                <button key={id} className="result" onClick={() => go(id)}>
                  {t(names[id])}
                </button>
              ))}
            {items
              .filter((x) =>
                JSON.stringify(x.data)
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((i) => (
                <button
                  className="result"
                  key={i.id}
                  onClick={() => {
                    select(
                      ["field", "farm"].includes(i.kind)
                        ? i.id
                        : i.parent || "all",
                    );
                    go(
                      (
                        {
                          field: "farms",
                          farm: "farms",
                          chat: "copilot",
                          observation: "doctor",
                          device: "sensors",
                          profile: "settings",
                          watch: "market",
                        } as Record<string, string>
                      )[i.kind] || i.kind,
                    );
                  }}
                >
                  {i.kind} · {i.data.name}
                </button>
              ))}
          </section>
        </div>
      )}
      {toast}
    </div>
  );
}
export function Avatar({ c }: { c: Ctx }) {
  const photo = c.items.find((x) => x.kind === "profile");
  return (
    <span
      className="avatar"
      style={
        photo ? { backgroundImage: "url(/api/photo/" + photo.id + ")" } : {}
      }
    >
      {!photo && c.user.name[0].toUpperCase()}
    </span>
  );
}
