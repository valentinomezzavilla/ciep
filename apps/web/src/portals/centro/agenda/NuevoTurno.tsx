import {
  hoyCordoba,
  sumarDias,
  type ConflictoAgenda,
  type HorarioLibre,
  type Modalidad,
  type Pagina,
  type PacienteDetalle,
  type PacienteListado,
  type ParametrosAgenda,
  type ProfesionalListado,
  type ResultadoCrearTurno,
} from '@ciep/shared';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Campo } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { fechaCorta, nombrePersona } from './comun';

export interface InicialTurno {
  paciente?: { id: string; nombre: string; apellido: string };
  /** A7: evaluación de una admisión abierta. */
  admisionId?: string;
  profesionalId?: string;
  fecha?: string;
}

export interface Sugerencia {
  fecha: string;
  hora: string;
  consultorioId: string | null;
}

/** Profesionales que pueden tener agenda del Centro (CENTRO o AMBOS), activos. */
export function useProfesionalesDeAgenda() {
  const [lista, setLista] = useState<ProfesionalListado[]>([]);
  useEffect(() => {
    api<Pagina<ProfesionalListado>>('GET', '/profesionales?estado=ACTIVO&porPagina=100')
      .then((p) => setLista(p.items.filter((x) => x.tipo !== 'DAI')))
      .catch(() => setLista([]));
  }, []);
  return lista;
}

export function useParametrosAgenda() {
  const [parametros, setParametros] = useState<ParametrosAgenda | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ParametrosAgenda>('GET', '/agenda/parametros')
      .then(setParametros)
      .catch((err) =>
        setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la agenda'),
      );
  }, []);
  return { parametros, error };
}

/** Busca pacientes por nombre o documento (mínimo dato en la lista). */
export function BuscadorPacientes({
  alElegir,
  excluir = [],
}: {
  alElegir: (p: PacienteListado) => void;
  excluir?: string[];
}) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<PacienteListado[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => {
      api<Pagina<PacienteListado>>(
        'GET',
        `/pacientes?q=${encodeURIComponent(q.trim())}&porPagina=8`,
      )
        .then((r) => setResultados(r.items))
        .catch(() => setResultados([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const visibles = q.trim().length < 2 ? [] : resultados.filter((r) => !excluir.includes(r.id));
  return (
    <div className="buscador">
      <Campo
        etiqueta="Buscar paciente"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Apellido, nombre o documento"
        autoComplete="off"
      />
      {visibles.length > 0 && (
        <ul className="lista-simple resultados-busqueda">
          {visibles.map((p) => (
            <li key={p.id}>
              <span>
                {nombrePersona(p)}
                {p.documentoNumero && <small className="sub"> · {p.documentoNumero}</small>}
              </span>
              <button
                type="button"
                className="enlace"
                onClick={() => {
                  alElegir(p);
                  setQ('');
                }}
              >
                Elegir
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** CU-07 paso 2: horarios libres del día que respetan la sede, la disponibilidad y la ocupación. */
export function HorariosLibres({
  profesionalId,
  fecha,
  duracionMinutos,
  modalidad,
  pacienteIds,
  excluirTurnoId,
  hora,
  alElegir,
}: {
  profesionalId: string;
  fecha: string;
  duracionMinutos: number;
  modalidad: Modalidad;
  pacienteIds: string[];
  excluirTurnoId?: string;
  hora: string;
  alElegir: (h: HorarioLibre) => void;
}) {
  const [libres, setLibres] = useState<HorarioLibre[] | null>(null);
  const clave = `${profesionalId}|${fecha}|${duracionMinutos}|${modalidad}|${pacienteIds.join(',')}`;
  useEffect(() => {
    if (!profesionalId || !fecha || !duracionMinutos) return;
    const params = new URLSearchParams({
      profesionalId,
      fecha,
      duracionMinutos: String(duracionMinutos),
      modalidad,
    });
    if (pacienteIds.length) params.set('pacienteIds', pacienteIds.join(','));
    if (excluirTurnoId) params.set('excluirTurnoId', excluirTurnoId);
    let vigente = true;
    api<HorarioLibre[]>('GET', `/agenda/horarios-libres?${params}`)
      .then((r) => vigente && setLibres(r))
      .catch(() => vigente && setLibres([]));
    return () => {
      vigente = false;
      setLibres(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, excluirTurnoId]);
  if (!profesionalId)
    return <p className="sub">Elegí el profesional para ver los horarios libres.</p>;
  if (!libres) return <p className="sub">Buscando horarios libres…</p>;
  if (!libres.length)
    return <p className="sub">No hay horarios libres ese día. Probá con otra fecha.</p>;
  return (
    <div className="horarios-libres" role="group" aria-label="Horarios libres">
      {libres.map((l) => (
        <button
          key={l.hora}
          type="button"
          className={l.hora === hora ? 'chip-hora elegido' : 'chip-hora'}
          aria-pressed={l.hora === hora}
          onClick={() => alElegir(l)}
        >
          {l.hora}
        </button>
      ))}
    </div>
  );
}

export function Conflictos({
  conflictos,
  sugerencia,
  alUsarSugerencia,
}: {
  conflictos: ConflictoAgenda[];
  sugerencia: Sugerencia | null;
  alUsarSugerencia?: (s: Sugerencia) => void;
}) {
  return (
    <Alerta>
      {conflictos.length === 1 ? (
        <>No se puede agendar: {conflictos[0]!.motivo.toLowerCase()}.</>
      ) : (
        <>
          Hay {conflictos.length} fechas con conflicto:
          <ul>
            {conflictos.map((c) => (
              <li key={`${c.fecha}${c.hora}`}>
                {fechaCorta(c.fecha)} {c.hora}: {c.motivo}
              </li>
            ))}
          </ul>
        </>
      )}
      {sugerencia && alUsarSugerencia && (
        <p>
          Horario libre más cercano: {fechaCorta(sugerencia.fecha)} a las {sugerencia.hora}.{' '}
          <button type="button" className="enlace" onClick={() => alUsarSugerencia(sugerencia)}>
            Usar ese horario
          </button>
        </p>
      )}
    </Alerta>
  );
}

/** CU-07: agendar un turno único, recurrente o grupal. */
export function DialogoNuevoTurno({
  inicial = {},
  alCerrar,
  alCreado,
}: {
  inicial?: InicialTurno;
  alCerrar: () => void;
  alCreado: (mensaje: string, ids: string[]) => void;
}) {
  const { parametros, error: errorParametros } = useParametrosAgenda();
  const profesionales = useProfesionalesDeAgenda();
  const tipos = useMemo(
    () =>
      (parametros?.tiposTurno ?? []).filter((t) =>
        inicial.admisionId ? t.esEvaluacion : !t.esEvaluacion,
      ),
    [parametros, inicial.admisionId],
  );
  const [tipoId, setTipoId] = useState('');
  const tipo = tipos.find((t) => t.id === tipoId) ?? tipos[0];
  const [profesionalId, setProfesionalId] = useState(inicial.profesionalId ?? '');
  const [pacientes, setPacientes] = useState<{ id: string; nombre: string; apellido: string }[]>(
    inicial.paciente ? [inicial.paciente] : [],
  );
  const [coberturasVigentes, setCoberturasVigentes] = useState<
    Record<string, { id: string; nombre: string }[]>
  >({});
  const [coberturas, setCoberturas] = useState<Record<string, string>>({});
  const [modalidad, setModalidad] = useState<Modalidad>('PRESENCIAL');
  const [fecha, setFecha] = useState(inicial.fecha ?? hoyCordoba());
  const [duracion, setDuracion] = useState<number | ''>('');
  const [hora, setHora] = useState('');
  const [consultoriosLibres, setConsultoriosLibres] = useState<HorarioLibre['consultorios']>([]);
  const [consultorioId, setConsultorioId] = useState('');
  const [enlace, setEnlace] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [repetir, setRepetir] = useState(false);
  const [frecuencia, setFrecuencia] = useState(1);
  const [terminaPor, setTerminaPor] = useState<'CANTIDAD' | 'FECHA'>('CANTIDAD');
  const [cantidad, setCantidad] = useState<number | ''>('');
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [conflicto, setConflicto] = useState<{
    conflictos: ConflictoAgenda[];
    sugerencia: Sugerencia | null;
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  // El aviso de error o conflicto queda al pie del formulario: se lo trae a la vista.
  const avisos = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error || conflicto) avisos.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [error, conflicto]);

  const duracionEfectiva = duracion === '' ? (tipo?.duracionMinutos ?? 45) : duracion;
  const todosLosConsultorios = (parametros?.lugares ?? []).flatMap((l) =>
    l.consultorios.map((c) => ({ id: c.id, nombre: c.nombre, lugar: l.nombre })),
  );

  // A6: coberturas vigentes de cada paciente (si hay más de una, se elige).
  useEffect(() => {
    for (const p of pacientes) {
      if (coberturasVigentes[p.id]) continue;
      api<PacienteDetalle>('GET', `/pacientes/${p.id}`)
        .then((d) =>
          setCoberturasVigentes((prev) => ({
            ...prev,
            [p.id]: d.coberturas
              .filter((c) => c.vigente)
              .map((c) => ({ id: c.id, nombre: c.financiador.nombre })),
          })),
        )
        .catch(() => undefined);
    }
  }, [pacientes, coberturasVigentes]);

  const porCantidad = terminaPor === 'CANTIDAD';

  function elegirHorario(h: HorarioLibre) {
    setHora(h.hora);
    setConsultoriosLibres(h.consultorios);
    if (!h.consultorios.some((c) => c.id === consultorioId))
      setConsultorioId(h.consultorios[0]?.id ?? '');
    setConflicto(null);
  }

  async function guardar(e: FormEvent | null, omitirConflictos = false) {
    e?.preventDefault();
    if (!tipo) return;
    setError(null);
    setCampos({});
    setEnviando(true);
    try {
      const r = await api<ResultadoCrearTurno>('POST', '/turnos', {
        tipoTurnoId: tipo.id,
        profesionalId,
        pacienteIds: pacientes.map((p) => p.id),
        coberturas: Object.keys(coberturas).length ? coberturas : undefined,
        modalidad,
        consultorioId: modalidad === 'PRESENCIAL' ? consultorioId || null : null,
        enlace: modalidad === 'VIRTUAL' && enlace.trim() ? enlace.trim() : null,
        fecha,
        hora,
        duracionMinutos: duracion === '' ? undefined : duracion,
        observaciones: observaciones.trim() || null,
        admisionId: inicial.admisionId ?? null,
        recurrencia:
          repetir && !tipo.esEvaluacion
            ? {
                frecuenciaSemanas: frecuencia,
                ...(porCantidad ? { cantidad } : { hasta }),
              }
            : null,
        omitirConflictos,
      });
      alCreado(
        r.ids.length === 1
          ? 'Turno agendado.'
          : `Se agendaron ${r.ids.length} turnos${r.omitidos.length ? ` (se omitieron ${r.omitidos.length} fechas con conflicto)` : ''}.`,
        r.ids,
      );
    } catch (err) {
      if (err instanceof ErrorDeApi && err.codigo === 'AGENDA_CONFLICTO') {
        const extra = err.extra as { conflictos: ConflictoAgenda[]; sugerencia: Sugerencia | null };
        setConflicto(extra.conflictos.length ? extra : null);
        if (!extra.conflictos.length) setError(err.message);
      } else if (err instanceof ErrorDeApi) {
        setError(err.message);
        setCampos(err.campos ?? {});
      } else setError('No se pudo agendar el turno');
    } finally {
      setEnviando(false);
    }
  }

  const individual = !tipo?.grupal;
  const listo =
    !!tipo &&
    !!profesionalId &&
    pacientes.length > 0 &&
    !!hora &&
    (modalidad === 'VIRTUAL' || !!consultorioId) &&
    (!repetir || (porCantidad ? Number(cantidad) >= 2 : !!hasta));

  return (
    <Dialogo
      titulo={inicial.admisionId ? 'Agendar evaluación de admisión' : 'Nuevo turno'}
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={(e) => void guardar(e)} noValidate>
          {errorParametros && <Alerta>{errorParametros}</Alerta>}
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="nt-tipo">Tipo de turno</label>
              <select
                id="nt-tipo"
                value={tipo?.id ?? ''}
                onChange={(e) => {
                  setTipoId(e.target.value);
                  setDuracion('');
                  setHora('');
                  const nuevo = tipos.find((t) => t.id === e.target.value);
                  if (nuevo && !nuevo.grupal) setPacientes((p) => p.slice(0, 1));
                }}
              >
                {tipos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} ({t.duracionMinutos} min{t.grupal ? `, hasta ${t.cupoMaximo}` : ''})
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="nt-prof">Profesional</label>
              <select
                id="nt-prof"
                value={profesionalId}
                onChange={(e) => {
                  setProfesionalId(e.target.value);
                  setHora('');
                }}
                aria-invalid={campos.profesionalId ? true : undefined}
              >
                <option value="">Elegí un profesional</option>
                {profesionales.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombrePersona(p)}
                  </option>
                ))}
              </select>
              {campos.profesionalId && (
                <small className="error-campo">{campos.profesionalId}</small>
              )}
            </div>
          </div>

          <fieldset className="grupo-campos">
            <legend>{individual ? 'Paciente' : 'Participantes'}</legend>
            {pacientes.length > 0 && (
              <ul className="lista-simple">
                {pacientes.map((p) => (
                  <li key={p.id}>
                    <span>{nombrePersona(p)}</span>
                    {(coberturasVigentes[p.id]?.length ?? 0) > 1 && (
                      <select
                        aria-label={`Cobertura de ${nombrePersona(p)}`}
                        value={coberturas[p.id] ?? ''}
                        onChange={(e) => setCoberturas((c) => ({ ...c, [p.id]: e.target.value }))}
                      >
                        <option value="">Elegí la cobertura</option>
                        {coberturasVigentes[p.id]!.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                    )}
                    {!(inicial.paciente && inicial.paciente.id === p.id) && (
                      <button
                        type="button"
                        className="enlace peligro"
                        onClick={() => setPacientes((l) => l.filter((x) => x.id !== p.id))}
                      >
                        Quitar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {(!individual || pacientes.length === 0) && (
              <BuscadorPacientes
                excluir={pacientes.map((p) => p.id)}
                alElegir={(p) => {
                  setPacientes((l) => (individual ? [p] : [...l, p]));
                  setHora('');
                }}
              />
            )}
            {campos.pacienteIds && <small className="error-campo">{campos.pacienteIds}</small>}
            {campos.coberturas && <small className="error-campo">{campos.coberturas}</small>}
          </fieldset>

          <div className="dos-columnas">
            <div className="campo">
              <span className="etiqueta-campo">Modalidad</span>
              <div className="opciones-en-linea">
                {(['PRESENCIAL', 'VIRTUAL'] as const).map((m) => (
                  <label key={m} className="casilla">
                    <input
                      type="radio"
                      name="nt-modalidad"
                      checked={modalidad === m}
                      onChange={() => {
                        setModalidad(m);
                        setHora('');
                      }}
                    />
                    {m === 'PRESENCIAL' ? 'Presencial' : 'Virtual (Meet)'}
                  </label>
                ))}
              </div>
            </div>
            <Campo
              etiqueta="Duración (minutos)"
              type="number"
              min={10}
              max={480}
              step={5}
              value={duracion === '' ? (tipo?.duracionMinutos ?? '') : duracion}
              onChange={(e) => {
                setDuracion(e.target.value ? Number(e.target.value) : '');
                setHora('');
              }}
            />
          </div>

          <div className="dos-columnas">
            <Campo
              etiqueta="Fecha"
              type="date"
              value={fecha}
              min={hoyCordoba()}
              onChange={(e) => {
                setFecha(e.target.value);
                setHora('');
              }}
              error={campos.fecha}
            />
            <Campo
              etiqueta="Hora"
              type="time"
              step={300}
              value={hora}
              onChange={(e) => {
                setHora(e.target.value);
                setConsultoriosLibres([]);
              }}
              ayuda="Elegí un horario libre o escribí la hora."
              error={campos.hora}
            />
          </div>
          <HorariosLibres
            profesionalId={profesionalId}
            fecha={fecha}
            duracionMinutos={duracionEfectiva}
            modalidad={modalidad}
            pacienteIds={pacientes.map((p) => p.id)}
            hora={hora}
            alElegir={elegirHorario}
          />

          {modalidad === 'PRESENCIAL' ? (
            <div className="campo">
              <label htmlFor="nt-consultorio">Consultorio o sala</label>
              <select
                id="nt-consultorio"
                value={consultorioId}
                onChange={(e) => setConsultorioId(e.target.value)}
                aria-invalid={campos.consultorioId ? true : undefined}
              >
                <option value="">Elegí dónde</option>
                {(consultoriosLibres.length ? consultoriosLibres : todosLosConsultorios).map(
                  (c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} · {c.lugar}
                    </option>
                  ),
                )}
              </select>
              {consultoriosLibres.length > 0 && (
                <small className="ayuda">Solo se muestran los libres en ese horario.</small>
              )}
              {campos.consultorioId && (
                <small className="error-campo">{campos.consultorioId}</small>
              )}
            </div>
          ) : (
            <Campo
              etiqueta="Enlace de la videollamada"
              type="url"
              placeholder="https://meet.google.com/…"
              value={enlace}
              onChange={(e) => setEnlace(e.target.value)}
              ayuda="Opcional; se puede cargar después. Sin nombres de pacientes en la reunión."
              error={campos.enlace}
            />
          )}

          {!tipo?.esEvaluacion && (
            <fieldset className="grupo-campos">
              <legend>Repetición</legend>
              <label className="casilla">
                <input
                  type="checkbox"
                  checked={repetir}
                  onChange={(e) => setRepetir(e.target.checked)}
                />
                Repetir el turno
              </label>
              {repetir && (
                <div className="dos-columnas">
                  <div className="campo">
                    <label htmlFor="nt-frecuencia">Frecuencia</label>
                    <select
                      id="nt-frecuencia"
                      value={frecuencia}
                      onChange={(e) => setFrecuencia(Number(e.target.value))}
                    >
                      <option value={1}>Todas las semanas</option>
                      <option value={2}>Cada 2 semanas</option>
                      <option value={3}>Cada 3 semanas</option>
                      <option value={4}>Cada 4 semanas</option>
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor="nt-termina">Termina</label>
                    <select
                      id="nt-termina"
                      value={terminaPor}
                      onChange={(e) => {
                        setTerminaPor(e.target.value as typeof terminaPor);
                        setConflicto(null);
                      }}
                    >
                      <option value="CANTIDAD">Por cantidad de sesiones</option>
                      <option value="FECHA">En una fecha</option>
                    </select>
                  </div>
                  {porCantidad ? (
                    <Campo
                      etiqueta="Cantidad de sesiones"
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={53}
                      value={cantidad}
                      onChange={(e) => {
                        setCantidad(e.target.value ? Number(e.target.value) : '');
                        setConflicto(null);
                      }}
                      ayuda={
                        fecha && Number.isInteger(cantidad) && Number(cantidad) >= 2
                          ? `Contando la primera. La última sería el ${fechaCorta(
                              sumarDias(fecha, (Number(cantidad) - 1) * 7 * frecuencia),
                            )}.`
                          : 'Contando la primera.'
                      }
                      error={campos['recurrencia.cantidad']}
                    />
                  ) : (
                    <Campo
                      etiqueta="Hasta"
                      type="date"
                      min={fecha}
                      value={hasta}
                      onChange={(e) => setHasta(e.target.value)}
                      error={campos['recurrencia.hasta']}
                    />
                  )}
                </div>
              )}
            </fieldset>
          )}

          <Campo
            etiqueta="Observaciones administrativas (opcional)"
            value={observaciones}
            maxLength={300}
            onChange={(e) => setObservaciones(e.target.value)}
            ayuda="Nada clínico: eso va en el historial."
          />

          <div ref={avisos} className="avisos-formulario">
            {conflicto && (
              <>
                <Conflictos
                  conflictos={conflicto.conflictos}
                  sugerencia={conflicto.sugerencia}
                  alUsarSugerencia={(s) => {
                    setFecha(s.fecha);
                    setHora(s.hora);
                    if (s.consultorioId) setConsultorioId(s.consultorioId);
                    setConsultoriosLibres([]);
                    setConflicto(null);
                  }}
                />
                {repetir && conflicto.conflictos.length > 0 && (
                  <button
                    type="button"
                    className="boton secundario"
                    disabled={enviando}
                    onClick={() => void guardar(null, true)}
                  >
                    {porCantidad
                      ? `Saltar esas fechas y completar las ${cantidad} sesiones`
                      : 'Agendar igual las demás fechas'}
                  </button>
                )}
              </>
            )}
            {error && <Alerta>{error}</Alerta>}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario" disabled={!listo || enviando}>
              {enviando ? 'Agendando…' : 'Agendar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
