"use client";

import { useState } from "react";

const initials = (name: string) =>
  name
    .replace(/^(dep(utad[oa])?|sen(ador[a]?)?)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Foto oficial do parlamentar; sem foto (ou se ela falhar), as iniciais. */
export function LegislatorAvatar({
  id,
  name,
  size = 40,
  className = "",
  photo = true,
}: {
  id: string;
  name: string;
  size?: number;
  className?: string;
  /** false: só as iniciais (stakeholders e colegas não têm foto oficial). */
  photo?: boolean;
}) {
  const [failed, setFailed] = useState(!photo);
  const box = { width: size, height: size };
  if (failed) {
    return (
      <span
        aria-hidden
        style={{ ...box, fontSize: Math.max(11, size * 0.36) }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand ${className}`}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- imagem servida pelo próprio aplicativo, com cache
    <img
      src={`/fotos/parlamentares/${id}`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      // Se a imagem já falhou antes de a página ganhar vida (React), o onError não dispara.
      ref={(img) => {
        if (img && img.complete && img.naturalWidth === 0) setFailed(true);
      }}
      style={box}
      className={`shrink-0 rounded-full bg-sunken object-cover object-top ring-1 ring-line ${className}`}
    />
  );
}
