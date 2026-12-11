// Contas do tracker por oferta (puras, testadas em teste.mjs).
// Dados de mídia ficam em uma linha de `config` por oferta (id "meta:<cartão>"), vinda da planilha do
// Gerenciador de Anúncios ou da função meta-sync: { moeda, origem, atualizado, linhas: [...], publico: [...] }

import { dataVenda, diaDe, FUSO, soma, aquisicoes } from './metricas.js?v=20261211c';
import { resumo } from './tracker.js?v=20261211c';
export { diaDe } from './metricas.js?v=20261211c';
const div = (a, b) => (b > 0 ? a / b : null);

export const METRICAS = ['gasto', 'impressoes', 'alcance', 'cliques', 'visitas', 'ver_conteudo', 'checkouts', 'compras', 'video3s', 'thruplay'];
const TEXTOS = ['dia', 'campanha', 'campanha_id', 'conjunto', 'conjunto_id', 'anuncio', 'anuncio_id', 'idade', 'genero', 'posicionamento', 'pais', 'dispositivo', 'conta', 'veic_campanha', 'veic_conjunto', 'veic_anuncio', 'orc_campanha', 'orc_conjunto'];

/* ---------- planilha do Gerenciador ---------- */
const sem = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// cabeçalhos em português e inglês; a ordem de cada lista é a preferência
const COLUNAS = {
  conta: [/^nome da conta/, /^account name/],
  veic_campanha: [/^veiculacao da campanha/, /^campaign delivery/],
  veic_conjunto: [/^veiculacao do conjunto/, /^ad set delivery/],
  veic_anuncio: [/^veiculacao do anuncio/, /^ad delivery/],
  orc_campanha: [/^orcamento da campanha$/, /^campaign budget$/],
  orc_conjunto: [/^orcamento do conjunto de anuncios$/, /^ad set budget$/],
  dia: [/^dia$/, /^day$/, /^data$/, /^inicio dos relatorios/, /^reporting starts/],
  campanha: [/^nome da campanha/, /^campaign name/],
  campanha_id: [/^identificacao da campanha/, /^campaign id/],
  conjunto: [/^nome do conjunto de anuncios/, /^ad set name/],
  conjunto_id: [/^identificacao do conjunto/, /^ad set id/],
  anuncio: [/^nome do anuncio/, /^ad name/],
  anuncio_id: [/^identificacao do anuncio/, /^ad id/],
  gasto: [/^valor usado/, /^amount spent/],
  impressoes: [/^impressoes/, /^impressions/],
  alcance: [/^alcance/, /^reach/],
  cliques: [/^cliques de saida/, /^outbound clicks/, /^cliques no link/, /^link clicks/],
  visitas: [/^visualizacoes da pagina de destino/, /^landing page views/],
  ver_conteudo: [/^visualizacoes de conteudo/, /^content views/],
  checkouts: [/^finalizacoes de compra iniciadas/, /^checkouts initiated/],
  compras: [/^compras( no site)?$/, /^(website )?purchases$/],
  video3s: [/^reproducoes de video de 3 segundos/, /^3-second video plays/],
  thruplay: [/^thruplays/],
  idade: [/^idade/, /^age/],
  genero: [/^genero/, /^gender/],
  posicionamento: [/^posicionamento/, /^placement/],
  pais: [/^pais/, /^country/],
  dispositivo: [/^dispositivo/, /^plataforma do dispositivo/, /^impression device/, /^device platform/],
};

function celulas(texto) {
  const limpo = String(texto).replace(/^﻿/, '');
  const primeira = limpo.split('\n')[0];
  const sep = [',', ';', '\t'].sort((a, b) => primeira.split(b).length - primeira.split(a).length)[0];
  const linhas = [[]];
  let atual = '', aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (aspas) {
      if (c === '"' && limpo[i + 1] === '"') { atual += '"'; i++; } else if (c === '"') aspas = false; else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linhas.at(-1).push(atual); atual = ''; }
    else if (c === '\n') { linhas.at(-1).push(atual); atual = ''; linhas.push([]); }
    else if (c !== '\r') atual += c;
  }
  linhas.at(-1).push(atual);
  return linhas.filter(l => l.some(x => x.trim()));
}

export function numeroDe(texto, locale = 'pt-BR') {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : 0;
  let s = String(texto ?? '').replace(/[^\d.,-]/g, '');
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  } else if (locale === 'pt-BR') {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
  } else s = s.replace(/,/g, '');
  return Number(s) || 0;
}
const dataDe = s => {
  const br = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : (String(s).match(/^\d{4}-\d\d-\d\d/) || [''])[0];
};

export function lerPlanilha(texto) {
  const [cab, ...corpo] = celulas(texto);
  if (!cab) throw new Error('Arquivo vazio');
  const nomes = cab.map(sem), onde = {};
  for (const [campo, padroes] of Object.entries(COLUNAS)) {
    for (const p of padroes) { const i = nomes.findIndex(n => p.test(n)); if (i >= 0) { onde[campo] = i; break; } }
  }
  const faltam = ['dia', 'gasto', 'anuncio'].filter(c => onde[c] == null);
  if (faltam.length) throw new Error('Faltam colunas na planilha: ' + faltam.map(c => ({ dia: 'Dia', gasto: 'Valor usado', anuncio: 'Nome do anúncio' }[c])).join(', '));
  const moeda = (nomes[onde.gasto].match(/\(([a-z]{3})\)/)?.[1] || 'brl').toUpperCase();
  const locale = /^amount spent/.test(nomes[onde.gasto]) ? 'en-US' : 'pt-BR';
  const linhas = corpo.map(l => {
    const o = {};
    for (const [campo, i] of Object.entries(onde)) o[campo] = METRICAS.includes(campo) ? numeroDe(l[i], locale) : campo.startsWith('orc_') ? numeroDe(l[i], locale) || '' : String(l[i] ?? '').trim();
    o.dia = dataDe(o.dia);
    return o;
  }).filter(o => o.dia && o.anuncio); // linhas de total não têm anúncio
  if (!linhas.length) throw new Error('Nenhuma linha com dia e anúncio. Exporte com a divisão por dia.');
  return { moeda, linhas, colunas: Object.keys(onde) };
}

// os dias que vieram no arquivo novo substituem os antigos; os outros ficam
export function juntarPlanilha(antigo, novo, origem = 'planilha') {
  const dias = new Set(novo.linhas.map(l => l.dia));
  const mesmaMoeda = !antigo?.moeda || antigo.moeda === novo.moeda;
  const resto = mesmaMoeda ? (antigo?.linhas || []).filter(l => !dias.has(l.dia)) : [];
  return { moeda: novo.moeda, origem, atualizado: new Date().toISOString(), linhas: [...resto, ...novo.linhas], publico: novo.publico || [], objetos: novo.objetos || {}, campanhas: novo.campanhas || [] };
}

// a mídia importada vira "gasto" para o resto do painel e substitui o lançamento à mão dos mesmos dias
export function gastosComMeta(gastos, metas) {
  const virtuais = [], cobertos = new Set();
  for (const [oferta, m] of Object.entries(metas)) {
    for (const l of m.linhas || []) {
      if (!l.dia) continue;
      const moeda = l.moeda || m.moeda || 'BRL';
      cobertos.add(oferta + l.dia + moeda);
      virtuais.push({ dia: l.dia, tipo: 'anuncio', valor: Number(l.gasto) || 0, moeda, cliques: l.cliques, oferta_id: oferta, importado: true });
    }
  }
  return [...gastos.filter(g => !(g.tipo === 'anuncio' && cobertos.has(g.oferta_id + g.dia + (g.moeda || 'BRL')))), ...virtuais];
}

/* ---------- análise ---------- */
// utm_content = "nome|id" (links novos) ou só o nome
export const doUtm = s => { const t = String(s || ''), i = t.lastIndexOf('|'); return i < 0 ? { nome: t, id: '' } : { nome: t.slice(0, i), id: t.slice(i + 1) }; };

const NIVEIS = {
  campanha: { linha: 'campanha', utm: 'utm_term' },
  conjunto: { linha: 'conjunto', utm: 'utm_medium' },
  anuncio: { linha: 'anuncio', utm: 'utm_content' },
};

function totais(linhas) {
  const t = {};
  METRICAS.forEach(m => (t[m] = soma(linhas, l => l[m])));
  return t;
}

// ctx = { alvo, equilibrio, mult: [x1, x2, x3], fator: converte o gasto da planilha para a moeda da venda, com imposto }
export function porNivel(nivel, linhas, vendas, ctx = {}) {
  const { linha, utm } = NIVEIS[nivel], fator = ctx.fator ?? 1;
  const grupos = new Map();
  const grupo = (chave, nome, id = '') => grupos.get(chave) || grupos.set(chave, { chave, id, nome, linhas: [], vendas: [] }).get(chave);
  linhas.forEach(l => {
    const id = String(l[linha + '_id'] || ''), nome = l[linha] || '(sem nome)';
    const pai = nivel === 'campanha' ? '' : `${l.campanha_id || l.campanha || ''}:${nivel === 'anuncio' ? l.conjunto_id || l.conjunto || '' : ''}`;
    grupo(id ? `${nivel}:${id}` : `${l.conta_id || l.conta || ''}:${pai}:${nome}`, nome, id).linhas.push(l);
  });
  vendas.forEach(v => {
    const u = doUtm(v[utm]);
    const candidatos = [...grupos.values()].filter(g => u.id ? g.id === u.id : u.nome && g.nome === u.nome);
    (candidatos.length === 1 ? candidatos[0] : grupo(`sem:${u.id || u.nome}`, u.nome || '(venda sem identificação)', u.id)).vendas.push(v);
  });
  return [...grupos.values()].map(g => {
    const t = totais(g.linhas), n = aquisicoes(g.vendas.filter(v => v.status === 'paid')).length, gasto = t.gasto * fator;
    const r = resumo(g.vendas, [{ tipo: 'anuncio', valor: gasto }], { venda: ctx.impostos?.venda }, ctx.plano);
    const liquido = r.liquido;
    const cpa = n ? div(gasto, n) : null;
    return {
      nome: g.nome, id: g.id, chave: g.chave, linhasOrigem: g.linhas, vendasOrigem: g.vendas, ...t, gasto, vendas: n, liquido, lucro: r.lucro, custosAtribuidos: liquido - gasto - r.lucro, cpa, roas: div(liquido, gasto),
      ctr: div(t.cliques, t.impressoes), cpc: div(gasto, t.cliques), cpm: div(gasto * 1000, t.impressoes),
      gancho: t.video3s ? div(t.video3s, t.impressoes) : null, retencao: div(t.thruplay, t.video3s),
      visitaCheckout: div(t.checkouts, t.visitas), checkoutVenda: div(n, t.checkouts), selo: selo(gasto, n, cpa, ctx),
    };
  }).sort((a, b) => b.lucro - a.lucro);
}

// mesma regra aprovada para a oferta (1×/2×/3× o CPA-alvo), aplicada a cada criativo
export function selo(gasto, vendas, cpa, { alvo, equilibrio, mult = [1, 2, 3] } = {}) {
  if (!(alvo > 0) || !gasto) return ['Sem dado', ''];
  if (!vendas) return gasto >= alvo * mult[2] ? ['Matar', 'ruim'] : ['Observar', 'alerta'];
  if (equilibrio > 0 && cpa <= alvo && cpa <= equilibrio) return ['Escalar', 'bom'];
  if (cpa > equilibrio && gasto >= alvo * mult[2]) return ['Matar', 'ruim'];
  return ['Observar', 'alerta'];
}

export function porDia(linhas, vendas, fator = 1) {
  const dias = [...new Set([...linhas.map(l => l.dia), ...vendas.map(diaDe)])].filter(Boolean).sort();
  return dias.map(dia => {
    const l = linhas.filter(x => x.dia === dia), v = vendas.filter(x => diaDe(x) === dia && x.status === 'paid');
    const n = aquisicoes(v).length;
    const t = totais(l), gasto = t.gasto * fator, liquido = soma(v, x => x.valor - (Number(x.taxas) || 0));
    return { dia, ...t, gasto, vendas: n, liquido, lucro: liquido - gasto, cpa: div(gasto, n), ctr: div(t.cliques, t.impressoes) };
  });
}

// dia da semana (0 = domingo) × hora, no fuso do navegador
export function mapaDeCalor(vendas) {
  const grade = Array.from({ length: 7 }, () => Array(24).fill(0));
  aquisicoes(vendas.filter(v => v.status === 'paid')).forEach(v => {
    const d = new Date(dataVenda(v));
    if (!Number.isNaN(+d)) {
      const semana = new Date(`${diaDe(v)}T12:00:00Z`).getUTCDay();
      const hora = Number(new Intl.DateTimeFormat('en', { timeZone: FUSO, hour: 'numeric', hourCycle: 'h23' }).format(d));
      grade[semana][hora]++;
    }
  });
  const dias = grade.map(l => l.reduce((a, b) => a + b, 0));
  const horas = Array.from({ length: 24 }, (_, h) => grade.reduce((t, l) => t + l[h], 0));
  const melhor = l => (Math.max(...l) > 0 ? l.indexOf(Math.max(...l)) : null);
  return { grade, dias, horas, maior: Math.max(...grade.flat()), melhorDia: melhor(dias), melhorHora: melhor(horas) };
}

export const CORTES_PUBLICO = [['idade', 'Idade'], ['genero', 'Gênero'], ['posicionamento', 'Posicionamento'], ['pais', 'País'], ['dispositivo', 'Aparelho']];
// vem de `publico` (função meta-sync) ou das colunas de detalhamento da planilha
export function porPublico(meta, campo, fator = 1) {
  const linhas = meta?.publico?.length ? meta.publico.filter(p => p.tipo === campo).map(p => ({ ...p, [campo]: p.valor })) : (meta?.linhas || []).filter(l => l[campo]);
  return [...new Set(linhas.map(l => l[campo]))].map(valor => {
    const t = totais(linhas.filter(l => l[campo] === valor)), gasto = t.gasto * fator;
    return { valor, gasto, impressoes: t.impressoes, ctr: div(t.cliques, t.impressoes), compras: t.compras, custoCompra: t.compras ? gasto / t.compras : null };
  }).sort((a, b) => b.gasto - a.gasto);
}

export function pagamentos(vendas) {
  return [...new Set(vendas.map(v => v.pagamento || 'não informado'))].map(forma => {
    const l = vendas.filter(v => (v.pagamento || 'não informado') === forma), com = (...s) => l.filter(v => s.includes(v.status)).length;
    const aprovadas = com('paid');
    return { forma, pedidos: l.filter(v => v.tipo_oferta !== 'checkout_abandonment').length, aprovadas, pendentes: com('waiting_payment'), expiradas: com('expired', 'canceled'), recusadas: com('refused'), abandonos: l.filter(v => v.evento === 'checkout_abandonment').length,
      devolvidas: com('refunded', 'chargedback'), aprovacao: div(aprovadas, l.filter(v => v.tipo_oferta !== 'checkout_abandonment').length), valor: soma(l.filter(v => v.status === 'paid'), v => v.valor) };
  }).sort((a, b) => b.valor - a.valor);
}

// o que o pixel da Meta contou × o que a Cakto confirmou × o que o nosso script viu
export function pixel(linhas, vendas, eventos = []) {
  const t = totais(linhas), pagas = aquisicoes(vendas.filter(v => v.status === 'paid')).length;
  const medido = campo => linhas.some(l => Object.hasOwn(l, campo));
  const nosso = tipo => (eventos.length ? soma(eventos.filter(e => e.tipo === tipo), e => e.total) : null);
  const etapas = [
    { nome: 'Visita na página', meta: medido('visitas') ? t.visitas : null, script: nosso('visita'), cakto: null },
    { nome: 'Visualização de conteúdo', meta: medido('ver_conteudo') ? t.ver_conteudo : null, script: null, cakto: null },
    { nome: 'Início de checkout', meta: medido('checkouts') ? t.checkouts : null, script: nosso('checkout'), cakto: vendas.length },
    { nome: 'Compra', meta: medido('compras') ? t.compras : null, script: null, cakto: pagas },
  ];
  const diferenca = pagas && medido('compras') ? t.compras / pagas - 1 : null;
  return { etapas, diferenca, metaSemVenda: medido('compras') && t.compras > 0 && !pagas, semUtm: vendas.filter(v => v.status === 'paid' && !v.utm_content).length, pagas };
}

// avisos do que mudou; os limites (30% de queda no CTR, 25% de alta no CPA) são um ponto de partida, não padrão de mercado
export function avisos(dias, porAnuncio, linhas, vendas) {
  const a = [];
  porAnuncio.filter(x => x.selo[0] === 'Matar').forEach(x => a.push(`"${x.nome}" passou do limite sem se pagar: pausar o criativo.`));
  for (const x of porAnuncio) {
    const d = porDia(linhas.filter(l => l.anuncio === x.nome), []);
    if (d.length < 6) continue;
    const ctr = l => div(soma(l, y => y.cliques), soma(l, y => y.impressoes));
    const antes = ctr(d.slice(0, 3)), agora = ctr(d.slice(-3));
    if (antes && agora != null && agora < antes * 0.7) a.push(`"${x.nome}" está cansando: o CTR caiu ${Math.round((1 - agora / antes) * 100)}% desde o começo.`);
  }
  if (dias.length >= 6) {
    const cpa = l => div(soma(l, y => y.gasto), soma(l, y => y.vendas));
    const antes = cpa(dias.slice(-6, -3)), agora = cpa(dias.slice(-3));
    if (antes && agora && agora > antes * 1.25) a.push(`O CPA subiu ${Math.round((agora / antes - 1) * 100)}% nos últimos 3 dias.`);
  }
  if (linhas.some(l => l.compras > 0)) {
    const mudos = dias.filter(d => d.vendas > 0 && !d.compras && d.impressoes > 0);
    if (mudos.length) a.push(`O pixel não registrou compra em ${mudos.length} dia(s) que tiveram venda na Cakto.`);
  }
  const semUtm = vendas.filter(v => v.status === 'paid' && !v.utm_content).length;
  if (semUtm) a.push(`${semUtm} venda(s) sem criativo identificado: conferir o link com UTM.`);
  return a;
}
