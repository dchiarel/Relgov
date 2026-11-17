import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand";

/** Moldura das telas fora do aplicativo (login, troca de senha). */
export function AuthFrame({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center px-4 py-10 sm:justify-center">
      <div className="w-full max-w-[24rem]">
        <div className="mb-8">
          <Wordmark />
        </div>
        <div className="rounded-panel border border-line bg-surface p-6 shadow-panel sm:p-7">
          <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">{title}</h1>
          {intro && <div className="mt-1.5 text-sm leading-relaxed text-ink-soft">{intro}</div>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-5 text-sm">{footer}</div>}
      </div>
    </div>
  );
}
