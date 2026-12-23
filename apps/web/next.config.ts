import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Fichiers publics (logo, icônes, affiches) : mis en cache un jour par le navigateur (Next ne pose pas de Cache-Control dessus).
  async headers() {
    return [{ source: "/:path*.(png|svg|ico|jpg|jpeg|webp|woff2)", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }];
  },
  // Rendu dynamique classique : chaque page lit la base à la requête. Les « cache components »
  // (obligatoires dans la prochaine version majeure) seront activés quand l'app sera stabilisée.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  serverExternalPackages: ["pg"],
  // Admin › Import : l'export JSON de l'ancienne app dépasse les 10 Mo autorisés par défaut à travers le proxy.
  experimental: { proxyClientMaxBodySize: "64mb" },
};

export default nextConfig;
