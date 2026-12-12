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
export function fatorCambio(de, para, p = {}) {
  if (de === para) return 1;
  const cambio = Number(p.cambio);
  if (!(cambio > 0)) return null;
  if (de === 'BRL' && para === 'USD') return 1 / cambio;
  if (de === 'USD' && para === 'BRL') return cambio;
  return null;
}
export const converterGastos = (gastos, moeda, p = {}) => gastos.map(g => {
  const fator = fatorCambio(g.moeda, moeda, p);
  return fator == null ? g : { ...g, moeda, valor: Number(g.valor) * fator };
});
export const moedaTexto = (n, moeda = 'BRL') => n == null || Number.isNaN(n) ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(n);
export const normalizarProduto = s => String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
export const lista = s => (Array.isArray(s) ? s : String(s || '').split(/[\n,;]/)).map(x => String(x).trim()).filter(Boolean);
