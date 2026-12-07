/**
 * Impresión limpia (fondo blanco, letra negra) en una ventana aparte: cierres de caja y reportes.
 * Sirve para imprimir o "Guardar como PDF" desde el diálogo del navegador.
 */
export const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Tabla simple: encabezados y filas (cada celda ya en texto). Las columnas en `derecha` se alinean a la derecha. */
export function tabla(cabeza: string[], filas: Array<Array<string | number>>, derecha: number[] = [], pie?: Array<string | number>) {
  const td = (c: string | number, i: number, tag = 'td') => `<${tag}${derecha.includes(i) ? ' class="r"' : ''}>${esc(c)}</${tag}>`;
  return `<table><thead><tr>${cabeza.map((c, i) => td(c, i, 'th')).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c, i) => td(c, i)).join('')}</tr>`).join('')}</tbody>${
    pie ? `<tfoot><tr>${pie.map((c, i) => td(c, i)).join('')}</tr></tfoot>` : ''
  }</table>`;
}

export function imprimir(titulo: string, subtitulo: string, cuerpo: string) {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) {
    alert('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio.');
    return;
  }
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 24px; font-size: 12px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 14px; }
  h1 { font-size: 18px; margin: 0; }
  .marca { font-weight: 800; letter-spacing: .5px; }
  .sub { color: #555; margin-top: 3px; }
  h2 { font-size: 13px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th, td { border-bottom: 1px solid #ddd; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #f2f2f2; font-size: 11px; }
  tfoot td { font-weight: 700; border-top: 2px solid #111; }
  .r { text-align: right; white-space: nowrap; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .caja { border: 1px solid #ccc; border-radius: 6px; padding: 8px; }
  .caja b { display: block; font-size: 15px; margin-top: 2px; }
  .mal { color: #b00020; } .bien { color: #0a7a3d; }
  .nota { color: #555; font-style: italic; }
  .firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 50px; }
  .firmas div { border-top: 1px solid #111; padding-top: 4px; text-align: center; }
  footer { margin-top: 20px; color: #777; font-size: 10px; }
  @media print { body { margin: 10mm; } button { display: none; } }
</style></head><body>
<header><div><div class="marca">MERKGUSTO GYM</div><h1>${esc(titulo)}</h1><div class="sub">${esc(subtitulo)}</div></div>
<button onclick="window.print()">Imprimir</button></header>
${cuerpo}
<footer>Impreso el ${esc(new Date().toLocaleString('es-VE'))}</footer>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`);
  w.document.close();
}
