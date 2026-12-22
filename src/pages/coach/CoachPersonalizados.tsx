/**
 * Mis personalizados (app del entrenador), sin fechas:
 *  • Pagados: clientes que pagaron y que todavía no he cobrado. Cuando cobro, salen de la lista
 *    y vuelven a "no han pagado" hasta que paguen uno nuevo.
 *  • Lo que me toca cuando cobre.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Titulo } from '../../components/app/AppUI';
import { Avatar, Loading } from '../../components/ui';
import { apiCoach, sesionCoach } from '../../lib/api';
import type { PersonalizadoCoach } from './tipos';

type FilaCoach = PersonalizadoCoach & { socioId: string; nombre: string; telefono: string | null; tieneFoto: boolean };
interface Respuesta {
  filas: FilaCoach[];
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
  const pagados = data.filas.filter((f) => f.estado === 'pagado');
  const deben = data.filas.filter((f) => f.estado === 'debe');
  const noPagan = data.filas.filter((f) => f.estado === 'sin_pago');
  const p = data.porCobrar;
  const listos = p.detalle.filter((d) => !d.retenido);
  const precios = [data.tarifa.mensual, data.tarifa.semanal].filter(Boolean);

  return (
    <div className="animate-rise">
      <Link to="/coach" className="mb-4 inline-flex items-center gap-1 text-sm font-bold text-steel-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Inicio
      </Link>
      <Titulo kicker="Entrenamiento personalizado">Mis personalizados</Titulo>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-3xl border border-flame-500/25 bg-gradient-to-br from-flame-500/[0.12] to-transparent p-5">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-flame-300">
            <Wallet className="h-4 w-4" /> Te toca cuando cobres
          </p>
          <p className="tnum mt-2 font-wide text-4xl text-white">{p.texto}</p>
          <p className="mt-1 text-sm text-steel-400">{p.cantidad} personalizado(s) pagado(s) · el gimnasio te lo aparta y te lo entrega cuando cobras</p>
          {p.llevadoTexto && <p className="mt-2 text-xs font-bold text-amber-300">Ya te llevaste {p.llevadoTexto} desde la caja: se descuenta cuando cobres</p>}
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
                    {d.cliente} · pagó {d.cobradoTexto}
                  </span>
                  <span className="tnum font-bold">{d.leTocaTexto}</span>
                </p>
              ))}
            </div>
          )}
        </section>
        <section className="card p-5">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-steel-500">
            <Award className="h-4 w-4 text-flame-400" /> Tus precios
          </p>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">{precios.length ? precios.join(' · ') : 'Sin precio'}</p>
          <p className="mt-3 text-xs text-steel-500">El cliente paga en recepción y aparece aquí como pagado. Cuando cobras, sale de la lista hasta que pague otro.</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.03] p-3">
              <p className="tnum font-wide text-2xl text-ok">{pagados.length}</p>
              <p className="text-[11px] text-steel-500">pagados</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3">
              <p className="tnum font-wide text-2xl text-sky-300">{deben.length}</p>
              <p className="text-[11px] text-steel-500">deben</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] p-3">
              <p className="tnum font-wide text-2xl text-warn">{noPagan.length}</p>
              <p className="text-[11px] text-steel-500">no han pagado</p>
            </div>
          </div>
        </section>
      </div>

      <Lista titulo="Pagaron" filas={pagados} vacio="Todavía no tienes clientes con el personalizado pagado." color="text-ok" />
      {deben.length > 0 && <Lista titulo="Deben una parte" filas={deben} color="text-sky-300" />}
      {noPagan.length > 0 && <Lista titulo="No han pagado" filas={noPagan} color="text-warn" />}
    </div>
  );
}

function Lista({ titulo, filas, vacio, color }: { titulo: string; filas: FilaCoach[]; vacio?: string; color: string }) {
  return (
    <>
      <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-steel-500">{titulo}</h3>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {filas.map((f) => (
          <div key={f.socioId} className="card flex items-center gap-3 p-3.5" data-testid="coach-pz">
            <Avatar socioId={f.socioId} nombre={f.nombre} tieneFoto={f.tieneFoto} size={44} token={sesionCoach.token} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-steel-100">{f.nombre}</p>
              <p className={`mt-0.5 text-sm font-bold ${color}`}>
                {f.texto}
                {f.estado === 'pagado' && f.pendienteTexto && <span className="tnum font-normal text-steel-300"> · {f.pendienteTexto}</span>}
              </p>
            </div>
          </div>
        ))}
        {!filas.length && vacio && <p className="text-sm text-steel-500">{vacio}</p>}
      </div>
    </>
  );
}
