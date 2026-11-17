// Spike descartável: leitura de pauta da Câmara dos Deputados (dados abertos).
// Uso: node spike/camara.mjs [dias]
const UA = 'acompanha-fecomercio-rs/0.1'
const BASE = 'https://dadosabertos.camara.leg.br/api/v2'
const dias = Number(process.argv[2] ?? 7)
const iso = (d) => d.toISOString().slice(0, 10)
const hoje = new Date()
const fim = new Date(hoje.getTime() + dias * 864e5)

async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`)
  return r.json()
}

const ev = await get(`${BASE}/eventos?dataInicio=${iso(hoje)}&dataFim=${iso(fim)}&itens=100&ordem=ASC&ordenarPor=dataHoraInicio`)
const delib = ev.dados.filter((e) => /Deliberativa|Deliberação/.test(e.descricaoTipo) && !/Não Deliberativa/.test(e.descricaoTipo))
console.log(`eventos: ${ev.dados.length}; deliberativos: ${delib.length}; próxima página: ${ev.links.some((l) => l.rel === 'next')}`)

let amostra = null
let comPauta = 0
let itens = 0
for (const e of delib) {
  const p = await get(`${BASE}/eventos/${e.id}/pauta`)
  if (p.dados.length) comPauta++
  itens += p.dados.length
  const org = e.orgaos.map((o) => o.sigla).join(',')
  console.log(`${e.dataHoraInicio} ${org.padEnd(10)} ${e.descricaoTipo} — itens: ${p.dados.length} (evento ${e.id}, ${e.situacao})`)
  if (!amostra && p.dados.length) amostra = { evento: e.id, item: p.dados[0] }
}
console.log(`\ncom pauta publicada: ${comPauta}/${delib.length}; itens: ${itens}`)
console.log('\nAMOSTRA DE ITEM:\n' + JSON.stringify(amostra, null, 1))
