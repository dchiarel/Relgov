import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RelGov Fecomércio-RS",
    short_name: "RelGov",
    description: "Relações governamentais da Fecomércio-RS: registros de contato, alertas de pauta, votos e notas técnicas.",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f5f8",
    theme_color: "#1b5595",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
