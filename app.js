import { carregarCotacoes, cotacao } from './metricas.js?v=20261212c';
import { db, URL_WEBHOOK } from './dados.js?v=20261212c';
import { analise as telaAnalise } from './analise.js?v=20261212c';
import { cpaDaOferta } from './tracker.js?v=20261212c';
import { tarefas as telaTarefas } from './tarefas.js?v=20261212c';
import { orcamento as telaOrcamento } from './orcamento.js?v=20261212c';
import { emTeste } from './emteste.js?v=20261212c';
import { exemplos } from './exemplos.js?v=20261212c';
import { gastosComMeta } from './rastreamento.js?v=20261212c';
import { abertura, prepararLogin } from './entrada.js?v=20261212c';
import { CHECKLISTS, PAISES, alertas, cpaMaximo, criterios, diasNoAr, ehNosso, enderecoLoja, esc, listaFotos, temNosso, nomeEvento, paragrafos, urlSegura } from './regras.js?v=20261212c';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const FLUXO = [['mineracao', 'Mineração'], ['observacao', 'Em observação'], ['modelagem', 'Modelagem'], ['criacao', 'Criação'], ['prontas', 'Prontas'], ['teste', 'Ativas'], ['escalaveis', 'Escaláveis']];
const SAIDAS = [['rejeitadas', 'Ofertas rejeitadas'], ['descartadas', 'Descartadas'], ['reciclagem', 'Reciclagem']];
const BUMPS = ['orderbumps', 'Order Bumps']; // lista própria, fora das fases do fluxo
const LISTAS = [FLUXO[0], SAIDAS[0], FLUXO[1], BUMPS, ...FLUXO.slice(2), ...SAIDAS.slice(1)]; // rejeitadas ao lado da Mineração; Order Bumps depois de Em observação
const NOME = Object.fromEntries(LISTAS);
// Order Bumps não é um valor de `lista` no banco (ele só aceita as listas antigas): o cartão fica em
// "observacao" com dados.bump = true e o painel o mostra na coluna Order Bumps.
const listaDe = c => (c.dados?.bump === true ? 'orderbumps' : c.lista);
const comLista = (dados, v) => ({ lista: v === 'orderbumps' ? 'observacao' : v, dados: { ...dados, bump: v === 'orderbumps' } });
const STATUS = { aquecendo: 'Aquecendo', pronta: 'Pronta', em_uso: 'Em uso', restrita: 'Restrita', bloqueada: 'Bloqueada' };
const TIPOS = ['BM', 'Conta de anúncio', 'Página', 'Perfil', 'Pixel', 'Domínio'];

let cartoes = [], contas = [], vendas = [], gastos = [], impostos = {}, lista_tarefas = [], lista_despesas = [], lista_movs = [], busca = '', metas = {}, eventos = [], gastosTodos = [], catalogoMeta = [], statusMeta = {}, gastoContas = [];
// o que cada um já viu fica no próprio navegador
const visto = () => localStorage.getItem('avisos_vistos') || '';
const novas = () => vendas.filter(v => v.recebido_em > visto());
function contarNovas() {
  const n = novas().length, s = $('#selo-novas');
  s.hidden = !n; s.textContent = n > 99 ? '99+' : n;
}

function avisar(msg) {
  const a = $('#aviso');
  a.textContent = msg; a.classList.add('visivel');
  clearTimeout(a.t); a.t = setTimeout(() => a.classList.remove('visivel'), 2800);
}
const falhou = e => { console.error(e); avisar('Não salvou: ' + (e.message || 'erro desconhecido')); };

async function carregar() {
  let config;
  await carregarCotacoes();
  [cartoes, contas, vendas, gastos, config, eventos] = await Promise.all([db.listar('cartoes'), db.listar('contas'), db.ultimasVendas(), db.listar('gastos'), db.listar('config'), db.eventos()]);
  metas = Object.fromEntries(config.filter(c => c.id.startsWith('meta:')).map(c => [c.id.slice(5), c.dados]));
  catalogoMeta = config.find(c => c.id === 'meta_catalogo')?.dados?.campanhas || [];
  statusMeta = config.find(c => c.id === 'meta_status')?.dados || {};
  gastoContas = config.find(c => c.id === 'meta_caixa')?.dados?.linhas || [];
  juntarGastos();
  impostos = config.find(c => c.id === 'impostos')?.dados || {};
  lista_tarefas = config.filter(c => c.id.startsWith('tarefa:') && !c.dados.apagada);
  lista_despesas = config.filter(c => c.id.startsWith('despesa:') && !c.dados.apagada);
  lista_movs = config.filter(c => c.id.startsWith('mov:') && !c.dados.apagada);
  contarNovas();
  // a atualização automática só redesenha quando algo mudou; redesenhar à toa faz a tela piscar
  assinatura = JSON.stringify([cotacao(), new Date().toDateString(), cartoes, contas, vendas, gastos, config, eventos]);
}
let assinatura = '', desenhada = '';
const redesenharSeMudou = () => { if (assinatura !== desenhada && !$('#modal').open && !document.activeElement?.closest('#tela form')) render(); };

// o resto do painel enxerga a mídia importada como gasto
const juntarGastos = () => (gastosTodos = gastosComMeta(gastos, metas));

/* ---------- campos ---------- */
const campo = (nome, rotulo, v, extra = '') => `<label>${rotulo}<input name="${nome}" value="${esc(v)}" ${extra}></label>`;
const area = (nome, rotulo, v) => `<label class="larga">${rotulo}<textarea name="${nome}">${esc(v)}</textarea></label>`;
const opcoes = (nome, rotulo, v, lista) => `<label>${rotulo}<select name="${nome}">${lista.map(([id, n]) => `<option value="${esc(id)}" ${id === (v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;

/* ---------- Produção ---------- */
const feitos = (c, fase) => CHECKLISTS[fase].filter((_, i) => c.checklist?.[fase]?.[i]?.feito).length;

function cartaoHTML(c) {
  const d = c.dados || {}, nosso = ehNosso(c.lista);
  const img = listaFotos(nosso ? d.nosso_fotos : d.imagens)[0];
  const preco = d.ticket ? `<span class="selo">${d.pais === 'Brasil' ? 'R$' : 'US$'} ${esc(d.ticket)}${d.pais ? ' · ' + esc(d.pais) : ''}</span>` : '';
  const selos = nosso
    ? (temNosso(d) ? preco : '<span class="selo alerta">Falta cadastrar o nosso produto</span>')
    : criterios(d).map(k => `<span class="selo ${k.ok === true ? 'bom' : k.ok === false ? 'ruim' : ''}">${esc(k.nome)}</span>`).join('');
  const lista = CHECKLISTS[c.lista], n = lista ? feitos(c, c.lista) : 0;
  const loja = enderecoLoja(nosso ? d.nosso_pagina : d.dominio);
  const titulo = (nosso && d.nosso_nome) || c.titulo;
  return `<div class="cartao" role="button" tabindex="0" data-id="${esc(c.id)}">
    ${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sem-capa">Sem foto ainda</span>'}
    <h3>${esc(titulo)}</h3>
    ${loja ? `<a class="endereco" href="${esc(loja.url)}" target="_blank" rel="noopener noreferrer">${esc(loja.texto)} ↗</a>` : ''}
    <span class="selos">${selos}${c.motivo && ['descartadas', 'rejeitadas'].includes(c.lista) ? `<span class="selo alerta">${esc(c.motivo)}</span>` : ''}</span>
    ${lista ? `<span class="meta">${n} de ${lista.length} feitos</span><span class="barra" style="--p:${n / lista.length}"><i></i></span>` : ''}
  </div>`;
}

// dados.historico = [{dia, anuncios, anunciantes}], gravado pela função `agente` do Supabase a cada atualização
const h_ok = p => /^\d{4}-\d\d-\d\d$/.test(p.dia) && Number.isFinite(p.n) && Number.isFinite(p.t);
function graficoAnuncios(historico, lista) {
  const pts = (Array.isArray(historico) ? historico : []).map(h => ({ dia: String(h?.dia), n: Number(h?.anuncios), t: Date.parse(h?.dia) }))
    .filter(p => h_ok(p)).sort((a, b) => a.t - b.t);
  const dm = d => d.slice(8) + '/' + d.slice(5, 7);
  if (pts.length < 2) return ['observacao', 'modelagem', 'criacao', 'prontas', 'teste', 'escalaveis'].includes(lista) ? `<section class="grafico"><h3>Anúncios ativos por dia</h3><p>${pts.length ? `Primeiro registro: ${pts[0].n} em ${dm(pts[0].dia)}. ` : ''}O gráfico aparece a partir do segundo dia de acompanhamento.</p></section>` : '';
  const W = 320, H = 120, L = 30, R = 10, T = 12, B = 22;
  const min = Math.min(...pts.map(p => p.n)), max = Math.max(...pts.map(p => p.n)), v = max - min || 1;
  const x = p => L + (p.t - pts[0].t) / (pts.at(-1).t - pts[0].t) * (W - L - R);
  const y = p => T + (1 - (p.n - min) / v) * (H - T - B);
  const linha = pts.map(p => `${x(p).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const ult = pts.at(-1), dif = ult.n - pts[0].n;
  return `<section class="grafico"><h3>Anúncios ativos por dia</h3>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Anúncios ativos de ${dm(pts[0].dia)} a ${dm(ult.dia)}: de ${pts[0].n} para ${ult.n}">
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--linha)"/>
      <text x="${L - 4}" y="${T + 4}" text-anchor="end" fill="var(--suave)" font-size="10">${max}</text>
      <text x="${L - 4}" y="${H - B}" text-anchor="end" fill="var(--suave)" font-size="10">${min}</text>
      <text x="${L}" y="${H - 6}" fill="var(--suave)" font-size="10">${dm(pts[0].dia)}</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end" fill="var(--suave)" font-size="10">${dm(ult.dia)}</text>
      <polyline points="${linha}" fill="none" stroke="var(--chama)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${pts.map(p => `<circle cx="${x(p).toFixed(1)}" cy="${y(p).toFixed(1)}" r="2.5" fill="var(--chama)"><title>${dm(p.dia)}: ${p.n} anúncios</title></circle>`).join('')}
    </svg><p>${ult.n} hoje (${dif > 0 ? '+' : ''}${dif} desde ${dm(pts[0].dia)})</p></section>`;
}

const daLista = id => cartoes.filter(c => listaDe(c) === id && (!busca || JSON.stringify([c.titulo, { ...c.dados, nosso_fotos: '', layout: '' }]).toLowerCase().includes(busca))).sort((a, b) => a.posicao - b.posicao);

function producao(tela) {
  const total = cartoes.filter(c => c.lista === 'mineracao').length;
  tela.innerHTML = `
    <div class="topo"><h1>Produção</h1>
      ${total >= 150 ? '<span class="selo alerta">Mineração com 150 ou mais: busca de novas em pausa</span>' : ''}
      <input type="search" placeholder="Buscar oferta" aria-label="Buscar oferta" value="${esc(busca)}">
      <button class="btn primario" data-nova="mineracao">Nova oferta</button></div>
    <div class="subida">${FLUXO.map(([id, n], i) => `<button type="button" class="degrau" data-ir="${id}" style="--n:${i}"><i></i><span><b>${cartoes.filter(c => listaDe(c) === id).length}</b>${n}</span></button>`).join('')}</div>
    <div class="quadro">${LISTAS.map(([id, n]) => { const l = daLista(id); return `
      <section class="coluna vidro ${SAIDAS.some(s => s[0] === id) ? 'saida' : ''}" data-col="${id}">
        <header><h2>${n}</h2><small>${l.length}</small><button class="btn mais" data-nova="${id}" aria-label="Nova oferta em ${n}">+</button></header>
        <div class="pilha" data-lista="${id}">${l.map(cartaoHTML).join('')}</div>
      </section>`; }).join('')}</div>`;

  $('input[type="search"]', tela).oninput = e => {
    busca = e.target.value.toLowerCase();
    $$('.pilha', tela).forEach(p => { const l = daLista(p.dataset.lista); p.innerHTML = l.map(cartaoHTML).join(''); $('small', p.parentElement).textContent = l.length; });
  };
  $$('.pilha', tela).forEach(p => Sortable.create(p, { group: 'quadro', animation: 260, easing: 'cubic-bezier(.22,1,.36,1)', delay: 120, delayOnTouchOnly: true, onEnd: soltou }));
}

// o cartão só muda de lista quando alguém arrasta ou escolhe: nada é automático
async function soltou(ev) {
  const c = cartoes.find(x => x.id === ev.item.dataset.id), destino = ev.to.dataset.lista;
  if (!c) return;
  if (ev.from === ev.to && ev.oldIndex === ev.newIndex) return;
  let motivo = c.motivo;
  if (destino !== listaDe(c) && ['descartadas', 'rejeitadas'].includes(destino)) {
    motivo = prompt(`Motivo para mover "${c.titulo}" para ${NOME[destino]}:`);
    if (!motivo?.trim()) return render();
  }
  const posDe = el => el && cartoes.find(x => x.id === el.dataset.id)?.posicao;
  const antes = posDe(ev.item.previousElementSibling), depois = posDe(ev.item.nextElementSibling);
  const posicao = antes != null && depois != null ? (antes + depois) / 2 : antes != null ? antes + 1 : depois != null ? depois - 1 : 1;
  const pendentes = destino !== listaDe(c) && CHECKLISTS[c.lista] ? CHECKLISTS[c.lista].length - feitos(c, c.lista) : 0;
  const novo = { ...c, ...comLista(c.dados, destino), posicao, motivo };
  try {
    Object.assign(c, await db.salvar('cartoes', novo));
    if (pendentes && !['descartadas', 'rejeitadas'].includes(destino)) avisar(`Movida com ${pendentes} item(ns) pendente(s) em ${NOME[ev.from.dataset.lista]}`);
  } catch (e) { falhou(e); }
  render();
}

/* ---------- cartão aberto ---------- */
// o que foi minerado é fato: só leitura, com os endereços clicáveis
function fatos(c) {
  const d = c.dados || {};
  const [, nome, sub] = c.titulo.match(/^(.*?)\s*(?:\((.*)\))?$/s);
  const fotos = listaFotos(d.imagens);
  const endereco = enderecoLoja(d.dominio), loja = endereco?.url;
  const rotulo = u => { const x = new URL(u); const fim = x.pathname.split('/').filter(Boolean).pop(); const t = (fim || x.hostname.replace('www.', '')).replace(/[-_]+/g, ' '); return t.length > 34 ? t.slice(0, 33).trimEnd() + '…' : t; };
  const link = (u, t, classe = '') => u ? `<a class="btn ${classe}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(u)}">${esc(t)} ↗</a>` : '';
  const outros = (d.links || '').split('\n').map(urlSegura).filter(Boolean);
  const dias = diasNoAr(d.desde), data = d.desde ? d.desde.split('-').reverse().join('/') : '';
  const numero = (v, r) => (v === '' || v == null ? '' : `<div><b>${esc(v)}</b><span>${esc(r)}</span></div>`);
  const bloco = (t, texto, classe = '') => texto?.trim() ? `<section class="${classe}"><h3>${t}</h3>${paragrafos(texto)}</section>` : '';
  const ficha = [['Loja', loja && `<a href="${esc(loja)}" target="_blank" rel="noopener noreferrer">${esc(endereco.texto)}</a>`], ['Países', esc(d.paises)], ['Língua', esc(d.idioma)], ['Onde anuncia', esc(d.plataformas)]].filter(x => x[1]);
  const galeria = (lista, vazio) => `${lista.length ? `<img class="hero" src="${esc(lista[0])}" alt="Foto do produto" referrerpolicy="no-referrer">` : `<div class="sem-foto">${vazio}</div>`}
      ${lista.length > 1 ? `<div class="minis">${lista.map((u, i) => `<button type="button" data-foto="${esc(u)}" aria-label="Ver foto ${i + 1}"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}`;
  const cabeca = (titulo, texto) => `<div class="cabeca"><div><h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}</div><button type="button" class="btn quieto" data-fechar>Fechar</button></div>`;
  const links = `${link(loja, 'Abrir a loja', ehNosso(c.lista) ? '' : 'primario')}${link(urlSegura(d.biblioteca || ''), 'Ver anúncios')}${link(urlSegura(d.instagram || ''), 'Instagram')}${outros.map(u => link(u, rotulo(u))).join('')}`;
  const analise = `<div class="destaques">${numero(d.preco_usd && 'US$ ' + String(d.preco_usd).replace('.', ','), 'preço')}${numero(d.anuncios, 'anúncios ativos')}${numero(dias, data ? 'dias no ar, desde ' + data : 'dias no ar')}${numero(d.anunciantes, Number(d.anunciantes) === 1 ? 'anunciante' : 'anunciantes')}</div>
      ${graficoAnuncios(d.historico, c.lista)}
      ${bloco('Dá para modelar?', d.modelavel, 'veredito')}${bloco('O que vende', d.analise)}${bloco('Variações e concorrentes', d.variacoes)}
      ${ficha.length ? `<dl>${ficha.map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}`;
  const drive = link(urlSegura(d.drive || ''), 'Drive');
  if (!ehNosso(c.lista)) return {
    aside: `<aside>${galeria(fotos, 'Sem foto do produto ainda')}<div class="links">${links}${drive}</div></aside>`,
    topo: cabeca(nome || c.titulo, sub) + analise,
  };
  const preco = d.ticket ? `${d.pais === 'Brasil' ? 'R$' : 'US$'} ${String(d.ticket).replace('.', ',')}` : '';
  return {
    aside: `<aside>${galeria(listaFotos(d.nosso_fotos), 'Sem foto do nosso produto')}<div class="links">${link(urlSegura(d.nosso_pagina || ''), 'Nossa página', 'primario')}${link(urlSegura(d.nosso_checkout || ''), 'Checkout')}${drive}</div></aside>`,
    topo: `${cabeca(d.nosso_nome || c.titulo, [preco, d.pais].filter(Boolean).join(' · '))}
      ${temNosso(d) ? '' : '<p class="selo alerta">Falta cadastrar o nosso produto</p>'}
      <details class="referencia"><summary>Oferta de referência: ${esc(nome || c.titulo)}</summary>
        <div>${fotos.length ? `<img src="${esc(fotos[0])}" alt="Foto da oferta de referência" referrerpolicy="no-referrer">` : ''}<div class="links">${links}</div>${analise}</div></details>`,
  };
}

// bloco do nosso produto: preço e país são os do bloco de CPA, logo abaixo
const nossoHTML = d => `<fieldset data-nosso><legend>Nosso produto</legend>
  ${campo('nosso_nome', 'Nome do produto', d.nosso_nome)}
  <div class="grade">${campo('nosso_pagina', 'Link da página de venda', d.nosso_pagina, 'type="url" placeholder="https://"')}${campo('nosso_checkout', 'Link do checkout', d.nosso_checkout, 'type="url" placeholder="https://"')}</div>
  <label>Fotos do nosso produto (até 4)<input type="file" accept="image/*" multiple data-enviar></label>
  <textarea name="nosso_fotos" hidden>${esc(d.nosso_fotos)}</textarea><div class="envios"></div></fieldset>`;

// ponytail: a foto é reduzida e guardada dentro do cartão (até 4, ~100 KB cada), sem precisar de armazenamento
// de arquivos. Se o quadro ficar lento com muitas ofertas, mover para o Storage do Supabase.
async function reduzir(arquivo) {
  const img = await createImageBitmap(arquivo), escala = Math.min(1, 900 / Math.max(img.width, img.height));
  const tela = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * escala), height: Math.round(img.height * escala) });
  const x = tela.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, tela.width, tela.height);
  x.drawImage(img, 0, 0, tela.width, tela.height);
  return tela.toDataURL('image/jpeg', .82);
}

function fotosNossas(form) {
  const campoFotos = form.nosso_fotos, caixa = $('.envios', form), entrada = $('[data-enviar]', form);
  const mostrar = () => (caixa.innerHTML = listaFotos(campoFotos.value).map((u, i) => `<figure><img src="${esc(u)}" alt="Nossa foto ${i + 1}"><button type="button" data-tirar="${i}" aria-label="Tirar a foto ${i + 1}">×</button></figure>`).join(''));
  caixa.onclick = e => {
    const b = e.target.closest('[data-tirar]');
    if (!b) return;
    campoFotos.value = listaFotos(campoFotos.value).filter((_, i) => i !== +b.dataset.tirar).join('\n');
    mostrar();
  };
  entrada.onchange = async () => {
    const fotos = listaFotos(campoFotos.value), novas = [...entrada.files];
    entrada.value = '';
    if (fotos.length + novas.length > 4) avisar('No máximo 4 fotos');
    try {
      for (const f of novas.slice(0, 4 - fotos.length)) fotos.push(await reduzir(f));
    } catch { avisar('Não consegui ler essa imagem'); }
    campoFotos.value = fotos.join('\n');
    mostrar();
    avisar('Salve a oferta para guardar as fotos');
  };
  mostrar();
}

function abrirCartao(c) {
  const d = c.dados || {}, m = $('#modal');
  const fases = ['modelagem', 'criacao', 'prontas', 'escalaveis'];
  const ordem = FLUXO.findIndex(f => f[0] === c.lista);
  const visiveis = fases.filter(f => f === c.lista || c.checklist?.[f]?.some(i => i?.feito || i?.desc) || (ordem >= 0 && FLUXO.findIndex(x => x[0] === f) <= ordem));
  const links = [d.biblioteca, ...(d.links || '').split('\n'), d.instagram, d.drive].map(u => urlSegura(u || '')).filter(Boolean);
  const imagens = (d.imagens || '').split('\n').map(u => urlSegura(u)).filter(Boolean);

  const v = c.id ? fatos(c) : null;
  const lista = `<div class="grade">
      ${opcoes('lista', v ? 'Mover para' : 'Lista', listaDe(c), LISTAS)}
      ${campo('motivo', 'Motivo (descartada ou rejeitada)', c.motivo)}
    </div>`;
  const digitar = () => `<div class="cabeca"><input name="titulo" value="${esc(c.titulo)}" placeholder="Nome da oferta" aria-label="Nome da oferta" required>
      <button type="button" class="btn quieto" data-fechar>Fechar</button></div>
    ${lista}
    <div class="selos">${criterios(d).map(k => `<span class="selo ${k.ok === true ? 'bom' : k.ok === false ? 'ruim' : ''}">${esc(k.nome)}</span>`).join('')}</div>
    <fieldset><legend>Onde roda e escala</legend><div class="grade">
      ${campo('dominio', 'Domínio', d.dominio)}${campo('paises', 'Países onde roda', d.paises)}${campo('idioma', 'Língua', d.idioma)}${campo('plataformas', 'Onde está rodando', d.plataformas)}
      ${campo('anuncios', 'Anúncios (somados)', d.anuncios, 'type="number" min="0"')}${campo('anunciantes', 'Anunciantes', d.anunciantes, 'type="number" min="0"')}
      ${campo('desde', 'Anúncio mais antigo', d.desde, 'type="date"')}${campo('preco_usd', 'Preço em US$', d.preco_usd, 'type="number" step="0.01" min="0"')}
    </div></fieldset>
    <fieldset><legend>Análise de mercado</legend><div class="grade">
      ${area('analise', 'Análise do produto', d.analise)}${area('variacoes', 'Variações e concorrentes', d.variacoes)}${area('modelavel', 'Dá para modelar? Métricas e variedade de criativo', d.modelavel)}
    </div></fieldset>
    <fieldset><legend>Links e imagens</legend><div class="grade">
      ${campo('biblioteca', 'Biblioteca de Anúncios', d.biblioteca, 'type="url"')}${campo('instagram', 'Instagram', d.instagram, 'type="url"')}${campo('drive', 'Pasta no Drive', d.drive, 'type="url"')}
      ${area('links', 'Outros links (um por linha)', d.links)}${area('imagens', 'Imagens originais da oferta, só referência (um endereço por linha)', d.imagens)}
    </div>
    ${links.length ? `<div class="links">${links.map(u => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(new URL(u).hostname.replace('www.', ''))}</a>`).join('')}</div>` : ''}
    ${imagens.length ? `<div class="grade">${imagens.map(u => `<img src="${esc(u)}" alt="Imagem de referência" style="width:100%;border-radius:12px" referrerpolicy="no-referrer">`).join('')}</div>` : ''}
    </fieldset>`;

  m.classList.toggle('ficha', !!v);
  m.innerHTML = `<form method="dialog">
    ${v ? `<div class="colunas">${v.aside}<div class="corpo">${v.topo}${lista}<div data-drive>${campo('drive', 'Link da pasta no Drive', d.drive, 'type="url" placeholder="https://drive.google.com/…"')}</div>` : digitar()}
    ${v ? nossoHTML(d) : ''}
    <fieldset ${v && !d.pais && !d.ticket && !['modelagem', 'criacao', 'prontas', 'teste', 'escalaveis'].includes(c.lista) ? 'hidden' : ''}><legend>Preço e CPA máximo</legend><div class="grade">
      ${opcoes('pais', 'País de venda', d.pais, [['', 'Definir na Modelagem'], ...PAISES.map(p => [p, p])])}
      ${campo('ticket', 'Ticket (R$ no Brasil, US$ fora)', d.ticket, 'type="number" step="0.01" min="0"')}
    </div><div class="cpa" aria-live="polite"></div></fieldset>
    ${visiveis.map(f => `<fieldset><legend>${NOME[f]}</legend>${CHECKLISTS[f].map((t, i) => { const it = c.checklist?.[f]?.[i] || {}; return `
      <div class="item"><input type="checkbox" id="k-${f}-${i}" data-fase="${f}" data-i="${i}" ${it.feito ? 'checked' : ''}>
        <div><label for="k-${f}-${i}">${esc(t)}</label>${f === 'modelagem' && d.sugestoes?.[i] ? `<details><summary>Sugestão do agente</summary><p class="sugestao">${esc(d.sugestoes[i])}</p></details>` : ''}<textarea data-fase="${f}" data-desc="${i}" placeholder="O que vamos fazer" aria-label="Descrição: ${esc(t)}">${esc(it.desc)}</textarea></div></div>`; }).join('')}
      ${f === 'criacao' ? `<label>Código do layout da página<textarea name="layout" placeholder="Cole aqui o layout sugerido na Modelagem">${esc(d.layout)}</textarea></label><div class="links">${d.layout_sugerido ? '<button type="button" class="btn" data-importar>Importar layout sugerido</button>' : ''}<button type="button" class="btn" data-baixar>Baixar layout (.html)</button></div>` : ''}
    </fieldset>`).join('')}
    ${c.lista === 'teste' ? `<fieldset><legend>Ativa</legend><div class="grade">
      ${opcoes('conta', 'Conta usada', d.conta, [['', 'Nenhuma'], ...contas.map(x => [x.id, x.nome])])}${campo('inicio_teste', 'Início', d.inicio_teste, 'type="date"')}
      ${campo('corte_gasto', 'Gastar até X sem venda', d.corte_gasto, 'type="number" step="0.01"')}${campo('corte_dias', 'Avaliar após N dias', d.corte_dias, 'type="number"')}
    </div></fieldset>` : ''}
    <fieldset><legend>Observações</legend>${area('obs', 'Notas livres', d.obs)}</fieldset>
    ${v ? '</div></div>' : ''}
    <footer>${c.id ? '<button type="button" class="btn quieto perigo" data-apagar>Apagar</button>' : ''}<button class="btn primario" value="salvar">Salvar oferta</button></footer>
  </form>`;

  const form = $('form', m);
  const motivo = () => (form.motivo.parentElement.hidden = !['descartadas', 'rejeitadas'].includes(form.lista.value));
  form.lista.addEventListener('change', motivo);
  motivo();
  // o link do Drive aparece da Modelagem em diante (e continua se a oferta já passou por lá)
  const drive = $('[data-drive]', m);
  const mostrarDrive = () => (drive.hidden = !(d.drive || c.checklist?.modelagem?.length || ['modelagem', 'criacao', 'prontas', 'teste', 'escalaveis'].includes(form.lista.value)));
  if (drive) { form.lista.addEventListener('change', mostrarDrive); mostrarDrive(); }
  const nosso = $('[data-nosso]', m);
  if (nosso) {
    const mostrarNosso = () => (nosso.hidden = !(temNosso(d) || form.lista.value === 'criacao' || ehNosso(form.lista.value)));
    form.lista.addEventListener('change', mostrarNosso);
    mostrarNosso();
    fotosNossas(form);
  }
  $$('[data-foto]', m).forEach(b => (b.onclick = () => ($('.hero', m).src = b.dataset.foto)));
  const calcular = () => {
    const pais = form.pais.value, r = cpaMaximo(form.ticket.value, pais);
    $('.cpa', m).innerHTML = pais && r ? `<span>CPA máximo em ${esc(pais)}<b>${r.moeda} ${r.valor.toFixed(2).replace('.', ',')}</b></span><span class="selo">ticket menos taxas da Cakto no cartão</span>` : '<span class="selo">Informe país e ticket</span>';
  };
  form.pais.onchange = form.ticket.oninput = calcular;
  calcular();

  $('[data-fechar]', m).onclick = () => m.close();
  const baixar = $('[data-baixar]', m);
  if (baixar) baixar.onclick = () => {
    if (!form.layout.value.trim()) return avisar('Ainda não há layout neste cartão');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([form.layout.value], { type: 'text/html' })), download: 'layout.html' });
    a.click(); URL.revokeObjectURL(a.href);
  };
  const importar = $('[data-importar]', m);
  if (importar) importar.onclick = () => {
    if (form.layout.value.trim() && !confirm('Substituir o layout que já está no campo?')) return;
    form.layout.value = d.layout_sugerido; avisar('Layout importado. Salve a oferta.');
  };
  const apagar = $('[data-apagar]', m);
  if (apagar) apagar.onclick = async () => {
    if (!confirm(`Apagar "${c.titulo}" de vez? Para guardar o histórico, mova para Descartadas.`)) return;
    try { await db.apagar('cartoes', c.id); cartoes = cartoes.filter(x => x.id !== c.id); m.close(); render(); } catch (e) { falhou(e); }
  };

  form.onsubmit = async ev => {
    ev.preventDefault();
    const { titulo, lista, motivo, ...resto } = Object.fromEntries(new FormData(form));
    if (['descartadas', 'rejeitadas'].includes(lista) && !motivo.trim()) return avisar('Escreva o motivo antes de salvar');
    const checklist = structuredClone(c.checklist || {});
    const item = (f, i) => ((checklist[f] ||= [])[i] ||= {});
    $$('input[type="checkbox"][data-fase]', form).forEach(x => (item(x.dataset.fase, +x.dataset.i).feito = x.checked));
    $$('textarea[data-desc]', form).forEach(x => (item(x.dataset.fase, +x.dataset.desc).desc = x.value));
    const novo = { ...c, titulo: titulo ?? c.titulo, ...comLista({ ...d, ...resto }, lista), motivo, checklist, posicao: c.posicao ?? Date.now() / 1e6 };
    try {
      const salvo = await db.salvar('cartoes', novo);
      cartoes = [...cartoes.filter(x => x.id !== salvo.id), salvo];
      m.close(); render(); avisar('Oferta salva');
    } catch (e) { falhou(e); }
  };
  m.showModal();
  m.scrollTop = 0;
}

/* ---------- Análise ---------- */
const analise = tela => telaAnalise(tela, {
  cartoes, vendas, gastos: gastosTodos, impostos, metas, eventos, statusMeta, db, avisar, falhou,
  salvou: (tabela, linha) => { if (tabela === 'gastos') gastos = [...gastos.filter(x => x.id !== linha.id), linha]; else impostos = linha.dados; juntarGastos(); render(); },
  apagou: (tabela, id) => { gastos = gastos.filter(x => x.id !== id); juntarGastos(); render(); },
});

/* ---------- Ofertas Ativas ---------- */
let verExemplos = false;
const alternarExemplos = () => { verExemplos = !verExemplos; render(); };
// exemplos para a equipe entender a aba: vivem só na tela, nada vai para o banco
function telaExemplos(tela) {
  const ex = exemplos(n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10));
  const metasEx = Object.fromEntries(ex.config.map(c => [c.id.slice(5), c.dados]));
  const nada = () => avisar('Exemplo: nada é salvo');
  const recusa = async () => { throw new Error('Exemplo: nada é salvo'); };
  emTeste(tela, { cartoes: ex.cartoes, vendas: ex.vendas, gastos: gastosComMeta([], metasEx), impostos: {}, metas: metasEx, eventos: ex.eventos,
    db: { salvar: recusa, sincronizarMeta: recusa }, avisar, falhou: nada, abrir: nada, exemplo: true, alternar: alternarExemplos });
}
const ofertasTeste = tela => verExemplos ? telaExemplos(tela) : emTeste(tela, {
  alternar: alternarExemplos,
  cartoes, vendas, gastos: gastosTodos, impostos, metas, eventos, catalogoMeta, statusMeta, db, avisar, falhou, abrir: abrirCartao,
  salvouMeta: linha => { metas = { ...metas, [linha.id.slice(5)]: linha.dados }; juntarGastos(); render(); },
  recarregar: async () => { await carregar(); render(); },
  salvou: linha => { cartoes = [...cartoes.filter(x => x.id !== linha.id), linha]; render(); },
});

/* ---------- Contingência ---------- */
function contingencia(tela) {
  const conta = s => contas.filter(c => c.status === s).length;
  tela.innerHTML = `
    <div class="topo"><h1>Contingência</h1>${conta('pronta') ? '' : '<span class="selo alerta">Nenhuma conta pronta de reserva</span>'}<button class="btn primario" data-conta="">Nova conta</button></div>
    <div class="numeros">${Object.entries(STATUS).map(([s, n], i) => `<article class="bloco vidro" style="--i:${i}"><h3>${n}</h3><span class="numero">${conta(s)}</span></article>`).join('')}</div>
    <div class="tabela vidro"><table><thead><tr><th>Tipo</th><th>Nome</th><th>Status</th><th>Responsável</th><th>Oferta</th><th>Gasto / limite</th></tr></thead><tbody>
      ${contas.map(c => `<tr data-conta="${esc(c.id)}" tabindex="0"><td>${esc(c.tipo)}</td><td>${esc(c.nome)}</td>
        <td><span class="selo ${c.status === 'pronta' || c.status === 'em_uso' ? 'bom' : c.status === 'aquecendo' ? 'alerta' : 'ruim'}">${STATUS[c.status]}</span></td>
        <td>${esc(c.responsavel)}</td><td>${esc(cartoes.find(x => x.id === c.oferta_id)?.titulo || '—')}</td><td>${esc(c.gasto ?? '—')} / ${esc(c.limite ?? '—')}</td></tr>`).join('') || '<tr><td colspan="6">Nenhuma conta cadastrada. Comece em "Nova conta".</td></tr>'}
    </tbody></table></div>`;
}

function abrirConta(c) {
  const m = $('#modal');
  m.classList.remove('ficha');
  m.innerHTML = `<form>
    <div class="cabeca"><h2 style="margin-right:auto">${c.id ? 'Editar conta' : 'Nova conta'}</h2><button type="button" class="btn quieto" data-fechar>Fechar</button></div>
    <p class="selo alerta">Não escreva senha, token ou dado de cartão aqui</p>
    <div class="grade">
      ${opcoes('tipo', 'Tipo', c.tipo, TIPOS.map(t => [t, t]))}${campo('nome', 'Nome', c.nome, 'required')}${campo('identificacao', 'ID', c.identificacao)}
      ${opcoes('status', 'Status', c.status || 'aquecendo', Object.entries(STATUS))}${opcoes('responsavel', 'Responsável', c.responsavel, [['Eduardo', 'Eduardo'], ['Kaio', 'Kaio']])}
      ${opcoes('oferta_id', 'Oferta que está usando', c.oferta_id, [['', 'Nenhuma'], ...cartoes.map(x => [x.id, x.titulo])])}
      ${campo('gasto', 'Gasto', c.gasto, 'type="number" step="0.01"')}${campo('limite', 'Limite', c.limite, 'type="number" step="0.01"')}
      ${campo('criada_em', 'Criada em', c.criada_em, 'type="date"')}${campo('ultimo_uso', 'Último uso', c.ultimo_uso, 'type="date"')}${campo('bloqueada_em', 'Bloqueada em', c.bloqueada_em, 'type="date"')}
      ${area('obs', 'Observações e motivo do bloqueio', c.obs)}
    </div>
    <footer>${c.id ? '<button type="button" class="btn quieto perigo" data-apagar>Apagar</button>' : ''}<button class="btn primario">Salvar conta</button></footer></form>`;
  const form = $('form', m);
  $('[data-fechar]', m).onclick = () => m.close();
  const apagar = $('[data-apagar]', m);
  if (apagar) apagar.onclick = async () => {
    if (!confirm(`Apagar a conta "${c.nome}" de vez?`)) return;
    try { await db.apagar('contas', c.id); contas = contas.filter(x => x.id !== c.id); m.close(); render(); } catch (e) { falhou(e); }
  };
  form.onsubmit = async ev => {
    ev.preventDefault();
    const dados = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v === '' ? null : v]));
    try {
      const salvo = await db.salvar('contas', { ...c, ...dados });
      contas = [...contas.filter(x => x.id !== salvo.id), salvo];
      m.close(); render(); avisar('Conta salva');
    } catch (e) { falhou(e); }
  };
  m.showModal();
}

/* ---------- Notificações ---------- */
function notificacoes(tela) {
  const antes = visto();
  const cpas = cartoes.filter(c => ['teste', 'escalaveis'].includes(c.lista)).map(c => ({ c, o: cpaDaOferta(c, vendas, gastosTodos) }));
  const a = [...alertas(cartoes, contas),
    ...cpas.filter(x => x.o.acima).map(x => ({ texto: `CPA acima do máximo em "${x.c.titulo}": ${x.o.real.toFixed(2)} contra ${x.o.max.valor.toFixed(2)}`, cartao: x.c.id })),
    ...cpas.filter(x => x.o.semVenda && Number(x.c.dados?.corte_gasto) > 0 && x.o.gasto >= Number(x.c.dados.corte_gasto)).map(x => ({ texto: `"${x.c.titulo}" gastou ${x.o.gasto.toFixed(2)} sem venda`, cartao: x.c.id }))];
  const quando = d => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  tela.innerHTML = `
    <div class="topo"><h1>Notificações</h1></div>
    <h2>Precisa de atenção</h2>
    <div class="lista-avisos">${a.map((x, i) => x.cartao
      ? `<button type="button" class="cartao-aviso vidro" data-abrir="${esc(x.cartao)}" style="--i:${i}"><span class="selo alerta">Alerta</span>${esc(x.texto)}</button>`
      : `<a class="vidro" href="#${x.ir}" style="--i:${i}"><span class="selo alerta">Alerta</span>${esc(x.texto)}</a>`).join('') || '<p class="vazio">Nada pendente agora.</p>'}</div>
    <h2>Vendas e pagamentos</h2>
    <div class="lista-avisos">${vendas.slice(0, 50).map((v, i) => { const [nome, cor] = nomeEvento(v.evento); return `<div class="vidro ${v.recebido_em > antes ? 'nova' : ''}" style="--i:${Math.min(i, 12)}">
      <span class="selo ${cor}">${esc(nome)}</span><span>${esc(v.produto || 'Produto não informado')}</span><b>${esc(v.moeda)} ${esc(v.valor)}</b>${v.utm_campaign ? `<span class="selo">${esc(v.utm_campaign)}</span>` : ''}<time>${quando(v.recebido_em)}</time></div>`; }).join('') || '<p class="vazio">Nenhum aviso da Cakto ainda.</p>'}</div>`;
  $$('[data-abrir]', tela).forEach(b => (b.onclick = () => { const c = cartoes.find(x => x.id === b.dataset.abrir); if (c) abrirCartao(c); }));
  if (vendas[0]) localStorage.setItem('avisos_vistos', vendas[0].recebido_em);
  contarNovas();
}

/* ---------- Configurações ---------- */
async function config(tela) {
  const salvos = Object.fromEntries((await db.segredos()).map(s => [s.nome, s.atualizado_em]));
  const estado = n => salvos[n] ? `<span class="selo bom">Guardado em ${new Date(salvos[n]).toLocaleDateString('pt-BR')}</span>` : '<span class="selo">Não informado</span>';
  const segredo = (n, rotulo) => `<form data-segredo="${n}"><label>${rotulo}<input type="password" name="v" autocomplete="off" placeholder="${salvos[n] ? 'Cole um novo para trocar' : 'Cole aqui'}"></label>${estado(n)}<button class="btn">Guardar</button></form>`;
  tela.innerHTML = `
    <div class="topo"><h1>Configurações</h1></div>
    <p class="vazio">O que for guardado aqui vai para o servidor e não volta a aparecer na tela. A Cakto já pode enviar as vendas; a Meta e os números da Análise vêm na etapa do tracker.</p>
    <div class="integracoes">
      <article class="bloco vidro integracoes-meta"><h2>Meta Ads</h2><p>Token com permissão só de leitura (ads_read) e os IDs das contas de anúncio.</p>${segredo('meta_token', 'Token de acesso')}${segredo('meta_contas', 'IDs das contas (separados por vírgula)')}</article>
      <article class="bloco vidro" style="--i:1"><h2>Cakto</h2><p>Cadastre este endereço como webhook na Cakto. A chave secreta digitada lá precisa ser a mesma guardada aqui.</p>
        <label>Endereço do webhook<input readonly value="${URL_WEBHOOK}" data-url></label><button type="button" class="btn" data-copiar style="justify-self:start">Copiar endereço</button>${segredo('cakto_webhook_secret', 'Chave secreta do webhook')}</article>
      <article class="bloco vidro" style="--i:2"><h2>Google, Kwai, TikTok e Taboola</h2><p>Ficam para depois. A primeira versão usa só a Meta.</p></article>
    </div>
    <h2>Últimos avisos recebidos da Cakto</h2>
    <div class="tabela vidro"><table><thead><tr><th>Recebido</th><th>Evento</th><th>Produto</th><th>Valor</th><th>utm_source</th><th>utm_campaign</th><th>utm_content</th></tr></thead><tbody>
      ${vendas.slice(0, 10).map(v => `<tr><td>${new Date(v.recebido_em).toLocaleString('pt-BR')}</td><td>${esc(v.evento)}</td><td>${esc(v.produto)}</td><td>${esc(v.moeda)} ${esc(v.valor)}</td><td>${esc(v.utm_source || '—')}</td><td>${esc(v.utm_campaign || '—')}</td><td>${esc(v.utm_content || '—')}</td></tr>`).join('') || '<tr><td colspan="7">Nada recebido ainda. Use o evento de teste na Cakto.</td></tr>'}
    </tbody></table></div>`;
  $('[data-copiar]', tela).onclick = async () => { try { await navigator.clipboard.writeText(URL_WEBHOOK); avisar('Endereço copiado'); } catch { $('[data-url]', tela).select(); avisar('Selecione e copie com Ctrl+C'); } };
  $$('form[data-segredo]', tela).forEach(f => (f.onsubmit = async ev => {
    ev.preventDefault();
    if (!f.v.value.trim()) return avisar('Cole o valor antes de guardar');
    try { await db.salvarSegredo(f.dataset.segredo, f.v.value); f.v.value = ''; await config(tela); avisar('Guardado no servidor'); } catch (e) { falhou(e); }
  }));
}

/* ---------- navegação ---------- */
const tarefas = tela => telaTarefas(tela, {
  lista: lista_tarefas, db, avisar, falhou,
  salvou: linha => { lista_tarefas = [...lista_tarefas.filter(x => x.id !== linha.id), ...(linha.dados.apagada ? [] : [linha])]; render(); },
});
const orcamento = tela => telaOrcamento(tela, {
  fixas: lista_despesas, movs: lista_movs, vendas, gastos: gastosTodos, cartoes, impostos, gastoContas, statusMeta, db, avisar, falhou,
  salvou: linha => {
    const trocar = lista => [...lista.filter(x => x.id !== linha.id), ...(linha.dados.apagada ? [] : [linha])];
    if (linha.id.startsWith('mov:')) lista_movs = trocar(lista_movs); else lista_despesas = trocar(lista_despesas);
    render();
  },
});
const TELAS = { producao, teste: ofertasTeste, tarefas, orcamento, analise, contingencia, notificacoes, config };
const atual = () => (TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'producao');

async function render() {
  desenhada = assinatura;
  const nome = atual(), tela = $('#tela');
  const rolagem = $('.quadro', tela)?.scrollLeft || 0;
  $$('.flutuante a, .sino').forEach(a => (a.hash === '#' + nome ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const i = $$('.flutuante a').findIndex(a => a.hash === '#' + nome), marca = $('.indicador');
  marca.hidden = i < 0;
  if (i >= 0) marca.style.transform = `translateY(${i * 50}px)`;
  try { await TELAS[nome](tela); } catch (e) { falhou(e); }
  const q = $('.quadro', tela); if (q) q.scrollLeft = rolagem;
}

document.addEventListener('click', e => {
  if (e.target.closest('.cartao a')) return;
  const alvo = e.target.closest('[data-nova], [data-ir], [data-conta], .cartao, tr[data-id]');
  if (!alvo || alvo.closest('#modal')) return;
  if (alvo.dataset.nova) return abrirCartao({ lista: alvo.dataset.nova, titulo: '', dados: {}, checklist: {} });
  if (alvo.dataset.ir) return $(`[data-col="${alvo.dataset.ir}"]`).scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  if ('conta' in alvo.dataset) return abrirConta(contas.find(c => c.id === alvo.dataset.conta) || {});
  const c = cartoes.find(x => x.id === alvo.dataset.id); if (c) abrirCartao(c);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-id], tr[data-conta], .cartao')) e.target.click(); });
// aba escondida cancela a transição; a tela é redesenhada do mesmo jeito
addEventListener('hashchange', () => (document.startViewTransition ? document.startViewTransition(render).ready.catch(() => {}) : render()));

async function iniciar(acabouDeEntrar) {
  const logado = await db.sessao();
  $('#login').hidden = !!logado; $('#app').hidden = !logado;
  if (!logado) return;
  abertura(acabouDeEntrar);
  if (!(await db.ehMembro())) {
    await db.sair(); $('.portal')?.remove(); $('#login').hidden = false; $('#app').hidden = true;
    $('.erro').textContent = 'Este usuário ainda não foi liberado no painel.'; return;
  }
  await carregar(); render();
  // mudança do outro sócio aparece sozinha; não redesenha com um cartão aberto
  let t; db.aoMudar(() => { clearTimeout(t); t = setTimeout(async () => {
    const ultima = vendas[0]?.recebido_em || '';
    await carregar();
    if (vendas[0] && vendas[0].recebido_em > ultima) avisar(`${nomeEvento(vendas[0].evento)[0]}: ${vendas[0].moeda} ${vendas[0].valor}`);
    redesenharSeMudou();
  }, 400); });
  // Coleta de mídia somente enquanto o painel estiver aberto. Não altera campanhas.
  const sincronizarAberto = async () => {
    if (document.hidden || verExemplos || location.search.includes('demo') || (!statusMeta.atualizado && !cartoes.some(c => c.lista === 'teste')) || sincronizarAberto.ocupado) return;
    sincronizarAberto.ocupado = true;
    try { await db.sincronizarMeta(false); await carregar(); redesenharSeMudou(); }
    catch (e) { avisar(e.message || 'Falha ao atualizar a Meta'); }
    finally { sincronizarAberto.ocupado = false; }
  };
  if (!iniciar.metaTimer) { iniciar.metaTimer = setInterval(sincronizarAberto, 300000); sincronizarAberto(); }
}

$('#form-login').onsubmit = async e => {
  e.preventDefault();
  $('.erro').textContent = '';
  try { await db.entrar(e.target.email.value, e.target.senha.value); await iniciar(true); }
  catch { $('.erro').textContent = 'E-mail ou senha não conferem.'; }
};
$('#sair').onclick = async () => { await db.sair(); sessionStorage.removeItem('entrou'); location.reload(); };
prepararLogin();
iniciar().catch(falhou);
