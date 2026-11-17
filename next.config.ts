import type { NextConfig } from "next";

// Aplicativo interno: toda página depende do login, então nada é pré-renderizado
// nem guardado em cache entre usuários. Por isso cacheComponents fica desligado.
const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
