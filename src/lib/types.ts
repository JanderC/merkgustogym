import type { Moneda, Tasas } from './monedas';

export interface Vigencia {
  vigente: boolean;
  desde: string | null;
  hasta: string | null;
  ultimaFin: string | null;
  plan: string | null;
  diasRestantes: number;
  congelada: { membresiaId: string; desde: string; dias: number } | null;
}

export type BioEstado = 'sin_rostro' | 'pendiente' | 'sincronizado' | 'error';

export interface SocioLista {
  id: string;
  codigo: number;
  cedula: string | null;
  nombre: string;
  apellido: string;
  telefono: string | null;
  activo: boolean;
  bioEstado: BioEstado;
  tieneFoto: boolean;
  vence: string | null;
  plan: string | null;
  ultimaVisita: string | null;
}

export interface Deuda {
  id: number;
  concepto: string;
  moneda: Moneda;
  montoTotal: number;
  saldo: number;
  creadoEn: string;
  saldoTexto?: string;
}

export interface MembresiaCliente {
  id: string;
  planId: number;
  ventaId: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: 'activa' | 'congelada' | 'anulada' | 'reemplazada';
  plan: string;
  color: string;
  congelable: boolean;
  congeladaDesde: string | null;
  diasCongelados: number;
  grupoId: string | null;
  notas: string | null;
  precio?: number;
  moneda?: Moneda;
  creadoEn: string;
}

export interface SocioDetalle {
  id: string;
  codigo: number;
  cedula: string | null;
  nombre: string;
  apellido: string;
  telefono: string | null;
  email: string | null;
  fechaNacimiento: string | null;
  genero: 'M' | 'F' | 'O' | null;
  foto: string | null;
  notas: string | null;
  activo: boolean;
  bioEstado: BioEstado;
  bioError: string | null;
  bioSincronizadoEn: string | null;
  bioPendiente: boolean;
  bioReintentando: string | null;
  creadoEn: string;
  actualizadoEn: string;
  vigencia: Vigencia;
  membresias: MembresiaCliente[];
  asistencias: Array<{ id: number; fechaHora: string; origen: string; resultado: 'permitido' | 'denegado'; motivo: string | null; alerta: string | null }>;
  deudas: Deuda[];
  /** Entrenamiento personalizado del cliente (con cada entrenador) */
  personalizados?: PersonalizadoSocio[];
  /** Precio especial de personalizado acordado con este cliente */
  preciosPersonalizado?: Array<{ entrenadorId: string; periodo: 'meses' | 'semanas'; precio: number }>;
  entrenadorId?: string | null;
}

/** pagado: el entrenador todavía no ha cobrado · debe: pagó una parte · sin_pago: no ha pagado (sin fechas) */
export type EstadoPersonalizado = 'pagado' | 'debe' | 'sin_pago';

/** Un personalizado pagado (sin fechas). precio/precioTexto solo los ve administración. */
export interface PzPagado {
  id: number;
  fecha: string;
  ticket: number | null;
  precio?: number;
  moneda: Moneda;
  precioTexto?: string;
  sinCobro: boolean;
  /** Ya entró en la liquidación del entrenador (él ya cobró) */
  liquidado: boolean;
}

export interface PersonalizadoSocio {
  entrenadorId: string;
  entrenador: string;
  estado: EstadoPersonalizado;
  estadoTexto: string;
  deudaTexto: string | null;
  /** Pagados que el entrenador todavía no ha cobrado (el más reciente primero) */
  pendientes: PzPagado[];
  pendienteTexto: string | null;
  pagoEl: string | null;
  /** Historial con ese entrenador */
  periodos: PzPagado[];
}

/** Entrenador que se puede cobrar como personalizado en caja. */
export interface EntrenadorPersonalizado {
  id: string;
  nombre: string;
  especialidad: string | null;
  tieneFoto: boolean;
  moneda: Moneda;
  mensual: number;
  semanal: number | null;
  /** Todos sus precios (el principal y los extra, ej. estudiante) */
  tarifas?: Array<{ periodo: 'meses' | 'semanas'; precio: number; nombre: string | null; principal: boolean }>;
}

export type TipoDuracion = 'dias' | 'semanas' | 'meses' | 'anios';

export interface Plan {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  moneda: Moneda;
  tipoDuracion: TipoDuracion;
  cantidad: number;
  personas: number;
  congelable: boolean;
  maxDiasCongelado?: number;
  /** El lector facial le abre (semanas/meses/años). Pase diario: entra por recepción */
  accesoLector: boolean;
  duracion: string;
  color: string;
  activo?: boolean;
  orden?: number;
  activos?: number;
  /** Clientes que alguna vez lo compraron */
  historicos?: number;
  eliminadoEn?: string | null;
}

export interface Producto {
  id: number;
  nombre: string;
  categoria: string;
  precio: number;
  moneda: Moneda;
  costo?: number;
  stock: number;
  stockMinimo?: number;
  controlaStock: boolean;
  activo?: boolean;
  codigoBarras?: string | null;
}

export interface MetodoPago {
  codigo: string;
  nombre: string;
  pideReferencia: boolean;
  monedas: Moneda[];
  activo?: boolean;
  orden?: number;
  esSistema?: boolean;
}

export interface Catalogo {
  planes: Plan[];
  productos: Producto[];
  metodos: MetodoPago[];
  tasas: Tasas;
  tasasActualizadas: string | null;
  monedaRef: Moneda;
  categorias: { egreso: string[]; ingreso: string[] };
  /** Ids de los productos más vendidos (venta rápida) */
  masVendidos?: number[];
  /** Entrenadores con tarifa de personalizado */
  entrenadores?: EntrenadorPersonalizado[];
}

export interface TurnoCiego {
  id: string;
  numero: number;
  abiertoEn: string;
  /** Sobres de personalizados que ella cobró: se apartan y no entran a su cierre */
  sobres?: SobrePz[];
}

/** Lo apartado para un entrenador (personalizados), por método y moneda. */
export interface SobrePz {
  entrenador: string;
  clientes: number;
  montos: Array<{ metodo: string; nombre: string; moneda: Moneda; monto: number; texto: string }>;
}

export interface FilaArqueo {
  metodo: string;
  nombre: string;
  moneda: Moneda;
  cobrado: number;
  vueltos: number;
  ingresos: number;
  egresos: number;
  fondo: number;
  /** Personalizados apartados para los entrenadores: no entran a lo esperado */
  personalizados?: number;
  esperado: number;
  declarado: number;
  diferencia: number;
  diferenciaRef: number;
}

export interface ResumenTurno {
  id: string;
  numero: number;
  cajero: string;
  cajeroId: string;
  estado: 'abierto' | 'cerrado' | 'revisado';
  abiertoEn: string;
  cerradoEn: string | null;
  notaCajero: string | null;
  notaDueno: string | null;
  operaciones: number;
  anuladas: number;
  monedaRef: Moneda;
  totalVendidoRef: number;
  cobradoRef: number;
  fiadoRef: number;
  ingresosRef: number;
  egresosRef: number;
  totalDeclaradoRef: number;
  diferencia: number;
  declaro: boolean;
  fondo: Partial<Record<Moneda, number>>;
  metodos: FilaArqueo[];
}

export interface Movimiento {
  id: number;
  tipo: 'ingreso' | 'egreso';
  categoria: string;
  concepto: string;
  metodo: string;
  metodoNombre: string;
  moneda: Moneda;
  monto: number;
  montoRef: number;
  referencia: string | null;
  comprobanteId: number | null;
  anulado: boolean;
  motivoAnulacion: string | null;
  creadoEn: string;
  usuario: string;
  turno: number | null;
}

export interface Asistencia {
  id: number;
  fechaHora: string;
  origen: 'biometrico' | 'manual' | 'simulado';
  resultado: 'permitido' | 'denegado';
  motivo: string | null;
  alerta: string | null;
  employeeNo: string | null;
  metodoVerif: string | null;
  socioId: string | null;
  codigo: number | null;
  socio: string | null;
  tieneFoto: boolean | null;
  registradoPor: string | null;
}

export interface ResultadoAcceso {
  resultado: 'permitido' | 'denegado';
  motivo: string;
  alerta: string | null;
  socio: { id: string; codigo: number; nombre: string } | null;
  entrenador?: { id: string; nombre: string; marco: string | null } | null;
  vigencia: Vigencia | null;
}

export type TipoMarcacion = 'entrada' | 'salida' | 'retiro' | 'regreso';
export type Horario = Partial<Record<'1' | '2' | '3' | '4' | '5' | '6' | '7', { entrada: string; salida: string }>>;

export interface EntrenadorHoy {
  id: string;
  codigo: number;
  nombre: string;
  apellido: string;
  especialidad: string | null;
  horario: Horario;
  bioEstado: BioEstado;
  tieneFoto: boolean;
  estado: 'fuera' | 'presente' | 'retirado' | 'salio';
  siguientes: TipoMarcacion[];
  horarioHoy: { entrada: string; salida: string } | null;
  permiso: { id: number; tipo: string; desde: string; hasta: string; motivo: string } | null;
  ausente: boolean;
  entrada: string | null;
  minutosTarde: number | null;
  minutosHoy: number;
  marcaciones: Array<{ id: number; tipo: TipoMarcacion; fechaHora: string; origen: string; fotoId: number | null; nota: string | null; minutosTarde: number | null }>;
}
