import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Primeira barreira: sem cookie de sessão, vai para o login.
// A verificação de verdade (sessão válida, e-mail autorizado) é feita por requireUser().
export function proxy(request: NextRequest) {
  if (!request.cookies.has("session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/cron/|api/saude|api/whatsapp/webhook(?:/|$)|m/|pwa-icon/|manifest.webmanifest|_next/|favicon.ico).*)"],
};
