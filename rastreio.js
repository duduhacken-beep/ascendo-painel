// Script da página de venda: conta visita e clique no checkout e leva as UTMs até a Cakto.
// <script src=".../rastreio.js" data-oferta="CODIGO" data-versao="v1" defer></script>
// Sem data-oferta ele só leva as UTMs, sem contar nada.
// Botão que abre o checkout por JavaScript: location.assign(window.ascUTM ? ascUTM(url) : url)
// Não guarda nada que identifique a pessoa. data-checkout troca o endereço do checkout (padrão: cakto.com.br).
(() => {
  const eu = document.currentScript;
  if (!eu) return;
  const oferta = eu.dataset.oferta;
  const SERVIDOR = 'https://dbtfrsmsvzvpxiwqlsli.supabase.co/functions/v1/visita';
  const checkout = eu.dataset.checkout || 'cakto.com.br';
  const chegada = new URLSearchParams(location.search);
  const utm = JSON.parse(sessionStorage.getItem('asc_utm') || '{}');
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'sck'].forEach(k => chegada.get(k) && (utm[k] = chegada.get(k)));
  sessionStorage.setItem('asc_utm', JSON.stringify(utm));

  // uma vez por visita de cada tipo
  const contar = tipo => {
    const marca = `asc_${tipo}_${oferta}`;
    if (!oferta || sessionStorage.getItem(marca)) return;
    sessionStorage.setItem(marca, '1');
    navigator.sendBeacon(SERVIDOR, JSON.stringify({ oferta, tipo, versao: eu.dataset.versao || '', criativo: utm.utm_content || '' }));
  };
  contar('visita');

  // devolve o endereço do checkout com as UTMs de quem chegou, e conta o clique
  window.ascUTM = url => {
    const destino = new URL(url, location.href);
    Object.entries(utm).forEach(([k, v]) => destino.searchParams.has(k) || destino.searchParams.set(k, v));
    contar('checkout');
    return destino.href;
  };

  // links: na hora do clique, para valer também nos criados depois
  addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a || !a.href.includes(checkout)) return;
    a.href = window.ascUTM(a.href);
  }, true);
})();
