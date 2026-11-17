// Spike descartável: leitura de pauta do Senado Federal (dados abertos).
// Uso: node spike/senado.mjs [dias]
const UA = 'acompanha-fecomercio-rs/0.1'
const BASE = 'https://legis.senado.leg.br/dadosabertos'
const dias = Number(process.argv[2] ?? 7)
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '')
const hoje = new Date()
const fim = new Date(hoje.getTime() + dias * 864e5)

async function get(path) {
  const r = await fetch(`${BASE}/${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${path}`)
  return r.json()
}
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])
const shape = (o, depth = 0) =>
  o && typeof o === 'object' && depth < 3
    ? Array.isArray(o)
      ? [`${o.length}×`, shape(o[0], depth + 1)]
      : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v, depth + 1)]))
    : typeof o

// Comissões
const com = await get(`comissao/agenda/${ymd(hoje)}/${ymd(fim)}.json`)
console.log('COMISSÕES — chaves de topo:', JSON.stringify(shape(com)).slice(0, 600))
const reunioes = arr(com?.AgendaReuniao?.reunioes?.reuniao ?? com?.reunioes?.reuniao ?? com?.AgendaReuniao?.Reunioes?.Reuniao)
console.log('reuniões:', reunioes.length)
const r0 = reunioes.find((r) => JSON.stringify(r).includes('ateria')) ?? reunioes[0]
console.log('AMOSTRA DE REUNIÃO (cortada):\n' + JSON.stringify(r0, null, 1).slice(0, 3500))

// Plenário
const plen = await get(`plenario/agenda/mes/${ymd(hoje)}.json`)
console.log('\nPLENÁRIO — forma:', JSON.stringify(shape(plen)).slice(0, 900))
console.log('AMOSTRA (cortada):\n' + JSON.stringify(plen, null, 1).slice(0, 2500))
