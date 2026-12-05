"use client";

/** Última barreira: falha no próprio esqueleto do aplicativo. Sem dependências, para não falhar de novo. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "48px 16px", color: "#1d2330" }}>
        <div style={{ maxWidth: 384, margin: "0 auto" }}>
          <h1 style={{ fontSize: 20, fontWeight: 600 }}>Algo deu errado</h1>
          <p style={{ fontSize: 14, lineHeight: 1.6, color: "#4a5263" }}>
            Não foi possível abrir o RelGov agora. Tente de novo em instantes; se continuar, avise quem administra o sistema.
          </p>
          <button
            onClick={() => retry()}
            style={{ marginTop: 16, height: 44, padding: "0 16px", border: 0, borderRadius: 8, background: "#1b5595", color: "#fff", fontSize: 15, fontWeight: 500 }}
          >
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}
