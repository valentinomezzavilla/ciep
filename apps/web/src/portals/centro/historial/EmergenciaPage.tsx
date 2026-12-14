import {
  formatearFechaHora,
  type AccesoEmergenciaVigente,
  type PacienteParaEmergencia,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Campo } from '../../../shared/ui/componentes';
import { nombrePersona } from '../agenda/comun';
import { DialogoEmergencia } from './HistorialPage';

/**
 * RF-07 / CU-13: acceso de emergencia al historial de un paciente fuera del caseload. La búsqueda
 * devuelve lo mínimo para identificar (nombre y final del documento) y queda auditada.
 */
export function EmergenciaPage() {
  const navegar = useNavigate();
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<PacienteParaEmergencia[] | null>(null);
  const [vigentes, setVigentes] = useState<AccesoEmergenciaVigente[]>([]);
  const [elegido, setElegido] = useState<PacienteParaEmergencia | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargarVigentes = useCallback(async () => {
    try {
      setVigentes(await api<AccesoEmergenciaVigente[]>('GET', '/historial/emergencia/vigentes'));
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar tus accesos');
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargarVigentes(), 0);
    return () => clearTimeout(t);
  }, [cargarVigentes]);

  async function buscar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setResultados(
        await api<PacienteParaEmergencia[]>(
          'GET',
          `/historial/emergencia/pacientes?${new URLSearchParams({ q })}`,
        ),
      );
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo buscar');
    }
  }

  return (
    <>
      <h1>Acceso de emergencia al historial</h1>
      <p className="sub">
        Para leer el historial de un paciente que no tenés asignado, por una urgencia. Es de solo
        lectura, vence solo y el pedido y cada lectura quedan registrados.
      </p>
      {error && <Alerta>{error}</Alerta>}

      {vigentes.length > 0 && (
        <section className="tarjeta-seccion">
          <h2>Tus accesos vigentes</h2>
          <ul className="lista-simple">
            {vigentes.map((v) => (
              <li key={v.pacienteId}>
                <span>
                  {nombrePersona(v)} · vence {formatearFechaHora(v.venceEn)}
                </span>
                <Link className="boton" to={`/centro/pacientes/${v.pacienteId}/historial`}>
                  Abrir historial
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta-seccion">
        <h2>Buscar paciente</h2>
        <form className="filtros" onSubmit={buscar}>
          <Campo
            etiqueta="Nombre, apellido o documento"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            minLength={3}
            maxLength={100}
            autoFocus
          />
          <button type="submit" className="boton primario" disabled={q.trim().length < 3}>
            Buscar
          </button>
        </form>
        {resultados && resultados.length === 0 && (
          <p className="vacio">No hay pacientes fuera de tu caseload con esa búsqueda.</p>
        )}
        {resultados && resultados.length > 0 && (
          <ul className="lista-simple">
            {resultados.map((p) => (
              <li key={p.id}>
                <span>
                  {nombrePersona(p)}
                  {p.documentoFinal && (
                    <small className="sub"> · documento …{p.documentoFinal}</small>
                  )}
                </span>
                <button className="boton" onClick={() => setElegido(p)}>
                  Pedir acceso
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {elegido && (
        <DialogoEmergencia
          pacienteId={elegido.id}
          nombre={nombrePersona(elegido)}
          alCerrar={() => setElegido(null)}
          alConceder={() => navegar(`/centro/pacientes/${elegido.id}/historial`)}
        />
      )}
    </>
  );
}
