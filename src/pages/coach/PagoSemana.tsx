/** "Pagó el 3 nov · semana 2 de 4": cuándo pagó y en qué semana va de lo que tiene pagado. */
import { CalendarCheck } from 'lucide-react';
import { cx } from '../../components/ui';

export type Semana = { semana: number; de: number } | null | undefined;

const diaMes = (iso: string) => {
  const d = new Date(iso.length > 10 ? iso : `${iso}T12:00:00`);
  return d.toLocaleDateString('es-VE', { day: 'numeric', month: 'short' }).replace('.', '');
};

export function PagoSemana({ etiqueta, pagoEl, semana, className, monto }: { etiqueta?: string; pagoEl?: string | null; semana?: Semana; className?: string; monto?: string | null }) {
  if (!pagoEl && !semana) return null;
  return (
    <p className={cx('flex flex-wrap items-center gap-1.5 text-[11px] text-steel-400', className)}>
      <CalendarCheck className="h-3 w-3 text-steel-500" />
      {etiqueta && <span className="font-bold text-steel-300">{etiqueta}:</span>}
      {pagoEl && (
        <span>
          pagó {monto && <b className="tnum text-white">{monto}</b>} el {diaMes(pagoEl)}
        </span>
      )}
      {semana && (
        <span className={cx('rounded-full px-1.5 py-px font-bold', semana.semana >= semana.de ? 'bg-warn/15 text-warn' : 'bg-flame-500/10 text-flame-300')}>
          semana {semana.semana} de {semana.de}
        </span>
      )}
    </p>
  );
}
