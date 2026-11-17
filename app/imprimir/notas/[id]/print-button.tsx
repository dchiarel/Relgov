"use client";

import { IconPrinter } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button type="button" onClick={() => window.print()} icon={<IconPrinter stroke={1.75} />}>
      Imprimir ou salvar em PDF
    </Button>
  );
}
