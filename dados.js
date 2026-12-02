// Chave publicável: pode ficar no site. O acesso é barrado no banco (RLS + tabela membros).
const URL_SB = 'https://dbtfrsmsvzvpxiwqlsli.supabase.co';
const CHAVE = 'sb_publishable_jzOCEfyE4Zbx4SdyJVF1VQ_gD0jCcvi';

const erro = r => { if (r.error) throw r.error; return r.data; };

function banco() {
  const sb = window.supabase.createClient(URL_SB, CHAVE);
  return {
    async sessao() { return (await sb.auth.getSession()).data.session; },
    async entrar(email, password) { erro(await sb.auth.signInWithPassword({ email, password })); },
    async sair() { await sb.auth.signOut(); },
    async ehMembro() { return erro(await sb.from('membros').select('user_id').limit(1)).length > 0; },
    async listar(tabela) { return erro(await sb.from(tabela).select('*')); },
    async salvar(tabela, linha) { return erro(await sb.from(tabela).upsert({ ...linha, atualizado_em: new Date().toISOString() }).select().single()); },
    async apagar(tabela, id) { erro(await sb.from(tabela).delete().eq('id', id)); },
    async segredos() { return erro(await sb.rpc('status_segredos')); },
    async ultimasVendas() { return erro(await sb.from('vendas').select('*').order('recebido_em', { ascending: false }).limit(1000)); },
    async salvarSegredo(p_nome, p_valor) { erro(await sb.rpc('salvar_segredo', { p_nome, p_valor })); },
    aoMudar(fn) { sb.channel('painel').on('postgres_changes', { event: '*', schema: 'public' }, fn).subscribe(); },
  };
}

// ?demo só em localhost: dados em memória, para ver o painel sem conta
function demo() {
  const dias = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const t = {
    cartoes: [
      { id: '1', lista: 'mineracao', posicao: 1, titulo: 'Oferta de exemplo A', dados: { dominio: 'exemplo-a.com', anuncios: 34, desde: dias(62), preco_usd: 9.9, anunciantes: 5, idioma: 'inglês', paises: 'EUA' }, checklist: {} },
      { id: '2', lista: 'observacao', posicao: 1, titulo: 'Oferta de exemplo B', dados: { dominio: 'exemplo-b.com', anuncios: 31, desde: dias(40), historico_anuncios: [6,5,4,3,2,1,0].map((n, i) => `${dias(n)}:${[8,11,10,17,24,22,31][i]}`).join(',') }, checklist: {} },
      { id: '3', lista: 'modelagem', posicao: 1, titulo: 'Oferta de exemplo C', dados: { pais: 'EUA', ticket: 9.9, anuncios: 22, desde: dias(90), preco_usd: 9.9 }, checklist: { modelagem: [{ feito: true, desc: 'texto de exemplo' }, { feito: true }] } },
    ],
    gastos: [{ id: 'g1', dia: dias(1), tipo: 'anuncio', valor: 20, moeda: 'BRL', cliques: 40, oferta_id: '3' }], config: [],
    contas: [{ id: 'c1', tipo: 'Conta de anúncio', nome: 'Conta de exemplo', status: 'pronta', responsavel: 'Eduardo' }],
  };
  let segredos = [];
  let dentro = !location.search.includes('login'); // ?demo&login mostra a tela de entrada
  return {
    async sessao() { return dentro; }, async entrar() { dentro = true; }, async sair() {}, async ehMembro() { return true; },
    async listar(n) { return structuredClone(t[n]); },
    async salvar(n, l) { l = { ...l, id: l.id || crypto.randomUUID() }; const i = t[n].findIndex(x => x.id === l.id); i < 0 ? t[n].push(l) : (t[n][i] = l); return structuredClone(l); },
    async apagar(n, id) { t[n] = t[n].filter(x => x.id !== id); },
    async segredos() { return segredos; },
    async ultimasVendas() { return [{ pedido_id: 'd1', evento: 'purchase_approved', status: 'paid', produto: 'Produto de exemplo', valor: 29.9, taxas: 3.98, moeda: 'BRL', pagamento: 'pix', utm_source: 'meta', utm_campaign: '3', recebido_em: new Date().toISOString() }]; },
    async salvarSegredo(nome, v) { segredos = segredos.filter(s => s.nome !== nome); if (v) segredos.push({ nome, atualizado_em: new Date().toISOString() }); },
    aoMudar() {},
  };
}

export const URL_WEBHOOK = URL_SB + '/functions/v1/cakto-webhook';
export const db = ['localhost', '127.0.0.1'].includes(location.hostname) && location.search.includes('demo') ? demo() : banco();
