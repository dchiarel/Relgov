import Link from "next/link";
import { Fragment } from "react";

export type MentionTarget = { name: string; href?: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mostra o texto com "@Nome" destacado (e com link, quando a pessoa tem página). */
export function MentionText({ text, people }: { text: string; people: MentionTarget[] }) {
  const named = people.filter((p) => p.name.trim()).sort((a, b) => b.name.length - a.name.length);
  if (!named.length || !text.includes("@")) return <>{text}</>;
  const re = new RegExp(`@(${named.map((p) => escape(p.name)).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    out.push(text.slice(last, at));
    const who = named.find((p) => p.name.toLowerCase() === m[1].toLowerCase());
    const cls = "rounded-sm bg-brand-soft px-0.5 font-medium text-brand-deep";
    out.push(
      who?.href ? (
        <Link key={at} href={who.href} className={`${cls} hover:underline`}>
          {m[0]}
        </Link>
      ) : (
        <span key={at} className={cls}>
          {m[0]}
        </span>
      ),
    );
    last = at + m[0].length;
  }
  out.push(text.slice(last));
  return (
    <>
      {out.map((n, i) => (
        <Fragment key={i}>{n}</Fragment>
      ))}
    </>
  );
}
