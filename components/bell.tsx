"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBell } from "@tabler/icons-react";

/** Sino com a contagem de avisos não lidos. Atualiza a cada mudança de página e ao voltar para a aba. */
export function Bell({ variant }: { variant: "icon" | "bar" }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/avisos/contagem", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { count: 0 }))
        .then((d: { count: number }) => alive && setCount(d.count))
        .catch(() => {});
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [pathname]);

  const label = count ? `Avisos: ${count} não ${count > 1 ? "lidos" : "lido"}` : "Avisos";
  const badge = count > 0 && (
    <span className="absolute top-1.5 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-none font-semibold text-white tabular">
      {count > 99 ? "99+" : count}
    </span>
  );

  if (variant === "icon") {
    return (
      <Link href="/avisos" aria-label={label} title="Avisos" className="relative flex size-11 items-center justify-center rounded-control text-ink-soft hover:text-ink">
        <IconBell className="size-[22px]" stroke={1.75} />
        {badge}
      </Link>
    );
  }
  const active = pathname.startsWith("/avisos");
  return (
    <Link
      href="/avisos"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`relative flex h-10 items-center gap-3 rounded-control px-3 text-[14px] transition-colors duration-150 ${active ? "bg-brand-soft font-semibold text-brand" : "font-medium text-ink-soft hover:bg-sunken hover:text-ink"}`}
    >
      <IconBell className="size-[19px] shrink-0" stroke={1.75} />
      Avisos
      {count > 0 && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-xs font-semibold text-white tabular">{count > 99 ? "99+" : count}</span>
      )}
    </Link>
  );
}
