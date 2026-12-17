import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const api = 'https://api.bcra.gob.ar/estadisticas/v4.0/Monetarias';
const published = 'https://tbabogados.com.ar/servicios/tramites-documentos/usd.json';
export const closing = 'https://www.bcra.gob.ar/cierre-de-cotizaciones-resultado/?category=2';

export function validateUSD({source, date, buy}, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(now);
  if (!(source === closing || new RegExp('^'+api.replaceAll('.', '\\.')+'/[0-9]+$').test(source)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0,10) !== date ||
      date > today || !Number.isFinite(buy) || buy <= 0) throw new Error('Cotización compradora inválida');
  return {source, date, buy};
}

// Partir siempre del precio final en pesos. El recargo internacional solo
// corresponde a modalidades, y se redondea una sola vez, en dólares.
export function usd(ars, buy, {extra = false} = {}) {
  const percent = extra ? 100 : 120;
  const dollars = (ars * percent) / (100 * buy);
  return Math.ceil(dollars - Number.EPSILON * dollars);
}

async function json(url, fetcher) {
  const response = await fetcher(url, {signal:AbortSignal.timeout(16000), headers:{'Accept-Language':'es-AR'}, cache:'no-store'});
  if (!response.ok) throw new Error('HTTP '+response.status);
  return response.json();
}

export async function fromAPI(fetcher) {
  const {results} = await json(api+'?periodicidad=D&limit=1000', fetcher);
  const matches = results.filter(({descripcion:d,periodicidad}) =>
    periodicidad === 'D' && /tipo de cambio/i.test(d) && /minorista/i.test(d) &&
    /comprador/i.test(d) && /USD/i.test(d) && /9791/.test(d) && !/vendedor|variaci[oó]n|%/i.test(d));
  if (matches.length !== 1 || !Number.isInteger(matches[0].idVariable)) throw new Error('Sin serie inequívoca de compra minorista USD B 9791');
  const id = matches[0].idVariable;
  const source = api+'/'+id;
  const series = (await json(source+'?limit=1', fetcher)).results.find(r => r.idVariable === id);
  const {fecha:date,valor:buy} = series.detalle[0];
  return {source, date, buy};
}

// La página oficial carga la tabla por JavaScript. Usar el Chrome instalado en ubuntu-latest.
async function closingTable() {
  const {stdout} = await promisify(execFile)('google-chrome', [
    '--headless','--disable-gpu','--no-first-run','--virtual-time-budget=25000','--dump-dom',closing
  ], {timeout:50000,maxBuffer:12*1024*1024});
  return stdout;
}

export function fromTable(html) {
  const plain = s => s.replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim();
  if (!/d[oó]lar estadounidense/i.test(plain(html))) throw new Error('Falta moneda USD');
  for (const [table] of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([,row]) =>
      [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([,cell])=>plain(cell)));
    const [header,...values] = rows;
    if (!/^Fecha\|Comprador\|Vendedor$/i.test(header?.join('|'))) continue;
    const number = s => /^\d{1,3}(?:\.\d{3})*,\d{2,6}$|^\d+,\d{2,6}$/.test(s) ? Number(s.replaceAll('.','').replace(',','.')) : NaN;
    const quotes = values.map(([day,bid,ask]) => {
      const date = day.split(/[-/]/).reverse().join('-');
      const buy = number(bid);
      if (!(buy > 0 && buy <= number(ask))) throw new Error('Columnas de cambio inválidas');
      return {source:closing,date,buy};
    });
    return quotes.sort((a,b)=>b.date.localeCompare(a.date))[0];
  }
  throw new Error('No se encontró la tabla de compra del BCRA');
}

export async function updateUSD(previous,{usePublished=false,fetcher=fetch,table=closingTable,now=new Date()}={}) {
  let best = validateUSD(previous,now);
  if (usePublished) {
    try {
      const saved = validateUSD(await json(published,fetcher),now);
      if (saved.date >= best.date) best=saved;
    } catch (e) { console.warn('Sin copia USD publicada:',e.message); }
  }
  for (const read of [()=>fromAPI(fetcher),async()=>fromTable(await table())]) {
    try {
      const quote = validateUSD(await read(),now);
      if (quote.date < best.date) throw new Error('Cotización anterior a la guardada');
      console.log('Compra USD BCRA',quote);
      return quote;
    } catch (e) { console.warn('Consulta USD BCRA:',e.message.slice(0,240)); }
  }
  if (!usePublished) throw new Error('No se pudo actualizar la compra USD del BCRA');
  console.warn('Se conserva la compra USD del '+best.date);
  return best;
}
