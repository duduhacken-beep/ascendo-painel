import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lerTudo} from './paginacao.js';
import {estadoMeta,montar,intervalo} from './tabelameta.js';
import {semUtm,porNivel,pixel,lerPlanilha,pagamentos} from './rastreamento.js';
import {movsDeVendas,movsDeGastos,saldo} from './orcamento.js';
import {diaLocal,aquisicoes,fatorCambio} from './metricas.js?v=20261212c';
import {linkUTM,daOferta,resumo} from './tracker.js';
import {avaliar,emTeste} from './emteste.js';
const marcados=()=>({conta:new Set(),campanha:new Set(),conjunto:new Set(),anuncio:new Set()});
test('paginação lê além de 1000, inclusive última página exata',async()=>{
 const dados=Array.from({length:1500},(_,i)=>({id:i})),chamadas=[];
 const r=await lerTudo(async(a,b)=>{chamadas.push(a);return {data:dados.slice(a,b+1)};});
 assert.equal(r.length,1500);assert.deepEqual(chamadas,[0,500,1000,1500]);
});
test('falha de uma página não vira histórico incompleto silencioso',async()=>{
 await assert.rejects(lerTudo(async()=>({error:new Error('Leitura indisponível')})),/indisponível/);
});
test('programação respeita início, pausa, análise e término',()=>{
 const agora=new Date('2026-12-11T00:00:00Z');
 assert.equal(estadoMeta({status:'ACTIVE',inicio:'2026-12-11T06:00:00+0000'},agora)[1],'Programada');
 assert.equal(estadoMeta({status:'PAUSED',inicio:'2026-12-11T06:00:00+0000'},agora)[1],'Pausada');
 assert.equal(estadoMeta({status:'PENDING_REVIEW'},agora)[1],'Em análise');
 assert.equal(estadoMeta({status:'DISAPPROVED'},agora)[1],'Com problema');
 assert.equal(estadoMeta({status:'ACTIVE',fim:'2026-12-10T23:00:00Z'},agora)[1],'Encerrada');
 assert.equal(estadoMeta({status:'ACTIVE',inicio:'2026-12-10T06:00:00Z'},agora)[1],'Ativa');
});
test('campanha sem gasto aparece nos quatro níveis',()=>{
 const o={id:'oferta',moeda:'USD',moedaConta:'BRL',fator:1/5.6,linhas:[],vendas:[],objetos:{c:{status:'ACTIVE',inicio:'2027-01-01T06:00:00Z'}},estrutura:[{conta_id:'1',conta:'CA-001',campanha_id:'c',campanha:'Bella',conjunto_id:'s',conjunto:'Aberto',anuncio_id:'a',anuncio:'Vídeo'}]};
 const r=montar([o],marcados());for(const nivel of ['conta','campanha','conjunto','anuncio'])assert.equal(r[nivel].length,1);
 assert.equal(r.campanha[0].gasto,0);assert.equal(r.campanha[0].cpa,null);
 assert.equal(estadoMeta(r.campanha[0],new Date('2026-12-10T12:00:00Z'))[1],'Programada');
});
test('IDs diferentes, mesmo nome, preservados em campanhas e anúncios',()=>{
 const estrutura=[1,2].map(i=>({conta_id:'1',conta:'CA-001',campanha_id:'c'+i,campanha:'Mesmo nome',conjunto_id:'s'+i,conjunto:'Mesmo conjunto',anuncio_id:'a'+i,anuncio:'Mesmo anúncio'}));
 const r=montar([{id:'oferta',fator:1,linhas:[],estrutura,vendas:[],objetos:{}}],marcados());
 assert.equal(r.campanha.length,2);assert.equal(r.conjunto.length,2);assert.equal(r.anuncio.length,2);
});
test('venda com ID exato não se duplica em nomes repetidos',()=>{
 const linhas=[{campanha:'Mesmo nome',campanha_id:'c1',conjunto:'x',conjunto_id:'s1',anuncio:'a',anuncio_id:'a1',gasto:10},{campanha:'Mesmo nome',campanha_id:'c2',conjunto:'x',conjunto_id:'s2',anuncio:'a',anuncio_id:'a2',gasto:20}];
 const r=montar([{id:'o',fator:1,linhas,vendas:[{pedido_id:'p',status:'paid',valor:40,taxas:1,utm_term:'Nome antigo|c2',utm_medium:'x|s2',utm_content:'a|a2'}],objetos:{}}],marcados());
 for(const n of ['campanha','conjunto','anuncio'])assert.equal(r[n].reduce((s,x)=>s+x.vendas,0),1);
});
test('fuso e dia civil consistentes',()=>{
 assert.equal(diaLocal('2026-12-11T01:00:00Z'),'2026-12-10');
 assert.deepEqual(intervalo('7',new Date('2026-12-11T01:00:00Z')),['2026-12-04','2026-12-10']);
});
test('CSV inglês mantém decimal, português lê milhar',()=>{
 const en=lerPlanilha('Ad name,Day,Amount spent (USD),Impressions\nA,2026-12-10,1.25,"1,234"');
 assert.equal(en.linhas[0].gasto,1.25);assert.equal(en.linhas[0].impressoes,1234);
 const pt=lerPlanilha('Nome do anúncio;Dia;Valor usado (BRL);Impressões\nA;10/12/2026;1.234,50;1.234');
 assert.equal(pt.linhas[0].gasto,1234.5);assert.equal(pt.linhas[0].impressoes,1234);
});
test('UTM existente é substituída sem duplicar parâmetros',()=>{
 const u=new URL(linkUTM('https://exemplo.test/?utm_campaign=antiga&utm_source=x',{id:'abcdefgh-1'}));
 assert.deepEqual(u.searchParams.getAll('utm_campaign'),['abcdefgh']);assert.equal(u.searchParams.get('utm_source'),'meta');
});
test('aquisição e receita de bump têm bases separadas',()=>{
 const v=[{pedido_id:'p',status:'paid',valor:30,taxas:1,tipo_oferta:'main'},{pedido_id:'b',status:'paid',valor:10,taxas:1,tipo_oferta:'order_bump'}];
 const r=resumo(v,[{tipo:'anuncio',valor:10}]);
 assert.equal(r.vendas,1);assert.equal(r.itensPagos,2);assert.equal(r.liquido,38);assert.equal(r.cpa,10);
});
test('produto ambíguo é inconclusivo; ID persistido vence nome renomeado',()=>{
 const cs=[{id:'a',dados:{teste:{produtos_cakto:'Produto'}}},{id:'b',dados:{teste:{produtos_cakto:'Produto'}}}];
 assert.equal(daOferta({produto:'Produto'},cs[0],cs),false);
 assert.equal(daOferta({produto:'Novo nome',oferta_id:'a'},cs[0],cs),true);
});
test('zero Meta versus compra Cakto é divergência real',()=>{
 assert.equal(pixel([{compras:0}],[{status:'paid',valor:10}]).diferenca,-1);
 assert.equal(pixel([{compras:1}],[]).metaSemVenda,true);
 assert.equal(pixel([],[{status:'paid'}]).diferenca,null);
});
test('moeda sem câmbio nunca é convertida implicitamente',()=>{
 assert.equal(fatorCambio('EUR','USD',{cambio:5.6}),null);
 const c={id:'abcdefgh-1',dados:{pais:'México',ticket:10,teste:{cpa_alvo:5}}};
 const r=avaliar(c,[],[{oferta_id:c.id,dia:'2026-12-10',moeda:'EUR',tipo:'anuncio',valor:10}]);
 assert.equal(r.midia,null);assert.equal(r.contribuicao,null); // sem câmbio fica vazio, nunca zero
});
test('expiração e recusa saem da pendência',()=>{
 const p=pagamentos([{status:'expired',pagamento:'pix'},{status:'refused',pagamento:'pix'}])[0];
 assert.equal(p.pendentes,0);assert.equal(p.expiradas,1);assert.equal(p.recusadas,1);
});


test('todas as abas da oferta abrem, incluindo planejamento com campanhas vinculadas',()=>{
 const secoes=['geral','criativos','campanhas','horarios','publico','funil','pixel','pagamentos','planejamento'];
 const botoes=secoes.map(secao=>({dataset:{secao}})),corpo={innerHTML:''},acoes={};
 const oferta={dataset:{oferta:'oferta-render'},querySelectorAll:s=>s==='[data-secao]'?botoes:[],querySelector:s=>{
  if(s==='.corpo-oferta')return corpo;
  if(['[data-meta]','[data-form]'].includes(s))return null;
  return acoes[s]??={};
 }};
 const tela={innerHTML:'',querySelectorAll:s=>s==='[data-oferta]'?[oferta]:[],querySelector:s=>s==='[data-exemplos]'?{}:null};
 emTeste(tela,{cartoes:[{id:'oferta-render',lista:'teste',titulo:'Bella',dados:{pais:'México',ticket:7.9,inicio_teste:'2026-12-10',teste:{cpa_alvo:6.55,meta_campanhas:'123\n456'}}}],vendas:[],gastos:[],impostos:{},metas:{},eventos:[],catalogoMeta:[{id:'123',nome:'Bella futura',conta:'CA-001'}]});
 for(const b of botoes){assert.doesNotThrow(()=>b.onclick(),b.dataset.secao);assert.ok(corpo.innerHTML.length);}
 assert.match(corpo.innerHTML,/name="cpa_alvo"/);
 assert.match(corpo.innerHTML,/value="123" selected/);
 assert.match(corpo.innerHTML,/value="456" selected/);
});

test('abandono sem pedido fica em Abandonos e não reduz aprovação dos pagamentos',()=>{
 const vendas=[{pedido_id:'pago',status:'paid',valor:10,pagamento:'pix'},{pedido_id:'checkout:abc',tipo_oferta:'checkout_abandonment',evento:'checkout_abandonment',status:'abandoned',valor:9.9,pagamento:'pix'}];
 const r=pagamentos(vendas)[0];assert.equal(r.pedidos,1);assert.equal(r.abandonos,1);assert.equal(r.aprovacao,1);assert.equal(r.valor,10);
 const geral=resumo(vendas,[]);assert.equal(geral.pedidos,1);assert.equal(geral.aprovacao,1);assert.equal(geral.vendas,1);
});
test('order bump não vira pedido e venda da Cakto entra no orçamento',()=>{
 const v=(id,tipo_oferta,valor,x={})=>({pedido_id:id,tipo_oferta,valor,taxas:1,status:'paid',moeda:'USD',pago_em:'2026-12-12T01:40:00Z',...x});
 const venda=[v('p','main',14),v('b','orderbump',4)];
 assert.equal(pagamentos(venda)[0].pedidos,1);assert.equal(semUtm(venda),1);
 assert.deepEqual(movsDeVendas(venda).map(m=>[m.dados.tipo,m.dados.valor,m.dados.data]),[['entrada',13,'2026-12-11'],['entrada',3,'2026-12-11']]);
 const dev=movsDeVendas([v('p','main',14,{status:'refunded',taxas_retidas:0.5,status_evento_em:'2026-12-20T15:00:00Z'})]);
 assert.equal(saldo(dev.map(m=>m.dados),'USD'),-0.5);assert.equal(dev[1].dados.data,'2026-12-20');
 assert.equal(movsDeVendas([v('t','main',90,{pago_em:'2026-11-30T18:00:00Z'}),v('x','main',9,{status:'expired'})]).length,0);
});

test('cotação do dia converte venda, gasto e orçamento',()=>{
 definirCotacoes([['2026-12-11',6],['2026-12-10',5]]);
 assert.equal(cotacao('2026-12-10'),5);assert.equal(cotacao('2026-12-13'),6);assert.equal(cotacao(),6);
 assert.equal(emReais({moeda:'USD',valor:10,data:'2026-12-10'}).valor,50);
 assert.equal(converterVendas([{moeda:'USD',valor:10,taxas:1,status:'paid',pago_em:'2026-12-11T15:00:00Z'}],'BRL')[0].taxas,6);
 assert.equal(converterGastos([{moeda:'BRL',valor:60,dia:'2026-12-11'}],'USD')[0].valor,10);
 definirCotacoes([]);assert.equal(fatorCambio('USD','BRL'),null);
});
import {definirCotacoes,cotacao,converterVendas,converterGastos} from './metricas.js?v=20261212c';
import {emReais} from './orcamento.js';

test('gasto de oferta sai do orçamento sozinho, somado por dia, sem contar o que veio antes',()=>{
 const g=(dia,valor,tipo='anuncio')=>({dia,valor,tipo,moeda:'USD',oferta_id:'o'});
 const movs=movsDeGastos([g('2026-12-11',10),g('2026-12-11',9.02),g('2026-12-12',5,'despesa'),g('2026-12-09',7),g('2026-12-12',0)],[{id:'o',titulo:'Bella'}],10);
 assert.deepEqual(movs.map(m=>[m.dados.descricao,m.dados.valor,m.dados.data]),[['Anúncios · Bella',20.92,'2026-12-11'],['Despesa · Bella',5,'2026-12-12']]);
 assert.equal(saldo(movs.map(m=>m.dados),'USD'),-25.92);
});

import {gastosComMeta} from './rastreamento.js';
// Situações do dia a dia: o caixa tem que bater com o que a Meta cobrou, aconteça o que acontecer com as ofertas.
const contas=[{dia:'2026-12-12',moeda:'USD',conta_id:'1',gasto:20}];
const linha=(anuncio_id,gasto)=>({dia:'2026-12-12',anuncio_id,gasto,moeda:'USD'});
const caixa=(metas,cartoes=[{id:'o',titulo:'Bella'}],manuais=[],imposto=0)=>movsDeGastos(gastosComMeta(manuais,metas),cartoes,imposto,contas).map(m=>m.dados);
const total=m=>Math.round(m.reduce((t,x)=>t+x.valor,0)*100)/100;
test('tudo vinculado: uma linha da oferta, nada sobrando',()=>{
 const m=caixa({o:{linhas:[linha('a',20)]}});
 assert.equal(total(m),20);assert.equal(m.length,1);
});
test('campanha sem o código, renomeada ou nova: o gasto entra como fora das ofertas',()=>{
 const m=caixa({o:{linhas:[linha('a',12)]}});
 assert.equal(total(m),20);assert.equal(m[1].auto,'Meta');assert.equal(m[1].valor,8);
});
test('cartão apagado, campanha excluída ou oferta sem relatório: o dinheiro continua descontado',()=>{
 assert.equal(total(caixa({},[])),20);
 assert.equal(total(caixa({o:{linhas:[linha('a',20)]}},[])),20);
});
test('mesma campanha ligada a duas ofertas conta uma vez',()=>{
 assert.equal(total(caixa({o:{linhas:[linha('a',20)]},p:{linhas:[linha('a',20)]}})),20);
});
test('gasto lançado à mão na oferta não soma em cima do que a Meta já cobrou',()=>{
 assert.equal(total(caixa({},[{id:'o',titulo:'Bella'}],[{oferta_id:'o',dia:'2026-12-12',tipo:'anuncio',valor:5,moeda:'USD'}])),20);
});
test('imposto da Meta vale também para o que está fora das ofertas',()=>{
 assert.equal(total(caixa({o:{linhas:[linha('a',10)]}},undefined,[],10)),22);
});
test('centavos de arredondamento da Meta não viram lançamento',()=>{
 assert.equal(caixa({o:{linhas:[linha('a',19.98)]}}).length,1);
});
test('venda reembolsada depois de um reenvio antigo de "pago" continua com um só desfecho',()=>{
 const m=movsDeVendas([{pedido_id:'x',status:'refunded',valor:16,taxas:6,moeda:'BRL',pago_em:'2026-12-12T12:00:00Z',status_evento_em:'2026-12-20T12:00:00Z'}]);
 assert.equal(saldo(m.map(x=>x.dados),'BRL'),0);
});

