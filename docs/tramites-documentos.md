# Trámites de documentos

Página: `/servicios/tramites-documentos/`. Catálogo estático de 57 trámites,
con buscador local, filtros, orden por precio y consulta contextual por WhatsApp.
El HTML completo y los precios están disponibles sin JavaScript.

## Consultas de trámites

Cada botón «Consultar este trámite» abre el WhatsApp del estudio
(`+54 9 11 2780-4770`) con el nombre del trámite y la jurisdicción en el
mensaje. La persona puede revisarlo y enviarlo desde WhatsApp.
El generador usa el mismo número para los accesos generales y los de cada ficha.

Los enlaces al formulario de Contacto que se compartieron anteriormente
siguen admitiendo la precarga mediante `js/contacto-tramites.js`.

## Selección comercial

Selección recibida el 26/10/2026 en `tramites-documentos-tb-abogados.xlsm`, hoja
`Trámites`, columna H «¿Lo trabajamos?» (H8:H87). Se cotejaron los 80 registros
por nombre y jurisdicción: 57 Sí, 22 No y una decisión vacía.

`data/tramites-disponibilidad.json` conserva los 23 identificadores descartados.
El cálculo y el generador los excluyen del HTML, del JSON público y del Schema,
incluso después de actualizar el IPC. La referencia tarifaria completa permanece
intacta en `data/tramites-documentos-base.mjs`.

La celda H78 estaba vacía: «Inscripción de testimonio o reglamento», Provincia de
Buenos Aires (`inscripcion-testimonio-pba`). El usuario confirmó en el chat que
también debe quitarse. Resultado: 57 trámites activos y 23 retirados.

## Tarifas y fuente

`data/tramites-documentos-base.mjs` contiene los nombres, modalidades, importes,
plazos y adicionales publicados en https://www.gestoriauno.com.ar/tarifas/
para octubre de 2026, consultados el 7 de octubre de 2026. La presentación y
descripciones son originales. No se usan los contactos ni el diseño de la fuente.
Los trámites sin importe siguen como «A cotizar». La búsqueda de actas en PBA es
un servicio separado: no se presenta como precio de obtención de la partida.

Desde el 15/12/2026, todas las modalidades con precio (incluidas las urgentes y
las búsquedas) llevan un aumento comercial único del 20 % sobre el valor original.
Los adicionales fijos solo se ajustan por IPC y se redondean al igual que las
modalidades. Los porcentajes y las opciones a cotizar se mantienen. Las tasas
oficiales reales deben confirmarse al cotizar. El IPC no sustituye una revisión
de los aranceles del organismo ni determina sus importes oficiales.

## IPC

Se usa la API pública actual del BCRA v4, variable 27, inflación mensual:
https://api.bcra.gob.ar/estadisticas/v4.0/Monetarias/27
Documentación oficial: https://www.bcra.gob.ar/apis-banco-central/

Al capturar el tarifario, el último período publicado era agosto de 2026.
Por eso se conserva ese mes como base. El campo `factor` representa únicamente
el IPC acumulado desde septiembre de 2026, inclusive.
Cada modalidad se calcula como `precio original × 1,20 × factor` y cada
adicional fijo como `importe original × factor`. Se redondea una sola vez
al múltiplo de $500 superior o igual al resultado. No se aplica inflación anual,
expectativas, CER o ICL. Nunca se vuelve a ajustar un precio ya redondeado.

La fecha de captura comercial, la verificación del IPC y el criterio de ajuste
son información interna, conservada en los datos y en esta documentación.
No se muestran en la página pública.
Si la actualización falla o devuelve una serie inválida, incompleta o anterior,
el despliegue usa la copia válida más reciente entre la publicada y la del
repositorio. Si la copia publicada no se puede recuperar o validar, se usa la del
repositorio. El registro de la corrida indica el motivo y el mes utilizado, y el
catálogo conserva la fecha de verificación de esa copia. El modo manual
`--update` sigue informando la falla con un código de salida distinto de cero.

## Generación y verificación

```sh
node scripts/build-tramites-documentos.mjs
node scripts/build-tramites-documentos.mjs --update
node --test tests/tramites-pricing.test.mjs
node scripts/sync-navbars.mjs
node scripts/sync-home-translations.mjs
node scripts/sync-navbars.mjs --check
node scripts/sync-home-translations.mjs --check
```

El generador es la fuente de la página: editar `scripts/build-tramites-documentos.mjs`,
no el HTML generado. El CSS y el buscador tienen sus archivos independientes.
El pie de página se toma de `servicios/traducciones-publicas/index.html` para
mantener la misma estructura, enlaces y contenido de las páginas de servicios.
El generador actualiza HTML, JSON público y snapshot de IPC con los mismos valores.
Schema: LegalService, WebPage, Service, OfferCatalog y Offer; no se inventan
reseñas ni calificaciones. Los datos estructurados no garantizan resultados enriquecidos ni posición.

## Publicación y actualización diaria

`.github/workflows/tramites-documentos-pages.yml` prepara el sitio completo y lo
publica con las acciones oficiales de GitHub Pages, al cambiar main y diariamente
a las 12:15 UTC (09:15 de Buenos Aires). El proceso no necesita claves del BCRA
ni un servidor propio. El JSON generado vive en el artefacto publicado; no se
crean commits automáticos ni se altera la base comercial del repositorio.

Para activarlo después de incorporar los cambios, seleccionar **GitHub Actions**
en **Settings → Pages → Build and deployment → Source** del repositorio. En el
entorno `github-pages`, permitir despliegues desde main. Mantener `tbabogados.com.ar`
como dominio personalizado. No se modificó la configuración remota ni se desplegó
desde la sesión de desarrollo.

El artefacto incluye los directorios públicos del sitio, CNAME, robots y sitemap.
No publica `.git`, fuentes de automatización, dependencias locales o pruebas.
Una base comercial nueva requiere actualizar la fecha, los precios originales
y `baseMonth` juntos, con el último período publicado del IPC como nueva base.
