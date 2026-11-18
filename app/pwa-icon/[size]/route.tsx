import { ImageResponse } from "next/og";

const SIZES = new Set([192, 512]);
const BLUE = "#1b5595";
const GOLD = "#c69532";

/** Ícone do aplicativo instalado: a mesma marca da tela (quadrado azul, filete dourado). */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BLUE, color: "#ffffff" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.5, fontWeight: 600 }}>R</div>
        <div style={{ height: Math.round(size * 0.09), background: GOLD }} />
      </div>
    ),
    { width: size, height: size },
  );
}
