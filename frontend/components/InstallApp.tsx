"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<{ outcome: string }> };
let pendingInstall: InstallEvent | undefined;
const updated = "farmmate-install-change";
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pendingInstall = event as InstallEvent;
    window.dispatchEvent(new Event(updated));
  });
  window.addEventListener("appinstalled", () => {
    pendingInstall = undefined;
    window.dispatchEvent(new Event(updated));
  });
}

export default function InstallApp() {
  const [mode, setMode] = useState<"hide" | "ios" | "menu" | "install">("hide");
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)");
    function check() {
      const apple =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const installed =
        standalone.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone;
      setMode(
        installed || !window.isSecureContext
          ? "hide"
          : pendingInstall
            ? "install"
            : apple
              ? "ios"
              : "menu",
      );
    }
    check();
    window.addEventListener(updated, check);
    standalone.addEventListener("change", check);
    return () => {
      window.removeEventListener(updated, check);
      standalone.removeEventListener("change", check);
    };
  }, []);
  if (mode === "hide") return null;
  return (
    <div>
      <button
        className="link"
        type="button"
        aria-expanded={help}
        onClick={async () => {
          if (!pendingInstall) return setHelp(!help);
          const event = pendingInstall;
          pendingInstall = undefined;
          window.dispatchEvent(new Event(updated));
          try {
            const result = await event.prompt();
            setHelp(result?.outcome !== "accepted");
          } catch {
            setHelp(true);
          }
        }}
      >
        <Download size={17} />{" "}
        {mode === "install" ? "Install FarmMate" : "How to install FarmMate"}
      </button>
      {help && (
        <p role="status">
          {mode === "ios"
            ? "In Safari, tap Share, then Add to Home Screen and Add."
            : "Open the browser menu and choose Install app or Add to Home screen, if available. You can also keep using this website."}
        </p>
      )}
    </div>
  );
}
