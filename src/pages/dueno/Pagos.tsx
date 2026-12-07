/** Pagos a entrenadores: lo acumulado (personalizados, su parte de las clases y sueldo), pagarlo y el detalle fila por fila. */
import { NominaEntrenadores } from '../../components/NominaEntrenadores';
import { PageHeader } from '../../components/ui';

export default function Pagos() {
  return (
    <div>
      <PageHeader title="Pagos" kicker="Pagos a entrenadores">
        Lo que se le acumula a cada entrenador: sus personalizados, su parte de las clases que dio y su sueldo. Toca su nombre para ver cada cobro fila por fila y qué está pagado. El dinero entra completo a la caja; al pagarle aquí sale como
        entrega al entrenador (no es gasto del gimnasio).
      </PageHeader>
      <NominaEntrenadores />
    </div>
  );
}
