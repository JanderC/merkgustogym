/**
 * Mis personalizados (app del entrenador): la lista de clientes que pagaron (monto y fecha)
 * y lo que me toca en mi próximo pago. Si un cliente no aparece, es que no ha pagado.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, ChevronRight, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Titulo } from '../../components/app/AppUI';
import { Avatar, Loading } from '../../components/ui';
import { apiCoach, sesionCoach } from '../../lib/api';
import { fechaDia } from '../../lib/format';
import type { PersonalizadoCoach } from './tipos';

interface Respuesta {
  filas: Array<PersonalizadoCoach & { socioId: string; nombre: string; telefono: string | null; tieneFoto: boolean }>;
  tarifa: { mensual: string | null; semanal: string | null; comision: number };
  porCobrar: {
    llevadoTexto?: string | null;
    texto: string;
    cantidad: number;
    retenidoTexto: string | null;
    retenidos: number;
    detalle: Array<{ id: number; cliente: string; periodo: string; cobradoTexto: string; leTocaTexto: string; retenido: boolean; fecha: string }>;
  };
}

export function PersonalizadosCoach() {
  const { data, isLoading } = useQuery({ queryKey: ['coach-personalizados'], queryFn: () => apiCoach<Respuesta>('/personalizados'), refetchInterval: 60_000 });
  const [verDetalle, setVerDetalle] = useState(false);
  if (isLoading || !data) return <Loading />;
  // Solo los que pagaron: si un cliente no aparece, es que no se le ha pagado.
  // Por semana: solo los que pagaron ESTA semana (de calendario). Por mes: mientras su mes esté vigente.
  const lunes = lunesDeEstaSemana();
  const lista = data.filas
    .filter((f) => {
      const u = f.ultimoPago;
      if (!u || f.estado === 'debe' || f.estado === 'sin_pago') return false;
      if (u.tipoDuracion === 'semanas') return (u.inicio ?? '') >= lunes || diaLocal(u.fecha) >= lunes;
      return PAGADOS.includes(f.estado);
    })
    .sort((a, b) => +new Date(b.ultimoPago!.fecha) - +new Date(a.ultimoPago!.fecha));
  const p = data.porCobrar;
  const listos = p.detalle.filter((d) => !d.retenido);

  return (
    <div className="animate-rise">
      <Link to="/coach" className="mb-4 inline-flex items-center gap-1 text-sm font-bold text-steel-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Inicio
      </Link>
      <Titulo kicker="Entrenamiento personalizado">Mis personalizados</Titulo>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-3xl border border-flame-500/25 bg-gradient-to-br from-flame-500/[0.12] to-transparent p-5">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-flame-300">
            <Wallet className="h-4 w-4" /> Te toca en tu próximo pago
          </p>
          <p className="tnum mt-2 font-wide text-4xl text-white">{p.texto}</p>
          <p className="mt-1 text-sm text-steel-400">{p.cantidad} personalizado(s) cobrado(s) · todo es tuyo: el gimnasio te lo entrega</p>
          {p.llevadoTexto && <p className="mt-2 text-xs font-bold text-amber-300">Ya te llevaste {p.llevadoTexto} desde la caja: se descuenta en tu próximo pago</p>}
          {listos.length > 0 && (
            <button className="mt-3 text-xs font-bold text-flame-400" onClick={() => setVerDetalle(!verDetalle)}>
              {verDetalle ? 'Ocultar detalle' : 'Ver detalle'}
            </button>
          )}
          {verDetalle && (
            <div className="mt-2 space-y-1 border-t border-white/10 pt-2 text-xs">
              {listos.map((d) => (
                <p key={d.id} className="flex justify-between gap-3 text-steel-300">
                  <span>
                    {d.cliente} · pagó {d.cobradoTexto} el {diaPago(d.fecha)}
                  </span>
                  <span className="tnum font-bold">{d.leTocaTexto}</span>
                </p>
              ))}
            </div>
          )}
        </section>
        <section className="card p-5">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-steel-500">
            <Award className="h-4 w-4 text-flame-400" /> Tu tarifa
          </p>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">{data.tarifa.mensual ? `${data.tarifa.mensual} al mes` : 'Sin tarifa'}</p>
          {data.tarifa.semanal && <p className="text-sm text-steel-400">{data.tarifa.semanal} a la semana</p>}
          <p className="mt-3 text-xs text-steel-500">El cliente paga en recepción. En cuanto paga, aparece aquí en tu lista.</p>
          <div className="mt-4 rounded-xl bg-white/[0.03] p-3 text-center">
            <p className="tnum font-wide text-2xl text-ok">{lista.length}</p>
            <p className="text-[11px] text-steel-500">cliente(s) con su personalizado pagado</p>
          </div>
        </section>
      </div>

      <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-steel-500">Clientes que pagaron</h3>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {lista.map((f) => (
          <Link key={f.socioId} to={`/coach/clientes/${f.socioId}`} className="card flex items-center gap-3 p-3.5">
            <Avatar socioId={f.socioId} nombre={f.nombre} tieneFoto={f.tieneFoto} size={44} token={sesionCoach.token} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-steel-100">{f.nombre}</p>
              <p className="mt-0.5 text-sm">
                <b className="tnum text-white">{f.ultimoPago!.precioTexto}</b> <span className="text-steel-400">el {diaPago(f.ultimoPago!.fecha)}</span>
              </p>
              <p className="text-[11px] text-steel-500">
                {f.ultimoPago!.tipoDuracion === 'semanas' && f.ultimoPago!.inicio && f.ultimoPago!.fin
                  ? `Semana del ${diaCorto(f.ultimoPago!.inicio)} al ${diaCorto(f.ultimoPago!.fin)}`
                  : `${f.ultimoPago!.duracion}${f.hasta ? ` · hasta el ${fechaDia(f.hasta)}` : ''}`}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-steel-600" />
          </Link>
        ))}
        {!lista.length && <p className="text-sm text-steel-500">Todavía no tienes clientes con el personalizado pagado.</p>}
      </div>
    </div>
  );
}

const PAGADOS = ['al_dia', 'vence', 'por_empezar'];

/** Lunes de la semana actual (lunes a domingo), en la hora local. */
function lunesDeEstaSemana() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return diaLocal(d.toISOString(), d);
}
function diaLocal(ts: string, d = new Date(ts)) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** "lun 7 dic" */
function diaCorto(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Día en que pagó, en la hora local. */
function diaPago(ts: string) {
  return new Date(ts).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });
}
