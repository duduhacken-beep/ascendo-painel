// UTMs e sessões de visita/clique no checkout. Funciona também sem sessionStorage.
(() => {
  const eu = document.currentScript;
  if (!eu) return;
  const oferta = eu.dataset.oferta;
  const SERVIDOR = 'https://dbtfrsmsvzvpxiwqlsli.supabase.co/functions/v1/visita';
  const checkout = eu.dataset.checkout || 'cakto.com.br';
  const memoria = new Map();
  const ler = k => { try { return sessionStorage.getItem(k) ?? memoria.get(k); } catch { return memoria.get(k); } };
  const guardar = (k, v) => { memoria.set(k, v); try { sessionStorage.setItem(k, v); } catch {} };
  let utm = {};
  try { const x = JSON.parse(ler('asc_utm') || '{}'); if (x && typeof x === 'object' && !Array.isArray(x)) utm = x; } catch {}
  const chegada = new URLSearchParams(location.search), campos = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'sck'];
  utm = Object.fromEntries(campos.filter(k => typeof utm[k] === 'string').map(k => [k, utm[k]]));
  campos.forEach(k => { if (chegada.get(k)) utm[k] = chegada.get(k).slice(0, 500); });
  guardar('asc_utm', JSON.stringify(utm));
  const contando = new Set();
  const tentativas = new Map();
  const contar = tipo => {
    const marca = `asc_${tipo}_${oferta}`;
    if (!oferta || ler(marca) || contando.has(marca)) return;
    const id = ler(`${marca}_id`) || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    guardar(`${marca}_id`, id);
    const corpo = JSON.stringify({ oferta, tipo, versao: eu.dataset.versao || '', criativo: utm.utm_content || '', evento_id: id });
    if (typeof fetch === 'function') {
      contando.add(marca);
      tentativas.set(marca, (tentativas.get(marca) || 0) + 1);
      let repetir = false;
      fetch(SERVIDOR, { method: 'POST', body: corpo, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })
        .then(r => { if (r.ok) guardar(marca, '1'); else repetir = r.status >= 500 || r.status === 429; })
        .catch(() => { repetir = true; })
        .finally(() => { contando.delete(marca); if (repetir && tentativas.get(marca) < 3 && typeof setTimeout === 'function') setTimeout(() => contar(tipo), 1000 * tentativas.get(marca)); });
      return;
    }
    let enviado = false;
    try { enviado = navigator.sendBeacon?.(SERVIDOR, corpo) === true; } catch {}
    if (enviado) guardar(marca, '1');
  };
  contar('visita');
  // uma vez por sessão e por tela; a página chama com "NN_tela" para o painel saber a ordem
  window.ascEtapa = nome => contar(`e_${nome}`);
  const ehCheckout = url => url.hostname === checkout || url.hostname.endsWith(`.${checkout}`);
  window.ascUTM = url => {
    const destino = new URL(url, location.href);
    campos.forEach(k => { if (utm[k] && !destino.searchParams.has(k)) destino.searchParams.set(k, utm[k]); });
    if (ehCheckout(destino)) contar('checkout');
    return destino.href;
  };
  addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    try { if (ehCheckout(new URL(a.href, location.href))) a.href = window.ascUTM(a.href); } catch {}
  }, true);
})();
