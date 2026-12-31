import {
  ACEPTA_ADJUNTO,
  ESTADOS_OBJETIVO,
  ETIQUETA_ESTADO_OBJETIVO,
  ETIQUETA_TIPO_ENTRADA,
  PORTALES,
  RECURSOS,
  TAMANO_MAXIMO_ADJUNTO,
  TIPOS_ADJUNTO,
  TIPOS_CRONOLOGIA,
  extensionDe,
  formatearFechaHora,
  hoyCordoba,
  type EntradaHistorial,
  type EstadoObjetivo,
  type HistorialPaciente,
  type ItemCronologia,
  type ObjetivoPlan,
  type PlanDelPaciente,
  type SesionSinEvolutiva,
  type TipoCronologia,
  type VersionEntrada,
  type VersionPlan,
  type AdjuntoListado,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { fechaCorta, nombrePersona } from '../agenda/comun';
import { leerBase64, peso } from '../pacientes/Adjuntos';

/**
 * Historial clínico del paciente (Etapa 6, RF-30 a RF-37): cronología de evolutivas, informes,
 * adjuntos clínicos y cambios del plan, con filtros; plan terapéutico versionado; exportación a
 * PDF; y lectura de emergencia (RF-07). El servidor decide qué se ve: acá solo se ocultan opciones.
 */
const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);
const ETIQUETA_FILTRO: Record<TipoCronologia, string> = {
  EVOLUTIVA: 'Evolutivas',
  INFORME: 'Informes',
  ADJUNTO: 'Adjuntos sueltos',
  PLAN: 'Cambios del plan',
};

interface Filtros {
  desde: string;
  hasta: string;
  tipo: string;
  profesionalId: string;
  especialidadId: string;
  incluirArchivadas: boolean;
}
const SIN_FILTROS: Filtros = {
  desde: '',
  hasta: '',
  tipo: '',
  profesionalId: '',
  especialidadId: '',
  incluirArchivadas: false,
};

function consultaDe(f: Filtros) {
  const q = new URLSearchParams();
  if (f.desde) q.set('desde', f.desde);
  if (f.hasta) q.set('hasta', f.hasta);
  if (f.tipo) q.set('tipo', f.tipo);
  if (f.profesionalId) q.set('profesionalId', f.profesionalId);
  if (f.especialidadId) q.set('especialidadId', f.especialidadId);
  if (f.incluirArchivadas) q.set('incluirArchivadas', '1');
  return q.toString();
}

type Dialogo =
  | { clase: 'evolutiva'; sesion: SesionSinEvolutiva }
  | { clase: 'informe' }
  | { clase: 'editar'; entrada: EntradaHistorial }
  | { clase: 'versiones'; entrada: EntradaHistorial }
  | { clase: 'adjuntar'; entrada: EntradaHistorial }
  | { clase: 'archivar'; entrada: EntradaHistorial }
  | null;

export function HistorialPage() {
  const { id = '' } = useParams();
  const [parametros, setParametros] = useSearchParams();
  const { puede } = useAuth();
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const [h, setH] = useState<HistorialPaciente | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [opciones, setOpciones] = useState<{
    profesionales: Map<string, string>;
    especialidades: Map<string, string>;
  }>({ profesionales: new Map(), especialidades: new Map() });
  const consulta = useMemo(() => consultaDe(filtros), [filtros]);

  const cargar = useCallback(async () => {
    try {
      const r = await api<HistorialPaciente>('GET', `/pacientes/${id}/historial?${consulta}`);
      setH(r);
      setError(null);
      // Las opciones de los filtros salen de lo que ya se vio (no se pierden al filtrar).
      setOpciones((o) => {
        const profesionales = new Map(o.profesionales);
        const especialidades = new Map(o.especialidades);
        for (const i of r.items)
          if (i.clase === 'ENTRADA') {
            profesionales.set(i.entrada.profesional.id, nombrePersona(i.entrada.profesional));
            if (i.entrada.especialidad)
              especialidades.set(i.entrada.especialidad.id, i.entrada.especialidad.nombre);
          }
        return { profesionales, especialidades };
      });
    } catch (err) {
      setError({
        estado: err instanceof ErrorDeApi ? err.estado : 0,
        mensaje: mensajeDe(err, 'No se pudo cargar el historial'),
      });
    }
  }, [id, consulta]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  // Desde el detalle del turno: ?turno=<id> abre la carga de esa evolutiva (RF-49).
  const turnoPedido = parametros.get('turno');
  useEffect(() => {
    if (!h || !turnoPedido) return;
    const sesion = h.sesionesSinEvolutiva.find((s) => s.turnoId === turnoPedido);
    const t = setTimeout(() => {
      if (sesion) setDialogo({ clase: 'evolutiva', sesion });
      else setOk('Esa sesión ya tiene evolutiva o no te corresponde cargarla.');
      setParametros({}, { replace: true });
    }, 0);
    return () => clearTimeout(t);
  }, [h, turnoPedido, setParametros]);

  async function listo(mensaje: string) {
    setDialogo(null);
    setOk(mensaje);
    await cargar();
  }

  if (error && !h) {
    if (error.estado === 404 && puede(PORTALES.CENTRO, RECURSOS.HISTORIAL_CLINICO, 'ver'))
      return <SinAcceso pacienteId={id} alConceder={cargar} />;
    return <Alerta>{error.mensaje}</Alerta>;
  }
  if (!h) return <Cargando />;
  const emergencia = h.modo === 'emergencia';
  const verPlan = puede(PORTALES.CENTRO, RECURSOS.PLAN_TERAPEUTICO, 'ver');
  const filtrando = consulta !== '';

  return (
    <>
      <p>
        {emergencia ? (
          <Link to="/centro/historial/emergencia">← Acceso de emergencia</Link>
        ) : (
          <Link to={`/centro/pacientes/${id}`}>← Ficha del paciente</Link>
        )}
      </p>
      <div className="encabezado-pagina">
        <h1>
          Historial clínico · {nombrePersona(h.paciente)}
          {h.paciente.archivado && <em className="etiqueta"> archivado</em>}
        </h1>
        <div className="acciones-inicio">
          {h.puede.crear && (
            <button className="boton" onClick={() => setDialogo({ clase: 'informe' })}>
              Nuevo informe
            </button>
          )}
          {h.puede.exportar && (
            <a
              className="boton"
              href={`/api/v1/pacientes/${id}/historial/pdf?${consulta}`}
              download
            >
              Exportar PDF
            </a>
          )}
        </div>
      </div>
      {emergencia && (
        <div className="banner-emergencia" role="status">
          <strong>Acceso de emergencia.</strong> Solo lectura
          {h.emergenciaVence ? `, vence ${formatearFechaHora(h.emergenciaVence)}` : ''}. Cada
          lectura queda registrada con tu usuario.
        </div>
      )}
      {ok && <Alerta tipo="ok">{ok}</Alerta>}
      {error && <Alerta>{error.mensaje}</Alerta>}

      {h.sesionesSinEvolutiva.length > 0 && (
        <section className="tarjeta-seccion">
          <h2>Sesiones sin evolutiva</h2>
          <p className="ayuda">Sesiones que atendiste, con el paciente presente.</p>
          <ul className="lista-simple">
            {h.sesionesSinEvolutiva.map((s) => (
              <li key={s.turnoId}>
                <span>
                  {fechaCorta(s.fecha)} {s.hora} · {s.tipo}
                </span>
                <button
                  className="boton"
                  onClick={() => setDialogo({ clase: 'evolutiva', sesion: s })}
                >
                  Cargar evolutiva
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {verPlan && <SeccionPlan pacienteId={id} soloLectura={emergencia} alGuardar={cargar} />}

      <section className="tarjeta-seccion">
        <h2>Cronología</h2>
        <form className="filtros filtros-historial" onSubmit={(e) => e.preventDefault()}>
          <Campo
            etiqueta="Desde"
            type="date"
            value={filtros.desde}
            onChange={(e) => setFiltros({ ...filtros, desde: e.target.value })}
          />
          <Campo
            etiqueta="Hasta"
            type="date"
            value={filtros.hasta}
            onChange={(e) => setFiltros({ ...filtros, hasta: e.target.value })}
          />
          <Selector
            etiqueta="Tipo"
            valor={filtros.tipo}
            alCambiar={(tipo) => setFiltros({ ...filtros, tipo })}
            opciones={TIPOS_CRONOLOGIA.filter((t) => t !== 'PLAN' || verPlan).map((t) => [
              t,
              ETIQUETA_FILTRO[t],
            ])}
          />
          <Selector
            etiqueta="Profesional"
            valor={filtros.profesionalId}
            alCambiar={(profesionalId) => setFiltros({ ...filtros, profesionalId })}
            opciones={[...opciones.profesionales]}
          />
          <Selector
            etiqueta="Especialidad"
            valor={filtros.especialidadId}
            alCambiar={(especialidadId) => setFiltros({ ...filtros, especialidadId })}
            opciones={[...opciones.especialidades]}
          />
          <label className="casilla">
            <input
              type="checkbox"
              checked={filtros.incluirArchivadas}
              onChange={(e) => setFiltros({ ...filtros, incluirArchivadas: e.target.checked })}
            />{' '}
            Ver archivadas
          </label>
          {filtrando && (
            <button type="button" className="enlace" onClick={() => setFiltros(SIN_FILTROS)}>
              Quitar filtros
            </button>
          )}
        </form>
        {h.items.length === 0 ? (
          <p className="vacio">
            {filtrando ? 'No hay registros con esos filtros.' : 'Todavía no hay registros.'}
          </p>
        ) : (
          <ol className="cronologia">
            {h.items.map((i) => (
              <ItemDeCronologia
                key={claveDe(i)}
                item={i}
                pacienteId={id}
                puedeModificar={!emergencia && !h.paciente.archivado}
                alAccion={setDialogo}
              />
            ))}
          </ol>
        )}
      </section>

      {dialogo?.clase === 'evolutiva' && (
        <DialogoEntrada
          pacienteId={id}
          sesion={dialogo.sesion}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Evolutiva guardada.')}
        />
      )}
      {dialogo?.clase === 'informe' && (
        <DialogoEntrada
          pacienteId={id}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Informe guardado.')}
        />
      )}
      {dialogo?.clase === 'editar' && (
        <DialogoEntrada
          pacienteId={id}
          entrada={dialogo.entrada}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Cambios guardados como una versión nueva.')}
        />
      )}
      {dialogo?.clase === 'versiones' && (
        <DialogoVersiones
          pacienteId={id}
          entrada={dialogo.entrada}
          alCerrar={() => setDialogo(null)}
        />
      )}
      {dialogo?.clase === 'adjuntar' && (
        <DialogoAdjuntar
          pacienteId={id}
          entrada={dialogo.entrada}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Archivo agregado a la entrada.')}
        />
      )}
      {dialogo?.clase === 'archivar' && (
        <DialogoArchivar
          pacienteId={id}
          entrada={dialogo.entrada}
          alCerrar={() => setDialogo(null)}
          alGuardado={() => listo('Entrada archivada. Se conserva con sus versiones.')}
        />
      )}
    </>
  );
}

const claveDe = (i: ItemCronologia) =>
  i.clase === 'ENTRADA'
    ? `e-${i.entrada.id}`
    : i.clase === 'ADJUNTO'
      ? `a-${i.adjunto.id}`
      : `p-${i.plan.numero}`;

function Selector({
  etiqueta,
  valor,
  alCambiar,
  opciones,
}: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  opciones: [string, string][];
}) {
  const idCampo = useId();
  return (
    <div className="campo">
      <label htmlFor={idCampo}>{etiqueta}</label>
      <select id={idCampo} value={valor} onChange={(e) => alCambiar(e.target.value)}>
        <option value="">Todos</option>
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </div>
  );
}

function ListaAdjuntos({
  pacienteId,
  adjuntos,
}: {
  pacienteId: string;
  adjuntos: AdjuntoListado[];
}) {
  if (!adjuntos.length) return null;
  return (
    <ul className="adjuntos-entrada">
      {adjuntos.map((a) => (
        <li key={a.id} className={a.archivado ? 'fila-archivada' : undefined}>
          <strong>{a.titulo}</strong>
          {a.texto && <span className="texto-adjunto"> · {a.texto}</span>}
          {a.archivo && (
            <>
              {' '}
              <a
                className="enlace"
                href={`/api/v1/pacientes/${pacienteId}/adjuntos/${a.id}/archivo`}
                download
              >
                Descargar {a.archivo.nombre} ({peso(a.archivo.tamano)})
              </a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function ItemDeCronologia({
  item,
  pacienteId,
  puedeModificar,
  alAccion,
}: {
  item: ItemCronologia;
  pacienteId: string;
  puedeModificar: boolean;
  alAccion: (d: Dialogo) => void;
}) {
  if (item.clase === 'PLAN')
    return (
      <li className="item-cronologia item-plan">
        <div className="cabecera-item">
          <span className="fecha-item">{fechaCorta(item.fecha)}</span>
          <em className="etiqueta">Plan terapéutico</em>
          <span className="ayuda">
            Versión {item.plan.numero} · {item.plan.autor}
            {item.plan.motivo ? ` · ${item.plan.motivo}` : ''}
          </span>
        </div>
      </li>
    );
  if (item.clase === 'ADJUNTO')
    return (
      <li className="item-cronologia">
        <div className="cabecera-item">
          <span className="fecha-item">{fechaCorta(item.fecha)}</span>
          <em className="etiqueta">Adjunto clínico</em>
          <span className="ayuda">{item.adjunto.registradoPor}</span>
          {item.adjunto.archivado && <em className="etiqueta">archivado</em>}
        </div>
        <ListaAdjuntos pacienteId={pacienteId} adjuntos={[item.adjunto]} />
      </li>
    );
  const e = item.entrada;
  const editable = puedeModificar && e.esAutor && !e.archivada;
  return (
    <li className={`item-cronologia${e.archivada ? ' fila-archivada' : ''}`}>
      <div className="cabecera-item">
        <span className="fecha-item">
          {fechaCorta(e.fecha)}
          {e.turno?.hora ? ` ${e.turno.hora}` : ''}
        </span>
        <em className={`etiqueta etiqueta-${e.tipo.toLowerCase()}`}>
          {ETIQUETA_TIPO_ENTRADA[e.tipo]}
        </em>
        <span className="ayuda">
          {nombrePersona(e.profesional)}
          {e.especialidad ? ` · ${e.especialidad.nombre}` : ''}
        </span>
        {e.archivada && <em className="etiqueta">archivada</em>}
      </div>
      {e.titulo && <h3 className="titulo-entrada">{e.titulo}</h3>}
      <p className="texto-clinico">{e.texto}</p>
      {e.archivada && <div className="ayuda">Motivo del archivo: {e.archivada.motivo}</div>}
      <ListaAdjuntos pacienteId={pacienteId} adjuntos={e.adjuntos} />
      <div className="acciones-fila">
        {e.version > 1 && (
          <button className="enlace" onClick={() => alAccion({ clase: 'versiones', entrada: e })}>
            Editada · ver las {e.version} versiones
          </button>
        )}
        {editable && (
          <>
            <button className="enlace" onClick={() => alAccion({ clase: 'editar', entrada: e })}>
              Editar
            </button>
            <button className="enlace" onClick={() => alAccion({ clase: 'adjuntar', entrada: e })}>
              Adjuntar archivo
            </button>
            <button
              className="enlace peligro"
              onClick={() => alAccion({ clase: 'archivar', entrada: e })}
            >
              Archivar
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Nueva evolutiva (de una sesión), nuevo informe o edición de una entrada (versión nueva). */
function DialogoEntrada({
  pacienteId,
  sesion,
  entrada,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  sesion?: SesionSinEvolutiva;
  entrada?: EntradaHistorial;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const idTexto = useId();
  const idMotivo = useId();
  const esInforme = entrada ? entrada.tipo === 'INFORME' : !sesion;
  const [titulo, setTitulo] = useState(entrada?.titulo ?? '');
  const [texto, setTexto] = useState(entrada?.texto ?? '');
  const [fecha, setFecha] = useState(hoyCordoba());
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const base = `/pacientes/${pacienteId}/historial/entradas`;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setGuardando(true);
    try {
      if (entrada)
        await api('PUT', `${base}/${entrada.id}`, {
          titulo: esInforme ? titulo : undefined,
          texto,
          motivo: motivo || undefined,
          versionBase: entrada.version,
        });
      else if (sesion)
        await api('POST', base, { tipo: 'EVOLUTIVA', turnoId: sesion.turnoId, texto });
      else await api('POST', base, { tipo: 'INFORME', titulo, texto, fecha });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    } finally {
      setGuardando(false);
    }
  }

  const tituloDialogo = entrada
    ? `Editar ${ETIQUETA_TIPO_ENTRADA[entrada.tipo].toLowerCase()}`
    : sesion
      ? `Evolutiva · sesión del ${fechaCorta(sesion.fecha)} ${sesion.hora}`
      : 'Nuevo informe';
  return (
    <Dialogo titulo={tituloDialogo} alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {entrada && (
            <p className="ayuda">
              Se guarda como versión {entrada.version + 1}; las anteriores se conservan.
            </p>
          )}
          {esInforme && (
            <Campo
              etiqueta="Título"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={150}
              error={campos.titulo}
              autoFocus
            />
          )}
          {!entrada && esInforme && (
            <Campo
              etiqueta="Fecha"
              type="date"
              value={fecha}
              max={hoyCordoba()}
              onChange={(e) => setFecha(e.target.value)}
              error={campos.fecha}
            />
          )}
          <div className="campo">
            <label htmlFor={idTexto}>{esInforme ? 'Contenido' : 'Evolución de la sesión'}</label>
            <textarea
              id={idTexto}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={20000}
              rows={10}
              autoFocus={!esInforme}
              aria-invalid={campos.texto ? true : undefined}
            />
            {campos.texto && <small className="error-campo">{campos.texto}</small>}
          </div>
          {entrada && (
            <div className="campo">
              <label htmlFor={idMotivo}>Motivo del cambio (opcional)</label>
              <input
                id={idMotivo}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={500}
              />
              {campos.motivo && <small className="error-campo">{campos.motivo}</small>}
            </div>
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function DialogoVersiones({
  pacienteId,
  entrada,
  alCerrar,
}: {
  pacienteId: string;
  entrada: EntradaHistorial;
  alCerrar: () => void;
}) {
  const [versiones, setVersiones] = useState<VersionEntrada[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<VersionEntrada[]>(
      'GET',
      `/pacientes/${pacienteId}/historial/entradas/${entrada.id}/versiones`,
    ).then(setVersiones, (err) => setError(mensajeDe(err, 'No se pudieron cargar las versiones')));
  }, [pacienteId, entrada.id]);
  return (
    <Dialogo titulo="Versiones de la entrada" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <>
          {error && <Alerta>{error}</Alerta>}
          {!versiones && !error && <Cargando />}
          <ol className="versiones">
            {versiones?.map((v) => (
              <li key={v.numero}>
                <div className="ayuda">
                  Versión {v.numero} · {formatearFechaHora(v.creadaEn)} · {v.autor}
                  {v.motivo ? ` · ${v.motivo}` : ''}
                </div>
                {v.titulo && <strong>{v.titulo}</strong>}
                <p className="texto-clinico">{v.texto}</p>
              </li>
            ))}
          </ol>
          <div className="botones-dialogo">
            <button className="boton" onClick={cerrar}>
              Cerrar
            </button>
          </div>
        </>
      )}
    </Dialogo>
  );
}

function DialogoAdjuntar({
  pacienteId,
  entrada,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  entrada: EntradaHistorial;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const idNota = useId();
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    if (archivo && archivo.size > TAMANO_MAXIMO_ADJUNTO)
      return setError('El archivo supera los 20 MB.');
    if (archivo && !(extensionDe(archivo.name) in TIPOS_ADJUNTO))
      return setError('Ese tipo de archivo no está admitido.');
    setGuardando(true);
    try {
      await api('POST', `/pacientes/${pacienteId}/adjuntos`, {
        categoria: 'CLINICO',
        entradaId: entrada.id,
        titulo,
        texto,
        archivo: archivo
          ? { nombre: archivo.name, contenido: await leerBase64(archivo) }
          : undefined,
      });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo titulo="Adjuntar a la entrada" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">Se guarda cifrado y solo lo ve quien tiene acceso clínico.</p>
          <Campo
            etiqueta="Título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            maxLength={150}
            error={campos.titulo}
            autoFocus
          />
          <Campo
            etiqueta="Archivo"
            type="file"
            accept={ACEPTA_ADJUNTO}
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            ayuda="PDF, imágenes, Word, Excel, PowerPoint, texto o audio. Hasta 20 MB."
            error={campos['archivo.nombre'] ?? campos['archivo.contenido']}
          />
          <div className="campo">
            <label htmlFor={idNota}>Nota (opcional si adjuntás un archivo)</label>
            <textarea
              id={idNota}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={10000}
              rows={3}
            />
            {campos.texto && <small className="error-campo">{campos.texto}</small>}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function DialogoArchivar({
  pacienteId,
  entrada,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  entrada: EntradaHistorial;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const idMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      await api('POST', `/pacientes/${pacienteId}/historial/entradas/${entrada.id}/archivar`, {
        motivo,
      });
      await alGuardado();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo archivar'));
    }
  }
  return (
    <Dialogo titulo="Archivar entrada" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p>
            La entrada deja de verse en la cronología, pero no se borra: se conserva con todas sus
            versiones y se puede consultar con “Ver archivadas”.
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
            <button type="submit" className="boton peligro">
              Archivar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

// ---------------------------------------------------------------------------------------------
// Plan terapéutico (RF-33)
// ---------------------------------------------------------------------------------------------

function SeccionPlan({
  pacienteId,
  soloLectura,
  alGuardar,
}: {
  pacienteId: string;
  soloLectura: boolean;
  alGuardar: () => Promise<void>;
}) {
  const [datos, setDatos] = useState<PlanDelPaciente | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [version, setVersion] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api<PlanDelPaciente>('GET', `/pacientes/${pacienteId}/historial/plan`));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar el plan terapéutico'));
    }
  }, [pacienteId]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (error) return <Alerta>{error}</Alerta>;
  if (!datos) return null;
  const plan = datos.plan;
  const puedeGuardar = datos.puedeGuardar && !soloLectura;
  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Plan terapéutico</h2>
        {puedeGuardar && (
          <button className="boton" onClick={() => setEditando(true)}>
            {plan ? 'Actualizar plan' : 'Crear plan'}
          </button>
        )}
      </div>
      {!plan ? (
        <p className="vacio">Todavía no tiene plan terapéutico.</p>
      ) : (
        <>
          <p className="texto-clinico">{plan.resumen}</p>
          {plan.objetivos.length > 0 && (
            <ul className="objetivos">
              {plan.objetivos.map((o, i) => (
                <li key={i}>
                  <span>{o.descripcion}</span>
                  <em className={`etiqueta objetivo-${o.estado.toLowerCase()}`}>
                    {ETIQUETA_ESTADO_OBJETIVO[o.estado]}
                  </em>
                </li>
              ))}
            </ul>
          )}
          {plan.fechaRevision &&
            (plan.revisionVencida ? (
              <Alerta tipo="aviso">
                La revisión del plan estaba prevista para el {fechaCorta(plan.fechaRevision)}.
              </Alerta>
            ) : (
              <p className="ayuda">Próxima revisión: {fechaCorta(plan.fechaRevision)}</p>
            ))}
          <p className="ayuda">
            Versión {plan.version} · {formatearFechaHora(plan.actualizadoEn)} ·{' '}
            {plan.actualizadoPor}
          </p>
          {plan.versiones.length > 1 && (
            <details className="versiones-plan">
              <summary>Versiones anteriores</summary>
              <ul className="lista-simple">
                {plan.versiones.slice(1).map((v) => (
                  <li key={v.numero}>
                    <span>
                      Versión {v.numero} · {formatearFechaHora(v.creadaEn)} · {v.autor}
                      {v.admisionId ? ' · plan inicial de la admisión' : ''}
                      {v.motivo && !v.admisionId ? ` · ${v.motivo}` : ''}
                    </span>
                    <button className="enlace" onClick={() => setVersion(v.numero)}>
                      Ver
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {editando && (
        <DialogoPlan
          pacienteId={pacienteId}
          plan={plan}
          alCerrar={() => setEditando(false)}
          alGuardado={async () => {
            setEditando(false);
            await cargar();
            await alGuardar();
          }}
        />
      )}
      {version !== null && (
        <DialogoVersionPlan
          pacienteId={pacienteId}
          numero={version}
          alCerrar={() => setVersion(null)}
        />
      )}
    </section>
  );
}

function DialogoPlan({
  pacienteId,
  plan,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  plan: PlanDelPaciente['plan'];
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const idResumen = useId();
  const idMotivo = useId();
  const [resumen, setResumen] = useState(plan?.resumen ?? '');
  const [objetivos, setObjetivos] = useState<ObjetivoPlan[]>(plan?.objetivos ?? []);
  const [fechaRevision, setFechaRevision] = useState(plan?.fechaRevision ?? '');
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (i: number, o: Partial<ObjetivoPlan>) =>
    setObjetivos(objetivos.map((x, j) => (j === i ? { ...x, ...o } : x)));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setGuardando(true);
    try {
      await api('PUT', `/pacientes/${pacienteId}/historial/plan`, {
        resumen,
        objetivos: objetivos.filter((o) => o.descripcion.trim()),
        fechaRevision: fechaRevision || null,
        motivo: motivo || undefined,
        versionBase: plan?.version,
      });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar el plan'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo
      titulo={plan ? 'Actualizar plan terapéutico' : 'Crear plan terapéutico'}
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {plan && (
            <p className="ayuda">
              Se guarda como versión {plan.version + 1}; las anteriores se conservan.
            </p>
          )}
          <div className="campo">
            <label htmlFor={idResumen}>Resumen y enfoque</label>
            <textarea
              id={idResumen}
              value={resumen}
              onChange={(e) => setResumen(e.target.value)}
              maxLength={4000}
              rows={5}
              autoFocus
              aria-invalid={campos.resumen ? true : undefined}
            />
            {campos.resumen && <small className="error-campo">{campos.resumen}</small>}
          </div>
          <fieldset className="grupo-campos">
            <legend>Objetivos</legend>
            {objetivos.length === 0 && <p className="ayuda">Sin objetivos cargados.</p>}
            {objetivos.map((o, i) => (
              <div key={i} className="fila-objetivo">
                <input
                  aria-label={`Objetivo ${i + 1}`}
                  value={o.descripcion}
                  onChange={(e) => cambiar(i, { descripcion: e.target.value })}
                  maxLength={500}
                />
                <select
                  aria-label={`Estado del objetivo ${i + 1}`}
                  value={o.estado}
                  onChange={(e) => cambiar(i, { estado: e.target.value as EstadoObjetivo })}
                >
                  {ESTADOS_OBJETIVO.map((e) => (
                    <option key={e} value={e}>
                      {ETIQUETA_ESTADO_OBJETIVO[e]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="enlace peligro"
                  onClick={() => setObjetivos(objetivos.filter((_, j) => j !== i))}
                >
                  Quitar
                </button>
              </div>
            ))}
            {Object.entries(campos)
              .filter(([k]) => k.startsWith('objetivos'))
              .map(([k, m]) => (
                <small key={k} className="error-campo">
                  {m}
                </small>
              ))}
            <button
              type="button"
              className="enlace"
              onClick={() => setObjetivos([...objetivos, { descripcion: '', estado: 'PENDIENTE' }])}
            >
              + Agregar objetivo
            </button>
          </fieldset>
          <div className="dos-columnas">
            <Campo
              etiqueta="Próxima revisión (opcional)"
              type="date"
              value={fechaRevision}
              onChange={(e) => setFechaRevision(e.target.value)}
              error={campos.fechaRevision}
            />
            {plan && (
              <div className="campo">
                <label htmlFor={idMotivo}>Motivo del cambio (opcional)</label>
                <input
                  id={idMotivo}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  maxLength={500}
                />
              </div>
            )}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function DialogoVersionPlan({
  pacienteId,
  numero,
  alCerrar,
}: {
  pacienteId: string;
  numero: number;
  alCerrar: () => void;
}) {
  const [v, setV] = useState<VersionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<VersionPlan>('GET', `/pacientes/${pacienteId}/historial/plan/versiones/${numero}`).then(
      setV,
      (err) => setError(mensajeDe(err, 'No se pudo cargar la versión')),
    );
  }, [pacienteId, numero]);
  return (
    <Dialogo titulo={`Plan terapéutico · versión ${numero}`} alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <>
          {error && <Alerta>{error}</Alerta>}
          {!v && !error && <Cargando />}
          {v && (
            <>
              <p className="ayuda">
                {formatearFechaHora(v.creadaEn)} · {v.autor}
                {v.motivo ? ` · ${v.motivo}` : ''}
              </p>
              <p className="texto-clinico">{v.resumen}</p>
              {v.objetivos.length > 0 && (
                <ul className="objetivos">
                  {v.objetivos.map((o, i) => (
                    <li key={i}>
                      <span>{o.descripcion}</span>
                      <em className="etiqueta">{ETIQUETA_ESTADO_OBJETIVO[o.estado]}</em>
                    </li>
                  ))}
                </ul>
              )}
              {v.fechaRevision && (
                <p className="ayuda">Revisión prevista: {fechaCorta(v.fechaRevision)}</p>
              )}
            </>
          )}
          <div className="botones-dialogo">
            <button className="boton" onClick={cerrar}>
              Cerrar
            </button>
          </div>
        </>
      )}
    </Dialogo>
  );
}

// ---------------------------------------------------------------------------------------------
// Sin acceso: pedido de emergencia (RF-07, CU-13)
// ---------------------------------------------------------------------------------------------

function SinAcceso({
  pacienteId,
  alConceder,
}: {
  pacienteId: string;
  alConceder: () => Promise<void>;
}) {
  const [pidiendo, setPidiendo] = useState(false);
  return (
    <>
      <p>
        <Link to="/centro/pacientes">← Pacientes</Link>
      </p>
      <h1>Historial clínico</h1>
      <Alerta tipo="info">
        No tenés asignado a este paciente, o no existe. Si necesitás leer su historial por una
        urgencia, podés pedir un acceso de emergencia: es de solo lectura, vence solo y queda
        registrado con tu usuario y el motivo.
      </Alerta>
      <p>
        <button className="boton" onClick={() => setPidiendo(true)}>
          Pedir acceso de emergencia
        </button>
      </p>
      {pidiendo && (
        <DialogoEmergencia
          pacienteId={pacienteId}
          alCerrar={() => setPidiendo(false)}
          alConceder={async () => {
            setPidiendo(false);
            await alConceder();
          }}
        />
      )}
    </>
  );
}

export function DialogoEmergencia({
  pacienteId,
  nombre,
  alCerrar,
  alConceder,
}: {
  pacienteId: string;
  nombre?: string;
  alCerrar: () => void;
  alConceder: () => Promise<void> | void;
}) {
  const idMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setEnviando(true);
    try {
      await api('POST', `/pacientes/${pacienteId}/historial/emergencia`, { motivo });
      await alConceder();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo conceder el acceso'));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Dialogo
      titulo={nombre ? `Acceso de emergencia · ${nombre}` : 'Acceso de emergencia'}
      alCerrar={alCerrar}
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">
            Lectura temporal del historial, sin poder escribir ni exportar. El pedido y cada lectura
            quedan registrados en la auditoría con tu usuario.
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
              aria-invalid={campos.motivo ? true : undefined}
            />
            {campos.motivo && <small className="error-campo">{campos.motivo}</small>}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={enviando}>
              {enviando ? 'Pidiendo…' : 'Pedir acceso'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
