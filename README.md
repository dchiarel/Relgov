# Acompanha

Acompanhamento legislativo da Fecomércio-RS: registro de contatos com parlamentares pelo
celular e alertas por e-mail quando um projeto acompanhado entra em pauta na ALRS, na
Câmara ou no Senado.

- Desenho: [2026-11-16-registro-e-alertas-design.md](2026-11-16-registro-e-alertas-design.md)
- Plano da etapa 1: [docs/superpowers/plans/2026-11-17-etapa-1-registro-e-alerta.md](docs/superpowers/plans/2026-11-17-etapa-1-registro-e-alerta.md)
- Achados sobre as fontes: [docs/spike-pauta.md](docs/spike-pauta.md)

## Rodar no computador

Precisa de Node.js 22 ou mais novo. Não precisa instalar banco de dados.

```bash
npm install
cp .env.example .env.local
npm run db:migrate -- --allow seu-email@fecomercio-rs.org.br
npm run dev
```

Abra http://localhost:3000, peça o link de acesso e copie o link que aparece no terminal
(sem SMTP configurado, o e-mail é só escrito ali).

Para carregar os parlamentares e rodar a rotina de pauta à mão:

```bash
curl -H "Authorization: Bearer troque-este-valor" http://localhost:3000/api/cron/legislators
curl -H "Authorization: Bearer troque-este-valor" http://localhost:3000/api/cron/agenda
```

## Testes

```bash
npm test          # unidade e integração (banco em memória)
npm run test:e2e  # ponta a ponta no Chrome, em tela de celular
```

## Acesso

Só entra quem estiver na tabela `allowed_emails`. O primeiro administrador é autorizado com
`--allow` no comando de migração; os demais, pelo mesmo comando ou direto no banco:

```sql
insert into allowed_emails (email, role) values ('pessoa@fecomercio-rs.org.br', 'team');
```

Tirar o e-mail da tabela encerra o acesso na hora, inclusive de sessões abertas.

## Carga inicial de projetos

Em Projetos → Administração → Importar. Planilha CSV com três colunas, separadas por `;`
ou `,`, com ou sem cabeçalho:

```
casa;projeto;responsavel
ALRS;PL 418/2026;ana@fecomercio-rs.org.br
Câmara;PEC 8/2025;
Senado;PLP 12/2026;bia@fecomercio-rs.org.br
```

O responsável precisa ter entrado no aplicativo ao menos uma vez. As ementas são
preenchidas pela rotina diária (30 por dia).

## Fontes oficiais

- **Câmara e Senado:** dados abertos, pauta de comissões e plenário.
- **ALRS:** plenário pela página pública do portal. As pautas das **comissões da ALRS são
  lançadas à mão** na tela "Em pauta": os projetos delas só existem em PDF, num servidor que
  recusa download automático, e o aplicativo não contorna essa recusa.

## Publicar

Ver [deploy/setup.md](deploy/setup.md).
