import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import {
  Ctx,
  api,
  error,
  download,
  csv,
  names,
  units,
  languages,
  stats,
  seasonData,
  areaLabel,
  money,
  num,
  today,
  blank,
} from "@/lib/core";
import InstallApp from "./InstallApp";
import { Button } from "./ui/button";
import { photoForm } from "@/lib/local";
export function Profile({ c }: { c: Ctx }) {
  const { user: u, config: cfg, t } = c,
    p = u.prefs;
  const [busy, B] = useState(false),
    [key, K] = useState(0);
  async function perform(action: string, payload: object = {}) {
    B(true);
    try {
      await api("profile/" + action, payload);
      if (action === "remove") {
        await c.signout();
        return;
      }
      await c.refresh();
      c.notify(
        action === "verify"
          ? cfg.localmail
            ? "Check server private/mailbox.txt"
            : "Check your inbox"
          : t("Save") + " ✓",
      );
    } catch (e) {
      c.notify(error(e));
    } finally {
      B(false);
    }
  }
  const bools = [
    ["offline", "Allow offline drafts on this trusted device"],
    ["large", "Larger text"],
    ["still", "Reduce movement"],
    ["tasks", "Task reminders"],
    ["weather", "Weather notices"],
    ["inventory", "Inventory alerts"],
    ["follow", "Follow-up reminders"],
    ["push", "Browser alerts while open · 7am to 8pm"],
    ["emailAlerts", "Allow email digests"],
  ];
  return (
    <div className="stack">
      <section className="card stack">
        <div className="between wrap">
          <div>
            <h2>{u.name}</h2>
            <small>
              {u.email} · {u.verified ? "Verified" : "Unverified"}
            </small>
          </div>
          <button className="soft" onClick={c.signout}>
            {t("Sign out")}
          </button>
        </div>
        <InstallApp />
        {!u.verified && (
          <button className="link" onClick={() => perform("verify")}>
            Resend verification {cfg.localmail ? "to local server mailbox" : ""}
          </button>
        )}
        <label>
          Change photo
          <input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                await api(
                  "photo",
                  photoForm({
                    file: f,
                    meta: JSON.stringify({
                      kind: "profile",
                      name: "Profile",
                      id: crypto.randomUUID(),
                    }),
                  }),
                );
                await c.refresh();
                c.notify("Photo saved");
              } catch (e) {
                c.notify(error(e));
              }
            }}
          />
        </label>
        <form
          key={key}
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget),
              next = { ...p, ...Object.fromEntries(data) } as Record<
                string,
                string
              >;
            for (const [k] of bools) next[k] = data.has(k) ? "yes" : "no";
            if (
              next.push === "yes" &&
              (!("Notification" in window) ||
                (await Notification.requestPermission()) !== "granted")
            ) {
              next.push = "no";
              c.notify("Browser notifications disabled");
            }
            await perform("save", { name: next.name, prefs: next });
          }}
        >
          <div className="grid2">
            <label>
              {t("Name")}
              <input
                name="name"
                defaultValue={u.name}
                maxLength={80}
                required
              />
            </label>
            <label>
              {t("Language")}
              <select name="language" defaultValue={p.language}>
                {Object.entries(languages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Contact number
              <input
                type="tel"
                name="contact"
                defaultValue={p.contact}
                maxLength={21}
                autoComplete="tel"
              />
            </label>
            <label>
              Farming experience
              <input
                name="experience"
                defaultValue={p.experience}
                maxLength={80}
              />
            </label>
            <label>
              Area unit
              <select name="unit" defaultValue={p.unit}>
                {Object.keys(units).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Theme
              <select name="theme" defaultValue={p.theme}>
                {["light", "dark", "system", "nature"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Default farm
              <select name="farm" defaultValue={p.farm}>
                <option value="all">All farms</option>
                {c.farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.data.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="button" className="link" onClick={() => c.go("farms")}>
            Manage locations and field pins →
          </button>
          <h3>Privacy, access & reminders</h3>
          {bools.map(([k, v]) => (
            <label key={k} className="row">
              <input
                type="checkbox"
                name={k}
                defaultChecked={
                  p[k]
                    ? p[k] === "yes"
                    : ["weather", "tasks", "inventory", "follow"].includes(k)
                }
              />
              {v}
            </label>
          ))}
          <small>
            Photo notes stay private until you delete them. Offline drafts are
            stored in this browser. Sync before signing out.
          </small>
          <div className="row">
            <Button disabled={busy}>{t("Save")}</Button>
            <button className="soft" type="button" onClick={() => K(key + 1)}>
              {t("Cancel")}
            </button>
          </div>
        </form>
        {p.emailAlerts === "yes" && (
          <button
            className="link"
            onClick={async () => {
              try {
                await api("digest", {});
                c.notify(
                  cfg.localmail ? "Digest saved in local mailbox" : "Sent",
                );
              } catch (e) {
                c.notify(error(e));
              }
            }}
          >
            Email pending tasks
          </button>
        )}
      </section>
      <section className="card stack">
        <h2>Connections</h2>
        {[
          ["Google Maps", !!cfg.googleMaps],
          ["Google Weather", cfg.googleWeather],
          ["WeatherAPI.com", cfg.weatherapi],
          ["Google Geocoding", cfg.geocoding],
          ["Satellite analysis", cfg.satellite],
          ["Mandi prices", cfg.market],
          ["Google Gemini", cfg.gemini],
          ["Ollama", cfg.ollama],
          ["MQTT", cfg.mqtt],
          ["Google sign-in", cfg.google],
          ["Phone OTP", cfg.phone],
        ].map(([k, v]) => (
          <div key={String(k)} className="between">
            <span>{k}</span>
            <small>{v ? "Configured · unverified" : "Setup needed"}</small>
          </div>
        ))}
        <small>
          Leaf screening runs locally. Weather and location search use online
          services. Manage paired devices in Sensors.
        </small>
      </section>
      <section className="card stack">
        <h2>Account & data</h2>
        <div className="between wrap">
          <p>{u.sessions.length} active sessions</p>
          <button className="link" onClick={() => perform("revoke")}>
            Sign out other sessions
          </button>
        </div>
        <button
          className="link"
          onClick={() =>
            download(
              JSON.stringify({ profile: u, records: c.items }, null, 2),
              "farmmate.json",
            )
          }
        >
          Download private data · JSON
        </button>
        {!u.email.endsWith(".invalid") &&
          ["password", "remove"].map((k) => (
            <details key={k}>
              <summary>
                {k === "remove" ? "Delete account" : "Change password"}
              </summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    k !== "remove" ||
                    confirm("Permanently remove all private records and posts?")
                  )
                    perform(
                      k,
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                }}
              >
                <label>
                  Current password
                  <input type="password" name="password" required />
                </label>
                {k === "remove" ? (
                  <label>
                    Type DELETE
                    <input required name="confirm" />
                  </label>
                ) : (
                  <label>
                    New password
                    <input type="password" name="new" minLength={10} required />
                  </label>
                )}
                <Button variant={k === "remove" ? "danger" : "primary"}>
                  {k === "remove" ? "Delete account" : "Change password"}
                </Button>
              </form>
            </details>
          ))}
      </section>
    </div>
  );
}
export function Reports({ c }: { c: Ctx }) {
  const [from, F] = useState(""),
    [to, T] = useState(""),
    [kind, K] = useState(""),
    [season, Season] = useState("");
  const rows = c.rows.filter((x) => {
    const d =
      x.data.date || new Date(x.stamp * 1000).toISOString().slice(0, 10);
    return (
      (!season || x.data.cycle === season) &&
      (!from || d >= from) &&
      (!to || d.slice(0, 10) <= to) &&
      (!kind || x.kind === kind)
    );
  });
  const { income, expense } = stats(rows),
    area = c.rows
      .filter((x) => x.kind === "field")
      .reduce((a, i) => a + num(i.data.area), 0);
  return (
    <section className="card stack">
      <div className="row wrap noprint">
        <button
          className="soft"
          onClick={() => {
            F(today());
            T(today());
          }}
        >
          Today
        </button>
        <button
          className="soft"
          onClick={() => {
            F(today().slice(0, 7) + "-01");
            T(today());
          }}
        >
          This month
        </button>
        <button
          className="soft"
          onClick={() => {
            F("");
            T("");
          }}
        >
          All dates
        </button>
      </div>
      <div className="grid3">
        <label>
          From
          <input type="date" value={from} onChange={(e) => F(e.target.value)} />
        </label>
        <label>
          Through
          <input type="date" value={to} onChange={(e) => T(e.target.value)} />
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => K(e.target.value)}>
            <option value="">All records</option>
            {Array.from(new Set(c.rows.map((i) => i.kind))).map((k) => (
              <option key={k} value={k}>
                {names[k] || k}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Season
        <select value={season} onChange={(e) => Season(e.target.value)}>
          <option value="">All seasons</option>
          {seasonData(c.rows).map((s) => (
            <option key={s.name}>{s.name}</option>
          ))}
        </select>
      </label>
      <h2>
        {rows.length} records · {areaLabel(area, c.user.prefs.unit)}
      </h2>
      <p>
        Income {money(income)} · Expenses {money(expense)} · Net{" "}
        {money(income - expense)}{" "}
        {area > 0
          ? " · Cost per acre " + money((expense * 4046.8564224) / area)
          : ""}
      </p>
      {income > 0 && (
        <p>Net margin {(((income - expense) / income) * 100).toFixed(1)}%</p>
      )}
      {seasonData(rows).map((s) => (
        <div key={s.name} className="tint">
          <b>{s.name}</b>
          <p>
            Harvest {s.actual} kg · Income {money(s.income)} · Costs{" "}
            {money(s.expense)} · Net {money(s.net)}
          </p>
        </div>
      ))}
      <div className="row wrap noprint">
        <Button
          onClick={() => download(csv(rows), "farm-report.csv")}
          disabled={!rows.length}
        >
          Export CSV
        </Button>
        <button className="soft" onClick={() => window.print()}>
          Print / PDF
        </button>
      </div>
      {rows.map((i) => (
        <div className="entry" key={i.id}>
          <small>
            {i.data.date} · {names[i.kind] || i.kind}
          </small>
          <b>{i.data.name}</b>
          <p>
            {Object.entries(i.data)
              .filter(
                ([key, v]) =>
                  !["name", "date", "token_hash", "nonce", "origin"].includes(
                    key,
                  ) &&
                  typeof v !== "object" &&
                  v !== "",
              )
              .map(([k, v]) => k + " " + v)
              .join(" · ")}{" "}
            {i.data.analysis?.finding}
          </p>
        </div>
      ))}
    </section>
  );
}
type Post = {
  id: string;
  mine: boolean;
  kind: string;
  data: {
    name: string;
    price: string;
    quantity: string;
    town: string;
    contact: string;
    notes: string;
    image: boolean;
    likes: number;
    comments?: string[];
    answer?: string;
    status: string;
    flagged?: boolean;
    hidden?: boolean;
  };
};
export function Board({ c, kind }: { c: Ctx; kind: string }) {
  const [rows, S] = useState<Post[]>([]),
    [edit, E] = useState<Post>(),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  const load = useCallback(async () => {
    try {
      S((await api<Post[]>("board")).filter((i) => i.kind === kind));
    } catch (e) {
      M(error(e));
    }
  }, [kind]);
  useEffect(() => {
    let live = true;
    api<Post[]>("board")
      .then((res) => {
        if (live) S(res.filter((i) => i.kind === kind));
      })
      .catch((e) => {
        if (live) M(error(e));
      });
    return () => {
      live = false;
    };
  }, [kind]);
  const expert = kind === "expert",
    listing = kind === "listing";
  async function act(i: Post, action: string, text?: string | null) {
    if (
      text === null ||
      (action === "delete" && !confirm("Withdraw this post?"))
    )
      return;
    try {
      await api("board/" + i.id, { action, text });
      await load();
    } catch (e) {
      M(error(e));
    }
  }
  return (
    <div className="stack">
      {expert && (
        <section className="card stack">
          <h2>Official resources</h2>
          <a className="link" href="https://pmkisan.gov.in/">
            PM-KISAN · launched 24 February 2019 ↗
          </a>
          <a className="link" href="https://pmfby.gov.in/">
            PMFBY crop insurance · check season dates ↗
          </a>
          <a className="link" href="https://kvk.icar.gov.in/">
            Find your Krishi Vigyan Kendra ↗
          </a>
          <small>
            Check current eligibility and local dates with the official portal.
          </small>
        </section>
      )}
      {expert && !c.user.experts ? (
        <div className="card stack">
          <p>
            No reviewer is connected. Save the question in your private notes.
          </p>
          <Button onClick={() => c.edit(blank("note", c.field?.id))}>
            Save a draft
          </Button>
        </div>
      ) : (
        <form
          className="card stack"
          key={edit?.id || "new"}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              file = f.get("file"),
              g = new FormData();
            f.delete("file");
            if (file instanceof File && file.size) g.append("file", file);
            g.append(
              "payload",
              JSON.stringify({ ...Object.fromEntries(f), kind, id: edit?.id }),
            );
            try {
              B(true);
              await api("board", g);
              E(undefined);
              form.reset();
              M("Saved");
              await load();
            } catch (e) {
              M(error(e));
            } finally {
              B(false);
            }
          }}
        >
          <label>
            {listing
              ? "Produce"
              : expert
                ? "Question for reviewer"
                : "Post title"}
            <input name="name" required defaultValue={edit?.data.name} />
          </label>
          {listing && (
            <div className="grid2">
              {(["price", "quantity", "town", "contact"] as const).map(
                (k, i) => (
                  <label key={k}>
                    {
                      [
                        "Price and unit",
                        "Quantity",
                        "Approximate location",
                        "Public contact",
                      ][i]
                    }
                    <input required name={k} defaultValue={edit?.data[k]} />
                  </label>
                ),
              )}
            </div>
          )}
          <label>
            Details
            <textarea name="notes" defaultValue={edit?.data.notes} />
          </label>
          <label>
            Optional photo
            <input type="file" accept="image/*" name="file" />
          </label>
          <label className="row">
            <input name="confirm" required type="checkbox" />
            Share only these details and photo with{" "}
            {expert ? "assigned reviewers" : "all FarmMate members"}.
          </label>
          <Button disabled={busy}>
            {edit
              ? "Update"
              : expert
                ? "Submit question"
                : "Publish to members"}
          </Button>
        </form>
      )}
      {msg && <p>{msg}</p>}
      {rows.map((i) => (
        <article key={i.id} className="card stack">
          <h2>{i.data.name}</h2>
          {i.data.image && (
            <Image
              alt="Shared photo"
              width={320}
              height={180}
              unoptimized
              src={"/api/board/" + i.id + "/image"}
            />
          )}
          <p>{i.data.notes}</p>
          <p>
            {i.data.quantity} {i.data.price} {i.data.town} {i.data.contact}
          </p>
          {expert ? (
            <p>
              {i.data.status} · {i.data.answer}
            </p>
          ) : (
            <small>Member content · unverified</small>
          )}
          {i.data.comments?.map((v, n) => (
            <p className="line" key={n}>
              {v}
            </p>
          ))}
          <div className="row wrap">
            {kind === "community" && (
              <>
                <button className="soft" onClick={() => act(i, "likes")}>
                  Like · {i.data.likes}
                </button>
                <button
                  className="link"
                  onClick={() => act(i, "comments", prompt("Add a comment"))}
                >
                  Comment
                </button>
              </>
            )}
            {i.mine && (
              <>
                <button
                  className="link"
                  onClick={() => {
                    E(i);
                    window.scrollTo(0, 0);
                  }}
                >
                  Edit
                </button>
                <button className="link" onClick={() => act(i, "delete")}>
                  Withdraw
                </button>
              </>
            )}
            {!expert && (
              <button className="link" onClick={() => act(i, "flags")}>
                Report
              </button>
            )}
            {c.user.reviewer &&
              (expert ? (
                <button
                  className="link"
                  onClick={() =>
                    act(
                      i,
                      "answer",
                      prompt("Reply or leave blank to mark reviewing"),
                    )
                  }
                >
                  Review
                </button>
              ) : (
                <button className="link" onClick={() => act(i, "hide")}>
                  {i.data.flagged ? "Reported · " : ""}
                  {i.data.hidden ? "Restore" : "Hide"}
                </button>
              ))}
          </div>
        </article>
      ))}
    </div>
  );
}
