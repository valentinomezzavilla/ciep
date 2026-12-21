import {
  ESTADOS_ASIGNACION,
  ETIQUETA_ESTADO_ASIGNACION,
  type AsignacionListado,
  type EstadoAsignacion,
  type Pagina,
} from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../shared/api/cliente';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { fechaCorta, horas, mensajeDe } from './comunes';

export function EtiquetaAsignacion({ estado }: { estado: EstadoAsignacion }) {
  return (
    <em className={`etiqueta asignacion-${estado.toLowerCase()}`}>
      {ETIQUETA_ESTADO_ASIGNACION[estado]}
    </em>
  );
}

/** RF-D27: asignaciones visibles para el rol (el DAI, solo las suyas vigentes o por empezar). */
export function AsignacionesPage() {
  const [estado, setEstado] = useState<EstadoAsignacion | ''>('');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<AsignacionListado> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({ pagina: String(pagina), porPagina: '20' });
    if (estado) params.set('estado', estado);
    try {
      setDatos(await api<Pagina<AsignacionListado>>('GET', `/dai/asignaciones?${params}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la lista'));
    }
  }, [estado, pagina]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Asignaciones</h1>
      </div>
      <div className="filtros">
        <select
          aria-label="Estado"
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value as EstadoAsignacion | '');
            setPagina(1);
          }}
        >
          <option value="">Todos los estados</option>
          {ESTADOS_ASIGNACION.map((e) => (
            <option key={e} value={e}>
              {ETIQUETA_ESTADO_ASIGNACION[e]}
            </option>
          ))}
        </select>
      </div>
      {error && <Alerta>{error}</Alerta>}
      {!datos && !error && <Cargando />}
      {datos && (
        <>
          <div className="tabla-contenedor">
            <table>
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Institución</th>
                  <th>DAI</th>
                  <th>Período</th>
                  <th>Semana</th>
                  <th>Estado</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="vacio">
                      No hay asignaciones.
                    </td>
                  </tr>
                )}
                {datos.items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.paciente.apellido}, {a.paciente.nombre}
                    </td>
                    <td>{a.institucion.nombre}</td>
                    <td>
                      {a.profesional ? `${a.profesional.apellido}, ${a.profesional.nombre}` : '—'}
                    </td>
                    <td>
                      {fechaCorta(a.desde)}
                      {a.hasta ? ` al ${fechaCorta(a.hasta)}` : ' en adelante'}
                    </td>
                    <td>{horas(a.minutosSemana)}</td>
                    <td>
                      <EtiquetaAsignacion estado={a.estado} />
                    </td>
                    <td className="acciones">
                      <Link to={`/dai/asignaciones/${a.id}`}>Ver</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'asignación' : 'asignaciones'}
            </span>
            <button
              className="boton"
              disabled={pagina <= 1}
              onClick={() => setPagina((p) => p - 1)}
            >
              Anterior
            </button>
            <span>Página {datos.pagina}</span>
            <button
              className="boton"
              disabled={datos.pagina * datos.porPagina >= datos.total}
              onClick={() => setPagina((p) => p + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </>
  );
}
