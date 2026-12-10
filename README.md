# RelGov Fecomércio-RS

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
npm run db:migrate -- --admin seu-email@fecomercio-rs.org.br --name "Seu Nome"
npm run dev
```

O comando de migração mostra uma senha provisória. Abra http://localhost:3000, entre com o
seu e-mail e essa senha, e troque-a pela sua. Sem SMTP configurado, os e-mails de alerta só
aparecem no terminal.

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

> **Acesso definitivo: conta Microsoft da empresa.** O RelGov vai entrar com a conta Microsoft
> corporativa (Microsoft Entra ID, antigo Azure AD), o mesmo acesso seguro do CMS antigo. O
> projeto está apenas aguardando a TI registrar o aplicativo no Azure da Fecomércio-RS para
> fazer essa troca (o que a TI precisa entregar está em `deploy/setup.md`, "Acesso pela conta
> Microsoft"). Até lá, vale o login provisório com e-mail e senha descrito abaixo, restrito
> às pessoas cadastradas pelo administrador.

Login com e-mail e senha. O primeiro administrador é criado com `--admin` no comando de
migração, que mostra uma senha provisória. Os demais são cadastrados pelo próprio
aplicativo, em Projetos → Administração → Acessos, também com senha provisória.

- No primeiro acesso, a pessoa é obrigada a trocar a senha provisória.
- Depois de 5 senhas erradas seguidas, o e-mail fica bloqueado por 15 minutos.
- Quem esquecer a senha pede ao administrador, que define uma nova senha provisória na
  mesma tela. Isso encerra as sessões abertas da pessoa.
- Administrador que esqueceu a senha: rode de novo o comando de migração com `--admin`.
- Remover alguém encerra o acesso na hora, inclusive de sessões abertas.
- A sessão dura 30 dias. Trocar a senha encerra as outras sessões da pessoa.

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
