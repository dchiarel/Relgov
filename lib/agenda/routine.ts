/**
 * Partes da rotina da pauta. A completa (8h) lê a pauta, avisa e faz a manutenção (tramitação,
 * ementas pendentes, lembretes, sessões vencidas). As leituras do meio do dia (12h e 16h) usam
 * `?parte=pauta`: só a pauta e os avisos, para pegar o que a Câmara, o Senado e o Congresso
 * publicam em cima da hora. Os avisos só saem do que entrou, mudou ou saiu da pauta.
 */
export function agendaRoutineParts(url: URL): { upkeep: boolean } {
  return { upkeep: url.searchParams.get("parte") !== "pauta" };
}
