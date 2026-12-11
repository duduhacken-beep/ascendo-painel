// node teste.mjs
import assert from 'node:assert/strict';
import { alertas, cpaMaximo, criterios, enderecoLoja, esc, formaFunil, listaFotos, paragrafos, urlSegura } from './regras.js';
import { cpaDaOferta, daOferta, filtrar, linkUTM, resumo } from './tracker.js';
import { avaliar } from './emteste.js';
import { gastosComMeta, juntarPlanilha, lerPlanilha, mapaDeCalor, numeroDe, pagamentos, pixel, porNivel } from './rastreamento.js';
import { exemplos } from './exemplos.js';
import { fluxo, saldo, totalMensal } from './orcamento.js';

assert.deepEqual(cpaMaximo(9.9, 'EUA'), { valor: 8.71, moeda: 'US$' });
assert.deepEqual(cpaMaximo(9.9, 'Equador'), { valor: 7.77, moeda: 'US$' });
assert.deepEqual(cpaMaximo(9.9, 'Paraguai'), { valor: 8.46, moeda: 'US$' });
assert.deepEqual(cpaMaximo(29.9, 'Brasil'), { valor: 25.92, moeda: 'R$' });
assert.equal(cpaMaximo('', 'EUA'), null);

const hoje = new Date('2026-11-30T12:00:00Z');
assert.deepEqual(criterios({ anuncios: '10', desde: '2026-10-31', preco_usd: '50' }, hoje).map(c => c.ok), [true, true, true]);
assert.deepEqual(criterios({ anuncios: 9, desde: '2026-11-20', preco_usd: 51 }, hoje).map(c => c.ok), [false, false, false]);
assert.deepEqual(criterios({}, hoje).map(c => c.ok), [null, null, null]);

assert.equal(esc('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
assert.equal(urlSegura('javascript:alert(1)'), null);
assert.equal(urlSegura(' https://exemplo.com '), 'https://exemplo.com');
assert.equal(paragrafos('a\n\n- b\n- <c>\nd'), '<p>a</p><ul><li>b</li><li>&lt;c&gt;</li></ul><p>d</p>');
assert.equal(enderecoLoja('en.exemplo.com + páginas *.netlify.app').url, 'https://en.exemplo.com');
assert.equal(enderecoLoja('https://www.exemplo.com/').texto, 'exemplo.com');
assert.equal(enderecoLoja('não visto'), null);
assert.ok(!/NaN|undefined|null/.test(formaFunil([null, null, 0, 0]) + formaFunil([100, null, 10, 2])));
assert.deepEqual(listaFotos('data:image/jpeg;base64,AA==\r\nhttps://a.com/1.png\njavascript:x\ndata:text/html;base64,AA=='), ['data:image/jpeg;base64,AA==', 'https://a.com/1.png']);
assert.deepEqual(alertas([], [{ status: 'pronta' }], hoje), []);
assert.equal(alertas([{ id: '1', lista: 'teste', titulo: 'X', dados: { inicio_teste: '2026-11-20', corte_dias: '7' } }], [{ status: 'bloqueada', nome: 'C' }], hoje).length, 3);
const v = (status, valor, extra = {}) => ({ status, valor, taxas: 1, moeda: 'BRL', recebido_em: '2026-11-30T10:00:00Z', utm_campaign: 'abcdefgh', ...extra });
const card = { id: 'abcdefgh-1', titulo: 'X', lista: 'teste', dados: { pais: 'Brasil', ticket: 29.9 } };
const bella = { ...card, dados: { pais: 'México', ticket: 12.9, teste: { produtos_cakto: 'Kit Taller Completo - Bella Resina\nMétodo FotoImán - Bella Resina' } } };
const pixDireto = v('waiting_payment', 70, { produto: 'Kit Taller Completo - Bella Resina', pagamento: 'pix', utm_campaign: '' });
assert.equal(daOferta(pixDireto, bella), true);
assert.equal(daOferta({ ...pixDireto, produto: '  KIT Taller   Completo - Bella Resina ' }, bella), true);
assert.equal(daOferta({ ...pixDireto, produto: 'Kit Taller Completo - Outra Oferta' }, bella), false);
assert.equal(daOferta({ ...pixDireto, utm_campaign: 'outra-oferta' }, bella), false);
assert.equal(daOferta({ ...pixDireto, produto: '', utm_campaign: 'abcdefgh' }, bella), true);
assert.equal(daOferta(pixDireto, card), false);
const pedidosBella = [pixDireto, { ...pixDireto, moeda: 'USD', valor: 12.9, status: 'paid' }];
assert.equal(filtrar(pedidosBella, [], { moeda: 'USD', oferta: bella.id }, [bella]).vendas.length, 1);
const todosPedidosBella = filtrar(pedidosBella, [], { todasMoedas: true, oferta: bella.id }, [bella]).vendas;
assert.equal(todosPedidosBella.length, 2);
assert.equal(pagamentos(todosPedidosBella.filter(v => v.moeda === 'BRL'))[0].pendentes, 1);
assert.equal(filtrar(pedidosBella, [], { todasMoedas: true, oferta: bella.id, desde: '2026-12-01' }, [bella]).vendas.length, 0);
assert.equal(avaliar(bella, pedidosBella, []).vendas, 1); // Pix BRL fica em Pagamentos, fora do resultado USD.
const f = filtrar([v('paid', 31), v('paid', 31), v('refunded', 31), v('refused', 31), v('paid', 99, { moeda: 'USD' })], [{ dia: '2026-11-30', tipo: 'anuncio', valor: 20, moeda: 'BRL', oferta_id: card.id }], { moeda: 'BRL', oferta: card.id }, [card]);
const r = resumo(f.vendas, f.gastos, { venda: 10, meta: 5 });
assert.equal(r.liquido, 60);
assert.equal(r.lucro, 60 - 20 - 6 - 1);
assert.equal(r.roas, 60 / 21);
assert.equal(r.vendas, 2);
assert.equal(r.cpa, 10.5);
assert.equal(r.aprovacao, 2 / 4);
assert.equal(r.reembolso, 1 / 3);
assert.equal(resumo([], []).roas, null);
assert.equal(cpaDaOferta(card, f.vendas, f.gastos).acima, false);
assert.equal(cpaDaOferta(card, [v('paid', 31)], [{ dia: '2026-11-30', tipo: 'anuncio', valor: 40, moeda: 'BRL', oferta_id: card.id }]).acima, true);
assert.equal(linkUTM('https://exemplo.com/p?a=1', card), 'https://exemplo.com/p?a=1&utm_source=meta&utm_medium={{adset.name}}|{{adset.id}}&utm_campaign=abcdefgh&utm_content={{ad.name}}|{{ad.id}}&utm_term={{campaign.name}}|{{campaign.id}}');
const fixas = [{ valor: '30', moeda: 'BRL', ciclo: 'mensal' }, { valor: '120', moeda: 'BRL', ciclo: 'anual' }, { valor: '99', moeda: 'BRL', ciclo: 'mensal', inativa: 'sim' }, { valor: '7', moeda: 'USD', ciclo: 'mensal' }];
assert.equal(totalMensal(fixas, 'BRL'), 40);
assert.equal(totalMensal(fixas, 'USD'), 7);
const mov = (tipo, categoria, valor, data = '2026-12-02', moeda = 'BRL') => ({ tipo, categoria, valor, data, moeda });
const movs = [mov('entrada', 'Ajuste de saldo', '500', '2026-11-01'), mov('entrada', 'Vendas', '100.10'), mov('entrada', 'Vendas', '0.20'), mov('saida', 'Anúncios', '40'), mov('saida', 'Gastos fixos', '90'), mov('saida', 'Outros', '9', '2026-12-02', 'USD')];
assert.equal(saldo(movs, 'BRL'), 470.3); // o saldo soma tudo, inclusive o ajuste
assert.equal(saldo(movs, 'USD'), -9);
const fl = fluxo(movs, 'BRL', '2026-12');
assert.deepEqual([fl.totalEntradas, fl.totalSaidas], [100.3, 130]);
assert.deepEqual(fl.saidas, [['Gastos fixos', 90], ['Anúncios', 40]]); // maior primeiro
assert.equal(fluxo(movs, 'BRL', '2026-11').totalEntradas, 0); // ajuste de saldo não é entrada do mês
const t = (dados, vs, gasto) => avaliar({ ...card, dados: { pais: 'Brasil', ticket: 29.9, inicio_teste: '2026-11-28', ...dados } }, vs, gasto ? [{ dia: '2026-11-30', tipo: 'anuncio', valor: gasto, moeda: 'BRL', oferta_id: card.id }] : [], {}, hoje);
const semParam = t({}, [], 0);
assert.equal(semParam.equilibrio, 25.92);
assert.equal(semParam.alvo, 25.92);
const meta6 = { teste: { contribuicao: '6' } };
assert.equal(t({ teste: { cpa_alvo: '10.50', contribuicao: '6' } }, [], 0).alvo, 10.5);
assert.equal(t({ teste: { cpa_alvo: '', contribuicao: '6' } }, [], 0).alvo, 25.92 - 6);
assert.equal(t({ teste: { cpa_alvo: '0' } }, [], 10).diagnostico.estado, 'Sem parâmetros');
assert.equal(t({ teste: { cpa_alvo: '10' } }, [], 30).diagnostico.estado, 'Pausar');
assert.equal(t({ teste: { cpa_alvo: '10' } }, [v('paid', 29.9)], 15).diagnostico.estado, 'Revisar');
assert.deepEqual([10, 20, 40, 60].map(g => t(meta6, [], g).diagnostico.estado), ['Continuar', 'Revisar', 'Revisar', 'Pausar']);
assert.equal(t({ teste: { perda_max: '15' } }, [], 15).diagnostico.estado, 'Pausar');
assert.equal(t({ pais: '' }, [], 5).diagnostico.estado, 'Sem parâmetros');
assert.equal(t({}, [v('paid', 29.9)], 40).diagnostico.estado, 'Revisar');
assert.equal(t({ corte_dias: '2' }, [v('paid', 29.9)], 40).diagnostico.estado, 'Pausar');
assert.equal(t({}, [v('paid', 29.9)], 10).diagnostico.estado, 'Continuar');
const pronta = { teste: { meta_vendas: '1', meta_dias: '1', janela_recente: '7', perdas: '5', perda_max: '100', medicao: 'ok', entrega: 'ok' } };
assert.equal(t(pronta, [v('paid', 29.9)], 10).diagnostico.estado, 'Candidata à escala');
const dolar = avaliar({ ...card, dados: { pais: 'EUA', ticket: 9.9, teste: { cambio: '5' } } }, [], [{ dia: '2026-11-30', tipo: 'anuncio', valor: 50, moeda: 'BRL', oferta_id: card.id }], {}, hoje);
assert.equal(dolar.midia, 10);
const fun = t({ teste: { impressoes: '10000', visitas: '100', checkouts: '10', ref_ctr: '1', ref_checkout: '20' } }, [], 10).funil;
assert.equal(fun.passos[0].taxa, null); // sem cliques lançados
assert.equal(fun.passos[2].taxa, 0.1);
assert.equal(fun.passos[2].abaixo, true);
assert.equal(fun.passos[3].abaixo, false); // sem referência não há gargalo
const csv = '\ufeff"Nome do anúncio","Dia","Valor usado (BRL)","Impressões","Cliques no link","Nome da campanha"\n"Vídeo, mãos","2026-11-30","1.234,50","1000","20","C1"\n"","","2000","","",""';
const pl = lerPlanilha(csv);
assert.deepEqual([pl.moeda, pl.linhas.length, pl.linhas[0].anuncio, pl.linhas[0].gasto, pl.linhas[0].cliques], ['BRL', 1, 'Vídeo, mãos', 1234.5, 20]);
assert.throws(() => lerPlanilha('a,b\n1,2'), /Faltam colunas/);
assert.equal(numeroDe('1,234.56'), 1234.56);
const junto = juntarPlanilha({ moeda: 'BRL', linhas: [{ dia: '2026-11-30', gasto: 1 }, { dia: '2026-11-29', gasto: 2 }] }, pl);
assert.equal(junto.linhas.length, 2);
const g = gastosComMeta([{ dia: '2026-11-30', tipo: 'anuncio', valor: 9, oferta_id: 'x' }, { dia: '2026-11-28', tipo: 'anuncio', valor: 9, oferta_id: 'x' }], { x: junto });
assert.deepEqual(g.map(y => y.valor).sort((a, b) => a - b), [2, 9, 1234.5]); // o lançamento à mão do dia importado sai
const ads = porNivel('anuncio', [{ anuncio: 'A', anuncio_id: '7', gasto: 10 }, { anuncio: 'B', gasto: 80 }], [v('paid', 30, { utm_content: 'nome antigo|7' })], { alvo: 18, equilibrio: 24 });
assert.deepEqual(ads.map(a => [a.nome, a.vendas, a.selo[0]]), [['A', 1, 'Escalar'], ['B', 0, 'Matar']]);
assert.equal(mapaDeCalor([v('paid', 1, { recebido_em: '2026-11-30T15:00:00' })]).melhorHora, 15);
assert.equal(pagamentos([v('paid', 10, { pagamento: 'pix' }), v('waiting_payment', 10, { pagamento: 'pix' })])[0].aprovacao, 0.5);
assert.equal(pixel([{ compras: 3 }], [v('paid', 1), v('paid', 1)]).diferenca, 0.5);
// os três exemplos precisam contar a história que prometem
const dd = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const ex = exemplos(dd);
const metas = Object.fromEntries(ex.config.map(c => [c.id.slice(5), c.dados]));
const gx = gastosComMeta([], metas);
assert.deepEqual(ex.cartoes.map(c => avaliar(c, ex.vendas, gx).diagnostico.estado), ['Pausar', 'Revisar', 'Candidata à escala']);
const selos = id => porNivel('anuncio', metas[id].linhas, ex.vendas.filter(x => x.utm_campaign === id), { alvo: 18.43, equilibrio: 24.43 }).map(a => `${a.nome.split(':')[0]} ${a.vendas} ${a.selo[0]}`);
console.log(selos('ruim'), selos('medio'), selos('bom'));
console.log('ok');

// tabela no formato da Utmify
{
  const { derivar, intervalo, montar } = await import('./tabelameta.js');
  const r = derivar({ vendas: 4, gasto: 100, liquido: 160, checkouts: 10, impressoes: 5000, cliques: 50 });
  const quer = { lucro: 60, cpa: 25, roas: 1.6, margem: 0.375, roi: 0.6, cpi: 10, cpc: 2, ctr: 0.01, cpm: 20 };
  for (const [k, v] of Object.entries(quer)) if (Math.abs(r[k] - v) > 1e-9) throw new Error(`utm ${k}: ${r[k]} != ${v}`);
  if (intervalo('7', new Date('2026-12-07T12:00:00Z')).join() !== '2026-12-01,2026-12-07') throw new Error('utm intervalo');
  const linha = (campanha, conjunto) => ({ dia: '2026-12-01', campanha, conjunto, anuncio: 'a', gasto: 10, impressoes: 100, cliques: 5, checkouts: 1 });
  const vazio = () => ({ conta: new Set(), campanha: new Set(), conjunto: new Set(), anuncio: new Set() });
  // conjuntos de mesmo nome em campanhas diferentes não se misturam
  const n = montar([{ id: 'o', fator: 1, objetos: {}, vendas: [], linhas: [linha('c1', 'x'), linha('c2', 'x')] }], vazio());
  if (n.campanha.length !== 2 || n.conjunto.length !== 2 || n.conta.length !== 1 || n.conta[0].gasto !== 20) throw new Error('utm níveis');
  console.log('utm ok');
}
