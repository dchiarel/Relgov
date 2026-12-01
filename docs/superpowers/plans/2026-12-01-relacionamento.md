# Relacionamento Implementation Plan

> **For agentic workers:** executar com superpowers:executing-plans (inline).

**Goal:** página `/relacionamento` com lista e mapa de calor do tempo desde o último contato com parlamentares e stakeholders.

**Architecture:** função pura de faixas/cores em `lib/relationship/heat.ts`; consulta em `lib/data/relationship.ts` (último contato concluído por pessoa, via `distinct on`); página server component.

**Tech Stack:** Next.js 16, Drizzle + PGlite, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-relacionamento-design.md`

## Global Constraints
- Azul até 60 dias; transição de 60 a 150; vermelho acima de 150.
- Só contatos com `status = 'done'` contam.
- Celular primeiro (375 px), sem rolagem horizontal.

## Review Focus
- Duas pessoas no mesmo contato: as duas recebem a data.
- Contato futuro não existe (validação recusa), mas contato de hoje = "hoje", 0 dias.
- Parlamentar de outro estado sem contato não aparece; com contato, aparece.
- Parlamentar/stakeholder inativo não aparece mesmo com contato.
- Contato em aberto ou cancelado não conta.

---

### Task 1: faixas e cores
**Files:** Create `lib/relationship/heat.ts`; Test `tests/unit/heat.test.ts`
**Produces:** `HEAT = { warmDays: 60, coldDays: 150 }`; `daysBetween(from: string, to: string): number`; `heatLevel(days: number | null): "quente" | "esfriando" | "frio" | "nunca"` (≤60 quente, ≤150 esfriando, >150 frio); `heatColor(days: number | null): string` (≤60 BLUE, ≥150 RED, 105 NEUTRAL, entre: `color-mix(in oklch, …)`; null → NEUTRAL); `sinceLabel(days): string` ("hoje", "ontem", "há N dias").
- [ ] testes → RED → implementar → GREEN → commit

### Task 2: consulta
**Files:** Create `lib/data/relationship.ts`; Test `tests/integration/relationship.test.ts`
**Produces:** `type RelGroup = "alrs" | "camara" | "senado" | "stakeholder"`; `type RelPerson = { id; name; sub; group: RelGroup; href; photo: boolean; lastDate: string | null; lastBy: string | null; days: number | null }`; `listRelationship(db, user, today): Promise<RelPerson[]>` ordenada (com contato: mais dias primeiro, depois nome; sem contato no fim, por nome); `filterRelationship(list, { group?, q? })` (busca sem acento).
Testes: as cinco linhas do Review Focus + ordem + autor do último contato.
- [ ] testes → RED → implementar → GREEN → commit

### Task 3: página e menu
**Files:** Create `app/(app)/relacionamento/page.tsx`; Modify `components/nav.tsx` (EXTRA: Relacionamento, `IconTemperature`).
Filtro por abas (links `?grupo=`), busca `?q=`, resumo, mapa (quadradinhos com âncora `#p-<id>`), lista com bolinha da cor e "há N dias · por Fulano", seção "Sem contato registrado".
- [ ] tsc + lint → commit

### Task 4: e2e
**Files:** Create `tests/e2e/relacionamento.spec.ts`: registrar contato com "Deputada Teste Fulana" e ver "hoje" na linha dela; "Deputado Teste Beltrano" na seção sem contato.
- [ ] rodar → commit
