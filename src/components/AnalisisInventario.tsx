/**
 * ANÁLISIS DE INVENTARIO: lo que el supermercado mira para decidir.
 *  • Margen: cuánto le ganas a cada unidad y cuánto te dejó cada producto en el periodo.
 *  • Qué pedir: según lo que se vende por semana (sugerencia para cubrir 2 semanas + el mínimo).
 *  • Costos que subieron: con precio sugerido para mantener el margen (se aplica con un clic).
 *  • Vencimientos: lotes que se vencen pronto o ya se vencieron.
 *  • Merma (dañado, vencido, roto) separada de los faltantes del conteo.
 *  • Capital parado: lo que está en el estante y no se vende.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarX2, PackageX, Percent, ShoppingBasket, TrendingUp, Truck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { fecha, fechaHora, money } from '../lib/format';
import { Paginacion, Th, useTabla } from './Tabla';
import { cx, Empty, Loading, Stat, Tabs } from './ui';

interface CostoSubio {
  antes: number;
  ahora: number;
  pct: number;
  antesTexto: string;
  ahoraTexto: string;
  sugerido: number;
  sugeridoTexto: string;
  precioBajo: boolean;
}
interface ProdAnalisis {
  id: number;
  nombre: string;
  categoria: string;
  stock: number;
  minimo: number;
  costoTexto: string;
  precioTexto: string;
  gananciaUnidadTexto: string;
  margen: number | null;
  sinCosto: boolean;
  vendidas: number;
  porSemana: number;
  alcanzaDias: number | null;
  pedir: number;
  proveedor: string | null;
  gananciaRef: number;
  vendidoRef: number;
  valorCostoRef: number;
  ultimaVenta: string | null;
  costoSubio: CostoSubio | null;
  estado: 'agotado' | 'pedir' | 'quieto' | 'ok';
}
interface MovMerma {
  id: number;
  fecha: string;
  producto: string;
  productoId: number;
  cantidad: number;
  motivo: string;
  usuario: string | null;
  valorRef: number;
}
interface Grupo {
  unidades: number;
  ref: number;
  lista: MovMerma[];
}
interface Lote {
  id: number;
  productoId: number;
  producto: string;
  stock: number;
  lote: number;
  llego: string | null;
  vence: string;
  dias: number;
  vencido: boolean;
  proveedor: string | null;
}
interface Analisis {
  dias: number;
  desde: string;
  hasta: string;
  semanasPedido: number;
  productos: ProdAnalisis[];
  resumen: {
    productos: number;
    gananciaRef: number;
    vendidoRef: number;
    margenPromedio: number | null;
    agotados: number;
    porPedir: number;
    quietos: number;
    capitalParadoRef: number;
    costoSubio: number;
    precioBajo: number;
    sinCosto: number;
    vencen: number;
    vencidos: number;
  };
  pedido: ProdAnalisis[];
  quietos: ProdAnalisis[];
  vencimientos: Lote[];
  merma: Grupo;
  faltantes: Grupo;
  sobrantes: Grupo;
}

type Vista = 'margen' | 'pedido' | 'costos' | 'vencen' | 'merma';

export function AnalisisInventario() {
  const [dias, setDias] = useState<'14' | '28' | '90'>('28');
  const [vista, setVista] = useState<Vista>('margen');
  const { data: a, isLoading } = useQuery({ queryKey: ['inventario-analisis', dias], queryFn: () => api<Analisis>('/inventario/analisis', { query: { dias } }) });
  if (isLoading || !a) return <Loading />;
  const r = a.resumen;
  return (
    <div className="space-y-5" data-testid="analisis-inventario">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-steel-400">
          Ventas de los últimos <b className="text-steel-200">{a.dias} días</b>. Merma y faltantes del mes ({fecha(a.desde)} – {fecha(a.hasta)}).
        </p>
        <Tabs value={dias} onChange={setDias} items={[{ value: '14', label: '14 días' }, { value: '28', label: '4 semanas' }, { value: '90', label: '3 meses' }]} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat accent label="Te dejaron los productos" value={money(r.gananciaRef)} icon={<TrendingUp className="h-5 w-5" />} hint={`vendiste ${money(r.vendidoRef)}${r.margenPromedio !== null ? ` · margen ${r.margenPromedio}%` : ''}`} />
        <Stat label="Por pedir" value={<span className={r.porPedir ? 'text-warn' : ''}>{r.porPedir}</span>} icon={<Truck className="h-5 w-5" />} hint={`${r.agotados} agotado(s)`} />
        <Stat label="Costos que subieron" value={<span className={r.precioBajo ? 'text-bad' : ''}>{r.costoSubio}</span>} icon={<Percent className="h-5 w-5" />} hint={r.precioBajo ? `${r.precioBajo} con el precio por debajo del sugerido` : 'Precios al día'} />
        <Stat label="Merma del mes" value={<span className={a.merma.ref ? 'text-warn' : ''}>{money(a.merma.ref)}</span>} icon={<PackageX className="h-5 w-5" />} hint={`${a.merma.unidades} unidad(es) · faltantes ${money(a.faltantes.ref)}`} />
      </div>
      {(r.vencidos > 0 || r.vencen > 0) && (
        <button className="flex w-full items-center gap-3 rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-left text-sm text-warn" onClick={() => setVista('vencen')}>
          <CalendarX2 className="h-5 w-5 shrink-0" />
          {r.vencidos > 0 && <b>{r.vencidos} lote(s) vencido(s) con unidades en el estante.</b>} {r.vencen > 0 && <span>{r.vencen} lote(s) se vencen en los próximos 30 días.</span>}
        </button>
      )}
      <Tabs
        value={vista}
        onChange={setVista}
        items={[
          { value: 'margen', label: 'Margen por producto' },
          { value: 'pedido', label: `Qué pedir (${a.pedido.length})` },
          { value: 'costos', label: `Costos que subieron (${r.costoSubio})` },
          { value: 'vencen', label: `Vencimientos (${a.vencimientos.length})` },
          { value: 'merma', label: 'Merma y faltantes' },
        ]}
      />
      {vista === 'margen' && <Margen a={a} />}
      {vista === 'pedido' && <Pedido a={a} />}
      {vista === 'costos' && <Costos a={a} />}
      {vista === 'vencen' && <Vencimientos lotes={a.vencimientos} />}
      {vista === 'merma' && <Merma a={a} />}
    </div>
  );
}

const ESTADO: Record<ProdAnalisis['estado'], { label: string; cls: string }> = {
  agotado: { label: 'Agotado', cls: 'border-bad/30 text-bad' },
  pedir: { label: 'Pedir', cls: 'border-warn/30 text-warn' },
  quieto: { label: 'No se vende', cls: 'border-white/10 text-steel-500' },
  ok: { label: 'Bien', cls: 'border-ok/30 text-ok' },
};

function Margen({ a }: { a: Analisis }) {
  const t = useTabla(
    a.productos,
    {
      nombre: { label: 'Producto', valor: (p) => p.nombre },
      margen: { label: 'Margen', valor: (p) => p.margen ?? -1 },
      vendidas: { label: 'Vendidas', valor: (p) => p.vendidas },
      ganancia: { label: 'Te dejó', valor: (p) => p.gananciaRef },
      stock: { label: 'Hay', valor: (p) => p.stock },
    },
    { id: 'analisis-margen', orden: { col: 'ganancia', dir: 'desc' } },
  );
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="table-base text-[13px]">
          <thead>
            <tr>
              <th><Th t={t} col="nombre" /></th>
              <th className="text-right">Costo → precio</th>
              <th className="text-right"><Th t={t} col="margen">Margen</Th></th>
              <th className="text-right"><Th t={t} col="vendidas">Vendidas</Th></th>
              <th className="text-right"><Th t={t} col="ganancia">Te dejó</Th></th>
              <th className="text-right"><Th t={t} col="stock">Hay</Th></th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {t.visibles.map((p) => (
              <tr key={p.id} data-testid="fila-margen">
                <td>
                  <p className="font-bold text-steel-100">{p.nombre}</p>
                  <p className="text-xs text-steel-500">{p.categoria}</p>
                </td>
                <td className="tnum text-right text-steel-400">
                  {p.sinCosto ? <span className="text-warn">sin costo</span> : p.costoTexto} → <span className="text-steel-200">{p.precioTexto}</span>
                  <span className="block text-[11px] text-steel-500">gana {p.gananciaUnidadTexto} c/u</span>
                </td>
                <td className={cx('tnum text-right font-bold', p.margen === null ? 'text-steel-600' : p.margen < 15 ? 'text-bad' : p.margen < 30 ? 'text-warn' : 'text-ok')}>{p.margen === null ? '—' : `${p.margen}%`}</td>
                <td className="tnum text-right text-steel-300">
                  {p.vendidas}
                  {p.porSemana > 0 && <span className="block text-[11px] text-steel-500">{p.porSemana}/semana</span>}
                </td>
                <td className="tnum text-right font-bold text-steel-100">{money(p.gananciaRef)}</td>
                <td className="tnum text-right text-steel-300">
                  {p.stock}
                  {p.alcanzaDias !== null && <span className="block text-[11px] text-steel-500">alcanza {p.alcanzaDias} día(s)</span>}
                </td>
                <td>
                  <span className={cx('chip', ESTADO[p.estado].cls)}>{ESTADO[p.estado].label}</span>
                  {p.costoSubio && <span className="chip ml-1 border-bad/30 text-bad">costo +{p.costoSubio.pct}%</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Paginacion t={t} />
    </div>
  );
}

function Pedido({ a }: { a: Analisis }) {
  if (!a.pedido.length) return <Empty icon={<ShoppingBasket className="h-7 w-7" />} title="No hay que pedir nada" hint="Con lo que se vende por semana, lo que hay en el estante alcanza." />;
  // Agrupado por el último proveedor, para armar el pedido de cada uno
  const grupos = new Map<string, ProdAnalisis[]>();
  for (const p of a.pedido) grupos.set(p.proveedor ?? 'Sin proveedor registrado', [...(grupos.get(p.proveedor ?? 'Sin proveedor registrado') ?? []), p]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-steel-400">
        Sugerencia para cubrir <b className="text-steel-200">{a.semanasPedido} semanas</b> de ventas y dejar el mínimo de reserva. Agrupado por el último proveedor al que se le compró.
      </p>
      {[...grupos.entries()].map(([prov, ps]) => (
        <div key={prov} className="card overflow-hidden" data-testid="pedido-proveedor">
          <p className="flex items-center gap-2 border-b border-white/[0.06] px-5 py-3 font-display font-extrabold text-white">
            <Truck className="h-4 w-4 text-flame-400" /> {prov}
          </p>
          <table className="table-base text-[13px]">
            <thead>
              <tr>
                <th>Producto</th>
                <th className="text-right">Hay</th>
                <th className="text-right">Se venden</th>
                <th className="text-right">Alcanza</th>
                <th className="text-right">Pedir</th>
              </tr>
            </thead>
            <tbody>
              {ps.map((p) => (
                <tr key={p.id} data-testid="fila-pedido">
                  <td className="font-bold text-steel-100">{p.nombre}</td>
                  <td className={cx('tnum text-right', p.stock <= 0 ? 'text-bad' : 'text-steel-300')}>{p.stock}</td>
                  <td className="tnum text-right text-steel-400">{p.porSemana}/semana</td>
                  <td className={cx('tnum text-right', (p.alcanzaDias ?? 0) <= 3 ? 'text-bad' : 'text-warn')}>{p.alcanzaDias === null ? '—' : p.alcanzaDias === 0 ? 'Agotado' : `${p.alcanzaDias} día(s)`}</td>
                  <td className="tnum text-right font-wide text-lg text-flame-300">{p.pedir}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Costos({ a }: { a: Analisis }) {
  const qc = useQueryClient();
  const lista = a.productos.filter((p) => p.costoSubio).sort((x, y) => Number(y.costoSubio!.precioBajo) - Number(x.costoSubio!.precioBajo) || y.costoSubio!.pct - x.costoSubio!.pct);
  const aplicar = useMutation({
    mutationFn: (p: ProdAnalisis) => api(`/productos/${p.id}`, { method: 'PUT', body: { precio: p.costoSubio!.sugerido } }),
    onSuccess: (_r, p) => {
      toast.success(`${p.nombre}: ahora se vende a ${p.costoSubio!.sugeridoTexto}`);
      ['inventario-analisis', 'productos', 'catalogo'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!lista.length) return <Empty icon={<Percent className="h-7 w-7" />} title="Ningún proveedor subió el costo" hint="Se compara la última factura de cada producto con la anterior." />;
  return (
    <div className="card overflow-hidden">
      <table className="table-base text-[13px]">
        <thead>
          <tr>
            <th>Producto</th>
            <th className="text-right">Costo antes → ahora</th>
            <th className="text-right">Precio de venta</th>
            <th className="text-right">Sugerido (mismo margen)</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id} data-testid="fila-costo">
              <td>
                <p className="font-bold text-steel-100">{p.nombre}</p>
                {p.proveedor && <p className="text-xs text-steel-500">{p.proveedor}</p>}
              </td>
              <td className="tnum text-right text-steel-400">
                {p.costoSubio!.antesTexto} → <b className="text-bad">{p.costoSubio!.ahoraTexto}</b>
                <span className="block text-[11px] font-bold text-bad">+{p.costoSubio!.pct}%</span>
              </td>
              <td className={cx('tnum text-right', p.costoSubio!.precioBajo ? 'text-warn' : 'text-steel-200')}>
                {p.precioTexto}
                <span className="block text-[11px] text-steel-500">margen {p.margen ?? '—'}%</span>
              </td>
              <td className="tnum text-right font-bold text-ok">{p.costoSubio!.sugeridoTexto}</td>
              <td className="text-right">
                {p.costoSubio!.precioBajo ? (
                  <button className="btn-primary btn-sm" disabled={aplicar.isPending} onClick={() => aplicar.mutate(p)} data-testid="aplicar-precio">
                    Usar {p.costoSubio!.sugeridoTexto}
                  </button>
                ) : (
                  <span className="chip border-ok/30 text-ok">Precio al día</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Vencimientos({ lotes }: { lotes: Lote[] }) {
  if (!lotes.length) return <Empty icon={<CalendarX2 className="h-7 w-7" />} title="Nada por vencer" hint="Al cargar una factura o una entrada puedes poner la fecha de vencimiento de cada producto (proteínas, bebidas…)." />;
  return (
    <div className="space-y-2">
      {lotes.map((l) => (
        <div key={l.id} className={cx('flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3', l.vencido ? 'border-bad/30 bg-bad/[0.05]' : l.dias <= 7 ? 'border-warn/30 bg-warn/[0.05]' : 'border-white/[0.06]')} data-testid="lote-vence">
          <CalendarX2 className={cx('h-5 w-5', l.vencido ? 'text-bad' : 'text-warn')} />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-steel-100">{l.producto}</p>
            <p className="text-xs text-steel-500">
              Llegaron {l.lote}
              {l.llego && ` el ${fecha(l.llego)}`}
              {l.proveedor && ` · ${l.proveedor}`} · hoy hay {l.stock} en el estante
            </p>
          </div>
          <p className={cx('text-right text-sm font-bold', l.vencido ? 'text-bad' : 'text-warn')}>
            {l.vencido ? `Vencido hace ${-l.dias} día(s)` : l.dias === 0 ? 'Vence hoy' : `Vence en ${l.dias} día(s)`}
            <span className="block text-xs font-normal text-steel-500">{fecha(l.vence)}</span>
          </p>
        </div>
      ))}
      <p className="text-xs text-steel-500">Si ya se vendieron o se sacaron, no hay que hacer nada. Si están vencidos en el estante, sácalos con «Salida» (quedan como merma).</p>
    </div>
  );
}

function Merma({ a }: { a: Analisis }) {
  const Bloque = ({ titulo, g, hint, cls, testid }: { titulo: string; g: Grupo; hint: string; cls: string; testid: string }) => (
    <div className="card p-5" data-testid={testid}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display font-extrabold text-white">{titulo}</p>
        <p className={cx('tnum font-wide text-xl', cls)}>{money(g.ref)}</p>
      </div>
      <p className="mb-3 text-xs text-steel-500">
        {g.unidades} unidad(es) · {hint}
      </p>
      {g.lista.length === 0 ? (
        <p className="text-sm text-steel-500">Nada este mes.</p>
      ) : (
        <div className="space-y-1.5">
          {g.lista.slice(0, 12).map((m) => (
            <div key={m.id} className="flex items-center gap-3 text-sm">
              <span className="tnum w-10 text-right font-bold text-steel-300">{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-steel-200">{m.producto}</p>
                <p className="truncate text-xs text-steel-500">
                  {m.motivo} · {fechaHora(m.fecha)}
                  {m.usuario && ` · ${m.usuario}`}
                </p>
              </div>
              <span className="tnum text-xs text-steel-400">{money(m.valorRef)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Bloque titulo="Merma" g={a.merma} hint="dañado, vencido, roto o consumo interno (se sabe por qué salió)" cls="text-warn" testid="bloque-merma" />
      <Bloque titulo="Faltantes del conteo" g={a.faltantes} hint="lo que no apareció al contar (no se sabe por qué)" cls="text-bad" testid="bloque-faltantes" />
      {a.sobrantes.unidades > 0 && <Bloque titulo="Sobrantes del conteo" g={a.sobrantes} hint="apareció más de lo que decía el sistema" cls="text-ok" testid="bloque-sobrantes" />}
      {a.quietos.length > 0 && (
        <div className="card p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="flex items-center gap-2 font-display font-extrabold text-white">
              <AlertTriangle className="h-4 w-4 text-steel-400" /> Capital parado
            </p>
            <p className="tnum font-wide text-xl text-steel-200">{money(a.resumen.capitalParadoRef)}</p>
          </div>
          <p className="mb-3 text-xs text-steel-500">{a.resumen.quietos} producto(s) con unidades que no se vendieron en {a.dias} días (valor a costo)</p>
          <div className="space-y-1 text-sm">
            {a.quietos.slice(0, 10).map((p) => (
              <p key={p.id} className="flex justify-between gap-3">
                <span className="truncate text-steel-300">
                  {p.nombre} <span className="text-xs text-steel-500">· {p.stock} u.</span>
                </span>
                <span className="tnum text-steel-400">{money(p.valorCostoRef)}</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
