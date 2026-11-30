// node teste.mjs
import assert from 'node:assert/strict';
import { alertas, cpaMaximo, criterios, enderecoLoja, esc, formaFunil, listaFotos, paragrafos, urlSegura } from './regras.js';
import { cpaDaOferta, filtrar, linkUTM, resumo } from './tracker.js';
import { totalMensal } from './despesas.js';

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
const f = filtrar([v('paid', 31), v('paid', 31), v('refunded', 31), v('refused', 31), v('paid', 99, { moeda: 'USD' })], [{ dia: '2026-11-30', tipo: 'anuncio', valor: 20, moeda: 'BRL', oferta_id: card.id }], { moeda: 'BRL', oferta: card.id }, [card]);
const r = resumo(f.vendas, f.gastos, { venda: 10, meta: 5 });
assert.equal(r.liquido, 60);
assert.equal(r.lucro, 60 - 20 - 6 - 1);
assert.equal(r.roas, 3);
assert.equal(r.vendas, 2);
assert.equal(r.cpa, 10);
assert.equal(r.aprovacao, 2 / 3);
assert.equal(r.reembolso, 1 / 3);
assert.equal(resumo([], []).roas, null);
assert.equal(cpaDaOferta(card, f.vendas, f.gastos).acima, false);
assert.equal(cpaDaOferta(card, [v('paid', 31)], [{ dia: '2026-11-30', tipo: 'anuncio', valor: 40, moeda: 'BRL', oferta_id: card.id }]).acima, true);
assert.equal(linkUTM('https://exemplo.com/p?a=1', card), 'https://exemplo.com/p?a=1&utm_source=meta&utm_medium={{adset.name}}&utm_campaign=abcdefgh&utm_content={{ad.name}}');
const fixas = [{ valor: '30', moeda: 'BRL', ciclo: 'mensal' }, { valor: '120', moeda: 'BRL', ciclo: 'anual' }, { valor: '99', moeda: 'BRL', ciclo: 'mensal', inativa: 'sim' }, { valor: '7', moeda: 'USD', ciclo: 'mensal' }];
assert.equal(totalMensal(fixas, 'BRL'), 40);
assert.equal(totalMensal(fixas, 'USD'), 7);
console.log('ok');
