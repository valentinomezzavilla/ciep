import {
  ETIQUETA_MOVIMIENTO,
  ETIQUETA_REPORTE,
  formatearFecha,
  hoyCordoba,
  MOVIMIENTOS,
  sumarDias,
  TIPOS_REPORTE,
  type CifrasAsistencia,
  type CifrasOcupacion,
  type ReporteAsistencia,
  type ReporteMovimientos,
  type ReporteOcupacion,
  type TipoReporte,
} from '@ciep/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Cargando } from '../../../shared/ui/componentes';

type Reporte = ReporteAsistencia | ReporteOcupacion | ReporteMovimientos;

const primeroDelMes = (fecha: string) => `${fecha.slice(0, 8)}01`;
const ultimoDelMes = (fecha: string) =>
  sumarDias(primeroDelMes(sumarDias(primeroDelMes(fecha), 32)), -1);

/** Períodos rápidos; siempre se puede elegir otro con las fechas. */
function periodos() {
  const hoy = hoyCordoba();
  const mesPasado = sumarDias(primeroDelMes(hoy), -1);
  return [
    { etiqueta: 'Este mes', desde: primeroDelMes(hoy), hasta: ultimoDelMes(hoy) },
    { etiqueta: 'Mes pasado', desde: primeroDelMes(mesPasado), hasta: mesPasado },
    { etiqueta: 'Últimos 30 días', desde: sumarDias(hoy, -29), hasta: hoy },
  ];
}

const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('es-AR')} %`);
const horas = (min: number | null) =>
  min === null ? '—' : (Math.round((min / 60) * 10) / 10).toLocaleString('es-AR');

const AGRUPAR: Record<TipoReporte, { valor: string; etiqueta: string; soloTodos?: boolean }[]> = {
  asistencia: [
    { valor: 'profesional', etiqueta: 'Por profesional' },
    { valor: 'paciente', etiqueta: 'Por paciente' },
  ],
  ocupacion: [
    { valor: 'profesional', etiqueta: 'Por profesional' },
    { valor: 'consultorio', etiqueta: 'Por consultorio', soloTodos: true },
  ],
  movimientos: [],
};

/** RF-71 a RF-74: reportes por período, con exportación a CSV y PDF (D-051). */
export function ReportesPage() {
  const [params, setParams] = useSearchParams();
  const tipo = (TIPOS_REPORTE as readonly string[]).includes(params.get('tipo') ?? '')
    ? (params.get('tipo') as TipoReporte)
    : 'asistencia';
  const inicial = periodos()[0]!;
  const desde = params.get('desde') ?? inicial.desde;
  const hasta = params.get('hasta') ?? inicial.hasta;
  const agrupar = params.get('agrupar') ?? AGRUPAR[tipo][0]?.valor ?? '';
  const [todos, setTodos] = useState(false);
  // El resultado queda atado a la consulta que lo pidió: al cambiar de reporte no se dibuja el anterior.
  const [resultado, setResultado] = useState<{ clave: string; datos: Reporte } | null>(null);
  const [error, setError] = useState<{ clave: string; mensaje: string } | null>(null);

  const cambiar = (c: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(c)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  const consulta = useMemo(() => {
    const q = new URLSearchParams({ desde, hasta });
    if (agrupar) q.set('agrupar', agrupar);
    return q.toString();
  }, [desde, hasta, agrupar]);

  useEffect(() => {
    api<{ todos: boolean }>('GET', '/reportes/alcance')
      .then((r) => setTodos(r.todos))
      .catch(() => setTodos(false));
  }, []);

  const clave = `${tipo}?${consulta}`;
  useEffect(() => {
    let vigente = true;
    api<Reporte>('GET', `/reportes/${clave}`)
      .then((datos) => vigente && setResultado({ clave, datos }))
      .catch(
        (err) =>
          vigente &&
          setError({
            clave,
            mensaje: err instanceof ErrorDeApi ? err.message : 'No se pudo armar el reporte',
          }),
      );
    return () => {
      vigente = false;
    };
  }, [clave]);
  const reporte = resultado?.clave === clave ? resultado.datos : null;
  const fallo = error?.clave === clave ? error.mensaje : null;

  const opciones = AGRUPAR[tipo].filter((o) => todos || !o.soloTodos);
  return (
    <>
      <h1>Reportes</h1>
      <p className="sub">
        {todos
          ? 'Datos de todo el centro.'
          : 'Datos de tus turnos y pacientes y, si coordinás un equipo o tenés gente a cargo, los de ellos.'}{' '}
        Las exportaciones quedan registradas en la auditoría.
      </p>
      <div className="pestanas" role="tablist" aria-label="Reporte">
        {TIPOS_REPORTE.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tipo === t}
            className={tipo === t ? 'activa' : undefined}
            onClick={() => cambiar({ tipo: t, agrupar: '' })}
          >
            {ETIQUETA_REPORTE[t]}
          </button>
        ))}
      </div>

      <div className="filtros filtros-reporte">
        <label className="filtro-fecha">
          Desde
          <input
            type="date"
            value={desde}
            max={hasta}
            onChange={(e) => e.target.value && cambiar({ desde: e.target.value })}
          />
        </label>
        <label className="filtro-fecha">
          Hasta
          <input
            type="date"
            value={hasta}
            min={desde}
            onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })}
          />
        </label>
        <div className="periodos-rapidos">
          {periodos().map((p) => (
            <button
              key={p.etiqueta}
              className="boton chico"
              aria-pressed={p.desde === desde && p.hasta === hasta}
              onClick={() => cambiar({ desde: p.desde, hasta: p.hasta })}
            >
              {p.etiqueta}
            </button>
          ))}
        </div>
        {opciones.length > 1 && (
          <select
            aria-label="Agrupar"
            value={agrupar}
            onChange={(e) => cambiar({ agrupar: e.target.value })}
          >
            {opciones.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
        )}
        <span className="exportar">
          <a className="boton" href={`/api/v1/reportes/${tipo}?${consulta}&formato=csv`}>
            Descargar CSV
          </a>
          <a className="boton" href={`/api/v1/reportes/${tipo}?${consulta}&formato=pdf`}>
            Descargar PDF
          </a>
        </span>
      </div>

      {fallo && <Alerta>{fallo}</Alerta>}
      {!reporte && !fallo && <Cargando />}
      {reporte && tipo === 'asistencia' && <TablaAsistencia r={reporte as ReporteAsistencia} />}
      {reporte && tipo === 'ocupacion' && <TablaOcupacion r={reporte as ReporteOcupacion} />}
      {reporte && tipo === 'movimientos' && <TablaMovimientos r={reporte as ReporteMovimientos} />}
    </>
  );
}

function CeldasAsistencia({ c }: { c: CifrasAsistencia }) {
  return (
    <>
      <td className="numero">{c.turnos}</td>
      <td className="numero">{c.presentes}</td>
      <td className="numero">{c.ausentesConAviso}</td>
      <td className="numero">{c.ausentesSinAviso}</td>
      <td className="numero">{c.canceladosCentro}</td>
      <td className="numero">{c.sinRegistrar}</td>
      <td className="numero">
        <strong>{pct(c.porcentaje)}</strong>
      </td>
    </>
  );
}

function TablaAsistencia({ r }: { r: ReporteAsistencia }) {
  return (
    <>
      <p className="sub">
        Turnos con resultado y turnos pasados sin registrar. La asistencia compara presentes contra
        ausencias; la cancelación del centro no cuenta como falta.
      </p>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>{r.agrupar === 'paciente' ? 'Paciente' : 'Profesional'}</th>
              <th className="numero">Turnos</th>
              <th className="numero">Presentes</th>
              <th className="numero">Ausentes con aviso</th>
              <th className="numero">Ausentes sin aviso</th>
              <th className="numero">Cancelados por el centro</th>
              <th className="numero">Sin registrar</th>
              <th className="numero">Asistencia</th>
            </tr>
          </thead>
          <tbody>
            {r.filas.length === 0 && (
              <tr>
                <td colSpan={8} className="vacio">
                  No hay turnos en el período.
                </td>
              </tr>
            )}
            {r.filas.map((f) => (
              <tr key={f.id}>
                <td>
                  {r.agrupar === 'paciente' ? (
                    <Link to={`/centro/pacientes/${f.id}`}>{f.nombre}</Link>
                  ) : (
                    f.nombre
                  )}
                </td>
                <CeldasAsistencia c={f} />
              </tr>
            ))}
          </tbody>
          {r.filas.length > 0 && (
            <tfoot>
              <tr>
                <th>Total</th>
                <CeldasAsistencia c={r.total} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}

function CeldasOcupacion({ c }: { c: CifrasOcupacion }) {
  return (
    <>
      <td className="numero">{c.turnos}</td>
      <td className="numero">{horas(c.minutosAgendados)}</td>
      <td className="numero">{horas(c.minutosDisponibles)}</td>
      <td className="numero">
        <strong>{pct(c.porcentaje)}</strong>
        {c.porcentaje !== null && (
          <span className="barra-ocupacion" aria-hidden="true">
            <span style={{ width: `${Math.min(100, c.porcentaje)}%` }} />
          </span>
        )}
      </td>
    </>
  );
}

function TablaOcupacion({ r }: { r: ReporteOcupacion }) {
  return (
    <>
      <p className="sub">
        Horas de turnos agendados (también los ausentes: el horario estuvo ocupado) contra{' '}
        {r.agrupar === 'consultorio'
          ? 'el horario de la sede. Los lugares externos no tienen horario de base.'
          : 'la disponibilidad semanal de cada profesional, sin los días de licencia.'}
      </p>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>{r.agrupar === 'consultorio' ? 'Consultorio' : 'Profesional'}</th>
              <th className="numero">Turnos</th>
              <th className="numero">Horas agendadas</th>
              <th className="numero">Horas disponibles</th>
              <th className="numero">Ocupación</th>
            </tr>
          </thead>
          <tbody>
            {r.filas.length === 0 && (
              <tr>
                <td colSpan={5} className="vacio">
                  No hay datos en el período.
                </td>
              </tr>
            )}
            {r.filas.map((f) => (
              <tr key={f.id}>
                <td>{f.nombre}</td>
                <CeldasOcupacion c={f} />
              </tr>
            ))}
          </tbody>
          {r.filas.length > 0 && (
            <tfoot>
              <tr>
                <th>Total</th>
                <CeldasOcupacion c={r.total} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}

function TablaMovimientos({ r }: { r: ReporteMovimientos }) {
  return (
    <>
      <dl className="indicadores">
        {MOVIMIENTOS.map((m) => (
          <div key={m}>
            <dt>{ETIQUETA_MOVIMIENTO[m]}</dt>
            <dd>{r.totales[m]}</dd>
          </div>
        ))}
      </dl>
      <p className="sub">
        Cambios de estado de las admisiones en el período. Una baja hecha desde una alerta de
        asistencia figura como baja por abandono.
      </p>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Paciente</th>
              <th>Movimiento</th>
            </tr>
          </thead>
          <tbody>
            {r.filas.length === 0 && (
              <tr>
                <td colSpan={3} className="vacio">
                  No hubo movimientos en el período.
                </td>
              </tr>
            )}
            {r.filas.map((f, i) => (
              <tr key={`${f.pacienteId}-${f.fecha}-${i}`}>
                <td>{formatearFecha(f.fecha)}</td>
                <td>
                  <Link to={`/centro/pacientes/${f.pacienteId}`}>{f.paciente}</Link>
                </td>
                <td>{ETIQUETA_MOVIMIENTO[f.movimiento]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
