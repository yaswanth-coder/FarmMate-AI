import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import "./globals.css";
export const metadata = {
  title: "FarmMate AI · Your field journal",
  description: "Manage fields, crop observations and farming tasks.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/seed.svg", apple: "/seed-192.png" },
  appleWebApp: { capable: true, title: "FarmMate", statusBarStyle: "default" },
};
export const viewport = {
  themeColor: "#164933",
  width: "device-width",
  initialScale: 1,
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
