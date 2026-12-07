import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoorOpen, Lock, Receipt } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { hora } from '../lib/format';
import { useEsGestion } from './AjustesAdmin';
import { cx, Field, Loading, Modal } from './ui';

/** Motivos de administración (sin cobro): quedan en la auditoría con quién abrió. */
const RAPIDOS = ['Proveedor o técnico', 'Personal del gimnasio', 'Emergencia'];

interface TicketPuerta {
  id: string;
  numero: number;
  creadoEn: string;
  cliente: string | null;
  detalle: string;
  personas: number;
  usadas: number;
  quedan: number;
}

/** Abre la puerta con un ticket pagado (día, rutina o clase). Lo usan la caja y el aviso de venta hecha. */
export function useAbrirConTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ventaId: string) => api('/lector/abrir-puerta', { body: { ventaId } }),
    onSuccess: () => {
      toast.success('Puerta abierta');
      void qc.invalidateQueries({ queryKey: ['puerta-tickets'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/**
 * La puerta solo se abre cuando alguien pagó: con un ticket de día / rutina / clase de la última hora
 * (tantas veces como personas pagaron). Por motivo, sin cobro, solo dueño o administración.
 */
export function AbrirPuerta() {
  const gestion = useEsGestion();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const cerrar = () => {
    setAbierto(false);
    setMotivo('');
  };
  const tickets = useQuery({ queryKey: ['puerta-tickets'], queryFn: () => api<TicketPuerta[]>('/lector/puerta/tickets'), enabled: abierto, refetchInterval: abierto ? 15_000 : false });
  const conTicket = useAbrirConTicket();
  const porMotivo = useMutation({
    mutationFn: (m: string) => api('/lector/abrir-puerta', { body: { motivo: m } }),
    onSuccess: (_r, m) => {
      toast.success(`Puerta abierta · ${m}`);
      cerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const lista = (tickets.data ?? []).filter((t) => t.quedan > 0);
  return (
    <>
      <button className="btn-ghost btn-sm" onClick={() => setAbierto(true)} title="Se abre con un cobro de día, rutina o clase">
        <DoorOpen className="h-4 w-4 text-flame-400" /> Abrir puerta
      </button>
      {abierto && (
        <Modal title="Abrir puerta" size="sm" onClose={cerrar}>
          <div className="mb-4 flex gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-sm text-steel-300">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />
            <p>La puerta se abre cuando alguien paga: cobra el día, la rutina o la clase y ábrela con su ticket. Cada ticket abre tantas veces como personas pagaron.</p>
          </div>
          <p className="label">Tickets pagados (última hora)</p>
          {tickets.isLoading ? (
            <Loading />
          ) : !lista.length ? (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-steel-500">No hay cobros de día, rutina o clase pendientes de entrar.</p>
          ) : (
            <div className="space-y-2">
              {lista.map((t) => (
                <div key={t.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] p-3">
                  <Receipt className="h-5 w-5 shrink-0 text-steel-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-steel-100">
                      #{t.numero} · {t.cliente ?? 'Sin cliente'}
                    </p>
                    <p className="truncate text-xs text-steel-500">
                      {hora(t.creadoEn)} · {t.detalle}
                    </p>
                  </div>
                  <button className="btn-primary btn-sm shrink-0" disabled={conTicket.isPending} onClick={() => conTicket.mutate(t.id)}>
                    <DoorOpen className="h-4 w-4" /> Abrir{t.personas > 1 ? ` (${t.quedan})` : ''}
                  </button>
                </div>
              ))}
            </div>
          )}
          {gestion && (
            <div className="mt-6 border-t border-white/[0.06] pt-4">
              <p className="label">Sin cobro (solo administración)</p>
              <div className="grid grid-cols-3 gap-2">
                {RAPIDOS.map((m) => (
                  <button key={m} className="btn-ghost btn-sm" disabled={porMotivo.isPending} onClick={() => porMotivo.mutate(m)}>
                    {m}
                  </button>
                ))}
              </div>
              <Field label="Otro motivo" hint="Queda en la auditoría con tu usuario" className="mt-3">
                <div className="flex gap-2">
                  <input className="input" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. cliente con mensualidad, su rostro no abre" />
                  <button className={cx('btn-ghost shrink-0')} disabled={motivo.trim().length < 4 || porMotivo.isPending} onClick={() => porMotivo.mutate(motivo.trim())}>
                    Abrir
                  </button>
                </div>
              </Field>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
