/**
 * Ajustes que NO pasan por caja:
 *  • Asignar un personalizado: buscar al cliente, elegir entrenador y cobrarlo en caja
 *    (o, solo administración, registrarlo sin cobro con sus fechas).
 *  • Editar una membresía o un personalizado (fechas / plan): solo dueño y administración.
 * Nada de esto crea ventas ni cambia los totales de la caja; todo queda en la auditoría.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CalendarRange, Check, Lock, ShoppingCart, UserCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fecha, finPlan, hoyISO, periodoPersonalizado, sumarDias } from '../lib/format';
import { useCatalogo } from '../lib/hooks';
import { fmt, leerMonto, type Moneda } from '../lib/monedas';
import type { MembresiaCliente, PersonalizadoSocio, Plan, SocioLista } from '../lib/types';
import { EntrenadorAvatar } from './entrenadores';
import { SocioPicker } from './socios';
import { Avatar, cx, Field, Modal, Tabs } from './ui';

export const useEsGestion = () => {
  const { user } = useAuth();
  return user?.rol === 'dueno' || user?.rol === 'admin_caja';
};

const diasEntre = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000) + 1;

function AvisoSinCaja({ children }: { children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex gap-2.5 rounded-xl border border-sky-400/25 bg-sky-400/[0.06] p-3 text-sm text-sky-100">
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
      <p>{children ?? 'Esto no pasa por caja: no se cobra nada ni cambia el cierre. Queda registrado en la auditoría con tu nombre.'}</p>
    </div>
  );
}

function Fechas({ inicio, fin, setInicio, setFin }: { inicio: string; fin: string; setInicio: (s: string) => void; setFin: (s: string) => void }) {
  const ok = !!inicio && !!fin && fin >= inicio;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde">
          <input type="date" className="input" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </Field>
        <Field label="Vence el">
          <input type="date" className="input" value={fin} min={inicio} onChange={(e) => setFin(e.target.value)} />
        </Field>
      </div>
      <p className={cx('mt-2 text-xs', ok ? 'text-steel-400' : 'text-bad')}>
        {ok ? `${diasEntre(inicio, fin)} día(s): del ${fecha(inicio)} al ${fecha(fin)}` : 'El vencimiento no puede ser antes del inicio'}
      </p>
    </>
  );
}

// ═════════════ Editar membresía ═════════════

export function EditarMembresiaModal({ socioId, m, otras = [], onClose, onDone }: { socioId: string; m: MembresiaCliente; otras?: MembresiaCliente[]; onClose: () => void; onDone: () => void }) {
  const [modo, setModo] = useState<'correr' | 'fechas'>('correr');
  // Renovaciones ya pagadas que vienen después: alargan la vigencia aunque se edite esta
  const despues = otras.filter((x) => x.id !== m.id && x.estado === 'activa' && x.fechaInicio > m.fechaFin).sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
  return (
    <Modal title={`Editar membresía · ${m.plan}`} size="sm" onClose={onClose}>
      <AvisoSinCaja />
      {despues.length > 0 && (
        <div className="mb-4 rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-sm text-steel-200">
          <p className="font-bold text-warn">Tiene {despues.length} renovación(es) ya pagada(s) después de esta</p>
          <ul className="mt-1 space-y-0.5 text-xs text-steel-300">
            {despues.map((x) => (
              <li key={x.id}>
                {x.plan}: {fecha(x.fechaInicio)} → {fecha(x.fechaFin)}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-steel-400">
            Por eso le salen más días aunque edites esta. Si esas renovaciones fueron un cobro repetido, <b>anula esos tickets</b> en Panel › Ventas (así también sale el dinero de la caja).
          </p>
        </div>
      )}
      <div className="mb-4">
        <Tabs
          value={modo}
          onChange={setModo}
          items={[
            { value: 'correr', label: 'Correr días' },
            { value: 'fechas', label: 'Cambiar fechas o plan' },
          ]}
        />
      </div>
      {modo === 'correr' ? <CorrerDias socioId={socioId} m={m} onClose={onClose} onDone={onDone} /> : <CambiarFechas socioId={socioId} m={m} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

/** Correr días: ej. el gimnasio cerró 3 días → +3. Arrastra también las renovaciones ya pagadas. */
function CorrerDias({ socioId, m, onClose, onDone }: { socioId: string; m: MembresiaCliente; onClose: () => void; onDone: () => void }) {
  const [dias, setDias] = useState(1);
  const [soloFin, setSoloFin] = useState(true);
  const [motivo, setMotivo] = useState('');
  const ini = m.fechaInicio.slice(0, 10);
  const fin = m.fechaFin.slice(0, 10);
  const nuevoIni = soloFin ? ini : sumarDias(ini, dias);
  const nuevoFin = sumarDias(fin, dias);
  const g = useMutation({
    mutationFn: () => api<{ renovacionesCorridas: number }>(`/socios/${socioId}/membresias/${m.id}/correr`, { body: { dias, soloFin, motivo } }),
    onSuccess: (r) => (toast.success(`Listo: ahora vence el ${fecha(nuevoFin)}`, { description: r.renovacionesCorridas ? `También se corrieron ${r.renovacionesCorridas} renovación(es) ya pagadas.` : 'El lector ya recibe la nueva fecha.' }), onDone(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="grid gap-4">
      <div>
        <span className="label">¿Cuántos días?</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {[-7, -3, -1, 1, 3, 7, 15].map((n) => (
            <button key={n} type="button" onClick={() => setDias(n)} className={cx('chip cursor-pointer tnum', dias === n ? 'border-flame-500/60 bg-flame-500/10 text-flame-300' : 'border-white/10 text-steel-300')}>
              {n > 0 ? `+${n}` : n}
            </button>
          ))}
          <input className="input tnum h-9 w-20 py-1" inputMode="numeric" value={dias} onChange={(e) => setDias(Math.max(-60, Math.min(60, Number(e.target.value.replace(/[^\d-]/g, '')) || 0)))} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            { v: true, t: 'Solo el vencimiento', d: 'Le suma o quita días al final' },
            { v: false, t: 'Toda la membresía', d: 'Mueve inicio y vencimiento' },
          ] as const
        ).map((o) => (
          <button key={String(o.v)} type="button" onClick={() => setSoloFin(o.v)} className={cx('rounded-xl border p-2.5 text-left', soloFin === o.v ? 'border-flame-500/60 bg-flame-500/[0.08]' : 'border-white/[0.07]')}>
            <p className="text-sm font-bold text-steel-100">{o.t}</p>
            <p className="text-[11px] text-steel-500">{o.d}</p>
          </button>
        ))}
      </div>
      <div className="rounded-xl bg-white/[0.03] p-3 text-sm">
        <p className="text-steel-400">
          Hoy: {fecha(ini)} → {fecha(fin)}
        </p>
        <p className={cx('font-bold', nuevoFin < nuevoIni ? 'text-bad' : 'text-ok')}>
          Queda: {fecha(nuevoIni)} → {fecha(nuevoFin)}
        </p>
      </div>
      <Field label="Motivo">
        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. el gimnasio cerró por mantenimiento" />
      </Field>
      <button className="btn-primary" disabled={!dias || nuevoFin < nuevoIni || motivo.trim().length < 3 || g.isPending} onClick={() => g.mutate()}>
        <Check className="h-4 w-4" /> {g.isPending ? 'Guardando…' : `Correr ${dias > 0 ? '+' : ''}${dias} día(s)`}
      </button>
    </div>
  );
}

function CambiarFechas({ socioId, m, onClose, onDone }: { socioId: string; m: MembresiaCliente; onClose: () => void; onDone: () => void }) {
  const [inicio, setInicio] = useState(m.fechaInicio.slice(0, 10));
  const [fin, setFin] = useState(m.fechaFin.slice(0, 10));
  const [planId, setPlanId] = useState(m.planId);
  const [motivo, setMotivo] = useState('');
  const planes = useQuery({ queryKey: ['planes'], queryFn: () => api<Plan[]>('/planes') });
  const actual = planes.data?.find((p) => p.id === m.planId);
  const opciones = (planes.data ?? []).filter((p) => p.id === m.planId || (p.activo !== false && (!actual || p.personas === actual.personas)));
  const elegido = planes.data?.find((p) => p.id === planId);
  const cambio = inicio !== m.fechaInicio.slice(0, 10) || fin !== m.fechaFin.slice(0, 10) || planId !== m.planId;
  const g = useMutation({
    mutationFn: () => api(`/socios/${socioId}/membresias/${m.id}`, { method: 'PUT', body: { fechaInicio: inicio, fechaFin: fin, planId, motivo } }),
    onSuccess: () => (toast.success('Membresía actualizada. El lector ya recibe la nueva fecha.'), onDone(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="grid gap-4">
      <Field label="Plan" hint={planId !== m.planId ? 'Solo cambia el nombre del plan: el precio que pagó queda igual.' : undefined}>
        <select className="input" value={planId} onChange={(e) => setPlanId(Number(e.target.value))}>
          {opciones.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.id === m.planId ? ' (actual)' : ''}
            </option>
          ))}
          {!opciones.length && <option value={m.planId}>{m.plan}</option>}
        </select>
      </Field>
      <div>
        <Fechas inicio={inicio} fin={fin} setInicio={setInicio} setFin={setFin} />
        {elegido && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className="chip border-white/10 text-steel-300 hover:border-flame-500/40" onClick={() => setFin(finPlan(elegido, inicio))}>
              Calcular vencimiento ({elegido.duracion ?? elegido.nombre})
            </button>
            <button type="button" className="chip border-white/10 text-steel-300 hover:border-flame-500/40" onClick={() => setInicio(hoyISO())}>
              Empezar hoy
            </button>
          </div>
        )}
      </div>
      <Field label="Motivo del cambio">
        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. se inscribió el lunes, pagó antes del sistema…" />
      </Field>
      <button className="btn-primary" disabled={!cambio || fin < inicio || motivo.trim().length < 3 || g.isPending} onClick={() => g.mutate()}>
        <Check className="h-4 w-4" /> {g.isPending ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </div>
  );
}

// ═════════════ Editar fechas de un personalizado ═════════════

export function EditarPersonalizadoModal({ p, onClose, onDone }: { p: PersonalizadoSocio; onClose: () => void; onDone: () => void }) {
  const u = p.ultimo!;
  const [inicio, setInicio] = useState(u.fechaInicio.slice(0, 10));
  const [fin, setFin] = useState(u.fechaFin.slice(0, 10));
  const [motivo, setMotivo] = useState('');
  const g = useMutation({
    mutationFn: () => api(`/personalizados/${u.id}`, { method: 'PUT', body: { fechaInicio: inicio, fechaFin: fin, motivo } }),
    onSuccess: () => (toast.success('Fechas del personalizado actualizadas'), onDone(), onClose()),
    onError: (e: Error) => toast.error(e.message),
  });
  const cambio = inicio !== u.fechaInicio.slice(0, 10) || fin !== u.fechaFin.slice(0, 10);
  return (
    <Modal
      title={`Personalizado con ${p.entrenador}`}
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={!cambio || fin < inicio || motivo.trim().length < 3 || g.isPending} onClick={() => g.mutate()}>
          <Check className="h-4 w-4" /> Guardar fechas
        </button>
      }
    >
      <AvisoSinCaja>Solo cambian las fechas de este periodo. Lo cobrado y lo que le toca al entrenador quedan igual. Queda en la auditoría.</AvisoSinCaja>
      <div className="grid gap-4">
        <Fechas inicio={inicio} fin={fin} setInicio={setInicio} setFin={setFin} />
        <Field label="Motivo del cambio">
          <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. empezó una semana después" />
        </Field>
      </div>
    </Modal>
  );
}

// ═════════════ Corregir el cobro de un personalizado ═════════════

type PeriodoPz = NonNullable<PersonalizadoSocio['periodos']>[number];

/** La cajera marcó "mes" y pagaron la semana (o al revés): corrige el ticket, el cierre y lo del entrenador. */
export function CorregirCobroPzModal({ p, x, onClose, onDone }: { p: PersonalizadoSocio; x: PeriodoPz; onClose: () => void; onDone: () => void }) {
  const moneda = (x.moneda ?? 'COP') as Moneda;
  const [periodo, setPeriodo] = useState<'semanas' | 'meses'>(x.tipoDuracion === 'meses' ? 'semanas' : 'meses');
  const [cantidad, setCantidad] = useState(1);
  const [precio, setPrecio] = useState('');
  const sugerido = periodoPersonalizado({ tipoDuracion: periodo, cantidad }, x.fechaInicio.slice(0, 10));
  const [fechas, setFechas] = useState<{ inicio: string; fin: string } | null>(null);
  const inicio = fechas?.inicio ?? sugerido.inicio;
  const fin = fechas?.fin ?? sugerido.fin;
  const [motivo, setMotivo] = useState('');
  const monto = leerMonto(precio);
  const g = useMutation({
    mutationFn: () => api<{ ticket: number; diferenciaTexto: string; diferencia: number }>(`/personalizados/${x.id}/cobro`, { method: 'PUT', body: { periodo, cantidad, precio: monto, fechaInicio: inicio, fechaFin: fin, motivo } }),
    onSuccess: (r) => {
      toast.success(`Ticket #${r.ticket} corregido`, { description: `${r.diferencia < 0 ? 'Se descontaron' : 'Se sumaron'} ${r.diferenciaTexto.replace('-', '')} del cierre de caja y de lo que le toca al entrenador.` });
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title={`Corregir cobro · ${p.entrenador}`}
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={x.liquidado || monto <= 0 || fin < inicio || motivo.trim().length < 3 || g.isPending} onClick={() => g.mutate()}>
          <Check className="h-4 w-4" /> Guardar corrección
        </button>
      }
    >
      <div className="mb-4 rounded-xl bg-white/[0.03] p-3 text-sm text-steel-300">
        Se cobró: <b className="text-white">{x.duracion}</b>
        {x.precio !== undefined && <> por <b className="text-white">{fmt(x.precio, moneda)}</b></>}
        {x.ticket && <> · ticket #{x.ticket}</>}
      </div>
      {x.liquidado ? (
        <p className="rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-sm text-warn">
          Este personalizado ya se le pagó al entrenador. Anula primero esa liquidación en <b>Pagos</b>, corrige el cobro aquí y vuelve a liquidar.
        </p>
      ) : (
        <AvisoSinCaja>Cambia el ticket: el cierre de caja de ese día y lo que le toca al entrenador quedan con lo que de verdad se cobró. Queda en la auditoría.</AvisoSinCaja>
      )}
      <div className="grid gap-4">
        <Field label="Lo que realmente pagó">
          <Tabs
            value={periodo}
            onChange={(v) => (setPeriodo(v), setFechas(null))}
            items={[
              { value: 'semanas' as const, label: 'Por semana' },
              { value: 'meses' as const, label: 'Por mes' },
            ]}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={periodo === 'semanas' ? 'Semanas' : 'Meses'}>
            <input className="input tnum" type="number" min={1} max={24} value={cantidad} onChange={(e) => (setCantidad(Math.max(1, Math.min(24, Number(e.target.value) || 1))), setFechas(null))} />
          </Field>
          <Field label={`Monto que pagó (${moneda})`}>
            <input className="input tnum" inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="Ej. 25.000" />
          </Field>
        </div>
        <Fechas inicio={inicio} fin={fin} setInicio={(v) => setFechas({ inicio: v, fin })} setFin={(v) => setFechas({ inicio, fin: v })} />
        {monto > 0 && x.precio !== undefined && monto !== x.precio && (
          <p className="text-sm text-steel-300">
            {monto < x.precio ? 'Se descuentan' : 'Se suman'} <b className="text-white">{fmt(Math.abs(monto - x.precio), moneda)}</b> del cierre de caja de ese día.
          </p>
        )}
        <Field label="Motivo del cambio">
          <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. pagó la semana y se marcó el mes" />
        </Field>
      </div>
    </Modal>
  );
}

/** Cambiar el entrenador de un personalizado (la cajera eligió el que no era). */
export function CambiarEntrenadorPzModal({ p, x, onClose, onDone }: { p: PersonalizadoSocio; x: PeriodoPz; onClose: () => void; onDone: () => void }) {
  const { data: cat } = useCatalogo();
  const entrenadores = (cat?.entrenadores ?? []).filter((e) => e.id !== p.entrenadorId);
  const [ent, setEnt] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const g = useMutation({
    mutationFn: () => api<{ entrenador: string; anterior: string }>(`/personalizados/${x.id}/entrenador`, { method: 'PUT', body: { entrenadorId: ent, motivo } }),
    onSuccess: (r) => {
      toast.success(`Ahora es de ${r.entrenador}`, { description: `Se quitó de la lista de ${r.anterior} y lo que le toca pasa a ${r.entrenador}.` });
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      title={`Cambiar entrenador · ${p.entrenador}`}
      size="sm"
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={x.liquidado || !ent || motivo.trim().length < 3 || g.isPending} onClick={() => g.mutate()}>
          <Check className="h-4 w-4" /> Pasarlo
        </button>
      }
    >
      <div className="mb-4 rounded-xl bg-white/[0.03] p-3 text-sm text-steel-300">
        {x.duracion} · {fecha(x.fechaInicio)} → {fecha(x.fechaFin)}
        {x.ticket && <> · ticket #{x.ticket}</>}
      </div>
      {x.liquidado ? (
        <p className="rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-sm text-warn">
          Este personalizado ya se le pagó a {p.entrenador}. Anula primero esa liquidación en <b>Pagos</b>, cámbialo aquí y vuelve a liquidar.
        </p>
      ) : (
        <AvisoSinCaja>El cobro no cambia. Sale de la lista de {p.entrenador} y lo que le toca pasa al entrenador que elijas. Queda en la auditoría y en los avisos.</AvisoSinCaja>
      )}
      <div className="grid gap-4">
        <Field label="¿De quién es?">
          <div className="grid gap-2">
            {entrenadores.map((e) => (
              <button
                key={e.id}
                data-testid="pz-entrenador"
                onClick={() => setEnt(e.id)}
                className={cx('flex items-center gap-3 rounded-2xl border p-2.5 text-left transition', ent === e.id ? 'border-flame-500/60 bg-flame-500/[0.08] ring-2 ring-flame-500/25' : 'border-white/[0.07] hover:border-white/15')}
              >
                <EntrenadorAvatar e={e} size={32} />
                <span className="truncate font-bold text-steel-100">{e.nombre}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field label="Motivo del cambio">
          <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. la cajera eligió otro entrenador" />
        </Field>
      </div>
    </Modal>
  );
}

// ═════════════ Asignar personalizado ═════════════

type Modo = 'cobrar' | 'sin_cobro';

export function AsignarPersonalizadoModal({ socioInicial, onClose }: { socioInicial?: { id: string; nombre: string; tieneFoto: boolean; codigo?: number }; onClose: () => void }) {
  const gestion = useEsGestion();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data: cat } = useCatalogo();
  const [socio, setSocio] = useState(socioInicial ?? null);
  const [ent, setEnt] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>('cobrar');
  const [inicio, setInicio] = useState(hoyISO());
  const [fin, setFin] = useState(finPlan({ tipoDuracion: 'meses', cantidad: 1 }, hoyISO()));
  const [motivo, setMotivo] = useState('');
  const entrenadores = cat?.entrenadores ?? [];
  const e = entrenadores.find((x) => x.id === ent);

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['personalizados'] });
    if (socio) void qc.invalidateQueries({ queryKey: ['socio', socio.id] });
  };
  const soloAsignar = useMutation({
    mutationFn: () => api(`/socios/${socio!.id}/entrenador`, { method: 'PUT', body: { entrenadorId: ent } }),
    onSuccess: () => (toast.success(`${socio!.nombre} quedó con ${e?.nombre}. Ya aparece en su app y en "Sin pagar".`), refrescar(), onClose()),
    onError: (er: Error) => toast.error(er.message),
  });
  const sinCobro = useMutation({
    mutationFn: () => api('/personalizados/sin-cobro', { body: { socioId: socio!.id, entrenadorId: ent, fechaInicio: inicio, fechaFin: fin, motivo } }),
    onSuccess: () => (toast.success(`Personalizado registrado sin cobro hasta el ${fecha(fin)}`), refrescar(), onClose()),
    onError: (er: Error) => toast.error(er.message),
  });

  const listo = !!socio && !!ent;
  const footer =
    modo === 'cobrar' ? (
      <>
        <button className="btn-ghost" disabled={!listo || soloAsignar.isPending} onClick={() => soloAsignar.mutate()} title="Queda como su cliente; se cobra después">
          <UserCheck className="h-4 w-4" /> Solo asignar
        </button>
        <button className="btn-primary" disabled={!listo} onClick={() => (onClose(), nav(`/mostrador?cliente=${socio!.id}&personalizado=${ent}`))}>
          <ShoppingCart className="h-4 w-4" /> Ir a cobrar
        </button>
      </>
    ) : (
      <button className="btn-primary" disabled={!listo || fin < inicio || motivo.trim().length < 3 || sinCobro.isPending} onClick={() => sinCobro.mutate()}>
        <Check className="h-4 w-4" /> Registrar sin cobro
      </button>
    );

  return (
    <Modal title="Asignar personalizado" onClose={onClose} footer={footer}>
      <div className="grid gap-5">
        <div>
          <span className="label">1 · Cliente</span>
          {socio ? (
            <div className="flex items-center gap-3 rounded-2xl border border-flame-500/30 bg-flame-500/[0.05] p-3">
              <Avatar socioId={socio.id} nombre={socio.nombre} tieneFoto={socio.tieneFoto} size={40} />
              <p className="flex-1 font-bold text-steel-100">
                {socio.nombre} {socio.codigo !== undefined && <span className="text-xs font-normal text-steel-500">#{socio.codigo}</span>}
              </p>
              {!socioInicial && (
                <button className="btn-ghost btn-sm" onClick={() => setSocio(null)} title="Cambiar de cliente">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <SocioPicker autoFocus placeholder="Buscar por nombre, cédula, teléfono o código…" onPick={(s: SocioLista) => setSocio({ id: s.id, nombre: `${s.nombre} ${s.apellido}`.trim(), tieneFoto: s.tieneFoto, codigo: s.codigo })} />
          )}
        </div>

        <div>
          <span className="label">2 · Entrenador</span>
          {entrenadores.length === 0 ? (
            <p className="rounded-xl border border-warn/25 bg-warn/[0.06] p-3 text-sm text-warn">
              Ningún entrenador tiene precio de personalizado. El dueño lo pone en Panel › Entrenadores › editar (lápiz) › “Da entrenamiento personalizado”.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {entrenadores.map((x) => (
                <button
                  key={x.id}
                  onClick={() => setEnt(x.id)}
                  className={cx('flex items-center gap-3 rounded-2xl border p-3 text-left transition', ent === x.id ? 'border-flame-500/60 bg-flame-500/[0.08] ring-2 ring-flame-500/25' : 'border-white/[0.07] hover:border-white/15')}
                >
                  <EntrenadorAvatar e={x} size={38} />
                  <div className="min-w-0">
                    <p className="truncate font-bold text-steel-100">{x.nombre}</p>
                    <p className="truncate text-xs text-steel-500">
                      {fmt(x.mensual, x.moneda)} al mes{x.semanal ? ` · ${fmt(x.semanal, x.moneda)} sem.` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {gestion && (
          <div>
            <span className="label">3 · ¿Cómo?</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { v: 'cobrar', t: 'Cobrar en caja', d: 'Lo normal: se cobra y suma a la caja', icon: ShoppingCart },
                  { v: 'sin_cobro', t: 'Sin cobro', d: 'Ya pagó antes, cortesía o corrección', icon: CalendarRange },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  onClick={() => setModo(o.v)}
                  className={cx('flex items-start gap-2.5 rounded-2xl border p-3 text-left transition', modo === o.v ? 'border-flame-500/60 bg-flame-500/[0.08]' : 'border-white/[0.07] hover:border-white/15')}
                >
                  <o.icon className={cx('mt-0.5 h-4 w-4', modo === o.v ? 'text-flame-400' : 'text-steel-500')} />
                  <div>
                    <p className="text-sm font-bold text-steel-100">{o.t}</p>
                    <p className="text-xs text-steel-500">{o.d}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {modo === 'sin_cobro' && gestion && (
          <div>
            <AvisoSinCaja>No suma a la caja ni le genera pago al entrenador. Queda registrado en la auditoría con tu nombre.</AvisoSinCaja>
            <Fechas inicio={inicio} fin={fin} setInicio={setInicio} setFin={setFin} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                ['1 semana', { tipoDuracion: 'semanas', cantidad: 1 }],
                ['1 mes', { tipoDuracion: 'meses', cantidad: 1 }],
                ['3 meses', { tipoDuracion: 'meses', cantidad: 3 }],
              ].map(([l, d]) => (
                <button key={l as string} type="button" className="chip border-white/10 text-steel-300 hover:border-flame-500/40" onClick={() => setFin(finPlan(d as Parameters<typeof finPlan>[0], inicio))}>
                  {l as string}
                </button>
              ))}
            </div>
            <Field label="Motivo" className="mt-4">
              <input className="input" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} placeholder="Ej. pagó en efectivo al entrenador antes del sistema" />
            </Field>
          </div>
        )}

        {modo === 'cobrar' && listo && (
          <p className="flex items-center gap-2 text-sm text-steel-400">
            <Award className="h-4 w-4 text-flame-400" />
            <span>
              <b className="text-steel-200">Ir a cobrar</b> abre la caja con el personalizado ya puesto. <b className="text-steel-200">Solo asignar</b> lo deja como su cliente (aparece en “Sin pagar”).
            </span>
          </p>
        )}
      </div>
    </Modal>
  );
}
