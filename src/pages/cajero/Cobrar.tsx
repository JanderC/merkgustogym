import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, Award, CalendarCheck, CalendarClock, CheckCircle2, DoorOpen, Dumbbell, HandCoins, Keyboard, Minus, Package, Plus, Power, Receipt, ScanBarcode, ShoppingBag, Trash2, Undo2, UserPlus, UserRound, Users, X, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AbrirPuerta, useAbrirConTicket } from '../../components/AbrirPuerta';
import { useEsGestion } from '../../components/AjustesAdmin';
import { ClienteNuevo, EstadoLector, type VentaHecha } from '../../components/ClienteNuevo';
import { DevolucionModal } from '../../components/Devolucion';
import { EntrenadorAvatar } from '../../components/entrenadores';
import { EstadoPz } from './Personalizados';
import { PanelPago, Precio, type PagoPayload } from '../../components/PanelPago';
import { SocioPicker } from '../../components/socios';
import { Avatar, cx, Empty, Loading, Modal, Tabs } from '../../components/ui';
import { api } from '../../lib/api';
import { duracion, fecha, fechaDia, finPlan, hoyISO, sumarDias } from '../../lib/format';
import { MovimientoModal } from './MiTurno';
import { useCatalogo, useTurno } from '../../lib/hooks';
import { fmt, leerMonto, type Moneda } from '../../lib/monedas';
import type { Deuda, EntrenadorPersonalizado, Plan, Producto, SocioDetalle, SocioLista } from '../../lib/types';

interface ClienteSel {
  id: string;
  nombre: string;
  codigo: number;
  tieneFoto: boolean;
  vence: string | null;
}
type Linea = {
  key: string;
  tipo: 'membresia' | 'producto' | 'abono' | 'personalizado' | 'clase';
  id: number;
  /** Clase: día y hora */
  detalle?: string;
  /** Clase: pagada abre la puerta */
  abre?: boolean;
  nombre: string;
  precio: number;
  moneda: Moneda;
  cantidad: number;
  stock?: number;
  controla?: boolean;
  color?: string;
  personas?: number;
  acompanantes?: Array<{ id: string; nombre: string }>;
  desde?: 'continuar' | 'hoy';
  /** Personalizado (sin fechas): con quién y cuál de sus precios */
  entrenadorId?: string;
  ent?: EntrenadorPersonalizado;
  /** El entrenador tiene varios precios y todavía no se escogió uno */
  sinElegir?: boolean;
};

/** Clase con precio que se puede cobrar (GET /pos/clases). */
interface ClasePos {
  id: number;
  nombre: string;
  dia: string;
  hora: string;
  color: string;
  entrenador: string | null;
  precio: number;
  moneda: Moneda;
  cupo: number | null;
  inscritos: number;
  lleno: boolean;
  esHoy: boolean;
  /** Pagada, abre la puerta desde caja */
  abrePuerta?: boolean;
  /** Con cliente elegido: plan que ya lo cubre, si pagó o si ya está inscrito */
  cubierto?: string | null;
  pagado?: boolean;
  inscrito?: boolean;
}

/** Rutina / pase del día: entra por recepción → se cobra sin cliente (igual que en el servidor). */
const esPaseSinCliente = (p: Plan) => !p.accesoLector && p.personas === 1 && p.tipoDuracion === 'dias' && p.cantidad === 1;

export function AbrirTurno() {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api('/pos/turno/abrir', { body: {} }),
    onSuccess: () => {
      toast.success('Turno abierto. ¡Buen día de trabajo!');
      void qc.invalidateQueries({ queryKey: ['turno'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="mx-auto mt-10 max-w-xl text-center">
      <div className="plate px-8 pb-10 pt-12">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-3xl bg-flame-500/10 text-flame-500">
          <Power className="h-10 w-10" />
        </div>
        <h2 className="font-wide text-3xl text-white">Abre tu turno</h2>
        <p className="mx-auto mt-3 max-w-sm text-steel-400">Todo lo que cobres quedará en tu turno. Al terminar lo cierras y entregas el dinero.</p>
        <button className="btn-primary btn-xl mx-auto mt-8 w-full max-w-xs" disabled={m.isPending} onClick={() => m.mutate()}>
          {m.isPending ? 'Abriendo…' : 'Abrir turno'}
        </button>
      </div>
    </div>
  );
}

export default function Cobrar() {
  const qc = useQueryClient();
  const { data: turno, isLoading: cargandoTurno } = useTurno();
  const { data: cat } = useCatalogo();
  const gestion = useEsGestion();
  const [params, setParams] = useSearchParams();
  const [cliente, setCliente] = useState<ClienteSel | null>(null);
  const [tab, setTab] = useState<'planes' | 'tienda' | 'personalizado' | 'clases'>('planes');
  const [claseEsperada, setClaseEsperada] = useState<number | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const [elegirAcomp, setElegirAcomp] = useState<Plan | null>(null);
  const [exito, setExito] = useState<(VentaHecha & { cliente: ClienteSel | null; puerta?: number }) | null>(null);
  const abrirPuerta = useAbrirConTicket();
  const buscarRef = useRef<HTMLInputElement>(null);
  const clienteRef = useRef<HTMLDivElement>(null);
  const [mov, setMov] = useState<null | 'ingreso' | 'egreso'>(null);
  const [devolucion, setDevolucion] = useState(false);

  // Atajos: F2 cliente · F3 producto · F8 gasto · F9 ingreso
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        clienteRef.current?.querySelector('input')?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        setTab('tienda');
        setTimeout(() => buscarRef.current?.focus(), 50);
      } else if (e.key === 'F8') {
        e.preventDefault();
        setMov('egreso');
      } else if (e.key === 'F9') {
        e.preventDefault();
        setMov('ingreso');
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Ficha del cliente elegido: vigencia (para renovar) y deudas (para abonar)
  const { data: ficha } = useQuery({ queryKey: ['socio', cliente?.id], enabled: !!cliente, queryFn: () => api<SocioDetalle>(`/socios/${cliente!.id}`) });
  const vigente = ficha?.vigencia.vigente ?? false;
  // Clases con precio (bailoterapia…): con el cliente elegido dice si ya está cubierto o si ya pagó
  const { data: clases } = useQuery({
    queryKey: ['pos-clases', cliente?.id ?? null],
    queryFn: () => api<ClasePos[]>('/pos/clases', { query: { socioId: cliente?.id } }),
    enabled: tab === 'clases' || claseEsperada !== null,
    refetchInterval: tab === 'clases' ? 30_000 : false,
  });
  const addClase = (c: ClasePos) => {
    // Sin cliente se vende como un producto: cada toque suma una persona
    if (!cliente) {
      const ya = lineas.find((l) => l.key === `c${c.id}`);
      const libres = c.cupo ? c.cupo - c.inscritos - (ya?.cantidad ?? 0) : Infinity;
      if (libres <= 0) {
        toast.warning(`Cupo lleno en ${c.nombre}`);
        return;
      }
      if (ya) return setLineas((ls) => ls.map((l) => (l.key === ya.key ? { ...l, cantidad: Math.min(50, l.cantidad + 1) } : l)));
    }
    if (c.cubierto) {
      toast.info(`Tiene ${c.cubierto} vigente: la clase le sale incluida`, { description: 'Inscríbelo desde Clases, sin cobrar.' });
      return;
    }
    if (c.pagado) {
      toast.info(`Ya pagó la clase ${c.nombre}`);
      return;
    }
    if (c.lleno && !c.inscrito) {
      toast.warning(`Cupo lleno en ${c.nombre}`);
      return;
    }
    setLineas((ls) =>
      ls.some((l) => l.key === `c${c.id}`)
        ? ls
        : [...ls, { key: `c${c.id}`, tipo: 'clase', id: c.id, nombre: `Clase ${c.nombre}`, detalle: `${c.esHoy ? 'Hoy' : fechaDia(c.dia)} ${c.hora}`, precio: c.precio, moneda: c.moneda, cantidad: 1, color: c.color, abre: c.abrePuerta !== false, stock: c.cupo ? Math.max(1, c.cupo - c.inscritos) : 50 }],
    );
  };
  // Con cliente, la clase es solo para él (1 persona); sin cliente se puede vender a varias
  useEffect(() => {
    if (cliente) setLineas((ls) => ls.map((l) => (l.tipo === 'clase' && l.cantidad > 1 ? { ...l, cantidad: 1 } : l)));
  }, [cliente]);
  // ?clase=ID (viene de la clase: «Cobrar clase») → se agrega cuando cargan las clases del cliente
  useEffect(() => {
    if (claseEsperada === null || !clases || !cliente) return;
    const c = clases.find((x) => x.id === claseEsperada);
    if (c) addClase(c);
    else toast.warning('Esa clase ya no se puede cobrar (pasó, se canceló o no tiene precio)');
    setClaseEsperada(null);
  }, [clases, claseEsperada, cliente]); // eslint-disable-line react-hooks/exhaustive-deps

  const ponerPlan = (p: Plan, acompanantes: Array<{ id: string; nombre: string }> = []) =>
    setLineas((ls) => [
      ...ls.filter((l) => l.tipo !== 'membresia'),
      { key: `m${p.id}`, tipo: 'membresia', id: p.id, nombre: `Plan ${p.nombre}`, precio: p.precio, moneda: p.moneda, cantidad: 1, color: p.color, personas: p.personas, acompanantes, desde: 'continuar' },
    ]);

  /**
   * Personalizado sin fechas: se agrega con el precio especial del cliente o, si el entrenador tiene
   * un solo precio, con ese. Si tiene varios, la cajera debe escoger uno (así no se cobra el que no es).
   */
  const ponerPersonalizado = (e: EntrenadorPersonalizado, socio?: SocioDetalle, precio?: number) => {
    const opciones = preciosPz(e, socio ?? ficha);
    const especial = (socio ?? ficha)?.preciosPersonalizado?.find((x) => x.entrenadorId === e.id)?.precio;
    const elegido = precio ?? especial ?? (opciones.length === 1 ? opciones[0]!.precio : undefined);
    setLineas((ls) => [
      ...ls.filter((l) => l.key !== `e${e.id}`),
      { key: `e${e.id}`, tipo: 'personalizado', id: 0, entrenadorId: e.id, ent: e, nombre: `Personalizado con ${e.nombre}`, precio: elegido ?? 0, sinElegir: elegido === undefined, moneda: e.moneda, cantidad: 1 },
    ]);
  };
  /** Uno de los precios del entrenador (o uno libre, solo administración) */
  const elegirPrecioPz = (key: string, precio: number) => setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, precio, sinElegir: false } : l)));
  const addPersonalizado = (e: EntrenadorPersonalizado, precio?: number) => {
    if (!cliente) {
      toast.warning('Primero busca o registra al cliente', { description: 'El personalizado queda a nombre del cliente y su entrenador lo ve en su app.' });
      return;
    }
    ponerPersonalizado(e, undefined, precio);
  };

  // Cuando llega la ficha del cliente, el personalizado sin precio toma su precio especial
  useEffect(() => {
    if (!ficha) return;
    setLineas((ls) =>
      ls.map((l) => {
        const esp = l.tipo === 'personalizado' && l.sinElegir ? ficha.preciosPersonalizado?.find((x) => x.entrenadorId === l.entrenadorId)?.precio : undefined;
        return esp ? { ...l, precio: esp, sinElegir: false } : l;
      }),
    );
  }, [ficha]); // eslint-disable-line react-hooks/exhaustive-deps

  // ?cliente=ID[&plan=ID | &personalizado=ENTRENADOR] → preselecciona (viene de "Renovar")
  const clienteParam = params.get('cliente');
  const planParam = params.get('plan');
  const pzParam = params.get('personalizado');
  const claseParam = params.get('clase');
  const { data: pre } = useQuery({ queryKey: ['socio', clienteParam], enabled: !!clienteParam, queryFn: () => api<SocioDetalle>(`/socios/${clienteParam}`) });
  useEffect(() => {
    if (!pre || !cat || !clienteParam) return;
    setCliente({ id: pre.id, nombre: `${pre.nombre} ${pre.apellido}`.trim(), codigo: pre.codigo, tieneFoto: !!pre.foto, vence: pre.vigencia.hasta ?? pre.vigencia.ultimaFin });
    const p = cat.planes.find((x) => x.id === Number(planParam));
    if (p && p.personas === 1) ponerPlan(p);
    const e = cat.entrenadores?.find((x) => x.id === pzParam);
    if (e) {
      ponerPersonalizado(e, pre);
      setTab('personalizado');
    } else if (pzParam) toast.warning('Ese entrenador no tiene tarifa de personalizado activa');
    if (claseParam) {
      setTab('clases');
      setClaseEsperada(Number(claseParam));
    }
    params.delete('cliente');
    params.delete('clase');
    params.delete('plan');
    params.delete('personalizado');
    setParams(params, { replace: true });
  }, [pre, cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const rapidos = useMemo(() => (cat?.masVendidos ?? []).map((id) => cat?.productos.find((p) => p.id === id)).filter((p): p is Producto => !!p), [cat]);
  const categorias = useMemo(() => ['Todas', ...new Set((cat?.productos ?? []).map((p) => p.categoria))], [cat]);
  const productos = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (cat?.productos ?? []).filter(
      (p) => (categoria === 'Todas' || p.categoria === categoria) && (!q || p.nombre.toLowerCase().includes(q) || p.categoria.toLowerCase().includes(q) || (p.codigoBarras ?? '').toLowerCase() === q),
    );
  }, [cat, busqueda, categoria]);

  const addPlan = (p: Plan) => {
    if (!cliente) {
      // Rutina / pase del día: se cobra sin cliente (entra por recepción)
      if (esPaseSinCliente(p)) return ponerPlan(p);
      toast.warning('Primero busca o registra al cliente', { description: 'El plan se carga a un cliente para activar su rostro en el lector.' });
      return;
    }
    if (p.personas > 1) setElegirAcomp(p);
    else ponerPlan(p);
  };
  const addProducto = (p: Producto) =>
    setLineas((ls) => {
      const ex = ls.find((l) => l.key === `p${p.id}`);
      if (ex) {
        if (p.controlaStock && ex.cantidad >= p.stock) {
          toast.warning(`Solo quedan ${p.stock}`);
          return ls;
        }
        return ls.map((l) => (l.key === ex.key ? { ...l, cantidad: l.cantidad + 1 } : l));
      }
      return [...ls, { key: `p${p.id}`, tipo: 'producto', id: p.id, nombre: p.nombre, precio: p.precio, moneda: p.moneda, cantidad: 1, stock: p.stock, controla: p.controlaStock }];
    });
  // Lector de código de barras: escribe el código muy rápido y termina con Enter
  const porCodigo = (codigo: string) => {
    const c = codigo.trim().toLowerCase();
    return c ? cat?.productos.find((p) => p.codigoBarras && p.codigoBarras.toLowerCase() === c) : undefined;
  };
  const escanear = (codigo: string) => {
    const p = porCodigo(codigo);
    if (!p) {
      toast.error(`Código ${codigo.trim()} no registrado`, { description: 'El dueño lo asigna en Planes y productos → Tienda.' });
      return false;
    }
    if (p.controlaStock && p.stock <= 0) {
      toast.warning(`${p.nombre}: agotado`, { description: 'Si sí hay en el estante, pídele a administración que le dé Entrada o lo Ajuste en Inventario.' });
      return true;
    }
    addProducto(p);
    toast.success(`+1 ${p.nombre}`, { duration: 1200 });
    return true;
  };
  const escanearRef = useRef(escanear);
  escanearRef.current = escanear;
  useEffect(() => {
    let buf = '';
    let ultimo = 0;
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      // Si está escribiendo en un campo, ese campo decide (el buscador de productos ya entiende códigos)
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const ahora = Date.now();
      if (ahora - ultimo > 60) buf = '';
      ultimo = ahora;
      if (e.key === 'Enter') {
        if (buf.length >= 4) {
          e.preventDefault();
          escanearRef.current(buf);
        }
        buf = '';
      } else if (e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const addAbono = (d: Deuda) =>
    setLineas((ls) => (ls.some((l) => l.key === `a${d.id}`) ? ls : [...ls, { key: `a${d.id}`, tipo: 'abono', id: d.id, nombre: `Abono: ${d.concepto}`, precio: Number(d.saldo), moneda: d.moneda, cantidad: 1 }]));
  const cambiarCant = (key: string, d: number) =>
    setLineas((ls) =>
      ls
        .map((l) =>
          l.key !== key
            ? l
            : l.tipo === 'clase'
                ? { ...l, cantidad: Math.min(l.stock ?? 50, Math.max(0, l.cantidad + d)) }
              : { ...l, cantidad: Math.max(0, l.controla && l.stock !== undefined ? Math.min(l.stock, l.cantidad + d) : l.cantidad + d) },
        )
        .filter((l) => l.cantidad > 0),
    );
  const quitar = (key: string) => setLineas((ls) => ls.filter((l) => l.key !== key));
  const limpiar = () => {
    setLineas([]);
    setCliente(null);
  };

  const cobrar = useMutation({
    mutationFn: (p: PagoPayload) =>
      api<VentaHecha>('/pos/ventas', {
        body: {
          socioId: cliente?.id ?? null,
          items: lineas.map((l) =>
            l.tipo === 'membresia'
              ? { tipo: 'membresia', id: l.id, acompanantes: l.acompanantes?.map((a) => a.id), desde: l.desde }
              : l.tipo === 'clase'
                ? { tipo: 'clase', claseId: l.id, ...(!cliente && { cantidad: l.cantidad }) }
                : l.tipo === 'personalizado'
                ? { tipo: 'personalizado', entrenadorId: l.entrenadorId, precio: l.precio }
                : l.tipo === 'abono'
                ? { tipo: 'abono', deudaId: l.id, monto: l.precio }
                : { tipo: 'producto', id: l.id, cantidad: l.cantidad },
          ),
          ...p,
        },
      }),
    onSuccess: (r) => {
      // Personas que pagaron entrar por la puerta: clases y planes sin lector (día / rutina)
      const puerta = lineas.reduce((n, l) => {
        if (l.tipo === 'clase') return l.abre === false ? n : n + l.cantidad;
        if (l.tipo === 'personalizado') return n + 1;
        const p = l.tipo === 'membresia' ? cat?.planes.find((x) => x.id === l.id) : undefined;
        return p && !p.accesoLector ? n + Math.max(1, p.personas) : n;
      }, 0);
      setExito({ ...r, cliente, puerta });
      limpiar();
      ['turno', 'catalogo', 'socios', 'socio', 'personalizados', 'pos-clases', 'clases', 'clase'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (cargandoTurno) return <Loading />;
  if (!turno) return <AbrirTurno />;

  const lineasPago = lineas.map((l) => ({ monto: l.precio * l.cantidad, moneda: l.moneda }));
  const plan = lineas.find((l) => l.tipo === 'membresia');
  const deudas = ficha?.deudas ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_460px]">
      {/* ── Catálogo ── */}
      <section className="min-w-0 space-y-5">
        {/* Barra del turno: lo que lleva (sin montos: caja ciega) e ingresos/gastos a un toque */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-2.5">
          <span className="relative mr-1 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok/60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ok" />
          </span>
          <p className="text-sm text-steel-300">
            <b className="text-white">Turno #{turno.numero}</b> · {duracion(turno.abiertoEn)}
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setMov('ingreso')} title="F9">
              <ArrowDownCircle className="h-4 w-4 text-ok" /> Ingreso
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setMov('egreso')} title="F8">
              <ArrowUpCircle className="h-4 w-4 text-bad" /> Gasto
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setDevolucion(true)} title="Devolver dinero: productos, planes o clases">
              <Undo2 className="h-4 w-4 text-sky-300" /> Devolución
            </button>
            <AbrirPuerta />
            <Link to="/mostrador/turno" className="btn-ghost btn-sm">
              <Receipt className="h-4 w-4" /> Mi turno
            </Link>
          </div>
        </div>

        {rapidos.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-steel-500">
              <Zap className="h-3.5 w-3.5 text-flame-500" /> Venta rápida
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {rapidos.map((p) => {
                const agotado = p.controlaStock && p.stock <= 0;
                const enCarro = lineas.find((l) => l.key === `p${p.id}`)?.cantidad;
                return (
                  <button
                    key={p.id}
                    disabled={agotado}
                    onClick={() => addProducto(p)}
                    className={cx('relative shrink-0 rounded-2xl border px-4 py-2.5 text-left transition disabled:opacity-40', enCarro ? 'border-flame-500/60 bg-flame-500/[0.08]' : 'border-white/[0.08] hover:border-white/25')}
                  >
                    <p className="max-w-[10rem] truncate text-sm font-bold text-steel-100">{p.nombre}</p>
                    <p className="tnum text-xs text-flame-300">{fmt(p.precio, p.moneda)}</p>
                    {enCarro && <span className="absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-flame-500 px-1 text-xs font-extrabold text-ink-950">{enCarro}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {cliente ? (
          <div className="plate p-4 pt-5">
            <div className="flex items-center gap-4">
              <Avatar socioId={cliente.id} nombre={cliente.nombre} tieneFoto={cliente.tieneFoto} size={52} ring={vigente ? 'ok' : 'flame'} />
              <div className="flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-flame-500">Cobrando a</p>
                <p className="font-display text-xl font-extrabold text-white">{cliente.nombre}</p>
                <p className="text-xs text-steel-500">
                  #{cliente.codigo} ·{' '}
                  {ficha?.vigencia.congelada
                    ? 'membresía congelada'
                    : vigente
                      ? `${ficha?.vigencia.plan} hasta ${fecha(ficha?.vigencia.hasta)}`
                      : ficha?.vigencia.ultimaFin
                        ? `venció el ${fecha(ficha.vigencia.ultimaFin)}`
                        : 'sin plan'}
                </p>
              </div>
              <button
                className="btn-ghost btn-sm"
                onClick={() => (setCliente(null), setLineas((l) => l.filter((x) => x.tipo === 'producto' || x.tipo === 'clase' || (x.tipo === 'membresia' && !!cat?.planes.find((p) => p.id === x.id && esPaseSinCliente(p))))))}
              >
                <X className="h-4 w-4" /> Cambiar
              </button>
            </div>
            {(ficha?.personalizados ?? []).length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                {ficha!.personalizados!.map((p) => (
                  <p key={p.entrenadorId} className="flex flex-wrap items-center gap-1.5 text-sm text-steel-300">
                    <Award className="h-4 w-4 text-flame-400" /> Personalizado con <b className="text-steel-100">{p.entrenador}</b> <EstadoPz estado={p.estado} />
                    {p.estado === 'debe' && <span className="text-xs text-steel-500">{p.estadoTexto}</span>}
                  </p>
                ))}
              </div>
            )}
            {deudas.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-400/25 bg-sky-400/[0.06] px-3 py-2">
                <HandCoins className="h-4 w-4 text-sky-300" />
                <span className="text-sm text-sky-200">Tiene deudas pendientes:</span>
                {deudas.map((d) => (
                  <button key={d.id} onClick={() => addAbono(d)} className="chip cursor-pointer border-sky-400/30 py-1 text-sky-200 hover:bg-sky-400/15">
                    + Cobrar {fmt(Number(d.saldo), d.moneda)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex gap-3">
            <div className="flex-1" ref={clienteRef}>
              <SocioPicker
                onPick={(s) => setCliente({ id: s.id, nombre: `${s.nombre} ${s.apellido}`.trim(), codigo: s.codigo, tieneFoto: s.tieneFoto, vence: s.vence })}
                onNuevo={(t) => setNuevo(t)}
                placeholder="¿A quién le cobras? (F2) — opcional en la tienda"
              />
            </div>
            <button className="btn-primary h-14 rounded-2xl px-5" onClick={() => setNuevo('')}>
              <UserPlus className="h-5 w-5" /> Nuevo cliente
            </button>
          </div>
        )}

        <Tabs
          value={tab}
          onChange={(t) => {
            setTab(t);
            if (t === 'tienda') setTimeout(() => buscarRef.current?.focus(), 50);
          }}
          items={[
            { value: 'planes', label: 'Planes' },
            { value: 'clases', label: 'Clases' },
            { value: 'personalizado', label: 'Personalizado' },
            { value: 'tienda', label: 'Tienda' },
          ]}
        />

        {tab === 'clases' ? (
          !clases ? (
            <Loading />
          ) : clases.length === 0 ? (
            <Empty icon={<CalendarClock className="h-7 w-7" />} title="No hay clases con precio en los próximos días" hint="Ponle precio a la clase (ej. bailoterapia) en Clases › editar: se vende aparte, como un producto." />
          ) : (
            <div className="space-y-3">
              {!cliente && <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-2.5 text-sm text-steel-400">Sin cliente se vende como un producto: cada toque suma una persona. Si eliges al cliente arriba, queda inscrito a su nombre.</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {clases.map((c) => {
                  const sel = lineas.some((l) => l.key === `c${c.id}`);
                  const estado = c.cubierto ? `Incluida en su ${c.cubierto}` : c.pagado ? 'Ya la pagó' : c.lleno && !c.inscrito ? 'Cupo lleno' : null;
                  return (
                    <button key={c.id} onClick={() => addClase(c)} className={cx('plate card-hover p-5 pt-7 text-left', sel && 'border-flame-500/60 ring-2 ring-flame-500/40', estado && 'opacity-60')}>
                      <span className="absolute inset-x-0 top-0 h-1 rounded-t-2xl" style={{ background: c.color }} />
                      <p className="font-display text-lg font-extrabold text-white">{c.nombre}</p>
                      <p className="mt-0.5 text-xs font-bold text-flame-300">
                        {c.esHoy ? 'Hoy' : fechaDia(c.dia)} · {c.hora}
                      </p>
                      <p className="mt-0.5 text-xs text-steel-500">
                        {c.entrenador ?? 'Sin entrenador'} · {c.cupo ? `${c.inscritos}/${c.cupo} inscritos` : `${c.inscritos} inscritos`}
                      </p>
                      <div className="mt-4">
                        <Precio monto={c.precio} moneda={c.moneda} tasas={cat?.tasas} grande />
                      </div>
                      {estado && <p className="mt-2 text-[11px] font-bold text-steel-300">{estado}</p>}
                      {sel && <CheckCircle2 className="absolute bottom-4 right-4 h-6 w-6 text-flame-500" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )
        ) : tab === 'personalizado' ? (
          !cat?.entrenadores?.length ? (
            <Empty icon={<Dumbbell className="h-7 w-7" />} title="Ningún entrenador tiene precio de personalizado" hint="El dueño lo pone en Panel › Entrenadores › editar (lápiz) › “Da entrenamiento personalizado”." />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {cat.entrenadores.map((e) => {
                const sel = lineas.some((l) => l.key === `e${e.id}`);
                const actual = ficha?.personalizados?.find((p) => p.entrenadorId === e.id);
                const suyo = ficha?.entrenadorId === e.id;
                return (
                  <button key={e.id} onClick={() => addPersonalizado(e)} className={cx('plate card-hover p-5 pt-6 text-left', sel && 'border-flame-500/60 ring-2 ring-flame-500/40', !cliente && 'opacity-60')}>
                    <div className="flex items-center gap-3">
                      <EntrenadorAvatar e={e} size={48} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg font-extrabold text-white">{e.nombre}</p>
                        <p className="truncate text-xs text-steel-500">{e.especialidad ?? 'Entrenamiento personalizado'}</p>
                      </div>
                    </div>
                    {(actual || suyo) && <p className="mt-2 text-[11px] font-bold text-flame-300">{actual ? `Su entrenador · ${actual.estadoTexto.toLowerCase()}` : 'Es su entrenador asignado'}</p>}
                    {/* Sus precios: tocar uno lo agrega con ese precio */}
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {preciosPz(e).map((t) => (
                        <span
                          key={t.precio}
                          role="button"
                          tabIndex={0}
                          data-testid="precio-pz"
                          onClick={(ev) => (ev.stopPropagation(), addPersonalizado(e, t.precio))}
                          className="chip cursor-pointer border-flame-500/40 text-base font-extrabold text-flame-100 hover:bg-white/[0.06]"
                        >
                          {fmt(t.precio, e.moneda)}
                          {t.nombre && <span className="text-xs font-normal text-steel-400">· {t.nombre}</span>}
                        </span>
                      ))}
                    </div>
                    {sel && <CheckCircle2 className="absolute bottom-4 right-4 h-6 w-6 text-flame-500" />}
                  </button>
                );
              })}
            </div>
          )
        ) : tab === 'planes' ? (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {cat?.planes.map((p) => {
              const sel = lineas.some((l) => l.key === `m${p.id}`);
              return (
                <button key={p.id} onClick={() => addPlan(p)} className={cx('plate card-hover p-5 pt-7 text-left', sel && 'border-flame-500/60 ring-2 ring-flame-500/40', !cliente && !esPaseSinCliente(p) && 'opacity-60')}>
                  <span className="absolute inset-x-0 top-0 h-1 rounded-t-2xl" style={{ background: p.color }} />
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-display text-lg font-extrabold text-white">{p.nombre}</p>
                    {p.personas > 1 && (
                      <span className="chip border-flame-500/30 text-flame-300">
                        <Users className="h-3 w-3" /> {p.personas}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-steel-500">
                    {p.duracion} {p.descripcion && `· ${p.descripcion}`}
                  </p>
                  {!p.accesoLector && <p className="mt-1 text-[11px] font-bold text-steel-400">Entra por recepción (sin lector){esPaseSinCliente(p) && ' · se cobra sin cliente'}</p>}
                  <div className="mt-4">
                    <Precio monto={p.precio} moneda={p.moneda} tasas={cat.tasas} grande />
                  </div>
                  {sel && <CheckCircle2 className="absolute bottom-4 right-4 h-6 w-6 text-flame-500" />}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative">
              <ScanBarcode className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
              <input
                ref={buscarRef}
                className="input pl-11"
                placeholder="Buscar o escanear código de barras… (Enter agrega)"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  if (porCodigo(busqueda)) {
                    escanear(busqueda);
                    setBusqueda('');
                  } else if (productos.length === 1) {
                    addProducto(productos[0]!);
                    setBusqueda('');
                  } else if (/^\d{6,}$/.test(busqueda.trim())) {
                    escanear(busqueda);
                    setBusqueda('');
                  }
                }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categorias.map((c) => (
                <button key={c} onClick={() => setCategoria(c)} className={cx('rounded-full px-3.5 py-1.5 text-xs font-bold transition', categoria === c ? 'bg-flame-500 text-ink-950' : 'bg-white/[0.04] text-steel-400 hover:text-steel-100')}>
                  {c}
                </button>
              ))}
            </div>
            {productos.length === 0 ? (
              <Empty icon={<ShoppingBag className="h-7 w-7" />} title="No hay productos" hint={busqueda ? 'Prueba con otra palabra.' : 'El dueño los agrega en Planes y productos.'} />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {productos.map((p) => {
                  const agotado = p.controlaStock && p.stock <= 0;
                  const enCarro = lineas.find((l) => l.key === `p${p.id}`)?.cantidad;
                  return (
                    <button key={p.id} disabled={agotado} onClick={() => addProducto(p)} className={cx('card card-hover relative flex flex-col p-4 text-left disabled:opacity-40', enCarro && 'border-flame-500/50 bg-flame-500/[0.04]')}>
                      <div className="mb-3 flex items-center justify-between">
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.04] text-steel-400">
                          <Package className="h-4 w-4" />
                        </span>
                        {p.controlaStock && (
                          <span className={cx('chip', agotado ? 'border-bad/30 text-bad' : p.stock <= 5 ? 'border-warn/30 text-warn' : 'border-white/10 text-steel-500')}>{agotado ? 'Agotado' : `${p.stock} und`}</span>
                        )}
                      </div>
                      <p className="line-clamp-2 min-h-[2.5rem] font-bold leading-tight text-steel-100">{p.nombre}</p>
                      <p className="mb-2 text-[11px] text-steel-600">{p.categoria}</p>
                      <Precio monto={p.precio} moneda={p.moneda} tasas={cat?.tasas} />
                      {enCarro && <span className="absolute -right-2 -top-2 grid h-7 min-w-7 place-items-center rounded-full bg-flame-500 px-1.5 text-sm font-extrabold text-ink-950 shadow-glow">{enCarro}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Ticket + cobro ── */}
      <aside className="lg:sticky lg:top-[96px] lg:self-start">
        <div className="plate flex max-h-[calc(100vh-120px)] flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-dashed border-white/10 px-5 pb-4 pt-6">
            <p className="font-wide text-lg text-white">Ticket</p>
            {lineas.length > 0 && (
              <button className="text-xs font-bold text-steel-500 hover:text-bad" onClick={limpiar}>
                Vaciar
              </button>
            )}
          </div>
          <div className="overflow-y-auto">
            <div className="min-h-[90px] space-y-1 px-3 py-3">
              {lineas.length === 0 && (
                <div className="px-2 py-4">
                  <p className="text-center text-sm text-steel-500">Toca un plan, personalizado o producto para agregarlo</p>
                  <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-steel-600">
                    <Keyboard className="h-3.5 w-3.5" /> <span><b className="text-steel-400">F2</b> cliente</span> <span><b className="text-steel-400">F3</b> producto</span> <span><b className="text-steel-400">F8</b> gasto</span> <span><b className="text-steel-400">F9</b> ingreso</span>
                  </p>
                  <p className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] text-steel-600">
                    <ScanBarcode className="h-3.5 w-3.5" /> Pasa el producto por el lector de código de barras y se agrega solo
                  </p>
                </div>
              )}
              {lineas.map((l) => (
                <div key={l.key} className="rounded-xl px-2 py-2 hover:bg-white/[0.02]">
                  <div className="flex items-center gap-3">
                    {l.tipo === 'membresia' ? (
                      <CalendarCheck className="h-5 w-5 shrink-0" style={{ color: l.color }} />
                    ) : l.tipo === 'personalizado' ? (
                      <Award className="h-5 w-5 shrink-0 text-flame-400" />
                    ) : l.tipo === 'clase' ? (
                      <CalendarClock className="h-5 w-5 shrink-0" style={{ color: l.color }} />
                    ) : l.tipo === 'abono' ? (
                      <HandCoins className="h-5 w-5 shrink-0 text-sky-300" />
                    ) : (
                      <Package className="h-5 w-5 shrink-0 text-steel-500" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-steel-100">{l.nombre}</p>
                      <p className="tnum text-xs text-steel-500">
                        {fmt(l.precio, l.moneda)} {l.cantidad > 1 && `× ${l.cantidad} = ${fmt(l.precio * l.cantidad, l.moneda)}`}
                        {l.detalle && <span className="font-bold text-flame-300"> · {l.detalle}</span>}
                        {l.tipo === 'membresia' && !cliente && <span className="font-bold text-steel-400"> · sin cliente</span>}
                      </p>
                    </div>
                    {l.tipo === 'producto' || (l.tipo === 'clase' && !cliente) ? (
                      <div className="flex items-center gap-1">
                        <button className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => cambiarCant(l.key, -1)}>
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="tnum w-7 text-center font-bold">{l.cantidad}</span>
                        <button className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] hover:bg-white/10" onClick={() => cambiarCant(l.key, 1)}>
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button className="rounded-lg p-2 text-steel-500 hover:text-bad" onClick={() => quitar(l.key)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {l.acompanantes && l.acompanantes.length > 0 && <p className="ml-8 mt-1 text-xs text-steel-400">+ {l.acompanantes.map((a) => a.nombre).join(', ')}</p>}
                  {l.tipo === 'personalizado' && l.ent && <LineaPersonalizado l={l} ficha={ficha} onPrecio={(pr) => elegirPrecioPz(l.key, pr)} libre={gestion} />}
                  {l.tipo === 'membresia' &&
                    cliente &&
                    (() => {
                      const p = cat?.planes.find((x) => x.id === l.id);
                      if (!p) return null;
                      const hasta = ficha?.vigencia.hasta;
                      const sigue = l.desde !== 'hoy' && !!hasta && hasta >= hoyISO();
                      const fin = sigue ? finPlan(p, sumarDias(hasta!, 1), hasta) : finPlan(p, hoyISO());
                      return (
                        <p className="ml-8 mt-1 text-xs font-bold text-flame-300">
                          Vence el {fechaDia(fin)}
                          {p.tipoDuracion !== 'dias' && <span className="font-normal text-steel-500"> · paga el mismo día</span>}
                        </p>
                      );
                    })()}
                  {l.tipo === 'membresia' && vigente && (
                    <div className="ml-8 mt-2 inline-flex rounded-lg bg-ink-950/60 p-0.5 text-[11px] font-bold">
                      {(['continuar', 'hoy'] as const).map((d) => (
                        <button
                          key={d}
                          onClick={() => setLineas((ls) => ls.map((x) => (x.key === l.key ? { ...x, desde: d } : x)))}
                          className={cx('rounded-md px-2.5 py-1', l.desde === d ? 'bg-flame-500 text-ink-950' : 'text-steel-400')}
                        >
                          {d === 'continuar' ? `Seguir desde ${fecha(ficha?.vigencia.hasta)}` : 'Empezar hoy'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {lineas.length > 0 && cat && (
              <div className="border-t border-dashed border-white/10 px-4 py-4">
                {lineas.some((l) => l.sinElegir) ? (
                  <p className="rounded-xl border border-warn/30 bg-warn/[0.06] p-3 text-center text-sm font-bold text-warn" data-testid="pz-sin-precio">
                    Escoge el precio del personalizado para poder cobrar
                  </p>
                ) : (
                <PanelPago
                  lineas={lineasPago}
                  metodos={cat.metodos}
                  tasas={cat.tasas}
                  permiteParcial={!!cliente && lineas.some((l) => l.tipo !== 'abono')}
                  cobrando={cobrar.isPending}
                  etiqueta="Cobrar"
                  onCobrar={(p) => cobrar.mutate(p)}
                />
                )}
                {!cliente && (
                  <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-steel-500">
                    <UserRound className="h-3.5 w-3.5" /> Venta sin cliente registrado (ocasional)
                  </p>
                )}
                {plan?.desde === 'hoy' && <p className="mt-2 text-center text-xs text-warn">La membresía actual se reemplaza y la nueva empieza hoy.</p>}
              </div>
            )}
          </div>
        </div>
      </aside>

      {devolucion && <DevolucionModal onClose={() => setDevolucion(false)} />}
      {mov && <MovimientoModal tipo={mov} onClose={() => setMov(null)} onDone={() => void qc.invalidateQueries({ queryKey: ['turno'] })} />}
      {nuevo !== null && <ClienteNuevo nombreInicial={nuevo} onClose={() => setNuevo(null)} />}

      {elegirAcomp && cliente && (
        <Acompanantes
          plan={elegirAcomp}
          titular={cliente}
          onClose={() => setElegirAcomp(null)}
          onListo={(acomp) => {
            ponerPlan(elegirAcomp, acomp);
            setElegirAcomp(null);
          }}
        />
      )}

      {exito && (
        <Modal
          title="Venta registrada"
          size="sm"
          onClose={() => setExito(null)}
          footer={
            <button className="btn-primary w-full" autoFocus onClick={() => setExito(null)}>
              Nueva venta
            </button>
          }
        >
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-16 w-16 text-ok" />
            <p className="mt-3 text-sm text-steel-400">Ticket #{exito.numero}</p>
            {exito.cliente && <p className="mt-1 font-bold text-steel-100">{exito.cliente.nombre}</p>}
          </div>
          {exito.vuelto && <p className="mt-4 rounded-xl border border-sky-400/30 bg-sky-400/[0.08] p-3 text-center text-lg font-bold text-sky-300">Entrega de vuelto: {exito.vuelto.texto}</p>}
          {!!exito.puerta && exito.id && (
            <button className="btn-primary btn-xl mt-4 w-full" disabled={abrirPuerta.isPending} onClick={() => abrirPuerta.mutate(exito.id!)}>
              <DoorOpen className="h-5 w-5" /> Abrir puerta{exito.puerta > 1 ? ` (pagaron ${exito.puerta})` : ''}
            </button>
          )}
          {exito.deuda && <p className="mt-3 rounded-xl border border-warn/30 bg-warn/[0.07] p-3 text-center text-sm text-warn">Quedó debiendo {exito.deuda.texto}</p>}
          <div className="mt-4 space-y-1 rounded-xl bg-white/[0.03] p-4 text-sm">
            {exito.items.map((it, i) => (
              <p key={i} className="flex justify-between gap-3 text-steel-300">
                <span>
                  {it.descripcion} {it.cantidad > 1 && `×${it.cantidad}`}
                </span>
                <span className="tnum">{it.precio}</span>
              </p>
            ))}
          </div>
          {exito.membresias.map((m, i) => (
            <p key={i} className="mt-3 rounded-xl border border-ok/20 bg-ok/[0.06] p-3 text-center text-sm text-ok">
              {m.plan}
              {m.personas > 1 && ` (${m.personas} personas)`}: del {fecha(m.fechaInicio)} al {fechaDia(m.fechaFin)}
            </p>
          ))}
          {(exito.clases ?? []).map((c, i) => (
            <p key={`cl${i}`} className="mt-3 rounded-xl border border-ok/20 bg-ok/[0.06] p-3 text-center text-sm text-ok">
              {c.sinCliente ? (
                <>
                  <b>{c.personas}</b> persona(s) sin nombre en <b>{c.nombre}</b> · {fechaDia(c.dia)} {c.hora} — pagado
                </>
              ) : (
                <>
                  Inscrito en <b>{c.nombre}</b> · {fechaDia(c.dia)} {c.hora} — pagado
                </>
              )}
            </p>
          ))}
          {(exito.personalizados ?? []).map((p, i) => (
            <p key={`pz${i}`} className="mt-3 rounded-xl border border-flame-500/25 bg-flame-500/[0.06] p-3 text-center text-sm text-flame-200">
              Personalizado con <b>{p.entrenador}</b>: {p.precioTexto} — ya aparece en su app.
              <span className="mt-1 block font-bold text-flame-100" data-testid="apartar-pz">
                Aparta {p.precioTexto} en el sobre de {p.entrenador}: no entra en tu cierre.
              </span>
            </p>
          ))}
          {exito.membresias.length > 0 && exito.cliente && (
            <div className="mt-3">
              <EstadoLector socioId={exito.cliente.id} />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

/** Precios del entrenador para cobrar (sin semanas ni meses) y los especiales del cliente. */
function preciosPz(e: EntrenadorPersonalizado, ficha?: SocioDetalle) {
  const base = e.tarifas?.length ? e.tarifas.map((t) => ({ precio: t.precio, nombre: t.nombre })) : [{ precio: e.mensual, nombre: null }, ...(e.semanal ? [{ precio: e.semanal, nombre: null }] : [])];
  const especiales = (ficha?.preciosPersonalizado ?? []).filter((x) => x.entrenadorId === e.id).map((x) => ({ precio: x.precio, nombre: 'su precio' as string | null }));
  const out: Array<{ precio: number; nombre: string | null }> = [];
  for (const x of [...base, ...especiales]) if (x.precio > 0 && !out.some((o) => o.precio === x.precio)) out.push(x);
  return out.sort((a, b) => a.precio - b.precio);
}

/** Renglón del personalizado en el ticket: sin fechas, se escoge uno de los precios del entrenador. */
function LineaPersonalizado({
  l,
  ficha,
  onPrecio,
  libre,
}: {
  l: Linea;
  ficha: SocioDetalle | undefined;
  onPrecio: (precio: number) => void;
  /** Administración puede poner un precio que no está en la lista */
  libre: boolean;
}) {
  const ent = l.ent!;
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  const actual = ficha?.personalizados?.find((p) => p.entrenadorId === l.entrenadorId);
  const otro = ficha?.entrenadorId && ficha.entrenadorId !== l.entrenadorId ? ficha.personalizados?.find((x) => x.entrenadorId === ficha.entrenadorId)?.entrenador : null;
  const precios = preciosPz(ent, ficha);
  const enLista = precios.some((t) => t.precio === l.precio);
  return (
    <div className="ml-8 mt-1 space-y-1.5">
      {l.sinElegir && <p className="text-xs font-bold text-warn">¿Cuál precio paga?</p>}
      <div className="flex flex-wrap gap-1">
        {precios.map((t) => {
          const sel = !l.sinElegir && l.precio === t.precio;
          return (
            <button
              key={t.precio}
              data-testid="linea-precio-pz"
              onClick={() => onPrecio(t.precio)}
              className={cx('rounded-md border px-2 py-1 text-[11px] font-bold transition', sel ? 'border-flame-500 bg-flame-500 text-ink-950' : 'border-white/10 text-steel-300 hover:border-white/25')}
            >
              {fmt(t.precio, l.moneda)}
              {t.nombre && <span className={sel ? 'text-ink-950/70' : 'text-steel-500'}> · {t.nombre}</span>}
            </button>
          );
        })}
        {!l.sinElegir && !enLista && <span className="rounded-md border border-sky-400/40 bg-sky-400/10 px-2 py-1 text-[11px] font-bold text-sky-200">{fmt(l.precio, l.moneda)} · especial</span>}
      </div>
      {libre &&
        (editando ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              className="input tnum h-8 w-28 py-1 text-sm"
              inputMode="decimal"
              autoFocus
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = leerMonto(texto);
                  if (n > 0) onPrecio(n);
                  setEditando(false);
                }
              }}
            />
            <button
              className="btn-primary btn-sm h-8"
              onClick={() => {
                const n = leerMonto(texto);
                if (n > 0) onPrecio(n);
                setEditando(false);
              }}
            >
              Listo
            </button>
            <button className="btn-ghost btn-sm h-8" onClick={() => setEditando(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="text-[11px] font-bold text-flame-400 hover:underline" onClick={() => (setTexto(l.precio ? String(l.precio) : ''), setEditando(true))}>
            Otro precio (solo administración)
          </button>
        ))}
      {actual?.estado === 'pagado' && <p className="text-[11px] text-steel-400">Ya tiene uno pagado que {ent.nombre} todavía no ha cobrado: este se suma.</p>}
      {otro && <p className="text-[11px] text-warn">Hoy lo atiende {otro}: pasará a ser cliente de {ent.nombre}.</p>}
      <p className="text-[11px] text-steel-500">Su dinero se aparta en el sobre de {ent.nombre}: no entra en el cierre de caja.</p>
    </div>
  );
}

/** Elegir acompañantes de un plan grupal (Promo Dúo, familiar…). */
function Acompanantes({ plan, titular, onClose, onListo }: { plan: Plan; titular: ClienteSel; onClose: () => void; onListo: (a: Array<{ id: string; nombre: string }>) => void }) {
  const [sel, setSel] = useState<Array<{ id: string; nombre: string }>>([]);
  const faltan = plan.personas - 1 - sel.length;
  const agregar = (s: SocioLista) => {
    if (s.id === titular.id || sel.some((x) => x.id === s.id)) return toast.warning('Esa persona ya está en el plan');
    if (faltan <= 0) return;
    setSel((x) => [...x, { id: s.id, nombre: `${s.nombre} ${s.apellido}`.trim() }]);
  };
  return (
    <Modal
      title={`${plan.nombre}: ${plan.personas} personas`}
      onClose={onClose}
      footer={
        <button className="btn-primary" disabled={faltan !== 0} onClick={() => onListo(sel)}>
          Listo
        </button>
      }
    >
      <p className="mb-4 text-sm text-steel-400">
        Titular: <b className="text-steel-100">{titular.nombre}</b>. Elige {plan.personas - 1} acompañante(s); cada uno queda con su propia membresía y su rostro en el lector.
      </p>
      {faltan > 0 && <SocioPicker onPick={agregar} placeholder="Buscar acompañante (debe estar registrado)" />}
      <div className="mt-4 space-y-2">
        {sel.map((s) => (
          <div key={s.id} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-4 py-2.5">
            <span className="font-bold text-steel-100">{s.nombre}</span>
            <button className="text-steel-500 hover:text-bad" onClick={() => setSel((x) => x.filter((y) => y.id !== s.id))}>
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
