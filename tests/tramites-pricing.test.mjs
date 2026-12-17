import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchIPC,validateIPC,priceSnapshot,nextMonth,updateIPCSnapshot,IPC_URL} from '../scripts/tramites-pricing.mjs';
import base from '../data/tramites-documentos-base.mjs';
import fs from 'node:fs';

const availability=JSON.parse(fs.readFileSync(new URL('../data/tramites-disponibilidad.json',import.meta.url),'utf8'));
const available=base.services.filter(service=>!availability.excludedServiceIds.includes(service.id));

const payload = rows => ({status:200,results:[{idVariable:27,detalle:rows.map(([month,rate])=>({fecha:month+'-28',valor:rate}))}]});
const today=new Date('2026-12-07T12:00:00Z');
test('aplica el 20 % una vez y respeta los múltiplos exactos sin aplicar el IPC base',()=>{
  const data=priceSnapshot(validateIPC(payload([['2026-08',1.7]]),today));
  assert.equal(data.factor,1);
  assert.equal(data.rounding,500);
  assert.equal(data.services.find(s=>s.id==='nacimiento-caba').options[0].price,24000);
  assert.equal(base.services.find(s=>s.id==='nacimiento-caba').options[0].price,20000);
  assert.equal(data.services.find(s=>s.id==='dominio-inmueble-caba').options[0].price,28000);
});
test('compone variaciones mensuales una sola vez y redondea desde la tarifa original',()=>{
  const ipc=validateIPC(payload([['2026-10',3],['2026-08',1.7],['2026-09',2]]),today);
  const first=priceSnapshot(ipc),repeat=priceSnapshot(ipc);
  assert.equal(first.services.find(s=>s.id==='dominio-inmueble-caba').options[0].price,29000);
  assert.deepEqual(first,repeat);
  assert.equal(first.services.find(s=>s.id==='inscripcion-cautelar-caba').extras[0].percent,0.1);
  assert.equal(first.services.find(s=>s.id==='testimonio-particular-caba').extras[0].price,24000);
});
test('noviembre de 2026: todas las modalidades llevan el 20 %, los adicionales solo IPC y ambos redondean hacia arriba',()=>{
  const ipc=validateIPC(payload([['2026-08',1.7],['2026-09',1.9],['2026-10',2.2],['2026-11',1.5]]),today);
  const data=priceSnapshot(ipc);
  // Comprobación independiente con el IPC acumulado exacto, 1,05703927.
  const expected=(price, multiplier)=>Math.ceil(price*105703927*multiplier/500000000000)*500;
  for (const source of available) {
    const result=data.services.find(s=>s.id===source.id);
    assert.deepEqual(result.options,source.options.map(o=>({...o,price:expected(o.price,12)})),source.id);
    assert.deepEqual(result.extras,source.extras.map(e=>e.price===undefined?e:{...e,price:expected(e.price,10)}),source.id);
  }
  assert.equal(data.services.find(s=>s.id==='nacimiento-caba').options[0].price,25500);
  assert.deepEqual(data,priceSnapshot(ipc));
});

test('un importe apenas superior al múltiplo sube al siguiente escalón',()=>{
  const ipc=validateIPC(payload([['2026-08',1.7],['2026-09',0.001]]),today);
  assert.equal(priceSnapshot(ipc).services.find(s=>s.id==='nacimiento-caba').options[0].price,24500);
});

test('rechaza meses faltantes, repetidos y datos de otra variable',()=>{
  assert.throws(()=>validateIPC(payload([['2026-08',1.7],['2026-10',3]]),today),/salto/);
  assert.throws(()=>validateIPC(payload([['2026-08',1.7],['2026-08',2]]),today),/duplicado/);
  assert.throws(()=>validateIPC({status:200,results:[{idVariable:28,detalle:[]}]},today),/serie/);
  assert.throws(()=>validateIPC(payload([['2026-09',2]]),today),/base/);
});
test('rechaza IPC futuro, no numérico o de un mes sin cerrar',()=>{
  for(const rate of [NaN,Infinity,'2',null,-100,101]) assert.throws(()=>validateIPC(payload([['2026-08',rate]]),today),/inválida/);
  assert.throws(()=>validateIPC(payload([['2026-08',1.7],['2026-12',2]]),today),/futuro/);
  assert.throws(()=>validateIPC({status:500,results:[]},today),/inválida/);
});
test('maneja deflación y el cambio de año sin sustituir por inflación anual',()=>{
  assert.equal(nextMonth('2026-12'),'2027-01');
  const data=priceSnapshot(validateIPC(payload([['2026-08',1.7],['2026-09',-1]]),today));
  assert.equal(data.services.find(s=>s.id==='dominio-inmueble-caba').options[0].price,27500);
});
test('la búsqueda de actas en PBA queda separada de su solicitud y las cotizaciones no se convierten en cero',()=>{
  const acta=base.services.find(s=>s.id==='nacimiento-pba');
  assert.equal(acta.options.find(o=>o.label==='Solicitar acta').price,27000);
  assert.equal(acta.options.find(o=>o.label==='Servicio de búsqueda').price,20000);
  assert.match(acta.options[1].note,/por separado/);
  assert.deepEqual(base.services.find(s=>s.id==='declaratoria-pba').options,[]);
  assert.equal(new Set(base.services.map(s=>s.id)).size,base.services.length);
  for(const s of base.services){assert.ok(base.categories[s.category]);assert.ok(base.jurisdictions[s.jurisdiction]);for(const o of s.options)assert.ok(o.price>0);}
});
test('ante caída de la API reintenta y falla sin devolver tarifas ficticias',async()=>{
  let calls=0;
  await assert.rejects(fetchIPC(async()=>{calls++;throw new Error('offline');}),/offline/);
  assert.equal(calls,3);
});

const repoIPC = {
  source: IPC_URL,
  verifiedAt: '2026-10-26',
  observations: [{month: '2026-08', rate: 1.7}, {month: '2026-09', rate: 1.9}]
};
const publishedIPC = {
  ...repoIPC,
  verifiedAt: '2026-11-14',
  observations: [...repoIPC.observations, {month: '2026-10', rate: 2.2}]
};

test('el catálogo conserva el IPC publicado y su fecha cuando el BCRA devuelve HTTP 500', async () => {
  let attempts = 0;
  const fetcher = async url => {
    if (url.startsWith(IPC_URL)) {
      attempts++;
      return new Response(null, {status: 500});
    }
    return Response.json(publishedIPC);
  };
  const snapshot = await updateIPCSnapshot(repoIPC, {usePublished: true, fetcher, now: today});
  assert.equal(attempts, 3);
  assert.deepEqual(snapshot, publishedIPC);
  assert.equal(priceSnapshot(snapshot.observations).ipcMonth, '2026-10');
});

test('el catálogo usa la copia del repositorio si ambas consultas externas fallan', async () => {
  const fetcher = async () => new Response(null, {status: 503});
  assert.deepEqual(await updateIPCSnapshot(repoIPC, {usePublished: true, fetcher, now: today}), repoIPC);
  await assert.rejects(updateIPCSnapshot(repoIPC, {fetcher, now: today}), /BCRA HTTP 503/);
});

test('el catálogo descarta una serie anterior y adopta el siguiente mes válido del BCRA', async () => {
  const shorter = repoIPC.observations.map(({month, rate}) => [month, rate]);
  const latest = [...shorter, ['2026-10', 2.2], ['2026-11', 2.5]];
  const fetcher = rows => async url => Response.json(url.startsWith(IPC_URL) ? payload(rows) : publishedIPC);
  assert.deepEqual(await updateIPCSnapshot(repoIPC, {usePublished: true, fetcher: fetcher(shorter), now: today}), publishedIPC);
  const updated = await updateIPCSnapshot(repoIPC, {usePublished: true, fetcher: fetcher(latest), now: today});
  assert.deepEqual(updated.observations.map(({month, rate}) => [month, rate]), latest);
  assert.equal(updated.verifiedAt, '2026-12-07');
});

test('el HTML indexable mantiene las tres jurisdicciones y los precios del Schema coinciden con el catálogo',()=>{
  const html=fs.readFileSync(new URL('../servicios/tramites-documentos/index.html',import.meta.url),'utf8');
  const select=html.match(/<select id="tramites-jurisdiction"[^>]*>(.*?)<\/select>/s)[1];
  for(const jurisdiction of ['caba','pba','nacional']) assert.match(select,new RegExp(`<option value="${jurisdiction}">`));
  assert.equal((html.match(/<article class="doc-card"/g)||[]).length,available.length);
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  const data=JSON.parse(fs.readFileSync(new URL('../data/tramites-documentos.json',import.meta.url),'utf8'));
  const snapshot=JSON.parse(fs.readFileSync(new URL('../data/tramites-ipc.json',import.meta.url),'utf8'));
  assert.deepEqual(data,{...priceSnapshot(snapshot.observations),verifiedAt:snapshot.verifiedAt});
  const catalog=schema['@graph'].find(item=>item['@type']==='OfferCatalog');
  assert.equal(catalog.itemListElement.length,data.services.length);
  for(const item of catalog.itemListElement){
    const service=data.services.find(s=>item['@id'].endsWith('#'+s.id));
    assert.deepEqual((item.offers||[]).map(o=>o.price),service.options.map(o=>o.price));
    assert.ok(html.includes(`id="${service.id}"`));
  }
});

test('los trámites descartados no reaparecen en el catálogo, el JSON ni el Schema al actualizar el IPC',()=>{
  const html=fs.readFileSync(new URL('../servicios/tramites-documentos/index.html',import.meta.url),'utf8');
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  const catalog=schema['@graph'].find(item=>item['@type']==='OfferCatalog');
  const data=JSON.parse(fs.readFileSync(new URL('../data/tramites-documentos.json',import.meta.url),'utf8'));
  const updated=priceSnapshot(validateIPC(payload([['2026-08',1.7],['2026-09',2]]),today));
  assert.equal(availability.excludedServiceIds.length,23);
  assert.equal(available.length,57);
  assert.deepEqual(new Set(data.services.map(s=>s.id)),new Set(available.map(s=>s.id)));
  for (const id of availability.excludedServiceIds) {
    assert.ok(!html.includes(`id="${id}"`),id);
    assert.ok(!catalog.itemListElement.some(item=>item['@id'].endsWith('#'+id)),id);
    assert.ok(!updated.services.some(service=>service.id===id),id);
  }
  for (const id of availability.pendingServiceIds) assert.ok(data.services.some(service=>service.id===id),id);
});

test('cada consulta abre el WhatsApp vigente con el trámite y la jurisdicción correctos',()=>{
  const html=fs.readFileSync(new URL('../servicios/tramites-documentos/index.html',import.meta.url),'utf8');
  const cards=[...html.matchAll(/<article class="doc-card" id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length,available.length);
  for (const [,id,card] of cards) {
    const service=available.find(service=>service.id===id);
    const link=card.match(/<a class="doc-btn" href="([^"]+)"/);
    assert.ok(link,id);
    const destination=new URL(link[1]);
    assert.equal(destination.origin,'https://wa.me',id);
    assert.equal(destination.pathname,'/5491127804770',id);
    const context=`${service.title} (${base.jurisdictions[service.jurisdiction]})`;
    assert.ok(destination.searchParams.get('text')?.includes(context),id);
  }
});

import {usd,closing,fromAPI,fromTable,updateUSD,validateUSD} from '../scripts/tramites-usd.mjs';

test('se usa exclusivamente el comprador minorista B 9791, sin sustituirlo por el vendedor',async()=>{
  const sale={idVariable:4,descripcion:'Tipo de Cambio Minorista ($ por USD) Comunicación B 9791 - Promedio vendedor',periodicidad:'D'};
  const bid={...sale,idVariable:99,descripcion:sale.descripcion.replace('vendedor','comprador')};
  const rows=results=>Response.json({results});
  await assert.rejects(fromAPI(async()=>rows([sale])),/inequívoca/);
  const rate=await fromAPI(async url=>url.includes('/99?')?rows([{idVariable:99,detalle:[{fecha:'2026-12-15',valor:1599.644}]}]):rows([sale,bid]));
  assert.equal(rate.buy,1599.644);
  const html='<h1>Dólar estadounidense</h1><table><tr><th>Fecha</th><th>Comprador</th><th>Vendedor</th></tr><tr><td>15-12-2026</td><td>1.599,644</td><td>1.653,984</td></tr></table>';
  const backup=fromTable(html);
  assert.deepEqual(backup,{date:'2026-12-15',buy:1599.644,source:closing});
  assert.throws(()=>fromTable(html.replace('Comprador','Vendedor')));
  const now=new Date('2026-12-16T15:00:00Z');
  assert.throws(()=>validateUSD({...backup,buy:0},now));
  assert.throws(()=>validateUSD({...backup,date:'2026-12-17'},now));
  const last={...backup,buy:1600,date:'2026-12-16'};
  const saved=await updateUSD(backup,{now,usePublished:true,fetcher:async url=>url.includes('tbabogados')?Response.json(last):rows([sale]),table:async()=>html});
  assert.deepEqual(saved,last);
});

test('USD suma el 20 % a las modalidades, redondea al entero superior y conserva enteros exactos',()=>{
  assert.equal(usd(25500,1593.676),20);
  assert.equal(usd(47000,1593.676),36);
  assert.equal(usd(36000,1593.676),28);
  assert.equal(usd(34500,1593.676),26);
  assert.equal(usd(25000,1500),20);
  assert.equal(usd(25000,1499.999),21);
  assert.equal(usd(25000,1500,{extra:true}),17);
});

test('EN y PT publican el mismo catálogo en USD a partir de los precios finales argentinos',()=>{
  const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const dir='servicios/tramites-documentos/';
  const {buy,date}=JSON.parse(read(dir+'usd.json'));
  const {services}=JSON.parse(read('data/tramites-documentos.json'));
  for (const lang of ['en','pt']) {
    const html=read(dir+lang+'/index.html');
    const url='https://tbabogados.com.ar/'+dir+lang+'/';
    assert.ok(read('sitemap.xml').includes('<loc>'+url+'</loc>'));
    assert.ok(html.includes('rel="canonical" href="'+url+'"'));
    assert.equal(html.match(/rel="alternate" hreflang=/g).length,4);
    assert.ok(html.includes(date));
    const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const catalog=schema['@graph'].find(item=>item['@type']==='OfferCatalog').itemListElement;
    assert.equal(catalog.length,57);
    for (const s of services) {
      const item=catalog.find(i=>i.url===url+'#'+s.id);
      const card=html.split('<article class="doc-card" id="'+s.id+'"')[1].split('</article>')[0];
      const convert=p=>Math.ceil(p*1.2/buy);
      assert.deepEqual((item.offers||[]).map(o=>[o.priceCurrency,o.price]),s.options.map(o=>['USD',convert(o.price)]));
      const prices=[...s.options.map(o=>convert(o.price)),
        ...s.extras.filter(e=>e.price!==undefined).map(e=>Math.ceil(e.price/buy))];
      assert.deepEqual([...card.matchAll(/USD ([0-9.,]+)/g)].map(m=>m[1]),prices.map(p=>p.toLocaleString(lang)),s.id);
      assert.doesNotMatch(card,/<strong>\d+[.,]\d{2}<\/strong><span class="doc-price-currency">USD/);
      const main=s.options.filter(o=>o.label!=='Servicio de búsqueda').map(o=>convert(o.price));
      assert.ok(card.includes('data-price="'+(main.length?Math.min(...main):999999999)+'"'));
      assert.ok(new URL(card.match(/href="(https:\/\/wa\.me[^"]+)"/)[1]).searchParams.get('text').startsWith(lang==='en'?'Hello,':'Olá,'));
    }
  }
});

test('las tres versiones ofrecen un chat flotante con acceso directo en el idioma de la página',()=>{
  for (const [suffix,greeting] of [['','Hola,'],['en/','Hello,'],['pt/','Olá,']]) {
    const html=fs.readFileSync(new URL('../servicios/tramites-documentos/'+suffix+'index.html',import.meta.url),'utf8');
    for (const id of ['whatsapp-icon','whatsapp-widget','chat-box','chat-input','send-button','msg1','msg2','typing']) {
      assert.equal(html.split('id="'+id+'"').length,2,suffix+id);
    }
    const home=fs.readFileSync(new URL('../'+suffix+'index.html',import.meta.url),'utf8');
    for (const id of ['wa-wrapper','whatsapp-widget','chat-profile-img','chat-profile-name','chat-box','msg1','msg2','typing','send-button','whatsapp-icon']) {
      const pattern=new RegExp('id="'+id+'"[^>]*?\\bstyle="([^"]+)"');
      assert.equal(html.match(pattern)[1],home.match(pattern)[1],suffix+id);
    }
    assert.ok(html.includes(home.match(/@keyframes blink\s*\{[^<]+/)[0].trim()));
    assert.ok(!html.includes('onclick="abrirWidget()"'));
    const link=new URL(html.match(/id="whatsapp-icon" href="([^"]+)"/)[1]);
    assert.equal(link.origin+link.pathname,'https://wa.me/5491127804770');
    const message=link.searchParams.get('text');
    assert.ok(message.startsWith(greeting));
    assert.ok(html.includes('data-inquiry="'+message+'"'));
    assert.ok(html.includes('data-close-chat'));
    const prefix=suffix?'../../../':'../../';
    assert.ok(html.includes('src="'+prefix+'js/whatsapp-widget.js'));
    assert.ok(html.includes('src="'+prefix+'assets/img/WhatsApp.svg"'));
  }
});
