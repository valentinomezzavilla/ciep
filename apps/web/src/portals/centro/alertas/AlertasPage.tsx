import {
  PORTALES,
  RECURSOS,
  ETIQUETA_CIERRE,
  ETIQUETA_MEDIO,
  formatearFechaHora,
  hoyCordoba,
  enCordoba,
  MEDIOS_GESTION,
  type AlertaDetalle,
  type AlertaResumen,
  type CierreAlerta,
  type EstadoAlerta,
  type MedioGestion,
  type TipoReglaAlerta,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { nombrePersona } from '../agenda/comun';
import { ReglasAlerta } from './ReglasAlerta';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

const UNIDAD: Record<TipoReglaAlerta, [string, string]> = {
  FALTAS_CONSECUTIVAS: ['falta seguida', 'faltas seguidas'],
  DIAS_SIN_ASISTIR: ['día sin asistir', 'días sin asistir'],
};
export const describirValor = (tipo: TipoReglaAlerta, valor: number) =>
  `${valor} ${UNIDAD[tipo][valor === 1 ? 0 : 1]}`;

export function EstadoAlertaChip({ a }: { a: Pick<AlertaResumen, 'estado' | 'cierre'> }) {
  if (a.estado === 'ABIERTA') return <span className="estado estado-pendiente">Abierta</span>;
  return (
    <span className="estado estado-inactivo">
      {a.cierre ? ETIQUETA_CIERRE[a.cierre] : 'Cerrada'}
    </span>
  );
}

/** RF-53: panel de alertas de asistencia dentro del alcance del usuario. */
export function AlertasPage() {
  const { puede } = useAuth();
  const verAlertas = puede(PORTALES.CENTRO, RECURSOS.ALERTAS, 'ver');
  const verReglas = puede(PORTALES.CENTRO, RECURSOS.REGLAS_ALERTA, 'ver');
  const [estado, setEstado] = useState<EstadoAlerta | 'REGLAS'>(verAlertas ? 'ABIERTA' : 'REGLAS');
  const [alertas, setAlertas] = useState<AlertaResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (estado === 'REGLAS') return;
    try {
      setAlertas(await api<AlertaResumen[]>('GET', `/alertas?estado=${estado}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar las alertas'));
    }
  }, [estado]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <h1>Alertas de asistencia</h1>
      <p className="sub">
        Se abren solas cuando un paciente en tratamiento cumple una regla (faltas seguidas o días
        sin asistir) y se cierran cuando vuelve a asistir. Las cancelaciones del centro y las
        licencias del profesional no cuentan como faltas.
      </p>
      <div className="pestanas" role="tablist" aria-label="Estado">
        {[
          ...(verAlertas ? (['ABIERTA', 'CERRADA'] as const) : []),
          ...(verReglas ? (['REGLAS'] as const) : []),
        ].map((e) => (
          <button
            key={e}
            role="tab"
            aria-selected={estado === e}
            className={estado === e ? 'activa' : undefined}
            onClick={() => {
              setAlertas(null);
              setEstado(e);
            }}
          >
            {e === 'ABIERTA' ? 'Abiertas' : e === 'CERRADA' ? 'Cerradas' : 'Reglas'}
          </button>
        ))}
      </div>
      {estado === 'REGLAS' && <ReglasAlerta />}
      {estado !== 'REGLAS' && error && <Alerta>{error}</Alerta>}
      {estado !== 'REGLAS' && !alertas && !error && <Cargando />}
      {estado !== 'REGLAS' && alertas && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Paciente</th>
                <th>Regla</th>
                <th>{estado === 'ABIERTA' ? 'Abierta' : 'Cerrada'}</th>
                <th>Gestiones</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {alertas.length === 0 && (
                <tr>
                  <td colSpan={5} className="vacio">
                    {estado === 'ABIERTA'
                      ? 'No hay alertas abiertas. ¡Bien!'
                      : 'Todavía no hay alertas cerradas.'}
                  </td>
                </tr>
              )}
              {alertas.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link to={`/centro/pacientes/${a.paciente.id}`}>
                      {nombrePersona(a.paciente)}
                    </Link>
                  </td>
                  <td>
                    {a.regla.nombre}
                    <br />
                    <small className="sub">{describirValor(a.regla.tipo, a.valor)}</small>
                  </td>
                  <td>
                    {formatearFechaHora(estado === 'ABIERTA' ? a.abiertaEn : (a.cerradaEn ?? ''))}
                    {estado === 'CERRADA' && (
                      <>
                        <br />
                        <EstadoAlertaChip a={a} />
                      </>
                    )}
                  </td>
                  <td>
                    {a.gestiones === 0 ? (
                      <em className="etiqueta">sin gestiones</em>
                    ) : (
                      <>
                        {a.gestiones}
                        <br />
                        <small className="sub">
                          última {formatearFechaHora(a.ultimaGestionEn ?? '')}
                        </small>
                      </>
                    )}
                  </td>
                  <td className="acciones">
                    <Link to={`/centro/alertas/${a.id}`}>
                      {estado === 'ABIERTA' ? 'Gestionar' : 'Ver'}
                    </Link>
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

/** RF-55 y RF-56: detalle de una alerta, gestiones y cierre. */
export function AlertaPage() {
  const { id } = useParams<{ id: string }>();
  const [alerta, setAlerta] = useState<AlertaDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState<'SIN_EFECTO' | 'BAJA_POR_ABANDONO' | null>(null);

  const cargar = useCallback(async () => {
    try {
      setAlerta(await api<AlertaDetalle>('GET', `/alertas/${id}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la alerta'));
    }
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (!alerta)
    return (
      <>
        <p>
          <Link to="/centro/alertas">← Alertas</Link>
        </p>
        {error ? <Alerta>{error}</Alerta> : <Cargando />}
      </>
    );

  const a = alerta;
  return (
    <>
      <p>
        <Link to="/centro/alertas">← Alertas</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          Alerta ·{' '}
          <Link to={`/centro/pacientes/${a.paciente.id}`}>{nombrePersona(a.paciente)}</Link>
        </h1>
        <div className="acciones-inicio">
          {a.puede.cerrar && (
            <button className="boton" onClick={() => setCerrando('SIN_EFECTO')}>
              Cerrar sin efecto
            </button>
          )}
          {a.puede.darDeBaja && (
            <button className="boton peligro" onClick={() => setCerrando('BAJA_POR_ABANDONO')}>
              Baja por abandono
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}

      <section className="tarjeta-seccion">
        <h2>Resumen</h2>
        <dl className="datos">
          <dt>Estado</dt>
          <dd>
            <EstadoAlertaChip a={a} />
          </dd>
          <dt>Regla</dt>
          <dd>
            {a.regla.nombre} · se abrió con {describirValor(a.regla.tipo, a.valor)}
          </dd>
          <dt>Abierta</dt>
          <dd>{formatearFechaHora(a.abiertaEn)}</dd>
          {a.estado === 'CERRADA' && (
            <>
              <dt>Cerrada</dt>
              <dd>
                {formatearFechaHora(a.cerradaEn ?? '')}
                {a.cerradaPor ? ` · ${a.cerradaPor}` : ' · automáticamente'}
              </dd>
              {a.motivoCierre && (
                <>
                  <dt>Motivo</dt>
                  <dd>{a.motivoCierre}</dd>
                </>
              )}
            </>
          )}
        </dl>
        <p>
          <Link className="boton secundario" to={`/centro/agenda?paciente=${a.paciente.id}`}>
            Ver sus turnos
          </Link>
        </p>
      </section>

      <section className="tarjeta-seccion">
        <h2>Gestiones</h2>
        {a.puede.gestionar && (
          <NuevaGestion
            alertaId={a.id}
            alGuardar={async () => {
              setMensaje('Gestión registrada.');
              await cargar();
            }}
          />
        )}
        {a.gestionesDetalle.length === 0 ? (
          <p className="vacio">Todavía no se registró ninguna gestión.</p>
        ) : (
          <ul className="lista-gestiones">
            {a.gestionesDetalle.map((g) => (
              <li key={g.id}>
                <div className="gestion-encabezado">
                  <strong>{ETIQUETA_MEDIO[g.medio]}</strong>
                  <span className="sub">
                    {formatearFechaHora(g.realizadaEn)} · {g.registradaPor}
                  </span>
                </div>
                <p className="texto-libre">{g.resultado}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {cerrando && (
        <DialogoCierre
          alertaId={a.id}
          cierre={cerrando}
          alCerrar={() => setCerrando(null)}
          alCerrarAlerta={async () => {
            setCerrando(null);
            setMensaje(
              cerrando === 'BAJA_POR_ABANDONO'
                ? 'Se registró la baja por abandono y se cerraron las alertas del paciente.'
                : 'Alerta cerrada.',
            );
            await cargar();
          }}
        />
      )}
    </>
  );
}

function NuevaGestion({
  alertaId,
  alGuardar,
}: {
  alertaId: string;
  alGuardar: () => Promise<void>;
}) {
  const idResultado = useId();
  const idMedio = useId();
  const ahora = enCordoba(new Date());
  const [medio, setMedio] = useState<MedioGestion>('LLAMADO');
  const [resultado, setResultado] = useState('');
  const [fecha, setFecha] = useState(ahora.fecha);
  const [hora, setHora] = useState(ahora.hora);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setEnviando(true);
    try {
      await api('POST', `/alertas/${alertaId}/gestiones`, { medio, resultado, fecha, hora });
      setResultado('');
      await alGuardar();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo registrar la gestión'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="form-gestion" onSubmit={enviar} noValidate>
      {error && <Alerta>{error}</Alerta>}
      <div className="fila-campos">
        <div className="campo">
          <label htmlFor={idMedio}>Medio</label>
          <select
            id={idMedio}
            value={medio}
            onChange={(e) => setMedio(e.target.value as MedioGestion)}
          >
            {MEDIOS_GESTION.map((m) => (
              <option key={m} value={m}>
                {ETIQUETA_MEDIO[m]}
              </option>
            ))}
          </select>
        </div>
        <Campo
          etiqueta="Fecha"
          type="date"
          value={fecha}
          max={hoyCordoba()}
          onChange={(e) => setFecha(e.target.value)}
          error={campos.fecha}
        />
        <Campo
          etiqueta="Hora"
          type="time"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
          error={campos.hora}
        />
      </div>
      <div className="campo">
        <label htmlFor={idResultado}>Resultado</label>
        <textarea
          id={idResultado}
          value={resultado}
          onChange={(e) => setResultado(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Con quién se habló y qué se acordó"
          aria-invalid={campos.resultado ? true : undefined}
        />
        {campos.resultado && <small className="error-campo">{campos.resultado}</small>}
        <small className="ayuda">Se guarda cifrado. Solo lo ven quienes gestionan la alerta.</small>
      </div>
      <button
        type="submit"
        className="boton primario"
        disabled={enviando || resultado.trim().length < 3}
      >
        {enviando ? 'Guardando…' : 'Registrar gestión'}
      </button>
    </form>
  );
}

function DialogoCierre({
  alertaId,
  cierre,
  alCerrar,
  alCerrarAlerta,
}: {
  alertaId: string;
  cierre: Exclude<CierreAlerta, 'RETOMO_ASISTENCIA'>;
  alCerrar: () => void;
  alCerrarAlerta: () => Promise<void>;
}) {
  const idMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const baja = cierre === 'BAJA_POR_ABANDONO';

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await api('POST', `/alertas/${alertaId}/cerrar`, { cierre, motivo });
      await alCerrarAlerta();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cerrar la alerta'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo
      titulo={baja ? 'Baja por abandono' : 'Cerrar la alerta sin efecto'}
      alCerrar={alCerrar}
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">
            {baja
              ? 'La admisión del paciente pasa a BAJA, se cierran sus asignaciones y todas sus alertas abiertas. Sus turnos futuros no se cancelan solos.'
              : 'Por ejemplo, si la alerta no corresponde. Queda registrado quién la cerró y por qué.'}
          </p>
          <div className="campo">
            <label htmlFor={idMotivo}>Motivo</label>
            <textarea
              id={idMotivo}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={500}
              rows={3}
              autoFocus
            />
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button
              type="submit"
              className={baja ? 'boton peligro' : 'boton primario'}
              disabled={enviando || motivo.trim().length < 3}
            >
              {enviando ? 'Guardando…' : baja ? 'Dar de baja' : 'Cerrar alerta'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
