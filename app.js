import { db, URL_WEBHOOK } from './dados.js';
import { CHECKLISTS, PAISES, alertas, cpaMaximo, criterios, esc, nomeEvento, urlSegura } from './regras.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const FLUXO = [['mineracao', 'Mineração'], ['observacao', 'Em observação'], ['modelagem', 'Modelagem'], ['criacao', 'Criação'], ['prontas', 'Prontas'], ['teste', 'Em teste'], ['escalaveis', 'Escaláveis']];
const SAIDAS = [['rejeitadas', 'Ofertas rejeitadas'], ['descartadas', 'Descartadas'], ['reciclagem', 'Reciclagem']];
const LISTAS = [...FLUXO, ...SAIDAS];
const NOME = Object.fromEntries(LISTAS);
const STATUS = { aquecendo: 'Aquecendo', pronta: 'Pronta', em_uso: 'Em uso', restrita: 'Restrita', bloqueada: 'Bloqueada' };
const TIPOS = ['BM', 'Conta de anúncio', 'Página', 'Perfil', 'Pixel', 'Domínio'];

let cartoes = [], contas = [], vendas = [], busca = '';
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

async function carregar() { [cartoes, contas, vendas] = await Promise.all([db.listar('cartoes'), db.listar('contas'), db.ultimasVendas()]); contarNovas(); }

/* ---------- campos ---------- */
const campo = (nome, rotulo, v, extra = '') => `<label>${rotulo}<input name="${nome}" value="${esc(v)}" ${extra}></label>`;
const area = (nome, rotulo, v) => `<label class="larga">${rotulo}<textarea name="${nome}">${esc(v)}</textarea></label>`;
const opcoes = (nome, rotulo, v, lista) => `<label>${rotulo}<select name="${nome}">${lista.map(([id, n]) => `<option value="${esc(id)}" ${id === (v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;

/* ---------- Produção ---------- */
const feitos = (c, fase) => CHECKLISTS[fase].filter((_, i) => c.checklist?.[fase]?.[i]?.feito).length;

function cartaoHTML(c) {
  const d = c.dados || {}, img = urlSegura((d.imagens || '').split('\n')[0] || '');
  const selos = criterios(d).map(k => `<span class="selo ${k.ok === true ? 'bom' : k.ok === false ? 'ruim' : ''}">${esc(k.nome)}</span>`).join('');
  const lista = CHECKLISTS[c.lista], n = lista ? feitos(c, c.lista) : 0;
  return `<button type="button" class="cartao" data-id="${esc(c.id)}">
    ${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <h3>${esc(c.titulo)}</h3>
    <span class="meta">${esc([d.dominio, d.idioma, d.paises, d.anunciantes ? d.anunciantes + ' anunciantes' : ''].filter(Boolean).join(', '))}</span>
    <span class="selos">${selos}${c.motivo && ['descartadas', 'rejeitadas'].includes(c.lista) ? `<span class="selo alerta">${esc(c.motivo)}</span>` : ''}</span>
    ${lista ? `<span class="meta">${n} de ${lista.length} feitos</span><span class="barra" style="--p:${n / lista.length}"><i></i></span>` : ''}
  </button>`;
}

const daLista = id => cartoes.filter(c => c.lista === id && (!busca || JSON.stringify([c.titulo, c.dados]).toLowerCase().includes(busca))).sort((a, b) => a.posicao - b.posicao);

function producao(tela) {
  const total = cartoes.filter(c => c.lista === 'mineracao').length;
  tela.innerHTML = `
    <div class="topo"><h1>Produção</h1>
      ${total >= 150 ? '<span class="selo alerta">Mineração com 150 ou mais: busca de novas em pausa</span>' : ''}
      <input type="search" placeholder="Buscar oferta" aria-label="Buscar oferta" value="${esc(busca)}">
      <button class="btn primario" data-nova="mineracao">Nova oferta</button></div>
    <div class="subida">${FLUXO.map(([id, n], i) => `<button type="button" class="degrau" data-ir="${id}" style="--n:${i}"><i></i><span><b>${cartoes.filter(c => c.lista === id).length}</b>${n}</span></button>`).join('')}</div>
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
  if (destino !== c.lista && ['descartadas', 'rejeitadas'].includes(destino)) {
    motivo = prompt(`Motivo para mover "${c.titulo}" para ${NOME[destino]}:`);
    if (!motivo?.trim()) return render();
  }
  const posDe = el => el && cartoes.find(x => x.id === el.dataset.id)?.posicao;
  const antes = posDe(ev.item.previousElementSibling), depois = posDe(ev.item.nextElementSibling);
  const posicao = antes != null && depois != null ? (antes + depois) / 2 : antes != null ? antes + 1 : depois != null ? depois - 1 : 1;
  const pendentes = destino !== c.lista && CHECKLISTS[c.lista] ? CHECKLISTS[c.lista].length - feitos(c, c.lista) : 0;
  const novo = { ...c, lista: destino, posicao, motivo };
  try {
    Object.assign(c, await db.salvar('cartoes', novo));
    if (pendentes && !['descartadas', 'rejeitadas'].includes(destino)) avisar(`Movida com ${pendentes} item(ns) pendente(s) em ${NOME[ev.from.dataset.lista]}`);
  } catch (e) { falhou(e); }
  render();
}

/* ---------- cartão aberto ---------- */
function abrirCartao(c) {
  const d = c.dados || {}, m = $('#modal');
  const fases = ['modelagem', 'criacao', 'prontas', 'escalaveis'];
  const ordem = FLUXO.findIndex(f => f[0] === c.lista);
  const visiveis = fases.filter(f => f === c.lista || c.checklist?.[f]?.some(i => i?.feito || i?.desc) || (ordem >= 0 && FLUXO.findIndex(x => x[0] === f) <= ordem));
  const links = [d.biblioteca, ...(d.links || '').split('\n'), d.instagram, d.drive].map(u => urlSegura(u || '')).filter(Boolean);
  const imagens = (d.imagens || '').split('\n').map(u => urlSegura(u)).filter(Boolean);

  m.innerHTML = `<form method="dialog">
    <div class="cabeca"><input name="titulo" value="${esc(c.titulo)}" placeholder="Nome da oferta" aria-label="Nome da oferta" required>
      <button type="button" class="btn quieto" data-fechar>Fechar</button></div>
    <div class="grade">
      ${opcoes('lista', 'Lista', c.lista, LISTAS)}
      ${campo('motivo', 'Motivo (descartada ou rejeitada)', c.motivo)}
    </div>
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
    </fieldset>
    <fieldset><legend>Preço e CPA máximo</legend><div class="grade">
      ${opcoes('pais', 'País de venda', d.pais, [['', 'Definir na Modelagem'], ...PAISES.map(p => [p, p])])}
      ${campo('ticket', 'Ticket (R$ no Brasil, US$ fora)', d.ticket, 'type="number" step="0.01" min="0"')}
    </div><div class="cpa" aria-live="polite"></div></fieldset>
    ${visiveis.map(f => `<fieldset><legend>${NOME[f]}</legend>${CHECKLISTS[f].map((t, i) => { const it = c.checklist?.[f]?.[i] || {}; return `
      <div class="item"><input type="checkbox" id="k-${f}-${i}" data-fase="${f}" data-i="${i}" ${it.feito ? 'checked' : ''}>
        <div><label for="k-${f}-${i}">${esc(t)}</label><textarea data-fase="${f}" data-desc="${i}" placeholder="O que vamos fazer" aria-label="Descrição: ${esc(t)}">${esc(it.desc)}</textarea></div></div>`; }).join('')}
      ${f === 'criacao' ? `<label>Código do layout da página<textarea name="layout" placeholder="Cole aqui o layout sugerido na Modelagem">${esc(d.layout)}</textarea></label><button type="button" class="btn" data-baixar>Baixar layout (.html)</button>` : ''}
    </fieldset>`).join('')}
    ${c.lista === 'teste' ? `<fieldset><legend>Em teste</legend><div class="grade">
      ${opcoes('conta', 'Conta usada', d.conta, [['', 'Nenhuma'], ...contas.map(x => [x.id, x.nome])])}${campo('inicio_teste', 'Início do teste', d.inicio_teste, 'type="date"')}
      ${campo('corte_gasto', 'Gastar até X sem venda', d.corte_gasto, 'type="number" step="0.01"')}${campo('corte_dias', 'Avaliar após N dias', d.corte_dias, 'type="number"')}
    </div></fieldset>` : ''}
    <fieldset><legend>Observações</legend>${area('obs', 'Notas livres', d.obs)}</fieldset>
    <footer>${c.id ? '<button type="button" class="btn quieto perigo" data-apagar>Apagar</button>' : ''}<button class="btn primario" value="salvar">Salvar oferta</button></footer>
  </form>`;

  const form = $('form', m);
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
    const novo = { ...c, titulo, lista, motivo, dados: { ...d, ...resto }, checklist, posicao: c.posicao ?? Date.now() / 1e6 };
    try {
      const salvo = await db.salvar('cartoes', novo);
      cartoes = [...cartoes.filter(x => x.id !== salvo.id), salvo];
      m.close(); render(); avisar('Oferta salva');
    } catch (e) { falhou(e); }
  };
  m.showModal();
}

/* ---------- Análise ---------- */
function analise(tela) {
  const metricas = ['Faturamento líquido', 'Gastos com anúncios', 'ROAS', 'Lucro', 'ROI', 'Margem', 'Vendas pendentes', 'Vendas reembolsadas', 'Custos de produto', 'Despesas adicionais', 'Taxas', 'Imposto sobre vendas', 'Imposto Meta Ads', 'Imposto total', 'Reembolso', 'Chargeback', 'Taxa de aprovação'];
  const grupos = ['Vendas por produto', 'Vendas por pagamento', 'Vendas por fonte'];
  const ativas = cartoes.filter(c => ['teste', 'escalaveis'].includes(c.lista));
  tela.innerHTML = `
    <div class="topo"><h1>Análise</h1><span class="selo alerta">Tracker ainda não conectado: sem números</span></div>
    <div class="filtros">
      <div class="pilulas" role="group" aria-label="Período">${['Hoje', '7 dias', '30 dias'].map((p, i) => `<button type="button" aria-pressed="${i === 1}">${p}</button>`).join('')}</div>
      ${['Conta de anúncio', 'Fonte de tráfego', 'Plataforma', 'Produto'].map(f => `<select aria-label="${f}" disabled><option>${f}</option></select>`).join('')}
    </div>
    <div class="numeros">
      ${metricas.slice(0, 4).map((n, i) => `<article class="bloco vidro" style="--i:${i}"><h3>${n}</h3><span class="numero">—</span></article>`).join('')}
      <article class="bloco vidro largo" style="--i:4"><h3>Funil de conversão</h3><div class="funil">${['Cliques', 'Visitas na página', 'Checkout iniciado', 'Vendas aprovadas'].map((n, i) => `<div style="--w:${100 - i * 18}%;--i:${i}">${n}: —</div>`).join('')}</div></article>
      ${metricas.slice(4).map((n, i) => `<article class="bloco vidro" style="--i:${i + 5}"><h3>${n}</h3><span class="numero">—</span></article>`).join('')}
      ${grupos.map((n, i) => `<article class="bloco vidro" style="--i:${i + 18}"><h3>${n}</h3><p class="vazio">Aparece quando a Cakto estiver conectada.</p></article>`).join('')}
    </div>
    <h2>Ofertas ativas</h2>
    <div class="tabela vidro"><table><thead><tr><th>Oferta</th><th>Lista</th><th>CPA máximo</th><th>CPA real</th><th>Gasto</th><th>Vendas</th><th>ROAS</th></tr></thead><tbody>
      ${ativas.map(c => { const r = c.dados?.pais && cpaMaximo(c.dados.ticket, c.dados.pais); return `<tr data-id="${esc(c.id)}"><td>${esc(c.titulo)}</td><td>${NOME[c.lista]}</td><td>${r ? `${r.moeda} ${r.valor.toFixed(2)}` : '—'}</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>`; }).join('') || '<tr><td colspan="7">Nenhuma oferta em teste ou escalando.</td></tr>'}
    </tbody></table></div>`;
  $$('.pilulas button', tela).forEach(b => (b.onclick = () => $$('.pilulas button', tela).forEach(x => x.setAttribute('aria-pressed', x === b))));
}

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
  const a = alertas(cartoes, contas), antes = visto();
  const quando = d => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  tela.innerHTML = `
    <div class="topo"><h1>Notificações</h1></div>
    <h2>Precisa de atenção</h2>
    <div class="lista-avisos">${a.map((x, i) => x.cartao
      ? `<button type="button" class="cartao-aviso vidro" data-abrir="${esc(x.cartao)}" style="--i:${i}"><span class="selo alerta">Alerta</span>${esc(x.texto)}</button>`
      : `<a class="vidro" href="#${x.ir}" style="--i:${i}"><span class="selo alerta">Alerta</span>${esc(x.texto)}</a>`).join('') || '<p class="vazio">Nada pendente agora.</p>'}</div>
    <h2>Vendas e pagamentos</h2>
    <div class="lista-avisos">${vendas.map((v, i) => { const [nome, cor] = nomeEvento(v.evento); return `<div class="vidro ${v.recebido_em > antes ? 'nova' : ''}" style="--i:${Math.min(i, 12)}">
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
const TELAS = { producao, analise, contingencia, notificacoes, config };
const atual = () => (TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'producao');

async function render() {
  const nome = atual(), tela = $('#tela');
  const rolagem = $('.quadro', tela)?.scrollLeft || 0;
  $$('.trilho nav a').forEach((a, i) => {
    const ativo = a.hash === '#' + nome;
    ativo ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    if (ativo) $('.indicador').style.transform = `translateY(${i * 44}px)`;
  });
  try { await TELAS[nome](tela); } catch (e) { falhou(e); }
  const q = $('.quadro', tela); if (q) q.scrollLeft = rolagem;
}

document.addEventListener('click', e => {
  const alvo = e.target.closest('[data-nova], [data-ir], [data-conta], .cartao, tr[data-id]');
  if (!alvo || alvo.closest('#modal')) return;
  if (alvo.dataset.nova) return abrirCartao({ lista: alvo.dataset.nova, titulo: '', dados: {}, checklist: {} });
  if (alvo.dataset.ir) return $(`[data-col="${alvo.dataset.ir}"]`).scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  if ('conta' in alvo.dataset) return abrirConta(contas.find(c => c.id === alvo.dataset.conta) || {});
  const c = cartoes.find(x => x.id === alvo.dataset.id); if (c) abrirCartao(c);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-id], tr[data-conta]')) e.target.click(); });
// aba escondida cancela a transição; a tela é redesenhada do mesmo jeito
addEventListener('hashchange', () => (document.startViewTransition ? document.startViewTransition(render).ready.catch(() => {}) : render()));

async function iniciar() {
  const logado = await db.sessao();
  $('#login').hidden = !!logado; $('#app').hidden = !logado;
  if (!logado) return;
  if (!(await db.ehMembro())) {
    await db.sair(); $('#login').hidden = false; $('#app').hidden = true;
    $('.erro').textContent = 'Este usuário ainda não foi liberado no painel.'; return;
  }
  await carregar(); render();
  // mudança do outro sócio aparece sozinha; não redesenha com um cartão aberto
  let t; db.aoMudar(() => { clearTimeout(t); t = setTimeout(async () => {
    const ultima = vendas[0]?.recebido_em || '';
    await carregar();
    if (vendas[0] && vendas[0].recebido_em > ultima) avisar(`${nomeEvento(vendas[0].evento)[0]}: ${vendas[0].moeda} ${vendas[0].valor}`);
    if (!$('#modal').open && atual() !== 'config') render();
  }, 400); });
}

$('#form-login').onsubmit = async e => {
  e.preventDefault();
  $('.erro').textContent = '';
  try { await db.entrar(e.target.email.value, e.target.senha.value); await iniciar(); }
  catch { $('.erro').textContent = 'E-mail ou senha não conferem.'; }
};
$('#sair').onclick = async () => { await db.sair(); location.reload(); };
iniciar().catch(falhou);
