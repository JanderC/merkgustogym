/**
 * Auditoría (solo el dueño): quién hizo cada cambio, cuándo y por qué.
 * Membresías editadas o corridas, cortesías, tickets anulados, precios, ajustes de inventario,
 * personalizados sin cobro, pagos a entrenadores…
 */
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronRight, Search, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SocioDrawer } from '../../components/socios';
import { cx, Empty, Field, Loading, PageHeader, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { fechaHora, hoyISO, sumarDias } from '../../lib/format';

interface Fila {
  id: number;
  fecha: string;
  accion: string;
  grupo: string;
  usuario: string;
  rol: string | null;
  texto: string;
  socioId: string | null;
  detalle: Record<string, unknown>;
}
interface Respuesta {
  total: number;
  pagina: number;
  porPagina: number;
  filas: Fila[];
  usuarios: Array<{ id: string; nombre: string; rol: string }>;
  grupos: string[];
}

const COLOR: Record<string, string> = {
  Membresías: 'border-flame-500/30 text-flame-300',
  Ventas: 'border-bad/30 text-bad',
  Caja: 'border-bad/30 text-bad',
  Devoluciones: 'border-sky-400/30 text-sky-300',
  'Productos e inventario': 'border-warn/30 text-warn',
  Personalizados: 'border-sky-400/30 text-sky-300',
  Entrenadores: 'border-ok/30 text-ok',
  Clientes: 'border-white/15 text-steel-300',
};
const ROL: Record<string, string> = { dueno: 'Dueño', admin_caja: 'Admin. de caja', cajero: 'Recepción' };

const rangos = {
  hoy: () => [hoyISO(), hoyISO()],
  '7': () => [sumarDias(hoyISO(), -6), hoyISO()],
  '30': () => [sumarDias(hoyISO(), -29), hoyISO()],
  todo: () => ['', ''],
} as const;

export default function Auditoria() {
  const [rango, setRango] = useState<keyof typeof rangos>('7');
  const [usuarioId, setUsuarioId] = useState('');
  const [grupo, setGrupo] = useState('');
  const [texto, setTexto] = useState('');
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<number | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setBuscar(texto.trim()), 300);
    return () => clearTimeout(t);
  }, [texto]);
  useEffect(() => setPagina(1), [rango, usuarioId, grupo, buscar]);
  const [desde, hasta] = rangos[rango]();
  const { data, isLoading } = useQuery({
    queryKey: ['auditoria', desde, hasta, usuarioId, grupo, buscar, pagina],
    queryFn: () => api<Respuesta>('/auditoria', { query: { desde: desde || undefined, hasta: hasta || undefined, usuarioId: usuarioId || undefined, grupo: grupo || undefined, buscar: buscar || undefined, pagina } }),
    placeholderData: (p) => p,
  });
  const paginas = data ? Math.max(1, Math.ceil(data.total / data.porPagina)) : 1;

  return (
    <div>
      <PageHeader title="Auditoría" kicker="Quién hizo qué">
        Cada cambio importante queda aquí con quién lo hizo, cuándo y el motivo: membresías editadas o corridas, cortesías, tickets anulados, precios, ajustes de inventario, personalizados sin cobro y pagos a entrenadores.
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Tabs
          value={rango}
          onChange={setRango}
          items={[
            { value: 'hoy', label: 'Hoy' },
            { value: '7', label: '7 días' },
            { value: '30', label: '30 días' },
            { value: 'todo', label: 'Todo' },
          ]}
        />
        <Field label="Persona">
          <select className="input" value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Todos</option>
            {data?.usuarios.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre} · {ROL[u.rol] ?? u.rol}
              </option>
            ))}
            <option value="sistema">Sistema / entrenadores</option>
          </select>
        </Field>
        <Field label="Tipo">
          <select className="input" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
            <option value="">Todo</option>
            {data?.grupos.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </Field>
        <div className="relative ml-auto w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
          <input className="input pl-10" placeholder="Buscar cliente, cédula, producto, entrenador…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
      </div>

      {isLoading || !data ? (
        <Loading />
      ) : data.filas.length === 0 ? (
        <div className="card">
          <Empty icon={<ShieldCheck className="h-7 w-7" />} title="Nada registrado con esos filtros" hint="Prueba con otro rango de fechas o quita la búsqueda." />
        </div>
      ) : (
        <>
          <p className="mb-2 text-sm text-steel-500">{data.total} cambio(s)</p>
          <div className="card divide-y divide-white/[0.05]">
            {data.filas.map((f) => (
              <div key={f.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="w-36 shrink-0 text-xs text-steel-500">
                    <p className="tnum text-steel-300">{fechaHora(f.fecha)}</p>
                    <span className={cx('chip mt-1', COLOR[f.grupo] ?? 'border-white/10 text-steel-400')}>{f.grupo}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-steel-100">
                      <b className="text-white">{f.usuario}</b>
                      {f.rol && <span className="text-xs text-steel-500"> ({ROL[f.rol] ?? f.rol})</span>} — {f.texto}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs">
                      {f.socioId && (
                        <button className="inline-flex items-center gap-1 font-bold text-flame-400 hover:underline" onClick={() => setFicha(f.socioId)}>
                          <UserRound className="h-3.5 w-3.5" /> Ver cliente
                        </button>
                      )}
                      <button className="inline-flex items-center gap-1 text-steel-500 hover:text-steel-200" onClick={() => setAbierta(abierta === f.id ? null : f.id)}>
                        <ChevronDown className={cx('h-3.5 w-3.5 transition', abierta === f.id && 'rotate-180')} /> Detalle
                      </button>
                    </div>
                    {abierta === f.id && (
                      <pre className="mt-2 max-h-60 overflow-auto rounded-xl bg-ink-950/70 p-3 text-[11px] text-steel-400">
                        {f.accion}
                        {'\n'}
                        {JSON.stringify(f.detalle, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {paginas > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm text-steel-400">
              <button className="btn-ghost btn-sm" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              Página {pagina} de {paginas}
              <button className="btn-ghost btn-sm" disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)}>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
      {ficha && <SocioDrawer socioId={ficha} onClose={() => setFicha(null)} />}
    </div>
  );
}
