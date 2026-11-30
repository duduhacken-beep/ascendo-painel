// node teste.mjs
import assert from 'node:assert/strict';
import { alertas, cpaMaximo, criterios, esc, urlSegura } from './regras.js';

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
assert.deepEqual(alertas([], [{ status: 'pronta' }], hoje), []);
assert.equal(alertas([{ id: '1', lista: 'teste', titulo: 'X', dados: { inicio_teste: '2026-11-20', corte_dias: '7' } }], [{ status: 'bloqueada', nome: 'C' }], hoje).length, 3);
console.log('ok');
