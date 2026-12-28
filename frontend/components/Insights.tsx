import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import {
  Camera,
  ImagePlus,
  Mic,
  Volume2,
  Square,
  ArrowRight,
  X,
  CircleCheck,
} from "lucide-react";
import {
  api,
  Item,
  blank,
  Ctx,
  Prefs,
  today,
  num,
  net,
  money,
  error,
} from "@/lib/core";
import { photoForm, queue } from "@/lib/local";
import { MapView, Records, Empty } from "./Journal";
import { Button } from "./ui/button";
function Guide({
  finding,
  care,
  prevention,
}: {
  finding: string;
  care?: string;
  prevention?: string;
}) {
  const f = finding.toLowerCase();
  const base =
    "https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/";
  const blight = f.includes("early blight"),
    spot = f.includes("bacterial spot");
  let solution = care || "";
  let prevent = prevention || "";
  if (!solution) {
    if (blight) {
      solution =
        "Remove and destroy heavily spotted lower leaves away from the field. If widespread, confirm with a local adviser and consider approved protective bio-fungicides (e.g. Bacillus subtilis / Trichoderma) or labelled copper/mancozeb fungicides.";
      prevent =
        prevent ||
        "Apply mulch to stop soil splash, water only at the root zone in the morning, and maintain spacing for airflow.";
    } else if (spot) {
      solution =
        "Prune infected leaves only when foliage is dry; avoid handling wet plants. Ask an extension officer about labelled copper-based bactericides or bio-controls.";
      prevent =
        prevent ||
        "Use clean seed/transplants, avoid overhead irrigation, and rotate away from tomato/pepper for 2+ seasons.";
    } else if (f.includes("late blight")) {
      solution =
        "Immediately remove and bag/burn severely blighted leaves or plants to stop rapid spread in humid weather; consult a local agronomist promptly for targeted fungicide options.";
      prevent =
        prevent ||
        "Avoid evening overhead watering, increase airflow, and monitor neighbouring potato/tomato plots daily.";
    } else if (f.includes("leaf mold")) {
      solution =
        "Remove lower infected leaves carefully and improve air circulation; check with an adviser for approved foliar fungicides if humidity remains high.";
      prevent =
        prevent ||
        "Water at soil level early in the day and avoid dense canopy crowding.";
    } else if (f.includes("septoria") || f.includes("target spot")) {
      solution =
        "Strip spotted lower leaves, clear fallen debris, and consult a local adviser on protective bio-control or labelled fungicide sprays.";
      prevent =
        prevent ||
        "Mulch beneath plants, stake/trellis stems off the soil, and rotate crops.";
    } else if (f.includes("spider mite")) {
      solution =
        "Wash leaf undersides gently with water where practical and inspect with a hand lens; if severe, apply labelled neem/horticultural oil or consult an adviser for a selective miticide.";
      prevent =
        prevent ||
        "Reduce dust around field borders, avoid drought stress, and preserve natural predatory mites.";
    } else if (f.includes("curl") || f.includes("mosaic")) {
      solution =
        "Viral infections have no direct chemical cure—uproot and remove severely stunted plants early, and control sap-sucking whiteflies/aphids using yellow sticky traps or neem-based sprays.";
      prevent =
        prevent ||
        "Use virus-tolerant varieties, control whitefly/aphid vectors early, and wash hands/tools before touching healthy plants.";
    } else if (f.includes("healthy")) {
      solution =
        "Leaf appears healthy in this frame—no treatment needed right now.";
      prevent =
        prevent ||
        "Continue routine scouting of leaf undersides, balanced watering, and good field hygiene.";
    }
  }
  if (!solution && !prevent && !blight && !spot) return null;
  const article = blight
    ? "disease-management/early-blight-in-tomato-and-potato"
    : "disease-and-insect-management/bacterial-spot-of-tomato-and-pepper";
  return (
    <div className="tint stack">
      <b>Solution & cure steps</b>
      {solution && <p>{solution}</p>}
      {prevent && (
        <p>
          <b>Prevention:</b> {prevent}
        </p>
      )}
      {(blight || spot) && (
        <a
          className="link"
          target="_blank"
          rel="noreferrer"
          href={base + article}
        >
          University of Minnesota Extension · 19 Dec 2026 ↗
        </a>
      )}
      <small>
        Follow product labels for exact dosage and confirm with a local KVK or
        agricultural adviser before spraying.
      </small>
    </div>
  );
}
const quickCrops = [
  "Tomato",
  "Potato",
  "Bell pepper",
  "Rice",
  "Chili",
  "Cotton",
  "Maize",
  "Wheat",
];
const quickSymptoms = [
  "Yellow spots",
  "Brown/black lesions",
  "Curled leaves",
  "Powdery coating",
  "Wilting",
  "Insect damage",
];
export function Doctor({ c }: { c: Ctx }) {
  const [file, F] = useState<File>(),
    [src, S] = useState(""),
    [msg, M] = useState(""),
    [busy, B] = useState(""),
    [open, O] = useState(""),
    [crop, setCrop] = useState<string | null>(null),
    [notes, setNotes] = useState("");
  const activeCrop = crop ?? (c.field?.data.crop || "");
  const id = useRef(""),
    gallery = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const observations = c.rows.filter((x) => x.kind === "observation");
  function choose(f?: File) {
    const allowedMime = [
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "image/png",
    ];
    const allowedExt = /\.(jpe?g|png|webp)$/i;
    if (
      f &&
      ((!allowedMime.includes(f.type.toLowerCase()) &&
        !(f.type === "" && allowedExt.test(f.name))) ||
        f.size > 8388608)
    ) {
      M("Choose a JPEG, PNG or WebP up to 8 MB.");
      return;
    }
    if (src) URL.revokeObjectURL(src);
    id.current = crypto.randomUUID();
    F(f);
    S(f ? URL.createObjectURL(f) : "");
    M("");
  }
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  async function analyze(i: string, force = false) {
    B("Screening photo…");
    M("");
    try {
      await api("analyze/" + i + (force ? "?force=1" : ""), {});
      await c.refresh();
      O(i);
    } catch (e) {
      M("Photo saved. " + error(e));
    } finally {
      B("");
    }
  }
  return (
    <div className="stack">
      <section className="card stack">
        <h2>Check a leaf</h2>
        <p>
          {c.config.gemini
            ? "Hybrid screening with Google Gemini (all crops) and local ONNX (tomato, potato, bell pepper)."
            : "Local screening for tomato, potato and bell pepper. Your photo stays on your FarmMate server. You can keep a photo note for any crop."}
        </p>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return M("Select a photo first.");
            const form = e.currentTarget,
              data = Object.fromEntries(new FormData(form));
            const meta = JSON.stringify({
              ...data,
              crop: activeCrop.trim(),
              notes: notes.trim(),
              name: activeCrop.trim() || "Leaf observation",
              date: today(),
              parent: c.field?.id,
              id: id.current,
            });
            const auto =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "scan";
            B("Saving image…");
            try {
              if (c.offline) {
                if (c.user.prefs.offline !== "yes")
                  throw Error(
                    "Enable trusted-device drafts while online first.",
                  );
                await queue({
                  path: "photo",
                  payload: { file, meta },
                  owner: c.user.id,
                });
                c.notify("Photo queued for private storage only");
              } else {
                const item = await api<Item>(
                  "photo",
                  photoForm({ file, meta }),
                );
                await c.refresh();
                O(item.id);
                if (auto) await analyze(item.id);
              }
              F(undefined);
              S("");
              setCrop(null);
              setNotes("");
              form.reset();
            } catch (err) {
              M(error(err));
            } finally {
              B("");
            }
          }}
        >
          <input
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            ref={gallery}
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            hidden
            type="file"
            capture="environment"
            accept="image/*"
            ref={camera}
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div
            className="drop stack"
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0]);
            }}
            onDragOver={(e) => e.preventDefault()}
          >
            {src ? (
              <div className="relative">
                <Image
                  alt="Selected leaf"
                  src={src}
                  unoptimized
                  width={320}
                  height={200}
                />
                <button
                  type="button"
                  className="round remove"
                  aria-label="Remove photo"
                  onClick={() => choose()}
                >
                  <X />
                </button>
              </div>
            ) : (
              <>
                <ImagePlus size={32} />
                <p>Drop a clear leaf photo here</p>
                <small>JPG, PNG or WebP · 8 MB max</small>
              </>
            )}
            <div className="row wrap">
              <button
                className="soft"
                type="button"
                onClick={() => gallery.current?.click()}
              >
                <ImagePlus size={16} />
                {file ? "Replace" : "Gallery"}
              </button>
              <button
                type="button"
                className="soft"
                onClick={() => camera.current?.click()}
              >
                <Camera size={16} />
                Camera
              </button>
            </div>
          </div>
          <div className="grid2">
            <label>
              Crop (optional)
              <input
                name="crop"
                value={activeCrop}
                onChange={(e) => setCrop(e.target.value)}
                placeholder="e.g. Tomato, Rice, Chili"
              />
            </label>
            <label>
              Crop cycle
              <input name="cycle" placeholder="Season or planting date" />
            </label>
          </div>
          <div className="row wrap">
            {quickCrops.map((name) => (
              <button
                type="button"
                key={name}
                className="soft"
                onClick={() => setCrop(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <label>
            Symptoms (optional)
            <textarea
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Spots, curling, wilting, underside powder..."
            />
          </label>
          <div className="row wrap">
            {quickSymptoms.map((tag) => (
              <button
                type="button"
                key={tag}
                className="soft"
                onClick={() =>
                  setNotes((prev) =>
                    prev.toLowerCase().includes(tag.toLowerCase())
                      ? prev
                      : prev
                        ? prev.trim() + ", " + tag
                        : tag,
                  )
                }
              >
                + {tag}
              </button>
            ))}
          </div>
          <small>
            Save to{" "}
            {c.field?.data.name ||
              "personal journal · choose a field above to link this photo"}
          </small>
          <div className="row wrap">
            <Button disabled={!!busy || c.offline || !file} value="scan">
              Analyze crop
            </Button>
            <Button variant="secondary" disabled={!file || !!busy} value="save">
              Save photo note
            </Button>
          </div>
          {busy && <b>{busy}</b>}
          {msg && (
            <div role="alert" className="warn">
              {msg}
            </div>
          )}
        </form>
      </section>
      <h2>Observation history</h2>
      {!observations.length && <p>No photos saved in this selection.</p>}
      <div className="grid2">
        {observations.map((i) => {
          const a = i.data.analysis;
          return (
            <section key={i.id} className="card stack">
              <Image
                unoptimized
                src={"/api/photo/" + i.id}
                className="leafImg"
                width={440}
                height={200}
                alt={i.data.name}
              />
              <div className="between">
                <h3>{i.data.name}</h3>
                <small>{i.data.date}</small>
              </div>
              <p>
                {i.data.notes} {String(i.data.outcome || "")}
              </p>
              {a ? (
                <>
                  <h3>{a.finding}</h3>
                  <small>
                    {a.cause ? `${a.cause} · ` : ""}
                    {a.source}
                    {a.confidence != null ? ` · ${a.confidence}% confidence` : ""}
                    {" · "}green pixels {a.green}%
                  </small>
                  <p>{a.detail}</p>
                  <Guide
                    finding={a.finding}
                    care={a.care}
                    prevention={a.prevention}
                  />
                  <details open={open === i.id}>
                    <summary>Review & follow-up</summary>
                    {!!a.questions?.length && (
                      <ul>
                        {a.questions.map((question, idx) => (
                          <li key={idx}>{question}</li>
                        ))}
                      </ul>
                    )}
                    {!!a.alternatives?.length && (
                      <p>Other possibilities · {a.alternatives.join(", ")}</p>
                    )}
                    <p>
                      These are visual matches. A non-leaf image can also
                      trigger a match. No product label has been verified for
                      this field.
                    </p>
                    <button className="link" onClick={() => c.go("expert")}>
                      Ask an expert <ArrowRight size={15} />
                    </button>
                  </details>
                </>
              ) : (
                <Button disabled={!!busy} onClick={() => analyze(i.id)}>
                  Screen saved photo
                </Button>
              )}
              <div className="row wrap">
                {a && (
                  <button
                    className="link"
                    disabled={!!busy || c.offline}
                    onClick={() => analyze(i.id, true)}
                  >
                    Re-analyze
                  </button>
                )}
                <button className="link" onClick={() => c.edit(i)}>
                  Edit follow-up
                </button>
                <button className="link" onClick={() => c.remove(i)}>
                  Delete
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
type Layer = {
  name: string;
  box: number[];
  image: string;
  mean?: number;
  min?: number;
  max?: number;
  coverage: number;
  pixels: number;
  date: string;
};
export function Sky({ c }: { c: Ctx }) {
  const [dates, D] = useState<{ date: string; cloud: number }[]>([]),
    [band, B] = useState("NDVI"),
    [at, T] = useState(0),
    [msg, M] = useState(""),
    [a, A] = useState<Layer>(),
    [b, H] = useState<Layer>(),
    [ratio, R] = useState(50);
  const f = c.field;
  async function get(date?: string) {
    M("Requesting observation…");
    try {
      const d = { field: f?.id, layer: band, date };
      if (date) {
        const layer = await api<Layer>("sky", d);
        H(a?.name === layer.name ? a : undefined);
        A(layer);
        await c.refresh();
        M("");
      } else {
        const ds = await api<{ date: string; cloud: number }[]>("sky", d);
        D(ds);
        M(ds.length ? "" : "No observations over the last 90 days.");
      }
    } catch (e) {
      M(error(e));
    }
  }
  return (
    <div className="stack">
      <section className="card stack">
        <h2>{f?.data.name || "Explore the map"}</h2>
        <MapView
          c={c}
          center={c.point}
          points={f?.data.points}
          all={!f}
          sat
          overlay={a}
        />
        <p>
          Satellite shows a background mosaic. Select a saved field in the
          header for dated observations.
        </p>
      </section>
      <section className="card stack">
        <h2>Vegetation history</h2>
        {!f?.data.points?.length ? (
          <>
            <p>
              Choose a field with a drawn boundary to analyze clear pixels
              inside it.
            </p>
            <button
              className="link"
              onClick={() => (f ? c.edit(f) : c.go("farms"))}
            >
              Map a field →
            </button>
          </>
        ) : !c.config.satellite ? (
          <p>
            Connect Copernicus credentials on the server for dated Sentinel-2
            analysis. The basemap above works independently.
          </p>
        ) : (
          <>
            <Button onClick={() => get()}>Find Sentinel-2 images</Button>
            {!!dates.length && (
              <>
                <input
                  type="range"
                  aria-label="Date"
                  min={0}
                  max={dates.length - 1}
                  value={at}
                  onChange={(e) => T(num(e.target.value))}
                />
                <select value={at} onChange={(e) => T(num(e.target.value))}>
                  {dates.map((d, i) => (
                    <option key={i} value={i}>
                      {d.date} · scene cloud {d.cloud ?? "unknown"}%
                    </option>
                  ))}
                </select>
                <select value={band} onChange={(e) => B(e.target.value)}>
                  {["RGB", "NDVI", "EVI", "NDWI", "NDMI"].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <Button onClick={() => get(dates[at]?.date)}>Show layer</Button>
              </>
            )}
          </>
        )}
        <small>
          NDVI and EVI · vegetation. NDWI · green vs near-infrared for open
          water. NDMI · near-infrared vs shortwave infrared for canopy moisture.
          Orange to green indicates lower to higher values, from −1 to +1.
          Cloud, shade and bare soil can change results.
        </small>
        {msg && <p>{msg}</p>}
        {a && (
          <>
            <p>
              Copernicus · {a.date} · {a.name} · 10 m grid · {a.coverage}%
              usable · {a.pixels} pixels · range {a.min}–{a.max} · mean {a.mean}
            </p>
            {b && (
              <>
                <div className="comparison">
                  <Image
                    alt="Earlier selection"
                    unoptimized
                    fill
                    src={b.image}
                  />
                  <Image
                    unoptimized
                    fill
                    src={a.image}
                    style={{ clipPath: "inset(0 " + (100 - ratio) + "% 0 0)" }}
                    alt="Current selection"
                  />
                </div>
                <input
                  type="range"
                  aria-label="Compare observations"
                  value={ratio}
                  onChange={(e) => R(num(e.target.value))}
                />
                <small>Compare with {b.date}</small>
              </>
            )}
          </>
        )}
        {c.rows
          .filter((i) => i.kind === "satellite")
          .map((i) => (
            <p key={i.id}>
              {i.data.date} · {i.data.name} · mean {String(i.data.mean ?? "—")}
            </p>
          ))}
      </section>
    </div>
  );
}
export function Markets({ c }: { c: Ctx }) {
  const [rows, S] = useState<Prefs[]>([]),
    [msg, M] = useState(""),
    [price, P] = useState(""),
    [qty, Q] = useState(""),
    [fee, F] = useState("");
  return (
    <div className="stack">
      <section className="card stack">
        <h2>Mandi reports</h2>
        {c.config.market ? (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              M("Searching…");
              S([]);
              try {
                const r = await api<Prefs[]>(
                  "market",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                S(r);
                M(
                  r.length
                    ? "Latest reported · up to 100 matches"
                    : "No matching prices.",
                );
              } catch (e) {
                M(error(e));
              }
            }}
          >
            <div className="grid3">
              {[
                "commodity",
                "state",
                "district",
                "market",
                "variety",
                "grade",
                "arrival_date",
              ].map((k) => (
                <label key={k}>
                  {k === "arrival_date" ? "Arrival (DD/MM/YYYY)" : k}
                  <input required={k === "commodity"} name={k} />
                </label>
              ))}
            </div>
            <Button>Check prices</Button>
          </form>
        ) : (
          <div className="stack">
            <p>
              Set <code>DATA_GOV_API_KEY</code> in <code>backend/.env</code> (or
              run <code>python setup_apis.py</code>) for in-app AGMARKNET
              reports. You can check live rates on the official portals below or
              compare your own quotes in the calculator.
            </p>
            <div className="row wrap">
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href="https://agmarknet.gov.in/"
              >
                AGMARKNET portal ↗
              </a>
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href="https://enam.gov.in/web/dashboard/trade-data"
              >
                e-NAM live prices ↗
              </a>
            </div>
          </div>
        )}
        <a
          className="link"
          target="_blank"
          rel="noreferrer"
          href="https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070"
        >
          Data.gov.in · daily mandi prices
        </a>
        {msg}
        <div className="scroll">
          {rows.map((r, i) => (
            <button
              key={i}
              className="tint"
              onClick={() => P(String(r.modal_price ?? ""))}
            >
              <b>
                {r.market} · {r.commodity}
              </b>
              <small>
                {r.variety} · {r.grade} · {r.arrival_date}
              </small>
              <p>Min / modal / max</p>₹{r.min_price} / {r.modal_price} /{" "}
              {r.max_price} per quintal
              {c.rows.some(
                (x) =>
                  x.kind === "watch" &&
                  x.data.name.toLowerCase() ===
                    String(r.commodity || "").toLowerCase() &&
                  (!x.data.market || x.data.market === r.market) &&
                  num(x.data.threshold) <= num(r.modal_price),
              ) && <b>Target reached</b>}
            </button>
          ))}
        </div>
      </section>
      <section className="card stack">
        <h2>Net return calculator</h2>
        <div className="grid3">
          {["₹ per quintal", "Quantity (kg)", "Fees & transport (₹)"].map(
            (n, i) => (
              <label key={n}>
                {n}
                <input
                  type="number"
                  min="0"
                  value={[price, qty, fee][i]}
                  onChange={(e) => [P, Q, F][i](e.target.value)}
                />
              </label>
            ),
          )}
        </div>
        <h3>
          {price && qty
            ? money(net(num(price), num(qty), num(fee))) +
              " net · " +
              money(num(price) / 100) +
              "/kg"
            : "Enter a quote and quantity"}
        </h3>
      </section>
      <Records kind="watch" c={c} />
    </div>
  );
}
interface Recognition {
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
}
export function Chat({ c }: { c: Ctx }) {
  const [q, Q] = useState(""),
    [text, T] = useState(""),
    [busy, B] = useState(false),
    [ai, A] = useState(Boolean(c.config.ai)),
    [rec, R] = useState<Recognition>(),
    [msg, M] = useState("");
  const lang = c.user.prefs.language || "en",
    locale = lang + "-IN";
  function listen() {
    if (rec) {
      rec.stop();
      return;
    }
    const w = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech)
      return M("Speech is unavailable in this browser. Use text instead.");
    const r = new Speech();
    r.lang = locale;
    r.onresult = (e) => T(e.results[0][0].transcript);
    r.onend = () => R(undefined);
    r.onerror = () => M("Microphone unavailable. Check permission or type.");
    R(r);
    r.start();
  }
  if (!c.field)
    return (
      <div className="card">
        <Empty
          title="Choose a field first"
          detail="Use the selector above to keep conversations in one field."
          label="Manage fields"
          onClick={() => c.go("farms")}
        />
      </div>
    );
  return (
    <div className="stack">
      <form
        className="card stack"
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          M("");
          try {
            const d = Object.fromEntries(new FormData(e.currentTarget));
            await api("chat", {
              ...d,
              ai,
              name: text,
              field: c.field?.id,
              lang:
                ({ te: "Telugu", hi: "Hindi", ta: "Tamil" } as Prefs)[lang] ||
                "English",
            });
            await c.refresh();
            T("");
          } catch (e) {
            M(error(e));
          } finally {
            B(false);
          }
        }}
      >
        <h2>Ask about {c.field.data.name}</h2>
        <p>
          Journal lookup lists recent tasks or matches “soil”, “photo”, “water”,
          “crop” and “money”.{" "}
          {c.config.ai
            ? ""
            : "Configure Google Gemini or Ollama for generative answers."}
        </p>
        {c.config.ai && (
          <label className="row">
            <input
              type="checkbox"
              checked={ai}
              onChange={(e) => A(e.target.checked)}
            />{" "}
            {c.config.gemini ? "Use Google Gemini" : "Use Ollama"}
          </label>
        )}
        {ai && (
          <>
            <select name="photo">
              <option value="">No image</option>
              {c.rows
                .filter((x) => x.kind === "observation")
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.data.name} · {x.data.date}
                  </option>
                ))}
            </select>
            <label className="row">
              <input type="checkbox" name="consent" required />
              Send my question, recent field entries and any chosen image to{" "}
              {c.config.gemini
                ? "Google Gemini"
                : "the configured Ollama server"}
              .
            </label>
          </>
        )}
        <textarea
          placeholder="What needs attention today?"
          value={text}
          onChange={(e) => T(e.target.value)}
          required
        />
        <div className="between">
          <button type="button" className="soft" onClick={listen}>
            <Mic size={16} />
            {rec ? "Stop" : "Speak"}
          </button>
          <Button disabled={busy}>
            {busy ? "Checking…" : "Ask"}
            <ArrowRight size={16} />
          </Button>
        </div>
        <small>Voice input may use your browser’s speech service.</small>
        {msg && <p className="warn">{msg}</p>}
      </form>
      <input
        value={q}
        placeholder="Search history"
        onChange={(e) => Q(e.target.value)}
      />
      {c.rows
        .filter(
          (x) =>
            x.kind === "chat" &&
            JSON.stringify(x.data).toLowerCase().includes(q.toLowerCase()),
        )
        .map((i) => (
          <section className="card stack" key={i.id}>
            <h3>{i.data.name}</h3>
            <p className="answer">{i.data.answer}</p>
            <small>{i.data.source}</small>
            <div className="row">
              <button
                className="soft"
                onClick={() => {
                  if (!window.speechSynthesis)
                    return M("Voice playback unavailable");
                  speechSynthesis.cancel();
                  const s = new SpeechSynthesisUtterance(i.data.answer);
                  s.lang = locale;
                  speechSynthesis.speak(s);
                }}
              >
                <Volume2 size={16} />
                Read
              </button>
              <button
                className="icon"
                aria-label="Stop reading"
                onClick={() => window.speechSynthesis?.cancel()}
              >
                <Square size={15} />
              </button>
              <button className="link" onClick={() => c.remove(i)}>
                Delete
              </button>
            </div>
          </section>
        ))}
    </div>
  );
}
