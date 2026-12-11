// Regras puras do painel (testadas em teste.mjs)
import { diaLocal } from './metricas.js?v=20261210c';

// Cakto, venda no cartão: [percentual, taxa fixa, moeda]. Fonte: nota "Gateway — Cakto x Perfect Pay" (30/11/2026).
const PADRAO = [4.99, 0.70, 'US$'];
export const TAXAS = { Brasil: [4.99, 2.49, 'R$'], Equador: [14.49, 0.70, 'US$'], Uruguai: [10.49, 0.70, 'US$'], Paraguai: [7.49, 0.70, 'US$'] };
export const PAISES = ['Brasil', 'EUA', 'México', 'Colômbia', 'Argentina', 'Chile', 'Peru', 'Equador', 'Uruguai', 'Paraguai', 'Espanha', 'Portugal', 'França', 'Itália', 'Alemanha', 'Reino Unido'];

// CPA máximo = ticket − taxas do gateway. Ticket na moeda do país (R$ no Brasil, US$ fora).
export function cpaMaximo(ticket, pais) {
  const t = Number(ticket);
  if (!(t > 0)) return null;
  const [pct, fixa, moeda] = TAXAS[pais] || PADRAO;
  return { valor: Math.round((t - t * pct / 100 - fixa) * 100) / 100, moeda };
}

export function diasNoAr(desde, hoje = new Date()) {
  const d = Date.parse(desde), atual = Date.parse(diaLocal(hoje));
  return Number.isNaN(d) ? null : Math.max(0, Math.round((atual - Date.parse(diaLocal(desde))) / 864e5));
}

// Critérios da mineração: 10+ anúncios somados, 30+ dias, até US$50. null = não visto.
export function criterios(d, hoje) {
  const num = v => (v === '' || v == null ? null : Number(v));
  const anuncios = num(d.anuncios), dias = diasNoAr(d.desde, hoje), preco = num(d.preco_usd);
  return [
    { nome: anuncios == null ? 'anúncios?' : `${anuncios} anúncios`, ok: anuncios == null ? null : anuncios >= 10 },
    { nome: dias == null ? 'dias?' : `${dias} dias`, ok: dias == null ? null : dias >= 30 },
    { nome: preco == null ? 'preço?' : `US$ ${preco}`, ok: preco == null ? null : preco <= 50 },
  ];
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// só http(s): links e imagens podem vir de texto de terceiros
export const urlSegura = u => (/^https?:\/\//i.test(String(u).trim()) ? String(u).trim() : null);

// texto corrido vira parágrafos (uma linha cada) e as linhas com "- " viram lista
export function paragrafos(texto) {
  return String(texto ?? '').split('\n').map(l => l.trim()).filter(Boolean)
    .map(l => (/^[-•]\s+/.test(l) ? `<li>${esc(l.replace(/^[-•]\s+/, ''))}</li>` : `<p>${esc(l)}</p>`))
    .join('').replace(/(<li>.*?<\/li>)+/g, '<ul>$&</ul>');
}

// o campo "domínio" às vezes vem com texto junto: pega só o primeiro endereço
export function enderecoLoja(dominio) {
  const achou = String(dominio ?? '').match(/[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s,;()]*)?/i);
  return achou ? { texto: achou[0].replace(/^www\./, '').replace(/\/$/, ''), url: 'https://' + achou[0] } : null;
}

// contorno do funil num quadro 800x200: uma etapa a cada 200; etapa sem dado fica entre as vizinhas
export function formaFunil(valores) {
  const maior = Math.max(1, ...valores.map(v => v || 0));
  const meia = valores.map(v => (v == null ? null : 5 + 85 * (v / maior)));
  const perto = (i, passo) => { for (let j = i + passo; j >= 0 && j < meia.length; j += passo) if (meia[j] != null) return meia[j]; return null; };
  const h = meia.map((v, i) => { if (v != null) return v; const a = perto(i, -1), b = perto(i, 1); return a != null && b != null ? (a + b) / 2 : a ?? b ?? 5; });
  const p = [[0, h[0]], ...h.map((v, i) => [100 + 200 * i, v]), [200 * h.length, h.at(-1)]];
  const curva = (pontos, sinal) => pontos.slice(1).map(([x, v], i) => { const [xa, va] = pontos[i], m = (x + xa) / 2; return `C${m} ${100 + sinal * va} ${m} ${100 + sinal * v} ${x} ${100 + sinal * v}`; }).join('');
  const volta = [...p].reverse();
  return `M0 ${100 - p[0][1]}${curva(p, -1)}L${volta[0][0]} ${100 + volta[0][1]}${curva(volta, 1)}Z`;
}

// foto: endereço http(s) ou imagem enviada do computador (guardada dentro do cartão)
export const fotoSegura = u => (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(String(u).trim()) ? String(u).trim() : urlSegura(u));
export const listaFotos = texto => String(texto ?? '').split('\n').map(fotoSegura).filter(Boolean);

// de Prontas em diante o cartão mostra o nosso produto; a oferta minerada vira referência
export const ehNosso = lista => ['prontas', 'teste', 'escalaveis'].includes(lista);
export const temNosso = d => !!(d.nosso_nome || d.nosso_fotos || d.nosso_pagina);

export const CHECKLISTS = {
  modelagem: ['Página de venda analisada (estrutura, promessa, preço, garantia)', 'Funil (order bumps, upsell, checkout)', 'Criativos de referência salvos', 'Mercado, país e idioma escolhidos', 'Público', 'O que a nossa versão terá de diferente', 'Responsável e prazo'],
  criacao: ['Nome e promessa da oferta', 'Produto principal (o entregável)', 'Order bumps e upsell', 'Página de venda', 'Checkout e gateway', 'Criativos: vídeos e imagens (mínimo de 10)', 'Tradução e adaptação para cada idioma', 'Pixel e rastreamento', 'Responsável e prazo'],
  prontas: ['Link da página e do checkout', 'Compra de teste feita, com o pixel registrando a venda', 'Conta de anúncio escolhida no estoque', 'Orçamento e regra de corte definidos', 'Link do Drive da oferta'],
  escalaveis: ['Criativos novos em produção', 'Aumento de orçamento planejado', 'Conta reserva pronta na Contingência', 'Novos países e idiomas', 'Order bump e upsell revisados'],
};

const EVENTOS = {
  purchase_approved: ['Venda aprovada', 'bom'], purchase_refused: ['Compra recusada', 'ruim'], refund: ['Reembolso', 'ruim'],
  chargeback: ['Chargeback', 'ruim'], pix_gerado: ['Pix gerado', 'alerta'], boleto_gerado: ['Boleto gerado', 'alerta'], checkout_abandonment: ['Checkout abandonado', 'alerta'],
};
export const nomeEvento = e => EVENTOS[e] || [e, ''];

// o que precisa de atenção agora: só avisa, nunca move nada
export function alertas(cartoes, contas, hoje = new Date()) {
  const a = [];
  if (cartoes.filter(c => c.lista === 'mineracao').length >= 150) a.push({ texto: 'Mineração com 150 ou mais ofertas: busca de novas em pausa', ir: 'producao' });
  if (!contas.some(c => c.status === 'pronta')) a.push({ texto: 'Nenhuma conta pronta de reserva', ir: 'contingencia' });
  contas.filter(c => ['restrita', 'bloqueada'].includes(c.status)).forEach(c => a.push({ texto: `Conta ${c.status}: ${c.nome}`, ir: 'contingencia' }));
  cartoes.filter(c => c.lista === 'teste').forEach(c => {
    const dias = diasNoAr(c.dados?.inicio_teste, hoje), limite = Number(c.dados?.corte_dias);
    if (limite > 0 && dias != null && dias >= limite) a.push({ texto: `Hora de avaliar "${c.titulo}": ${dias} dias em teste`, cartao: c.id });
  });
  return a;
}
