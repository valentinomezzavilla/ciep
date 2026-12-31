import {
  ETIQUETA_ESTADO_ASIGNACION,
  PORTALES,
  RECURSOS,
  type EstadoAsignacion,
  type PacienteDaiDetalle,
  type PacienteDaiListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { fechaCorta, mensajeDe, textoFranjas } from '../asignaciones/comunes';

/**
 * Fase 2 · D3 · P3: los pacientes que el usuario acompaña (o coordina), con lo mínimo. El DAI ve solo
 * los de sus tramos vigentes o de una suplencia en curso (RN-D14).
 */
export function PacientesDaiPage() {
  const [q, setQ] = useState('');
  const [lista, setLista] = useState<PacienteDaiListado[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      setLista(await api<PacienteDaiListado[]>('GET', `/dai/pacientes${params}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la lista'));
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Pacientes</h1>
      </div>
      <div className="filtros">
        <input
          type="search"
          aria-label="Buscar por nombre"
          placeholder="Buscar por nombre o apellido"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {error && <Alerta>{error}</Alerta>}
      {!lista && !error && <Cargando />}
      {lista && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Paciente</th>
                <th>Edad</th>
                <th>Institución</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 && (
                <tr>
                  <td colSpan={4} className="vacio">
                    No hay pacientes para mostrar.
                  </td>
                </tr>
              )}
              {lista.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.apellido}, {p.nombre}
                  </td>
                  <td>{p.edad ?? '—'}</td>
                  <td>{p.instituciones.join(' · ') || '—'}</td>
                  <td className="acciones">
                    <Link to={`/dai/pacientes/${p.id}`}>Ver</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** P3: nombre, edad, institución, cronograma y vínculos que reciben avisos. Sin historial del Centro. */
export function PacienteDaiFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [p, setP] = useState<PacienteDaiDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<PacienteDaiDetalle>('GET', `/dai/pacientes/${id}`)
      .then(setP)
      .catch((err) =>
        setError(
          err instanceof ErrorDeApi && err.estado === 403
            ? 'No tenés acceso a este paciente: solo mientras lo acompañás.'
            : mensajeDe(err, 'No se pudo cargar el paciente'),
        ),
      );
  }, [id]);

  if (error) return <Alerta>{error}</Alerta>;
  if (!p) return <Cargando />;
  const verAgenda = puede(PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'ver');
  const verAsignaciones = puede(PORTALES.DAI, RECURSOS.DAI_ASIGNACIONES, 'ver');

  return (
    <>
      <p>
        <Link to="/dai/pacientes">← Pacientes</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {p.apellido}, {p.nombre}
        </h1>
        {verAgenda && (
          <div className="acciones-inicio">
            <Link className="boton" to={`/dai/agenda?vista=mes&paciente=${p.id}`}>
              Ver sus jornadas
            </Link>
          </div>
        )}
      </div>
      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Edad</dt>
          <dd>{p.edad ?? '—'}</dd>
          <dt>Institución</dt>
          <dd>{p.instituciones.join(' · ') || '—'}</dd>
        </dl>
      </section>
      <section className="tarjeta-seccion">
        <h2>Acompañamiento</h2>
        {p.asignaciones.length === 0 && <p className="vacio">Sin asignaciones.</p>}
        <ul className="lista-simple">
          {p.asignaciones.map((a) => (
            <li key={a.id}>
              <strong>{a.institucion.nombre}</strong>{' '}
              <em className={`etiqueta asignacion-${a.estado.toLowerCase()}`}>
                {ETIQUETA_ESTADO_ASIGNACION[a.estado as EstadoAsignacion] ?? a.estado}
              </em>
              <br />
              <small>
                {a.dai ? `DAI: ${a.dai.nombre} · ` : ''}desde el {fechaCorta(a.desde)}
                {a.hasta ? ` hasta el ${fechaCorta(a.hasta)}` : ''}
              </small>
              <br />
              <small>{textoFranjas(a.franjas)}</small>
              {verAsignaciones && (
                <>
                  {' '}
                  · <Link to={`/dai/asignaciones/${a.id}`}>Ver</Link>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="tarjeta-seccion">
        <h2>Contactos de la familia</h2>
        <p className="ayuda">Solo los vínculos que reciben avisos.</p>
        {p.vinculos.length === 0 ? (
          <p className="vacio">Sin contactos cargados.</p>
        ) : (
          <ul className="lista-simple">
            {p.vinculos.map((v, i) => (
              <li key={i}>
                {v.nombre} <small>· {v.relacion.toLowerCase()}</small>
                {v.telefono && (
                  <>
                    {' '}
                    · <a href={`tel:${v.telefono}`}>{v.telefono}</a>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
