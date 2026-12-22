/**
 * Campanita de AVISOS DE CAMBIOS: cada corrección sobre algo ya hecho (cobro corregido,
 * fechas cambiadas, ticket anulado, liquidación anulada…) aparece aquí con quién, cuándo y por qué.
 * Lo "nuevo" se cuenta desde la última vez que se abrió la campanita (se guarda en este equipo).
 */
import { useQuery } from '@tanstack/react-query';
import { Bell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './ui';

export interface Aviso {
  id: number;
  fecha: string;
  accion: string;
  quien: string;
  entrenador: string | null;
  cliente: string | null;
  titulo: string;
  detalle: string;
  motivo: string | null;
}

const hace = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-VE', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
};

/** Algo pendiente que no se borra al verlo (ej. una cuenta vencida): queda fijo arriba hasta resolverlo. */
export interface Alerta {
  clave: string;
  titulo: string;
  detalle: string;
  grave: boolean;
  enlace?: string;
}

export function AvisosCampana({ clave, cargar, ocultarQuien, cargarAlertas }: { clave: string; cargar: () => Promise<Aviso[]>; ocultarQuien?: boolean; cargarAlertas?: () => Promise<Alerta[]> }) {
  const llave = `merkgusto.avisos.${clave}`;
  const { data = [] } = useQuery({
    queryKey: ['avisos', clave],
    queryFn: cargar,
    refetchInterval: 60_000,
  });
  const [visto, setVisto] = useState<number>(() => Number(localStorage.getItem(llave) ?? 0));
  const [abierto, setAbierto] = useState(false);
  const nuevos = data.filter((a) => a.id > visto).length;
  const { data: alertas = [] } = useQuery({ queryKey: ['avisos-alertas', clave], queryFn: () => cargarAlertas!(), enabled: !!cargarAlertas, refetchInterval: 5 * 60_000 });
  const graves = alertas.filter((a) => a.grave).length;

  // Primera vez en este equipo: no mostrar todo el historial como "nuevo"
  useEffect(() => {
    if (!localStorage.getItem(llave) && data.length) {
      // Se muestran como nuevos solo los 3 más recientes
      const corte = Math.min(...data.slice(0, 3).map((a) => a.id)) - 1;
      localStorage.setItem(llave, String(corte));
      setVisto(corte);
    }
  }, [data, llave]);

  const abrir = () => {
    setAbierto(true);
    if (data.length) {
      const max = Math.max(...data.map((a) => a.id));
      localStorage.setItem(llave, String(max));
    }
  };
  const cerrar = () => {
    setAbierto(false);
    setVisto(Number(localStorage.getItem(llave) ?? 0));
  };

  return (
    <>
      <button
        onClick={abrir}
        title="Avisos de cambios"
        data-testid="avisos-campana"
        className={cx('relative grid h-10 w-10 place-items-center rounded-xl border transition', nuevos || alertas.length ? 'border-flame-500/50 text-flame-400' : 'border-white/[0.08] text-steel-400 hover:text-steel-100')}
      >
        <Bell className="h-4 w-4" />
        {nuevos > 0 && (
          <span data-testid="avisos-nuevos" className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-flame-500 px-1 text-[11px] font-extrabold text-white">
            {nuevos > 9 ? '9+' : nuevos}
          </span>
        )}
        {nuevos === 0 && alertas.length > 0 && <span data-testid="avisos-alerta" className={cx('absolute -right-1 -top-1 h-3 w-3 rounded-full ring-2 ring-ink-950', graves ? 'bg-bad' : 'bg-warn')} />}
      </button>
      {abierto &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex justify-end bg-black/60" onClick={cerrar}>
            <aside className="flex h-full w-full max-w-md flex-col border-l border-white/[0.08] bg-ink-950" onClick={(e) => e.stopPropagation()}>
              <header className="flex items-center gap-3 border-b border-white/[0.06] p-4">
                <Bell className="h-5 w-5 text-flame-500" />
                <div className="flex-1">
                  <p className="font-display font-extrabold text-white">Avisos de cambios</p>
                  <p className="text-xs text-steel-500">Correcciones sobre cobros, fechas, tickets y pagos</p>
                </div>
                <button onClick={cerrar} className="rounded-lg p-2 text-steel-400 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {alertas.map((a) => (
                  <a
                    key={a.clave}
                    href={a.enlace}
                    data-testid="alerta"
                    onClick={(e) => {
                      if (!a.enlace) return;
                      e.preventDefault();
                      cerrar();
                      window.history.pushState(null, '', a.enlace);
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    className={cx('block rounded-xl border p-3', a.grave ? 'border-bad/40 bg-bad/[0.07]' : 'border-warn/40 bg-warn/[0.06]')}
                  >
                    <p className={cx('text-sm font-bold', a.grave ? 'text-bad' : 'text-warn')}>{a.titulo}</p>
                    <p className="mt-1 text-sm text-steel-300">{a.detalle}</p>
                  </a>
                ))}
                {data.length === 0 && <p className="text-sm text-steel-400">No hay cambios recientes.</p>}
                {data.map((a) => (
                  <div key={a.id} data-testid="aviso" className={cx('rounded-xl border p-3', a.id > visto ? 'border-flame-500/40 bg-flame-500/[0.06]' : 'border-white/[0.06] bg-white/[0.02]')}>
                    <div className="flex items-start gap-2">
                      {a.id > visto && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-flame-500" />}
                      <p className="flex-1 text-sm font-bold text-steel-100">{a.titulo}</p>
                    </div>
                    {a.detalle && <p className="mt-1 text-sm text-steel-300">{a.detalle}</p>}
                    {a.motivo && <p className="mt-1 text-xs italic text-steel-400">Motivo: {a.motivo}</p>}
                    <p className="mt-1.5 text-[11px] text-steel-500">
                      {hace(a.fecha)}
                      {!ocultarQuien && <> · por {a.quien}</>}
                    </p>
                  </div>
                ))}
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
