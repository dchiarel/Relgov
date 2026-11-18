"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Envia o formulário pela ação sem deixar o React 19 limpá-lo depois. Se o servidor recusar
 * (campo faltando, conflito), o que a pessoa preencheu continua na tela, inclusive listas de
 * escolha. Use junto com `action={action}`, que vale antes de o JavaScript carregar.
 */
export function keepFormOnSubmit(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}
