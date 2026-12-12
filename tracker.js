// Contas do tracker (puras, testadas em teste.mjs). Uma moeda por vez: BRL e USD não se somam.
import { cpaMaximo } from './regras.js?v=20261211f';
import { diaDe, soma, div, aquisicoes, converterGastos, converterVendas, normalizarProduto, lista } from './metricas.js?v=20261211f';
export { diaDe, aquisicoes, converterGastos } from './metricas.js?v=20261211f';

export const codigo = c => String(c.id).slice(0, 8);
const correspondeProduto = (v, c) => (v.produto_id && lista(c.dados?.teste?.produtos_cakto_ids).includes(String(v.produto_id)))
  || (normalizarProduto(v.produto) && String(c.dados?.teste?.produtos_cakto || '').split(/\r?\n/).some(p => normalizarProduto(p) === normalizarProduto(v.produto)));
export const daOferta = (v, c, cartoes = [c]) => {
  const campanha = String(v.utm_campaign || '').trim();
  if (campanha) return campanha.startsWith(codigo(c));
  if (v.oferta_id) return v.oferta_id === c.id;
  const candidatos = cartoes.filter(x => correspondeProduto(v, x));
  return candidatos.length === 1 && candidatos[0].id === c.id;
};

export function filtrar(vendas, gastos, f = {}, cartoes = []) {
  const oferta = cartoes.find(c => c.id === f.oferta);
  const noPeriodo = x => !f.desde || diaDe(x) >= f.desde;
  return {
    vendas: vendas.filter(v => (f.todasMoedas || (v.moeda || 'BRL') === (f.moeda || 'BRL')) && noPeriodo(v) && (!f.produto || v.produto === f.produto) && (!f.fonte || (v.utm_source || '') === f.fonte) && (!oferta || daOferta(v, oferta, cartoes))),
    gastos: gastos.filter(g => g.moeda === (f.moeda || 'BRL') && noPeriodo(g) && (!oferta || g.oferta_id === oferta.id)),
  };
}

// impostos = { venda: % sobre o faturamento, meta: % sobre o gasto com anúncios }, informados por vocês
export function resumo(vendas, gastos, impostos = {}, plano = {}) {
  const st = s => vendas.filter(v => v.status === s);
  const pagas = st('paid'), compras = aquisicoes(pagas), reembolsadas = st('refunded'), contestadas = st('chargedback');
  const doTipo = t => soma(gastos.filter(g => g.tipo === t), g => g.valor);
  const bruto = soma(pagas, v => v.valor), taxas = soma(pagas, v => v.taxas), liquido = bruto - taxas;
  const anuncios = doTipo('anuncio'), despesas = doTipo('despesa'), produto = doTipo('produto');
  const impostoVenda = liquido * (Number(impostos.venda) || 0) / 100, impostoMeta = anuncios * (Number(impostos.meta) || 0) / 100;
  const devolvido = soma([...reembolsadas, ...contestadas], v => v.valor);
  const provisao = Math.max(0, (bruto + devolvido) * (Number(plano.perdas) || 0) / 100 - devolvido);
  const custoPedidos = compras.length * (Number(plano.custos) || 0);
  const taxasRetidas = soma([...reembolsadas, ...contestadas], v => v.taxas_retidas);
  const custos = anuncios + despesas + produto + impostoVenda + impostoMeta + provisao + custoPedidos + taxasRetidas, lucro = liquido - custos;
  const pedidos = aquisicoes(vendas.filter(v => v.tipo_oferta !== 'checkout_abandonment')).length;
  const concluidas = aquisicoes([...pagas, ...reembolsadas, ...contestadas]).length;
  return {
    bruto, liquido, anuncios, despesas, produto, taxas, impostoVenda, impostoMeta, impostos: impostoVenda + impostoMeta, lucro, provisao, custoPedidos, taxasRetidas,
    roas: div(liquido, anuncios + impostoMeta), roi: div(lucro, custos), margem: div(lucro, liquido),
    pendentes: soma(st('waiting_payment'), v => v.valor), reembolsadas: soma(reembolsadas, v => v.valor),
    reembolso: div(aquisicoes(reembolsadas).length, concluidas), chargeback: div(aquisicoes(contestadas).length, concluidas),
    aprovacao: div(aquisicoes([...pagas, ...reembolsadas, ...contestadas]).length, pedidos),
    vendas: compras.length, itensPagos: pagas.length, pedidos, cliques: soma(gastos, g => g.cliques), cpa: div(anuncios * (1 + (Number(impostos.meta) || 0) / 100), compras.length),
  };
}

export function agrupar(vendas, campo) {
  const m = {};
  vendas.filter(v => v.status === 'paid').forEach(v => { const k = v[campo] || 'não informado'; m[k] = (m[k] || 0) + (Number(v.valor) || 0); });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

// CPA real da oferta contra o máximo, na moeda do país definido no cartão
export function cpaDaOferta(c, vendas, gastos, impostos = {}, cartoes = [c]) {
  const max = c.dados?.pais ? cpaMaximo(c.dados.ticket, c.dados.pais) : null;
  const moeda = max?.moeda === 'R$' || !max ? 'BRL' : 'USD';
  const f = filtrar(converterVendas(vendas, moeda), converterGastos(gastos, moeda), { moeda, oferta: c.id, desde: c.dados?.inicio_teste || '' }, cartoes);
  const r = resumo(f.vendas, f.gastos, impostos, c.dados?.teste);
  return { max, moeda, real: r.cpa, gasto: r.anuncios + r.impostoMeta, vendas: r.vendas, roas: r.roas, acima: !!max && r.cpa != null && r.cpa > max.valor, semVenda: r.vendas === 0 };
}

// link para o anúncio: os {{...}} são preenchidos pela própria Meta
export function linkUTM(pagina, c) {
  const u = new URL(pagina);
  const extra = `utm_source=meta&utm_medium={{adset.name}}|{{adset.id}}&utm_campaign=${codigo(c)}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{campaign.name}}|{{campaign.id}}`;
  for (const [k, v] of new URLSearchParams(extra)) u.searchParams.set(k, v);
  return u.origin + u.pathname + u.search.replace(/%7B/gi, '{').replace(/%7D/gi, '}').replace(/%7C/gi, '|') + u.hash;
}
