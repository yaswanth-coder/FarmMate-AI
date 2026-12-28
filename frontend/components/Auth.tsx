import { useState, useEffect, useRef } from "react";
import { api, Config, error, languages } from "@/lib/core";
import InstallApp from "./InstallApp";
import { Button } from "./ui/button";
import { ArrowUpRight, Leaf, MapPin, ScanLine } from "lucide-react";
type G = {
  accounts: {
    id: {
      initialize: (settings: {
        client_id: string;
        callback: (r: { credential: string }) => void;
      }) => void;
      renderButton: (el: HTMLElement, x: object) => void;
    };
  };
};
export default function Auth({
  config,
  refresh,
}: {
  config: Config;
  refresh: () => Promise<void>;
}) {
  const [mode, set] = useState(
      location.hash.startsWith("#reset=") ? "reset" : "login",
    ),
    [message, M] = useState(""),
    [busy, B] = useState(false),
    [sent, S] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!config.google) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => {
      const g = (window as Window & { google?: G }).google?.accounts.id;
      if (g && ref.current) {
        g.initialize({
          client_id: config.google,
          callback: async (d) => {
            try {
              await api("auth/google", d);
              await refresh();
            } catch (e) {
              M(error(e));
            }
          },
        });
        g.renderButton(ref.current, { theme: "outline" });
      }
    };
    document.head.append(script);
    return () => script.remove();
  }, [config.google, refresh]);
  const title: Record<string, string> = {
    login: "Welcome back",
    register: "Start your farm journal",
    forgot: "Recover your account",
    reset: "Choose a password",
    phone: "Sign in by phone",
  };
  return (
    <main className="auth">
      <div className="authPic">
        <div className="brand">
          <span className="logo" />
          FarmMate <em>AI</em>
        </div>
        <div>
          <span className="glass">
            <Leaf size={16} /> Your digital field journal
          </span>
          <h1>
            From first seed
            <br />
            to final harvest.
          </h1>
          <p>
            Map your land, follow crop health and plan the day’s work in one
            place.
          </p>
        </div>
        <div className="row wrap">
          <span className="glass">
            <MapPin size={16} />
            Field mapping
          </span>
          <span className="glass">
            <ScanLine size={16} />
            Leaf screening
          </span>
        </div>
      </div>
      <section>
        <div className="stack">
          <div className="brand">
            <span className="logo" />
            FarmMate <em>AI</em>
          </div>
          <h2>{title[mode]}</h2>
          {["register", "login"].includes(mode) && (
            <div className="segments">
              {["login", "register"].map((m) => (
                <button
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => {
                    set(m);
                    M("");
                  }}
                >
                  {m === "login" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>
          )}
          <form
            key={mode}
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              B(true);
              M("");
              try {
                const d = Object.fromEntries(new FormData(e.currentTarget));
                const r = await api<{ sent?: boolean }>("auth/" + mode, {
                  ...d,
                  token: location.hash.split("=")[1],
                });
                if (mode === "forgot" || mode === "reset") {
                  M(
                    mode === "reset"
                      ? "Password updated. Sign in again."
                      : config.localmail
                        ? "If registered, check private/mailbox.txt on your local server."
                        : "If registered, check your inbox.",
                  );
                  set("login");
                  history.replaceState({}, "", "/");
                } else if (r.sent) S(true);
                else await refresh();
              } catch (err) {
                M(error(err));
              } finally {
                B(false);
              }
            }}
          >
            {mode === "register" && (
              <>
                <label>
                  Your name
                  <input
                    required
                    name="name"
                    autoComplete="name"
                    placeholder="e.g. Yaswanth"
                  />
                </label>
                <label>
                  Preferred language
                  <select name="language" defaultValue="en">
                    {Object.entries(languages).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <details>
                  <summary>Optional contact and experience</summary>
                  <div className="stack">
                    <label>
                      Contact number
                      <input
                        name="contact"
                        type="tel"
                        autoComplete="tel"
                        maxLength={21}
                      />
                    </label>
                    <label>
                      Farming experience
                      <input
                        name="experience"
                        placeholder="e.g. 3 years growing rice"
                        maxLength={80}
                      />
                    </label>
                  </div>
                </details>
              </>
            )}
            {mode === "phone" ? (
              <>
                <label>
                  Phone number
                  <input required name="phone" type="tel" placeholder="+91…" />
                </label>
                {sent && (
                  <label>
                    One-time code
                    <input name="code" required />
                  </label>
                )}
              </>
            ) : (
              mode !== "reset" && (
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </label>
              )
            )}
            {!["phone", "forgot"].includes(mode) && (
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  placeholder={
                    mode === "login"
                      ? "Your password"
                      : "At least 10 characters"
                  }
                  minLength={10}
                  required
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
              </label>
            )}
            {mode === "login" && (
              <button
                className="link end"
                type="button"
                onClick={() => set("forgot")}
              >
                Forgot password?
              </button>
            )}
            {message && (
              <p role="status" className="warn">
                {message}
              </p>
            )}
            <Button disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "register"
                    ? "Create my account"
                    : mode === "forgot"
                      ? "Send reset link"
                      : mode === "reset"
                        ? "Save password"
                        : sent
                          ? "Verify code"
                          : "Send code"}
              <ArrowUpRight size={18} />
            </Button>
          </form>
          {mode !== "login" && mode !== "register" && (
            <button className="link" onClick={() => set("login")}>
              Back to sign in
            </button>
          )}
          {mode === "login" && config.phone && (
            <button className="link" onClick={() => set("phone")}>
              Use phone number
            </button>
          )}
          <div ref={ref} />
          <small>Private by default · You choose what to share.</small>
          <InstallApp />
        </div>
      </section>
    </main>
  );
}
