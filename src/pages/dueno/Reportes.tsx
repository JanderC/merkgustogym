import { useQuery } from '@tanstack/react-query';
import { Award, Banknote, CalendarClock, CheckCircle2, Printer, Receipt } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { FilaNomina } from '../../components/NominaEntrenadores';
import { useMemo, useState } from 'react';
import { BarSerie } from '../../components/charts';
import { cx, Empty, Field, Loading, PageHeader, Stat, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { fecha, fechaCorta, fechaHora, hoyISO, money, moneySigned, sumarDias } from '../../lib/format';
import { imprimir, tabla } from '../../lib/imprimir';
import { fmt, type Moneda } from '../../lib/monedas';

interface Reporte {
  serie: Array<{ fecha: string; ingresos: number; personas: number; ventas: number }>;
  metodos: Array<{ nombre: string; moneda: Moneda; montoMoneda: number; monto: number; n: number }>;
  top: Array<{ descripcion: string; tipo: string; cantidad: number; monto: number }>;
  cajeros: Array<{ nombre: string; monto: number; n: number }>;
  cierres: { cantidad: number; faltantes: number; sobrantes: number };
  totales: { ventas: number; anuladas: number; vendidoGym: number; cobradoGym: number; entrenadores: number };
  vendido: Array<{ tipo: string; descripcion: string; cantidad: number; monto: number }>;
  personalizados: Array<{ id: number; ticket: number; fecha: string; cliente: string; entrenadorId: string; entrenador: string; periodo: string; precioTexto: string; montoRef: number; desde: string; hasta: string; debe: boolean; pagadoEntrenador: boolean }>;
  clases: Array<{ id: number; nombre: string; cuando: string; profesor: string | null; personas: number; monto: number; profesorMonto: number; gimnasioMonto: number }>;
  rentabilidad: {
    ventas: number;
    entro: number;
    cobradoGym: number;
    otrosIngresos: number;
    costoProductos: number;
    gastos: number;
    gastosLista: Array<{ categoria: string; monto: number }>;
    comprasMercancia: number;
    utilidad: number;
    margen: number;
    productos: Array<{ nombre: string; cantidad: number; vendido: number; costo: number; ganancia: number; pct: number; sinCosto: boolean }>;
    productosResumen: { vendido: number; costo: number; ganancia: number; pct: number };
    clases: { personas: number; total: number; gimnasio: number; profesores: number };
  };
}

/** Lunes de la semana de una fecha (semana de lunes a domingo). */
const lunes = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return sumarDias(iso, -((d.getDay() + 6) % 7));
};
const rangos = {
  hoy: () => [hoyISO(), hoyISO()],
  semana: () => [lunes(hoyISO()), hoyISO()],
  pasada: () => [sumarDias(lunes(hoyISO()), -7), sumarDias(lunes(hoyISO()), -1)],
  '15': () => [sumarDias(hoyISO(), -14), hoyISO()],
  mes: () => [hoyISO().slice(0, 8) + '01', hoyISO()],
  '30': () => [sumarDias(hoyISO(), -29), hoyISO()],
} as const;

const TIPOS: Record<string, string> = { membresia: 'Planes y membresías', producto: 'Productos', clase: 'Clases', personalizado: 'Personalizados (de los entrenadores)', abono: 'Abonos a deudas' };

export default function Reportes() {
  const [rango, setRango] = useState<keyof typeof rangos | 'custom'>('semana');
  const [desde, setDesde] = useState(rangos.semana()[0]);
  const [hasta, setHasta] = useState(hoyISO());
  const [entPz, setEntPz] = useState<string | null>(null);
  const { data: r, isLoading } = useQuery({ queryKey: ['reporte', desde, hasta], queryFn: () => api<Reporte>('/dashboard/reporte', { query: { desde, hasta } }) });
  // Lo que se les debe a los entrenadores (personalizados y su parte de las clases) hasta el final del periodo
  const { data: nomina } = useQuery({ queryKey: ['nomina', desde, hasta], queryFn: () => api<FilaNomina[]>('/entrenadores/nomina', { query: { desde, hasta } }) });
  // Solo personalizados y clases (el sueldo se paga en Entrenadores › Pagos): los que tienen algo pendiente
  // o que tuvieron personalizados en el periodo (para ver si ya se les pagó)
  const conPz = new Set((r?.personalizados ?? []).map((p) => p.entrenadorId));
  const pendiente = (n: FilaNomina) => n.personalizados.cantidad + (n.clasesCobradas?.cantidad ?? 0) + (n.adelantos?.cantidad ?? 0);
  const porPagar = (nomina ?? []).filter((n) => pendiente(n) > 0 || n.personalizados.retenidos > 0 || (n.clasesCobradas?.retenidos ?? 0) > 0 || conPz.has(n.id));

  const elegir = (k: keyof typeof rangos | 'custom') => {
    setRango(k);
    if (k !== 'custom') {
      const [d, h] = rangos[k]();
      setDesde(d!);
      setHasta(h!);
    }
  };
  const total = r?.serie.reduce((s, x) => s + x.ingresos, 0) ?? 0;
  const dias = r?.serie.length || 1;
  const visitas = r?.serie.reduce((s, x) => s + x.personas, 0) ?? 0;
  const grupos = useMemo(() => {
    const m = new Map<string, Reporte['vendido']>();
    for (const v of r?.vendido ?? []) m.set(v.tipo, [...(m.get(v.tipo) ?? []), v]);
    return [...m.entries()].sort((a, b) => Object.keys(TIPOS).indexOf(a[0]) - Object.keys(TIPOS).indexOf(b[0]));
  }, [r]);
  const pzEnt = useMemo(() => {
    const m = new Map<string, { nombre: string; n: number; monto: number }>();
    for (const p of r?.personalizados ?? []) {
      const x = m.get(p.entrenadorId) ?? { nombre: p.entrenador, n: 0, monto: 0 };
      m.set(p.entrenadorId, { ...x, n: x.n + 1, monto: x.monto + p.montoRef });
    }
    return [...m.entries()].sort((a, b) => b[1].monto - a[1].monto);
  }, [r]);
  const pzLista = (r?.personalizados ?? []).filter((p) => !entPz || p.entrenadorId === entPz);
  const periodo = desde === hasta ? fecha(desde) : `${fecha(desde)} al ${fecha(hasta)}`;

  const imprimirReporte = () => {
    if (!r) return;
    const cuerpo = `
    <div class="grid">
      <div class="caja">Entró al negocio<b>${money(r.rentabilidad.entro)}</b></div>
      <div class="caja">− Costo de productos<b>${money(r.rentabilidad.costoProductos)}</b></div>
      <div class="caja">− Gastos<b>${money(r.rentabilidad.gastos)}</b></div>
      <div class="caja">= Le quedó al negocio<b class="${r.rentabilidad.utilidad >= 0 ? 'bien' : 'mal'}">${money(r.rentabilidad.utilidad)} (${r.rentabilidad.margen}%)</b></div>
    </div>
    ${
      r.rentabilidad.productos.length
        ? `<h2>Utilidad por producto</h2>${tabla(
            ['Producto', 'Vendidos', 'Vendido', 'Costo', 'Ganancia', '%'],
            r.rentabilidad.productos.map((p) => [p.nombre, p.cantidad, money(p.vendido), p.sinCosto ? 'sin costo' : money(p.costo), money(p.ganancia), p.sinCosto ? '—' : `${p.pct}%`]),
            [1, 2, 3, 4, 5],
            ['Total', r.rentabilidad.productos.reduce((s2, p) => s2 + p.cantidad, 0), money(r.rentabilidad.productosResumen.vendido), money(r.rentabilidad.productosResumen.costo), money(r.rentabilidad.productosResumen.ganancia), `${r.rentabilidad.productosResumen.pct}%`],
          )}`
        : ''
    }
    <h2>Ventas</h2>
    <div class="grid">
      <div class="caja">Ventas<b>${r.totales.ventas}</b>${r.totales.anuladas ? `${r.totales.anuladas} anulada(s)` : ''}</div>
      <div class="caja">Cobrado del gimnasio<b>${money(r.totales.cobradoGym)}</b></div>
      <div class="caja">De los entrenadores<b>${money(r.totales.entrenadores)}</b>personalizados y su parte de las clases</div>
      <div class="caja">Visitas<b>${visitas}</b></div>
    </div>
    ${grupos
      .map(
        ([tipo, filas]) =>
          `<h2>${TIPOS[tipo] ?? tipo}</h2>${tabla(
            ['Qué', 'Cantidad', 'Monto'],
            filas.map((f) => [f.descripcion, f.cantidad, money(f.monto)]),
            [1, 2],
            ['Total', filas.reduce((s, f) => s + f.cantidad, 0), money(filas.reduce((s, f) => s + f.monto, 0))],
          )}`,
      )
      .join('')}
    ${
      r.personalizados.length
        ? `<h2>Personalizados pagados (${r.personalizados.length})</h2>${tabla(
            ['Fecha', 'Ticket', 'Cliente', 'Entrenador', 'Periodo', 'Desde', 'Hasta', 'Pagó'],
            r.personalizados.map((p) => [fechaHora(p.fecha), `#${p.ticket}`, p.cliente, p.entrenador, p.periodo, fecha(p.desde), fecha(p.hasta), `${p.precioTexto}${p.debe ? ' (debe)' : ''}`]),
            [7],
          )}${tabla(
            ['Entrenador', 'Personalizados', 'Total'],
            pzEnt.map(([, x]) => [x.nombre, x.n, money(x.monto)]),
            [1, 2],
          )}`
        : ''
    }
    ${
      r.clases.length
        ? `<h2>Clases vendidas</h2>${tabla(
            ['Clase', 'Cuándo', 'Profesor', 'Personas', 'Vendido', 'Profesor', 'Gimnasio'],
            r.clases.map((c) => [c.nombre, c.cuando, c.profesor ?? 'Sin asignar', c.personas, money(c.monto), money(c.profesorMonto), money(c.gimnasioMonto)]),
            [3, 4, 5, 6],
          )}`
        : ''
    }
    <h2>Por método de pago</h2>
    ${tabla(['Método', 'Moneda', 'Pagos', 'Monto', 'Equivale'], r.metodos.map((m) => [m.nombre, m.moneda, m.n, fmt(m.montoMoneda, m.moneda), money(m.monto)]), [2, 3, 4])}
    <h2>Por cajera</h2>
    ${tabla(['Cajera', 'Ventas', 'Monto'], r.cajeros.map((c) => [c.nombre, c.n, money(c.monto)]), [1, 2])}`;
    imprimir('Reporte de ventas', periodo, cuerpo);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes"
        kicker="Números del negocio"
        actions={
          <button className="btn-ghost" disabled={!r} onClick={imprimirReporte}>
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </button>
        }
      >
        Elige el periodo (ej. esta semana) y ve lo vendido, los personalizados pagados y las clases.
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3">
        <Tabs
          value={rango}
          onChange={elegir}
          items={[
            { value: 'hoy', label: 'Hoy' },
            { value: 'semana', label: 'Esta semana' },
            { value: 'pasada', label: 'Semana pasada' },
            { value: '15', label: '15 días' },
            { value: 'mes', label: 'Este mes' },
            { value: '30', label: '30 días' },
            { value: 'custom', label: 'Del … al …' },
          ]}
        />
        {rango === 'custom' && (
          <>
            <Field label="Desde">
              <input type="date" className="input" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <input type="date" className="input" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
            </Field>
          </>
        )}
        <p className="pb-2 text-sm text-steel-400">{periodo}</p>
      </div>
      {isLoading || !r ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat accent label="Ventas" value={r.totales.ventas} icon={<Receipt className="h-5 w-5" />} hint={`${(r.totales.ventas / dias).toFixed(1)} por día${r.totales.anuladas ? ` · ${r.totales.anuladas} anulada(s)` : ''}`} />
            <Stat label="Cobrado del gimnasio" value={money(r.totales.cobradoGym)} hint={`Promedio ${money(total / dias)} por día`} />
            <Stat label="De los entrenadores" value={money(r.totales.entrenadores)} icon={<Award className="h-5 w-5" />} hint="Personalizados y su parte de las clases" />
            <Stat label="Visitas" value={visitas} hint={`${(visitas / dias).toFixed(1)} personas por día`} />
          </div>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat label="Cierres" value={r.cierres.cantidad} hint="Turnos cerrados en el periodo" />
            <Stat label="Diferencias" value={<span className={cx(r.cierres.faltantes < 0 ? 'text-bad' : 'text-ok')}>{moneySigned(r.cierres.faltantes)}</span>} hint={`Sobrantes ${money(r.cierres.sobrantes)}`} />
            <Stat label="Personalizados pagados" value={r.personalizados.length} hint={`${pzEnt.length} entrenador(es)`} />
            <Stat label="Clases vendidas" value={r.clases.reduce((s, c) => s + c.personas, 0)} hint={`${r.clases.length} clase(s)`} />
          </div>

          {/* ¿Es rentable? */}
          <div className="card p-5">
            <p className="mb-3 font-display font-extrabold text-white">¿Es rentable el negocio?</p>
            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-xl border border-white/[0.06] p-3">
                <p className="label">Entró al negocio</p>
                <p className="tnum font-display text-xl font-extrabold text-white">{money(r.rentabilidad.entro)}</p>
                <p className="text-[11px] text-steel-500">
                  Planes, productos, la parte del gimnasio de las clases{r.rentabilidad.otrosIngresos ? ` y otros ingresos (${money(r.rentabilidad.otrosIngresos)})` : ''}. Sin personalizados.
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] p-3">
                <p className="label">− Costo de productos</p>
                <p className="tnum font-display text-xl font-extrabold text-bad">{money(r.rentabilidad.costoProductos)}</p>
                <p className="text-[11px] text-steel-500">Lo que costó lo que se vendió</p>
              </div>
              <div className="rounded-xl border border-white/[0.06] p-3">
                <p className="label">− Gastos</p>
                <p className="tnum font-display text-xl font-extrabold text-bad">{money(r.rentabilidad.gastos)}</p>
                <p className="text-[11px] text-steel-500">{r.rentabilidad.gastosLista.slice(0, 3).map((g) => `${g.categoria} ${money(g.monto)}`).join(' · ') || 'Sin gastos'}</p>
              </div>
              <div className={cx('rounded-xl border p-3', r.rentabilidad.utilidad >= 0 ? 'border-ok/30 bg-ok/[0.06]' : 'border-bad/30 bg-bad/[0.06]')}>
                <p className="label">= Le quedó al negocio</p>
                <p className={cx('tnum font-display text-xl font-extrabold', r.rentabilidad.utilidad >= 0 ? 'text-ok' : 'text-bad')}>{money(r.rentabilidad.utilidad)}</p>
                <p className="text-[11px] text-steel-500">Utilidad del {r.rentabilidad.margen}%</p>
              </div>
            </div>
            {r.rentabilidad.clases.personas > 0 && (
              <p className="mt-3 text-xs text-steel-400">
                Clases: {r.rentabilidad.clases.personas} persona(s) · {money(r.rentabilidad.clases.total)} → gimnasio <b className="text-steel-200">{money(r.rentabilidad.clases.gimnasio)}</b> · profesores {money(r.rentabilidad.clases.profesores)}
              </p>
            )}
            {r.rentabilidad.comprasMercancia > 0 && <p className="mt-1 text-xs text-steel-500">Compras de mercancía del periodo: {money(r.rentabilidad.comprasMercancia)} (es inventario: cuenta como costo cuando se vende).</p>}

            {r.rentabilidad.productos.length > 0 && (
              <>
                <p className="mb-1.5 mt-5 text-[11px] font-bold uppercase tracking-wider text-steel-400">
                  Utilidad por producto · total {money(r.rentabilidad.productosResumen.ganancia)} ({r.rentabilidad.productosResumen.pct}%)
                </p>
                <div className="overflow-x-auto">
                  <table className="table-base text-[13px]">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th className="text-right">Vendidos</th>
                        <th className="text-right">Vendido</th>
                        <th className="text-right">Costo</th>
                        <th className="text-right">Ganancia</th>
                        <th className="text-right">% utilidad</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.rentabilidad.productos.map((p) => (
                        <tr key={p.nombre}>
                          <td className="font-bold text-steel-100">{p.nombre}</td>
                          <td className="tnum text-right">{p.cantidad}</td>
                          <td className="tnum text-right">{money(p.vendido)}</td>
                          <td className="tnum text-right text-steel-400">{p.sinCosto ? <span className="text-warn">sin costo</span> : money(p.costo)}</td>
                          <td className={cx('tnum text-right font-bold', p.ganancia >= 0 ? 'text-ok' : 'text-bad')}>{money(p.ganancia)}</td>
                          <td className={cx('tnum text-right font-bold', p.sinCosto ? 'text-steel-500' : p.pct >= 30 ? 'text-ok' : p.pct >= 10 ? 'text-warn' : 'text-bad')}>{p.sinCosto ? '—' : `${p.pct}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {r.rentabilidad.productos.some((p) => p.sinCosto) && <p className="mt-1 text-[11px] text-warn">Los productos “sin costo” no tienen su costo cargado: dale Entrada con su costo en Inventario para saber su ganancia real.</p>}
              </>
            )}
          </div>

          {r.serie.length > 1 && (
            <div className="card p-5">
              <p className="mb-4 font-display font-extrabold text-white">Cobrado del gimnasio por día</p>
              <BarSerie data={r.serie} x="fecha" y="ingresos" nombre="Gimnasio" formatY={(v) => money(v)} formatX={fechaCorta} height={240} />
            </div>
          )}

          {/* Todo lo vendido, por tipo */}
          <div className="card p-5">
            <p className="mb-3 font-display font-extrabold text-white">Lo que se vendió</p>
            {!grupos.length ? (
              <Empty title="No hubo ventas en este periodo" />
            ) : (
              <div className="grid gap-5 xl:grid-cols-2">
                {grupos.map(([tipo, filas]) => (
                  <div key={tipo}>
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-steel-400">{TIPOS[tipo] ?? tipo}</p>
                    <table className="table-base text-[13px]">
                      <tbody>
                        {filas.map((f) => (
                          <tr key={f.descripcion}>
                            <td className="text-steel-200">{f.descripcion}</td>
                            <td className="tnum text-right text-steel-400">× {f.cantidad}</td>
                            <td className="tnum text-right font-bold text-white">{money(f.monto)}</td>
                          </tr>
                        ))}
                        <tr>
                          <td className="font-bold text-steel-300">Total</td>
                          <td className="tnum text-right font-bold text-steel-300">× {filas.reduce((s, f) => s + f.cantidad, 0)}</td>
                          <td className="tnum text-right font-bold text-flame-300">{money(filas.reduce((s, f) => s + f.monto, 0))}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Lo que hay que pagarles a los entrenadores */}
          <div className="card p-5">
            <p className="flex items-center gap-2 font-display font-extrabold text-white">
              <Banknote className="h-5 w-5 text-flame-400" /> Por pagar a los entrenadores
            </p>
            <p className="mb-3 mt-1 text-xs text-steel-500">
              El dinero de personalizados y clases entra completo a la caja (la cajera lo entrega en su cierre). El sistema lo separa al cobrar: la parte del entrenador no cuenta como del gimnasio. Se le paga en el módulo
              Pagos: queda como «Entrega de personalizados / clases» y esos cobros quedan marcados como pagados.
            </p>
            {!porPagar.length ? (
              <Empty title="No hay nada por pagarles en este periodo" />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base text-[13px]">
                  <thead>
                    <tr>
                      <th>Entrenador</th>
                      <th className="text-right">Personalizados</th>
                      <th className="text-right">Clases (su parte)</th>
                      <th className="text-right">Total a pagar</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {porPagar.map((n) => (
                      <tr key={n.id}>
                        <td className="font-bold text-steel-100">{n.nombre}</td>
                        <td className="tnum text-right">
                          {n.personalizados.cantidad ? `${n.personalizados.montoTexto} (${n.personalizados.cantidad})` : '—'}
                          {n.personalizados.retenidos > 0 && <span className="block text-[11px] text-sky-300">+{n.personalizados.retenidoTexto} cuando terminen de pagar</span>}
                        </td>
                        <td className="tnum text-right">{n.clasesCobradas?.cantidad ? `${n.clasesCobradas.montoTexto} (${n.clasesCobradas.cantidad})` : '—'}</td>
                        <td className="tnum text-right font-bold text-flame-300">{pendiente(n) ? fmt(n.personalizados.monto + (n.clasesCobradas?.monto ?? 0) - (n.adelantos?.monto ?? 0), n.moneda) : '—'}
                          {(n.adelantos?.cantidad ?? 0) > 0 && <span className="block text-[11px] font-normal text-amber-300">ya se llevó {n.adelantos!.montoTexto}</span>}</td>
                        <td className="text-right">
                          {pendiente(n) > 0 && !n.pagos.length ? (
                            <Link to="/panel/pagos" className="btn-primary btn-sm">
                              <Banknote className="h-4 w-4" /> Ir a Pagos
                            </Link>
                          ) : n.pagos.length ? (
                            <span className="chip border-ok/30 bg-ok/10 text-ok" title={pendiente(n) ? 'Lo cobrado después de ese pago entra en el próximo' : undefined}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Pagado {n.pagos[0]!.totalTexto}
                            </span>
                          ) : (
                            <span className="chip border-ok/30 text-ok">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Al día
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Personalizados pagados en el periodo */}
          <div className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-display font-extrabold text-white">
                <Award className="h-5 w-5 text-flame-400" /> Personalizados pagados ({r.personalizados.length})
              </p>
              {pzEnt.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => setEntPz(null)} className={cx('chip cursor-pointer', !entPz ? 'border-flame-500/60 bg-flame-500/10 text-flame-300' : 'border-white/10 text-steel-400')}>
                    Todos
                  </button>
                  {pzEnt.map(([id, x]) => (
                    <button key={id} onClick={() => setEntPz(entPz === id ? null : id)} className={cx('chip cursor-pointer', entPz === id ? 'border-flame-500/60 bg-flame-500/10 text-flame-300' : 'border-white/10 text-steel-400')}>
                      {x.nombre} · {x.n} · {money(x.monto)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!pzLista.length ? (
              <Empty title="Nadie pagó personalizado en este periodo" />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base text-[13px]">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Cliente</th>
                      <th>Entrenador</th>
                      <th>Periodo</th>
                      <th>Pagado del … al …</th>
                      <th className="text-right">Pagó</th>
                      <th>Al entrenador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pzLista.map((p) => (
                      <tr key={p.id}>
                        <td className="text-steel-400">
                          {fechaHora(p.fecha)} <span className="text-steel-600">#{p.ticket}</span>
                        </td>
                        <td className="font-bold text-steel-100">{p.cliente}</td>
                        <td className="text-steel-300">{p.entrenador}</td>
                        <td className="text-steel-400">{p.periodo}</td>
                        <td className="text-steel-400">
                          {fecha(p.desde)} → {fecha(p.hasta)}
                        </td>
                        <td className="tnum text-right font-bold text-white">
                          {p.precioTexto}
                          {p.debe && <span className="block text-[11px] font-normal text-sky-300">debe saldo</span>}
                        </td>
                        <td>{p.pagadoEntrenador ? <span className="chip border-ok/30 text-ok">Pagado</span> : <span className="chip border-warn/30 text-warn">Por pagar</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Clases vendidas */}
          {r.clases.length > 0 && (
            <div className="card p-5">
              <p className="mb-3 flex items-center gap-2 font-display font-extrabold text-white">
                <CalendarClock className="h-5 w-5 text-flame-400" /> Clases vendidas
              </p>
              <div className="overflow-x-auto">
                <table className="table-base text-[13px]">
                  <thead>
                    <tr>
                      <th>Clase</th>
                      <th>Cuándo</th>
                      <th>Profesor</th>
                      <th className="text-right">Personas</th>
                      <th className="text-right">Vendido</th>
                      <th className="text-right">Profesor</th>
                      <th className="text-right">Gimnasio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.clases.map((c) => (
                      <tr key={c.id}>
                        <td className="font-bold text-steel-100">{c.nombre}</td>
                        <td className="text-steel-400">{fechaHora(c.cuando.replace(' ', 'T'))}</td>
                        <td className="text-steel-300">{c.profesor ?? <span className="text-steel-600">Sin asignar</span>}</td>
                        <td className="tnum text-right">{c.personas}</td>
                        <td className="tnum text-right text-white">{money(c.monto)}</td>
                        <td className="tnum text-right text-sky-200">{money(c.profesorMonto)}</td>
                        <td className="tnum text-right font-bold text-flame-300">{money(c.gimnasioMonto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-2">
            <div className="card p-5">
              <p className="mb-3 font-display font-extrabold text-white">Por método de pago</p>
              <table className="table-base">
                <tbody>
                  {r.metodos.map((m) => (
                    <tr key={m.nombre + m.moneda}>
                      <td className="font-bold text-steel-200">{m.nombre}</td>
                      <td className="text-right text-steel-500">{m.n} pago(s)</td>
                      <td className="tnum text-right font-bold text-white">
                        {fmt(m.montoMoneda, m.moneda)}
                        {m.moneda !== 'COP' && <span className="block text-xs font-normal text-steel-500">≈ {money(m.monto)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card p-5">
              <p className="mb-3 font-display font-extrabold text-white">Por cajera</p>
              <table className="table-base">
                <tbody>
                  {r.cajeros.map((c) => (
                    <tr key={c.nombre}>
                      <td className="font-bold text-steel-200">{c.nombre}</td>
                      <td className="text-right text-steel-500">{c.n} venta(s)</td>
                      <td className="tnum text-right font-bold text-white">{money(c.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {r.serie.length > 1 && (
            <div className="card p-5">
              <p className="mb-4 font-display font-extrabold text-white">Personas por día</p>
              <BarSerie data={r.serie} x="fecha" y="personas" nombre="Personas" color="#9AA1AC" allowDecimals={false} formatX={fechaCorta} height={200} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
