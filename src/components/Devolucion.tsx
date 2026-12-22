/**
 * Devolución de productos en caja (sin código de supervisor).
 * La cajera busca el ticket, marca qué devuelve y si cada producto vuelve al estante
 * o está dañado/vencido (merma), escribe el motivo y entrega el dinero.
 *  • El dinero sale de su caja como "Dinero devuelto" y su cierre lo descuenta.
 *  • El inventario se actualiza solo: lo bueno vuelve al estante; lo dañado queda como merma.
 *  • Queda registrado a su nombre y a administración le llega un aviso.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, HandCoins, Minus, PackageCheck, PackageX, Plus, Printer, Search, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { fecha, fechaHora, hora } from '../lib/format';
import { useCatalogo } from '../lib/hooks';
import { esc, imprimir, tabla } from '../lib/imprimir';
import { convertir, fmt, INFO, MONEDAS, redondear, type Moneda } from '../lib/monedas';
import { cx, Field, Modal } from './ui';

interface ItemTicket {
  ventaItemId: number;
  descripcion: string;
  cantidad: number;
  devuelto: number;
  disponible: number;
  moneda: Moneda;
  precioUnitario: number;
  precioTexto: string;
}
interface Ticket {
  id: string;
  numero: number;
  creadoEn: string;
  cajero: string;
  socio: string | null;
  conDeuda: boolean;
  items: ItemTicket[];
}
interface Hecha {
  id: number;
  ticket: number;
  fecha: string;
  registro: string;
  metodo: string;
  montoTexto: string;
  sinCaja: boolean;
  motivo: string;
  vuelven: number;
  merma: number;
  items: Array<{ descripcion: string; cantidad: number; subtotal: string; reingresa: boolean }>;
}

const MOTIVOS = ['Se equivocó de producto', 'El cliente no lo quiso', 'Cobrado de más', 'Producto dañado', 'Producto vencido'];
const METODOS = ['efectivo', 'pago_movil', 'nequi', 'bancolombia'];
const esDanado = (m: string) => /dañad|vencid|roto|malo/i.test(m);

function imprimirComprobante(h: Hecha) {
  imprimir(
    `Comprobante de devolución #${h.id}`,
    `Ticket #${h.ticket} · ${fechaHora(h.fecha)}`,
    `
    <div class="grid">
      <div class="caja">Dinero devuelto<b>${esc(h.montoTexto)}</b>${esc(h.metodo)}</div>
      <div class="caja">Ticket<b>#${h.ticket}</b></div>
      <div class="caja">Vuelven al estante<b>${h.vuelven}</b></div>
      <div class="caja">Merma (dañado)<b>${h.merma}</b></div>
    </div>
    <h2>Productos devueltos</h2>
    ${tabla(['Producto', 'Cant.', 'Estado', 'Valor'], h.items.map((i) => [i.descripcion, i.cantidad, i.reingresa ? 'Vuelve al estante' : 'Dañado / vencido', i.subtotal]), [1, 3])}
    <p><b>Motivo:</b> ${esc(h.motivo)}</p>
    <p class="nota">Registró: ${esc(h.registro)}${h.sinCaja ? ' · el dinero salió de administración' : ''}</p>
    <div class="firmas"><div>Firma del cliente (recibí conforme)</div><div>${esc(h.registro)}</div></div>`,
  );
}

export function DevolucionModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: cat } = useCatalogo();
  const [numero, setNumero] = useState('');
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [cant, setCant] = useState<Record<number, number>>({});
  const [danado, setDanado] = useState<Record<number, boolean>>({});
  const [motivo, setMotivo] = useState('');
  const [moneda, setMoneda] = useState<Moneda>('COP');
  const [metodo, setMetodo] = useState('efectivo');
  const [hecha, setHecha] = useState<Hecha | null>(null);

  const buscar = useMutation({
    mutationFn: (n: string) => api<Ticket>(`/pos/devoluciones/ticket/${encodeURIComponent(n.replace(/\D/g, ''))}`),
    onSuccess: (t) => {
      setTicket(t);
      setCant({});
      setDanado({});
      setMoneda(t.items[0]?.moneda ?? 'COP');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const metodos = (cat?.metodos ?? []).filter((m) => METODOS.includes(m.codigo) && m.monedas.includes(moneda));
  const metodoOk = metodos.some((m) => m.codigo === metodo) ? metodo : (metodos[0]?.codigo ?? 'efectivo');
  const elegidos = (ticket?.items ?? []).filter((i) => (cant[i.ventaItemId] ?? 0) > 0);
  const monto = useMemo(() => {
    if (!cat) return 0;
    return redondear(elegidos.reduce((s, i) => s + convertir(i.precioUnitario * (cant[i.ventaItemId] ?? 0), i.moneda, moneda, cat.tasas), 0), moneda);
  }, [elegidos, cant, moneda, cat]);
  const vuelven = elegidos.filter((i) => !danado[i.ventaItemId]).reduce((s, i) => s + (cant[i.ventaItemId] ?? 0), 0);
  const merma = elegidos.filter((i) => danado[i.ventaItemId]).reduce((s, i) => s + (cant[i.ventaItemId] ?? 0), 0);

  const devolver = useMutation({
    mutationFn: () =>
      api<Hecha>('/pos/devoluciones', {
        body: {
          ventaId: ticket!.id,
          items: elegidos.map((i) => ({ ventaItemId: i.ventaItemId, cantidad: cant[i.ventaItemId], reingresa: !danado[i.ventaItemId] })),
          metodo: metodoOk,
          moneda,
          motivo: motivo.trim(),
        },
      }),
    onSuccess: (r) => {
      setHecha(r);
      ['turno', 'catalogo', 'productos', 'avisos'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const elegirMotivo = (m: string) => {
    setMotivo(m);
    // Dañado o vencido: todo lo marcado pasa a merma; si no, vuelve al estante
    setDanado(Object.fromEntries(elegidos.map((i) => [i.ventaItemId, esDanado(m)])));
  };
  const devolverTodo = () => {
    if (!ticket) return;
    setCant(Object.fromEntries(ticket.items.map((i) => [i.ventaItemId, i.disponible])));
  };

  if (hecha) {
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
            Devolución #{hecha.id} · ticket #{hecha.ticket}
          </p>
        </div>
        <p className="mt-4 rounded-xl border border-sky-400/30 bg-sky-400/[0.08] p-3 text-center text-lg font-bold text-sky-300">
          Entrega al cliente: {hecha.montoTexto} <span className="text-sm font-semibold text-sky-200/80">({hecha.metodo})</span>
        </p>
        <div className="mt-3 space-y-1.5 rounded-xl bg-white/[0.03] p-4 text-sm">
          {hecha.items.map((it, i) => (
            <p key={i} className="flex items-center justify-between gap-3 text-steel-300">
              <span className="flex items-center gap-2">
                {it.reingresa ? <PackageCheck className="h-4 w-4 text-ok" /> : <PackageX className="h-4 w-4 text-warn" />}
                {it.descripcion} {it.cantidad > 1 && `×${it.cantidad}`}
              </span>
              <span className="tnum">{it.subtotal}</span>
            </p>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
          <p className="rounded-xl bg-ok/[0.08] p-2 text-ok">
            <b className="block text-lg">{hecha.vuelven}</b> volvieron al estante
          </p>
          <p className={cx('rounded-xl p-2', hecha.merma ? 'bg-warn/[0.08] text-warn' : 'bg-white/[0.03] text-steel-500')}>
            <b className="block text-lg">{hecha.merma}</b> a merma (dañado)
          </p>
        </div>
        <p className="mt-3 text-center text-xs text-steel-500">
          {hecha.sinCaja ? 'El dinero salió de administración.' : 'Sale de tu caja: tu cierre ya lo descuenta.'} Quedó registrado a nombre de {hecha.registro} y administración recibió el aviso.
        </p>
      </Modal>
    );
  }

  const listo = !!ticket && elegidos.length > 0 && motivo.trim().length >= 4 && !devolver.isPending;

  return (
    <Modal
      title={
        <span className="flex items-center gap-2">
          <Undo2 className="h-5 w-5 text-flame-400" /> Devolución de productos
        </span>
      }
      onClose={onClose}
      footer={
        ticket && (
          <button className="btn-primary" disabled={!listo} onClick={() => devolver.mutate()} data-testid="confirmar-devolucion">
            <HandCoins className="h-4 w-4" /> {devolver.isPending ? 'Registrando…' : elegidos.length ? `Devolver ${fmt(monto, moneda)}` : 'Devolver'}
          </button>
        )
      }
    >
      {/* 1. Ticket */}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (numero.trim()) buscar.mutate(numero);
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
          <input className="input tnum pl-11 text-lg" inputMode="numeric" placeholder="Número del ticket (ej. 154)" value={numero} onChange={(e) => setNumero(e.target.value)} autoFocus data-testid="ticket-devolucion" />
        </div>
        <button className="btn-ghost" disabled={!numero.trim() || buscar.isPending}>
          Buscar
        </button>
      </form>
      {!ticket && <p className="mt-2 text-xs text-steel-500">Escribe el número que aparece en el ticket del cliente.</p>}

      {ticket && (
        <div className="mt-5 space-y-5">
          <p className="text-sm text-steel-400">
            Ticket <b className="text-white">#{ticket.numero}</b> del {fecha(ticket.creadoEn)} {hora(ticket.creadoEn)} · cobró {ticket.cajero}
            {ticket.socio && <> · {ticket.socio}</>}
          </p>
          {ticket.conDeuda && <p className="rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-sm text-warn">Este ticket tiene saldo pendiente del cliente. La administración debe resolverlo primero.</p>}

          {/* 2. Qué devuelve y en qué estado */}
          {ticket.items.length === 0 ? (
            <p className="rounded-xl bg-white/[0.03] p-4 text-center text-sm text-steel-400">Este ticket no tiene productos de la tienda. Los planes los anula la administración.</p>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="label">¿Qué devuelve?</p>
                {ticket.items.some((i) => i.disponible > 0) && (
                  <button type="button" className="text-xs font-bold text-flame-400 hover:text-flame-300" onClick={devolverTodo}>
                    Devolver todo
                  </button>
                )}
              </div>
              {ticket.items.map((i) => {
                const c = cant[i.ventaItemId] ?? 0;
                const set = (n: number) => setCant((x) => ({ ...x, [i.ventaItemId]: Math.max(0, Math.min(i.disponible, n)) }));
                const malo = !!danado[i.ventaItemId];
                return (
                  <div key={i.ventaItemId} className={cx('rounded-xl border px-3 py-2.5', c > 0 ? 'border-flame-500/50 bg-flame-500/[0.05]' : 'border-white/[0.06]')} data-testid="item-devolucion">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-steel-100">{i.descripcion}</p>
                        <p className="tnum text-xs text-steel-500">
                          {i.precioTexto} · vendidos {i.cantidad}
                          {i.devuelto > 0 && <span className="text-warn"> · ya devueltos {i.devuelto}</span>}
                        </p>
                      </div>
                      {i.disponible > 0 ? (
                        <div className="flex items-center gap-1">
                          <button type="button" className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => set(c - 1)}>
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="tnum w-7 text-center font-bold">{c}</span>
                          <button type="button" className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => set(c + 1)} data-testid="mas-devolucion">
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="chip border-white/10 text-steel-500">Devuelto</span>
                      )}
                    </div>
                    {c > 0 && (
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDanado((x) => ({ ...x, [i.ventaItemId]: false }))}
                          className={cx('flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition', !malo ? 'bg-ok/15 text-ok ring-1 ring-ok/40' : 'bg-white/[0.03] text-steel-500')}
                        >
                          <PackageCheck className="h-3.5 w-3.5" /> Vuelve al estante
                        </button>
                        <button
                          type="button"
                          onClick={() => setDanado((x) => ({ ...x, [i.ventaItemId]: true }))}
                          className={cx('flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition', malo ? 'bg-warn/15 text-warn ring-1 ring-warn/40' : 'bg-white/[0.03] text-steel-500')}
                          data-testid="danado-devolucion"
                        >
                          <PackageX className="h-3.5 w-3.5" /> Dañado / vencido
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {elegidos.length > 0 && (
            <>
              {/* 3. Por qué */}
              <Field label="Motivo">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {MOTIVOS.map((m) => (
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

              {/* 4. Cuánto y cómo se devuelve */}
              <div className="space-y-3 rounded-2xl border border-sky-400/25 bg-sky-400/[0.05] p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-bold text-sky-300">Dinero a devolver</p>
                  <p className="tnum font-wide text-2xl text-white" data-testid="monto-devolucion">
                    {fmt(monto, moneda)}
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
                <p className="text-[11px] text-steel-500">Sale de tu caja como «Dinero devuelto» y tu cierre lo descuenta. Queda registrado a tu nombre y administración recibe el aviso.</p>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
