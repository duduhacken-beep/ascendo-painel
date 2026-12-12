// Tabela de mídia no formato da Utmify: Contas, Campanhas, Conjuntos e Anúncios, com as mesmas colunas.
// oferta = { id, titulo, moeda (da venda), moedaConta, fator (gasto -> moeda da venda, com imposto), linhas, vendas, objetos }
import { porNivel, doUtm, diaDe, semUtm } from './rastreamento.js?v=20261212a';
import { aquisicoes, diaLocal, moedaTexto } from './metricas.js?v=20261212a';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const razao = (a, b) => (b > 0 ? a / b : null);
const SEP = '\u001f';

const NIVEIS = [['conta', 'Contas', 'conta'], ['campanha', 'Campanhas', 'campanha'], ['conjunto', 'Conjuntos', 'conjunto'], ['anuncio', 'Anúncios', 'anúncio']];
const PERIODOS = [['max', 'Máximo'], ['0', 'Hoje'], ['1', 'Ontem'], ['7', 'Últimos 7 dias'], ['14', 'Últimos 14 dias'], ['30', 'Últimos 30 dias']];

export function intervalo(periodo, hoje = new Date()) {
  const dia = n => diaLocal(new Date(hoje - n * 864e5));
  if (periodo === 'max') return ['', '9999'];
  if (periodo === '1') return [dia(1), dia(1)];
  return [dia(Math.max(0, Number(periodo) - 1)), dia(0)];
}

// soma as linhas da tabela e refaz as divisões
export function somar(linhas) {
  const s = campo => linhas.reduce((t, y) => t + (Number(y[campo]) || 0), 0);
  return derivar(Object.fromEntries(['vendas', 'gasto', 'liquido', 'custosAtribuidos', 'checkouts', 'impressoes', 'cliques'].map(c => [c, s(c)])));
}

// Faturamento = vendas aprovadas sem as taxas da Cakto; Lucro = faturamento - gastos
export function derivar(y) {
  const lucro = y.liquido - y.gasto - (y.custosAtribuidos || 0);
  return { ...y, lucro, cpa: razao(y.gasto, y.vendas), roas: razao(y.liquido, y.gasto), margem: y.liquido > 0 ? lucro / y.liquido : null,
    roi: razao(lucro, y.gasto), cpi: razao(y.gasto, y.checkouts), cpc: razao(y.gasto, y.cliques), ctr: razao(y.cliques, y.impressoes), cpm: razao(y.gasto * 1000, y.impressoes) };
}

const ligado = s => (!s ? null : /^(active|ativ|em veicula|veiculando)/i.test(s) && !/inativ/i.test(s));
export function estadoMeta(obj = {}, agora = new Date()) {
  const s = String(obj.status || '').toUpperCase();
  if (/PAUSED|ARCHIVED|DELETED/.test(s)) return ['PAUSED', 'Pausada'];
  if (/DISAPPROVED|WITH_ISSUES|PENDING_BILLING/.test(s)) return ['ISSUE', 'Com problema'];
  if (obj.inicio && new Date(obj.inicio) > agora && /ACTIVE|PENDING_REVIEW|PREAPPROVED|IN_PROCESS/.test(s)) return ['SCHEDULED', 'Programada'];
  if (/PENDING_REVIEW|IN_PROCESS/.test(s)) return ['REVIEW', 'Em análise'];
  if (obj.fim && new Date(obj.fim) < agora) return ['ENDED', 'Encerrada'];
  return ligado(s) ? ['ACTIVE', 'Ativa'] : s ? ['PAUSED', 'Desativada'] : ['', 'Sem informação'];
}

// status, orçamento e lances vêm da Meta (objetos) ou das colunas da planilha
function doObjeto(o, nivel, r) {
  const dele = r.linhasOrigem;
  const ultimo = campo => [...dele].sort((a, b) => String(a.dia || '').localeCompare(String(b.dia || ''))).reverse().find(l => l[campo])?.[campo];
  const obj = o.objetos?.[r.id] || {};
  const status = obj.status || ultimo('veic_' + nivel) || '';
  return { status, inicio: obj.inicio || ultimo('inicio') || '', fim: obj.fim || '', orcamento: obj.orcamento ?? (ultimo('orc_' + nivel) || null), tipoOrcamento: obj.tipo_orcamento || '',
    atualizado: obj.atualizado || '', lance: obj.lance ?? null, gastoMin: obj.gasto_min ?? null, gastoMax: obj.gasto_max ?? null, contaId: ultimo('conta_id'), conta: ultimo('conta') || '(conta não informada)' };
}

// monta os quatro níveis; cada nível respeita o que está marcado nos de cima
export function montar(ofertas, marcados) {
  const filhos = (o, nivel, linhas, vendas, chaveDe) => porNivel(nivel, linhas, vendas, { fator: o.fator, plano: o.plano, impostos: o.impostos }).map(r => derivar({
    ...r, ...doObjeto(o, nivel, r), chave: chaveDe + SEP + r.chave, o, deLinhas: r.linhasOrigem, deVendas: r.vendasOrigem }));
  const descer = (pais, nivel, filho, utm) => pais.flatMap(p => {
    const l = p.deLinhas;
    const ids = new Set(l.map(y => String(y[nivel + '_id'] || '')).filter(Boolean));
    const v = p.deVendas;
    return filhos(p.o, filho, l, v, p.chave);
  });
  const escolher = (lista, nivel) => { const m = lista.filter(y => marcados[nivel].has(y.chave)); return m.length ? m : lista; };

  const todas = ofertas.flatMap(o => filhos(o, 'campanha', [...o.linhas, ...(o.estrutura || [])], o.vendas, o.id));
  const chaveConta = y => y.contaId || y.conta;
  const conta = [...new Set(todas.map(chaveConta))].map(chave => ({ ...somar(todas.filter(y => chaveConta(y) === chave)), nome: todas.find(y => chaveConta(y) === chave).conta, chave, status: '' }));
  const campanha = marcados.conta.size ? todas.filter(y => marcados.conta.has(chaveConta(y))) : todas;
  const conjunto = descer(escolher(campanha, 'campanha'), 'campanha', 'conjunto', 'utm_term');
  const anuncio = descer(escolher(conjunto, 'conjunto'), 'conjunto', 'anuncio', 'utm_medium');
  return { conta, campanha, conjunto, anuncio };
}

const estados = new Map();
const estadoDe = id => estados.get(id) || estados.set(id, { aba: 'campanha', nome: '', status: '', periodo: 'max', conta: '', produto: '', moeda: '',
  marcados: { conta: new Set(), campanha: new Set(), conjunto: new Set(), anuncio: new Set() } }).get(id);

export function tabelaMeta(el, { chave, ofertas, atualizar }) {
  const e = estadoDe(chave);
  const moedas = [...new Set(ofertas.map(o => o.moeda))];
  if (!moedas.includes(e.moeda)) e.moeda = moedas[0] || 'BRL';
  const contas = [...new Map(ofertas.flatMap(o => [...o.linhas, ...(o.estrutura || [])].map(l => [l.conta_id || l.conta || '(conta não informada)', l.conta || '(conta não informada)']))).entries()];

  const escolha = (campo, rotulo, itens) => `<label>${rotulo}<select data-filtro="${campo}">${itens.map(([v, n]) => `<option value="${esc(v)}" ${v === e[campo] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  el.innerHTML = `
    <nav class="niveis" aria-label="Nível"></nav>
    <div class="acoes"><span data-rastreio></span>${atualizar ? '<button type="button" class="btn primario" data-atualizar>Atualizar</button>' : ''}</div>
    <div class="filtros-meta">
      <label>Nome<input type="search" data-filtro="nome" placeholder="Filtrar por nome" value="${esc(e.nome)}"></label>
      ${escolha('status', 'Status', [['', 'Qualquer'], ['ACTIVE', 'Ativa'], ['SCHEDULED', 'Programada'], ['PAUSED', 'Pausada'], ['REVIEW', 'Em análise'], ['ISSUE', 'Com problema'], ['ENDED', 'Encerrada']])}
      ${escolha('periodo', 'Período de visualização', PERIODOS)}
      ${escolha('conta', 'Conta de anúncio', [['', 'Qualquer'], ...contas])}
      ${ofertas.length > 1 ? escolha('produto', 'Produto', [['', 'Qualquer'], ...ofertas.map(o => [o.id, o.titulo])]) : ''}
      ${moedas.length > 1 ? escolha('moeda', 'Moeda', moedas.map(m => [m, m])) : ''}
    </div>
    <div class="tabela utm"></div>`;

  const desenhar = () => {
    const [de, ate] = intervalo(e.periodo);
    const noPeriodo = y => { const d = diaDe(y); return d >= de && d <= ate; };
    const visiveis = ofertas.filter(o => o.moeda === e.moeda && (!e.produto || o.id === e.produto)).map(o => ({ ...o,
      estrutura: (o.estrutura || []).filter(l => !e.conta || (l.conta_id || l.conta || '(conta não informada)') === e.conta),
      linhas: o.linhas.filter(l => noPeriodo(l) && (!e.conta || (l.conta_id || l.conta || '(conta não informada)') === e.conta)), vendas: o.vendas.filter(noPeriodo) }));
    const niveis = montar(visiveis, e.marcados);
    const [, plural, um] = NIVEIS.find(n => n[0] === e.aba);
    const lista = niveis[e.aba].filter(y => (!e.nome || y.nome.toLowerCase().includes(e.nome.toLowerCase()))
      && (!e.status || estadoMeta(y)[0] === e.status));

    const acima = { conta: [], campanha: ['conta'], conjunto: ['campanha', 'conta'], anuncio: ['conjunto', 'campanha', 'conta'] };
    el.querySelector('.niveis').innerHTML = NIVEIS.map(([id, nome]) => {
      const pai = acima[id].find(p => e.marcados[p].size), n = id === 'anuncio' ? 0 : e.marcados[id].size;
      const de_ = pai ? ` para ${e.marcados[pai].size} ${NIVEIS.find(x => x[0] === pai)[2]}${e.marcados[pai].size > 1 ? 's' : ''}` : '';
      return `<span class="aba-nivel ${id === e.aba ? 'ativa' : ''}"><button type="button" data-nivel="${id}" aria-pressed="${id === e.aba}">${nome}${de_}</button>${n ? `<button type="button" class="marcados" data-limpar="${id}" aria-label="Limpar seleção">${n} selecionado${n > 1 ? 's' : ''} ×</button>` : ''}</span>`;
    }).join('');

    const pagas = visiveis.flatMap(o => o.vendas).filter(v => v.status === 'paid');
    const sem = semUtm(pagas), total_ = aquisicoes(pagas).length;
    el.querySelector('[data-rastreio]').innerHTML = !pagas.length ? '<span class="selo">Sem vendas no período</span>'
      : sem ? `<span class="selo alerta">${sem} de ${total_} venda(s) sem rastreio</span>` : '<span class="selo bom">Todas as vendas trackeadas</span>';

    const din = (n, moeda = e.moeda) => (n == null || n === '' ? 'N/A' : moedaTexto(Number(n), moeda));
    const inteiro = n => Math.round(n || 0).toLocaleString('pt-BR');
    const pct = n => (n == null ? 'N/A' : (n * 100).toFixed(2).replace('.', ',') + '%');
    const x = n => (n == null ? 'N/A' : n.toFixed(2).replace('.', ',') + 'x');
    const quando = s => (s ? new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'N/A');
    const situacao = y => { const [id, texto] = estadoMeta(y); return `<span class="situacao ${id === 'ACTIVE' ? 'on' : ''}" title="${esc(y.status || '')}">${texto}</span>`; };

    // [título, como se calcula, valor da linha]
    const COLUNAS = [
      ['Orçamento', 'Definido na Meta', y => (y.orcamento == null ? 'N/A' : din(y.orcamento, y.o.moedaConta) + (y.tipoOrcamento ? `<small>${y.tipoOrcamento}</small>` : ''))],
      ['Últ. atualização', 'Última mudança na Meta', y => quando(y.atualizado)],
      ['Início previsto', 'Data e hora de início informadas pela Meta, em São Paulo', y => quando(y.inicio)],
      ['Vendas', 'Vendas aprovadas na Cakto', y => inteiro(y.vendas)],
      ['CPA', 'Gastos ÷ vendas', y => din(y.cpa)],
      ['Gastos', 'Gasto na Meta, com o imposto configurado', y => din(y.gasto)],
      ['Faturamento', 'Vendas aprovadas sem as taxas da Cakto', y => din(y.liquido)],
      ['Contribuição atribuída', 'Receita líquida − mídia − imposto sobre venda − provisão − custo por aquisição. Despesas sem campanha ficam na visão geral.', y => `<span class="${y.lucro < 0 ? 'neg' : y.lucro > 0 ? 'pos' : ''}">${din(y.lucro)}</span>`],
      ['ROAS', 'Faturamento ÷ gastos', y => x(y.roas)],
      ['Margem', 'Lucro ÷ faturamento', y => pct(y.margem)],
      ['ROI', 'Lucro ÷ gastos', y => pct(y.roi)],
      ['IC', 'Finalizações de compra iniciadas (pixel)', y => inteiro(y.checkouts)],
      ['CPI', 'Gastos ÷ IC', y => din(y.cpi)],
      ['CPC', 'Gastos ÷ cliques', y => din(y.cpc)],
      ['CTR', 'Cliques ÷ impressões', y => pct(y.ctr)],
      ['CPM', 'Gastos a cada mil impressões', y => din(y.cpm)],
      ['Impressões', 'Vezes que o anúncio apareceu', y => inteiro(y.impressoes)],
      ['Cliques', 'Cliques no link', y => inteiro(y.cliques)],
      ['Bid cap', 'Limite de lance na Meta', y => din(y.lance, y.o?.moedaConta)],
      ['Gasto mín.', 'Gasto mínimo do conjunto na Meta', y => din(y.gastoMin, y.o?.moedaConta)],
      ['Gasto máx.', 'Limite de gasto na Meta', y => din(y.gastoMax, y.o?.moedaConta)],
    ];
    // a aba Contas não tem orçamento nem lance
    const colunas = e.aba === 'conta' ? COLUNAS.filter(c => !['Orçamento', 'Últ. atualização', 'Bid cap', 'Gasto mín.', 'Gasto máx.'].includes(c[0])) : COLUNAS;
    const total = { ...somar(lista), o: visiveis[0], atualizado: '', orcamento: e.aba === 'conta' ? null : lista.some(y => y.orcamento != null) ? lista.reduce((t, y) => t + (Number(y.orcamento) || 0), 0) : null, tipoOrcamento: '', lance: null, gastoMin: null, gastoMax: null };

    el.querySelector('.utm').innerHTML = `<table>
      <thead><tr><th class="f1"></th><th class="f2">Status</th><th class="f3">${um[0].toUpperCase() + um.slice(1)}</th>${colunas.map(([t, como]) => `<th title="${esc(como)}">${t}</th>`).join('')}</tr></thead>
      <tbody>${lista.map(y => {
        const marcavel = e.aba !== 'anuncio', sim = marcavel && e.marcados[e.aba].has(y.chave);
        return `<tr class="${sim ? 'marcada' : ''}"><td class="f1">${marcavel ? `<input type="checkbox" data-marcar="${esc(y.chave)}" aria-label="Selecionar ${esc(y.nome)}" ${sim ? 'checked' : ''}>` : ''}</td>
          <td class="f2">${situacao(y)}</td>
          <td class="f3">${marcavel ? `<button type="button" class="link-nivel" data-descer="${esc(y.chave)}">${esc(y.nome)}</button>` : esc(y.nome)}</td>
          ${colunas.map(c => `<td>${c[2](y)}</td>`).join('')}</tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td class="f1"></td><td class="f2"></td><td class="f3">${lista.length} ${(lista.length === 1 ? um : plural).toUpperCase()}</td>${colunas.map(c => `<td>${c[2](total)}</td>`).join('')}</tr></tfoot></table>`;
    ligar();
  };

  const mudar = (nivel, f) => {
    f(e.marcados[nivel]);
    // mudar um nível desfaz as seleções que dependiam dele
    const ordem = ['conta', 'campanha', 'conjunto', 'anuncio'];
    ordem.slice(ordem.indexOf(nivel) + 1).forEach(n => e.marcados[n].clear());
  };
  const ligar = () => {
    el.querySelectorAll('[data-nivel]').forEach(b => (b.onclick = () => { e.aba = b.dataset.nivel; desenhar(); }));
    el.querySelectorAll('[data-limpar]').forEach(b => (b.onclick = () => { mudar(b.dataset.limpar, s => s.clear()); desenhar(); }));
    el.querySelectorAll('[data-marcar]').forEach(b => (b.onchange = () => { mudar(e.aba, s => s[b.checked ? 'add' : 'delete'](b.dataset.marcar)); desenhar(); }));
    el.querySelectorAll('[data-descer]').forEach(b => (b.onclick = () => {
      mudar(e.aba, s => { s.clear(); s.add(b.dataset.descer); });
      e.aba = { conta: 'campanha', campanha: 'conjunto', conjunto: 'anuncio' }[e.aba];
      desenhar();
    }));
  };
  el.querySelectorAll('[data-filtro]').forEach(c => (c[c.type === 'search' ? 'oninput' : 'onchange'] = () => { e[c.dataset.filtro] = c.value; desenhar(); }));
  const botao = el.querySelector('[data-atualizar]');
  if (botao) botao.onclick = atualizar;
  desenhar();
}
