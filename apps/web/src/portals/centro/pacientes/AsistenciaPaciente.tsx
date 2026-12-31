import {
  ETIQUETA_ASISTENCIA,
  formatearFechaHora,
  type ResultadoAsistencia,
  type ResumenAsistencia,
} from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta } from '../../../shared/ui/componentes';
import { describirValor, EstadoAlertaChip } from '../alertas/AlertasPage';

const fechaCorta = (f: string) => f.split('-').reverse().join('/');

/**
 * RF-51 y RF-54: indicadores de asistencia del paciente y sus alertas, dentro de la ficha
 * (D-046 #2: el aviso se ve en el panel del paciente).
 */
export function AsistenciaPaciente({ pacienteId }: { pacienteId: string }) {
  const [r, setR] = useState<ResumenAsistencia | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    api<ResumenAsistencia>('GET', `/pacientes/${pacienteId}/asistencia`)
      .then((d) => vigente && setR(d))
      .catch(
        (err: unknown) =>
          vigente &&
          setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la asistencia'),
      );
    return () => {
      vigente = false;
    };
  }, [pacienteId]);

  if (error) return <Alerta>{error}</Alerta>;
  if (!r) return null;
  const abiertas = r.alertas.filter((a) => a.estado === 'ABIERTA');
  return (
    <section className="tarjeta-seccion">
      <h2>
        Asistencia
        {r.riesgoAbandono && <span className="estado estado-riesgo">Riesgo de abandono</span>}
      </h2>
      <dl className="indicadores">
        <div>
          <dt>Asistencia</dt>
          <dd>{r.porcentaje === null ? '—' : `${r.porcentaje}%`}</dd>
        </div>
        <div>
          <dt>Faltas seguidas</dt>
          <dd>{r.rachaFaltas}</dd>
        </div>
        <div>
          <dt>Última vez que vino</dt>
          <dd>{r.ultimaAsistencia ? fechaCorta(r.ultimaAsistencia) : '—'}</dd>
        </div>
        <div>
          <dt>Presente / ausente</dt>
          <dd>
            {r.presentes} / {r.ausentesConAviso + r.ausentesSinAviso}
          </dd>
        </div>
      </dl>
      <p className="sub">
        Ausencias con aviso: {r.ausentesConAviso} · sin aviso: {r.ausentesSinAviso} · canceladas por
        el centro (no cuentan): {r.canceladosCentro}
      </p>
      {abiertas.map((a) => (
        <Alerta key={a.id} tipo="aviso">
          Alerta abierta: {a.regla.nombre} ({describirValor(a.regla.tipo, a.valor)}) desde{' '}
          {formatearFechaHora(a.abiertaEn)}. <Link to={`/centro/alertas/${a.id}`}>Gestionar</Link>
        </Alerta>
      ))}
      {r.alertas.length > abiertas.length && (
        <details>
          <summary>Alertas anteriores ({r.alertas.length - abiertas.length})</summary>
          <ul className="lista-simple">
            {r.alertas
              .filter((a) => a.estado === 'CERRADA')
              .map((a) => (
                <li key={a.id}>
                  <span>
                    {a.regla.nombre} · {formatearFechaHora(a.abiertaEn)} <EstadoAlertaChip a={a} />
                  </span>
                  <Link to={`/centro/alertas/${a.id}`}>Ver</Link>
                </li>
              ))}
          </ul>
        </details>
      )}
      {r.recientes.length > 0 && (
        <details>
          <summary>Últimas sesiones</summary>
          <ul className="lista-simple">
            {r.recientes.map((s) => (
              <li key={s.turnoId}>
                <span>
                  {fechaCorta(s.fecha)} {s.hora} · {s.profesional}
                </span>
                <span>
                  {ETIQUETA_ASISTENCIA[s.resultado as ResultadoAsistencia] ?? s.resultado}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
