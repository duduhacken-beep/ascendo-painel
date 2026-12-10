// Aba Ofertas em teste: planejamento, acompanhamento e diagnóstico. Só recomenda: não move cartão nem pausa anúncio.
import { PAISES, cpaMaximo, diasNoAr, esc, formaFunil } from './regras.js?v=9';
import { codigo, filtrar, resumo } from './tracker.js?v=11';
import { CORTES_PUBLICO, avisos, doUtm, juntarPlanilha, lerPlanilha, mapaDeCalor, pagamentos, pixel, porDia, porNivel, porPublico } from './rastreamento.js?v=3';
import { tabelaMeta } from './tabelameta.js?v=1';

const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const div = (a, b) => (b > 0 ? a / b : null);
const soma = (l, f) => l.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const dia = x => String(x.criado_em || x.recebido_em || x.dia || '').slice(0, 10);

// Os parâmetros ficam em cartao.dados.teste; país, ticket e início são os campos que o cartão já tem.
// auto = o que já veio medido (planilha/Meta e script da página); o digitado no planejamento vale por cima
export function avaliar(c, vendas, gastos, impostos = {}, hoje = new Date(), auto = {}) {
  const d = c.dados || {}, p = d.teste || {};
  const moeda = !d.pais || d.pais === 'Brasil' ? 'BRL' : 'USD';
  const cambio = num(p.cambio); // R$ por US$, para gasto em reais numa oferta em dólar
  const converte = moeda === 'USD' && cambio > 0;
  const todos = gastos.map(g => (converte && g.moeda === 'BRL' ? { ...g, moeda: 'USD', valor: g.valor / cambio } : g));
  const f = filtrar(vendas, todos, { moeda, oferta: c.id, desde: d.inicio_teste || '' }, [c]);
  const r = resumo(f.vendas, f.gastos);
  const foraDaMoeda = todos.filter(g => g.oferta_id === c.id && g.moeda !== moeda && (!d.inicio_teste || g.dia >= d.inicio_teste)).length;

  const pagas = f.vendas.filter(v => v.status === 'paid');
  const bruto = soma(pagas, v => v.valor);
  const ticket = pagas.length ? bruto / pagas.length : num(d.ticket);
  const impVenda = (num(impostos.venda) || 0) / 100, impMeta = (num(impostos.meta) || 0) / 100;
  const custo = num(p.custos) || 0, pctPerdas = (num(p.perdas) || 0) / 100;
  const semTaxa = ticket > 0 && d.pais ? cpaMaximo(ticket, d.pais)?.valor : null;
  const equilibrio = semTaxa == null ? null : semTaxa * (1 - impVenda) - ticket * pctPerdas - custo;
  const alvo = num(p.cpa_alvo) ?? (equilibrio == null ? null : equilibrio - (num(p.contribuicao) || 0));

  const midia = (r.anuncios) * (1 + impMeta);
  const cpa = div(midia, pagas.length);
  const devolvido = soma(f.vendas.filter(v => ['refunded', 'chargedback'].includes(v.status)), v => v.valor);
  // a provisão só cobre o que ainda não foi devolvido, para não descontar duas vezes
  const provisao = Math.max(0, (bruto + devolvido) * pctPerdas - devolvido);
  const contribuicao = r.liquido * (1 - impVenda) - provisao - pagas.length * custo - r.despesas - r.produto - midia;
  const perda = Math.max(0, -contribuicao);
  const dias = diasNoAr(d.inicio_teste, hoje);

  // indicadores de escala: ok true = atingido, false = pendente, null = inconclusivo
  const janela = num(p.janela_recente);
  const desdeRecente = janela > 0 ? new Date(hoje - (janela - 1) * 864e5).toISOString().slice(0, 10) : null;
  const recentes = desdeRecente ? pagas.filter(v => dia(v) >= desdeRecente).length : 0;
  const midiaRecente = desdeRecente ? soma(f.gastos.filter(g => g.tipo === 'anuncio' && g.dia >= desdeRecente), g => g.valor) * (1 + impMeta) : 0;
  const cpaRecente = div(midiaRecente, recentes);
  const diasComVenda = new Set(pagas.map(dia)).size;
  const concluidas = pagas.length + f.vendas.filter(v => ['refunded', 'chargedback'].includes(v.status)).length;
  const devolucoes = div(concluidas - pagas.length, concluidas);
  const meta = (v, m) => (num(m) > 0 ? v >= num(m) : null);
  const conferido = v => (v === 'ok' ? true : v === 'falha' ? false : null);
  const cpaOk = v => (v == null || !(alvo > 0) ? null : v <= alvo);
  const indicadores = [
    { nome: 'Compras aprovadas', atual: pagas.length, meta: num(p.meta_vendas), ok: meta(pagas.length, p.meta_vendas) },
    { nome: 'Dias com venda', atual: diasComVenda, meta: num(p.meta_dias), ok: meta(diasComVenda, p.meta_dias) },
    { nome: 'CPA dentro do alvo', atual: cpa, meta: alvo, din: true, ok: cpaOk(cpa) },
    { nome: janela > 0 ? `CPA dos últimos ${janela} dias` : 'CPA recente', atual: cpaRecente, meta: janela > 0 ? alvo : null, din: true, ok: cpaOk(cpaRecente) },
    { nome: 'Contribuição após mídia positiva', atual: contribuicao, meta: 0, din: true, ok: pagas.length ? contribuicao > 0 : null },
    { nome: 'Reembolso e chargeback na provisão (%)', atual: devolucoes == null ? null : Math.round(devolucoes * 1000) / 10, meta: num(p.perdas), ok: devolucoes == null || num(p.perdas) == null ? null : devolucoes <= pctPerdas },
    { nome: 'Teto de perda respeitado', atual: perda, meta: num(p.perda_max), din: true, ok: num(p.perda_max) > 0 ? perda < num(p.perda_max) : null },
    { nome: 'Medição conciliada', ok: conferido(p.medicao) },
    { nome: 'Página, pagamento e entrega funcionando', ok: conferido(p.entrega) },
  ];

  // funil: impressões, visitas e checkouts são digitados até a Meta e o script da página; sem o número, vale o que a Cakto registrou
  const cliques = r.cliques || null, impressoes = num(p.impressoes) ?? (auto.impressoes || null), visitas = num(p.visitas) ?? (auto.visitas || null);
  const checkouts = num(p.checkouts) ?? (auto.checkouts || f.vendas.length || null);
  const passo = (nome, de, para, ref, mexer) => {
    const taxa = de > 0 && para != null ? para / de : null;
    const referencia = num(ref) > 0 ? num(ref) / 100 : null;
    return { nome, taxa, referencia, mexer, abaixo: taxa != null && referencia != null && taxa < referencia };
  };
  const funil = {
    etapas: [['Cliques', cliques], ['Visitas na página', visitas], ['Checkouts', checkouts], ['Vendas aprovadas', pagas.length]],
    passos: [
      passo('Impressão → clique', impressoes, cliques, p.ref_ctr, 'criativo: gancho, imagem e público'),
      passo('Clique → visita', cliques, visitas, p.ref_visita, 'carregamento da página, redirecionamento e medição'),
      passo('Visita → checkout', visitas, checkouts, p.ref_checkout, 'página e oferta: promessa, prova, preço'),
      passo('Checkout → venda', checkouts, pagas.length, p.ref_venda, 'checkout: meios de pagamento, confiança e preço final'),
    ],
    // quanto das visitas precisa comprar para o custo por visita caber no CPA-alvo
    precisa: visitas > 0 && alvo > 0 && midia > 0 ? midia / visitas / alvo : null,
    tem: visitas > 0 ? pagas.length / visitas : null,
  };

  const x = [num(p.x1) || 1, num(p.x2) || 2, num(p.x3) || 3];
  const diz = (estado, cor, motivo) => ({ estado, cor, motivo });
  const diagnostico = () => {
    if (p.entrega === 'falha') return diz('Pausar', 'ruim', 'Falha em página, pagamento ou entrega: interromper o tráfego afetado.');
    if (num(p.perda_max) > 0 && perda >= num(p.perda_max)) return diz('Pausar', 'ruim', 'A perda máxima aceita foi atingida.');
    if (!(alvo > 0)) return diz('Sem parâmetros', '', alvo == null ? 'Informe país e ticket no planejamento.' : 'O CPA-alvo não fica positivo: revise preço, custos ou contribuição desejada.');
    const vezes = midia / alvo;
    if (!pagas.length) {
      const gastou = `Gastou ${vezes.toFixed(1).replace('.', ',')}× o CPA-alvo sem compra aprovada.`;
      if (vezes >= x[2]) return diz('Pausar', 'ruim', `${gastou} Conciliar antes de investir mais.`);
      if (vezes >= x[1]) return diz('Revisar', 'alerta', `${gastou} Alerta: diagnosticar o funil.`);
      if (vezes >= x[0]) return diz('Revisar', 'alerta', `${gastou} Conferir funil e medição.`);
      return diz('Continuar', 'bom', midia ? gastou : 'Nenhum gasto lançado ainda.');
    }
    if (cpa > equilibrio) {
      const prazo = num(d.corte_dias);
      return prazo > 0 && dias >= prazo
        ? diz('Pausar', 'ruim', `CPA acima do equilíbrio depois dos ${prazo} dias de avaliação.`)
        : diz('Revisar', 'alerta', 'CPA acima do equilíbrio: cada venda dá prejuízo.');
    }
    if (cpa > alvo) return diz('Revisar', 'alerta', 'CPA abaixo do equilíbrio, mas acima do alvo.');
    if (contribuicao <= 0) return diz('Revisar', 'alerta', 'CPA no alvo, mas a contribuição ainda não está positiva.');
    const faltam = indicadores.filter(i => i.ok !== true).length;
    return faltam ? diz('Continuar', 'bom', `CPA no alvo. Para escalar faltam ${faltam} indicador(es).`) : diz('Candidata à escala', 'bom', 'Todos os indicadores atingidos: aumentar o investimento aos poucos e observar.');
  };

  return {
    moeda, ticket, ticketObservado: !!pagas.length, equilibrio, alvo, roasEquilibrio: equilibrio > 0 ? ticket / equilibrio : null, roasAlvo: alvo > 0 ? ticket / alvo : null,
    midia, vendas: pagas.length, cpa, roas: div(r.liquido, midia), contribuicao, perda, dias, foraDaMoeda,
    cliques: r.cliques, cpc: div(midia, r.cliques), conversao: div(pagas.length, r.cliques), aprovacao: r.aprovacao, reembolso: r.reembolso, chargeback: r.chargeback,
    funil, indicadores, diagnostico: diagnostico(),
  };
}

const CAMPOS = [
  ['Teste', [['versao', 'Versão (preço, página, funil)', 'text'], ['hipotese', 'Hipótese', 'text'], ['idioma', 'Idioma', 'text'], ['responsavel', 'Responsável', 'text']]],
  ['Economia por pedido', [['custos', 'Outros custos por pedido', 'number'], ['perdas', 'Provisão de reembolso e chargeback (%)', 'number'], ['contribuicao', 'Contribuição desejada por pedido', 'number'], ['cambio', 'Câmbio: R$ por US$ (oferta em dólar)', 'number']]],
  ['Risco e corte', [['orcamento', 'Orçamento de mídia', 'number'], ['perda_max', 'Perda máxima aceita', 'number'], ['x1', 'Conferir funil em (× CPA-alvo)', 'number', 1], ['x2', 'Alerta em (×)', 'number', 2], ['x3', 'Pausar em (×)', 'number', 3]]],
  ['Funil (preencha só para corrigir o que veio medido)', [['impressoes', 'Impressões', 'number'], ['visitas', 'Visitas na página', 'number'], ['checkouts', 'Checkouts iniciados', 'number']]],
  ['Referências do funil: abaixo disso é gargalo (%)', [['ref_ctr', 'Impressão → clique', 'number'], ['ref_visita', 'Clique → visita', 'number'], ['ref_checkout', 'Visita → checkout', 'number'], ['ref_venda', 'Checkout → venda', 'number']]],
  ['Metas de escala', [['meta_vendas', 'Compras aprovadas', 'number'], ['meta_dias', 'Dias com venda', 'number'], ['janela_recente', 'Janela recente (dias)', 'number']]],
];

const SECOES = [
  ['geral', 'Visão geral', 'O resumo da oferta: se está dando dinheiro, o que o painel recomenda, a evolução dia a dia e o que mudou.'],
  ['criativos', 'Criativos', 'Cada anúncio separado, do que mais lucra ao que mais perde. É aqui que se decide qual manter, qual matar e que tipo de vídeo produzir mais.'],
  ['campanhas', 'Campanhas', 'A mesma conta organizada como no Gerenciador: campanha, depois conjunto, depois anúncio. Serve para achar qual público ou estrutura puxa o resultado.'],
  ['horarios', 'Horários', 'Quando as vendas aprovadas acontecem, por dia da semana e hora. Serve para saber quando subir orçamento e quando olhar o painel.'],
  ['publico', 'Público', 'Quem vê e quem compra: idade, gênero, onde o anúncio apareceu, país e aparelho. As compras aqui são as que a Meta atribuiu.'],
  ['funil', 'Funil', 'Onde as pessoas desistem entre ver o anúncio e pagar, e o que mexer em cada ponto.'],
  ['pixel', 'Pixel', 'Confere se a medição está certa: o que a Meta contou, o que o nosso script viu e o que a Cakto confirmou. Se não baterem, não decida pelo Gerenciador.'],
  ['pagamentos', 'Pagamentos', 'Como as pessoas tentam pagar e quanto se perde no caminho: pendentes, recusados, abandonos e devoluções.'],
  ['planejamento', 'Planejamento', 'Os números definidos antes de gastar: preço, custos, quanto ganhar por venda, quanto aceitar perder e as metas de escala.'],
];
const secaoDe = new Map();
let visaoMeta = false; // Ofertas (cards) ou Meta (todas as campanhas juntas)
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function emTeste(tela, ctx) {
  const { cartoes, vendas, gastos, impostos, metas, eventos, db, avisar, falhou, salvou, salvouMeta, abrir } = ctx;
  const opcoes = (nome, rotulo, v, itens) => `<label>${rotulo}<select name="${nome}">${itens.map(([id, n]) => `<option value="${esc(id)}" ${id === (v ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  const entrada = (nome, rotulo, tipo, v, padrao) => `<label>${rotulo}<input name="${nome}" type="${tipo}" ${tipo === 'number' ? 'step="0.01" min="0"' : ''} value="${esc(v ?? padrao ?? '')}"></label>`;
  const conferencia = [['', 'Não conferido'], ['ok', 'Funcionando'], ['falha', 'Com falha']];
  const pct = n => (n == null ? '—' : (n * 100).toFixed(1).replace('.', ',') + '%');
  const vezes = n => (n == null ? '—' : n.toFixed(2).replace('.', ',') + 'x');
  const inteiro = n => (n == null ? '—' : Math.round(n).toLocaleString('pt-BR'));
  const quadros = l => `<div class="destaques">${l.map(([n, v]) => `<div><b>${v}</b><span>${n}</span></div>`).join('')}</div>`;
  const tabela = (cab, linhas, vazio) => (linhas.length ? `<div class="tabela"><table><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map(l => `<tr>${l.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="vazio">${vazio}</p>`);
  const SEM_MIDIA = 'Sem dados de anúncio. Use "Importar planilha" no alto do card (Gerenciador de Anúncios, exportar por anúncio, com divisão por dia).';

  const dados = c => {
    const d = c.dados || {}, meta = metas[c.id] || { linhas: [] };
    const noTeste = y => !d.inicio_teste || y.dia >= d.inicio_teste;
    const daCasa = eventos.filter(e => e.oferta === codigo(c) && noTeste(e));
    const linhas = (meta.linhas || []).filter(noTeste);
    const nosso = tipo => daCasa.filter(e => e.tipo === tipo).reduce((t, e) => t + Number(e.total), 0);
    const medido = m => linhas.reduce((t, l) => t + (Number(l[m]) || 0), 0);
    const a = avaliar(c, vendas, gastos, impostos, new Date(), { impressoes: medido('impressoes'), visitas: nosso('visita') || medido('visitas'), checkouts: nosso('checkout') || medido('checkouts') });
    const daOferta = filtrar(vendas, [], { moeda: a.moeda, oferta: c.id, desde: d.inicio_teste || '' }, [c]).vendas;
    const pedidos = filtrar(vendas, [], { todasMoedas: true, oferta: c.id, desde: d.inicio_teste || '' }, [c]).vendas;
    const cambio = num(d.teste?.cambio);
    const fator = (meta.moeda === 'BRL' && a.moeda === 'USD' && cambio > 0 ? 1 / cambio : 1) * (1 + (num(impostos.meta) || 0) / 100);
    const regra = { alvo: a.alvo, equilibrio: a.equilibrio, mult: [1, 2, 3].map(i => num(d.teste?.['x' + i]) || i), fator };
    const anuncios = porNivel('anuncio', linhas, daOferta, regra);
    const aMao = gastos.filter(g => g.oferta_id === c.id && g.tipo === 'anuncio' && g.moeda === a.moeda && noTeste(g)).map(g => ({ dia: g.dia, gasto: Number(g.valor), cliques: g.cliques }));
    const dias = porDia(linhas.length ? linhas : aMao, daOferta, linhas.length ? fator : 1);
    return { c, d, p: d.teste || {}, a, meta, linhas, daOferta, pedidos, daCasa, regra, anuncios, dias, avisos: linhas.length ? avisos(dias, anuncios, linhas, daOferta) : [] };
  };

  const secoes = x => {
    const { c, d, p, a, linhas, daOferta, daCasa, regra, anuncios, dias } = x;
    const din = n => (n == null ? '—' : `${a.moeda === 'BRL' ? 'R$' : 'US$'} ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    const status = ok => (ok === true ? '<span class="selo bom">Atingido</span>' : ok === false ? '<span class="selo alerta">Pendente</span>' : '<span class="selo">Inconclusivo</span>');
    const valor = (i, v) => (v == null ? '—' : i.din ? din(v) : v);
    const marca = ([t, cor]) => `<span class="selo ${cor}">${t}</span>`;
    const dm = y => y.slice(8) + '/' + y.slice(5, 7);
    const colunas = (titulo, campo, formato) => {
      const maior = Math.max(0, ...dias.map(y => y[campo] || 0));
      return `<figure class="colunas-dia"><figcaption>${titulo} <small>maior: ${formato(maior)}</small></figcaption><div>${dias.map(y => `<i title="${dm(y.dia)}: ${formato(y[campo])}" style="--h:${maior ? (y[campo] || 0) / maior : 0}"></i>`).join('')}</div>
        <footer><span>${dm(dias[0].dia)}</span><span>${dm(dias.at(-1).dia)}</span></footer></figure>`;
    };

    return {
      geral: () => `
        <div class="diagnostico ${a.diagnostico.cor}" role="status"><b>${a.diagnostico.estado}</b><span>${esc(a.diagnostico.motivo)}</span></div>
        ${x.avisos.length ? `<ul class="avisos-oferta">${x.avisos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        ${quadros([['mídia, com imposto', din(a.midia)], ['vendas aprovadas', a.vendas], ['CPA real', din(a.cpa)], ['CPA-alvo', din(a.alvo)], ['CPA de equilíbrio', din(a.equilibrio)], ['contribuição após mídia', din(a.contribuicao)], ['perda acumulada', din(a.perda)], ['ROAS (líquido)', vezes(a.roas)], ['ROAS de equilíbrio', vezes(a.roasEquilibrio)], ['ROAS-alvo', vezes(a.roasAlvo)], [a.ticketObservado ? 'ticket médio observado' : 'ticket planejado', din(a.ticket)], ['custo por clique', din(a.cpc)]])}
        ${num(p.orcamento) > 0 ? `<p class="vazio">Orçamento usado: ${din(a.midia)} de ${din(num(p.orcamento))}</p><span class="barra" style="--p:${Math.min(1, a.midia / num(p.orcamento))}"><i></i></span>` : ''}
        ${dias.length ? `<div class="graficos-dia">${colunas('Gasto por dia', 'gasto', din)}${colunas('Vendas por dia', 'vendas', inteiro)}</div>` : ''}
        <h3>Indicadores de escala</h3>
        ${tabela(['Indicador', 'Atual', 'Meta', 'Status'], a.indicadores.map(i => [esc(i.nome), valor(i, i.atual), valor(i, i.meta), status(i.ok)]), '')}`,

      criativos: () => tabela(['Criativo', 'Selo', 'Gasto', 'Vendas', 'CPA', 'Lucro', 'ROAS', 'CTR', 'Gancho (3 s)', 'Assistem', 'CPC'],
        anuncios.map(y => [esc(y.nome), marca(y.selo), din(y.gasto), y.vendas, din(y.cpa), din(y.lucro), vezes(y.roas), pct(y.ctr), pct(y.gancho), pct(y.retencao), din(y.cpc)]), SEM_MIDIA)
        + '<p class="vazio"><b>Gancho</b>: de quem viu, quantos passaram de 3 segundos. <b>Assistem</b>: desses, quantos chegaram a 15 segundos ou ao fim. <b>Selo</b>: escalar com CPA no alvo; matar ao passar de 3× o CPA-alvo sem se pagar; o resto, observar.</p>',

      campanhas: () => (linhas.length ? '<div data-meta></div>' : `<p class="vazio">${SEM_MIDIA}</p>`),

      horarios: () => {
        const m = mapaDeCalor(daOferta);
        if (!m.maior) return '<p class="vazio">Ainda não há venda aprovada.</p>';
        return `${quadros([['melhor dia', DIAS[m.melhorDia]], ['melhor hora', m.melhorHora + 'h'], ['vendas nesse dia', m.dias[m.melhorDia]], ['vendas nessa hora', m.horas[m.melhorHora]]])}
          <div class="calor" role="img" aria-label="Vendas por dia da semana e hora">
            <span></span>${Array.from({ length: 24 }, (_, h) => `<small>${h % 3 ? '' : h + 'h'}</small>`).join('')}
            ${m.grade.map((l, i) => `<small>${DIAS[i]}</small>${l.map((n, h) => `<i title="${DIAS[i]} ${h}h: ${n} venda(s)" style="--v:${n / m.maior}"></i>`).join('')}`).join('')}
          </div><p class="vazio">Quanto mais forte o vermelho, mais vendas. O horário é o do seu computador. Com poucos dias de teste, um quadrado forte pode ser coincidência.</p>`;
      },

      publico: () => CORTES_PUBLICO.map(([campo, nome]) => {
        const l = porPublico(x.meta, campo, regra.fator);
        return l.length ? `<h3>${nome}</h3>${tabela([nome, 'Gasto', 'Impressões', 'CTR', 'Compras (Meta)', 'Custo por compra'], l.map(y => [esc(y.valor), din(y.gasto), inteiro(y.impressoes), pct(y.ctr), inteiro(y.compras), din(y.custoCompra)]), '')}` : '';
      }).join('') || '<p class="vazio">Sem detalhamento de público. Na exportação do Gerenciador, adicione o detalhamento (idade, gênero ou posicionamento), ou ligue a Meta.</p>',

      funil: () => {
        const gargalo = a.funil.passos.find(s => s.abaixo);
        const selo = s => (s.taxa == null ? '<span class="selo">Sem dado</span>' : s.referencia == null ? '<span class="selo">Sem referência</span>' : s.abaixo ? '<span class="selo ruim">Melhorar</span>' : '<span class="selo bom">Ok</span>');
        const forma = formaFunil(a.funil.etapas.map(y => y[1]));
        const versoes = [...new Set(daCasa.map(e => e.versao).filter(Boolean))].map(v => {
          const soma = tipo => daCasa.filter(e => e.versao === v && e.tipo === tipo).reduce((t, e) => t + Number(e.total), 0);
          return [esc(v), soma('visita'), soma('checkout'), pct(soma('visita') ? soma('checkout') / soma('visita') : null)];
        });
        return `<div class="funil">
            <svg viewBox="0 0 800 200" preserveAspectRatio="none" aria-hidden="true"><path class="brilho" d="${forma}"/><path d="${forma}" fill="#b81217"/></svg>
            <ol>${a.funil.etapas.map(([n, v]) => `<li><b>${v == null ? '—' : v.toLocaleString('pt-BR')}</b><span>${n}</span></li>`).join('')}</ol>
          </div>
          ${gargalo ? `<div class="diagnostico alerta"><b>Comece por: ${gargalo.nome}</b><span>Mexer em ${gargalo.mexer}.</span></div>` : ''}
          ${tabela(['Passagem', 'Hoje', 'Referência', 'Situação', 'O que mexe aqui'], a.funil.passos.map(s => [s.nome, `<b>${pct(s.taxa)}</b>`, pct(s.referencia), selo(s), s.mexer]), '')}
          ${a.funil.precisa != null ? `<p class="vazio">Para caber no CPA-alvo, ${pct(a.funil.precisa)} das visitas precisam comprar. Hoje: ${pct(a.funil.tem)}.</p>` : ''}
          ${anuncios.some(y => y.visitas) ? `<h3>Funil por criativo</h3>${tabela(['Criativo', 'Impressão → clique', 'Visitas', 'Visita → checkout', 'Checkout → venda'], anuncios.map(y => [esc(y.nome), pct(y.ctr), inteiro(y.visitas), pct(y.visitaCheckout), pct(y.checkoutVenda)]), '')}` : ''}
          ${versoes.length ? `<h3>Versões da página</h3>${tabela(['Versão', 'Visitas', 'Cliques no checkout', 'Visita → checkout'], versoes, '')}` : ''}`;
      },

      pixel: () => {
        const px = pixel(linhas, daOferta, daCasa);
        const dif = px.diferenca;
        const veredito = dif == null ? ['', 'Sem comparação ainda', 'Precisa de compras no pixel e de vendas na Cakto.']
          : Math.abs(dif) <= 0.15 ? ['bom', 'Medição coerente', `Diferença de ${pct(Math.abs(dif))} entre as compras da Meta e as da Cakto.`]
            : ['alerta', dif < 0 ? 'Pixel contando menos' : 'Pixel contando a mais', `A Meta registrou ${pct(Math.abs(dif))} ${dif < 0 ? 'menos' : 'mais'} compras que a Cakto. ${dif < 0 ? 'Conferir o pixel no checkout e a API de conversões.' : 'Conferir se o evento dispara duas vezes.'}`];
        return `<div class="diagnostico ${veredito[0]}"><b>${veredito[1]}</b><span>${veredito[2]}</span></div>
          ${tabela(['Evento', 'Pixel da Meta', 'Nosso script', 'Cakto'], px.etapas.map(e => [e.nome, inteiro(e.meta), inteiro(e.script), inteiro(e.cakto)]), '')}
          <p class="vazio">${px.semUtm} de ${px.pagas} venda(s) sem criativo identificado. Até 15% de diferença o painel trata como normal (ponto de partida, não padrão de mercado).</p>`;
      },

      pagamentos: () => x.pedidos.length ? [...new Set(x.pedidos.map(v => v.moeda || 'BRL'))].sort().map(moeda =>
        `<h3>Pagamentos em ${esc(moeda)}</h3>` + tabela(['Forma', 'Pedidos', 'Aprovadas', 'Aprovação', 'Pendentes', 'Recusadas', 'Abandonos', 'Devolvidas', 'Faturado'],
          pagamentos(x.pedidos.filter(v => (v.moeda || 'BRL') === moeda)).map(y => [esc(y.forma), y.pedidos, y.aprovadas, pct(y.aprovacao), y.pendentes, y.recusadas, y.abandonos, y.devolvidas, `${esc(moeda)} ${y.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`]), '')
      ).join('') + `<p class="vazio">Pedidos sem UTM podem ser associados pelos produtos cadastrados no planejamento. Os cálculos de CPA e resultado usam somente ${esc(a.moeda)}.</p>` : '<p class="vazio">Nenhum pedido recebido da Cakto ainda.</p>',

      planejamento: () => `<form data-form="${esc(c.id)}">
          <fieldset><legend>Preço e início</legend><div class="grade">
            ${opcoes('pais', 'País de venda', d.pais, [['', 'Escolher'], ...PAISES.map(y => [y, y])])}
            ${entrada('ticket', 'Ticket (R$ no Brasil, US$ fora)', 'number', d.ticket)}
            ${entrada('inicio_teste', 'Início do teste', 'date', d.inicio_teste)}
            ${entrada('corte_dias', 'Avaliar após N dias', 'number', d.corte_dias)}
          </div></fieldset>
          <fieldset><legend>CPA alvo</legend><div class="grade">
            ${entrada('cpa_alvo', 'CPA alvo por compra (R$ no Brasil, US$ fora)', 'number', p.cpa_alvo)}
          </div><p class="vazio">O valor preenchido define o alvo dos indicadores e alertas. Deixe vazio para calcular pelo CPA de equilíbrio menos a contribuição desejada por pedido.</p></fieldset>
          <fieldset><legend>Produtos da Cakto</legend>
            <label>Nomes dos produtos associados (um por linha)<textarea name="produtos_cakto" rows="6">${esc(p.produtos_cakto || '')}</textarea></label>
            <p class="vazio">Copie os nomes completos da Cakto, incluindo bumps e upsell desta oferta. Pedidos sem UTM de campanha serão associados pelo nome exato do produto. Cadastre cada produto em apenas uma oferta.</p>
          </fieldset>
          ${CAMPOS.map(([t, l]) => `<fieldset><legend>${t}</legend><div class="grade">${l.map(([n, rotulo, tipo, padrao]) => entrada(n, rotulo, tipo, p[n], padrao)).join('')}</div></fieldset>`).join('')}
          <fieldset><legend>Conferências</legend><div class="grade">${opcoes('medicao', 'Medição conciliada', p.medicao, conferencia)}${opcoes('entrega', 'Página, pagamento e entrega', p.entrega, conferencia)}</div></fieldset>
          <button class="btn primario" style="justify-self:start">Salvar planejamento</button>
        </form>
        <h3>Script da página de venda</h3>
        <p class="vazio">Colar antes do fim da página. Só passa a contar depois que a parte do servidor for publicada.</p>
        <textarea readonly rows="2" aria-label="Código do script">&lt;script src="https://duduhacken-beep.github.io/ascendo-painel/rastreio.js" data-oferta="${esc(codigo(c))}" data-versao="v1" defer&gt;&lt;/script&gt;</textarea>`,
    };
  };

  const paraTabela = x => ({ id: x.c.id, titulo: x.d.nosso_nome || x.c.titulo, moeda: x.a.moeda, moedaConta: x.meta.moeda || 'BRL',
    fator: x.regra.fator, linhas: x.linhas, vendas: x.daOferta, objetos: x.meta.objetos || {} });

  // o que pede decisão vem primeiro
  const ORDEM = ['Pausar', 'Revisar', 'Sem parâmetros', 'Continuar', 'Candidata à escala'];
  const lista = cartoes.filter(c => c.lista === 'teste').map(dados).sort((x, y) => ORDEM.indexOf(x.a.diagnostico.estado) - ORDEM.indexOf(y.a.diagnostico.estado));
  const expandidos = new Set([...tela.querySelectorAll('[data-oferta][open]')].map(x => x.dataset.oferta));

  const corpo = x => {
    const atual = secaoDe.get(x.c.id) || 'geral', [, nome, explica] = SECOES.find(s => s[0] === atual);
    const origem = { api: 'Meta', planilha: 'planilha', exemplo: 'exemplo' }[x.meta.origem];
    return `<nav class="pilulas" aria-label="Seções da oferta">${SECOES.map(([id, n]) => `<button type="button" data-secao="${id}" aria-pressed="${id === atual}">${n}</button>`).join('')}</nav>
      <div class="acoes"><span class="selo">UTM ${esc(codigo(x.c))}</span>
        <span class="selo">${origem ? `Anúncios: ${origem}${x.meta.atualizado ? ', ' + new Date(x.meta.atualizado).toLocaleDateString('pt-BR') : ''}` : 'Sem dados de anúncio'}</span>
        <label class="btn">Importar planilha<input type="file" accept=".csv,text/csv" data-planilha hidden></label>
        <button type="button" class="btn quieto" data-sincronizar>Atualizar da Meta</button>
        <button type="button" class="btn quieto" data-abrir>Abrir cartão</button></div>
      ${x.a.foraDaMoeda ? `<p class="selo alerta">${x.a.foraDaMoeda} gasto(s) em outra moeda fora da conta${x.a.moeda === 'USD' ? ': informe o câmbio no planejamento' : ''}</p>` : ''}
      <p class="explica"><b>${nome}.</b> ${explica}</p>
      <section>${secoes(x)[atual]()}</section>`;
  };

  const oferta = x => {
    const { c, d, a } = x;
    const din = n => (n == null ? '—' : `${a.moeda === 'BRL' ? 'R$' : 'US$'} ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    return `<details class="bloco vidro teste ${a.diagnostico.cor}" data-oferta="${esc(c.id)}" ${expandidos.has(c.id) ? 'open' : ''}>
      <summary>
        <span class="nome"><b>${esc(d.nosso_nome || c.titulo)}</b><small>${esc(d.pais || 'sem país')} · ${a.dias == null ? 'sem data de início' : `${a.dias} dia(s) em teste`}</small></span>
        <span class="selo ${a.diagnostico.cor}">${a.diagnostico.estado}</span>
        ${[['gasto', din(a.midia)], ['vendas', a.vendas], ['CPA / alvo', `${din(a.cpa)} <small>/ ${din(a.alvo)}</small>`], ['contribuição', din(a.contribuicao)]].map(([n, v]) => `<span class="numero-card"><b>${v}</b><small>${n}</small></span>`).join('')}
      </summary>
      <div class="corpo-oferta">${corpo(x)}</div>
    </details>`;
  };

  const sincronizar = async () => {
    try { await db.sincronizarMeta(); await ctx.recarregar(); avisar('Meta atualizada'); }
    catch { avisar('A ligação com a Meta ainda não foi publicada no servidor'); }
  };

  tela.innerHTML = `
    <div class="topo"><h1>Ofertas em teste</h1><nav class="pilulas" aria-label="Visão"><button type="button" data-visao="" aria-pressed="${!visaoMeta}">Ofertas</button><button type="button" data-visao="meta" aria-pressed="${visaoMeta}">Meta</button></nav><span class="selo">O painel só recomenda: nada é movido nem pausado</span><button type="button" class="btn quieto" data-exemplos>${ctx.exemplo ? 'Voltar às ofertas reais' : 'Ver exemplos'}</button></div>
    ${ctx.exemplo ? '<div class="diagnostico alerta" role="status"><b>Exemplos com dados inventados</b><span>Uma oferta ruim, uma média e uma boa, só para entender a aba. Nada aqui é salvo.</span></div>' : ''}
    ${visaoMeta ? '<section class="bloco vidro teste" data-meta-geral></section>' : lista.map(oferta).join('') || '<p class="vazio">Nenhuma oferta na coluna Em teste. Arraste uma em Produção.</p>'}`;
  tela.querySelectorAll('[data-visao]').forEach(b => (b.onclick = () => { visaoMeta = !!b.dataset.visao; emTeste(tela, ctx); }));
  const geral = tela.querySelector('[data-meta-geral]');
  if (geral) tabelaMeta(geral, { chave: ctx.exemplo ? 'geral-exemplo' : 'geral', ofertas: lista.map(paraTabela), atualizar: sincronizar });

  const ligar = (el, x) => {
    const meta = el.querySelector('[data-meta]');
    if (meta) tabelaMeta(meta, { chave: x.c.id, ofertas: [paraTabela(x)] });
    el.querySelectorAll('[data-secao]').forEach(b => (b.onclick = () => {
      secaoDe.set(x.c.id, b.dataset.secao);
      el.querySelector('.corpo-oferta').innerHTML = corpo(x);
      ligar(el, x);
    }));
    el.querySelector('[data-abrir]').onclick = () => abrir(x.c);
    el.querySelector('[data-planilha]').onchange = async ev => {
      const arquivo = ev.target.files[0];
      if (!arquivo) return;
      try {
        const nova = lerPlanilha(await arquivo.text());
        salvouMeta(await db.salvar('config', { id: 'meta:' + x.c.id, dados: juntarPlanilha(metas[x.c.id], nova) }));
        avisar(`${nova.linhas.length} linha(s) importada(s)`);
      } catch (e) { falhou(e); }
    };
    el.querySelector('[data-sincronizar]').onclick = async () => {
      try { await db.sincronizarMeta(); await ctx.recarregar(); avisar('Meta atualizada'); }
      catch { avisar('A ligação com a Meta ainda não foi publicada no servidor'); }
    };
    const form = el.querySelector('[data-form]');
    if (form) form.onsubmit = async ev => {
      ev.preventDefault();
      const { pais, ticket, inicio_teste, corte_dias, ...teste } = Object.fromEntries(new FormData(form));
      try {
        salvou(await db.salvar('cartoes', { ...x.c, dados: { ...x.c.dados, pais, ticket, inicio_teste, corte_dias, teste } }));
        avisar('Planejamento salvo');
      } catch (e) { falhou(e); }
    };
  };
  tela.querySelectorAll('[data-oferta]').forEach(el => ligar(el, lista.find(x => x.c.id === el.dataset.oferta)));
  tela.querySelector('[data-exemplos]').onclick = ctx.alternar;
}
