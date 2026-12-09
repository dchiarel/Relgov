import type { NextConfig } from "next";

// Aplicativo interno: toda página depende do login, então nada é pré-renderizado
// nem guardado em cache entre usuários. Por isso cacheComponents fica desligado.
// Proteções do navegador para todas as respostas. A política de conteúdo cobre o que não depende dos
// scripts do Next.js: não pode ser embutido em outro site, nem receber plugins, nem mandar
// formulários ou a base de endereços para fora. HSTS só vale quando o site está em HTTPS.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Figuras das notas técnicas vão até 5 MB; o padrão das ações de servidor é 1 MB.
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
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
