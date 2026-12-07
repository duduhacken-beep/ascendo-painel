// Dados INVENTADOS do modo demo (?demo): três ofertas em teste, uma ruim, uma média e uma boa.
const NOMES = ['Vídeo: mãos na resina', 'Imagem: antes e depois', 'Vídeo: depoimento'];

// cada anúncio: [gasto total, vendas, CTR, gancho, assistem, queda de CTR até o fim]
const OFERTAS = [
  { id: 'ruim', titulo: 'Exemplo RUIM: gasta e não vende', impPorReal: 210, anuncios: [[60, 0, .006, .18, .12], [16, 0, .009, 0, 0], [8, 0, .008, .22, .15]],
    outros: { waiting_payment: 1, refused: 1, checkout_abandonment: 1 }, pixelPerde: 0, visitaPorClique: .82, horas: [14] },
  { id: 'medio', titulo: 'Exemplo MÉDIO: vende, mas caro', impPorReal: 90, anuncios: [[54, 5, .021, .34, .27], [20, 1, .015, 0, 0], [58, 0, .014, .25, .14, .7]],
    outros: { waiting_payment: 8, refused: 3, checkout_abandonment: 4 }, pixelPerde: 2, visitaPorClique: .83, horas: [21, 20, 21, 13, 22] },
  { id: 'bom', titulo: 'Exemplo BOM: pronta para escalar', impPorReal: 70, anuncios: [[180, 17, .024, .41, .33], [100, 6, .018, 0, 0], [32, 1, .013, .24, .18]],
    outros: { waiting_payment: 6, refused: 2, checkout_abandonment: 3 }, pixelPerde: 1, visitaPorClique: .86, horas: [20, 21, 12, 22, 20, 19, 8, 21] },
];

export function exemplos(dias) {
  const cartoes = [], config = [], vendas = [], eventos = [];
  OFERTAS.forEach((o, i) => {
    cartoes.push({ id: o.id, lista: 'teste', posicao: i + 1, titulo: o.titulo, checklist: {}, dados: { pais: 'Brasil', ticket: 29.9, inicio_teste: dias(5), corte_dias: '7',
      teste: { perdas: '5', contribuicao: '6', orcamento: '500', perda_max: '150', ref_ctr: '1', ref_visita: '70', ref_checkout: '8', ref_venda: '50',
        ...(o.id === 'bom' ? { meta_vendas: '20', meta_dias: '5', janela_recente: '3', medicao: 'ok', entrega: 'ok' } : {}) } } });

    // duas campanhas por oferta, para a separação por nível ter o que mostrar
    const campanhaDe = a => (a < 2 ? [`[${o.id}] Teste de criativos`, o.id + '-p1'] : [`[${o.id}] Público aberto`, o.id + '-p2']);
    const conjuntoDe = a => (a < 2 ? ['Interesse: artesanato', o.id + '-c1'] : ['Público aberto', o.id + '-c2']);
    const idDe = a => `${o.id}-a${a + 1}`;
    const aprovadas = o.anuncios.flatMap(([, n], a) => Array(n).fill(a));
    let perder = o.pixelPerde;
    const compras = {}; // por dia e anúncio, o que o pixel registrou
    const pedido = (status, evento, a, n, hora) => {
      const dia = dias(5 - (n % 6)), [conjunto, conjuntoId] = conjuntoDe(a);
      vendas.push({ pedido_id: `${o.id}-${vendas.length}`, status, evento, produto: 'Exemplo ' + o.id, valor: 29.9, taxas: status === 'paid' ? 3.98 : 0, moeda: 'BRL',
        pagamento: status === 'refused' ? 'cartão' : status === 'waiting_payment' || n % 3 ? 'pix' : 'cartão', utm_source: 'meta', utm_campaign: o.id,
        utm_content: `${NOMES[a]}|${idDe(a)}`, utm_medium: `${conjunto}|${conjuntoId}`, utm_term: campanhaDe(a).join('|'), recebido_em: `${dia}T${String(hora).padStart(2, '0')}:15:00` });
    };
    aprovadas.forEach((a, n) => {
      pedido('paid', 'purchase_approved', a, n, o.horas[n % o.horas.length]);
      if (perder > 0 && n % 3 === 1) { perder--; return; }
      compras[(n % 6) + ':' + a] = (compras[(n % 6) + ':' + a] || 0) + 1;
    });
    let n = 0;
    for (const [status, quantos] of Object.entries(o.outros)) {
      for (let k = 0; k < quantos; k++, n++) {
        pedido(status === 'checkout_abandonment' ? 'abandoned' : status, status === 'waiting_payment' ? 'pix_gerado' : status === 'refused' ? 'purchase_refused' : status, n % 2, n, o.horas[n % o.horas.length]);
      }
    }

    const linhas = [];
    o.anuncios.forEach(([gasto, , ctr, gancho, assiste, queda = 0], a) => {
      for (let d = 0; d < 6; d++) {
        const impressoes = Math.round(gasto / 6 * o.impPorReal), cliques = Math.round(impressoes * ctr * (1 + queda / 2 - queda * d / 5));
        const visitas = Math.round(cliques * o.visitaPorClique), [conjunto, conjunto_id] = conjuntoDe(a), [campanha, campanha_id] = campanhaDe(a), compra = compras[d + ':' + a] || 0;
        linhas.push({ dia: dias(5 - d), conta: 'Conta de exemplo', campanha, campanha_id, conjunto, conjunto_id, anuncio: NOMES[a], anuncio_id: idDe(a), gasto: gasto / 6, impressoes,
          alcance: Math.round(impressoes * .7), cliques, visitas, ver_conteudo: Math.round(visitas * .7), checkouts: Math.round(visitas * (o.id === 'ruim' ? .03 : .1)) + compra,
          compras: compra, video3s: Math.round(impressoes * gancho), thruplay: Math.round(impressoes * gancho * assiste) });
      }
    });

    const total = campo => linhas.reduce((t, l) => t + l[campo], 0);
    const fatia = (tipo, partes) => partes.map(([valor, g, c]) => ({ tipo, valor, gasto: total('gasto') * g, impressoes: Math.round(total('impressoes') * g), cliques: Math.round(total('cliques') * g), compras: Math.round(total('compras') * c) }));
    // o que a Meta informa de cada campanha, conjunto e anúncio
    const mexido = `${dias(1)}T14:30:00`, ativa = o.id !== 'ruim';
    const objetos = {
      [o.id + '-p1']: { status: ativa ? 'ACTIVE' : 'PAUSED', orcamento: 99, tipo_orcamento: 'diário', atualizado: mexido, gasto_max: 600 },
      [o.id + '-p2']: { status: 'PAUSED', atualizado: mexido },
      [o.id + '-c1']: { status: ativa ? 'ACTIVE' : 'PAUSED', atualizado: mexido, gasto_min: 10 },
      [o.id + '-c2']: { status: 'PAUSED', orcamento: 30, tipo_orcamento: 'diário', atualizado: mexido, lance: 18 },
    };
    o.anuncios.forEach((_, a) => (objetos[idDe(a)] = { status: ativa && a < 2 ? 'ACTIVE' : 'PAUSED', atualizado: mexido }));
    config.push({ id: 'meta:' + o.id, dados: { moeda: 'BRL', origem: 'exemplo', linhas, objetos, publico: [
      ...fatia('idade', [['18-24', .15, .05], ['25-34', .3, .3], ['35-44', .35, .45], ['45-54', .2, .2]]),
      ...fatia('genero', [['Mulheres', .82, .92], ['Homens', .18, .08]]),
      ...fatia('posicionamento', [['Instagram · Reels', .45, .55], ['Instagram · Stories', .25, .2], ['Facebook · Feed', .3, .25]]),
      ...fatia('pais', [['Brasil', 1, 1]]),
      ...fatia('dispositivo', [['Celular', .93, .95], ['Computador', .07, .05]]),
    ] } });

    for (let d = 0; d < 6; d++) {
      const dia = dias(5 - d), versao = o.id === 'medio' && d >= 3 ? 'v2' : 'v1';
      eventos.push({ oferta: o.id, tipo: 'visita', versao, dia, total: linhas.filter(l => l.dia === dia).reduce((t, l) => t + l.visitas, 0) });
      eventos.push({ oferta: o.id, tipo: 'checkout', versao, dia, total: vendas.filter(v => v.utm_campaign === o.id && v.recebido_em.startsWith(dia)).length });
    }
  });
  return { cartoes, config, vendas, eventos };
}
