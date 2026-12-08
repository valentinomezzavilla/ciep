import { formatearFechaHora } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../shared/api/cliente';
import { Alerta } from '../../../shared/ui/componentes';
interface Fila {
  id: string;
  pacienteId: string;
  nombre: string;
  apellido: string;
  desde: string;
  hasta: string | null;
}
export function Caseload({ profesionalId }: { profesionalId: string }) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let activo = true;
    api<Fila[]>('GET', `/admisiones/caseload/${profesionalId}`).then(
      (f) => {
        if (activo) setFilas(f);
      },
      (e) => {
        if (activo)
          setError(e instanceof Error ? e.message : 'No se pudieron cargar las asignaciones');
      },
    );
    return () => {
      activo = false;
    };
  }, [profesionalId]);
  return (
    <section className="tarjeta">
      <h2>Pacientes asignados e historial</h2>
      {error && <Alerta>{error}</Alerta>}
      {!filas.length && <p>No hay asignaciones para mostrar.</p>}
      <ul>
        {filas.map((f) => (
          <li key={f.id}>
            <Link to={`/centro/pacientes/${f.pacienteId}`}>
              {f.apellido}, {f.nombre}
            </Link>{' '}
            · {formatearFechaHora(f.desde)} — {f.hasta ? formatearFechaHora(f.hasta) : 'Vigente'}
          </li>
        ))}
      </ul>
    </section>
  );
}
