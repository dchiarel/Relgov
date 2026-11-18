import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { DemoBanner } from "@/components/demo-banner";

// IBM Plex Sans: institucional sem ser burocrática, boa leitura em telas pequenas e acentuação
// completa do português. Uma só família, em quatro pesos.
const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "RelGov Fecomércio-RS", template: "%s · RelGov" },
  description: "RelGov Fecomércio-RS: relações governamentais, com registros de contato, alertas de pauta, votos e notas técnicas.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1b5595",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${plex.variable} h-full`}>
      <body className="min-h-full">
        <DemoBanner />
        {children}
      </body>
    </html>
  );
}
