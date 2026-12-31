import {
  ETIQUETA_MODALIDAD,
  formatearFechaHora,
  hoyCordoba,
  PORTALES,
  RECURSOS,
  type AlcanceSerie,
  type ConflictoAgenda,
  type HorarioLibre,
  type Modalidad,
  type ResultadoAsistencia,
  type TurnoDetalle,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo, DialogoConfirmar } from '../../../shared/ui/Dialogo';
import {
  EstadoTurnoChip,
  fechaCorta,
  lugarDe,
  nombrePersona,
  textoAsistencia,
  textoDia,
} from './comun';
import {
  BuscadorPacientes,
  Conflictos,
  HorariosLibres,
  useParametrosAgenda,
  useProfesionalesDeAgenda,
  type Sugerencia,
} from './NuevoTurno';

type Modo = 'ver' | 'editar' | 'reprogramar' | 'cancelar' | 'finalizar';

/** Detalle de un turno con sus acciones: editar, reprogramar, cancelar, participantes y check-in. */
export function DialogoDetalleTurno({
  turnoId,
  alCerrar,
  alCambiar,
}: {
  turnoId: string;
  alCerrar: () => void;
  alCambiar: (mensaje: string) => void;
}) {
  const { puede } = useAuth();
  const [id, setId] = useState(turnoId);
  const [t, setT] = useState<TurnoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>('ver');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setT(await api<TurnoDetalle>('GET', `/turnos/${id}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar el turno');
    }
  }, [id]);
  useEffect(() => {
    const x = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(x);
  }, [cargar]);

  async function accion(ruta: string, cuerpo: object, mensaje: string) {
    setOcupado(true);
    setError(null);
    try {
      await api('POST', `/turnos/${id}/${ruta}`, cuerpo);
      await cargar();
      setModo('ver');
      alCambiar(mensaje);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    } finally {
      setOcupado(false);
    }
  }

  const agenda = (a: 'crear' | 'editar' | 'archivar') => puede(PORTALES.CENTRO, RECURSOS.AGENDA, a);
  const asistencia = (a: 'crear' | 'editar') => puede(PORTALES.CENTRO, RECURSOS.ASISTENCIA, a);
  const noEmpezo = t && ['PROGRAMADO', 'EN_ESPERA'].includes(t.estado);
  const esHoy = t?.fecha === hoyCordoba();
  const individual = t && !t.tipo.grupal;

  return (
    <Dialogo titulo="Turno" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <>
          {!t && !error && <Cargando />}
          {error && <Alerta>{error}</Alerta>}
          {t && (
            <>
              <div className="encabezado-turno">
                <p>
                  <strong>
                    {textoDia(t.fecha)}, {t.hora} a {t.horaFin}
                  </strong>
                  <br />
                  {t.tipo.nombre} · {nombrePersona(t.profesional)}
                </p>
                <EstadoTurnoChip estado={t.estado} />
              </div>
              <dl className="datos">
                <dt>Modalidad</dt>
                <dd>{ETIQUETA_MODALIDAD[t.modalidad]}</dd>
                <dt>Lugar</dt>
                <dd>{lugarDe(t)}</dd>
                {t.modalidad === 'VIRTUAL' && (
                  <>
                    <dt>Enlace</dt>
                    <dd>
                      {t.enlace ? (
                        <a href={t.enlace} target="_blank" rel="noreferrer noopener">
                          Abrir videollamada
                        </a>
                      ) : (
                        'Sin cargar'
                      )}
                    </dd>
                  </>
                )}
                {t.especialidad && (
                  <>
                    <dt>Especialidad</dt>
                    <dd>{t.especialidad.nombre}</dd>
                  </>
                )}
                {t.serie && (
                  <>
                    <dt>Serie</dt>
                    <dd>
                      Cada{' '}
                      {t.serie.frecuenciaSemanas === 1
                        ? 'semana'
                        : `${t.serie.frecuenciaSemanas} semanas`}{' '}
                      hasta el {fechaCorta(t.serie.fechaFin)}
                    </dd>
                  </>
                )}
                {t.observaciones && (
                  <>
                    <dt>Observaciones</dt>
                    <dd>{t.observaciones}</dd>
                  </>
                )}
                {t.motivoCambio && (
                  <>
                    <dt>{t.estado === 'CANCELADO' ? 'Cancelado' : 'Reprogramado'}</dt>
                    <dd>
                      {t.motivoCambio}
                      {t.origenCancelacion &&
                        ` (${t.origenCancelacion === 'CENTRO' ? 'por el centro' : 'por el paciente'})`}
                      {t.cambioEn && ` · ${formatearFechaHora(t.cambioEn)}`}
                    </dd>
                  </>
                )}
                {(t.reprogramadoDesde || t.reprogramadoA) && (
                  <>
                    <dt>Historial</dt>
                    <dd>
                      {t.reprogramadoDesde && (
                        <button className="enlace" onClick={() => setId(t.reprogramadoDesde!)}>
                          Ver turno original
                        </button>
                      )}
                      {t.reprogramadoA && (
                        <button className="enlace" onClick={() => setId(t.reprogramadoA!)}>
                          Ver turno nuevo
                        </button>
                      )}
                    </dd>
                  </>
                )}
                {t.profesionalAtendio && t.profesionalAtendio.id !== t.profesional.id && (
                  <>
                    <dt>Atendió</dt>
                    <dd>{nombrePersona(t.profesionalAtendio)}</dd>
                  </>
                )}
                {t.admisionId && (
                  <>
                    <dt>Admisión</dt>
                    <dd>
                      <Link to={`/centro/admisiones/${t.admisionId}`}>Ver admisión</Link>
                    </dd>
                  </>
                )}
              </dl>

              <h3 className="subtitulo">{t.tipo.grupal ? 'Participantes' : 'Paciente'}</h3>
              <Participantes
                t={t}
                ocupado={ocupado}
                puedeEditar={agenda('editar') && !!noEmpezo}
                puedeCheckIn={
                  asistencia('crear') &&
                  esHoy &&
                  ['PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION'].includes(t.estado)
                }
                alAccion={accion}
              />

              {t.habilitaEvolutiva &&
                puede(PORTALES.CENTRO, RECURSOS.HISTORIAL_CLINICO, 'crear') && (
                  <div className="evolutivas-turno">
                    <h3 className="subtitulo">Evolutiva (RF-30)</h3>
                    <p className="ayuda">
                      Turno realizado: la evolutiva la carga quien atendió, para cada paciente
                      presente.
                    </p>
                    <ul className="lista-simple">
                      {t.participantes
                        .filter((p) => p.activo && p.asistencia === 'PRESENTE')
                        .map((p) => (
                          <li key={p.pacienteId}>
                            <span>{nombrePersona(p)}</span>
                            <Link
                              className="boton"
                              to={`/centro/pacientes/${p.pacienteId}/historial?turno=${t.id}`}
                            >
                              Cargar evolutiva
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

              {modo === 'editar' && (
                <FormEditar
                  t={t}
                  alCancelar={() => setModo('ver')}
                  alGuardado={async (m) => {
                    setModo('ver');
                    await cargar();
                    alCambiar(m);
                  }}
                />
              )}
              {modo === 'reprogramar' && (
                <FormReprogramar
                  t={t}
                  alCancelar={() => setModo('ver')}
                  alGuardado={(m, nuevo) => {
                    setModo('ver');
                    setId(nuevo);
                    alCambiar(m);
                  }}
                />
              )}
              {modo === 'cancelar' && (
                <FormCancelar
                  t={t}
                  ocupado={ocupado}
                  alCancelar={() => setModo('ver')}
                  alConfirmar={(c) =>
                    void accion(
                      'cancelar',
                      c,
                      c.alcance === 'SIGUIENTES' ? 'Turnos cancelados.' : 'Turno cancelado.',
                    )
                  }
                />
              )}
              {modo === 'finalizar' && (
                <FormFinalizar
                  t={t}
                  ocupado={ocupado}
                  alCancelar={() => setModo('ver')}
                  alConfirmar={(c) => void accion('finalizar', c, 'Turno finalizado.')}
                />
              )}

              {modo === 'ver' && (
                <div className="botones-dialogo botones-turno">
                  {asistencia('editar') &&
                    esHoy &&
                    (t.estado === 'EN_ESPERA' ||
                      (t.estado === 'PROGRAMADO' && t.modalidad === 'VIRTUAL')) && (
                      <button
                        className="boton primario"
                        disabled={ocupado}
                        onClick={() => void accion('iniciar', {}, 'Atención iniciada.')}
                      >
                        Iniciar atención
                      </button>
                    )}
                  {asistencia('editar') && t.estado === 'EN_ATENCION' && (
                    <button
                      className="boton primario"
                      disabled={ocupado}
                      onClick={() => setModo('finalizar')}
                    >
                      Finalizar
                    </button>
                  )}
                  {asistencia('editar') && noEmpezo && t.fecha < hoyCordoba() && (
                    <button
                      className="boton primario"
                      disabled={ocupado}
                      onClick={() => setModo('finalizar')}
                      title="El turno quedó sin cerrar: registrá que el paciente asistió"
                    >
                      {individual ? 'Registrar que asistió' : 'Registrar asistencia'}
                    </button>
                  )}
                  {asistencia('editar') && individual && noEmpezo && t.fecha <= hoyCordoba() && (
                    <>
                      <button
                        className="boton secundario"
                        disabled={ocupado}
                        onClick={() =>
                          void accion(
                            'ausente',
                            { conAviso: true },
                            'Ausencia con aviso registrada.',
                          )
                        }
                      >
                        Ausente con aviso
                      </button>
                      <button
                        className="boton secundario"
                        disabled={ocupado}
                        onClick={() =>
                          void accion(
                            'ausente',
                            { conAviso: false },
                            'Ausencia sin aviso registrada.',
                          )
                        }
                      >
                        Ausente sin aviso
                      </button>
                    </>
                  )}
                  {agenda('editar') && noEmpezo && (
                    <button className="boton secundario" onClick={() => setModo('editar')}>
                      Editar
                    </button>
                  )}
                  {agenda('editar') && t.estado === 'PROGRAMADO' && (
                    <button className="boton secundario" onClick={() => setModo('reprogramar')}>
                      Reprogramar
                    </button>
                  )}
                  {agenda('archivar') && noEmpezo && (
                    <button className="boton peligro" onClick={() => setModo('cancelar')}>
                      Cancelar turno
                    </button>
                  )}
                  <button className="boton secundario" onClick={cerrar}>
                    Cerrar
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </Dialogo>
  );
}

function Participantes({
  t,
  ocupado,
  puedeEditar,
  puedeCheckIn,
  alAccion,
}: {
  t: TurnoDetalle;
  ocupado: boolean;
  puedeEditar: boolean;
  puedeCheckIn: boolean;
  alAccion: (ruta: string, cuerpo: object, mensaje: string) => Promise<void>;
}) {
  const { puede } = useAuth();
  const [agregando, setAgregando] = useState(false);
  const [quitando, setQuitando] = useState<TurnoDetalle['participantes'][number] | null>(null);
  const verPacientes = puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'ver');
  const activos = t.participantes.filter((p) => p.activo);
  return (
    <>
      <ul className="lista-simple">
        {activos.map((p) => (
          <li key={p.pacienteId}>
            <span>
              {verPacientes ? (
                <Link to={`/centro/pacientes/${p.pacienteId}`}>{nombrePersona(p)}</Link>
              ) : (
                nombrePersona(p)
              )}
              <small className="sub">
                {[textoAsistencia(p), p.cobertura]
                  .filter(Boolean)
                  .map((t) => ` · ${t}`)
                  .join('')}
              </small>
            </span>
            <span className="acciones-fila">
              {puedeCheckIn && !p.llegadaEn && !p.asistencia && (
                <button
                  className="enlace"
                  disabled={ocupado}
                  onClick={() =>
                    void alAccion(
                      'llegada',
                      { pacienteId: p.pacienteId },
                      `Llegada de ${p.nombre} registrada.`,
                    )
                  }
                >
                  Llegó
                </button>
              )}
              {puedeEditar && t.tipo.grupal && (
                <button
                  className="enlace peligro"
                  disabled={ocupado}
                  onClick={() => setQuitando(p)}
                >
                  Quitar
                </button>
              )}
            </span>
          </li>
        ))}
        {!activos.length && <li className="sub">Sin participantes.</li>}
      </ul>
      {quitando && (
        <DialogoConfirmar
          titulo={`Quitar a ${quitando.nombre} del turno`}
          boton="Quitar"
          pideMotivo
          alConfirmar={(motivo) =>
            void alAccion(
              `participantes/${quitando.pacienteId}/quitar`,
              { motivo },
              'Participante quitado.',
            )
          }
          alCerrar={() => setQuitando(null)}
        />
      )}
      {puedeEditar &&
        t.tipo.grupal &&
        (agregando ? (
          <BuscadorPacientes
            excluir={activos.map((p) => p.pacienteId)}
            alElegir={(p) => {
              setAgregando(false);
              void alAccion('participantes', { pacienteId: p.id }, `${p.nombre} se sumó al turno.`);
            }}
          />
        ) : (
          <button className="enlace" onClick={() => setAgregando(true)}>
            Agregar participante
          </button>
        ))}
    </>
  );
}

function AlcanceSerieCampo({
  t,
  valor,
  alCambiar,
}: {
  t: TurnoDetalle;
  valor: AlcanceSerie;
  alCambiar: (a: AlcanceSerie) => void;
}) {
  if (!t.serie) return null;
  return (
    <div className="campo">
      <span className="etiqueta-campo">Aplicar a (RN-06)</span>
      <div className="opciones-en-linea">
        <label className="casilla">
          <input type="radio" checked={valor === 'ESTE'} onChange={() => alCambiar('ESTE')} />
          Solo este turno
        </label>
        <label className="casilla">
          <input
            type="radio"
            checked={valor === 'SIGUIENTES'}
            onChange={() => alCambiar('SIGUIENTES')}
          />
          Este y los siguientes de la serie
        </label>
      </div>
    </div>
  );
}

function SelectorConsultorio({
  valor,
  alCambiar,
  libres,
}: {
  valor: string;
  alCambiar: (id: string) => void;
  libres?: HorarioLibre['consultorios'];
}) {
  const { parametros } = useParametrosAgenda();
  const opciones =
    libres && libres.length
      ? libres
      : (parametros?.lugares ?? []).flatMap((l) =>
          l.consultorios.map((c) => ({ id: c.id, nombre: c.nombre, lugar: l.nombre })),
        );
  return (
    <div className="campo">
      <label htmlFor="sel-consultorio">Consultorio o sala</label>
      <select id="sel-consultorio" value={valor} onChange={(e) => alCambiar(e.target.value)}>
        <option value="">Elegí dónde</option>
        {opciones.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre} · {c.lugar}
          </option>
        ))}
      </select>
    </div>
  );
}

function FormEditar({
  t,
  alCancelar,
  alGuardado,
}: {
  t: TurnoDetalle;
  alCancelar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}) {
  const [modalidad, setModalidad] = useState<Modalidad>(t.modalidad);
  const [consultorioId, setConsultorioId] = useState(t.consultorio?.id ?? '');
  const [enlace, setEnlace] = useState(t.enlace ?? '');
  const [observaciones, setObservaciones] = useState(t.observaciones ?? '');
  const [alcance, setAlcance] = useState<AlcanceSerie>('ESTE');
  const [error, setError] = useState<string | null>(null);
  const [conflictos, setConflictos] = useState<ConflictoAgenda[] | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setConflictos(null);
    try {
      const r = await api<{ cantidad: number }>('PATCH', `/turnos/${t.id}`, {
        alcance,
        modalidad,
        consultorioId: modalidad === 'PRESENCIAL' ? consultorioId || null : null,
        enlace: modalidad === 'VIRTUAL' ? enlace.trim() || null : null,
        observaciones: observaciones.trim() || null,
      });
      await alGuardado(
        r.cantidad > 1 ? `Se actualizaron ${r.cantidad} turnos.` : 'Turno actualizado.',
      );
    } catch (err) {
      if (err instanceof ErrorDeApi && err.codigo === 'AGENDA_CONFLICTO')
        setConflictos((err.extra as { conflictos: ConflictoAgenda[] }).conflictos);
      else setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    }
  }

  return (
    <form className="tarjeta-seccion" onSubmit={(e) => void guardar(e)}>
      <h3 className="subtitulo">Editar turno</h3>
      <div className="opciones-en-linea">
        {(['PRESENCIAL', 'VIRTUAL'] as const).map((m) => (
          <label key={m} className="casilla">
            <input type="radio" checked={modalidad === m} onChange={() => setModalidad(m)} />
            {m === 'PRESENCIAL' ? 'Presencial' : 'Virtual (Meet)'}
          </label>
        ))}
      </div>
      {modalidad === 'PRESENCIAL' ? (
        <SelectorConsultorio valor={consultorioId} alCambiar={setConsultorioId} />
      ) : (
        <Campo
          etiqueta="Enlace de la videollamada"
          type="url"
          placeholder="https://meet.google.com/…"
          value={enlace}
          onChange={(e) => setEnlace(e.target.value)}
        />
      )}
      <Campo
        etiqueta="Observaciones administrativas"
        value={observaciones}
        maxLength={300}
        onChange={(e) => setObservaciones(e.target.value)}
      />
      <AlcanceSerieCampo t={t} valor={alcance} alCambiar={setAlcance} />
      {conflictos && <Conflictos conflictos={conflictos} sugerencia={null} />}
      {error && <Alerta>{error}</Alerta>}
      <div className="botones-dialogo">
        <button type="button" className="boton secundario" onClick={alCancelar}>
          Volver
        </button>
        <button className="boton primario">Guardar cambios</button>
      </div>
    </form>
  );
}

function FormReprogramar({
  t,
  alCancelar,
  alGuardado,
}: {
  t: TurnoDetalle;
  alCancelar: () => void;
  alGuardado: (mensaje: string, nuevoId: string) => void;
}) {
  const profesionales = useProfesionalesDeAgenda();
  const [profesionalId, setProfesionalId] = useState(t.profesional.id);
  const [fecha, setFecha] = useState(t.fecha);
  const [hora, setHora] = useState('');
  const [libres, setLibres] = useState<HorarioLibre['consultorios']>([]);
  const [consultorioId, setConsultorioId] = useState(t.consultorio?.id ?? '');
  const [motivo, setMotivo] = useState('');
  const [alcance, setAlcance] = useState<AlcanceSerie>('ESTE');
  const [error, setError] = useState<string | null>(null);
  const [conflicto, setConflicto] = useState<{
    conflictos: ConflictoAgenda[];
    sugerencia: Sugerencia | null;
  } | null>(null);
  const duracion = Math.round((Date.parse(t.fin) - Date.parse(t.inicio)) / 60_000);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setConflicto(null);
    try {
      const r = await api<{ ids: string[] }>('POST', `/turnos/${t.id}/reprogramar`, {
        alcance,
        fecha,
        hora,
        motivo: motivo.trim(),
        ...(profesionalId !== t.profesional.id && { profesionalId }),
        ...(t.modalidad === 'PRESENCIAL' &&
          consultorioId !== t.consultorio?.id && { consultorioId }),
      });
      alGuardado(
        r.ids.length > 1 ? `Se reprogramaron ${r.ids.length} turnos.` : 'Turno reprogramado.',
        r.ids[0]!,
      );
    } catch (err) {
      if (err instanceof ErrorDeApi && err.codigo === 'AGENDA_CONFLICTO')
        setConflicto(err.extra as { conflictos: ConflictoAgenda[]; sugerencia: Sugerencia | null });
      else setError(err instanceof ErrorDeApi ? err.message : 'No se pudo reprogramar');
    }
  }

  return (
    <form className="tarjeta-seccion" onSubmit={(e) => void guardar(e)}>
      <h3 className="subtitulo">Reprogramar (el turno original se conserva)</h3>
      <div className="dos-columnas">
        <div className="campo">
          <label htmlFor="rp-prof">Profesional</label>
          <select
            id="rp-prof"
            value={profesionalId}
            onChange={(e) => {
              setProfesionalId(e.target.value);
              setHora('');
            }}
          >
            {profesionales.map((p) => (
              <option key={p.id} value={p.id}>
                {nombrePersona(p)}
              </option>
            ))}
          </select>
        </div>
        <Campo
          etiqueta="Nueva fecha"
          type="date"
          min={hoyCordoba()}
          value={fecha}
          onChange={(e) => {
            setFecha(e.target.value);
            setHora('');
          }}
        />
      </div>
      <HorariosLibres
        profesionalId={profesionalId}
        fecha={fecha}
        duracionMinutos={duracion}
        modalidad={t.modalidad}
        pacienteIds={t.participantes.filter((p) => p.activo).map((p) => p.pacienteId)}
        excluirTurnoId={t.id}
        hora={hora}
        alElegir={(h) => {
          setHora(h.hora);
          setLibres(h.consultorios);
          if (!h.consultorios.some((c) => c.id === consultorioId))
            setConsultorioId(h.consultorios[0]?.id ?? '');
        }}
      />
      <div className="dos-columnas">
        <Campo
          etiqueta="Hora"
          type="time"
          step={300}
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
        {t.modalidad === 'PRESENCIAL' && (
          <SelectorConsultorio valor={consultorioId} alCambiar={setConsultorioId} libres={libres} />
        )}
      </div>
      <Campo
        etiqueta="Motivo (RN-05)"
        value={motivo}
        maxLength={500}
        onChange={(e) => setMotivo(e.target.value)}
        required
      />
      <AlcanceSerieCampo t={t} valor={alcance} alCambiar={setAlcance} />
      {conflicto && (
        <Conflictos
          conflictos={conflicto.conflictos}
          sugerencia={conflicto.sugerencia}
          alUsarSugerencia={(s) => {
            setFecha(s.fecha);
            setHora(s.hora);
            if (s.consultorioId) setConsultorioId(s.consultorioId);
            setConflicto(null);
          }}
        />
      )}
      {error && <Alerta>{error}</Alerta>}
      <div className="botones-dialogo">
        <button type="button" className="boton secundario" onClick={alCancelar}>
          Volver
        </button>
        <button className="boton primario" disabled={!hora || motivo.trim().length < 3}>
          Reprogramar
        </button>
      </div>
    </form>
  );
}

function FormCancelar({
  t,
  ocupado,
  alCancelar,
  alConfirmar,
}: {
  t: TurnoDetalle;
  ocupado: boolean;
  alCancelar: () => void;
  alConfirmar: (c: {
    origen: 'CENTRO' | 'PACIENTE';
    motivo: string;
    alcance: AlcanceSerie;
  }) => void;
}) {
  const [origen, setOrigen] = useState<'CENTRO' | 'PACIENTE'>(
    t.tipo.grupal ? 'CENTRO' : 'PACIENTE',
  );
  const [motivo, setMotivo] = useState('');
  const [alcance, setAlcance] = useState<AlcanceSerie>('ESTE');
  return (
    <form
      className="tarjeta-seccion"
      onSubmit={(e) => {
        e.preventDefault();
        alConfirmar({ origen, motivo: motivo.trim(), alcance });
      }}
    >
      <h3 className="subtitulo">Cancelar turno</h3>
      <div className="opciones-en-linea">
        {!t.tipo.grupal && (
          <label className="casilla">
            <input
              type="radio"
              checked={origen === 'PACIENTE'}
              onChange={() => setOrigen('PACIENTE')}
            />
            Avisó el paciente (cuenta como ausencia con aviso)
          </label>
        )}
        <label className="casilla">
          <input type="radio" checked={origen === 'CENTRO'} onChange={() => setOrigen('CENTRO')} />
          Cancela el centro (no cuenta como falta)
        </label>
      </div>
      <Campo
        etiqueta="Motivo (RN-05)"
        value={motivo}
        maxLength={500}
        onChange={(e) => setMotivo(e.target.value)}
        required
      />
      <AlcanceSerieCampo t={t} valor={alcance} alCambiar={setAlcance} />
      <div className="botones-dialogo">
        <button type="button" className="boton secundario" onClick={alCancelar}>
          Volver
        </button>
        <button className="boton peligro" disabled={ocupado || motivo.trim().length < 3}>
          Confirmar cancelación
        </button>
      </div>
    </form>
  );
}

function FormFinalizar({
  t,
  ocupado,
  alCancelar,
  alConfirmar,
}: {
  t: TurnoDetalle;
  ocupado: boolean;
  alCancelar: () => void;
  alConfirmar: (c: {
    profesionalAtendioId?: string;
    asistencias?: { pacienteId: string; resultado: ResultadoAsistencia }[];
  }) => void;
}) {
  const profesionales = useProfesionalesDeAgenda();
  const [atendio, setAtendio] = useState(t.profesional.id);
  const activos = t.participantes.filter((p) => p.activo);
  const [resultados, setResultados] = useState<Record<string, ResultadoAsistencia>>(() =>
    Object.fromEntries(
      activos.map((p) => [
        p.pacienteId,
        p.llegadaEn || t.modalidad === 'VIRTUAL' || t.fecha < hoyCordoba()
          ? 'PRESENTE'
          : 'AUSENTE_SIN_AVISO',
      ]),
    ),
  );
  return (
    <form
      className="tarjeta-seccion"
      onSubmit={(e) => {
        e.preventDefault();
        alConfirmar({
          ...(atendio !== t.profesional.id && { profesionalAtendioId: atendio }),
          ...(t.tipo.grupal && {
            asistencias: Object.entries(resultados).map(([pacienteId, resultado]) => ({
              pacienteId,
              resultado,
            })),
          }),
        });
      }}
    >
      <h3 className="subtitulo">Finalizar turno</h3>
      <div className="campo">
        <label htmlFor="fin-atendio">Profesional que atendió (A6)</label>
        <select id="fin-atendio" value={atendio} onChange={(e) => setAtendio(e.target.value)}>
          {profesionales.map((p) => (
            <option key={p.id} value={p.id}>
              {nombrePersona(p)}
            </option>
          ))}
        </select>
      </div>
      {t.tipo.grupal && (
        <ul className="lista-simple">
          {activos.map((p) => (
            <li key={p.pacienteId}>
              <span>{nombrePersona(p)}</span>
              <select
                aria-label={`Asistencia de ${nombrePersona(p)}`}
                value={resultados[p.pacienteId]}
                onChange={(e) =>
                  setResultados((r) => ({
                    ...r,
                    [p.pacienteId]: e.target.value as ResultadoAsistencia,
                  }))
                }
              >
                <option value="PRESENTE">Presente</option>
                <option value="AUSENTE_CON_AVISO">Ausente con aviso</option>
                <option value="AUSENTE_SIN_AVISO">Ausente sin aviso</option>
              </select>
            </li>
          ))}
        </ul>
      )}
      <div className="botones-dialogo">
        <button type="button" className="boton secundario" onClick={alCancelar}>
          Volver
        </button>
        <button className="boton primario" disabled={ocupado}>
          Finalizar y registrar asistencia
        </button>
      </div>
    </form>
  );
}
