import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Rendu dynamique classique : chaque page lit la base à la requête. Les « cache components »
  // (obligatoires dans la prochaine version majeure) seront activés quand l'app sera stabilisée.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  serverExternalPackages: ["pg"],
};

export default nextConfig;
