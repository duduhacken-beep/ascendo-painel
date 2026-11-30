// Animação do login e da entrada na plataforma. Só CSS (style.css) mais o que se monta aqui.
const el = (tag, classe) => Object.assign(document.createElement(tag), { className: classe });

function brasas(quantas) {
  const caixa = el('div', 'brasas');
  caixa.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < quantas; i++) {
    const b = el('i', '');
    b.style.cssText = `--x:${Math.random() * 100}%;--t:${4 + Math.random() * 6}s;--d:${-Math.random() * 10}s;--s:${2 + Math.random() * 4}px;--v:${(Math.random() - .5) * 120}px`;
    caixa.append(b);
  }
  return caixa;
}

// a mesma chama do cabeçalho, em tamanho grande
function chama(classe) {
  const c = document.querySelector('.cabecalho .chama').cloneNode(true);
  c.classList.add(classe);
  return c;
}

function nome(destino) {
  destino.setAttribute('aria-label', 'ASCENDO');
  destino.replaceChildren(...[...'ASCENDO'].map((letra, i) => {
    const s = el('span', 'letra');
    s.textContent = letra;
    s.setAttribute('aria-hidden', 'true');
    s.style.setProperty('--i', i);
    return s;
  }));
}

export function prepararLogin() {
  const login = document.querySelector('#login');
  login.querySelector('img').replaceWith(chama('grande'));
  nome(login.querySelector('h1'));
  login.prepend(brasas(34));
}

// toca no login e na primeira abertura de cada aba; clicar pula
export function abertura(forcar) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!forcar && sessionStorage.getItem('entrou')) return;
  sessionStorage.setItem('entrou', '1');
  const portal = el('div', 'portal'), titulo = el('strong', '');
  portal.setAttribute('aria-hidden', 'true');
  nome(titulo);
  portal.append(brasas(26), chama('grande'), titulo);
  const app = document.querySelector('#app');
  const fim = () => { portal.remove(); app.classList.remove('entrando'); };
  portal.onclick = fim;
  app.classList.add('entrando');
  document.body.append(portal);
  setTimeout(() => portal.remove(), 2200);
  setTimeout(fim, 3200);
}
