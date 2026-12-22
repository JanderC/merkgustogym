/**
 * Entrenamiento personalizado (sin fechas): quién pagó y quién no, por entrenador.
 *  • Pagado: el entrenador todavía no ha cobrado. Cuando cobra, al cliente se le quita y vuelve a
 *    "No ha pagado" hasta que pague uno nuevo.
 *  • Su dinero se aparta (sobre del entrenador): no entra al cierre de caja.
 * La recepción lo usa para cobrar y recordar; el dueño ve además el dinero.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, HandCoins, MessageCircle, Plus, Search, ShoppingCart, Trash2, UserX, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AsignarPersonalizadoModal, QuitarSinCobroModal } from '../../components/AjustesAdmin';
import { EntrenadorAvatar } from '../../components/entrenadores';
import { Paginacion, Th, useTabla } from '../../components/Tabla';
import { Avatar, cx, Empty, Loading, PageHeader, Stat, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { EstadoPersonalizado, PzPagado } from '../../lib/types';

interface Fila {
  socioId: string;
  codigo: number;
  nombre: string;
  telefono: string | null;
  tieneFoto: boolean;
  entrenadorId: string;
  entrenador: string;
  estado: EstadoPersonalizado;
  estadoTexto: string;
  /** Pagados que el entrenador todavía no ha cobrado */
  pendientes: PzPagado[];
  pendienteTexto: string | null;
  deudaTexto: string | null;
  ultimoPago: { fecha: string; precioTexto: string; sinCobro: boolean } | null;
}
interface ResumenEntrenador {
  id: string;
  nombre: string;
  especialidad: string | null;
  tieneFoto: boolean;
  tarifaTexto: string | null;
  semanalTexto: string | null;
  comision: number;
  clientes: number;
  pagados: number;
  deben: number;
  sinPago: number;
  cobradoMesTexto?: string;
  porPagarTexto?: string;
  retenidoTexto?: string | null;
}
interface Respuesta {
  filas: Fila[];
  entrenadores: ResumenEntrenador[];
  totales: { cobradoMesTexto: string; clientesMes: number } | null;
}

export const ESTADOS_PZ: Record<EstadoPersonalizado, { label: string; clase: string; icon: typeof CheckCircle2 }> = {
  pagado: { label: 'Pagado', clase: 'border-ok/30 bg-ok/[0.08] text-ok', icon: CheckCircle2 },
  debe: { label: 'Debe', clase: 'border-sky-400/30 bg-sky-400/[0.08] text-sky-300', icon: HandCoins },
  sin_pago: { label: 'No ha pagado', clase: 'border-warn/30 bg-warn/[0.06] text-warn', icon: UserX },
};

export function EstadoPz({ estado, texto }: { estado: EstadoPersonalizado; texto?: string }) {
  const e = ESTADOS_PZ[estado];
  return (
    <span className={cx('chip gap-1', e.clase)} title={texto}>
      <e.icon className="h-3 w-3" /> {e.label}
    </span>
  );
}

/** Mensaje de WhatsApp para recordarle al cliente. */
function enlaceWhatsapp(f: Fila) {
  if (!f.telefono) return null;
  const d = f.telefono.replace(/\D/g, '');
  if (d.length < 7) return null;
  const tel = d.startsWith('0') ? `58${d.slice(1)}` : d;
  const nombre = f.nombre.split(' ')[0];
  const motivo = f.estado === 'debe' ? `tiene un saldo pendiente de ${f.deudaTexto}` : 'está pendiente por pagar';
  const texto = `¡Hola ${nombre}! Te escribimos de MERKGUSTO GYM 💪. Tu entrenamiento personalizado con ${f.entrenador} ${motivo}. Puedes pagarlo en recepción para no perder tu progreso. ¡Te esperamos!`;
  return `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;
}

type Filtro = 'todos' | EstadoPersonalizado;

export default function Personalizados() {
  const { user } = useAuth();
  const gestion = user?.rol !== 'cajero';
  const [entrenador, setEntrenador] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [buscar, setBuscar] = useState('');
  const [asignar, setAsignar] = useState(false);
  const [quitar, setQuitar] = useState<{ fila: Fila; pz: PzPagado } | null>(null);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['personalizados'], queryFn: () => api<Respuesta>('/personalizados'), refetchInterval: 60_000 });

  const delEntrenador = useMemo(() => (data?.filas ?? []).filter((f) => !entrenador || f.entrenadorId === entrenador), [data, entrenador]);
  const filas = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return delEntrenador.filter((f) => {
      if (filtro !== 'todos' && f.estado !== filtro) return false;
      return !q || f.nombre.toLowerCase().includes(q) || String(f.codigo) === q || f.entrenador.toLowerCase().includes(q);
    });
  }, [delEntrenador, filtro, buscar]);
  const cuenta = (e: EstadoPersonalizado) => delEntrenador.filter((f) => f.estado === e).length;

  const t = useTabla(
    filas,
    {
      estado: { label: 'Estado', valor: (f) => ORDEN_ESTADO[f.estado] },
      nombre: { label: 'Cliente', valor: (f) => f.nombre },
      entrenador: { label: 'Entrenador', valor: (f) => f.entrenador },
    },
    { id: 'personalizados', orden: { col: 'estado', dir: 'asc' } },
  );

  if (isLoading || !data) return <Loading />;
  const ent = data.entrenadores.find((e) => e.id === entrenador);

  return (
    <div>
      <PageHeader
        title="Personalizados"
        kicker="Entrenamiento personalizado"
        actions={
          <button className="btn-primary" onClick={() => setAsignar(true)}>
            <Plus className="h-4 w-4" /> Asignar cliente
          </button>
        }
      >
        Quién pagó su personalizado y quién no, con cada entrenador. Queda <b className="text-steel-200">pagado</b> hasta que el entrenador cobra; ahí se le quita y vuelve a “No ha pagado” hasta que pague otro. Su dinero se aparta en el sobre del entrenador:
        no entra al cierre de caja ni a las cuentas del gimnasio.
      </PageHeader>

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat accent label="Pagados" value={cuenta('pagado')} hint="El entrenador todavía no ha cobrado" icon={<CheckCircle2 className="h-4 w-4" />} />
        <Stat label="Deben saldo" value={cuenta('debe')} hint="Pagaron una parte" icon={<HandCoins className="h-4 w-4" />} />
        <Stat label="No han pagado" value={cuenta('sin_pago')} hint="Asignados a un entrenador" icon={<UserX className="h-4 w-4" />} />
        {gestion && data.totales ? <Stat label="Cobrado este mes" value={data.totales.cobradoMesTexto} hint={`${data.totales.clientesMes} cliente(s)`} /> : <Stat label="Entrenadores" value={data.entrenadores.length} icon={<Users className="h-4 w-4" />} />}
      </div>

      {data.entrenadores.length === 0 ? (
        <Empty
          icon={<Users className="h-7 w-7" />}
          title="Ningún entrenador ofrece personalizado"
          hint={gestion ? 'Ponle sus precios en Panel › Entrenadores › (entrenador) › Personalizado.' : 'El dueño configura los precios de cada entrenador.'}
        />
      ) : (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.entrenadores.map((e) => {
            const sel = entrenador === e.id;
            return (
              <button
                key={e.id}
                onClick={() => setEntrenador(sel ? null : e.id)}
                className={cx('card card-hover p-4 text-left transition', sel && 'border-flame-500/60 ring-2 ring-flame-500/30')}
              >
                <div className="flex items-center gap-3">
                  <EntrenadorAvatar e={e} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-steel-100">{e.nombre}</p>
                    <p className="truncate text-xs text-steel-500">{[e.tarifaTexto, e.semanalTexto].filter(Boolean).join(' · ') || 'Sin precio'}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="chip border-ok/25 text-ok">{e.pagados} pagados</span>
                  {e.deben > 0 && <span className="chip border-sky-400/25 text-sky-300">{e.deben} deben</span>}
                  {e.sinPago > 0 && <span className="chip border-warn/25 text-warn">{e.sinPago} no han pagado</span>}
                </div>
                {gestion && e.porPagarTexto !== undefined && (
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-ink-950/50 p-2.5 text-xs">
                    <div>
                      <p className="text-steel-500">Cobrado este mes</p>
                      <p className="tnum font-bold text-steel-100">{e.cobradoMesTexto}</p>
                    </div>
                    <div>
                      <p className="text-steel-500">Le toca cuando cobre</p>
                      <p className="tnum font-bold text-flame-300">{e.porPagarTexto}</p>
                      {e.retenidoTexto && <p className="text-[10px] text-sky-300">+ {e.retenidoTexto} cuando le paguen</p>}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          value={filtro}
          onChange={setFiltro}
          items={[
            { value: 'todos', label: `Todos (${delEntrenador.length})` },
            { value: 'pagado', label: `Pagados (${cuenta('pagado')})` },
            { value: 'debe', label: `Deben (${cuenta('debe')})` },
            { value: 'sin_pago', label: `No han pagado (${cuenta('sin_pago')})` },
          ]}
        />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
          <input className="input pl-10" placeholder="Buscar cliente o entrenador…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </div>
      </div>
      {ent && (
        <p className="mb-3 text-sm text-steel-400">
          Viendo solo a los clientes de <b className="text-steel-100">{ent.nombre}</b>.{' '}
          <button className="font-bold text-flame-400 hover:underline" onClick={() => setEntrenador(null)}>
            Ver todos
          </button>
        </p>
      )}

      <div className="card overflow-hidden">
        {filas.length === 0 ? (
          <Empty icon={<CheckCircle2 className="h-7 w-7" />} title="No hay clientes aquí" hint="Prueba con otro filtro." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th><Th t={t} col="nombre">Cliente</Th></th>
                    <th><Th t={t} col="entrenador">Entrenador</Th></th>
                    <th><Th t={t} col="estado">¿Pagó?</Th></th>
                    {gestion && <th className="text-right">Por cobrar el entrenador</th>}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {t.visibles.map((f) => {
                    const wa = f.estado !== 'pagado' && (f.estado === 'debe' || f.ultimoPago) ? enlaceWhatsapp(f) : null;
                    const sinCobro = f.pendientes.find((x) => x.sinCobro);
                    return (
                      <tr key={`${f.socioId}|${f.entrenadorId}`} data-testid="fila-pz">
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar socioId={f.socioId} nombre={f.nombre} tieneFoto={f.tieneFoto} size={36} />
                            <div>
                              <p className="font-bold text-steel-100">{f.nombre}</p>
                              <p className="text-xs text-steel-500">#{f.codigo}{f.telefono && ` · ${f.telefono}`}</p>
                            </div>
                          </div>
                        </td>
                        <td className="text-steel-300">{f.entrenador}</td>
                        <td>
                          <EstadoPz estado={f.estado} />
                          {f.estadoTexto !== ESTADOS_PZ[f.estado].label && <p className="mt-1 text-xs text-steel-500">{f.estadoTexto}</p>}
                          {sinCobro && <p className="mt-1 text-[11px] text-steel-500">Registrado sin cobro</p>}
                        </td>
                        {gestion && <td className="tnum text-right font-bold text-white">{f.pendienteTexto ?? '—'}</td>}
                        <td>
                          <div className="flex justify-end gap-2">
                            {gestion && sinCobro && (
                              <button className="btn-ghost btn-sm" onClick={() => setQuitar({ fila: f, pz: sinCobro })} title="Quitar (se registró sin cobro por error)">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                            {wa && (
                              <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="Recordarle por WhatsApp">
                                <MessageCircle className="h-4 w-4 text-ok" />
                              </a>
                            )}
                            {f.estado !== 'pagado' && (
                              <Link to={f.estado === 'debe' ? `/mostrador?cliente=${f.socioId}` : `/mostrador?cliente=${f.socioId}&personalizado=${f.entrenadorId}`} className="btn-primary btn-sm">
                                <ShoppingCart className="h-4 w-4" /> {f.estado === 'debe' ? 'Abonar' : 'Cobrar'}
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Paginacion t={t} />
          </>
        )}
      </div>
      {asignar && <AsignarPersonalizadoModal onClose={() => setAsignar(false)} />}
      {quitar && (
        <QuitarSinCobroModal
          id={quitar.pz.id}
          cliente={quitar.fila.nombre}
          entrenador={quitar.fila.entrenador}
          onClose={() => setQuitar(null)}
          onDone={() => void qc.invalidateQueries({ queryKey: ['personalizados'] })}
        />
      )}
    </div>
  );
}

const ORDEN_ESTADO: Record<EstadoPersonalizado, number> = { debe: 0, sin_pago: 1, pagado: 2 };
