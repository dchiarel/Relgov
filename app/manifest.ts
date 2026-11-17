import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Acompanha",
    short_name: "Acompanha",
    description: "Acompanhamento legislativo: registros de contato e alertas de pauta.",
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
