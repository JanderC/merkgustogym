/**
 * CIERRE DEL DÍA EN UNA SOLA HOJA: todos los turnos del día juntos, como la hoja del supermercado.
 * Una fila por método (pago móvil, débito, efectivo $, Bancolombia, pesos…) con lo esperado,
 * lo que entregaron y si sobró o faltó; lo vendido por línea; los gastos; y cada cajera.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Landmark, MessageCircle, Printer, Undo2, Vault } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { cx, Empty, Field, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { fecha, hoyISO, hora, money, moneySigned, sumarDias } from '../../lib/format';
import { fmt, INFO, type Moneda } from '../../lib/monedas';
import { esc, imprimir, tabla } from '../../lib/imprimir';
import type { SobrePz } from '../../lib/types';

interface FilaDia {
  metodo: string;
  nombre: string;
  moneda: Moneda;
  fondo: number;
  cobrado: number;
  vueltos: number;
  ingresos: number;
  egresos: number;
  esperado: number;
  declarado: number;
  diferencia: number;
  diferenciaRef: number;
  pendiente: number;
}
interface MovDia {
  id: number;
  tipo: 'ingreso' | 'egreso';
  categoria: string;
  concepto: string;
  metodo: string;
  moneda: Moneda;
  monto: number;
  montoRef: number;
  hora: string;
  usuario: string;
  turno: number | null;
}
export interface CierreDia {
  fecha: string;
  tasas: { usdCop: number; vesCop: number };
  turnos: Array<{
    id: string;
    numero: number;
    cajero: string;
    estado: 'abierto' | 'cerrado' | 'revisado';
    abiertoEn: string;
    cerradoEn: string | null;
    operaciones: number;
    anuladas: number;
    vendidoRef: number;
    gastosRef: number;
    entregoRef: number | null;
    diferencia: number | null;
    declaro: boolean;
    notaCajero: string | null;
  }>;
  metodos: FilaDia[];
  porMoneda: Array<{
    moneda: Moneda;
    esperado: number;
    declarado: number;
    diferencia: number;
    pendiente: number;
  }>;
  ventas: {
    vendidoRef: number;
    cobradoRef: number;
    fiadoRef: number;
    operaciones: number;
    anuladas: number;
    lineas: Array<{
      tipo: string;
      nombre: string;
      cantidad: number;
      monto: number;
    }>;
  };
  /** Personalizados: se apartan para los entrenadores y no entran al cierre */
  personalizados?: {
    cantidad: number;
    vendidoRef: number;
    apartadoRef: number;
    porMetodo: Array<{ nombre: string; moneda: Moneda; monto: number }>;
    sobres: SobrePz[];
  };
  gastos: MovDia[];
  /** Dinero devuelto a clientes (sale de la caja, no es gasto) */
  devoluciones?: MovDia[];
  ingresos: MovDia[];
  fueraDeCaja: MovDia[];
  totales: {
    gastosRef: number;
    devueltoRef?: number;
    ingresosRef: number;
    fueraDeCajaRef: number;
    declaradoRef: number;
    esperadoRef: number;
    diferenciaRef: number;
  };
  cerrados: number;
  abiertos: string[];
  sinDeclarar: string[];
}

const pzTexto = (p: NonNullable<CierreDia['personalizados']>) => p.porMetodo.map((m) => `${fmt(m.monto, m.moneda)} ${m.nombre}`).join(' · ');
const hayPz = (c: CierreDia) => !!c.personalizados && (c.personalizados.vendidoRef > 0 || c.personalizados.apartadoRef > 0);

const difMoneda = (n: number, m: Moneda) => (n === 0 ? '✓' : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n), m)}`);
const colorDif = (n: number) => (n < 0 ? 'text-bad' : n > 0 ? 'text-sky-300' : 'text-ok');
const resultadoTexto = (n: number) => (n === 0 ? 'Cuadrado' : n > 0 ? `Sobró ${money(n)}` : `Faltó ${money(Math.abs(n))}`);
/** Lo que se esperaba de los turnos ya cerrados (lo de los abiertos todavía no se cuenta) */
const esperadoCerrado = (m: FilaDia) => m.esperado - m.pendiente;
const listaCorta = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(', ')} y ${xs.length - 3} más` : xs.join(', '));

export function imprimirCierreDia(c: CierreDia) {
  const cuerpo = `
  <div class="grid">
    <div class="caja">Vendido<b>${money(c.ventas.vendidoRef)}</b>${c.ventas.operaciones} venta(s)${c.ventas.fiadoRef > 0 ? ` · fiado ${money(c.ventas.fiadoRef)}` : ''}</div>
    <div class="caja">Gastos de caja<b>${money(c.totales.gastosRef)}</b>${c.totales.ingresosRef ? `ingresos ${money(c.totales.ingresosRef)}` : ''}</div>
    <div class="caja">Entregado<b>${money(c.totales.declaradoRef)}</b>de ${money(c.totales.esperadoRef)} esperado</div>
    <div class="caja">Resultado del día<b class="${c.totales.diferenciaRef < 0 ? 'mal' : 'bien'}">${c.cerrados ? esc(resultadoTexto(c.totales.diferenciaRef)) : 'Sin cierres'}</b></div>
  </div>
  ${
    hayPz(c)
      ? `<p class="nota">🤝 <b>Personalizados: ${money(c.personalizados!.vendidoRef)}</b> (${c.personalizados!.cantidad}) · apartados para los entrenadores, <b>no entran en el cierre</b>${c.personalizados!.porMetodo.length ? ` · ${esc(pzTexto(c.personalizados!))}` : ''}${c.personalizados!.sobres.length ? `<br>${c.personalizados!.sobres.map((s) => `${esc(s.entrenador)}: ${s.montos.map((m) => esc(`${m.texto} ${m.nombre}`)).join(' + ')}`).join(' · ')}` : ''}</p>`
      : ''
  }
  <h2>Por método de pago</h2>
  ${tabla(
    ['Método', 'Fondo', 'Cobrado', 'Vueltos', 'Ingresos', 'Gastos', 'Esperado', 'Entregado', 'Sobró / faltó'],
    c.metodos.map((m) => [
      `${m.nombre} (${m.moneda})${m.pendiente ? ` · abierto ${fmt(m.pendiente, m.moneda)}` : ''}`,
      fmt(m.fondo, m.moneda),
      fmt(m.cobrado, m.moneda),
      m.vueltos ? `−${fmt(m.vueltos, m.moneda)}` : '—',
      m.ingresos ? fmt(m.ingresos, m.moneda) : '—',
      m.egresos ? `−${fmt(m.egresos, m.moneda)}` : '—',
      fmt(esperadoCerrado(m), m.moneda),
      fmt(m.declarado, m.moneda),
      difMoneda(m.diferencia, m.moneda),
    ]),
    [1, 2, 3, 4, 5, 6, 7, 8],
  )}
  ${tabla(
    ['Total por moneda', 'Esperado', 'Entregado', 'Sobró / faltó'],
    c.porMoneda.map((x) => [INFO[x.moneda].nombre, fmt(x.esperado - x.pendiente, x.moneda), fmt(x.declarado, x.moneda), difMoneda(x.diferencia, x.moneda)]),
    [1, 2, 3],
    ['Todo en pesos', money(c.totales.esperadoRef), money(c.totales.declaradoRef), c.cerrados ? resultadoTexto(c.totales.diferenciaRef) : '—'],
  )}
  <h2>Cajeras</h2>
  ${tabla(
    ['Turno', 'Cajera', 'Horario', 'Ventas', 'Vendido', 'Gastos', 'Entregó', 'Resultado'],
    c.turnos.map((t) => [
      `#${t.numero}`,
      t.cajero,
      `${hora(t.abiertoEn)} → ${t.cerradoEn ? hora(t.cerradoEn) : 'abierto'}`,
      t.operaciones,
      money(t.vendidoRef),
      t.gastosRef ? money(t.gastosRef) : '—',
      t.entregoRef === null ? '—' : money(t.entregoRef),
      t.diferencia === null ? 'Abierto' : !t.declaro ? 'Sin declarar' : resultadoTexto(t.diferencia),
    ]),
    [3, 4, 5, 6],
  )}
  <h2>Lo vendido</h2>
  ${tabla(
    ['Línea', 'Cantidad', 'Monto'],
    c.ventas.lineas.map((l) => [l.nombre, l.cantidad, money(l.monto)]),
    [1, 2],
    ['Total', c.ventas.operaciones + ' venta(s)', money(c.ventas.vendidoRef)],
  )}
  ${
    c.gastos.length || c.ingresos.length
      ? `<h2>Gastos e ingresos de caja</h2>${tabla(
          ['Hora', 'Turno', 'Tipo', 'Categoría', 'Concepto', 'Método', 'Monto'],
          [...c.gastos, ...c.ingresos].map((g) => [hora(g.hora), g.turno ? `#${g.turno}` : '', g.tipo === 'egreso' ? 'Gasto' : 'Ingreso', g.categoria, `${g.concepto} · ${g.usuario}`, g.metodo, fmt(g.monto, g.moneda)]),
          [6],
        )}`
      : ''
  }
  ${
    c.devoluciones?.length
      ? `<h2>Dinero devuelto a clientes</h2>${tabla(
          ['Hora', 'Turno', 'Concepto', 'Método', 'Monto'],
          c.devoluciones.map((g) => [hora(g.hora), g.turno ? `#${g.turno}` : 'Admin.', `${g.concepto} · ${g.usuario}`, g.metodo, fmt(g.monto, g.moneda)]),
          [4],
          ['Total', '', '', '', money(c.totales.devueltoRef ?? 0)],
        )}`
      : ''
  }
  ${
    c.fueraDeCaja.length
      ? `<h2>Pagado por administración (fuera de la caja)</h2>${tabla(
          ['Hora', 'Categoría', 'Concepto', 'Método', 'Monto'],
          c.fueraDeCaja.map((g) => [hora(g.hora), g.categoria, `${g.concepto} · ${g.usuario}`, g.metodo, fmt(g.monto, g.moneda)]),
          [4],
        )}`
      : ''
  }
  ${c.abiertos.length ? `<p class="nota">Siguen abiertos (${c.abiertos.length}): ${esc(listaCorta(c.abiertos))}. Lo suyo no entra en el resultado hasta que cierren.</p>` : ''}
  <p class="nota">Tasas: dólar ${c.tasas.usdCop.toLocaleString('es-VE')} pesos · bolívar ${c.tasas.vesCop.toLocaleString('es-VE')} pesos</p>
  <div class="firmas"><div>Elaboró</div><div>Revisó</div></div>`;
  imprimir('Cierre del día', `${fecha(c.fecha)} · ${c.turnos.length} turno(s)`, cuerpo);
}

export function CierreDelDia() {
  const [dia, setDia] = useState(hoyISO());
  const { data: c, isLoading } = useQuery({
    queryKey: ['cierre-dia', dia],
    queryFn: () => api<CierreDia>('/caja/dia', { query: { fecha: dia } }),
    refetchInterval: 30_000,
  });
  const wa = useMutation({
    mutationFn: () => api('/caja/dia/whatsapp', { body: { fecha: dia } }),
    onSuccess: () => toast.success('Enviado al WhatsApp del dueño'),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Día">
          <div className="flex items-center gap-1">
            <button className="btn-ghost btn-sm" onClick={() => setDia(sumarDias(dia, -1))} title="Día anterior">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input type="date" className="input" value={dia} max={hoyISO()} onChange={(e) => e.target.value && setDia(e.target.value)} />
            <button className="btn-ghost btn-sm" disabled={dia >= hoyISO()} onClick={() => setDia(sumarDias(dia, 1))} title="Día siguiente">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </Field>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!c?.turnos.length || wa.isPending} onClick={() => wa.mutate()}>
            <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
          </button>
          <button className="btn-primary" disabled={!c?.turnos.length} onClick={() => c && imprimirCierreDia(c)}>
            <Printer className="h-4 w-4" /> Imprimir hoja del día
          </button>
        </div>
      </div>

      {isLoading || !c ? (
        <Loading />
      ) : !c.turnos.length ? (
        <div className="card">
          <Empty icon={<Vault className="h-7 w-7" />} title="Ese día no hubo turnos de caja" />
        </div>
      ) : (
        <div className="space-y-5" data-testid="cierre-dia">
          {/* Resultado */}
          <div className={cx('grid grid-cols-2 gap-3 rounded-2xl border p-5 md:grid-cols-4', c.cerrados && c.totales.diferenciaRef < 0 ? 'hazard border-bad/30' : 'border-white/[0.06] bg-white/[0.02]')}>
            <div>
              <p className="label">Vendido</p>
              <p className="tnum font-wide text-xl text-white">{money(c.ventas.vendidoRef)}</p>
              <p className="text-xs text-steel-500">
                {c.ventas.operaciones} venta(s)
                {c.ventas.anuladas ? ` · ${c.ventas.anuladas} anulada(s)` : ''}
                {c.ventas.fiadoRef > 0 && <span className="text-warn"> · fiado {money(c.ventas.fiadoRef)}</span>}
              </p>
            </div>
            <div>
              <p className="label">Gastos de caja</p>
              <p className="tnum font-wide text-xl text-bad">{money(c.totales.gastosRef)}</p>
              {c.totales.ingresosRef > 0 && <p className="text-xs text-ok">ingresos {money(c.totales.ingresosRef)}</p>}
              {(c.totales.devueltoRef ?? 0) > 0 && <p className="text-xs text-sky-300">devuelto a clientes {money(c.totales.devueltoRef!)}</p>}
            </div>
            <div>
              <p className="label">Entregado</p>
              <p className="tnum font-wide text-xl text-steel-100">{money(c.totales.declaradoRef)}</p>
              <p className="text-xs text-steel-500">de {money(c.totales.esperadoRef)} esperado</p>
            </div>
            <div>
              <p className="label">Resultado del día</p>
              <p data-testid="resultado-dia" className={cx('tnum font-wide text-xl', c.cerrados ? colorDif(c.totales.diferenciaRef) : 'text-steel-500')}>
                {c.cerrados ? resultadoTexto(c.totales.diferenciaRef) : 'Sin cierres'}
              </p>
              {c.abiertos.length > 0 && <p className="text-xs text-flame-400">{c.abiertos.length} abierto(s): {listaCorta(c.abiertos)}</p>}
            </div>
          </div>
          {hayPz(c) && (
            <div className="rounded-xl border border-flame-500/25 bg-flame-500/[0.05] p-3 text-sm text-steel-300" data-testid="aviso-pz-dia">
              🤝 <b className="text-flame-200">Personalizados: {money(c.personalizados!.vendidoRef)}</b> ({c.personalizados!.cantidad}) · se apartan para los entrenadores,{' '}
              <b className="text-white">no entran en el cierre</b>
              {c.personalizados!.porMetodo.length > 0 && <span className="text-steel-400"> · {pzTexto(c.personalizados!)}</span>}
              {c.personalizados!.sobres.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.personalizados!.sobres.map((s) => (
                    <span key={s.entrenador} className="chip border-flame-500/30 text-flame-200">
                      {s.entrenador}: {s.montos.map((m) => `${m.texto} ${m.nombre}`).join(' + ')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
          {c.sinDeclarar.length > 0 && <p className="rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-sm text-warn">No declararon lo entregado: {listaCorta(c.sinDeclarar)}</p>}

          {/* Por método */}
          <section>
            <h4 className="label mb-2">Por método de pago (todos los turnos)</h4>
            <div className="overflow-x-auto rounded-2xl border border-white/[0.06]">
              <table className="table-base text-[13px]">
                <thead>
                  <tr>
                    <th>Método</th>
                    <th className="text-right">Cobrado</th>
                    <th className="text-right">Vueltos</th>
                    <th className="text-right">Gastos</th>
                    <th className="text-right">Esperado</th>
                    <th className="text-right">Entregado</th>
                    <th className="text-right">Sobró / faltó</th>
                  </tr>
                </thead>
                <tbody>
                  {c.metodos.map((m) => (
                    <tr key={m.metodo + m.moneda} data-testid="fila-metodo">
                      <td className="font-bold text-steel-200">
                        {m.nombre} <span className="text-steel-500">{INFO[m.moneda].simbolo}</span>
                        {m.fondo > 0 && <span className="block text-[11px] font-normal text-steel-500">+ fondo {fmt(m.fondo, m.moneda)}</span>}
                        {m.ingresos > 0 && <span className="block text-[11px] font-normal text-ok">+ ingresos {fmt(m.ingresos, m.moneda)}</span>}
                        {m.pendiente !== 0 && <span className="block text-[11px] font-normal text-flame-400">turno abierto: {fmt(m.pendiente, m.moneda)} sin contar</span>}
                      </td>
                      <td className="tnum text-right text-steel-300">{fmt(m.cobrado, m.moneda)}</td>
                      <td className="tnum text-right text-steel-500">{m.vueltos ? `−${fmt(m.vueltos, m.moneda)}` : '—'}</td>
                      <td className="tnum text-right text-steel-500">{m.egresos ? `−${fmt(m.egresos, m.moneda)}` : '—'}</td>
                      <td className="tnum text-right font-bold text-steel-100">{fmt(esperadoCerrado(m), m.moneda)}</td>
                      <td className="tnum text-right text-steel-100">{fmt(m.declarado, m.moneda)}</td>
                      <td className={cx('tnum text-right font-bold', colorDif(m.diferencia))}>
                        {difMoneda(m.diferencia, m.moneda)}
                        {m.diferencia !== 0 && m.moneda !== 'COP' && <span className="block text-[11px] font-normal text-steel-500">≈ {moneySigned(m.diferenciaRef)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  {c.porMoneda.map((x) => (
                    <tr key={x.moneda} className="border-t border-white/[0.08]">
                      <td className="font-bold text-steel-300">Total {INFO[x.moneda].nombre.toLowerCase()}</td>
                      <td colSpan={3} />
                      <td className="tnum text-right font-bold text-white">{fmt(x.esperado - x.pendiente, x.moneda)}</td>
                      <td className="tnum text-right font-bold text-white">{fmt(x.declarado, x.moneda)}</td>
                      <td className={cx('tnum text-right font-extrabold', colorDif(x.diferencia))}>{difMoneda(x.diferencia, x.moneda)}</td>
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Cajeras */}
            <section>
              <h4 className="label mb-2">Cajeras</h4>
              <div className="space-y-2">
                {c.turnos.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-steel-100">
                        #{t.numero} · {t.cajero}
                      </p>
                      <p className="text-xs text-steel-500">
                        {hora(t.abiertoEn)} → {t.cerradoEn ? hora(t.cerradoEn) : 'abierto'} · {t.operaciones} venta(s) · {money(t.vendidoRef)}
                      </p>
                      {t.notaCajero && <p className="text-xs italic text-steel-400">“{t.notaCajero}”</p>}
                    </div>
                    <p className={cx('tnum text-right font-bold', t.diferencia === null ? 'text-flame-400' : !t.declaro ? 'text-warn' : colorDif(t.diferencia))}>
                      {t.diferencia === null ? 'Abierto' : !t.declaro ? 'Sin declarar' : resultadoTexto(t.diferencia)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Lo vendido */}
            <section>
              <h4 className="label mb-2">Lo vendido</h4>
              <div className="space-y-2">
                {c.ventas.lineas.map((l) => (
                  <div key={l.tipo} className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-4 py-3">
                    <p className="flex-1 font-bold text-steel-200">{l.nombre}</p>
                    <p className="text-xs text-steel-500">{l.cantidad}</p>
                    <p className="tnum w-32 text-right font-bold text-white">{money(l.monto)}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {(c.devoluciones?.length ?? 0) > 0 && (
            <section data-testid="devoluciones-dia">
              <h4 className="label mb-2">Dinero devuelto a clientes · {money(c.totales.devueltoRef ?? 0)}</h4>
              <div className="space-y-2">
                {c.devoluciones!.map((g) => (
                  <div key={g.id} className="flex items-center gap-3 rounded-xl border border-sky-400/20 bg-sky-400/[0.04] px-4 py-2.5">
                    <Undo2 className="h-4 w-4 text-sky-300" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-steel-200">{g.concepto}</p>
                      <p className="text-xs text-steel-500">
                        {hora(g.hora)} · {g.usuario}
                        {g.turno ? ` · turno #${g.turno}` : ' · administración'} · {g.metodo}
                      </p>
                    </div>
                    <p className="tnum font-bold text-sky-300">−{fmt(g.monto, g.moneda)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(c.gastos.length > 0 || c.ingresos.length > 0 || c.fueraDeCaja.length > 0) && (
            <section>
              <h4 className="label mb-2">Gastos e ingresos</h4>
              <div className="space-y-2">
                {[...c.gastos, ...c.ingresos].map((g) => (
                  <div key={g.id} className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-4 py-2.5">
                    {g.tipo === 'egreso' ? <ArrowUpCircle className="h-4 w-4 text-bad" /> : <ArrowDownCircle className="h-4 w-4 text-ok" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-steel-200">{g.concepto}</p>
                      <p className="text-xs text-steel-500">
                        {hora(g.hora)} · {g.categoria} · {g.usuario}
                        {g.turno ? ` · turno #${g.turno}` : ''} · {g.metodo}
                      </p>
                    </div>
                    <p className={cx('tnum font-bold', g.tipo === 'egreso' ? 'text-bad' : 'text-ok')}>{fmt(g.monto, g.moneda)}</p>
                  </div>
                ))}
                {c.fueraDeCaja.map((g) => (
                  <div key={g.id} className="flex items-center gap-3 rounded-xl border border-dashed border-white/[0.08] px-4 py-2.5">
                    <Landmark className="h-4 w-4 text-steel-500" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-steel-300">{g.concepto}</p>
                      <p className="text-xs text-steel-500">
                        {hora(g.hora)} · {g.categoria} · {g.usuario} · pagado por administración, no sale de la caja
                      </p>
                    </div>
                    <p className="tnum font-bold text-steel-400">{fmt(g.monto, g.moneda)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
