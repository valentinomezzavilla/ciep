import {
  ETIQUETA_RESULTADO,
  PORTALES,
  RECURSOS,
  RESULTADOS_ACOMPANAMIENTO,
  RESULTADOS_DEL_DAI,
  formatearFechaHora,
  type AcompanamientoDetalle,
  type CandidatoSuplente,
  type ResultadoAcompanamiento,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { fechaCorta, mensajeDe } from '../asignaciones/comunes';
import { EtiquetaJornada, motivoSinCobertura, tituloDia } from './comunes';

const hora = (iso: string | null) => (iso ? formatearFechaHora(iso).split(' ').pop() : '—');

/**
 * CU-D08 · CU-D09: ficha de la jornada. El DAI que la cubre registra llegada, salida, resultado y
 * novedades con botones grandes (RNF-D01); el Líder o el Administrador asignan suplente y corrigen.
 */
export function AcompanamientoFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [a, setA] = useState<AcompanamientoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<'suplente' | 'corregir' | null>(null);
  const [resultado, setResultado] = useState<ResultadoAcompanamiento | null>(null);

  const cargar = useCallback(async () => {
    try {
      setA(await api<AcompanamientoDetalle>('GET', `/dai/acompanamientos/${id}`));
      setError(null);
    } catch (err) {
      setError(
        err instanceof ErrorDeApi && err.estado === 403
          ? 'No tenés acceso a este acompañamiento.'
          : mensajeDe(err, 'No se pudo cargar el acompañamiento'),
      );
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (error && !a) return <Alerta>{error}</Alerta>;
  if (!a) return <Cargando />;

  async function accion(ruta: string, texto: string, cuerpo: object = {}) {
    setError(null);
    try {
      await api('POST', `/dai/acompanamientos/${id}/${ruta}`, cuerpo);
      setMensaje(texto);
      setResultado(null);
      setDialogo(null);
      await cargar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  const registrable = a.puedeRegistrar && a.estado !== 'CANCELADO';
  const verPaciente = puede(PORTALES.DAI, RECURSOS.DAI_PACIENTES, 'ver');

  return (
    <>
      <p>
        <Link to={`/dai/agenda?vista=dia&fecha=${a.fecha}`}>← Agenda</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {tituloDia(a.fecha)} · {a.desde} a {a.hasta} <EtiquetaJornada a={a} />
        </h1>
        <div className="acciones-inicio">
          {a.puedeSuplente && (
            <button className="boton" onClick={() => setDialogo('suplente')}>
              {a.suplente ? 'Cambiar suplente' : 'Asignar suplente'}
            </button>
          )}
          {a.puedeSuplente && a.suplente && (
            <button
              className="boton"
              onClick={() => void accion('quitar-suplente', 'Se quitó el suplente.')}
            >
              Quitar suplente
            </button>
          )}
          {a.puedeCorregir && (
            <button className="boton" onClick={() => setDialogo('corregir')}>
              {a.estado === 'REGISTRADO' ? 'Corregir' : 'Registrar como Líder'}
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {a.sinCobertura && !a.suplente && a.estado === 'PROGRAMADO' && (
        <Alerta>Sin cobertura: {motivoSinCobertura(a)}. Hace falta un suplente.</Alerta>
      )}
      {a.vencido && (
        <Alerta>
          Venció el plazo para registrarla (el {formatearFechaHora(a.plazoHasta)}). La corrigen el
          Líder o el Administrador.
        </Alerta>
      )}

      {registrable && (
        <section className="tarjeta-seccion registro-jornada">
          <h2>Registrar la jornada</h2>
          <div className="botones-grandes">
            <button
              className="boton grande"
              disabled={!!a.llegadaEn}
              onClick={() => void accion('llegada', 'Llegada registrada.')}
            >
              {a.llegadaEn ? `Llegué · ${hora(a.llegadaEn)}` : 'Llegué'}
            </button>
            <button
              className="boton grande"
              disabled={!!a.salidaEn}
              onClick={() => void accion('salida', 'Salida registrada.')}
            >
              {a.salidaEn ? `Me fui · ${hora(a.salidaEn)}` : 'Me voy'}
            </button>
          </div>
          {a.estado === 'PROGRAMADO' && (
            <>
              <p className="ayuda">¿Cómo terminó?</p>
              <div className="botones-grandes">
                {RESULTADOS_DEL_DAI.map((r) => (
                  <button
                    key={r}
                    className={r === 'REALIZADO' ? 'boton primario grande' : 'boton grande'}
                    aria-pressed={resultado === r}
                    onClick={() =>
                      r === 'REALIZADO'
                        ? void accion('resultado', 'Jornada registrada.', { resultado: r })
                        : setResultado(r)
                    }
                  >
                    {ETIQUETA_RESULTADO[r]}
                  </button>
                ))}
              </div>
              {resultado && (
                <FormMotivo
                  etiqueta={`Motivo (${ETIQUETA_RESULTADO[resultado].toLowerCase()})`}
                  alEnviar={(motivoResultado) =>
                    accion('resultado', 'Jornada registrada.', { resultado, motivoResultado })
                  }
                />
              )}
            </>
          )}
          <p className="ayuda">Podés registrarla hasta el {formatearFechaHora(a.plazoHasta)}.</p>
        </section>
      )}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Paciente</dt>
          <dd>
            {a.paciente ? (
              verPaciente ? (
                <Link to={`/dai/pacientes/${a.paciente.id}`}>{a.paciente.nombre}</Link>
              ) : (
                a.paciente.nombre
              )
            ) : (
              'Reservado'
            )}
          </dd>
          <dt>Institución</dt>
          <dd>{a.institucion.nombre}</dd>
          <dt>DAI</dt>
          <dd>
            {a.titular.nombre}
            {a.suplente && (
              <>
                {' '}
                · suplente: <strong>{a.suplente.nombre}</strong>
              </>
            )}
          </dd>
          <dt>Llegada y salida</dt>
          <dd>
            {hora(a.llegadaEn)} · {hora(a.salidaEn)}
          </dd>
          {a.estado === 'REGISTRADO' && (
            <>
              <dt>Resultado</dt>
              <dd>
                {a.resultado ? ETIQUETA_RESULTADO[a.resultado] : '—'}
                {a.motivoResultado && <> · {a.motivoResultado}</>}
              </dd>
              <dt>Registró</dt>
              <dd>
                {a.registradoPor ?? '—'}
                {a.registradoEn && <> · {formatearFechaHora(a.registradoEn)}</>}
              </dd>
            </>
          )}
          {a.motivoCancelacion && (
            <>
              <dt>Cancelada</dt>
              <dd>{a.motivoCancelacion}</dd>
            </>
          )}
          {a.paciente && (
            <>
              <dt>Asignación</dt>
              <dd>
                <Link to={`/dai/asignaciones/${a.asignacionId}`}>Ver la asignación</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      {a.paciente && (
        <section className="tarjeta-seccion">
          <h2>Novedades</h2>
          {a.novedades.length === 0 ? (
            <p className="vacio">Sin novedades.</p>
          ) : (
            <ul className="lista-novedades">
              {a.novedades.map((n) => (
                <li key={n.id}>
                  <p>{n.texto}</p>
                  <small>
                    {n.autor} · {formatearFechaHora(n.creadaEn)}
                  </small>
                </li>
              ))}
            </ul>
          )}
          {a.puedeAgregarNovedad && (
            <FormNovedad
              alEnviar={(texto) => accion('novedades', 'Novedad guardada.', { texto })}
            />
          )}
        </section>
      )}

      {a.correcciones.length > 0 && (
        <section className="tarjeta-seccion">
          <h2>Correcciones</h2>
          <ul className="lista-simple">
            {a.correcciones.map((c, i) => (
              <li key={i}>
                {c.resultadoAnterior ? ETIQUETA_RESULTADO[c.resultadoAnterior] : 'Sin registrar'} →{' '}
                {ETIQUETA_RESULTADO[c.resultadoNuevo]} <small>· {c.motivo}</small>
                <br />
                <small>
                  {c.por} · {formatearFechaHora(c.en)}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialogo === 'suplente' && (
        <DialogoSuplente
          acompanamiento={a}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => {
            setDialogo(null);
            setMensaje('Suplente asignado. Recibe un aviso en la app.');
            void cargar();
          }}
        />
      )}
      {dialogo === 'corregir' && (
        <DialogoCorregir
          acompanamiento={a}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => {
            setDialogo(null);
            setMensaje('Corrección guardada.');
            void cargar();
          }}
        />
      )}
    </>
  );
}

function FormMotivo({
  etiqueta,
  alEnviar,
}: {
  etiqueta: string;
  alEnviar: (motivo: string) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState('');
  return (
    <form
      className="form-en-linea"
      onSubmit={(e) => {
        e.preventDefault();
        void alEnviar(motivo);
      }}
    >
      <Campo
        etiqueta={etiqueta}
        value={motivo}
        maxLength={300}
        onChange={(e) => setMotivo(e.target.value)}
        ayuda="Breve. El detalle va en las novedades."
      />
      <button type="submit" className="boton primario" disabled={motivo.trim().length < 3}>
        Guardar
      </button>
    </form>
  );
}

/** RF-D36: novedad breve; queda cifrada y no se edita (una corrección es otra novedad). */
function FormNovedad({ alEnviar }: { alEnviar: (texto: string) => Promise<void> }) {
  const [texto, setTexto] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void alEnviar(texto).then(() => setTexto(''));
      }}
    >
      <div className="campo">
        <label htmlFor="novedad">Nueva novedad</label>
        <textarea
          id="novedad"
          rows={3}
          maxLength={1000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <small className="ayuda">No se puede editar después: para corregir, agregá otra.</small>
      </div>
      <button type="submit" className="boton primario" disabled={texto.trim().length < 2}>
        Agregar novedad
      </button>
    </form>
  );
}

/** CU-D09: el suplente cubre solo esta jornada. */
function DialogoSuplente({
  acompanamiento,
  alCerrar,
  alGuardado,
}: {
  acompanamiento: AcompanamientoDetalle;
  alCerrar: () => void;
  alGuardado: () => void;
}) {
  const [dais, setDais] = useState<CandidatoSuplente[] | null>(null);
  const [elegido, setElegido] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<CandidatoSuplente[]>('GET', `/dai/acompanamientos/${acompanamiento.id}/suplentes`)
      .then(setDais)
      .catch((err) => setError(mensajeDe(err, 'No se pudieron cargar los DAI libres')));
  }, [acompanamiento.id]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api('POST', `/dai/acompanamientos/${acompanamiento.id}/suplente`, {
        profesionalId: elegido,
      });
      alGuardado();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo asignar'));
    }
  }

  return (
    <Dialogo titulo="Asignar suplente" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">
            {fechaCorta(acompanamiento.fecha)} de {acompanamiento.desde} a {acompanamiento.hasta}.
            Se listan los DAI que podés asignar y que están libres: sin licencia, turnos ni otro
            acompañamiento a esa hora.
          </p>
          {!dais ? (
            <Cargando />
          ) : dais.length === 0 ? (
            <Alerta tipo="info">No hay DAI libres a esa hora entre los que podés asignar.</Alerta>
          ) : (
            <div className="campo">
              <label htmlFor="suplente">DAI suplente</label>
              <select id="suplente" value={elegido} onChange={(e) => setElegido(e.target.value)}>
                <option value="">Elegí un DAI</option>
                {dais.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                    {d.documentacionVencida ? ' (documentación vencida)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={!elegido}>
              Asignar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

/** RN-D09: el Líder o el Administrador registran o corrigen, con motivo. Queda el historial. */
function DialogoCorregir({
  acompanamiento,
  alCerrar,
  alGuardado,
}: {
  acompanamiento: AcompanamientoDetalle;
  alCerrar: () => void;
  alGuardado: () => void;
}) {
  const [resultado, setResultado] = useState<ResultadoAcompanamiento>(
    acompanamiento.resultado ?? 'REALIZADO',
  );
  const [motivoResultado, setMotivoResultado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('POST', `/dai/acompanamientos/${acompanamiento.id}/corregir`, {
        resultado,
        motivoResultado: resultado === 'REALIZADO' ? null : motivoResultado,
        motivo,
      });
      alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo titulo="Registrar o corregir la jornada" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor="resultado">Resultado</label>
            <select
              id="resultado"
              value={resultado}
              onChange={(e) => setResultado(e.target.value as ResultadoAcompanamiento)}
            >
              {RESULTADOS_ACOMPANAMIENTO.map((r) => (
                <option key={r} value={r}>
                  {ETIQUETA_RESULTADO[r]}
                </option>
              ))}
            </select>
          </div>
          {resultado !== 'REALIZADO' && (
            <Campo
              etiqueta="Motivo del resultado"
              value={motivoResultado}
              maxLength={300}
              onChange={(e) => setMotivoResultado(e.target.value)}
              error={campos.motivoResultado}
            />
          )}
          <Campo
            etiqueta="Por qué se corrige"
            value={motivo}
            maxLength={300}
            onChange={(e) => setMotivo(e.target.value)}
            error={campos.motivo}
            ayuda="Queda en el historial de la jornada."
          />
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario">
              Guardar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
