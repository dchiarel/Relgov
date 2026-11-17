// Spike descartável: leitura de pauta da ALRS (portal ww4.al.rs.gov.br).
// Cliente identificado, uma página por vez, com pausa. Diante de recusa, para.
// Uso: node spike/alrs.mjs [caminho]
const UA = 'acompanha-fecomercio-rs/0.1'
const BASE = 'https://ww4.al.rs.gov.br'
const path = process.argv[2] ?? '/legislativo'
const RX = /<script type="application\/json" data-drupal-selector="drupal-settings-json">(.*?)<\/script>/s

const r = await fetch(BASE + path, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR' } })
console.log(`GET ${path} → HTTP ${r.status}`)
if (!r.ok) {
  console.log('Recusa ou erro. Parando aqui, sem novas tentativas.')
  process.exit(1)
}
const html = await r.text()
console.log('tamanho:', html.length)

const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
const interessantes = [...new Set(links.filter((l) => /comiss|pauta|agenda|ordem|reuni/i.test(l)))]
console.log('links com comissão/pauta/agenda:', interessantes.slice(0, 40))

const m = html.match(RX)
if (!m) {
  console.log('Sem bloco de dados do Drupal nesta página.')
  process.exit(0)
}
const settings = JSON.parse(m[1])
console.log('chaves do bloco:', Object.keys(settings))
const dados = settings.alergs_opine_proposicoes ?? {}
for (const [k, v] of Object.entries(dados)) {
  const lista = v?.lista
  console.log(`- ${k}: ${Array.isArray(lista) ? lista.length + ' itens' : typeof v}`)
}
for (const k of ['proposicoesOrdemDia', 'proposicoesOrdemDiaSessao']) {
  const lista = dados[k]?.lista ?? []
  if (lista.length) console.log(`\nAMOSTRA ${k}:\n` + JSON.stringify(lista[0], null, 1).slice(0, 1800))
}

// Agenda de comissões: o mesmo serviço público que a página /institucional/agenda-de-eventos chama.
const br = (d) => d.toISOString().slice(0, 10).split('-').reverse().join('/')
const hoje = new Date()
const fim = new Date(hoje.getTime() + 14 * 864e5)
await new Promise((ok) => setTimeout(ok, 1500))
const ra = await fetch(`${BASE}:5000/listarAgendaReunioes`, {
  method: 'POST',
  headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
  body: JSON.stringify({ dataInicial: br(hoje), dataFinal: br(fim), paginaAtual: 1 }),
})
console.log(`\nPOST :5000/listarAgendaReunioes → HTTP ${ra.status}`)
if (ra.ok) {
  const { lista = [] } = await ra.json()
  for (const x of lista)
    console.log(`${x.dthInicioReuniao} ${x.horaInicioReuniao} ${x.codComissao} — publicada em ${x.dthPublicacaoAgenda ?? 'ainda não'}`)
}
