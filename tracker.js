// Contas do tracker (puras, testadas em teste.mjs). Uma moeda por vez: BRL e USD não se somam.
import { cpaMaximo } from './regras.js?v=9';

export const codigo = c => String(c.id).slice(0, 8);
const diaDe = v => String(v.criado_em || v.recebido_em || v.dia || '').slice(0, 10);
const soma = (l, f) => l.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const div = (a, b) => (b > 0 ? a / b : null);
const nomeProduto = v => String(v || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
export const daOferta = (v, c) => {
  const campanha = String(v.utm_campaign || '').trim();
  if (campanha) return campanha.startsWith(codigo(c));
  const produto = nomeProduto(v.produto);
  return !!produto && String(c.dados?.teste?.produtos_cakto || '').split(/\r?\n/).some(p => nomeProduto(p) === produto);
};

export function filtrar(vendas, gastos, f = {}, cartoes = []) {
  const oferta = cartoes.find(c => c.id === f.oferta);
  const noPeriodo = x => !f.desde || diaDe(x) >= f.desde;
  return {
    vendas: vendas.filter(v => (f.todasMoedas || (v.moeda || 'BRL') === (f.moeda || 'BRL')) && noPeriodo(v) && (!f.produto || v.produto === f.produto) && (!f.fonte || (v.utm_source || '') === f.fonte) && (!oferta || daOferta(v, oferta))),
    gastos: gastos.filter(g => g.moeda === (f.moeda || 'BRL') && noPeriodo(g) && (!oferta || g.oferta_id === oferta.id)),
  };
}

// impostos = { venda: % sobre o faturamento, meta: % sobre o gasto com anúncios }, informados por vocês
export function resumo(vendas, gastos, impostos = {}) {
  const st = s => vendas.filter(v => v.status === s);
  const pagas = st('paid'), reembolsadas = st('refunded'), contestadas = st('chargedback');
  const doTipo = t => soma(gastos.filter(g => g.tipo === t), g => g.valor);
  const bruto = soma(pagas, v => v.valor), taxas = soma(pagas, v => v.taxas), liquido = bruto - taxas;
  const anuncios = doTipo('anuncio'), despesas = doTipo('despesa'), produto = doTipo('produto');
  const impostoVenda = liquido * (Number(impostos.venda) || 0) / 100, impostoMeta = anuncios * (Number(impostos.meta) || 0) / 100;
  const custos = anuncios + despesas + produto + impostoVenda + impostoMeta, lucro = liquido - custos;
  const concluidas = pagas.length + reembolsadas.length + contestadas.length;
  return {
    liquido, anuncios, despesas, produto, taxas, impostoVenda, impostoMeta, impostos: impostoVenda + impostoMeta, lucro,
    roas: div(liquido, anuncios), roi: div(lucro, custos), margem: div(lucro, liquido),
    pendentes: soma(st('waiting_payment'), v => v.valor), reembolsadas: soma(reembolsadas, v => v.valor),
    reembolso: div(reembolsadas.length, concluidas), chargeback: div(contestadas.length, concluidas),
    aprovacao: div(pagas.length, pagas.length + st('refused').length),
    vendas: pagas.length, pedidos: vendas.length, cliques: soma(gastos, g => g.cliques), cpa: div(anuncios, pagas.length),
  };
}

export function agrupar(vendas, campo) {
  const m = {};
  vendas.filter(v => v.status === 'paid').forEach(v => { const k = v[campo] || 'não informado'; m[k] = (m[k] || 0) + (Number(v.valor) || 0); });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

// CPA real da oferta contra o máximo, na moeda do país definido no cartão
export function cpaDaOferta(c, vendas, gastos) {
  const max = c.dados?.pais ? cpaMaximo(c.dados.ticket, c.dados.pais) : null;
  const moeda = max?.moeda === 'R$' || !max ? 'BRL' : 'USD';
  const f = filtrar(vendas, gastos, { moeda, oferta: c.id }, [c]);
  const r = resumo(f.vendas, f.gastos);
  return { max, moeda, real: r.cpa, gasto: r.anuncios, vendas: r.vendas, roas: r.roas, acima: !!max && r.cpa != null && r.cpa > max.valor, semVenda: r.vendas === 0 };
}

// link para o anúncio: os {{...}} são preenchidos pela própria Meta
export function linkUTM(pagina, c) {
  const u = new URL(pagina);
  const extra = `utm_source=meta&utm_medium={{adset.name}}|{{adset.id}}&utm_campaign=${codigo(c)}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{campaign.name}}|{{campaign.id}}`;
  u.search = u.search ? u.search + '&' + extra : '?' + extra;
  return u.origin + u.pathname + u.search.replace(/%7B/gi, '{').replace(/%7D/gi, '}') + u.hash;
}
