import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, EyeOff, HandCoins, ImageUp, Lock, ShieldCheck, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { debeCerrar } from '../../components/CerrarCajaAviso';
import { toast } from 'sonner';
import { DevolucionModal } from '../../components/Devolucion';
import { Field, Loading, Modal, PageHeader, Tabs } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { duracion, fechaHora, hora } from '../../lib/format';
import { useCatalogo, useTurno } from '../../lib/hooks';
import type { SobrePz } from '../../lib/types';
import { fmt, INFO, leerMonto, MONEDAS, type Moneda } from '../../lib/monedas';
import { AbrirTurno } from './Cobrar';

export default function MiTurno() {
  const { data: turno, isLoading } = useTurno();
  const [params] = useSearchParams();
  const [cerrar, setCerrar] = useState(params.get('cerrar') === '1');
  const [mov, setMov] = useState<null | 'egreso' | 'ingreso'>(null);
  const [devolucion, setDevolucion] = useState(false);
  const [cerrado, setCerrado] = useState<null | { numero: number; abiertoEn: string; cerradoEn: string }>(null);

  if (isLoading) return <Loading />;
  if (cerrado) {
    return (
      <div className="mx-auto mt-10 max-w-xl text-center">
        <div className="plate px-8 pb-10 pt-12">
          <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-3xl bg-ok/10 text-ok">
            <HandCoins className="h-10 w-10" />
          </div>
          <h2 className="font-wide text-3xl text-white">Turno #{cerrado.numero} cerrado</h2>
          <p className="mx-auto mt-3 max-w-sm text-steel-300">Entrega el dinero y los comprobantes. El detalle del cierre le llega al dueño.</p>
          <p className="mt-6 text-sm text-steel-500">
            {fechaHora(cerrado.abiertoEn)} → {hora(cerrado.cerradoEn)}
          </p>
          <button className="btn-ghost mx-auto mt-8" onClick={() => setCerrado(null)}>
            Listo
          </button>
        </div>
      </div>
    );
  }
  if (!turno) return <AbrirTurno />;

  return (
    <div>
      <PageHeader
        title={`Mi turno #${turno.numero}`}
        kicker="Turno abierto"
        actions={
          <>
            <button className="btn-ghost" onClick={() => setMov('egreso')}>
              <ArrowUpCircle className="h-4 w-4 text-bad" /> Registrar gasto
            </button>
            <button className="btn-ghost" onClick={() => setMov('ingreso')}>
              <ArrowDownCircle className="h-4 w-4 text-ok" /> Ingreso
            </button>
            <button className="btn-ghost" onClick={() => setDevolucion(true)}>
              <Undo2 className="h-4 w-4 text-sky-300" /> Devolución
            </button>
            <button className="btn-primary" onClick={() => setCerrar(true)}>
              <Lock className="h-4 w-4" /> Cerrar turno
            </button>
          </>
        }
      >
        Abierto a las {hora(turno.abiertoEn)} · lleva {duracion(turno.abiertoEn)}
      </PageHeader>
      {debeCerrar(turno.abiertoEn) && (
        <div className="mx-auto mt-4 flex max-w-2xl items-center gap-3 rounded-2xl border border-flame-500/30 bg-flame-500/[0.08] p-4 text-flame-100" data-testid="cerrar-caja-banner">
          <Lock className="h-5 w-5 shrink-0 text-flame-400" />
          <p className="flex-1 font-bold">El gimnasio ya cerró (10 p.m.): cierra tu turno hoy mismo. Un turno no puede quedar abierto para otro día.</p>
          <button className="btn-primary btn-sm" onClick={() => setCerrar(true)}>
            Cerrar turno
          </button>
        </div>
      )}

      <div className="plate mx-auto mt-4 max-w-2xl px-8 pb-10 pt-12 text-center">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-3xl bg-flame-500/10 text-flame-500">
          <EyeOff className="h-10 w-10" />
        </div>
        <h2 className="font-wide text-2xl text-white">Caja ciega</h2>
        <p className="mx-auto mt-3 max-w-md text-steel-300">
          Aquí no se muestra lo que llevas vendido. Al terminar tu turno cuenta el dinero de cada moneda, escribe cuánto entregas y administración hace el cuadre.
        </p>
        <div className="mx-auto mt-8 grid max-w-md gap-3 text-left text-sm text-steel-400">
          <p className="flex gap-3">
            <ArrowUpCircle className="h-5 w-5 shrink-0 text-bad" /> Si pagas algo con dinero de la caja, regístralo como gasto y guarda el comprobante.
          </p>
          <p className="flex gap-3">
            <Undo2 className="h-5 w-5 shrink-0 text-sky-300" /> Las devoluciones solo se hacen con el código del supervisor.
          </p>
        </div>
      </div>
      {(turno.sobres?.length ?? 0) > 0 && (
        <div className="mx-auto mt-4 max-w-2xl">
          <Sobres sobres={turno.sobres!} />
        </div>
      )}
      {mov && <MovimientoModal tipo={mov} onClose={() => setMov(null)} />}
      {devolucion && <DevolucionModal onClose={() => setDevolucion(false)} />}
      {cerrar && (
        <CerrarTurnoModal
          sobres={turno.sobres ?? []}
          onClose={() => setCerrar(false)}
          onDone={(r) => {
            setCerrar(false);
            setCerrado(r);
          }}
        />
      )}
    </div>
  );
}

/** Registrar gasto o ingreso de caja (lo usan cajera y administración). */
export function MovimientoModal({ tipo: tipoInicial, onClose, endpoint = '/pos/movimientos', onDone }: { tipo: 'egreso' | 'ingreso'; onClose: () => void; endpoint?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const { data: cat } = useCatalogo();
  const [tipo, setTipo] = useState<'egreso' | 'ingreso' | 'entrenador'>(tipoInicial);
  // Pago a entrenador: solo desde la caja propia de la cajera (sale de su cierre)
  const conEntrenador = endpoint === '/pos/movimientos';
  const [f, setF] = useState({ categoria: '', concepto: '', metodo: 'efectivo', moneda: 'COP' as Moneda, monto: '', referencia: '' });
  const [comprobante, setComprobante] = useState<string | null>(null);
  // Candado: un monto grande se confirma antes de registrarlo (ej. USD 100.000 escritos en vez de COP 100.000)
  const [grande, setGrande] = useState<null | { mensaje: string; texto: string; otraMoneda: boolean; moneda: Moneda }>(null);
  const categorias = tipo === 'entrenador' ? [] : (cat?.categorias[tipo] ?? []);
  const metodos = (cat?.metodos ?? []).filter((m) => m.monedas.includes(f.moneda));
  const m = useMutation({
    mutationFn: (confirmado: boolean) => api(endpoint, { body: { tipo, ...f, categoria: f.categoria || categorias[0], monto: leerMonto(f.monto), comprobante, confirmado } }),
    onSuccess: () => {
      toast.success(tipo === 'egreso' ? 'Gasto registrado' : 'Ingreso registrado', { description: 'Guarda el comprobante para entregarlo con tu cierre.' });
      ['turno', 'movimientos', 'finanzas'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      onDone?.();
      onClose();
    },
    onError: (e: Error) => {
      const d = e instanceof ApiError ? (e.details as { confirmar?: string; texto?: string; otraMoneda?: boolean; moneda?: Moneda } | undefined) : undefined;
      if (d?.confirmar === 'monto_grande') return setGrande({ mensaje: e.message, texto: d.texto ?? '', otraMoneda: !!d.otraMoneda, moneda: d.moneda ?? f.moneda });
      toast.error(e.message);
    },
  });
  const subir = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast.error('El archivo pesa más de 4 MB');
    const r = new FileReader();
    r.onload = () => setComprobante(String(r.result));
    r.readAsDataURL(file);
  };
  return (
    <Modal
      title={tipo === 'ingreso' ? 'Registrar ingreso de caja' : 'Registrar gasto de caja'}
      onClose={onClose}
      footer={
        tipo === 'entrenador' ? undefined :
        <button className="btn-primary" disabled={m.isPending || f.concepto.trim().length < 3 || leerMonto(f.monto) <= 0} onClick={() => m.mutate(false)}>
          Registrar
        </button>
      }
    >
      <div className="mb-4">
        <Tabs
          value={tipo}
          onChange={(t) => (setTipo(t), setF({ ...f, categoria: '' }))}
          items={[
            { value: 'egreso' as const, label: 'Gasto (sale dinero)' },
            ...(conEntrenador ? [{ value: 'entrenador' as const, label: 'Pago a entrenador' }] : []),
            { value: 'ingreso' as const, label: 'Ingreso (entra dinero)' },
          ]}
        />
      </div>
      {tipo === 'entrenador' ? (
        <PagoEntrenador onDone={() => (onDone?.(), onClose())} />
      ) : (
      <div className="grid grid-cols-2 gap-4">
        <Field label="Categoría">
          <select className="input" value={f.categoria || categorias[0]} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            {categorias.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Moneda">
          <Tabs value={f.moneda} onChange={(mo) => setF({ ...f, moneda: mo, metodo: (cat?.metodos ?? []).find((x) => x.monedas.includes(mo))?.codigo ?? 'efectivo' })} items={MONEDAS.map((x) => ({ value: x, label: INFO[x].simbolo }))} />
        </Field>
        <Field label="Concepto" className="col-span-2">
          <input className="input" value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} placeholder={tipo === 'egreso' ? 'Ej. pago de 5 botellones de agua' : 'Ej. sencillo que dejó el dueño'} />
        </Field>
        <Field label={`Monto (${INFO[f.moneda].simbolo})`}>
          <input className="input tnum text-lg" inputMode="decimal" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} />
        </Field>
        <Field label="Cómo">
          <select className="input" value={f.metodo} onChange={(e) => setF({ ...f, metodo: e.target.value })}>
            {metodos.map((x) => (
              <option key={x.codigo} value={x.codigo}>
                {x.nombre}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Referencia (opcional)">
          <input className="input" value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} />
        </Field>
        <Field label="Comprobante (foto o PDF)">
          <label className="btn-ghost w-full cursor-pointer">
            <ImageUp className="h-4 w-4" /> {comprobante ? 'Cambiar archivo' : 'Adjuntar'}
            <input type="file" accept="image/*,application/pdf" capture="environment" className="hidden" onChange={(e) => subir(e.target.files?.[0])} />
          </label>
        </Field>
        {comprobante?.startsWith('data:image') && <img src={comprobante} alt="Comprobante" className="col-span-2 max-h-48 rounded-xl object-contain" />}
      </div>
      )}
      {grande && (
        <Modal
          title={tipo === 'ingreso' ? 'Ingreso muy grande' : 'Gasto muy grande'}
          size="sm"
          onClose={() => setGrande(null)}
          footer={
            <>
              <button className="btn-ghost" onClick={() => setGrande(null)} data-testid="corregir-monto">
                Corregir
              </button>
              <button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate(true)} data-testid="confirmar-monto">
                Sí, es correcto
              </button>
            </>
          }
        >
          <div className="text-center" data-testid="candado-gasto">
            <p className="text-sm text-steel-400">Vas a registrar</p>
            <p className="tnum mt-1 font-wide text-2xl text-bad">{grande.texto}</p>
            {grande.otraMoneda && (
              <p className="mt-3 rounded-xl border border-warn/30 bg-warn/[0.08] p-3 text-sm font-bold text-warn">
                ¿Seguro que es en {INFO[grande.moneda].nombre.toLowerCase()}? Si son pesos, toca «Corregir» y cambia la moneda.
              </p>
            )}
            <p className="mt-3 text-sm text-steel-400">Revisa el monto y la moneda antes de confirmar. Queda registrado con tu nombre.</p>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

interface SaldoEntrenador {
  id: string;
  nombre: string;
  moneda: Moneda;
  acumuladoTexto: string;
  llevado: number;
  llevadoTexto: string;
  disponible: number;
  disponibleTexto: string;
}

/** La cajera le entrega dinero de su caja a un entrenador: sale de su cierre y se le descuenta de lo acumulado. */
function PagoEntrenador({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { data: cat } = useCatalogo();
  const { data: saldos } = useQuery({ queryKey: ['entrenadores-saldo'], queryFn: () => api<SaldoEntrenador[]>('/pos/entrenadores/saldo') });
  const [id, setId] = useState('');
  const [f, setF] = useState({ metodo: 'efectivo', moneda: 'COP' as Moneda, monto: '', nota: '' });
  const e = saldos?.find((x) => x.id === id);
  const metodos = (cat?.metodos ?? []).filter((m) => m.monedas.includes(f.moneda));
  const m = useMutation({
    mutationFn: () => api<{ entrenador: string; entregadoTexto: string; quedaTexto: string }>('/pos/entrenadores/pago', { body: { entrenadorId: id, metodo: f.metodo, moneda: f.moneda, monto: leerMonto(f.monto), nota: f.nota || null } }),
    onSuccess: (r) => {
      toast.success(`Le entregaste ${r.entregadoTexto} a ${r.entrenador}`, { description: `Sale de tu caja y se le descuenta. Le queda acumulado: ${r.quedaTexto}` });
      ['turno', 'movimientos', 'finanzas', 'entrenadores-saldo', 'nomina'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      onDone();
    },
    onError: (err: Error) => toast.error(err.message),
  });
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-white/[0.03] p-3 text-sm text-steel-300">
        Cuando un entrenador pide su dinero (personalizados o su parte de las clases), regístralo aquí: <b>sale de tu caja</b> (cuenta en tu cierre) y <b>se le descuenta</b> de lo que tiene acumulado.
      </p>
      <Field label="Entrenador">
        <select className="input" value={id} onChange={(ev) => setId(ev.target.value)}>
          <option value="">Elige quién recibe el dinero…</option>
          {(saldos ?? []).map((x) => (
            <option key={x.id} value={x.id}>
              {x.nombre} — disponible {x.disponibleTexto}
            </option>
          ))}
        </select>
      </Field>
      {e && (
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl border border-white/[0.06] p-2">
            <p className="text-steel-500">Acumulado</p>
            <p className="tnum font-bold text-white">{e.acumuladoTexto}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] p-2">
            <p className="text-steel-500">Ya se llevó</p>
            <p className="tnum font-bold text-amber-300">{e.llevadoTexto}</p>
          </div>
          <div className="rounded-xl border border-flame-500/30 bg-flame-500/[0.05] p-2">
            <p className="text-steel-500">Puede pedir</p>
            <p className="tnum font-bold text-flame-300">{e.disponible > 0 ? e.disponibleTexto : fmt(0, e.moneda)}</p>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Moneda">
          <Tabs value={f.moneda} onChange={(mo) => setF({ ...f, moneda: mo, metodo: (cat?.metodos ?? []).find((x) => x.monedas.includes(mo))?.codigo ?? 'efectivo' })} items={MONEDAS.map((x) => ({ value: x, label: INFO[x].simbolo }))} />
        </Field>
        <Field label="Cómo se lo diste">
          <select className="input" value={f.metodo} onChange={(ev) => setF({ ...f, metodo: ev.target.value })}>
            {metodos.map((x) => (
              <option key={x.codigo} value={x.codigo}>
                {x.nombre}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`Cuánto le entregas (${INFO[f.moneda].simbolo})`}>
          <input className="input tnum text-lg" inputMode="decimal" value={f.monto} onChange={(ev) => setF({ ...f, monto: ev.target.value })} placeholder="Ej. 50.000" />
        </Field>
        <Field label="Nota (opcional)">
          <input className="input" maxLength={120} value={f.nota} onChange={(ev) => setF({ ...f, nota: ev.target.value })} placeholder="Ej. pidió parte de sus personalizados" />
        </Field>
      </div>
      <button className="btn-primary w-full" disabled={!id || leerMonto(f.monto) <= 0 || m.isPending} onClick={() => m.mutate()}>
        <HandCoins className="h-4 w-4" /> Entregar {leerMonto(f.monto) > 0 ? fmt(leerMonto(f.monto), f.moneda) : ''} {e ? `a ${e.nombre}` : ''}
      </button>
    </div>
  );
}

/**
 * Sobres de personalizados: lo que la cajera cobró de personalizados se aparta para cada entrenador.
 * No entra al cierre: no lo cuenta ni lo declara.
 */
export function Sobres({ sobres }: { sobres: SobrePz[] }) {
  return (
    <div className="rounded-2xl border border-flame-500/25 bg-flame-500/[0.05] p-4 text-left" data-testid="sobres-pz">
      <p className="flex items-center gap-2 font-display font-extrabold text-white">
        <HandCoins className="h-5 w-5 text-flame-400" /> Sobres de personalizados
      </p>
      <p className="mt-1 text-sm text-steel-300">
        Este dinero es de los entrenadores: <b className="text-white">apártalo y no lo cuentes en tu cierre</b>. Se le entrega a cada uno cuando cobra.
      </p>
      <div className="mt-3 space-y-2">
        {sobres.map((s) => (
          <div key={s.entrenador} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-ink-950/50 px-3 py-2 text-sm" data-testid="sobre">
            <span className="flex-1 font-bold text-steel-100">
              {s.entrenador} <span className="text-xs font-normal text-steel-500">· {s.clientes} cliente(s)</span>
            </span>
            {s.montos.map((m) => (
              <span key={`${m.metodo}${m.moneda}`} className="tnum font-bold text-flame-200">
                {m.texto} <span className="text-xs font-normal text-steel-400">{m.nombre}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function CerrarTurnoModal({ sobres, onClose, onDone }: { sobres: SobrePz[]; onClose: () => void; onDone: (r: { numero: number; abiertoEn: string; cerradoEn: string }) => void }) {
  const qc = useQueryClient();
  const { data: cat } = useCatalogo();
  const [montos, setMontos] = useState<Record<string, string>>({});
  const [nota, setNota] = useState('');
  const [confirmo, setConfirmo] = useState(false);
  const m = useMutation({
    mutationFn: () =>
      api<{ numero: number; abiertoEn: string; cerradoEn: string }>('/pos/turno/cerrar', {
        body: {
          declaraciones: Object.entries(montos)
            .map(([k, v]) => {
              const [metodo, moneda] = k.split('|') as [string, Moneda];
              return { metodo, moneda, monto: leerMonto(v) };
            })
            .filter((d) => d.monto > 0),
          nota: nota || null,
        },
      }),
    onSuccess: (r) => {
      toast.success('Turno cerrado');
      void qc.invalidateQueries({ queryKey: ['turno'] });
      onDone(r);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal
      title="Cerrar turno"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Seguir trabajando
          </button>
          <button className="btn-primary" disabled={!confirmo || m.isPending} onClick={() => m.mutate()}>
            <Lock className="h-4 w-4" /> {m.isPending ? 'Cerrando…' : 'Cerrar y entregar'}
          </button>
        </>
      }
    >
      <div className="mb-5 flex gap-3 rounded-xl border border-flame-500/20 bg-flame-500/[0.06] p-4 text-sm text-steel-300">
        <ShieldCheck className="h-5 w-5 shrink-0 text-flame-500" />
        <p>Cuenta el dinero de cada moneda por separado y escribe cuánto entregas. Para transferencias, escribe lo que viste entrar. Deja en blanco lo que no tengas: el sistema compara y se lo informa a administración.</p>
      </div>
      {sobres.length > 0 && (
        <div className="mb-5">
          <Sobres sobres={sobres} />
          <p className="mt-2 text-xs text-steel-400">Lo de los sobres (también lo que entró por transferencia o pago móvil) NO lo sumes en lo que entregas.</p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {MONEDAS.map((mon) => {
          const mets = (cat?.metodos ?? []).filter((mt) => mt.monedas.includes(mon));
          if (!mets.length) return null;
          return (
            <div key={mon} className="rounded-2xl border border-white/[0.06] p-4">
              <p className="mb-3 font-display font-extrabold text-white">{INFO[mon].nombre}</p>
              <div className="space-y-3">
                {mets.map((mt) => {
                  const k = `${mt.codigo}|${mon}`;
                  return (
                    <Field key={k} label={mt.nombre}>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-steel-500">{INFO[mon].simbolo}</span>
                        <input className="input tnum pl-12" inputMode="decimal" placeholder={mon === 'COP' ? '0' : '0,00'} value={montos[k] ?? ''} onChange={(e) => setMontos((p) => ({ ...p, [k]: e.target.value }))} />
                      </div>
                    </Field>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <Field label="Nota (opcional)" className="mt-4">
        <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. un pago móvil pendiente por confirmar…" />
      </Field>
      <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-xl bg-white/[0.03] p-3 text-sm font-bold text-steel-200">
        <input type="checkbox" className="h-5 w-5 accent-[#FF8A10]" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} />
        Conté el dinero y lo entrego
      </label>
    </Modal>
  );
}
