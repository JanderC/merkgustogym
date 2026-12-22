/**
 * RENDIMIENTO: cómo va creciendo el negocio, mes a mes (el "cuadro aparte" del supermercado, automático).
 * Lo que entró al gimnasio y lo que le quedó, cada línea de negocio, los clientes y la proyección del mes.
 * Cada gráfica muestra UNA medida; la tabla de abajo tiene todos los números.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, CalendarRange, HandCoins, Minus, Scale, Target, TrendingUp, Trophy, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarSerie } from '../../components/charts';
import { cx, Loading, PageHeader, Stat, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { fecha, money } from '../../lib/format';

interface Lineas {
  planes: number;
  productos: number;
  clases: number;
  abonos: number;
  otros: number;
  fiado: number;
}
interface Mes {
  mes: string;
  etiqueta: string;
  parcial: boolean;
  desde: string;
  hasta: string;
  entro: number;
  utilidad: number;
  margen: number;
  gastos: number;
  costoProductos: number;
  ventas: number;
  lineas: Lineas;
  gananciaProductos: number;
  /** Dinero devuelto a clientes (ya restado de lo que entró) */
  devuelto?: number;
  personalizados: number;
  planesVendidos: number;
  clientes: { nuevos: number; entraron: number; activosInicio: number; activos: number; siguen: number; perdidos: number; retencion: number | null };
  porCliente: number;
  topPlanes: Array<{ nombre: string; cantidad: number; monto: number }>;
  topProductos: Array<{ nombre: string; cantidad: number; vendido: number; ganancia: number; pct: number; sinCosto: boolean }>;
  gastosLista: Array<{ categoria: string; monto: number }>;
}
interface Comparacion {
  desde: string;
  hasta: string;
  entro: number;
  utilidad: number;
  clientesNuevos: number;
  planesVendidos: number;
  varEntro: number | null;
  varUtilidad: number | null;
  varNuevos: number | null;
  varPlanes: number | null;
  hayDatos: boolean;
}
interface Rendimiento {
  hoy: string;
  meses: Mes[];
  actual: Mes & { proyeccion: { entro: number; utilidad: number; dias: number; diasMes: number }; vsMesAnterior: Comparacion; vsAnioAnterior: Comparacion };
  mejorMes: { mes: string; etiqueta: string; entro: number } | null;
  cuentas?: Cuentas;
}
interface Cuentas {
  debo: {
    totalRef: number;
    texto: string;
    mercanciaRef: number;
    cuentasRef: number;
    vencidoRef: number;
    vencidas: number;
    vencePronto: { cantidad: number; ref: number; dias: number };
    acreedores: number;
    top: Array<{ acreedor: string; ref: number; vencidas: number }>;
  };
  meDeben: { totalRef: number; texto: string; clientes: number; viejasRef: number; viejas: number; top: Array<{ cliente: string; ref: number; desde: string }> };
  balance: number;
}

/** Hoy: cuánto debo y cuánto me deben, lado a lado. */
function CuadroCuentas({ c }: { c: Cuentas }) {
  const { debo, meDeben } = c;
  return (
    <section className="card p-5" data-testid="cuadro-cuentas">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-white">
          <Scale className="h-5 w-5 text-flame-400" /> Cuánto debo y cuánto me deben
        </h3>
        <p className={cx('tnum text-sm font-bold', c.balance >= 0 ? 'text-ok' : 'text-bad')}>
          Balance: {c.balance >= 0 ? '+' : '−'}
          {money(Math.abs(c.balance))}
          <span className="ml-1 font-normal text-steel-500">{c.balance >= 0 ? '(te deben más de lo que debes)' : '(debes más de lo que te deben)'}</span>
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {/* Lo que debo */}
        <div className="rounded-2xl border border-bad/25 bg-bad/[0.04] p-4" data-testid="cuanto-debo">
          <p className="label text-bad">Debo</p>
          <p className="tnum mt-1 font-wide text-3xl text-white">{money(debo.totalRef)}</p>
          <p className="text-xs text-steel-500">{!debo.texto ? 'No debes nada' : debo.texto.includes('+') || debo.texto !== money(debo.totalRef) ? debo.texto : `${debo.acreedores} acreedor(es)`}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <p className="rounded-lg bg-ink-950/40 p-2 text-steel-400">
              Mercancía <b className="tnum block text-sm text-steel-100">{money(debo.mercanciaRef)}</b>
            </p>
            <p className="rounded-lg bg-ink-950/40 p-2 text-steel-400">
              Otras cuentas <b className="tnum block text-sm text-steel-100">{money(debo.cuentasRef)}</b>
            </p>
          </div>
          {(debo.vencidas > 0 || debo.vencePronto.cantidad > 0) && (
            <p className="mt-2 text-xs font-bold">
              {debo.vencidas > 0 && <span className="text-bad">{debo.vencidas} vencida(s): {money(debo.vencidoRef)}</span>}
              {debo.vencidas > 0 && debo.vencePronto.cantidad > 0 && ' · '}
              {debo.vencePronto.cantidad > 0 && <span className="text-warn">{debo.vencePronto.cantidad} vence(n) en {debo.vencePronto.dias} días: {money(debo.vencePronto.ref)}</span>}
            </p>
          )}
          {debo.top.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {debo.top.map((x) => (
                <li key={x.acreedor} className="flex justify-between gap-3">
                  <span className="truncate text-steel-300">
                    {x.acreedor}
                    {x.vencidas > 0 && <span className="ml-1 text-xs text-bad">· vencida</span>}
                  </span>
                  <span className="tnum font-bold text-steel-100">{money(x.ref)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/panel/por-pagar" className="mt-3 inline-block text-xs font-bold text-flame-400 hover:text-flame-300">
            Ver lo que debemos ({debo.acreedores}) →
          </Link>
        </div>
        {/* Lo que me deben */}
        <div className="rounded-2xl border border-ok/25 bg-ok/[0.04] p-4" data-testid="cuanto-me-deben">
          <p className="label flex items-center gap-1.5 text-ok">
            <HandCoins className="h-3.5 w-3.5" /> Me deben
          </p>
          <p className="tnum mt-1 font-wide text-3xl text-white">{money(meDeben.totalRef)}</p>
          <p className="text-xs text-steel-500">{meDeben.clientes ? `${meDeben.clientes} cliente(s) con saldo pendiente · ${meDeben.texto}` : 'Nadie te debe'}</p>
          {meDeben.viejas > 0 && (
            <p className="mt-2 text-xs font-bold text-warn">
              {meDeben.viejas} cliente(s) deben desde hace más de 30 días: {money(meDeben.viejasRef)}
            </p>
          )}
          {meDeben.top.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {meDeben.top.map((x) => (
                <li key={x.cliente + x.desde} className="flex justify-between gap-3">
                  <span className="truncate text-steel-300">
                    {x.cliente} <span className="text-xs text-steel-500">· desde {fecha(x.desde)}</span>
                  </span>
                  <span className="tnum font-bold text-steel-100">{money(x.ref)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/panel/finanzas" className="mt-3 inline-block text-xs font-bold text-flame-400 hover:text-flame-300">
            Ver deudas de clientes →
          </Link>
        </div>
      </div>
    </section>
  );
}

const LINEAS: Array<{ k: keyof Lineas; nombre: string }> = [
  { k: 'planes', nombre: 'Planes y membresías' },
  { k: 'productos', nombre: 'Productos (tienda)' },
  { k: 'clases', nombre: 'Clases (parte del gym)' },
  { k: 'abonos', nombre: 'Abonos a deudas' },
  { k: 'otros', nombre: 'Otros ingresos' },
];
const corto = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toLocaleString('es-VE', { maximumFractionDigits: 1 })} M` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)} mil` : String(Math.round(n)));

/** Flecha y % contra el periodo anterior */
function Variacion({ v, sufijo = 'vs. mes pasado' }: { v: number | null; sufijo?: string }) {
  if (v === null) return <span className="text-xs text-steel-500">sin dato para comparar</span>;
  const Icono = v > 0 ? ArrowUpRight : v < 0 ? ArrowDownRight : Minus;
  return (
    <span className={cx('inline-flex items-center gap-1 text-xs font-bold', v > 0 ? 'text-ok' : v < 0 ? 'text-bad' : 'text-steel-400')}>
      <Icono className="h-3.5 w-3.5" />
      {v > 0 ? '+' : ''}
      {v.toLocaleString('es-VE')}% <span className="font-normal text-steel-500">{sufijo}</span>
    </span>
  );
}

export default function RendimientoPage() {
  const [meses, setMeses] = useState<'6' | '12' | '24'>('12');
  const { data: r, isLoading } = useQuery({ queryKey: ['rendimiento', meses], queryFn: () => api<Rendimiento>('/dashboard/rendimiento', { query: { meses } }), staleTime: 60_000 });

  return (
    <div className="space-y-6">
      <PageHeader title="Rendimiento" kicker="Crecimiento del negocio" actions={<Tabs value={meses} onChange={setMeses} items={[{ value: '6', label: '6 meses' }, { value: '12', label: '12 meses' }, { value: '24', label: '24 meses' }]} />}>
        Cómo va creciendo el gimnasio mes a mes: lo que entró, lo que le quedó, cada línea de negocio y los clientes. Los personalizados y la parte de los profesores de las clases no cuentan (son de los entrenadores); las compras de mercancía tampoco (su costo entra cuando se vende).
      </PageHeader>
      {isLoading || !r ? <Loading /> : <Contenido r={r} />}
    </div>
  );
}

function Contenido({ r }: { r: Rendimiento }) {
  const a = r.actual;
  const ant = a.vsMesAnterior;
  const anio = a.vsAnioAnterior;
  const serie = r.meses.map((m) => ({ ...m, utilidadMes: m.utilidad, activos: m.clientes.activos, nuevos: m.clientes.nuevos }));
  const totalLineas = LINEAS.reduce((s, l) => s + Math.max(0, a.lineas[l.k]), 0);

  return (
    <>
      {/* El mes en curso */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat accent label={`Entró en ${a.etiqueta} (al día ${a.proyeccion.dias})`} value={money(a.entro)} icon={<Wallet className="h-5 w-5" />} hint={<Variacion v={ant.varEntro} sufijo={`vs. 1–${a.proyeccion.dias} del mes pasado`} />} />
        <Stat label="Le quedó (utilidad)" value={<span className={a.utilidad < 0 ? 'text-bad' : ''}>{money(a.utilidad)}</span>} icon={<TrendingUp className="h-5 w-5" />} hint={<>margen {a.margen}% · <Variacion v={ant.varUtilidad} sufijo="" /></>} />
        <Stat label="Si sigue así, cierra el mes en" value={money(a.proyeccion.entro)} icon={<Target className="h-5 w-5" />} hint={`utilidad estimada ${money(a.proyeccion.utilidad)} · ${a.proyeccion.diasMes - a.proyeccion.dias} día(s) por delante`} />
        <Stat label="Clientes al día" value={a.clientes.activos} icon={<Users className="h-5 w-5" />} hint={<>{a.clientes.nuevos} nuevo(s) este mes · <Variacion v={ant.varNuevos} sufijo="nuevos" /></>} />
      </div>

      {r.cuentas && <CuadroCuentas c={r.cuentas} />}

      {/* Comparaciones */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Comparar titulo="Contra el mes pasado" sub={`${fecha(ant.desde)} – ${fecha(ant.hasta)} (mismos días)`} c={ant} actual={a} />
        <Comparar titulo="Contra el año pasado" sub={`${fecha(anio.desde)} – ${fecha(anio.hasta)}`} c={anio} actual={a} />
        <div className="card p-5">
          <p className="flex items-center gap-2 font-display font-extrabold text-white">
            <Trophy className="h-4 w-4 text-flame-400" /> Récords
          </p>
          <div className="mt-3 space-y-2 text-sm">
            {r.mejorMes ? (
              <p className="text-steel-300">
                Mejor mes completo: <b className="text-white">{r.mejorMes.etiqueta}</b> con <b className="text-white">{money(r.mejorMes.entro)}</b>
                {a.proyeccion.entro > r.mejorMes.entro && <span className="block text-ok">A este ritmo, este mes lo supera.</span>}
              </p>
            ) : (
              <p className="text-steel-400">Todavía no hay un mes completo para comparar.</p>
            )}
            <p className="text-steel-300">
              Cada cliente al día deja en promedio <b className="text-white">{money(a.porCliente)}</b> este mes.
            </p>
            {a.clientes.retencion !== null && (
              <p className="text-steel-300">
                De los {a.clientes.activosInicio} que estaban al día el 1.º, siguen <b className="text-white">{a.clientes.siguen}</b> ({a.clientes.retencion}%).
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Evolución: una medida por gráfica */}
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="card p-5">
          <p className="font-display font-extrabold text-white">Lo que entró al gimnasio</p>
          <p className="mb-4 text-xs text-steel-500">Por mes · el último va hasta hoy</p>
          <BarSerie data={serie} x="etiqueta" y="entro" nombre="Entró" formatY={corto} />
        </div>
        <div className="card p-5">
          <p className="font-display font-extrabold text-white">Lo que le quedó (utilidad)</p>
          <p className="mb-4 text-xs text-steel-500">Entró − costo de lo vendido − gastos</p>
          <BarSerie data={serie} x="etiqueta" y="utilidadMes" nombre="Utilidad" color="#FFB766" formatY={corto} />
        </div>
        <div className="card p-5">
          <p className="font-display font-extrabold text-white">Clientes al día</p>
          <p className="mb-4 text-xs text-steel-500">Con membresía vigente al cierre de cada mes</p>
          <BarSerie data={serie} x="etiqueta" y="activos" nombre="Clientes al día" allowDecimals={false} />
        </div>
        <div className="card p-5">
          <p className="font-display font-extrabold text-white">Clientes nuevos</p>
          <p className="mb-4 text-xs text-steel-500">Registrados cada mes</p>
          <BarSerie data={serie} x="etiqueta" y="nuevos" nombre="Clientes nuevos" color="#FFB766" allowDecimals={false} />
        </div>
      </div>

      {/* Líneas de negocio del mes */}
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <div className="card p-5">
          <p className="font-display font-extrabold text-white">De dónde viene la plata · {a.etiqueta}</p>
          <p className="mb-4 text-xs text-steel-500">Cada línea de negocio y su parte de lo vendido</p>
          <div className="space-y-3">
            {LINEAS.filter((l) => a.lineas[l.k] !== 0).map((l) => {
              const v = a.lineas[l.k];
              const pct = totalLineas > 0 ? Math.round((Math.max(0, v) / totalLineas) * 100) : 0;
              const antes = r.meses.length > 1 ? r.meses[r.meses.length - 2]!.lineas[l.k] : 0;
              return (
                <div key={l.k} data-testid="linea-negocio">
                  <div className="mb-1 flex items-baseline gap-2 text-sm">
                    <span className="flex-1 text-steel-200">{l.nombre}</span>
                    <span className="text-xs text-steel-500">{pct}%</span>
                    <span className="tnum shrink-0 whitespace-nowrap text-right font-bold text-white">{money(v)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.05]">
                    <div className="h-full rounded-full bg-flame-500" style={{ width: `${pct}%` }} />
                  </div>
                  {r.meses.length > 1 && <p className="mt-0.5 text-[11px] text-steel-500">mes completo anterior: {money(antes)}</p>}
                </div>
              );
            })}
            {a.lineas.fiado < 0 && (
              <p className="border-t border-white/[0.06] pt-2 text-sm text-warn">
                Quedó fiado (vendido sin cobrar): <b className="tnum">{money(a.lineas.fiado)}</b>
              </p>
            )}
            {a.personalizados > 0 && (
              <p className="text-xs text-steel-500">
                Aparte, personalizados cobrados para los entrenadores: <b className="text-steel-300">{money(a.personalizados)}</b> (no es del gimnasio)
              </p>
            )}
          </div>
        </div>
        <div className="space-y-4">
          <div className="card p-5">
            <p className="font-display font-extrabold text-white">Planes más vendidos · {a.etiqueta}</p>
            <div className="mt-3 space-y-1.5">
              {a.topPlanes.length === 0 && <p className="text-sm text-steel-400">Sin planes vendidos este mes.</p>}
              {a.topPlanes.map((p) => (
                <div key={p.nombre} className="flex items-center gap-3 text-sm">
                  <span className="flex-1 truncate text-steel-200">{p.nombre}</span>
                  <span className="shrink-0 text-xs text-steel-500">×{p.cantidad}</span>
                  <span className="tnum shrink-0 whitespace-nowrap text-right font-bold text-white">{money(p.monto)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <p className="font-display font-extrabold text-white">Productos que más dejan · {a.etiqueta}</p>
            <div className="mt-3 space-y-1.5">
              {a.topProductos.length === 0 && <p className="text-sm text-steel-400">Sin productos vendidos este mes.</p>}
              {a.topProductos.map((p) => (
                <div key={p.nombre} className="flex items-center gap-3 text-sm">
                  <span className="flex-1 truncate text-steel-200">{p.nombre}</span>
                  <span className="shrink-0 text-xs text-steel-500">×{p.cantidad}</span>
                  <span className="tnum shrink-0 whitespace-nowrap text-right font-bold text-white">{p.sinCosto ? <span className="text-xs font-normal text-warn">sin costo cargado</span> : `${money(p.ganancia)} · ${p.pct}%`}</span>
                </div>
              ))}
            </div>
          </div>
          {a.gastosLista.length > 0 && (
            <div className="card p-5">
              <p className="font-display font-extrabold text-white">Gastos del mes</p>
              <div className="mt-3 space-y-1.5">
                {a.gastosLista.map((g) => (
                  <div key={g.categoria} className="flex items-center gap-3 text-sm">
                    <span className="flex-1 truncate text-steel-200">{g.categoria}</span>
                    <span className="tnum shrink-0 whitespace-nowrap text-right font-bold text-bad">{money(g.monto)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Todos los números */}
      <div className="card overflow-hidden">
        <p className="flex items-center gap-2 p-5 pb-3 font-display font-extrabold text-white">
          <CalendarRange className="h-4 w-4 text-flame-500" /> Mes a mes
        </p>
        <div className="overflow-x-auto">
          <table className="table-base text-[13px] [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap" data-testid="tabla-meses">
            <thead>
              <tr>
                <th>Mes</th>
                <th className="text-right">Entró</th>
                <th className="text-right">Crec.</th>
                <th className="text-right">Planes</th>
                <th className="text-right">Productos</th>
                <th className="text-right">Clases</th>
                <th className="text-right">Gastos</th>
                <th className="text-right">Utilidad</th>
                <th className="text-right">Margen</th>
                <th className="text-right">Al día</th>
                <th className="text-right">Nuevos</th>
                <th className="text-right">Siguen</th>
                <th className="text-right">Entraron</th>
              </tr>
            </thead>
            <tbody>
              {[...r.meses].reverse().map((m, i, arr) => {
                const previo = arr[i + 1];
                const crec = previo && previo.entro > 0 && !m.parcial ? Math.round(((m.entro - previo.entro) / previo.entro) * 100) : null;
                return (
                  <tr key={m.mes}>
                    <td className="font-bold text-steel-100">
                      {m.etiqueta}
                      {m.parcial && <span className="ml-1 text-[11px] font-normal text-flame-400">en curso</span>}
                    </td>
                    <td className="tnum text-right font-bold text-white">{money(m.entro)}</td>
                    <td className={cx('tnum text-right', crec === null ? 'text-steel-600' : crec >= 0 ? 'text-ok' : 'text-bad')}>{crec === null ? '—' : `${crec > 0 ? '+' : ''}${crec}%`}</td>
                    <td className="tnum text-right text-steel-300">{money(m.lineas.planes)}</td>
                    <td className="tnum text-right text-steel-300">{money(m.lineas.productos)}</td>
                    <td className="tnum text-right text-steel-300">{money(m.lineas.clases)}</td>
                    <td className="tnum text-right text-steel-400">{money(m.gastos)}</td>
                    <td className={cx('tnum text-right font-bold', m.utilidad < 0 ? 'text-bad' : 'text-steel-100')}>{money(m.utilidad)}</td>
                    <td className="tnum text-right text-steel-400">{m.margen}%</td>
                    <td className="tnum text-right text-steel-300">{m.clientes.activos}</td>
                    <td className="tnum text-right text-steel-300">{m.clientes.nuevos}</td>
                    <td className="tnum text-right text-steel-400">{m.clientes.retencion === null ? '—' : `${m.clientes.retencion}%`}</td>
                    <td className="tnum text-right text-steel-400">{m.clientes.entraron}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 pb-4 pt-2 text-[11px] text-steel-500">
          “Crec.” compara cada mes completo con el anterior. “Siguen”: de los clientes al día el 1.º del mes, cuántos seguían al día al final. “Entraron”: personas distintas que pasaron por el lector.
        </p>
      </div>
    </>
  );
}

function Comparar({ titulo, sub, c, actual }: { titulo: string; sub: string; c: Comparacion; actual: Rendimiento['actual'] }) {
  return (
    <div className="card p-5">
      <p className="font-display font-extrabold text-white">{titulo}</p>
      <p className="text-xs text-steel-500">{sub}</p>
      {!c.hayDatos ? (
        <p className="mt-3 text-sm text-steel-400">No hay ventas registradas en esas fechas para comparar.</p>
      ) : (
        <div className="mt-3 space-y-2 text-sm">
          <Fila nombre="Entró" antes={money(c.entro)} ahora={money(actual.entro)} v={c.varEntro} />
          <Fila nombre="Utilidad" antes={money(c.utilidad)} ahora={money(actual.utilidad)} v={c.varUtilidad} />
          <Fila nombre="Planes vendidos" antes={String(c.planesVendidos)} ahora={String(actual.planesVendidos)} v={c.varPlanes} />
          <Fila nombre="Clientes nuevos" antes={String(c.clientesNuevos)} ahora={String(actual.clientes.nuevos)} v={c.varNuevos} />
        </div>
      )}
    </div>
  );
}

function Fila({ nombre, antes, ahora, v }: { nombre: string; antes: string; ahora: string; v: number | null }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-steel-300">{nombre}</span>
      <span className="tnum whitespace-nowrap text-xs text-steel-500">{antes} →</span>
      <span className="tnum whitespace-nowrap font-bold text-white">{ahora}</span>
      <span className="w-16 shrink-0 whitespace-nowrap text-right">
        <Variacion v={v} sufijo="" />
      </span>
    </div>
  );
}
