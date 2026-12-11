// Tela de Análise. Recebe o contexto do app para não depender de variáveis globais.
import { esc, formaFunil } from './regras.js?v=20261211a';
import { agrupar, codigo, cpaDaOferta, filtrar, linkUTM, resumo } from './tracker.js?v=20261211a';
import { converterGastos, diaLocal, moedaTexto, soma } from './metricas.js?v=20261211a';

const filtro = { periodo: '7', moeda: 'BRL', produto: '', fonte: '', oferta: '' };
const hojeMenos = n => diaLocal(new Date(Date.now() - n * 864e5));

export function analise(tela, ctx) {
  const { cartoes, vendas, gastos, impostos, db, avisar, falhou, salvou, apagou } = ctx;
  const din = n => moedaTexto(n, filtro.moeda);
  const pct = n => (n == null ? '—' : (n * 100).toFixed(1).replace('.', ',') + '%');
  const vezes = n => (n == null ? '—' : n.toFixed(2).replace('.', ',') + 'x');
  const desde = filtro.periodo === 'tudo' ? '' : hojeMenos(Number(filtro.periodo) - 1);
  const ofertaSelecionada = cartoes.find(c => c.id === filtro.oferta);
  const gastosConvertidos = ofertaSelecionada ? converterGastos(gastos, filtro.moeda, ofertaSelecionada.dados?.teste) : gastos;
  const f = filtrar(vendas, gastosConvertidos, { ...filtro, desde }, cartoes);
  const r = resumo(f.vendas, f.gastos, impostos, ofertaSelecionada?.dados?.teste);
  if (!ofertaSelecionada) {
    const adicionais = cartoes.map(c => { const x = filtrar(f.vendas, [], { moeda: filtro.moeda, oferta: c.id }, cartoes); return resumo(x.vendas, [], {}, c.dados?.teste); });
    const custosPlanejados = soma(adicionais, x => x.provisao + x.custoPedidos);
    r.lucro -= custosPlanejados;
    r.margem = r.liquido > 0 ? r.lucro / r.liquido : null;
    const custos = r.liquido - r.lucro;
    r.roi = custos > 0 ? r.lucro / custos : null;
  }
  const codigos = new Set((ofertaSelecionada ? [ofertaSelecionada] : cartoes).map(codigo));
  const eventosPeriodo = (ctx.eventos || []).filter(e => codigos.has(e.oferta) && (!desde || e.dia >= desde));
  const visitas = soma(eventosPeriodo.filter(e => e.tipo === 'visita'), e => e.total);

  const blocos = [['Faturamento líquido', din(r.liquido)], ['Mídia com imposto', din(r.anuncios + r.impostoMeta)], ['ROAS', vezes(r.roas)], ['Lucro', din(r.lucro)],
    ['ROI', pct(r.roi)], ['Margem', pct(r.margem)], ['CPA médio', r.cpa == null ? '—' : din(r.cpa)], ['Vendas aprovadas', r.vendas], ['Vendas pendentes', din(r.pendentes)], ['Vendas reembolsadas', din(r.reembolsadas)],
    ['Custos de produto', din(r.produto)], ['Despesas adicionais', din(r.despesas)], ['Taxas', din(r.taxas)], ['Imposto sobre vendas', din(r.impostoVenda)], ['Imposto Meta Ads', din(r.impostoMeta)], ['Imposto total', din(r.impostos)],
    ['Reembolso', pct(r.reembolso)], ['Chargeback', pct(r.chargeback)], ['Taxa de aprovação', pct(r.aprovacao)]];
  const cartao = ([n, v], i) => `<article class="bloco vidro" style="--i:${i}"><h3>${n}</h3><span class="numero">${v}</span></article>`;
  const funil = [['Cliques', r.cliques || null], ['Sessões na página', visitas], ['Pedidos no checkout', r.pedidos], ['Aquisições aprovadas', r.vendas]];
  const forma = formaFunil(funil.map(x => x[1]));
  const taxa = base => pct(base ? r.vendas / base : null);
  const grafico = `<article class="bloco vidro inteiro" style="--i:4"><h3>Funil de conversão</h3>
    <div class="funil">
      <svg viewBox="0 0 800 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="g-funil"><stop offset="0" stop-color="#d4141a"/><stop offset="1" stop-color="#7d0d11"/></linearGradient></defs>
        <path class="brilho" d="${forma}"/><path d="${forma}" fill="url(#g-funil)"/></svg>
      <ol>${funil.map(([n, v]) => `<li><b>${v == null ? '—' : v.toLocaleString('pt-BR')}</b><span>${n}</span></li>`).join('')}</ol>
    </div>
    <div class="taxas"><div><span>Clique para venda</span><b>${taxa(r.cliques)}</b></div><div><span>Pedido para venda</span><b>${taxa(r.pedidos)}</b></div></div>
    <p class="vazio">Sessões e cliques no checkout são medidos pelo site; pedidos diretos no checkout podem não ter visita nesta página. Valores financeiros separados por moeda.</p></article>`;
  const barras = (titulo, campo, i) => {
    const l = agrupar(f.vendas, campo).slice(0, 6);
    return `<article class="bloco vidro" style="--i:${i}"><h3>${titulo}</h3>${l.map(([k, v]) => `<div class="linha-barra"><span>${esc(k)}</span><b>${din(v)}</b><i class="barra" style="--p:${v / l[0][1] || 0}"><i></i></i></div>`).join('') || '<p class="vazio">Sem vendas no período.</p>'}</article>`;
  };
  const sel = (nome, rotulo, opcoes) => `<select data-f="${nome}" aria-label="${rotulo}">${opcoes.map(([v, n]) => `<option value="${esc(v)}" ${v === filtro[nome] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const unicos = campo => [...new Set(vendas.map(v => v[campo]).filter(Boolean))].map(v => [v, v]);
  const ativas = cartoes.filter(c => ['prontas', 'teste', 'escalaveis'].includes(c.lista));
  const nomeOferta = id => cartoes.find(c => c.id === id)?.titulo || '—';
  const ofertas = [['', 'Nenhuma oferta'], ...cartoes.map(c => [c.id, c.titulo])];

  tela.innerHTML = `
    <div class="topo"><h1>Análise</h1><span class="selo ${ctx.statusMeta?.erro ? 'alerta' : ''}">${esc(ctx.statusMeta?.erro || (ctx.statusMeta?.atualizado ? 'Meta consultada em ' + new Date(ctx.statusMeta.atualizado).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Meta: aguardando primeira atualização'))}</span></div>
    <div class="filtros">
      <div class="pilulas" role="group" aria-label="Período">${[['1', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['tudo', 'Tudo']].map(([v, n]) => `<button type="button" data-periodo="${v}" aria-pressed="${filtro.periodo === v}">${n}</button>`).join('')}</div>
      ${sel('moeda', 'Moeda', [...new Set(['BRL', 'USD', ...vendas.map(v => v.moeda), ...gastos.map(g => g.moeda)])].filter(Boolean).map(m => [m, m]))}
      ${sel('oferta', 'Oferta', [['', 'Todas as ofertas'], ...cartoes.map(c => [c.id, c.titulo])])}
      ${sel('produto', 'Produto', [['', 'Todos os produtos'], ...unicos('produto')])}
      ${sel('fonte', 'Fonte de tráfego', [['', 'Todas as fontes'], ...unicos('utm_source')])}
    </div>
    <div class="numeros">
      ${blocos.slice(0, 4).map(cartao).join('')}
      ${grafico}
      ${blocos.slice(4).map((b, i) => cartao(b, i + 5)).join('')}
      ${barras('Vendas por produto', 'produto', 20)}${barras('Vendas por pagamento', 'pagamento', 21)}${barras('Vendas por fonte', 'utm_source', 22)}
    </div>
    <h2>Ofertas em andamento</h2>
    <div class="tabela vidro"><table><thead><tr><th>Oferta</th><th>Código UTM</th><th>CPA máximo</th><th>CPA real</th><th>Gasto</th><th>Vendas</th><th>ROAS</th></tr></thead><tbody>
      ${ativas.map(c => { const o = cpaDaOferta(c, vendas, gastos, impostos, cartoes), m = o.moeda === 'BRL' ? 'R$' : 'US$'; return `<tr data-id="${esc(c.id)}" tabindex="0"><td>${esc(c.titulo)}</td><td>${codigo(c)}</td><td>${o.max ? `${o.max.moeda} ${o.max.valor.toFixed(2)}` : 'defina país e ticket'}</td><td>${o.real == null ? '—' : `<span class="selo ${o.acima ? 'ruim' : 'bom'}">${m} ${o.real.toFixed(2)}</span>`}</td><td>${m} ${o.gasto.toFixed(2)}</td><td>${o.vendas}</td><td>${vezes(o.roas)}</td></tr>`; }).join('') || '<tr><td colspan="7">Nenhuma oferta em Prontas, Em teste ou Escaláveis.</td></tr>'}
    </tbody></table></div>
    <div class="integracoes">
      <article class="bloco vidro"><h2>Lançar gasto</h2>
        <form data-gasto><div class="grade">
          <label>Dia<input type="date" name="dia" value="${hojeMenos(0)}" required></label>
          <label>Tipo<select name="tipo"><option value="anuncio">Anúncio</option><option value="despesa">Despesa adicional</option><option value="produto">Custo de produto</option></select></label>
          <label>Valor<input type="number" name="valor" step="0.01" min="0" required></label>
          <label>Moeda<select name="moeda"><option value="BRL" ${filtro.moeda === 'BRL' ? 'selected' : ''}>R$</option><option value="USD" ${filtro.moeda === 'USD' ? 'selected' : ''}>US$</option></select></label>
          <label>Cliques<input type="number" name="cliques" min="0"></label>
          <label>Oferta<select name="oferta_id">${ofertas.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select></label>
        </div><button class="btn primario">Lançar gasto</button></form>
      </article>
      <article class="bloco vidro" style="--i:1"><h2>Link do anúncio com UTM</h2>
        <form data-utm><label>Oferta<select name="oferta" required>${cartoes.map(c => `<option value="${esc(c.id)}">${esc(c.titulo)}</option>`).join('')}</select></label>
          <label>Endereço da página de venda<input type="url" name="pagina" placeholder="https://" required></label>
          <button class="btn">Gerar e copiar</button><textarea readonly aria-label="Link gerado" data-link></textarea></form>
        <p>A página de venda precisa repassar esses parâmetros para o link do checkout, senão a venda chega sem UTM.</p>
      </article>
      <article class="bloco vidro" style="--i:2"><h2>Impostos</h2>
        <form data-impostos><label>Sobre as vendas (%)<input type="number" name="venda" step="0.01" min="0" value="${esc(impostos.venda)}"></label>
          <label>Sobre o gasto na Meta (%)<input type="number" name="meta" step="0.01" min="0" value="${esc(impostos.meta)}"></label><button class="btn">Salvar impostos</button></form>
      </article>
    </div>
    <h2>Gastos lançados</h2>
    <div class="tabela vidro"><table><thead><tr><th>Dia</th><th>Tipo</th><th>Valor</th><th>Oferta</th><th></th></tr></thead><tbody>
      ${gastos.filter(g => !g.importado).sort((a, b) => String(b.dia).localeCompare(a.dia)).slice(0, 30).map(g => `<tr><td>${esc(g.dia.split('-').reverse().join('/'))}</td><td>${{ anuncio: 'Anúncio', despesa: 'Despesa', produto: 'Produto' }[g.tipo]}</td><td>${moedaTexto(Number(g.valor), g.moeda)}</td><td>${esc(nomeOferta(g.oferta_id))}</td><td><button type="button" class="btn quieto perigo" data-apagar-gasto="${esc(g.id)}">Apagar</button></td></tr>`).join('') || '<tr><td colspan="5">Nenhum gasto lançado.</td></tr>'}
    </tbody></table></div>`;

  const q = s => tela.querySelector(s), todos = s => tela.querySelectorAll(s);
  const redesenhar = () => analise(tela, ctx);
  todos('[data-periodo]').forEach(b => (b.onclick = () => { filtro.periodo = b.dataset.periodo; redesenhar(); }));
  todos('[data-f]').forEach(s => (s.onchange = () => { filtro[s.dataset.f] = s.value; redesenhar(); }));
  q('[data-gasto]').onsubmit = async ev => {
    ev.preventDefault();
    const d = Object.fromEntries([...new FormData(ev.target)].map(([k, v]) => [k, v === '' ? null : v]));
    try { salvou('gastos', await db.salvar('gastos', d)); avisar('Gasto lançado'); } catch (e) { falhou(e); }
  };
  todos('[data-apagar-gasto]').forEach(b => (b.onclick = async () => {
    if (!confirm('Apagar este gasto?')) return;
    try { await db.apagar('gastos', b.dataset.apagarGasto); apagou('gastos', b.dataset.apagarGasto); } catch (e) { falhou(e); }
  }));
  q('[data-impostos]').onsubmit = async ev => {
    ev.preventDefault();
    try { salvou('config', await db.salvar('config', { id: 'impostos', dados: Object.fromEntries(new FormData(ev.target)) })); avisar('Impostos salvos'); } catch (e) { falhou(e); }
  };
  q('[data-utm]').onsubmit = async ev => {
    ev.preventDefault();
    const c = cartoes.find(x => x.id === ev.target.oferta.value);
    if (!c) return avisar('Crie uma oferta antes');
    const link = linkUTM(ev.target.pagina.value, c);
    q('[data-link]').value = link;
    try { await navigator.clipboard.writeText(link); avisar('Link copiado'); } catch { q('[data-link]').select(); avisar('Selecione e copie com Ctrl+C'); }
  };
}
