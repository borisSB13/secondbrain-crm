import type { MetadataRoute } from "next";

/** Manifeste PWA : la version light s'installe sur Android (et sert de base à l'APK) et sur iOS (« Sur l'écran d'accueil »). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app", name: "SecondBrain CRM", short_name: "SecondBrain", description: "Chasse (cold call) et Events, version mobile du CRM SecondBrain",
    start_url: "/app?source=pwa", scope: "/", display: "standalone", orientation: "portrait", lang: "fr",
    background_color: "#183455", theme_color: "#183455",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "COLD CALL PARTY", url: "/app/chasse", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }, { name: "Events", url: "/events" }],
  };
}
