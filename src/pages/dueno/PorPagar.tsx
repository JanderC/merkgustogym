/**
 * LO QUE DEBEMOS: facturas de proveedor a crédito (las aguas, las proteínas…) y cuentas que no son
 * mercancía (alquiler, luz, internet…), con su vencimiento. Se abona por administración o con el
 * dinero de una caja abierta (sale de ese turno y lo descuenta su cierre).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, CalendarClock, Check, HandCoins, Plus, Receipt, Store, Wallet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { cx, Empty, Field, Loading, Modal, PageHeader, Stat, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { fecha, fechaHora, hoyISO, money, sumarDias } from '../../lib/format';
import { useCatalogo } from '../../lib/hooks';
import { fmt, leerMonto, MONEDAS, type Moneda } from '../../lib/monedas';

type Estado = 'vencida' | 'vence_pronto' | 'al_dia' | 'sin_fecha';
interface Deuda {
  origen: 'compra' | 'cuenta';
  id: number;
  acreedor: string;
  concepto: string;
  categoria: string;
  moneda: Moneda;
  total: number;
  saldo: number;
  saldoRef: number;
  totalTexto: string;
  saldoTexto: string;
  fecha: string;
  vence: string | null;
  dias: number | null;
  estado: Estado;
  nota: string | null;
}
interface LoQueDebemos {
  totalRef: number;
  porMoneda: Array<{ moneda: Moneda; saldo: number; texto: string }>;
  vencidas: { cantidad: number; ref: number };
  vencePronto: { cantidad: number; ref: number; dias: number };
  mercanciaRef: number;
  cuentasRef: number;
  porAcreedor: Array<{ acreedor: string; cantidad: number; saldoRef: number; texto: string; vencidas: number; proximoVence: string | null }>;
  deudas: Deuda[];
  categorias: string[];
}
interface PagoHecho {
  origen: 'compra' | 'cuenta';
  id: number;
  refId: number;
  acreedor: string;
  concepto: string;
  metodo: string;
  montoTexto: string;
  fecha: string;
  usuario: string;
  caja: string | null;
}

/** "Vencida hace 3 días", "Vence hoy", "Vence en 2 días", "Vence el 5 ene" */
export function textoVence(d: { vence: string | null; dias: number | null; estado: Estado }) {
  if (!d.vence || d.dias === null) return 'Sin fecha de pago';
  if (d.dias < 0) return `Vencida hace ${-d.dias} día${d.dias === -1 ? '' : 's'}`;
  if (d.dias === 0) return 'Vence hoy';
  if (d.dias === 1) return 'Vence mañana';
  if (d.estado === 'vence_pronto') return `Vence en ${d.dias} días`;
  return `Vence el ${fecha(d.vence)}`;
}
const colorVence: Record<Estado, string> = { vencida: 'border-bad/40 text-bad', vence_pronto: 'border-warn/40 text-warn', al_dia: 'border-white/10 text-steel-400', sin_fecha: 'border-white/10 text-steel-500' };

const useRefrescar = () => {
  const qc = useQueryClient();
  return () => ['por-pagar', 'por-pagar-pagos', 'por-pagar-alertas', 'avisos', 'compras', 'inventario-resumen', 'finanzas', 'cierre-dia', 'caja-vivo'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
};

export default function PorPagar() {
  const [vista, setVista] = useState<'debemos' | 'pagos'>('debemos');
  const [acreedor, setAcreedor] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const [abonar, setAbonar] = useState<Deuda | null>(null);
  const [vence, setVence] = useState<Deuda | null>(null);
  const [anular, setAnular] = useState<Deuda | null>(null);
  const { data: d, isLoading } = useQuery({ queryKey: ['por-pagar'], queryFn: () => api<LoQueDebemos>('/por-pagar'), refetchInterval: 60_000 });
  const deudas = (d?.deudas ?? []).filter((x) => !acreedor || x.acreedor === acreedor);

  return (
    <div>
      <PageHeader
        title="Lo que debemos"
        kicker="Cuentas por pagar"
        actions={
          <button className="btn-primary" onClick={() => setNueva(true)}>
            <Plus className="h-4 w-4" /> Nueva cuenta por pagar
          </button>
        }
      >
        Las facturas de proveedor que quedaron a crédito y las cuentas del gimnasio (alquiler, luz, internet…). Cada abono queda como gasto; si sale de una caja abierta, lo descuenta el cierre de esa cajera.
      </PageHeader>

      {isLoading || !d ? (
        <Loading />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Stat accent label="Debemos en total" value={money(d.totalRef)} icon={<Wallet className="h-5 w-5" />} hint={!d.deudas.length ? 'No se debe nada' : d.porMoneda.length > 1 ? d.porMoneda.map((m) => m.texto).join(' + ') : `${d.deudas.length} cuenta(s) pendiente(s)`} />
            <Stat label="Vencido" value={<span className={d.vencidas.cantidad ? 'text-bad' : ''}>{money(d.vencidas.ref)}</span>} icon={<AlertTriangle className="h-5 w-5" />} hint={d.vencidas.cantidad ? `${d.vencidas.cantidad} cuenta(s) ya vencida(s)` : 'Nada vencido'} />
            <Stat label={`Vence en ${d.vencePronto.dias} días`} value={<span className={d.vencePronto.cantidad ? 'text-warn' : ''}>{money(d.vencePronto.ref)}</span>} icon={<CalendarClock className="h-5 w-5" />} hint={`${d.vencePronto.cantidad} cuenta(s)`} />
            <Stat label="A proveedores (mercancía)" value={money(d.mercanciaRef)} icon={<Store className="h-5 w-5" />} hint={`Alquiler, servicios y otras: ${money(d.cuentasRef)}`} />
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Tabs
              value={vista}
              onChange={setVista}
              items={[
                { value: 'debemos' as const, label: `Pendiente (${d.deudas.length})` },
                { value: 'pagos' as const, label: 'Pagos hechos' },
              ]}
            />
          </div>

          {vista === 'pagos' ? (
            <PagosHechos />
          ) : !d.deudas.length ? (
            <div className="card">
              <Empty icon={<HandCoins className="h-7 w-7" />} title="No se le debe nada a nadie" hint="Las facturas de proveedor a crédito y las cuentas que registres aparecen aquí." />
            </div>
          ) : (
            <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
              {/* Por acreedor */}
              <div className="space-y-2">
                <p className="label">A quién le debemos</p>
                <button onClick={() => setAcreedor(null)} className={cx('w-full rounded-xl border px-4 py-2.5 text-left text-sm transition', !acreedor ? 'border-flame-500/50 bg-flame-500/[0.07]' : 'border-white/[0.06] hover:border-white/15')}>
                  <b className="text-steel-100">Todos</b> <span className="text-steel-500">· {d.deudas.length}</span>
                </button>
                {d.porAcreedor.map((a) => (
                  <button
                    key={a.acreedor}
                    data-testid="acreedor"
                    onClick={() => setAcreedor(acreedor === a.acreedor ? null : a.acreedor)}
                    className={cx('w-full rounded-xl border px-4 py-2.5 text-left transition', acreedor === a.acreedor ? 'border-flame-500/50 bg-flame-500/[0.07]' : 'border-white/[0.06] hover:border-white/15')}
                  >
                    <p className="flex items-center gap-2 text-sm font-bold text-steel-100">
                      <span className="flex-1 truncate">{a.acreedor}</span>
                      {a.vencidas > 0 && <span className="h-2 w-2 rounded-full bg-bad" title="Tiene cuentas vencidas" />}
                    </p>
                    <p className="tnum text-xs text-steel-400">{a.texto}</p>
                    <p className="text-[11px] text-steel-500">
                      {a.cantidad} cuenta(s){a.proximoVence ? ` · próxima ${fecha(a.proximoVence)}` : ''}
                    </p>
                  </button>
                ))}
              </div>

              {/* Cada deuda */}
              <div className="space-y-2">
                {deudas.map((x) => (
                  <div key={`${x.origen}${x.id}`} data-testid="deuda" className={cx('card flex flex-wrap items-center gap-3 p-4', x.estado === 'vencida' && 'border-bad/30')}>
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04]">{x.origen === 'compra' ? <Receipt className="h-5 w-5 text-steel-400" /> : <Wallet className="h-5 w-5 text-steel-400" />}</div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-steel-100">{x.acreedor}</p>
                      <p className="truncate text-sm text-steel-400" title={x.concepto}>
                        {x.concepto}
                      </p>
                      <p className="text-xs text-steel-500">
                        {x.categoria} · desde el {fecha(x.fecha)}
                        {x.saldo !== x.total && ` · de ${x.totalTexto}`}
                        {x.nota && ` · ${x.nota}`}
                      </p>
                    </div>
                    <button onClick={() => setVence(x)} className={cx('chip', colorVence[x.estado])} title="Cambiar la fecha de pago">
                      <CalendarClock className="h-3.5 w-3.5" /> {textoVence(x)}
                    </button>
                    <p className="tnum w-36 text-right font-wide text-lg text-white">{x.saldoTexto}</p>
                    <div className="flex gap-1.5">
                      <button className="btn-primary btn-sm" onClick={() => setAbonar(x)}>
                        <HandCoins className="h-4 w-4" /> Abonar
                      </button>
                      {x.origen === 'cuenta' && (
                        <button className="btn-ghost btn-sm" onClick={() => setAnular(x)} title="Anular (se cargó mal)">
                          <Ban className="h-4 w-4 text-bad" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {nueva && d && <NuevaCuenta categorias={d.categorias} onClose={() => setNueva(false)} />}
      {abonar && <AbonarModal deuda={abonar} onClose={() => setAbonar(null)} />}
      {vence && <VenceModal deuda={vence} onClose={() => setVence(null)} />}
      {anular && <AnularModal deuda={anular} onClose={() => setAnular(null)} />}
    </div>
  );
}

function PagosHechos() {
  const [desde, setDesde] = useState(sumarDias(hoyISO(), -30));
  const [hasta, setHasta] = useState(hoyISO());
  const { data, isLoading } = useQuery({ queryKey: ['por-pagar-pagos', desde, hasta], queryFn: () => api<PagoHecho[]>('/por-pagar/pagos', { query: { desde, hasta } }) });
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="Desde">
          <input type="date" className="input" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </Field>
        <Field label="Hasta">
          <input type="date" className="input" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </Field>
      </div>
      {isLoading ? (
        <Loading />
      ) : !data?.length ? (
        <div className="card">
          <Empty icon={<HandCoins className="h-7 w-7" />} title="Sin pagos en esas fechas" />
        </div>
      ) : (
        <div className="space-y-2">
          {data.map((p) => (
            <div key={`${p.origen}${p.id}`} className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-steel-100">{p.acreedor}</p>
                <p className="truncate text-xs text-steel-500">
                  {p.concepto} · {fechaHora(p.fecha)} · {p.usuario} · {p.caja ? `salió de la caja de ${p.caja}` : 'pagó administración'}
                </p>
              </div>
              <p className="tnum font-bold text-white">{p.montoTexto}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NuevaCuenta({ categorias, onClose }: { categorias: string[]; onClose: () => void }) {
  const refrescar = useRefrescar();
  const [acreedor, setAcreedor] = useState('');
  const [concepto, setConcepto] = useState('');
  const [categoria, setCategoria] = useState(categorias[0] ?? 'Servicios');
  const [moneda, setMoneda] = useState<Moneda>('COP');
  const [monto, setMonto] = useState('');
  const [vence, setVence] = useState(sumarDias(hoyISO(), 7));
  const [nota, setNota] = useState('');
  const m = useMutation({
    mutationFn: () => api('/por-pagar/cuentas', { body: { acreedor, concepto, categoria, moneda, monto: leerMonto(monto), vence: vence || null, nota: nota || null } }),
    onSuccess: () => (toast.success('Cuenta registrada', { description: 'Aparece en Lo que debemos y avisa cuando esté por vencer.' }), refrescar(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title="Nueva cuenta por pagar"
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={acreedor.trim().length < 2 || concepto.trim().length < 3 || !(leerMonto(monto) > 0) || m.isPending} onClick={() => m.mutate()}>
          <Check className="h-4 w-4" /> Guardar
        </button>
      }
    >
      <p className="mb-4 text-sm text-steel-400">Para lo que no es mercancía: alquiler, luz, agua, internet, mantenimiento, un préstamo… La mercancía se carga en Inventario › Facturas de proveedor, marcándola “a crédito”.</p>
      <div className="grid gap-4">
        <Field label="¿A quién se le debe?">
          <input className="input" value={acreedor} onChange={(e) => setAcreedor(e.target.value)} placeholder="Ej. Dueño del local, Corpoelec, Inter" />
        </Field>
        <Field label="¿Qué se debe?">
          <input className="input" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej. Alquiler de enero" />
        </Field>
        <Field label="Tipo de gasto">
          <select className="input" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {categorias.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <Field label="Moneda">
            <select className="input" value={moneda} onChange={(e) => setMoneda(e.target.value as Moneda)}>
              {MONEDAS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Monto">
            <input className="input tnum" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej. 800.000" />
          </Field>
        </div>
        <Field label="Hay que pagarlo antes del" hint="El sistema avisa 3 días antes y cuando se vence.">
          <input type="date" className="input" value={vence} onChange={(e) => setVence(e.target.value)} />
        </Field>
        <Field label="Nota (opcional)">
          <input className="input" value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function AbonarModal({ deuda: x, onClose }: { deuda: Deuda; onClose: () => void }) {
  const refrescar = useRefrescar();
  const { data: cat } = useCatalogo();
  const cajas = useQuery({ queryKey: ['caja-vivo'], queryFn: () => api<{ cajas: Array<{ id: string; cajero: string }> }>('/caja/en-vivo') });
  const [desde, setDesde] = useState<'admin' | 'caja'>('admin');
  const [turnoId, setTurnoId] = useState('');
  const [metodo, setMetodo] = useState('efectivo');
  const [monto, setMonto] = useState('');
  const metodos = (cat?.metodos ?? []).filter((m) => m.monedas.includes(x.moneda));
  const metodoOk = desde === 'caja' ? 'efectivo' : metodos.some((m) => m.codigo === metodo) ? metodo : (metodos[0]?.codigo ?? 'efectivo');
  const valor = monto.trim() ? leerMonto(monto) : x.saldo;
  const m = useMutation({
    mutationFn: () => api<{ pagado: string }>(`/por-pagar/${x.origen === 'compra' ? 'compras' : 'cuentas'}/${x.id}/pagos`, { body: { metodo: metodoOk, monto: valor, turnoId: desde === 'caja' ? turnoId : null } }),
    onSuccess: (r) => (toast.success(`Pagado ${r.pagado} a ${x.acreedor}`), refrescar(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title={`Abonar a ${x.acreedor}`}
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={!(valor > 0) || (desde === 'caja' && !turnoId) || m.isPending} onClick={() => m.mutate()}>
          <HandCoins className="h-4 w-4" /> Pagar {fmt(Math.min(valor || 0, x.saldo), x.moneda)}
        </button>
      }
    >
      <div className="mb-4 rounded-xl bg-white/[0.03] p-3 text-sm text-steel-300">
        {x.concepto}
        <br />
        Se debe <b className="text-white">{x.saldoTexto}</b> · {textoVence(x)}
      </div>
      <div className="grid gap-4">
        <Field label="Cuánto" hint="Vacío = todo lo que se debe. Si es una parte, el resto sigue pendiente.">
          <input className="input tnum" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={`Todo: ${x.saldoTexto}`} />
        </Field>
        <Field label="¿De dónde sale el dinero?">
          <Tabs
            value={desde}
            onChange={setDesde}
            items={[
              { value: 'admin' as const, label: 'Administración' },
              { value: 'caja' as const, label: 'De una caja abierta' },
            ]}
          />
        </Field>
        {desde === 'admin' ? (
          <Field label="Método">
            <select className="input" value={metodoOk} onChange={(e) => setMetodo(e.target.value)}>
              {metodos.map((mm) => (
                <option key={mm.codigo} value={mm.codigo}>
                  {mm.nombre}
                </option>
              ))}
            </select>
          </Field>
        ) : cajas.data?.cajas.length ? (
          <Field label="Caja" hint="Sale del efectivo de esa cajera y lo descuenta su cierre.">
            <select className="input" value={turnoId} onChange={(e) => setTurnoId(e.target.value)}>
              <option value="">Elige la caja…</option>
              {cajas.data.cajas.map((c) => (
                <option key={c.id} value={c.id}>
                  Caja de {c.cajero} (efectivo {x.moneda})
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="text-sm text-warn">No hay cajas abiertas ahora. Págalo por administración.</p>
        )}
      </div>
    </Modal>
  );
}

function VenceModal({ deuda: x, onClose }: { deuda: Deuda; onClose: () => void }) {
  const refrescar = useRefrescar();
  const [vence, setVence] = useState(x.vence ?? sumarDias(hoyISO(), 7));
  const m = useMutation({
    mutationFn: (v: string | null) => api(`/por-pagar/${x.origen === 'compra' ? 'compras' : 'cuentas'}/${x.id}/vence`, { method: 'PUT', body: { vence: v } }),
    onSuccess: () => (toast.success('Fecha de pago actualizada'), refrescar(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title={`Fecha de pago · ${x.acreedor}`}
      size="sm"
      onClose={onClose}
      footer={
        <>
          {x.vence && (
            <button className="btn-ghost" disabled={m.isPending} onClick={() => m.mutate(null)}>
              Quitar fecha
            </button>
          )}
          <button className="btn-primary" disabled={!vence || m.isPending} onClick={() => m.mutate(vence)}>
            <Check className="h-4 w-4" /> Guardar
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-steel-400">{x.concepto}</p>
      <Field label="Hay que pagarlo antes del">
        <input type="date" className="input" value={vence} onChange={(e) => setVence(e.target.value)} />
      </Field>
    </Modal>
  );
}

function AnularModal({ deuda: x, onClose }: { deuda: Deuda; onClose: () => void }) {
  const refrescar = useRefrescar();
  const [motivo, setMotivo] = useState('');
  const m = useMutation({
    mutationFn: () => api(`/por-pagar/cuentas/${x.id}/anular`, { body: { motivo } }),
    onSuccess: () => (toast.success('Cuenta anulada'), refrescar(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title={`Anular cuenta · ${x.acreedor}`}
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-danger" disabled={motivo.trim().length < 4 || m.isPending} onClick={() => m.mutate()}>
          <Ban className="h-4 w-4" /> Anular
        </button>
      }
    >
      <p className="mb-3 text-sm text-steel-400">Sale de lo que debemos y, si tenía abonos, se anulan (vuelven a la caja o a administración). Queda en la auditoría.</p>
      <Field label="Motivo">
        <input className="input" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. se cargó dos veces" />
      </Field>
    </Modal>
  );
}
