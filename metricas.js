// Base comum do tracker: dias civis, moeda e aquisições. Sem dependência do navegador.
export const FUSO = 'America/Sao_Paulo';
export function diaLocal(valor = new Date()) {
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const d = new Date(valor);
  if (!Number.isFinite(+d)) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export const dataVenda = v => v.pago_em || v.criado_em || v.recebido_em || v.dia;
export const diaDe = v => diaLocal(v.status === 'paid' || v.pago_em ? dataVenda(v) : v.dia || v.criado_em || v.recebido_em);
export const soma = (l, f) => l.reduce((t, v) => t + (Number(f(v)) || 0), 0);
export const div = (a, b) => b > 0 ? a / b : null;
export const complementar = v => /^(order_?bump|upsell)$/i.test(String(v.tipo_oferta || '').replace(/[ -]/g, '_'));
export function aquisicoes(vendas) {
  const ids = new Set();
  return vendas.filter((v, i) => {
    if (complementar(v)) return false;
    const id = v.pedido_principal_id || v.grupo_pedido || v.pedido_id || `linha:${i}`;
    if (ids.has(id)) return false;
    ids.add(id); return true;
  });
}
// R$ por US$ de cada dia, puxado sozinho. Dia sem cotação (fim de semana) usa a anterior; sem dia, a mais recente.
let cotacoes = [];
export const definirCotacoes = l => { cotacoes = [...l].sort((a, b) => a[0].localeCompare(b[0])); };
export function cotacao(dia) {
  let r = cotacoes[0]?.[1] ?? null;
  for (const [d, v] of cotacoes) { if (dia && d > dia) break; r = v; }
  return r;
}
export async function carregarCotacoes(buscar = fetch, guarda = globalThis.localStorage) {
  let salvo;
  try { salvo = JSON.parse(guarda.getItem('asc_cotacoes')); } catch {}
  if (salvo?.lista) definirCotacoes(salvo.lista);
  if (salvo && Date.now() - salvo.em < 36e5) return;
  try {
    const r = await buscar('https://economia.awesomeapi.com.br/json/daily/USD-BRL/360', { signal: AbortSignal.timeout(6000) });
    const lista = (await r.json()).map(x => [diaLocal(x.timestamp * 1000), Number(x.bid)]).filter(([d, v]) => d && v > 0);
    if (!lista.length) return;
    definirCotacoes(lista);
    guarda.setItem('asc_cotacoes', JSON.stringify({ em: Date.now(), lista }));
  } catch {} // sem rede fica a última guardada
}
export function fatorCambio(de, para, dia) {
  if (de === para) return 1;
  const c = cotacao(dia);
  if (!(c > 0)) return null;
  if (de === 'BRL' && para === 'USD') return 1 / c;
  if (de === 'USD' && para === 'BRL') return c;
  return null;
}
export const converterGastos = (gastos, moeda) => gastos.map(g => {
  const fator = fatorCambio(g.moeda || 'BRL', moeda, g.dia);
  return fator == null ? g : { ...g, moeda, valor: Number(g.valor) * fator };
});
export const converterVendas = (vendas, moeda) => vendas.map(v => {
  const fator = fatorCambio(v.moeda || 'BRL', moeda, diaDe(v));
  const x = n => (n == null ? n : Number(n) * fator);
  return fator == null || fator === 1 ? v : { ...v, moeda, valor: x(v.valor), taxas: x(v.taxas), taxas_retidas: x(v.taxas_retidas) };
});
export const moedaTexto = (n, moeda = 'BRL') => n == null || Number.isNaN(n) ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(n);
export const normalizarProduto = s => String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
export const lista = s => (Array.isArray(s) ? s : String(s || '').split(/[\n,;]/)).map(x => String(x).trim()).filter(Boolean);
