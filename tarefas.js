// Aba Tarefas: quadro simples de afazeres da dupla, separado da esteira de ofertas.
import { esc } from './regras.js?v=20261211d';

const COLUNAS = [['fazer', 'A fazer'], ['fazendo', 'Fazendo'], ['feito', 'Feito']];
const QUEM = ['', 'Eduardo', 'Kaio'];

// ponytail: cada tarefa é uma linha de `config` (id "tarefa:..."), para não criar tabela;
// apagar só marca `apagada`. Se precisar de histórico ou filtro no servidor, vira tabela própria.
export function tarefas(tela, { lista, db, salvou, falhou, avisar }) {
  const da = col => lista.filter(t => t.dados.coluna === col).sort((a, b) => a.dados.posicao - b.dados.posicao);
  const salvar = async (t, mudou) => {
    try { salvou(await db.salvar('config', { id: t.id, dados: { ...t.dados, ...mudou } })); return true; } catch (e) { falhou(e); return false; }
  };
  const data = d => d.split('-').reverse().slice(0, 2).join('/');

  tela.innerHTML = `
    <div class="topo"><h1>Tarefas</h1></div>
    <div class="quadro tarefas">${COLUNAS.map(([id, n]) => `
      <section class="coluna vidro">
        <header><i class="ponto ${id}"></i><h2>${n}</h2><small>${da(id).length}</small></header>
        <div class="pilha" data-coluna="${id}">${da(id).map(t => `
          <button type="button" class="tarefa" data-tarefa="${esc(t.id)}"><span>${esc(t.dados.titulo)}</span>
            ${t.dados.quem || t.dados.prazo ? `<span class="selos">${t.dados.quem ? `<span class="selo">${esc(t.dados.quem)}</span>` : ''}${t.dados.prazo ? `<span class="selo">até ${esc(data(t.dados.prazo))}</span>` : ''}</span>` : ''}</button>`).join('')}</div>
        <form data-nova-tarefa="${id}"><input name="titulo" placeholder="Nova tarefa e Enter" aria-label="Nova tarefa em ${n}" required autocomplete="off"></form>
      </section>`).join('')}</div>`;

  tela.querySelectorAll('[data-nova-tarefa]').forEach(f => (f.onsubmit = async ev => {
    ev.preventDefault();
    const titulo = f.titulo.value.trim();
    if (!titulo) return;
    f.titulo.value = '';
    f.titulo.blur();
    await salvar({ id: 'tarefa:' + crypto.randomUUID(), dados: {} }, { titulo, coluna: f.dataset.novaTarefa, posicao: Date.now() });
  }));

  tela.querySelectorAll('.pilha').forEach(p => window.Sortable?.create(p, {
    group: 'tarefas', animation: 220, delay: 120, delayOnTouchOnly: true,
    onEnd: ev => {
      const t = lista.find(x => x.id === ev.item.dataset.tarefa);
      const pos = el => el && lista.find(x => x.id === el.dataset.tarefa)?.dados.posicao;
      const antes = pos(ev.item.previousElementSibling), depois = pos(ev.item.nextElementSibling);
      const posicao = antes != null && depois != null ? (antes + depois) / 2 : antes != null ? antes + 1 : depois != null ? depois - 1 : Date.now();
      if (t) salvar(t, { coluna: ev.to.dataset.coluna, posicao });
    },
  }));

  tela.querySelectorAll('[data-tarefa]').forEach(b => (b.onclick = () => {
    const t = lista.find(x => x.id === b.dataset.tarefa), d = t.dados, m = document.querySelector('#modal');
    m.classList.remove('ficha');
    m.innerHTML = `<form>
      <div class="cabeca"><h2 style="margin-right:auto">Tarefa</h2><button type="button" class="btn quieto" data-fechar>Fechar</button></div>
      <label>Título<input name="titulo" value="${esc(d.titulo)}" required></label>
      <div class="grade">
        <label>Situação<select name="coluna">${COLUNAS.map(([v, n]) => `<option value="${v}" ${v === d.coluna ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Responsável<select name="quem">${QUEM.map(v => `<option value="${v}" ${v === (d.quem || '') ? 'selected' : ''}>${v || 'Ninguém'}</option>`).join('')}</select></label>
        <label>Prazo<input type="date" name="prazo" value="${esc(d.prazo)}"></label>
      </div>
      <label>Descrição<textarea name="desc" rows="5">${esc(d.desc)}</textarea></label>
      <footer><button type="button" class="btn quieto perigo" data-apagar>Apagar</button><button class="btn primario">Salvar tarefa</button></footer></form>`;
    const form = m.querySelector('form');
    m.querySelector('[data-fechar]').onclick = () => m.close();
    m.querySelector('[data-apagar]').onclick = async () => {
      if (!confirm(`Apagar a tarefa "${d.titulo}"?`)) return;
      if (await salvar(t, { apagada: true })) m.close();
    };
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (await salvar(t, Object.fromEntries(new FormData(form)))) { m.close(); avisar('Tarefa salva'); }
    };
    m.showModal();
  }));
}
