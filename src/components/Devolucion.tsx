/**
 * Devoluciones en caja (caja ciega: la cajera no ve tickets ni ventas).
 *  • Productos: escanea el código de barras o busca el producto, dice cuántos y si vuelve
 *    al estante o está dañado/vencido. El sistema busca solo la venta y devuelve lo que se pagó.
 *  • Plan o clase: busca al cliente y escoge qué le devuelve. El plan se anula (el lector deja
 *    de dejarlo entrar) y la clase libera el cupo.
 *  • El dinero sale de su caja como "Dinero devuelto"; queda a su nombre y administración recibe el aviso.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Barcode, CalendarX2, CheckCircle2, Dumbbell, HandCoins, Minus, PackageCheck, PackageX, Plus, Printer, ShoppingBasket, Trash2, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { fecha, fechaHora, hora } from '../lib/format';
import { useCatalogo } from '../lib/hooks';
import { esc, imprimir, tabla } from '../lib/imprimir';
import { convertir, fmt, INFO, MONEDAS, redondear, type Moneda } from '../lib/monedas';
import type { Producto } from '../lib/types';
import { SocioPicker } from './socios';
import { cx, Field, Modal } from './ui';

interface Hecha {
  id: number;
  tipo: 'productos' | 'plan' | 'clase';
  fecha: string;
  registro: string;
  cliente: string | null;
  metodo: string;
  montoTexto: string;
  sinCaja: boolean;
  motivo: string;
  vuelven: number;
  merma: number;
  items: Array<{ descripcion: string; cantidad: number; reingresa: boolean }>;
}
interface Cotizacion {
  montoTexto: string;
  monto: number;
}
interface PlanDev {
  ventaItemId: number;
  membresiaId: string;
  plan: string;
  desde: string;
  hasta: string;
  estado: string;
  moneda: Moneda;
  precio: number;
  diasTotal: number;
  diasUsados: number;
  proporcional: number;
  precioTexto: string;
  proporcionalTexto: string;
  personas: number;
}
interface ClaseDev {
  inscripcionId: number;
  ventaItemId: number;
  clase: string;
  inicio: string;
  moneda: Moneda;
  precio: number;
  precioTexto: string;
}
interface Devolvibles {
  cliente: string;
  dias: number;
  planes: PlanDev[];
  clases: ClaseDev[];
}
interface Linea {
  cantidad: number;
  danado: boolean;
}

const MOTIVOS_PRODUCTO = ['Se equivocó de producto', 'El cliente no lo quiso', 'Cobrado de más', 'Producto dañado', 'Producto vencido'];
const MOTIVOS_PLAN = ['Se mudó / no puede venir', 'Problema de salud', 'Se equivocó de plan', 'Cobrado de más', 'No está conforme'];
const METODOS = ['efectivo', 'pago_movil', 'nequi', 'bancolombia'];
const esDanado = (m: string) => /dañad|vencid|roto|malo/i.test(m);

function imprimirComprobante(h: Hecha) {
  const esProducto = h.tipo === 'productos';
  imprimir(
    `Comprobante de devolución #${h.id}`,
    `${h.cliente ? `${esc(h.cliente)} · ` : ''}${fechaHora(h.fecha)}`,
    `
    <div class="grid">
      <div class="caja">Dinero devuelto<b>${esc(h.montoTexto)}</b>${esc(h.metodo)}</div>
      ${
        esProducto
          ? `<div class="caja">Vuelven al estante<b>${h.vuelven}</b></div><div class="caja">Merma (dañado)<b>${h.merma}</b></div>`
          : `<div class="caja">${h.tipo === 'plan' ? 'Plan' : 'Clase'}<b>${h.tipo === 'plan' ? 'Anulado' : 'Cupo liberado'}</b></div>`
      }
    </div>
    <h2>${esProducto ? 'Productos devueltos' : 'Devuelto'}</h2>
    ${tabla(esProducto ? ['Producto', 'Cant.', 'Estado'] : ['Concepto', 'Cant.'], h.items.map((i) => (esProducto ? [i.descripcion, i.cantidad, i.reingresa ? 'Vuelve al estante' : 'Dañado / vencido'] : [i.descripcion, i.cantidad])), [1])}
    <p><b>Motivo:</b> ${esc(h.motivo)}</p>
    <p class="nota">Registró: ${esc(h.registro)}${h.sinCaja ? ' · el dinero salió de administración' : ''}</p>
    <div class="firmas"><div>Firma del cliente (recibí conforme)</div><div>${esc(h.registro)}</div></div>`,
  );
}

/** Buscador de productos: el lector de códigos escribe el código y da Enter. */
function BuscarProducto({ productos, onPick }: { productos: Producto[]; onPick: (p: Producto) => void }) {
  const [texto, setTexto] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const t = texto.trim().toLowerCase();
  const sugeridos = t.length < 2 ? [] : productos.filter((p) => p.nombre.toLowerCase().includes(t) || (p.codigoBarras ?? '').toLowerCase() === t).slice(0, 6);
  const elegir = (p: Producto) => {
    onPick(p);
    setTexto('');
    ref.current?.focus();
  };
  return (
    <div className="relative">
      <Barcode className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-steel-500" />
      <input
        ref={ref}
        className="input h-14 rounded-2xl pl-12 text-base"
        placeholder="Escanea el código o escribe el producto…"
        value={texto}
        autoFocus
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const exacto = productos.find((p) => p.codigoBarras && p.codigoBarras.toLowerCase() === t);
          const p = exacto ?? (sugeridos.length === 1 ? sugeridos[0] : undefined);
          if (p) elegir(p);
          else if (t) toast.error(sugeridos.length ? 'Escoge el producto de la lista' : 'No hay ningún producto con ese código o nombre');
        }}
        data-testid="buscar-producto-devolucion"
      />
      {sugeridos.length > 0 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-white/10 bg-ink-900 shadow-xl">
          {sugeridos.map((p) => (
            <button key={p.id} type="button" className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/[0.05]" onClick={() => elegir(p)} data-testid="sugerido-devolucion">
              <span className="truncate font-semibold text-steel-100">{p.nombre}</span>
              <span className="tnum shrink-0 text-xs text-steel-500">{p.codigoBarras ?? p.categoria}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DevolucionModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: cat } = useCatalogo();
  const [modo, setModo] = useState<'productos' | 'plan'>('productos');
  // Productos
  const [lineas, setLineas] = useState<Record<number, Linea>>({});
  // Plan o clase
  const [socio, setSocio] = useState<{ id: string; nombre: string } | null>(null);
  const [eleccion, setEleccion] = useState<{ tipo: 'plan'; item: PlanDev } | { tipo: 'clase'; item: ClaseDev } | null>(null);
  const [modoPlan, setModoPlan] = useState<'proporcional' | 'completo'>('proporcional');
  // Común
  const [motivo, setMotivo] = useState('');
  const [moneda, setMoneda] = useState<Moneda>('COP');
  const [metodo, setMetodo] = useState('efectivo');
  const [hecha, setHecha] = useState<Hecha | null>(null);

  const productos = useMemo(() => (cat?.productos ?? []) as Producto[], [cat]);
  const nombre = (id: number) => productos.find((p) => p.id === id)?.nombre ?? `Producto ${id}`;
  const items = Object.entries(lineas).map(([id, l]) => ({ productoId: Number(id), cantidad: l.cantidad, reingresa: !l.danado }));
  const vuelven = items.filter((i) => i.reingresa).reduce((s, i) => s + i.cantidad, 0);
  const merma = items.filter((i) => !i.reingresa).reduce((s, i) => s + i.cantidad, 0);

  // Lo que se le devuelve por los productos: lo calcula el servidor con lo que se pagó (la cajera no ve la venta)
  const clave = items.map((i) => `${i.productoId}:${i.cantidad}`).join(',');
  const [claveLista, setClaveLista] = useState(clave);
  useEffect(() => {
    const t = setTimeout(() => setClaveLista(clave), 250);
    return () => clearTimeout(t);
  }, [clave]);
  const cot = useQuery({
    queryKey: ['devolucion-cotizar', claveLista, moneda],
    enabled: modo === 'productos' && !!claveLista,
    retry: false,
    placeholderData: (prev) => prev,
    queryFn: () =>
      api<Cotizacion>('/pos/devoluciones/cotizar', {
        body: { items: claveLista.split(',').map((x) => ({ productoId: Number(x.split(':')[0]), cantidad: Number(x.split(':')[1]) })), moneda },
      }),
  });

  const dev = useQuery({
    queryKey: ['devolvibles', socio?.id],
    enabled: modo === 'plan' && !!socio,
    queryFn: () => api<Devolvibles>(`/pos/devoluciones/cliente/${socio!.id}`),
  });

  const montoPlan = useMemo(() => {
    if (!eleccion || !cat) return 0;
    const base = eleccion.tipo === 'plan' ? (modoPlan === 'proporcional' ? eleccion.item.proporcional : eleccion.item.precio) : eleccion.item.precio;
    return redondear(convertir(base, eleccion.item.moneda, moneda, cat.tasas), moneda);
  }, [eleccion, modoPlan, moneda, cat]);

  const metodos = (cat?.metodos ?? []).filter((m) => METODOS.includes(m.codigo) && m.monedas.includes(moneda));
  const metodoOk = metodos.some((m) => m.codigo === metodo) ? metodo : (metodos[0]?.codigo ?? 'efectivo');

  const devolver = useMutation({
    mutationFn: () => {
      const comun = { metodo: metodoOk, moneda, motivo: motivo.trim() };
      const body =
        modo === 'productos'
          ? { tipo: 'productos', items, ...comun }
          : eleccion!.tipo === 'plan'
            ? { tipo: 'plan', socioId: socio!.id, ventaItemId: eleccion!.item.ventaItemId, modo: modoPlan, ...comun }
            : { tipo: 'clase', socioId: socio!.id, inscripcionId: (eleccion!.item as ClaseDev).inscripcionId, ...comun };
      return api<Hecha>('/pos/devoluciones', { body });
    },
    onSuccess: (r) => {
      setHecha(r);
      ['turno', 'catalogo', 'productos', 'avisos', 'socio', 'socios', 'clases'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const agregar = (p: Producto) => {
    setLineas((x) => ({ ...x, [p.id]: { cantidad: (x[p.id]?.cantidad ?? 0) + 1, danado: x[p.id]?.danado ?? esDanado(motivo) } }));
    if (p.moneda) setMoneda((m) => (Object.keys(lineas).length ? m : (p.moneda as Moneda)));
  };
  const setCant = (id: number, n: number) =>
    setLineas((x) => {
      if (n <= 0) {
        const { [id]: _, ...resto } = x;
        return resto;
      }
      return { ...x, [id]: { ...x[id]!, cantidad: Math.min(500, n) } };
    });
  const elegirMotivo = (m: string) => {
    setMotivo(m);
    // Dañado o vencido: todo lo marcado pasa a merma; si no, vuelve al estante
    if (modo === 'productos') setLineas((x) => Object.fromEntries(Object.entries(x).map(([k, l]) => [k, { ...l, danado: esDanado(m) }])));
  };
  const cambiarModo = (m: 'productos' | 'plan') => {
    setModo(m);
    setMotivo('');
  };

  if (hecha) {
    const esProducto = hecha.tipo === 'productos';
    return (
      <Modal
        title="Dinero devuelto"
        size="sm"
        onClose={onClose}
        footer={
          <>
            <button className="btn-ghost" onClick={() => imprimirComprobante(hecha)} data-testid="imprimir-devolucion">
              <Printer className="h-4 w-4" /> Comprobante
            </button>
            <button className="btn-primary" autoFocus onClick={onClose}>
              Listo
            </button>
          </>
        }
      >
        <div className="text-center" data-testid="devolucion-hecha">
          <CheckCircle2 className="mx-auto h-14 w-14 text-ok" />
          <p className="mt-2 text-sm text-steel-400">
            Devolución #{hecha.id}
            {hecha.cliente && <> · {hecha.cliente}</>}
          </p>
        </div>
        <p className="mt-4 rounded-xl border border-sky-400/30 bg-sky-400/[0.08] p-3 text-center text-lg font-bold text-sky-300">
          Entrega al cliente: {hecha.montoTexto} <span className="text-sm font-semibold text-sky-200/80">({hecha.metodo})</span>
        </p>
        <div className="mt-3 space-y-1.5 rounded-xl bg-white/[0.03] p-4 text-sm">
          {hecha.items.map((it, i) => (
            <p key={i} className="flex items-center gap-2 text-steel-300">
              {!esProducto ? <Undo2 className="h-4 w-4 text-sky-300" /> : it.reingresa ? <PackageCheck className="h-4 w-4 text-ok" /> : <PackageX className="h-4 w-4 text-warn" />}
              {it.descripcion} {it.cantidad > 1 && `×${it.cantidad}`}
            </p>
          ))}
        </div>
        {esProducto ? (
          <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
            <p className="rounded-xl bg-ok/[0.08] p-2 text-ok">
              <b className="block text-lg">{hecha.vuelven}</b> volvieron al estante
            </p>
            <p className={cx('rounded-xl p-2', hecha.merma ? 'bg-warn/[0.08] text-warn' : 'bg-white/[0.03] text-steel-500')}>
              <b className="block text-lg">{hecha.merma}</b> a merma (dañado)
            </p>
          </div>
        ) : (
          <p className="mt-3 rounded-xl bg-warn/[0.08] p-2 text-center text-xs font-semibold text-warn">
            {hecha.tipo === 'plan' ? 'El plan quedó anulado: el lector ya no lo deja entrar.' : 'Se quitó de la clase y el cupo quedó libre.'}
          </p>
        )}
        <p className="mt-3 text-center text-xs text-steel-500">
          {hecha.sinCaja ? 'El dinero salió de administración.' : 'Sale de tu caja: tu cierre ya lo descuenta.'} Quedó registrado a nombre de {hecha.registro} y administración recibió el aviso.
        </p>
      </Modal>
    );
  }

  const hayAlgo = modo === 'productos' ? items.length > 0 && cot.isSuccess : !!eleccion && montoPlan > 0;
  const montoTexto = modo === 'productos' ? (cot.data?.montoTexto ?? '—') : fmt(montoPlan, moneda);
  const listo = hayAlgo && motivo.trim().length >= 4 && !devolver.isPending;
  const motivos = modo === 'productos' ? MOTIVOS_PRODUCTO : MOTIVOS_PLAN;

  return (
    <Modal
      title={
        <span className="flex items-center gap-2">
          <Undo2 className="h-5 w-5 text-flame-400" /> Devolución
        </span>
      }
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={!listo} onClick={() => devolver.mutate()} data-testid="confirmar-devolucion">
          <HandCoins className="h-4 w-4" /> {devolver.isPending ? 'Registrando…' : hayAlgo ? `Devolver ${montoTexto}` : 'Devolver'}
        </button>
      }
    >
      {/* ¿Qué devuelve? */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-ink-950/60 p-1">
        {(
          [
            ['productos', 'Productos', ShoppingBasket],
            ['plan', 'Plan o clase', Dumbbell],
          ] as const
        ).map(([k, t, I]) => (
          <button key={k} type="button" onClick={() => cambiarModo(k)} className={cx('flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-bold transition', modo === k ? 'bg-flame-500 text-ink-950' : 'text-steel-400 hover:text-steel-100')} data-testid={`tab-devolucion-${k}`}>
            <I className="h-4 w-4" /> {t}
          </button>
        ))}
      </div>

      {modo === 'productos' ? (
        <div className="space-y-4">
          <BuscarProducto productos={productos} onPick={agregar} />
          {!items.length && <p className="text-xs text-steel-500">Escanea cada producto que trae el cliente (o búscalo por nombre). El sistema sabe cuánto pagó.</p>}
          {items.length > 0 && (
            <div className="space-y-1.5">
              {items.map((i) => {
                const l = lineas[i.productoId]!;
                return (
                  <div key={i.productoId} className="rounded-xl border border-flame-500/40 bg-flame-500/[0.04] px-3 py-2.5" data-testid="item-devolucion">
                    <div className="flex items-center gap-3">
                      <p className="min-w-0 flex-1 truncate text-sm font-bold text-steel-100">{nombre(i.productoId)}</p>
                      <div className="flex items-center gap-1">
                        <button type="button" className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => setCant(i.productoId, l.cantidad - 1)}>
                          {l.cantidad > 1 ? <Minus className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5 text-steel-400" />}
                        </button>
                        <span className="tnum w-7 text-center font-bold">{l.cantidad}</span>
                        <button type="button" className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => setCant(i.productoId, l.cantidad + 1)} data-testid="mas-devolucion">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLineas((x) => ({ ...x, [i.productoId]: { ...l, danado: false } }))}
                        className={cx('flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition', !l.danado ? 'bg-ok/15 text-ok ring-1 ring-ok/40' : 'bg-white/[0.03] text-steel-500')}
                      >
                        <PackageCheck className="h-3.5 w-3.5" /> Vuelve al estante
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineas((x) => ({ ...x, [i.productoId]: { ...l, danado: true } }))}
                        className={cx('flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition', l.danado ? 'bg-warn/15 text-warn ring-1 ring-warn/40' : 'bg-white/[0.03] text-steel-500')}
                        data-testid="danado-devolucion"
                      >
                        <PackageX className="h-3.5 w-3.5" /> Dañado / vencido
                      </button>
                    </div>
                  </div>
                );
              })}
              {cot.isError && (
                <p className="rounded-xl border border-danger/30 bg-danger/[0.07] p-3 text-sm text-danger" data-testid="error-devolucion">
                  {(cot.error as Error).message}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {!socio ? (
            <>
              <SocioPicker autoFocus onPick={(s) => setSocio({ id: s.id, nombre: `${s.nombre} ${s.apellido}`.trim() })} />
              <p className="text-xs text-steel-500">Busca al cliente: aparecen los planes y clases que pagó y se le pueden devolver.</p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-4 py-2.5">
                <p className="font-bold text-steel-100">{socio.nombre}</p>
                <button
                  type="button"
                  className="text-steel-500 hover:text-steel-200"
                  onClick={() => {
                    setSocio(null);
                    setEleccion(null);
                  }}
                  aria-label="Cambiar cliente"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {dev.isLoading && <p className="text-sm text-steel-500">Buscando…</p>}
              {dev.data && !dev.data.planes.length && !dev.data.clases.length && (
                <p className="rounded-xl bg-white/[0.03] p-4 text-center text-sm text-steel-400">
                  No tiene planes ni clases para devolver (pagados en los últimos {dev.data.dias} días, sin usar del todo).
                </p>
              )}
              {dev.data?.planes.map((p) => {
                const sel = eleccion?.tipo === 'plan' && eleccion.item.ventaItemId === p.ventaItemId;
                return (
                  <button key={p.ventaItemId} type="button" onClick={() => {
                      setEleccion({ tipo: 'plan', item: p });
                      setModoPlan(p.proporcional > 0 ? 'proporcional' : 'completo');
                    }} className={cx('w-full rounded-xl border px-4 py-3 text-left transition', sel ? 'border-flame-500/60 bg-flame-500/[0.06]' : 'border-white/[0.06] hover:border-white/20')} data-testid="plan-devolucion">
                    <p className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-bold text-steel-100">
                        <CalendarX2 className="h-4 w-4 text-flame-400" /> Plan {p.plan}
                      </span>
                      <span className="tnum text-sm text-steel-300">{p.precioTexto}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-steel-500">
                      {fecha(p.desde)} → {fecha(p.hasta)} · usó {p.diasUsados} de {p.diasTotal} días{p.estado === 'congelada' && ' · congelado'}
                      {p.personas > 1 && ` · plan de ${p.personas} personas (se anula para todos)`}
                    </p>
                  </button>
                );
              })}
              {dev.data?.clases.map((c) => {
                const sel = eleccion?.tipo === 'clase' && eleccion.item.inscripcionId === c.inscripcionId;
                return (
                  <button key={c.inscripcionId} type="button" onClick={() => setEleccion({ tipo: 'clase', item: c })} className={cx('w-full rounded-xl border px-4 py-3 text-left transition', sel ? 'border-flame-500/60 bg-flame-500/[0.06]' : 'border-white/[0.06] hover:border-white/20')} data-testid="clase-devolucion">
                    <p className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-bold text-steel-100">
                        <Dumbbell className="h-4 w-4 text-sky-300" /> Clase {c.clase}
                      </span>
                      <span className="tnum text-sm text-steel-300">{c.precioTexto}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-steel-500">
                      {fecha(c.inicio)} {hora(c.inicio)} · no ha asistido
                    </p>
                  </button>
                );
              })}
              {eleccion?.tipo === 'plan' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['proporcional', 'Lo que no usó', `${eleccion.item.diasTotal - eleccion.item.diasUsados} días · ${eleccion.item.proporcionalTexto}`],
                      ['completo', 'Todo el plan', eleccion.item.precioTexto],
                    ] as const
                  ).map(([k, t, d]) => (
                    <button
                      key={k}
                      type="button"
                      disabled={k === 'proporcional' && eleccion.item.proporcional <= 0}
                      onClick={() => setModoPlan(k)}
                      className={cx('rounded-xl px-3 py-2 text-left transition disabled:opacity-40', modoPlan === k ? 'bg-sky-400/15 ring-1 ring-sky-400/50' : 'bg-white/[0.03]')}
                      data-testid={`modo-plan-${k}`}
                    >
                      <p className={cx('text-sm font-bold', modoPlan === k ? 'text-sky-300' : 'text-steel-300')}>{t}</p>
                      <p className="tnum text-xs text-steel-500">{d}</p>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {hayAlgo && (
        <div className="mt-5 space-y-5">
          {/* Por qué */}
          <Field label="Motivo">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {motivos.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => elegirMotivo(m)}
                  className={cx('rounded-full px-3 py-1 text-xs font-bold transition', motivo === m ? 'bg-flame-500 text-ink-950' : 'bg-white/[0.04] text-steel-400 hover:text-steel-100')}
                >
                  {m}
                </button>
              ))}
            </div>
            <input className="input" placeholder="O escribe el motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} data-testid="motivo-devolucion" />
          </Field>

          {/* Cuánto y cómo se devuelve */}
          <div className="space-y-3 rounded-2xl border border-sky-400/25 bg-sky-400/[0.05] p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold text-sky-300">Dinero a devolver</p>
              <p className="tnum font-wide text-2xl text-white" data-testid="monto-devolucion">
                {montoTexto}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-ink-950/60 p-0.5">
                {MONEDAS.map((m) => (
                  <button key={m} type="button" onClick={() => setMoneda(m)} className={cx('rounded-md px-2.5 py-1 text-xs font-bold', moneda === m ? 'bg-sky-300 text-ink-950' : 'text-steel-400')}>
                    {INFO[m].simbolo}
                  </button>
                ))}
              </div>
              {metodos.map((m) => (
                <button key={m.codigo} type="button" onClick={() => setMetodo(m.codigo)} className={cx('rounded-lg px-2.5 py-1 text-xs font-bold', metodoOk === m.codigo ? 'bg-steel-200 text-ink-950' : 'bg-white/[0.04] text-steel-400')}>
                  {m.nombre}
                </button>
              ))}
            </div>
            {modo === 'productos' && (
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="chip border-ok/30 text-ok">
                  <PackageCheck className="h-3 w-3" /> {vuelven} vuelve(n) al estante
                </span>
                {merma > 0 && (
                  <span className="chip border-warn/30 text-warn">
                    <PackageX className="h-3 w-3" /> {merma} a merma
                  </span>
                )}
              </div>
            )}
            {eleccion && modo === 'plan' && <p className="text-xs font-semibold text-warn">{eleccion.tipo === 'plan' ? 'El plan se anula: el lector deja de dejarlo entrar.' : 'Se quita de la clase y se libera el cupo.'}</p>}
            <p className="text-[11px] text-steel-500">Sale de tu caja como «Dinero devuelto» y tu cierre lo descuenta. Queda registrado a tu nombre y administración recibe el aviso.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
