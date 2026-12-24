import {
  PORTALES,
  RECURSOS,
  hoyCordoba,
  sumarDias,
  type AsignacionDetalle,
  type Franja,
  type FranjaCronograma,
  type Sugerencia,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { EtiquetaAsignacion } from './AsignacionesPage';
import {
  BloqueAdvertencias,
  EditorFranjas,
  EtiquetasAdvertencia,
  errorDeFranjas,
  fechaCorta,
  horas,
  mensajeDe,
  textoFranja,
  useAdvertencias,
} from './comunes';

const aFranja = (c: FranjaCronograma): Franja => ({
  diaSemana: c.diaSemana,
  desde: c.desde,
  hasta: c.hasta,
});

/** Ficha de la asignación: tramos, cronograma y acciones (RF-D22 a RF-D25, RF-D27, RF-D30). */
export function AsignacionFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [a, setA] = useState<AsignacionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<'reemplazar' | 'cerrar' | 'cronograma' | null>(null);

  const cargar = useCallback(async () => {
    try {
      setA(await api<AsignacionDetalle>('GET', `/dai/asignaciones/${id}`));
      setError(null);
    } catch (err) {
      // RN-D10 · RN-D14: el DAI ve la asignación solo mientras su tramo está vigente.
      setError(
        err instanceof ErrorDeApi && err.estado === 403
          ? 'No tenés acceso a esta asignación. Si sos su DAI, tu tramo todavía no empezó o ya terminó.'
          : mensajeDe(err, 'No se pudo cargar la asignación'),
      );
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (error && !a) return <Alerta>{error}</Alerta>;
  if (!a) return <Cargando />;

  const listo = (texto: string) => {
    setDialogo(null);
    setMensaje(texto);
    void cargar();
  };
  const hoy = hoyCordoba();

  return (
    <>
      <p>
        <Link to="/dai/asignaciones">← Asignaciones</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {a.paciente.apellido}, {a.paciente.nombre} <EtiquetaAsignacion estado={a.estado} />
        </h1>
        <div className="acciones-inicio">
          {puede(PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'ver') && (
            <Link className="boton" to={`/dai/agenda?vista=mes&paciente=${a.paciente.id}`}>
              Ver jornadas
            </Link>
          )}
          {a.puedeEditar && (
            <button className="boton" onClick={() => setDialogo('reemplazar')}>
              {a.estado === 'SIN_COBERTURA' ? 'Asignar DAI' : 'Reemplazar DAI'}
            </button>
          )}
          {a.puedeCambiarCronograma && (
            <button className="boton" onClick={() => setDialogo('cronograma')}>
              Cambiar cronograma
            </button>
          )}
          {a.puedeCerrar && (
            <button className="boton" onClick={() => setDialogo('cerrar')}>
              Cerrar asignación
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {a.estado === 'SIN_COBERTURA' && (
        <Alerta>Sin DAI: figura en "sin cubrir" hasta que se asigne uno.</Alerta>
      )}
      {a.motivoCierre && <Alerta tipo="ok">Cerrada: {a.motivoCierre}</Alerta>}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Institución</dt>
          <dd>
            <Link to={`/dai/instituciones/${a.institucion.id}`}>{a.institucion.nombre}</Link>
          </dd>
          <dt>DAI</dt>
          <dd>
            {a.profesional ? (
              <Link to={`/dai/directorio/${a.profesional.id}`}>
                {a.profesional.apellido}, {a.profesional.nombre}
              </Link>
            ) : (
              '—'
            )}
          </dd>
          <dt>Período</dt>
          <dd>
            Desde el {fechaCorta(a.desde)}
            {a.hasta ? ` hasta el ${fechaCorta(a.hasta)}` : ''}
          </dd>
          <dt>Horas por semana</dt>
          <dd>{horas(a.minutosSemana)}</dd>
          {puede(PORTALES.DAI, RECURSOS.DAI_SOLICITUDES, 'ver') && (
            <>
              <dt>Solicitud</dt>
              <dd>
                <Link to={`/dai/solicitudes/${a.solicitudId}`}>Ver el pedido</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      <section className="tarjeta-seccion">
        <h2>Cronograma</h2>
        {a.cronograma.length === 0 ? (
          <p className="vacio">Sin franjas vigentes.</p>
        ) : (
          <ul className="lista-simple">
            {a.cronograma.map((c) => (
              <li key={c.id}>
                {textoFranja(c)}{' '}
                <small>
                  {c.vigenteDesde > hoy ? `desde el ${fechaCorta(c.vigenteDesde)}` : ''}
                  {c.vigenteHasta ? ` hasta el ${fechaCorta(c.vigenteHasta)}` : ''}
                </small>
              </li>
            ))}
          </ul>
        )}
        {a.cronogramaAnterior.length > 0 && (
          <details>
            <summary>Cronogramas anteriores</summary>
            <ul className="lista-simple">
              {a.cronogramaAnterior.map((c) => (
                <li key={c.id}>
                  {textoFranja(c)}{' '}
                  <small>
                    del {fechaCorta(c.vigenteDesde)} al {fechaCorta(c.vigenteHasta)}
                  </small>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="tarjeta-seccion">
        <h2>Historial de DAI</h2>
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>DAI</th>
                <th>Desde</th>
                <th>Hasta</th>
                <th>Motivo</th>
                <th>Advertencias</th>
              </tr>
            </thead>
            <tbody>
              {a.tramos.map((t) => (
                <tr key={t.id}>
                  <td>
                    {t.profesional.apellido}, {t.profesional.nombre}
                  </td>
                  <td>{fechaCorta(t.desde)}</td>
                  <td>{t.hasta ? fechaCorta(t.hasta) : 'actual'}</td>
                  <td>
                    {t.motivoInicio}
                    {t.motivoFin && (
                      <>
                        <br />
                        <small>Fin: {t.motivoFin}</small>
                      </>
                    )}
                  </td>
                  <td>
                    {t.advertencias.length ? (
                      <>
                        <EtiquetasAdvertencia codigos={t.advertencias} />
                        {t.justificacion && (
                          <>
                            <br />
                            <small>Justificación: {t.justificacion}</small>
                          </>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {dialogo === 'reemplazar' && (
        <DialogoReemplazar
          asignacion={a}
          alCerrar={() => setDialogo(null)}
          alGuardado={(conDai) =>
            listo(conDai ? 'DAI cambiado. Los dos reciben un aviso.' : 'Quedó sin cobertura.')
          }
        />
      )}
      {dialogo === 'cronograma' && (
        <DialogoCronograma
          asignacion={a}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Cronograma actualizado.')}
        />
      )}
      {dialogo === 'cerrar' && (
        <DialogoCerrar
          asignacion={a}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Asignación cerrada.')}
        />
      )}
    </>
  );
}

/** RF-D24 · RN-D10: el DAI actual termina el día anterior al traspaso; sin nuevo DAI, sin cobertura. */
function DialogoReemplazar({
  asignacion,
  alCerrar,
  alGuardado,
}: {
  asignacion: AsignacionDetalle;
  alCerrar: () => void;
  alGuardado: (conDai: boolean) => void;
}) {
  const actual = asignacion.tramos.find((t) => t.hasta === null);
  // El traspaso es posterior al inicio del tramo actual o al fin del último tramo, y no antes de hoy.
  const limite = actual
    ? actual.desde
    : asignacion.tramos.reduce((m, t) => (t.hasta && t.hasta > m ? t.hasta : m), '');
  const minimo = limite && limite >= hoyCordoba() ? sumarDias(limite, 1) : hoyCordoba();
  const franjas = asignacion.cronograma.map(aFranja);
  const [opciones, setOpciones] = useState<Sugerencia[] | null>(null);
  const [profesionalId, setProfesionalId] = useState('');
  const [fecha, setFecha] = useState(minimo);
  const [motivo, setMotivo] = useState('');
  const [justificacion, setJustificacion] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const advertencias = useAdvertencias({
    profesionalId: profesionalId || null,
    desde: fecha,
    franjas,
    asignacionId: asignacion.id,
  });

  useEffect(() => {
    const q = encodeURIComponent(JSON.stringify(franjas));
    api<Sugerencia[]>(
      'GET',
      `/dai/solicitudes/${asignacion.solicitudId}/sugerencias${franjas.length ? `?franjas=${q}` : ''}`,
    ).then(
      (l) => setOpciones(l.filter((s) => s.profesional.id !== actual?.profesional.id)),
      () => setOpciones([]),
    );
    // Se calcula una vez al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('POST', `/dai/asignaciones/${asignacion.id}/reemplazar`, {
        profesionalId: profesionalId || null,
        fecha,
        motivo,
        justificacion,
      });
      alGuardado(!!profesionalId);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo
      titulo={asignacion.estado === 'SIN_COBERTURA' ? 'Asignar DAI' : 'Reemplazar DAI'}
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor="reemp-dai">Nuevo DAI</label>
            <select
              id="reemp-dai"
              value={profesionalId}
              onChange={(e) => setProfesionalId(e.target.value)}
            >
              {asignacion.estado === 'SIN_COBERTURA' ? (
                <option value="">Elegí un DAI</option>
              ) : (
                <option value="">Sin reemplazo (queda sin cobertura)</option>
              )}
              {(opciones ?? []).map((s) => (
                <option key={s.profesional.id} value={s.profesional.id}>
                  {s.profesional.apellido}, {s.profesional.nombre}
                  {s.cubreTodas ? ' · cubre el cronograma' : ''}
                  {s.zonaCoincide ? ' · su zona' : ''}
                </option>
              ))}
            </select>
            <small className="ayuda">Ordenados como las sugerencias de la solicitud.</small>
            {campos.profesionalId && <small className="error-campo">{campos.profesionalId}</small>}
          </div>
          <Campo
            etiqueta="Desde (primer día del cambio)"
            type="date"
            min={minimo}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            error={campos.fecha}
          />
          {actual && (
            <p className="ayuda">
              {actual.profesional.apellido}, {actual.profesional.nombre} acompaña hasta el{' '}
              {fechaCorta(sumarDias(fecha, -1))} y desde el {fechaCorta(fecha)} deja de ver al
              paciente.
            </p>
          )}
          <Campo
            etiqueta="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            error={campos.motivo}
          />
          {profesionalId && (
            <BloqueAdvertencias
              advertencias={advertencias}
              justificacion={justificacion}
              alCambiar={setJustificacion}
              error={campos.justificacion}
            />
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario">
              Confirmar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

/** RF-D30: el cambio rige desde una fecha; lo anterior queda como historial. */
function DialogoCronograma({
  asignacion,
  alCerrar,
  alGuardado,
}: {
  asignacion: AsignacionDetalle;
  alCerrar: () => void;
  alGuardado: () => void;
}) {
  const hoy = hoyCordoba();
  const minimo = asignacion.desde > hoy ? asignacion.desde : hoy;
  const vigentes = asignacion.cronograma.filter((c) => c.vigenteHasta === null).map(aFranja);
  const [franjas, setFranjas] = useState<Franja[]>(vigentes);
  const [desde, setDesde] = useState(minimo);
  const [justificacion, setJustificacion] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const advertencias = useAdvertencias({
    profesionalId: asignacion.profesional?.id ?? null,
    desde,
    franjas,
    asignacionId: asignacion.id,
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('PUT', `/dai/asignaciones/${asignacion.id}/cronograma`, {
        franjas,
        desde,
        justificacion,
      });
      alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo titulo="Cambiar cronograma" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Rige desde"
            type="date"
            min={minimo}
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            error={campos.desde}
          />
          <EditorFranjas franjas={franjas} alCambiar={setFranjas} error={errorDeFranjas(campos)} />
          <BloqueAdvertencias
            advertencias={advertencias}
            justificacion={justificacion}
            alCambiar={setJustificacion}
            error={campos.justificacion}
          />
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario">
              Guardar cronograma
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

/** RF-D25 · RN-D11: se cierra con fecha y motivo; no se borra. */
function DialogoCerrar({
  asignacion,
  alCerrar,
  alGuardado,
}: {
  asignacion: AsignacionDetalle;
  alCerrar: () => void;
  alGuardado: () => void;
}) {
  const [fecha, setFecha] = useState(hoyCordoba());
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('POST', `/dai/asignaciones/${asignacion.id}/cerrar`, { fecha, motivo });
      alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo cerrar'));
    }
  }

  return (
    <Dialogo titulo="Cerrar asignación" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">
            La asignación no se borra: queda cerrada con su historial. Desde el día siguiente el DAI
            deja de ver al paciente.
          </p>
          <Campo
            etiqueta="Último día"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            error={campos.fecha}
          />
          <Campo
            etiqueta="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            error={campos.motivo}
          />
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Volver
            </button>
            <button type="submit" className="boton primario">
              Cerrar asignación
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
