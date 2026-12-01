import Link from "next/link";
import { Fragment } from "react";
import { mentionSpans } from "@/lib/mentions";

export type MentionTarget = { name: string; href?: string };

/**
 * Mostra o texto com "@Nome" destacado (e com link, quando a pessoa tem página). Usa a mesma regra
 * do servidor: acento e maiúsculas não importam, e quando um nome começa outro vale o mais longo.
 */
export function MentionText({ text, people }: { text: string; people: MentionTarget[] }) {
  const spans = mentionSpans(
    text,
    people.map((p) => p.name),
  );
  if (!spans.length) return <>{text}</>;
  const cls = "rounded-sm bg-brand-soft px-0.5 font-medium text-brand-deep";
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const { start, end, index } of spans) {
    out.push(text.slice(last, start));
    const href = people[index].href;
    const label = text.slice(start, end);
    out.push(
      href ? (
        <Link key={start} href={href} className={`${cls} hover:underline`}>
          {label}
        </Link>
      ) : (
        <span key={start} className={cls}>
          {label}
        </span>
      ),
    );
    last = end;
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
