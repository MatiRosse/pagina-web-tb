import {localizedData,translate} from '../data/tramites-locales.mjs';
import {usd,validateUSD,updateUSD,closing} from './tramites-usd.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderNavbar, syncNavbar} from './navbar-template.mjs';
import {updateIPCSnapshot, priceSnapshot, IPC_URL} from './tramites-pricing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshotPath = path.join(root,'data/tramites-ipc.json');
const previous = JSON.parse(fs.readFileSync(snapshotPath,'utf8'));
const {observations, verifiedAt} = process.argv.includes('--update')
  ? await updateIPCSnapshot(previous, {usePublished: process.argv.includes('--published')})
  : previous;
const ars = priceSnapshot(observations);
const usdPath = path.join(root,'servicios/tramites-documentos/usd.json');
const previousUSD = JSON.parse(fs.readFileSync(usdPath,'utf8'));
const quote = process.argv.includes('--update')
  ? await updateUSD(previousUSD,{usePublished:process.argv.includes('--published')})
  : validateUSD(previousUSD);
const languages = {es:'es-AR',en:'en',pt:'pt-BR'};
const base = 'servicios/tramites-documentos/';
const route = lang => base+(lang==='es'?'':lang+'/');
const absolute = lang => 'https://tbabogados.com.ar/'+route(lang);
const alternate = [...Object.entries(languages),['es','x-default']].map(([l,locale]) =>
  `<link rel="alternate" hreflang="${locale}" href="${absolute(l)}">`).join('\n');
const availability = JSON.parse(fs.readFileSync(path.join(root,'data/tramites-disponibilidad.json'),'utf8'));
function render(lang) {
const es = lang==='es', en = lang==='en';
const t = text=>translate(lang,text);
const locale = languages[lang];
const page = route(lang)+'index.html';
const prefix = es?'../../':'../../../';
const currency = es?'ARS':'USD';
const data = localizedData(ars,lang,amount=>es?amount:usd(amount,quote.buy));
const modifiedAt = ['2026-12-16',verifiedAt, availability.reviewedAt,es?'':quote.date].sort().at(-1);
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const numbers = new Intl.NumberFormat(locale,{minimumFractionDigits:es?0:2,maximumFractionDigits:es?0:2});
const money = value => (es?'$ ':'USD ')+numbers.format(value);
const url = absolute(lang);
const rate = quote.buy.toLocaleString(locale,{maximumFractionDigits:6});
const rateInfo = es?'':` <a href="${closing}">${en?'BCRA buying rate':'Câmbio de compra do BCRA'}</a> · 1 USD = ${rate} ARS · ${quote.date}`;
const title = es?'Trámites de documentos, partidas y apostillas | TB Abogados':en?'Argentine Certificates and Apostilles | TB Abogados':'Certidões e Apostilas na Argentina | TB Abogados';
const description = es?'Partidas, apostillas e informes de dominio en toda Argentina. Buscá tu trámite, compará precios y consultá por WhatsApp con TB Abogados.':en?'Request Argentine birth, marriage and death certificates, Hague apostilles and property reports from abroad. Compare prices in USD and contact TB Abogados.':'Solicite certidões de nascimento, casamento e óbito, apostilas da Haia e relatórios de imóveis na Argentina. Confira preços em USD e fale com o TB Abogados.';
const whatsapp = text => 'https://wa.me/5491127804770?text='+encodeURIComponent(text);
const inquiry = t('Hola, quiero consultar por un trámite de documentos.');
const contact = whatsapp(inquiry);
const chat = {
  es: {hello:'¡Hola!', question:'¿Qué documento necesitás?', close:'Cerrar chat', input:'Escribí tu mensaje acá...'},
  en: {hello:'Hello!', question:'Which document do you need?', close:'Close chat', input:'Type your message here...'},
  pt: {hello:'Olá!', question:'De qual documento você precisa?', close:'Fechar conversa', input:'Escreva sua mensagem aqui...'}
}[lang];
// Inline the shared icon paths so they also render when opened through file://.
const iconSprite = fs.readFileSync(path.join(root,'assets/img/navbar-icons.svg'),'utf8');
const icon = name => {
  const symbol = iconSprite.match(new RegExp(`<symbol id="${name}"[^>]*>([\\s\\S]*?)</symbol>`));
  if (!symbol) throw new Error(`No se encontró el ícono ${name}`);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol[1]}</svg>`;
};
const waIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.9 7.3L3 20l1.2-4.6A8.5 8.5 0 1 1 20.5 11.5Z"/><path d="M8 7.5c0 4 4.5 8.5 8.5 8.5l.5-2.5-3-1-1 1a10 10 0 0 1-3-3l1-1-1-3Z"/></svg>';
const categoryOrder = ['partidas','apostillas','inmuebles','catastro','escrituras','automotor','judiciales','personas'];
const popular = ['nacimiento-caba','nacimiento-pba','apostilla','dominio-inmueble-caba','dominio-inmueble-pba','matrimonio-caba','defuncion-caba','automotor-dominio'];
const services = [...data.services].sort((a,b) => {
  const aRank = popular.includes(a.id)?popular.indexOf(a.id):100+categoryOrder.indexOf(a.category);
  const bRank = popular.includes(b.id)?popular.indexOf(b.id):100+categoryOrder.indexOf(b.category);
  return aRank-bRank;
});
function card(service) {
  const jurisdiction=data.jurisdictions[service.jurisdiction];
  const cheapest=service.options.filter(o=>!o.searchOnly).sort((a,b)=>a.price-b.price)[0];
  const hasSeparateSearch=service.options.some(o=>o.searchOnly);
  const price=cheapest?`<span class="doc-price-label">${t(hasSeparateSearch?'Solicitud de partida':service.options.length>1?'Desde':'Precio base')}</span><strong>${es?money(cheapest.price):numbers.format(cheapest.price)}</strong><span class="doc-price-currency">${currency}</span><span class="doc-time">${esc(cheapest.time)} · ${esc(cheapest.label.toLowerCase())}</span>${hasSeparateSearch?`<span class="doc-time">${t('Búsqueda sin datos: servicio separado')}</span>`:''}`:`<strong class="doc-quote">${t('A cotizar')}</strong><span class="doc-time">${t('Presupuesto según tu documentación')}</span>`;
  const options=service.options.map(o=>`<div class="doc-option"><span>${esc(o.label)}</span><strong>${money(o.price)}</strong><small>${esc(o.time)}${o.note?' · '+esc(o.note):''}</small></div>`).join('');
  const extras=service.extras.length?`<p class="doc-extras-heading">${t('Adicionales y condiciones')}</p><ul class="doc-extras">${service.extras.map(e=>`<li>${esc(e.label)}${e.price===undefined?e.percent?' · '+esc(e.percent.toLocaleString(locale))+'%':'':(es?': ':' · ')+money(e.price)}</li>`).join('')}</ul>`:'';
  const details=(options||extras)?`<details class="doc-options"><summary>${t(service.options.length>1?'Ver modalidades y detalles':'Ver plazo y detalles')}</summary>${options}${extras}</details>`:'';
  const message=en?`Hello, I’d like to ask about ${service.title} (${jurisdiction}). Could you confirm the requirements, available options and total price?`
    :es?`Hola, quiero consultar por ${service.title} (${jurisdiction}). ¿Me confirman requisitos, modalidad y presupuesto final?`
    :`Olá, gostaria de consultar sobre ${service.title} (${jurisdiction}). Poderiam confirmar os requisitos, as opções e o orçamento final?`;
  return `<article class="doc-card" id="${service.id}" data-tramite data-category="${service.category}" data-jurisdiction="${service.jurisdiction}" data-title="${esc(service.title)}" data-price="${cheapest?.price??999999999}" data-search="${esc([service.title,service.description,service.keywords,data.categories[service.category],jurisdiction].join(' '))}">
<div class="doc-card-meta"><span>${esc(data.categories[service.category])}</span><span class="doc-jurisdiction">${esc(jurisdiction)}</span></div>
<h3 tabindex="-1">${esc(service.title)}</h3><p class="doc-card-description">${esc(service.description)}</p><div class="doc-price">${price}</div>${details}
<a class="doc-btn" href="${esc(whatsapp(message))}" target="_blank" rel="noopener noreferrer" aria-label="${t('Consultar este trámite')} · ${esc(service.title)} · ${esc(jurisdiction)} · WhatsApp">${t('Consultar este trámite')} ${waIcon}</a>
</article>`;
}
const catalog = {
  '@type':'OfferCatalog','@id':url+'#catalogo','name':t('Trámites de documentos y precios'),'itemListElement':services.map(service=>({
    '@type':'Service','@id':url+'#'+service.id,name:service.title+' · '+data.jurisdictions[service.jurisdiction],url:url+'#'+service.id,
    description:service.description,serviceType:data.categories[service.category],provider:{'@id':'https://tbabogados.com.ar/#organization'},
    areaServed:{'@type':service.jurisdiction==='nacional'?'Country':'AdministrativeArea',name:service.jurisdiction==='nacional'?'Argentina':data.jurisdictions[service.jurisdiction]},
    ...(service.options.length?{offers:service.options.map(option=>({'@type':'Offer',name:option.label,price:option.price,priceCurrency:currency,url:url+'#'+service.id,description:en?`Estimated price. ${option.time}. ${option.note || ''} Additional fees may apply.`:!es?`Preço estimado. ${option.time}. ${option.note || ''} Podem ser cobrados adicionais.`:`Precio base orientativo. ${option.time}${option.note?'. '+option.note:''}. Adicionales según la ficha y presupuesto final antes de iniciar.`,seller:{'@id':'https://tbabogados.com.ar/#organization'}}))}:{})
  }))
};
const schema={'@context':'https://schema.org','@graph':[
  {'@type':'LegalService','@id':'https://tbabogados.com.ar/#organization',name:'TB Abogados',url:'https://tbabogados.com.ar/',telephone:'+5491127804770',image:'https://tbabogados.com.ar/assets/img/socios-abogados-og.jpg',address:{'@type':'PostalAddress',streetAddress:'Paraná 439',addressLocality:'Ciudad Autónoma de Buenos Aires',postalCode:'C1017',addressCountry:'AR'}},
  {'@type':'WebPage','@id':url+'#webpage',url,name:title,description,inLanguage:locale,dateModified:modifiedAt,mainEntity:{'@id':url+'#service'}},
  {'@type':'Service','@id':url+'#service',name:t('Gestión de trámites de documentos'),url,provider:{'@id':'https://tbabogados.com.ar/#organization'},areaServed:{'@type':'Country',name:'Argentina'},hasOfferCatalog:{'@id':url+'#catalogo'}},
  catalog
]};
// Both service pages share the same depth, so their footer links match.
const footerSource=fs.readFileSync(path.join(root,es?'servicios/traducciones-publicas/index.html':en?'servicios/traducciones-publicas/en/index.html':'servicios/marcas/pt/index.html'),'utf8');
const footerMatch=footerSource.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/);
if (!footerMatch) throw new Error('No se encontró el pie de página compartido');
const sharedFooter=footerMatch[0].replace('<footer class="','<footer class="doc-site-footer ').replace('href="../../../">Início','href="../../../pt/">Início');
let html=`<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="${url}">
${alternate}
<meta property="og:type" content="website"><meta property="og:locale" content="${en?'en_US':locale.replace('-','_')}"><meta property="og:site_name" content="TB Abogados">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}">
<meta property="og:image" content="https://tbabogados.com.ar/assets/img/socios-abogados-og.jpg"><meta property="og:image:alt" content="${t('Equipo de TB Abogados')}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="https://tbabogados.com.ar/assets/img/socios-abogados-og.jpg">
<link rel="icon" href="${prefix}assets/img/logotb.ico"><link rel="preload" href="${prefix}assets/fonts/marcas/inter.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${prefix}assets/fonts/marcas/playfair.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${prefix}css/tailwind-compiled.css"><link rel="stylesheet" href="${prefix}css/tramites-documentos.css?v=20261216-wa">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>
<script>window.dataLayer=window.dataLayer||[];window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});(()=>{let loaded=false;function load(){if(loaded)return;loaded=true;let s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id=GTM-PWWC3D8D';document.head.append(s)}['pointerdown','touchstart','keydown','scroll'].forEach(e=>window.addEventListener(e,load,{once:true,passive:true}));setTimeout(load,12000)})();</script>
</head>
<body>
<a class="doc-skip" href="#contenido">${t('Ir al contenido')}</a>
${renderNavbar(page,lang)}
<main id="contenido" class="doc-main">
<div class="doc-wrap">
<header class="doc-hero"><p class="doc-eyebrow">${t('Gestión documental · TB Abogados')}</p><h1>${t('Trámites de documentos')}</h1><p class="doc-lead">${t('Partidas, apostillas, informes y más. Encontrá el trámite que necesitás y conocé su precio.')}</p><div class="doc-actions"><a class="doc-btn doc-btn-gold" href="#catalogo">${t('Buscar mi trámite')} ${icon('document')}</a><a class="doc-btn doc-btn-outline" href="${contact}" target="_blank" rel="noopener noreferrer">${t('Consultar por WhatsApp')} ${waIcon}</a></div><div class="doc-trust"><span>${t('Toda Argentina')}</span><span>${t('Precios por modalidad')}</span><span>${t('Consulta desde donde estés')}</span></div></header>
<div class="doc-shortcuts"><a class="doc-shortcut" href="#catalogo" data-shortcut="partidas"><span class="doc-symbol">${icon('document')}</span><div><h2>${t('Necesito una partida')}</h2><p>${t('Nacimiento, matrimonio o defunción')}</p></div><span class="doc-arrow" aria-hidden="true">↗</span></a><a class="doc-shortcut" href="#catalogo" data-shortcut="apostillas"><span class="doc-symbol">${icon('scales')}</span><div><h2>${t('Un documento para el exterior')}</h2><p>${t('Apostillas y legalizaciones')}</p></div><span class="doc-arrow" aria-hidden="true">↗</span></a><a class="doc-shortcut" href="#catalogo" data-shortcut="inmuebles"><span class="doc-symbol">${icon('building')}</span><div><h2>${t('Información de un inmueble')}</h2><p>${t('Dominio, inhibición y titularidad')}</p></div><span class="doc-arrow" aria-hidden="true">↗</span></a></div>
<section id="catalogo" aria-labelledby="catalogo-title"><div class="doc-catalog-heading"><div><p class="doc-eyebrow">${t('Encontrá lo que necesitás')}</p><h2 id="catalogo-title">${t('Trámites y precios')}</h2><p>${t('Elegí el documento y la jurisdicción donde se realiza el trámite.')}${rateInfo}</p></div></div>
<form id="tramites-filters" class="doc-filters" role="search" aria-label="${t('Buscar trámites de documentos')}" hidden><div class="doc-filter-row"><div class="doc-field"><label for="tramites-search">${t('¿Qué documento necesitás?')}</label><div class="doc-search-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input type="search" id="tramites-search" name="buscar" placeholder="${t('Ej.: nacimiento, apostilla, dominio…')}" autocomplete="off" aria-controls="tramites-grid"></div></div><div class="doc-field"><label for="tramites-jurisdiction">${t('Jurisdicción del trámite')}</label><select id="tramites-jurisdiction" name="jurisdiccion"><option value="">${t('Todas las jurisdicciones')}</option><option value="caba">${t('CABA')}</option><option value="pba">${t('Provincia de Buenos Aires')}</option><option value="nacional">${t('Nacional')}</option></select></div><div class="doc-field"><label for="tramites-sort">${t('Ordenar por')}</label><select id="tramites-sort" name="orden"><option value="relevancia">${t('Más consultados')}</option><option value="precio">${t('Menor precio base')}</option><option value="nombre">${t('Nombre: A a Z')}</option></select></div></div>
<fieldset class="doc-categories"><legend>${t('Filtrar por categoría')}</legend><button class="doc-category" type="button" data-category="todos" aria-pressed="true">${t('Todos')}</button>${categoryOrder.map(key=>`<button class="doc-category" type="button" data-category="${key}" aria-pressed="false">${esc(data.categories[key])}</button>`).join('')}</fieldset></form>
<noscript><p class="doc-noscript">${t('Podés recorrer el catálogo completo y consultar cualquier trámite por WhatsApp. Para utilizar el buscador, habilitá JavaScript en tu navegador.')}</p></noscript>
<div class="doc-results-line"><span id="tramites-count" role="status" aria-live="polite" aria-atomic="true">${services.length} ${t('trámites disponibles')}</span><button id="tramites-reset" class="doc-reset" type="button" hidden>${t('Limpiar filtros')}</button></div>
<div id="tramites-grid" class="doc-grid">${services.map(card).join('\n')}</div>
<div id="tramites-empty" class="doc-empty" hidden><h3>${t('No encontramos ese trámite')}</h3><p>${t('Probá con otra palabra o consultanos. Te ayudamos a identificar el documento.')}</p><a class="doc-btn doc-btn-gold" href="${contact}" target="_blank" rel="noopener noreferrer">${t('Consultar por WhatsApp')} ${waIcon}</a></div>
<div class="doc-more-wrap"><button id="tramites-more" class="doc-btn doc-btn-outline" type="button" hidden>${t('Ver más trámites')}</button></div>
<aside class="doc-pricing-note" aria-label="${t('Condiciones de los precios')}"><p><strong>${t('Precios en pesos argentinos (ARS).')}</strong> ${t('Son importes orientativos por modalidad. Revisá los detalles para conocer adicionales, búsquedas o gastos especiales. Antes de iniciar confirmamos el presupuesto final. Los plazos en días son hábiles, estimados y sujetos al organismo.')}${rateInfo}</p></aside>
</section>
<section class="doc-section" aria-labelledby="proceso-title"><p class="doc-eyebrow" style="text-align:center">${t('De la consulta al documento')}</p><h2 class="doc-section-title" id="proceso-title">${t('Lo resolvemos en tres pasos')}</h2><p class="doc-section-intro">${t('Una gestión clara desde el primer mensaje.')}</p><div class="doc-steps"><article class="doc-step"><span class="doc-step-number">${t('01 · ELEGÍ')}</span><h3>${t('Encontrá tu trámite')}</h3><p>${t('Buscá por nombre o categoría. Elegí la jurisdicción y revisá las modalidades y sus precios.')}</p></article><article class="doc-step"><span class="doc-step-number">${t('02 · CONSULTÁ')}</span><h3>${t('Confirmamos el alcance')}</h3><p>${t('Contanos qué necesitás. Revisamos los datos y te confirmamos requisitos, presupuesto y forma de entrega.')}</p></article><article class="doc-step"><span class="doc-step-number">${t('03 · DELEGÁ')}</span><h3>${t('Nos ocupamos de la gestión')}</h3><p>${t('Con la documentación y el presupuesto acordados, iniciamos el trámite y te acompañamos hasta su entrega.')}</p></article></div></section>
<section class="doc-section doc-contact" id="contacto-tramites" aria-labelledby="contacto-title"><div class="doc-contact-copy"><p class="doc-eyebrow">${t('Hablemos de tu trámite')}</p><h2 id="contacto-title">${t('¿No sabés qué documento pedir?')}</h2><p>${t('Contanos para qué lo necesitás y dónde vas a presentarlo. Te ayudamos a encontrar el trámite y a definir los próximos pasos.')}</p><div class="doc-actions"><a class="doc-btn doc-btn-gold" href="${contact}" target="_blank" rel="noopener noreferrer">${t('Escribir por WhatsApp')} ${waIcon}</a><a class="doc-btn doc-btn-outline" href="tel:+5491127804770">${t('Llamar al estudio')}</a></div></div><aside class="doc-contact-aside"><h3>${t('Un estudio que te acompaña')}</h3><p>TB Abogados<br>Paraná 439 · Zona Tribunales, Buenos Aires</p><p>${t('Consultas a distancia y atención presencial con coordinación previa.')}</p><a href="${prefix}nosotros/${es?"":lang+"/"}">${t('Conocé a nuestro equipo →')}</a></aside></section>
<a class="doc-translation-promo" href="${prefix}servicios/traducciones-publicas/${en?"en/":""}" aria-labelledby="translation-promo-title"><span class="doc-translation-icon">${icon('language')}</span><span class="doc-translation-copy"><span id="translation-promo-title" class="doc-translation-title">${t('¿Tu documento necesita traducción?')}</span><span class="doc-translation-description">${t('Conocé nuestras traducciones públicas inglés-español.')}</span></span><span class="doc-translation-action">${t('Ver traducciones')} <span aria-hidden="true">→</span></span></a>
</div></main>
${sharedFooter}
<div class="doc-mobile-contact"><a class="doc-btn doc-btn-gold" href="${contact}" target="_blank" rel="noopener noreferrer">${t('Consultar un trámite')} ${waIcon}</a></div>
<div id="wa-wrapper">
  <a id="whatsapp-icon" href="${contact}" target="_blank" rel="noopener noreferrer" aria-label="${t('Consultar por WhatsApp')}" aria-controls="whatsapp-widget" aria-expanded="false">
    <img src="${prefix}assets/img/WhatsApp.svg" alt="" width="30" height="30">
  </a>
  <section id="whatsapp-widget" style="display:none" aria-label="WhatsApp · TB Abogados"
           data-inquiry="${esc(inquiry)}" data-subject="${t('Gestión de trámites de documentos')}">
    <header>
      <img src="${prefix}assets/img/logo-tb-marcas-96.webp" alt="" width="40" height="40">
      <div><strong>TB Abogados</strong><small id="chat-profile-sub"></small></div>
      <button type="button" aria-label="${chat.close}" data-close-chat>×</button>
    </header>
    <div id="chat-box" aria-live="polite">
      <div id="msg1" style="display:none">${chat.hello} 👋</div>
      <div id="msg2" style="display:none">${chat.question}</div>
      <div id="typing" style="display:none" aria-hidden="true">•••</div>
    </div>
    <div>
      <input id="chat-input" type="text" placeholder="${chat.input}" aria-label="${chat.input}">
      <button id="send-button" type="button" aria-label="${t('Consultar por WhatsApp')}"><img src="${prefix}assets/img/WhatsApp.svg" alt="" width="22" height="22"></button>
    </div>
  </section>
</div>
<script src="${prefix}js/whatsapp-widget.js?v=20261216-wa" defer></script>
<script src="${prefix}js/tramites-documentos.js?v=20261216" defer></script>
</body></html>`;
return {target:path.join(root,page),html:syncNavbar(html,page)+'\n',url,modifiedAt};
}

const pages = Object.keys(languages).map(render);
const sitemapPath = path.join(root,'sitemap.xml');
let sitemap = fs.readFileSync(sitemapPath,'utf8');
for (const {url,modifiedAt} of pages) {
  const loc = '<loc>'+url+'</loc>';
  if (!sitemap.includes(loc)) throw new Error('Falta en el sitemap '+url);
  sitemap = sitemap.replace(new RegExp('('+loc.replaceAll('.', '\\.')+'\\s*<lastmod>)[^<]+'), (_,start)=>start+modifiedAt);
}
for (const {target,html} of pages) {
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,html);
}
fs.writeFileSync(path.join(root,'data/tramites-documentos.json'),JSON.stringify({...ars,verifiedAt},null,2)+'\n');
fs.writeFileSync(snapshotPath,JSON.stringify({source:IPC_URL,verifiedAt,observations},null,2)+'\n');
fs.writeFileSync(usdPath,JSON.stringify(quote,null,2)+'\n');
fs.writeFileSync(sitemapPath,sitemap);
console.log(`${ars.services.length} trámites · IPC ${ars.ipcMonth} · Compra USD ${quote.buy} (${quote.date})`);
