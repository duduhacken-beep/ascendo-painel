// Aba Despesas: custos fixos da operação. Não entram no lucro da Análise.
import { esc } from './regras.js?v=9';

const CICLOS = [['mensal', 'Mensal'], ['anual', 'Anual']];
const QUEM = [['ambos', 'Os dois'], ['Eduardo', 'Eduardo'], ['Kaio', 'Kaio']];
const MOEDAS = [['BRL', 'R$'], ['USD', 'US$']];

// quanto pesa por mês, sem converter câmbio: anual dividido por 12, inativa fora
export const totalMensal = (lista, moeda) => lista
  .filter(d => d.moeda === moeda && !d.inativa)
  .reduce((soma, d) => soma + Number(d.valor) / (d.ciclo === 'anual' ? 12 : 1), 0);

const din = (n, moeda) => `${moeda === 'BRL' ? 'R$' : 'US$'} ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rotulo = (lista, v) => lista.find(x => x[0] === v)?.[1] || '—';

// ponytail: cada despesa é uma linha de `config` (id "despesa:..."), como as tarefas;
// apagar só marca `apagada`.
export function despesas(tela, { lista, db, salvou, falhou, avisar }) {
  const dados = lista.map(x => x.dados);
  const ordem = [...lista].sort((a, b) => !!a.dados.inativa - !!b.dados.inativa || a.dados.nome.localeCompare(b.dados.nome, 'pt-BR'));

  tela.innerHTML = `
    <div class="topo"><h1>Despesas fixas</h1><button type="button" class="btn primario" data-nova-despesa>Nova despesa</button></div>
    <div class="numeros">${MOEDAS.map(([m, s], i) => `<article class="bloco vidro" style="--i:${i}"><h3>Por mês em ${s}</h3><span class="numero">${din(totalMensal(dados, m), m)}</span></article>`).join('')}</div>
    <div class="tabela vidro"><table><thead><tr><th>Nome</th><th>Valor</th><th>Cobrança</th><th>Vence dia</th><th>Quem paga</th><th>Observação</th></tr></thead><tbody>
      ${ordem.map(({ id, dados: d }) => `<tr data-despesa="${esc(id)}" tabindex="0">
        <td>${esc(d.nome)} ${d.inativa ? '<span class="selo">Inativa</span>' : ''}</td><td>${din(d.valor, d.moeda)}</td><td>${rotulo(CICLOS, d.ciclo)}</td>
        <td>${esc(d.dia || '—')}</td><td>${rotulo(QUEM, d.quem)}</td><td>${esc(d.obs || '—')}</td></tr>`).join('') || '<tr><td colspan="6">Nenhuma despesa cadastrada. Comece em "Nova despesa".</td></tr>'}
    </tbody></table></div>`;

  const opcoes = (nome, titulo, v, itens) => `<label>${titulo}<select name="${nome}">${itens.map(([id, n]) => `<option value="${id}" ${id === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const abrir = item => {
    const d = item?.dados || {}, m = document.querySelector('#modal');
    m.classList.remove('ficha');
    m.innerHTML = `<form>
      <div class="cabeca"><h2 style="margin-right:auto">${item ? 'Editar despesa' : 'Nova despesa'}</h2><button type="button" class="btn quieto" data-fechar>Fechar</button></div>
      <label>Nome<input name="nome" value="${esc(d.nome)}" required autocomplete="off"></label>
      <div class="grade">
        <label>Valor<input type="number" name="valor" step="0.01" min="0" value="${esc(d.valor)}" required></label>
        ${opcoes('moeda', 'Moeda', d.moeda, MOEDAS)}
        ${opcoes('ciclo', 'Cobrança', d.ciclo, CICLOS)}
        <label>Dia do vencimento<input type="number" name="dia" min="1" max="31" value="${esc(d.dia)}"></label>
        ${opcoes('quem', 'Quem paga', d.quem, QUEM)}
        ${opcoes('inativa', 'Situação', d.inativa ? 'sim' : '', [['', 'Ativa'], ['sim', 'Inativa']])}
      </div>
      <label>Observação<textarea name="obs" rows="3">${esc(d.obs)}</textarea></label>
      <footer>${item ? '<button type="button" class="btn quieto perigo" data-apagar>Apagar</button>' : ''}<button class="btn primario">Salvar despesa</button></footer></form>`;
    const form = m.querySelector('form');
    const salvar = async mudou => {
      try { salvou(await db.salvar('config', { id: item?.id || 'despesa:' + crypto.randomUUID(), dados: { ...d, ...mudou } })); m.close(); return true; } catch (e) { falhou(e); return false; }
    };
    m.querySelector('[data-fechar]').onclick = () => m.close();
    const apagar = m.querySelector('[data-apagar]');
    if (apagar) apagar.onclick = () => { if (confirm(`Apagar a despesa "${d.nome}"?`)) salvar({ apagada: true }); };
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (await salvar(Object.fromEntries(new FormData(form)))) avisar('Despesa salva');
    };
    m.showModal();
  };

  tela.querySelector('[data-nova-despesa]').onclick = () => abrir();
  tela.querySelectorAll('[data-despesa]').forEach(tr => {
    tr.onclick = () => abrir(lista.find(x => x.id === tr.dataset.despesa));
    tr.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); tr.click(); } };
  });
}
