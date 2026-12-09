"use client";

import type { ReactNode } from "react";

/** Formulário que pede confirmação antes de enviar (descadastros e outras ações sem volta fácil). */
export function ConfirmForm({
  action,
  message,
  children,
  className,
}: {
  action: (fd: FormData) => void | Promise<void>;
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={action}
      className={className}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </form>
  );
}
