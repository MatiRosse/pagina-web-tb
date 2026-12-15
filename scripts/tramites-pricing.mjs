import base from '../data/tramites-documentos-base.mjs';
import fs from 'node:fs';

// Keep the commercial selection independent from the original tariff reference.
const availability = JSON.parse(fs.readFileSync(new URL('../data/tramites-disponibilidad.json', import.meta.url), 'utf8'));
const excluded = new Set(availability.excludedServiceIds);
const knownIds = new Set(base.services.map(service => service.id));
for (const id of [...excluded, ...availability.pendingServiceIds]) {
  if (!knownIds.has(id)) throw new Error(`Trámite desconocido en la selección: ${id}`);
}
// A blank decision preserves the existing listing until the user decides.
const services = base.services.filter(service => !excluded.has(service.id));
// Aumento único de las modalidades sobre la referencia original, sin adicionales.
const baseIncreasePercent = 20;

export const IPC_URL = 'https://api.bcra.gob.ar/estadisticas/v4.0/Monetarias/27';
const publishedIPCUrl = 'https://tbabogados.com.ar/data/tramites-ipc.json';
export function nextMonth(month) {
  const [year, value] = month.split('-').map(Number);
  return `${year + (value === 12 ? 1 : 0)}-${String(value === 12 ? 1 : value + 1).padStart(2, '0')}`;
}
export function validateIPC(payload, now = new Date()) {
  if (![0, 200].includes(payload?.status) || !Array.isArray(payload.results)) throw new Error('Respuesta IPC inválida');
  const series = payload.results.find(row => row.idVariable === 27);
  if (!series || !Array.isArray(series.detalle) || !series.detalle.length) throw new Error('Falta la serie de inflación mensual 27');
  const currentMonth = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit'}).format(now);
  const months = new Map();
  for (const row of series.detalle) {
    if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(row.fecha) || !Number.isFinite(row.valor) || row.valor <= -100 || row.valor > 100) throw new Error('Observación IPC inválida');
    const month = row.fecha.slice(0,7);
    if (month >= currentMonth) throw new Error('El IPC contiene un período futuro o no cerrado');
    if (month < base.baseMonth) continue;
    if (months.has(month)) throw new Error(`IPC duplicado: ${month}`);
    months.set(month, {month, rate:row.valor});
  }
  const rows = [...months.values()].sort((a,b) => a.month.localeCompare(b.month));
  if (rows[0]?.month !== base.baseMonth) throw new Error('Falta el período base del IPC');
  for (let i=1;i<rows.length;i++) if (rows[i].month !== nextMonth(rows[i-1].month)) throw new Error('Hay un salto en la serie mensual del IPC');
  return rows;
}
export function priceSnapshot(ipc) {
  if (!Array.isArray(ipc) || ipc[0]?.month !== base.baseMonth) throw new Error('Base IPC inválida');
  let factor = 1;
  for (let i=0;i<ipc.length;i++) {
    if (!Number.isFinite(ipc[i].rate) || ipc[i].rate <= -100 || ipc[i].rate > 100 || (i>0 && ipc[i].month !== nextMonth(ipc[i-1].month))) throw new Error('IPC incompleto o inválido');
    if (i>0) factor *= 1 + ipc[i].rate/100;
  }
  function amount(price, increasePercent = 0) {
    const units = price * (100 + increasePercent) * factor / (100 * base.rounding);
    // Un múltiplo exacto no debe subir otro escalón por error de coma flotante.
    const tolerance = Number.EPSILON * units * (ipc.length + 2);
    return Math.ceil(units - tolerance) * base.rounding;
  }
  return {
    ...base, factor, ipcMonth: ipc.at(-1).month,
    services: services.map(service => ({
      ...service,
      options: service.options.map(o => ({...o, price: amount(o.price, baseIncreasePercent)})),
      extras: service.extras.map(e => e.price === undefined ? {...e} : {...e, price: amount(e.price)})
    }))
  };
}
export async function fetchIPC(fetcher = fetch, now = new Date()) {
  const url = `${IPC_URL}?Desde=${base.baseMonth}-01&Limit=1000`;
  let lastError;
  for (let attempt=0;attempt<3;attempt++) {
    try {
      const response = await fetcher(url, {headers:{'Accept-Language':'es-AR'},signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw new Error(`BCRA HTTP ${response.status}`);
      return validateIPC(await response.json(), now);
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

function validateSnapshot(snapshot, now) {
  if (snapshot?.source !== IPC_URL || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.verifiedAt) ||
      !Array.isArray(snapshot.observations)) throw new Error('Copia del IPC inválida');
  const detalle = snapshot.observations.map(({month, rate}) => ({fecha: `${month}-28`, valor: rate}));
  const observations = validateIPC({status: 200, results: [{idVariable: 27, detalle}]}, now);
  return {...snapshot, observations};
}

export async function updateIPCSnapshot(previous, {usePublished = false, fetcher = fetch, now = new Date()} = {}) {
  let snapshot = validateSnapshot(previous, now);
  let latestMonth = snapshot.observations.at(-1).month;
  let fallbackSource = 'del repositorio';

  if (usePublished) {
    try {
      const response = await fetcher(publishedIPCUrl, {signal: AbortSignal.timeout(20000), cache: 'no-store'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const published = validateSnapshot(await response.json(), now);
      const publishedMonth = published.observations.at(-1).month;
      if (publishedMonth > latestMonth ||
          (publishedMonth === latestMonth && published.verifiedAt >= snapshot.verifiedAt)) {
        snapshot = published;
        latestMonth = publishedMonth;
        fallbackSource = 'publicado';
      }
    } catch (error) {
      console.warn(`No se pudo recuperar el IPC publicado: ${error.message}`);
    }
  }

  try {
    const observations = await fetchIPC(fetcher, now);
    if (observations.at(-1).month < latestMonth) throw new Error('La serie del BCRA retrocedió respecto de la copia disponible');
    const verifiedAt = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
    return {source: IPC_URL, observations, verifiedAt};
  } catch (error) {
    if (!usePublished) throw error;
    console.warn(`Se conserva el IPC ${fallbackSource} hasta ${latestMonth}: ${error.message}`);
    return snapshot;
  }
}
