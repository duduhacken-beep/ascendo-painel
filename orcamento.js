// Aba Orçamento: caixa da operação. Vendas e reembolsos da Cakto entram sozinhos e os gastos das ofertas saem sozinhos; o resto é lançado à mão. Um caixa só, em R$: dólar entra pela cotação do dia.
import { esc } from './regras.js?v=20261212c';
import { diaLocal, dataVenda, cotacao, fatorCambio } from './metricas.js?v=20261212c';

const CICLOS = [['mensal', 'Mensal'], ['anual', 'Anual']];
const QUEM = [['ambos', 'Os dois'], ['Eduardo', 'Eduardo'], ['Kaio', 'Kaio']];
const MOEDAS = [['BRL', 'R$'], ['USD', 'US$']];
const TIPOS = [['saida', 'Saída'], ['entrada', 'Entrada']];
const AJUSTE = 'Ajuste de saldo';
const CATEGORIAS = { entrada: ['Vendas', 'Aporte', 'Outros'], saida: ['Gastos fixos', 'Anúncios', 'Ferramentas', 'Produto', 'Taxas e impostos', 'Outros'] };

const centavos = n => Math.round(n * 100) / 100;

// Antes desta data as vendas eram teste da equipe.
export const INICIO_AUTOMATICO = '2026-12-11';
// Entrada = valor sem a taxa da Cakto, no dia do pagamento. Reembolso/chargeback = saída no dia em que aconteceu,
// somando a taxa que a Cakto não devolve.
export function movsDeVendas(vendas) {
  return vendas.filter(v => ['paid', 'refunded', 'chargedback'].includes(v.status)).flatMap(v => {
    const data = diaLocal(dataVenda(v));
    if (!(data >= INICIO_AUTOMATICO)) return [];
    const liquido = centavos(Number(v.valor) - (Number(v.taxas) || 0));
    const mov = (sufixo, dados) => ({ id: `venda:${v.pedido_id}${sufixo}`, dados: { descricao: v.produto || 'Venda', moeda: v.moeda || 'BRL', quem: 'ambos', auto: true, ...dados } });
    const entrada = mov('', { tipo: 'entrada', categoria: 'Vendas', valor: liquido, data });
    if (v.status === 'paid') return [entrada];
    return [entrada, mov(':devolucao', { tipo: 'saida', categoria: v.status === 'refunded' ? 'Reembolsos' : 'Chargebacks',
      valor: centavos(liquido + (Number(v.taxas_retidas) || 0)), data: diaLocal(v.status_evento_em || v.recebido_em || data) })];
  });
}
// Gasto de cada oferta (Meta ou lançado nela) sai do caixa sozinho, uma linha por oferta e dia. Continua descontado
// depois que a oferta para: o dinheiro já saiu. Antes de INICIO_AUTOMATICO fica fora (já está no saldo ajustado).
const TIPOS_GASTO = { anuncio: ['Anúncios', 'Anúncios'], produto: ['Produto', 'Produto'], despesa: ['Outros', 'Despesa'] };
// contas = total por dia que a Meta cobrou em cada conta de anúncios. O que não está em nenhuma oferta (campanha sem
// o código, renomeada, excluída, cartão apagado) entra como "sem oferta": o caixa não depende do vínculo.
export function movsDeGastos(gastos, cartoes = [], impostoMeta = 0, contas = []) {
  const dias = new Map(), vistos = new Set(), atribuido = new Map(), total = new Map(), semOferta = [];
  for (const g of gastos) {
    // a mesma campanha ligada a duas ofertas conta uma vez só
    if (g.tipo === 'anuncio' && g.anuncio_id) {
      const chave = g.anuncio_id + g.dia;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
    }
    if (g.tipo === 'anuncio') atribuido.set(`${g.dia}|${g.moeda || 'BRL'}`, (atribuido.get(`${g.dia}|${g.moeda || 'BRL'}`) || 0) + (Number(g.valor) || 0));
    const valor = Number(g.valor) * (g.tipo === 'anuncio' ? 1 + (Number(impostoMeta) || 0) / 100 : 1);
    if (!(g.dia >= INICIO_AUTOMATICO && valor > 0)) continue;
    const [categoria, nome] = TIPOS_GASTO[g.tipo] || TIPOS_GASTO.despesa, moeda = g.moeda || 'BRL';
    const id = `gasto:${g.oferta_id}:${g.dia}:${g.tipo}:${moeda}`;
    const oferta = cartoes.find(c => c.id === g.oferta_id)?.titulo;
    const d = dias.get(id) || { descricao: oferta ? `${nome} · ${oferta}` : nome, tipo: 'saida', categoria, moeda, data: g.dia, quem: 'ambos', auto: 'Oferta', valor: 0 };
    d.valor += valor;
    dias.set(id, d);
  }
  for (const l of contas) total.set(`${l.dia}|${l.moeda || 'BRL'}`, (total.get(`${l.dia}|${l.moeda || 'BRL'}`) || 0) + (Number(l.gasto) || 0));
  for (const [chave, gasto] of total) {
    const [dia, moeda] = chave.split('|'), resto = centavos((gasto - (atribuido.get(chave) || 0)) * (1 + (Number(impostoMeta) || 0) / 100));
    if (dia >= INICIO_AUTOMATICO && resto > 0.05) semOferta.push({ id: `gasto:meta:${dia}:${moeda}`, dados: { descricao: 'Anúncios · Meta, fora das ofertas', tipo: 'saida', categoria: 'Anúncios', moeda, data: dia, quem: 'ambos', auto: 'Meta', valor: resto } });
  }
  return [...[...dias].map(([id, d]) => ({ id, dados: { ...d, valor: centavos(d.valor) } })), ...semOferta];
}
const somar = lista => centavos(lista.reduce((t, x) => t + Number(x.valor), 0));

// quanto pesa por mês: anual dividido por 12, inativa fora
export const totalMensal = (lista, moeda) => lista
  .filter(d => d.moeda === moeda && !d.inativa)
  .reduce((soma, d) => soma + Number(d.valor) / (d.ciclo === 'anual' ? 12 : 1), 0);

export const saldo = (movs, moeda) => centavos(movs
  .filter(m => m.moeda === moeda)
  .reduce((t, m) => t + (m.tipo === 'entrada' ? 1 : -1) * Number(m.valor), 0));

// entradas e saídas do mês por categoria; ajuste de saldo corrige o caixa, não é movimento do mês
export function fluxo(movs, moeda, mes) {
  const doMes = movs.filter(m => m.moeda === moeda && m.data?.startsWith(mes) && m.categoria !== AJUSTE);
  const lado = tipo => {
    const l = doMes.filter(m => m.tipo === tipo);
    return [[...new Set(l.map(m => m.categoria))].map(c => [c, somar(l.filter(m => m.categoria === c))]).sort((a, b) => b[1] - a[1]), somar(l)];
  };
  const [entradas, totalEntradas] = lado('entrada'), [saidas, totalSaidas] = lado('saida');
  return { entradas, saidas, totalEntradas, totalSaidas };
}

const din = (n, moeda) => `${n < 0 ? '− ' : ''}${moeda === 'BRL' ? 'R$' : 'US$'} ${Math.abs(Number(n)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rotulo = (lista, v) => lista.find(x => x[0] === v)?.[1] || '—';
const hoje = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso do navegador
const nomeMes = m => new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const dataBR = d => (d ? d.split('-').reverse().join('/') : '—');

// Sankey: entradas à esquerda, o mês no meio, destino à direita. O nome de cada faixa vai escrito, não depende de cor.
function sankey({ entradas, saidas, totalEntradas, totalSaidas }, moeda) {
  const total = Math.max(totalEntradas, totalSaidas);
  if (!total) return '<p class="vazio">Nenhuma movimentação neste mês.</p>';
  const sobra = centavos(totalEntradas - totalSaidas);
  const esq = [...entradas.map(([n, v]) => [n, v, 'var(--bom)']), ...(sobra < 0 ? [['Saldo cobriu', -sobra, 'var(--ruim)']] : [])];
  const dir = [...saidas.map(([n, v]) => [n, v, 'var(--chama)']), ...(sobra > 0 ? [['Sobrou', sobra, 'var(--bom)']] : [])];
  const W = 900, VAO = 16, BARRA = 12, XE = 180, XM = 444, XD = 708;
  const util = 240, H = util + VAO * (Math.max(esq.length, dir.length) - 1) + 24;
  const lado = (itens, x, esquerda) => {
    let y = 12 + (H - 24 - util - VAO * (itens.length - 1)) / 2, meio = (H - util) / 2;
    return itens.map(([nome, v, cor]) => {
      const h = Math.max(v / total * util, 1.5), y0 = y, m0 = meio;
      y += h + VAO; meio += v / total * util;
      const [x1, a, x2, b] = esquerda ? [x + BARRA, y0, XM, m0] : [XM + BARRA, m0, x, y0];
      const c = (x1 + x2) / 2;
      return `<g><title>${esc(nome)}: ${din(v, moeda)}</title>
        <path d="M${x1} ${a}C${c} ${a} ${c} ${b} ${x2} ${b}v${h}C${c} ${b + h} ${c} ${a + h} ${x1} ${a + h}Z" fill="${cor}" opacity=".28"/>
        <rect x="${x}" y="${y0}" width="${BARRA}" height="${h}" rx="3" fill="${cor}"/>
        <text x="${esquerda ? x - 8 : x + BARRA + 8}" y="${y0 + h / 2 + 4}" text-anchor="${esquerda ? 'end' : 'start'}" fill="var(--creme)" font-size="13">${esc(nome)}<tspan ${h > 30 ? `x="${esquerda ? x - 8 : x + BARRA + 8}" dy="16"` : 'dx="6"'} fill="var(--suave)" font-size="12">${din(v, moeda)}</tspan></text></g>`;
    }).join('');
  };
  const resumo = [...esq, ...dir].map(([n, v]) => `${n} ${din(v, moeda)}`).join(', ');
  return `<div class="sankey"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fluxo do mês: ${esc(resumo)}">
    ${lado(esq, XE, true)}${lado(dir, XD, false)}<rect x="${XM}" y="${(H - util) / 2}" width="${BARRA}" height="${util}" rx="3" fill="var(--suave)"/></svg></div>`;
}

// o que está escolhido na tela sobrevive ao redesenho
const ver = { mes: '', todos: false, categoria: '' };

// valor em R$ pela cotação do dia do lançamento (gasto fixo: a de hoje)
export function emReais(d) {
  const fator = fatorCambio(d.moeda || 'BRL', 'BRL', d.data);
  return { ...d, moeda: 'BRL', valor: fator == null ? 0 : centavos(Number(d.valor) * fator) };
}

// ponytail: cada despesa fixa ("despesa:...") e movimentação ("mov:...") é uma linha de `config`;
// apagar só marca `apagada`.
export function orcamento(tela, ctx) {
  const { fixas, vendas = [], gastos = [], cartoes = [], impostos = {}, gastoContas = [], statusMeta = {}, db, salvou, falhou, avisar } = ctx;
  const movs = [...ctx.movs, ...movsDeVendas(vendas), ...movsDeGastos(gastos, cartoes, impostos.meta, gastoContas)];
  const moeda = 'BRL', mes = ver.mes || hoje().slice(0, 7);
  const dados = movs.map(x => emReais(x.dados));
  const f = fluxo(dados, moeda, mes);
  const fixo = totalMensal(fixas.map(x => emReais(x.dados)), moeda), sobra = centavos(f.totalEntradas - fixo), caixa = saldo(dados, moeda);
  const meses = [...new Set([hoje().slice(0, 7), mes, ...dados.map(m => m.data?.slice(0, 7)).filter(Boolean)])].sort().reverse();
  const categorias = [...new Set(dados.map(m => m.categoria))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const extrato = movs.filter(({ dados: m }) => (ver.todos || m.data?.startsWith(mes)) && (!ver.categoria || m.categoria === ver.categoria))
    .sort((a, b) => b.dados.data.localeCompare(a.dados.data));
  // sem a Meta o gasto de anúncio para de entrar; a tela precisa dizer desde quando
  const quando = statusMeta.atualizado ? new Date(statusMeta.atualizado) : null;
  const velha = quando && (statusMeta.ok === false || Date.now() - quando > 36e5);
  const meta = quando ? `<span class="selo ${velha ? 'alerta' : ''}">${velha ? 'Meta com falha ou parada: pode faltar gasto. Última tentativa' : 'Meta atualizada'} ${quando.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>` : '';
  const ordem = [...fixas].sort((a, b) => !!a.dados.inativa - !!b.dados.inativa || a.dados.nome.localeCompare(b.dados.nome, 'pt-BR'));

  const cartao = (titulo, valor, nota, i, cor = '') => `<article class="bloco vidro" style="--i:${i}"><h3>${titulo}</h3><span class="numero ${cor}">${din(valor, moeda)}</span><p class="vazio">${nota}</p></article>`;
  const itens = (lista, v) => lista.map(([id, n]) => `<option value="${esc(id)}" ${id === v ? 'selected' : ''}>${esc(n)}</option>`).join('');

  tela.innerHTML = `
    <div class="topo"><h1>Orçamento</h1>
      <span class="selo ${cotacao() ? '' : 'alerta'}">${cotacao() ? `US$ 1 = ${din(cotacao(), 'BRL')} hoje` : 'Sem cotação do dólar: valores em US$ fora da soma'}</span>
      ${meta}
      <div class="filtros"><select data-mes aria-label="Mês">${itens(meses.map(m => [m, nomeMes(m)]), mes)}</select></div>
      <button type="button" class="btn primario" data-nova-mov>Lançar movimentação</button></div>
    <div class="numeros">
      ${cartao('Saldo atual', caixa, '<button type="button" class="btn" data-ajustar>Ajustar saldo</button>', 0, caixa < 0 ? 'neg' : '')}
      ${cartao('Entradas do mês', f.totalEntradas, `saiu ${din(f.totalSaidas, moeda)}`, 1)}
      ${cartao('Gastos fixos', fixo, 'comprometido por mês', 2)}
      ${cartao('Livre no mês', sobra, 'entradas menos gastos fixos', 3, sobra < 0 ? 'neg' : '')}
    </div>
    <section class="bloco vidro solto"><h2>Para onde vai o dinheiro</h2>${sankey(f, moeda)}</section>
    <div class="topo"><h2>Gastos fixos</h2><button type="button" class="btn" data-nova-despesa>Novo gasto fixo</button></div>
    <div class="tabela vidro"><table><thead><tr><th>Nome</th><th>Valor</th><th>Cobrança</th><th>Vence dia</th><th>Quem paga</th><th>Observação</th></tr></thead><tbody>
      ${ordem.map(({ id, dados: d }) => `<tr data-despesa="${esc(id)}" tabindex="0">
        <td>${esc(d.nome)} ${d.inativa ? '<span class="selo">Inativa</span>' : ''}</td><td>${din(d.valor, d.moeda)}${d.moeda === 'USD' ? ` <small>= ${din(emReais(d).valor, 'BRL')}</small>` : ''}</td><td>${rotulo(CICLOS, d.ciclo)}</td>
        <td>${esc(d.dia || '—')}</td><td>${rotulo(QUEM, d.quem)}</td><td>${esc(d.obs || '—')}</td></tr>`).join('') || '<tr><td colspan="6">Nenhum gasto fixo.</td></tr>'}
    </tbody></table></div>
    <div class="topo"><h2>Extrato</h2><div class="filtros">
      <select data-todos aria-label="Período do extrato">${itens([['', 'Mês escolhido'], ['1', 'Todos os meses']], ver.todos ? '1' : '')}</select>
      <select data-categoria aria-label="Categoria">${itens([['', 'Todas categorias'], ...categorias.map(c => [c, c])], ver.categoria)}</select></div></div>
    <div class="tabela vidro"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Quem</th><th>Valor</th></tr></thead><tbody>
      ${extrato.map(({ id, dados: m }) => `<tr data-mov="${esc(id)}" tabindex="0">
        <td>${dataBR(m.data)}</td><td>${esc(m.descricao)}${m.auto ? ` <span class="selo">${m.auto === true ? 'Cakto' : m.auto}</span>` : ''}</td><td>${esc(m.categoria)}</td><td>${rotulo(QUEM, m.quem)}</td>
        <td class="${m.tipo === 'entrada' ? 'pos' : 'neg'}">${m.tipo === 'entrada' ? '+' : '−'} ${din(emReais(m).valor, 'BRL')}${m.moeda === 'USD' ? ` <small>(${din(m.valor, 'USD')})</small>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">Nenhuma movimentação. Comece em "Lançar movimentação".</td></tr>'}
    </tbody></table></div>`;

  const opcoes = (nome, titulo, v, lista) => `<label>${titulo}<select name="${nome}">${itens(lista, v)}</select></label>`;
  const campo = (nome, titulo, v, extra = '') => `<label>${titulo}<input name="${nome}" value="${esc(v)}" ${extra}></label>`;

  // modal de cadastro, igual para gasto fixo, movimentação e ajuste de saldo
  const modal = ({ titulo, item, campos, nome, salvarComo, aoMontar }) => {
    const m = document.querySelector('#modal');
    m.classList.remove('ficha');
    m.innerHTML = `<form>
      <div class="cabeca"><h2 style="margin-right:auto">${titulo}</h2><button type="button" class="btn quieto" data-fechar>Fechar</button></div>
      <div class="grade">${campos}</div>
      <footer>${item ? '<button type="button" class="btn quieto perigo" data-apagar>Apagar</button>' : ''}<button class="btn primario">Salvar</button></footer></form>`;
    const form = m.querySelector('form');
    const salvar = async mudou => {
      try { salvou(await db.salvar('config', { id: item?.id || salvarComo + crypto.randomUUID(), dados: { ...item?.dados, ...mudou } })); m.close(); return true; } catch (e) { falhou(e); return false; }
    };
    m.querySelector('[data-fechar]').onclick = () => m.close();
    const apagar = m.querySelector('[data-apagar]');
    if (apagar) apagar.onclick = () => { if (confirm(`Apagar "${nome}"?`)) salvar({ apagada: true }); };
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (await salvar(Object.fromEntries(new FormData(form)))) avisar('Salvo');
    };
    aoMontar?.(form, salvar);
    m.showModal();
  };

  const abrirFixa = item => {
    const d = item?.dados || { moeda };
    modal({
      titulo: item ? 'Editar gasto fixo' : 'Novo gasto fixo', item, nome: d.nome, salvarComo: 'despesa:',
      campos: campo('nome', 'Nome', d.nome, 'required autocomplete="off"') +
        campo('valor', 'Valor', d.valor, 'type="number" step="0.01" min="0" required') +
        opcoes('moeda', 'Moeda', d.moeda, MOEDAS) + opcoes('ciclo', 'Cobrança', d.ciclo, CICLOS) +
        campo('dia', 'Dia do vencimento', d.dia, 'type="number" min="1" max="31"') +
        opcoes('quem', 'Quem paga', d.quem, QUEM) +
        opcoes('inativa', 'Situação', d.inativa ? 'sim' : '', [['', 'Ativa'], ['sim', 'Inativa']]) +
        `<label class="larga">Observação<textarea name="obs" rows="3">${esc(d.obs)}</textarea></label>`,
    });
  };

  const abrirMov = item => {
    if (item?.dados.auto) return avisar('Lançamento automático: não é editável aqui');
    const d = item?.dados || { moeda, tipo: 'saida', data: hoje() };
    const daCategoria = tipo => (d.categoria === AJUSTE ? [AJUSTE] : CATEGORIAS[tipo]).map(c => [c, c]);
    modal({
      titulo: item ? 'Editar movimentação' : 'Lançar movimentação', item, nome: d.descricao, salvarComo: 'mov:',
      campos: campo('descricao', 'Descrição', d.descricao, 'required autocomplete="off"') +
        opcoes('tipo', 'Tipo', d.tipo, TIPOS) + opcoes('categoria', 'Categoria', d.categoria, daCategoria(d.tipo)) +
        campo('valor', 'Valor', d.valor, 'type="number" step="0.01" min="0.01" required') +
        opcoes('moeda', 'Moeda', d.moeda, MOEDAS) +
        campo('data', 'Data', d.data, 'type="date" required') +
        opcoes('quem', 'Quem pagou ou recebeu', d.quem, QUEM) +
        `<label class="larga">Observação<textarea name="obs" rows="3">${esc(d.obs)}</textarea></label>` +
        '<p class="vazio larga">Gasto de anúncio da Meta e vendas da Cakto já entram sozinhos. Lance aqui só o que for de fora deles, para não contar duas vezes.</p>',
      aoMontar: form => { form.tipo.onchange = () => { form.categoria.innerHTML = itens(daCategoria(form.tipo.value)); }; },
    });
  };

  // o ajuste vira uma linha no extrato com a diferença: o saldo tem uma fonte só
  const ajustar = () => modal({
    titulo: 'Ajustar saldo', salvarComo: 'mov:',
    campos: campo('alvo', 'Saldo real hoje em R$, somando tudo', caixa, 'type="number" step="0.01" required') +
      '<p class="vazio larga">O gasto de anúncio sai daqui no dia em que acontece, antes de a Meta cobrar no cartão. Informe o saldo já descontando o que ela ainda vai cobrar.</p>',
    aoMontar: (form, salvar) => {
      form.onsubmit = async ev => {
        ev.preventDefault();
        const dif = centavos(Number(form.alvo.value) - caixa);
        if (!dif) return document.querySelector('#modal').close();
        if (await salvar({ tipo: dif > 0 ? 'entrada' : 'saida', categoria: AJUSTE, descricao: AJUSTE, valor: Math.abs(dif), moeda, data: hoje(), quem: 'ambos' })) avisar('Saldo ajustado');
      };
    },
  });

  const redesenhar = () => orcamento(tela, ctx);
  tela.querySelector('[data-mes]').onchange = e => { ver.mes = e.target.value; redesenhar(); };
  tela.querySelector('[data-todos]').onchange = e => { ver.todos = !!e.target.value; redesenhar(); };
  tela.querySelector('[data-categoria]').onchange = e => { ver.categoria = e.target.value; redesenhar(); };
  tela.querySelector('[data-nova-mov]').onclick = () => abrirMov();
  tela.querySelector('[data-nova-despesa]').onclick = () => abrirFixa();
  tela.querySelector('[data-ajustar]').onclick = ajustar;
  const linhas = (atributo, lista, abrir) => tela.querySelectorAll(`[data-${atributo}]`).forEach(tr => {
    tr.onclick = () => abrir(lista.find(x => x.id === tr.dataset[atributo]));
    tr.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); tr.click(); } };
  });
  linhas('despesa', fixas, abrirFixa);
  linhas('mov', movs, abrirMov);
}
