/**
 * Las cajas no pueden quedar abiertas de un día para otro: el gimnasio cierra a las 10 p.m.
 * Desde las 10 p.m. (o si el turno se abrió otro día) sale un aviso grande para cerrar el turno.
 * Se puede posponer 10 minutos para terminar lo que se está cobrando.
 */
import { Lock, MoonStar } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hora, hoyISO } from '../lib/format';
import type { TurnoCiego } from '../lib/types';

export const HORA_CIERRE = 22;
const HORA_APERTURA = 5;
const POSPONER_MIN = 10;
const CLAVE = 'merkgusto.cerrarCaja.pospuesto';

/** ¿Este turno ya debería estar cerrado? */
export function debeCerrar(abiertoEn: string, ahora = new Date()) {
  const h = ahora.getHours();
  const deNoche = h >= HORA_CIERRE || h < HORA_APERTURA;
  const deOtroDia = hoyISO(new Date(abiertoEn)) !== hoyISO(ahora) && h >= HORA_APERTURA;
  return deNoche || deOtroDia;
}

export function CerrarCajaAviso({ turno }: { turno: TurnoCiego | null | undefined }) {
  const [ahora, setAhora] = useState(() => new Date());
  const [pospuesto, setPospuesto] = useState(() => Number(sessionStorage.getItem(CLAVE) ?? 0));
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!turno || !debeCerrar(turno.abiertoEn, ahora)) return null;
  if (pospuesto > ahora.getTime()) return null;
  if (pathname.startsWith('/mostrador/turno')) return null;

  const deOtroDia = hoyISO(new Date(turno.abiertoEn)) !== hoyISO(ahora);
  const posponer = () => {
    const hasta = Date.now() + POSPONER_MIN * 60_000;
    sessionStorage.setItem(CLAVE, String(hasta));
    setPospuesto(hasta);
  };
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-ink-950/90 p-4 backdrop-blur" data-testid="cerrar-caja-aviso">
      <div className="plate w-full max-w-xl animate-pop px-8 pb-8 pt-10 text-center">
        <div className="mx-auto mb-6 grid h-24 w-24 place-items-center rounded-3xl bg-flame-500/15 text-flame-400">
          <MoonStar className="h-12 w-12" />
        </div>
        <h2 className="font-wide text-3xl text-white">Por favor cierra la caja</h2>
        <p className="mx-auto mt-4 max-w-md text-lg text-steel-300">
          {deOtroDia ? (
            <>
              Tu turno #{turno.numero} está abierto desde el <b className="text-white">{new Date(turno.abiertoEn).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}</b>. Un turno no puede durar varios días.
            </>
          ) : (
            <>
              Ya son las <b className="text-white">{hora(ahora.toISOString())}</b> y el gimnasio cierra a las 10 p.m. Cierra tu turno #{turno.numero} y entrega el dinero.
            </>
          )}
        </p>
        <button className="btn-primary mx-auto mt-8 h-14 w-full max-w-sm text-lg" onClick={() => nav('/mostrador/turno?cerrar=1')}>
          <Lock className="h-5 w-5" /> Cerrar mi turno ahora
        </button>
        <button className="mt-4 text-sm font-bold text-steel-500 hover:text-steel-300" onClick={posponer}>
          Estoy terminando un cobro: recordarme en {POSPONER_MIN} minutos
        </button>
      </div>
    </div>
  );
}
