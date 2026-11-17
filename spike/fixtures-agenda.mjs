// Gera amostras reais e enxutas de pauta para os testes (tests/fixtures).
import { writeFileSync } from 'node:fs'
const UA = 'acompanha-fecomercio-rs/0.1', F = 'tests/fixtures/'
const j = async (u, init = {}) => (await fetch(u, { ...init, headers: { 'User-Agent': UA, Accept: 'application/json', ...(init.headers ?? {}) } })).json()
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])
const w = (n, o) => writeFileSync(F + n, typeof o === 'string' ? o : JSON.stringify(o, null, 1))
const [from, to] = process.argv.slice(2)

// Câmara: 3 eventos (1 deliberativo com pauta, 1 sem pauta, 1 não deliberativo) e a pauta do primeiro
const C = 'https://dadosabertos.camara.leg.br/api/v2'
const ev = await j(`${C}/eventos?dataInicio=${from}&dataFim=${to}&itens=100&ordem=ASC&ordenarPor=dataHoraInicio`)
const delib = ev.dados.filter((e) => /Deliberativa/.test(e.descricaoTipo) && !/Não Deliberativa/.test(e.descricaoTipo))
let comPauta, pauta
for (const e of delib) { const p = await j(`${C}/eventos/${e.id}/pauta`); if (p.dados.some((i) => i.proposicaoRelacionada_) && p.dados.some((i) => i.relator)) { comPauta = e; pauta = p; break } }
const semPauta = delib.find((e) => e.id !== comPauta.id)
const naoDelib = ev.dados.find((e) => /Audiência|Solene/.test(e.descricaoTipo))
const slim = (e) => ({ ...e, descricao: (e.descricao ?? '').slice(0, 80) })
w('camara-eventos.json', { dados: [comPauta, semPauta, naoDelib].map(slim), links: [{ rel: 'self', href: 'x' }] })
const comRel = pauta.dados.find((i) => i.proposicaoRelacionada_), comRelator = pauta.dados.find((i) => i.relator && i !== comRel)
pauta.dados = [comRelator, comRel].filter(Boolean).map((i) => ({ ...i, textoParecer: null }))
w('camara-pauta.json', pauta)
w('camara-pauta-vazia.json', { dados: [], links: [] })
console.log('camara', comPauta.id, comPauta.dataHoraInicio, comPauta.orgaos[0].sigla, pauta.dados.map((i) => i.titulo + ' | rel=' + (i.proposicaoRelacionada_ ? i.proposicaoRelacionada_.siglaTipo + ' ' + i.proposicaoRelacionada_.numero + '/' + i.proposicaoRelacionada_.ano : '-') + ' | relator=' + (i.relator?.nome ?? '-')))

// Senado: 2 reuniões de comissão (uma com PL) e 2 sessões de plenário (uma com matéria)
const S = 'https://legis.senado.leg.br/dadosabertos'
const com = await j(`${S}/comissao/agenda/${from.replaceAll('-', '')}/${to.replaceAll('-', '')}.json`)
const rs = arr(com.AgendaReuniao.reunioes.reuniao)
const hasPl = (r) => arr(r.partes).some((p) => arr(p.itens).some((i) => /^(PL|PLP|PEC) /.test(i.nome)))
const r1 = rs.find(hasPl)
r1.partes = arr(r1.partes).map((p) => ({ ...p, itens: arr(p.itens).slice(0, 3).map((i) => ({ codigo: i.codigo, tipo: i.tipo, ordem: i.ordem, nome: i.nome, relatorio: i.relatorio, siglaRelatorio: i.siglaRelatorio, relatores: i.relatores, relator: i.relator, doma: i.doma && { idProcesso: i.doma.idProcesso } })) }))
const r2 = rs.find((r) => !hasPl(r)); if (r2) r2.partes = arr(r2.partes).map((p) => ({ ...p, itens: arr(p.itens).slice(0, 1) }))
com.AgendaReuniao.reunioes.reuniao = [r1, r2].filter(Boolean)
w('senado-comissoes.json', com)
console.log('senado com', r1.codigo, r1.dataInicio, r1.colegiados.sigla, arr(r1.partes).flatMap((p) => arr(p.itens).map((i) => i.nome)), 'chaves item', Object.keys(arr(rs.find(hasPl).partes).flatMap((p) => arr(p.itens))[0] ?? {}).join(','))
const plen = await j(`${S}/plenario/agenda/mes/${from.replaceAll('-', '')}.json`)
const ss = arr(plen.AgendaPlenario.Sessoes.Sessao)
const s1 = ss.find((s) => s.Materias), s2 = ss.find((s) => !s.Materias)
if (s1) s1.Materias.Materia = arr(s1.Materias.Materia).slice(0, 2).map((m) => ({ CodigoMateria: m.CodigoMateria, SiglaMateria: m.SiglaMateria, NumeroMateria: m.NumeroMateria, AnoMateria: m.AnoMateria, Ementa: (m.Ementa ?? '').slice(0, 120), Parecer: (m.Parecer ?? '').slice(0, 200) }))
plen.AgendaPlenario.Sessoes.Sessao = [s1, s2].filter(Boolean).map((s) => { const { Evento, ...rest } = s; return rest })
w('senado-plenario.json', plen)
console.log('senado plen', s1?.CodigoSessao, s1?.Data, s1?.Hora, arr(s1?.Materias?.Materia).map((m) => m.SiglaMateria + ' ' + m.NumeroMateria + '/' + m.AnoMateria))

// ALRS: bloco de dados da página /legislativo, com 2 itens por lista
const html = await (await fetch('https://ww4.al.rs.gov.br/legislativo', { headers: { 'User-Agent': UA } })).text()
const m = html.match(/<script type="application\/json" data-drupal-selector="drupal-settings-json">(.*?)<\/script>/s)
const d = JSON.parse(m[1]).alergs_opine_proposicoes
for (const k of Object.keys(d)) if (Array.isArray(d[k]?.lista)) d[k].lista = d[k].lista.slice(0, 2)
w('alrs-legislativo.html', `<html><body><script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ alergs_opine_proposicoes: d })}</script></body></html>`)
console.log('alrs', JSON.stringify(d.proposicoesOrdemDia.lista.map((p) => [p.dthOrdemDia, p.siglaTipoProposicao, p.nroProposicao, p.anoProposicao])), JSON.stringify(d.proposicoesOrdemDiaSessao.lista.map((p) => [p.dthOrdemDiaSessao, p.siglaTipoProposicao, p.nroProposicao, p.anoProposicao])))
