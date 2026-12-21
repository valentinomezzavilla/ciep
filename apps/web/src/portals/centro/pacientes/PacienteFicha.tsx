import {
  ETIQUETA_TIPO_FINANCIADOR,
  ETIQUETA_TIPO_VINCULO,
  PORTALES,
  RECURSOS,
  TIPOS_VINCULO,
  formatearFecha,
  type CoberturaListada,
  type FinanciadorDetalle,
  type PacienteDetalle,
  type PersonaResumen,
  type VinculoListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import {
  CamposPersona,
  normalizarForm,
  personaVacia,
  type PersonaForm,
} from '../../../shared/ui/CamposPersona';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { TurnosDelPaciente } from '../agenda/TurnosDelPaciente';
import { AsistenciaPaciente } from './AsistenciaPaciente';
import { AdjuntarOtros } from './Adjuntos';
import { DialogoPaciente } from './PacientesPage';

const fechaCorta = (iso: string) => formatearFecha(new Date(`${iso}T12:00:00-03:00`));

/** Ficha del paciente: datos administrativos, vínculos (A2), coberturas (A5) y adjuntos (D-043). Abrirla queda auditado. */
export function PacienteFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [p, setP] = useState<PacienteDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [archivando, setArchivando] = useState(false);
  const [motivo, setMotivo] = useState('');

  const editar = puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'editar');
  const archivar = puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'archivar');

  const cargar = useCallback(async () => {
    try {
      setP(await api<PacienteDetalle>('GET', `/pacientes/${id}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la ficha');
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function cambiarArchivo(accion: 'archivar' | 'reactivar') {
    try {
      setP(
        await api<PacienteDetalle>(
          'POST',
          `/pacientes/${id}/${accion}`,
          accion === 'archivar' ? { motivo } : undefined,
        ),
      );
      setArchivando(false);
      setMotivo('');
      setMensaje(
        accion === 'archivar'
          ? 'Paciente archivado. Su información se conserva.'
          : 'Paciente reactivado.',
      );
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  if (error && !p) return <Alerta>{error}</Alerta>;
  if (!p) return <Cargando />;
  const d = p.datos;

  return (
    <>
      <p>
        <Link to="/centro/pacientes">← Pacientes</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {d.apellido}, {d.nombre}
          {p.archivado && <em className="etiqueta"> archivado</em>}
        </h1>
        <div className="acciones-inicio">
          {puede(PORTALES.CENTRO, RECURSOS.HISTORIAL_CLINICO, 'ver') && (
            <Link className="boton primario" to={`/centro/pacientes/${d.id}/historial`}>
              Historial clínico
            </Link>
          )}
          {editar && !p.archivado && (
            <button className="boton" onClick={() => setEditando(true)}>
              Editar ficha
            </button>
          )}
          {archivar && !p.archivado && (
            <button className="boton" onClick={() => setArchivando(true)}>
              Archivar
            </button>
          )}
          {archivar && p.archivado && (
            <button className="boton" onClick={() => void cambiarArchivo('reactivar')}>
              Reactivar
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {p.archivado && (
        <Alerta tipo="info">
          Paciente archivado{p.motivoArchivo ? `: ${p.motivoArchivo}` : ''}. Para modificarlo hay
          que reactivarlo.
        </Alerta>
      )}
      {p.esMenor && !p.tieneResponsableLegalVigente && !p.archivado && (
        <Alerta tipo="info">
          Es menor de edad y todavía no tiene un responsable legal vigente. Se necesita para
          completar el ingreso.
        </Alerta>
      )}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Documento</dt>
          <dd>{d.documentoNumero ? `${d.documentoTipo} ${d.documentoNumero}` : '—'}</dd>
          <dt>Nacimiento</dt>
          <dd>
            {d.fechaNacimiento ? fechaCorta(d.fechaNacimiento) : '—'}
            {p.esMenor === true && <em className="etiqueta"> menor de edad</em>}
          </dd>
          <dt>Correo</dt>
          <dd>{d.email || '—'}</dd>
          <dt>Teléfono</dt>
          <dd>{d.telefono || '—'}</dd>
          <dt>Domicilio</dt>
          <dd>{d.domicilio || '—'}</dd>
          <dt>Institución educativa</dt>
          <dd>
            {p.institucion ? p.institucion.nombre : '—'}
            {p.institucion?.archivada && <em className="etiqueta"> archivada</em>}
            {p.institucionEducativa && (
              <small className="ayuda"> · dato anterior: {p.institucionEducativa}</small>
            )}
          </dd>
          <dt>Observaciones</dt>
          <dd>{p.observaciones || '—'}</dd>
        </dl>
      </section>

      {puede(PORTALES.CENTRO, RECURSOS.ASISTENCIA, 'ver') && (
        <AsistenciaPaciente pacienteId={d.id} />
      )}
      <TurnosDelPaciente paciente={d} editable={!p.archivado} />
      <Vinculos paciente={p} editable={editar && !p.archivado} alCambiar={cargar} />
      <Coberturas paciente={p} editable={editar && !p.archivado} alCambiar={cargar} />
      <AdjuntarOtros pacienteId={d.id} editable={!p.archivado} />

      {editando && (
        <DialogoPaciente
          paciente={p}
          alCerrar={() => setEditando(false)}
          alGuardado={async (nuevo) => {
            setP(nuevo);
            setEditando(false);
            setMensaje('Ficha actualizada.');
          }}
        />
      )}
      {archivando && (
        <Dialogo titulo="Archivar paciente" alCerrar={() => setArchivando(false)}>
          {(cerrar) => (
            <>
              <p>
                El paciente deja de aparecer en el listado, pero toda su información se conserva y
                se puede reactivar.
              </p>
              <Campo
                etiqueta="Motivo (opcional)"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                autoFocus
              />
              <div className="botones-dialogo">
                <button className="boton" onClick={cerrar}>
                  Cancelar
                </button>
                <button className="boton primario" onClick={() => void cambiarArchivo('archivar')}>
                  Archivar
                </button>
              </div>
            </>
          )}
        </Dialogo>
      )}
    </>
  );
}

function Vinculos({
  paciente,
  editable,
  alCambiar,
}: {
  paciente: PacienteDetalle;
  editable: boolean;
  alCambiar: () => Promise<void>;
}) {
  const [agregando, setAgregando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finalizar(v: VinculoListado) {
    try {
      await api('POST', `/pacientes/${paciente.datos.id}/vinculos/${v.id}/finalizar`, {});
      await alCambiar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo finalizar');
    }
  }
  async function marcar(v: VinculoListado, cambio: Record<string, boolean>) {
    try {
      await api('PATCH', `/pacientes/${paciente.datos.id}/vinculos/${v.id}`, cambio);
      await alCambiar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    }
  }

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Responsables y vínculos</h2>
        {editable && (
          <button className="boton" onClick={() => setAgregando(true)}>
            Agregar vínculo
          </button>
        )}
      </div>
      {error && <Alerta>{error}</Alerta>}
      {paciente.vinculos.length === 0 ? (
        <p className="vacio">Sin vínculos cargados.</p>
      ) : (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Persona</th>
                <th>Vínculo</th>
                <th>Marcas</th>
                <th>Vigencia</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paciente.vinculos.map((v) => (
                <tr key={v.id} className={v.vigente ? undefined : 'fila-archivada'}>
                  <td>
                    {v.persona.apellido}, {v.persona.nombre}
                    <div className="ayuda">
                      {[v.persona.telefono, v.persona.email].filter(Boolean).join(' · ') ||
                        'Sin contacto'}
                    </div>
                  </td>
                  <td>
                    {ETIQUETA_TIPO_VINCULO[v.tipoVinculo as keyof typeof ETIQUETA_TIPO_VINCULO] ??
                      v.tipoVinculo}
                  </td>
                  <td>
                    {(
                      [
                        ['esResponsableLegal', 'Responsable legal'],
                        ['esResponsablePago', 'Responsable de pago'],
                        ['accedePortal', 'Accede al portal'],
                        ['recibeAvisos', 'Recibe avisos'],
                      ] as const
                    ).map(([campo, etiqueta]) => (
                      <label key={campo} className="casilla casilla-chica">
                        <input
                          type="checkbox"
                          checked={v[campo]}
                          disabled={!editable || !v.vigente}
                          onChange={(e) => void marcar(v, { [campo]: e.target.checked })}
                        />
                        {etiqueta}
                      </label>
                    ))}
                  </td>
                  <td>
                    {fechaCorta(v.desde)} – {v.hasta ? fechaCorta(v.hasta) : 'vigente'}
                  </td>
                  <td className="acciones">
                    {editable && v.vigente && (
                      <button className="enlace peligro" onClick={() => void finalizar(v)}>
                        Finalizar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {agregando && (
        <DialogoVinculo
          pacienteId={paciente.datos.id}
          alCerrar={() => setAgregando(false)}
          alGuardado={async () => {
            setAgregando(false);
            await alCambiar();
          }}
        />
      )}
    </section>
  );
}

function DialogoVinculo({
  pacienteId,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const [modo, setModo] = useState<'existente' | 'nueva'>('nueva');
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<PersonaResumen[]>([]);
  const [elegida, setElegida] = useState<PersonaResumen | null>(null);
  const [persona, setPersona] = useState<PersonaForm>(personaVacia());
  const [tipoVinculo, setTipoVinculo] = useState('MADRE');
  const [marcas, setMarcas] = useState({
    esResponsableLegal: true,
    esResponsablePago: false,
    accedePortal: false,
    recibeAvisos: true,
  });
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [existentes, setExistentes] = useState<PersonaResumen[] | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (modo !== 'existente' || busqueda.trim().length < 3) return;
    const t = setTimeout(
      () =>
        void api<PersonaResumen[]>(
          'GET',
          `/pacientes/personas/buscar?q=${encodeURIComponent(busqueda.trim())}`,
        ).then(setResultados, () => setResultados([])),
      300,
    );
    return () => clearTimeout(t);
  }, [busqueda, modo]);

  async function guardar(confirmarDuplicado: boolean) {
    setError(null);
    setGuardando(true);
    try {
      const comun = { tipoVinculo, ...marcas };
      const cuerpo =
        modo === 'existente'
          ? { ...comun, personaId: elegida?.id }
          : { ...comun, persona: normalizarForm(persona), confirmarDuplicado };
      await api('POST', `/pacientes/${pacienteId}/vinculos`, cuerpo);
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.codigo === 'PERSONA_EXISTENTE') {
        setExistentes((err.extra?.candidatos as PersonaResumen[]) ?? []);
      } else {
        if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
        setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
      }
    } finally {
      setGuardando(false);
    }
  }

  const marca = (campo: keyof typeof marcas, etiqueta: string) => (
    <label className="casilla">
      <input
        type="checkbox"
        checked={marcas[campo]}
        onChange={(e) => setMarcas({ ...marcas, [campo]: e.target.checked })}
      />
      {etiqueta}
    </label>
  );

  return (
    <Dialogo titulo="Agregar vínculo" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setExistentes(null);
            void guardar(false);
          }}
          noValidate
        >
          {error && <Alerta>{error}</Alerta>}
          <div className="pestanas" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'nueva'}
              className={modo === 'nueva' ? 'activa' : ''}
              onClick={() => setModo('nueva')}
            >
              Persona nueva
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'existente'}
              className={modo === 'existente' ? 'activa' : ''}
              onClick={() => setModo('existente')}
            >
              Persona ya cargada
            </button>
          </div>
          {existentes && (
            <Alerta tipo="info">
              <strong>Ya hay una persona con ese documento.</strong> Usala en lugar de cargarla de
              nuevo:
              <ul className="lista-simple">
                {existentes.map((c) => (
                  <li key={c.id}>
                    <span>
                      {c.apellido}, {c.nombre} · {c.documentoTipo} {c.documentoNumero}
                    </span>
                    <button
                      type="button"
                      className="enlace"
                      onClick={() => {
                        setElegida(c);
                        setModo('existente');
                        setExistentes(null);
                      }}
                    >
                      Usar esta persona
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="boton" onClick={() => void guardar(true)}>
                Es otra persona, cargar igual
              </button>
            </Alerta>
          )}
          {modo === 'nueva' ? (
            <CamposPersona
              valor={persona}
              alCambiar={setPersona}
              errores={Object.fromEntries(
                Object.entries(campos).map(([k, v]) => [k.replace('persona.', ''), v]),
              )}
            />
          ) : (
            <>
              <Campo
                etiqueta="Buscar por nombre o documento"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                ayuda="Escribí al menos 3 caracteres"
                autoFocus
              />
              {elegida && (
                <Alerta tipo="ok">
                  Elegida: {elegida.apellido}, {elegida.nombre}
                </Alerta>
              )}
              <ul className="lista-simple">
                {resultados.map((r) => (
                  <li key={r.id}>
                    <span>
                      {r.apellido}, {r.nombre} ·{' '}
                      {r.documentoNumero
                        ? `${r.documentoTipo} ${r.documentoNumero}`
                        : 'sin documento'}
                    </span>
                    <button type="button" className="enlace" onClick={() => setElegida(r)}>
                      Elegir
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="campo">
            <label htmlFor="vin-tipo">Vínculo con el paciente</label>
            <select
              id="vin-tipo"
              value={tipoVinculo}
              onChange={(e) => setTipoVinculo(e.target.value)}
            >
              {TIPOS_VINCULO.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_VINCULO[t]}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend>Marcas</legend>
            {marca('esResponsableLegal', 'Es responsable legal')}
            {marca('esResponsablePago', 'Es responsable de pago')}
            {marca('accedePortal', 'Accede al portal de familias (cuando exista)')}
            {marca('recibeAvisos', 'Recibe avisos')}
          </fieldset>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button
              type="submit"
              className="boton primario"
              disabled={guardando || (modo === 'existente' && !elegida)}
            >
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function Coberturas({
  paciente,
  editable,
  alCambiar,
}: {
  paciente: PacienteDetalle;
  editable: boolean;
  alCambiar: () => Promise<void>;
}) {
  const { puede } = useAuth();
  const [agregando, setAgregando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finalizar(c: CoberturaListada) {
    try {
      await api('POST', `/pacientes/${paciente.datos.id}/coberturas/${c.id}/finalizar`, {});
      await alCambiar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo finalizar');
    }
  }

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Coberturas</h2>
        {editable && puede(PORTALES.CENTRO, RECURSOS.FINANCIADORES, 'ver') && (
          <button className="boton" onClick={() => setAgregando(true)}>
            Agregar cobertura
          </button>
        )}
      </div>
      {error && <Alerta>{error}</Alerta>}
      {paciente.coberturas.length === 0 ? (
        <p className="vacio">Sin coberturas cargadas.</p>
      ) : (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Financiador</th>
                <th>Plan</th>
                <th>Afiliado</th>
                <th>Vigencia</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paciente.coberturas.map((c) => (
                <tr key={c.id} className={c.vigente ? undefined : 'fila-archivada'}>
                  <td>
                    {c.financiador.nombre}
                    <div className="ayuda">{ETIQUETA_TIPO_FINANCIADOR[c.financiador.tipo]}</div>
                  </td>
                  <td>{c.plan || '—'}</td>
                  <td>{c.numeroAfiliado || '—'}</td>
                  <td>
                    {fechaCorta(c.vigenteDesde)} –{' '}
                    {c.vigenteHasta ? fechaCorta(c.vigenteHasta) : 'sin fin'}
                    {c.vigente && <em className="etiqueta"> vigente</em>}
                  </td>
                  <td className="acciones">
                    {editable && (c.vigente || !c.vigenteHasta) && (
                      <button className="enlace peligro" onClick={() => void finalizar(c)}>
                        Finalizar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {agregando && (
        <DialogoCobertura
          pacienteId={paciente.datos.id}
          alCerrar={() => setAgregando(false)}
          alGuardado={async () => {
            setAgregando(false);
            await alCambiar();
          }}
        />
      )}
    </section>
  );
}

function DialogoCobertura({
  pacienteId,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const [financiadores, setFinanciadores] = useState<FinanciadorDetalle[]>([]);
  const [financiadorId, setFinanciadorId] = useState('');
  const [plan, setPlan] = useState('');
  const [numeroAfiliado, setNumeroAfiliado] = useState('');
  const [vigenteDesde, setVigenteDesde] = useState('');
  const [vigenteHasta, setVigenteHasta] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    void api<FinanciadorDetalle[]>('GET', '/financiadores').then(setFinanciadores, () => undefined);
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await api('POST', `/pacientes/${pacienteId}/coberturas`, {
        financiadorId,
        plan,
        numeroAfiliado,
        vigenteDesde,
        vigenteHasta,
      });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo titulo="Agregar cobertura" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor="cob-fin">Financiador</label>
            <select
              id="cob-fin"
              value={financiadorId}
              onChange={(e) => setFinanciadorId(e.target.value)}
            >
              <option value="">Elegí un financiador</option>
              {financiadores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nombre} · {ETIQUETA_TIPO_FINANCIADOR[f.tipo]}
                </option>
              ))}
            </select>
            {campos.financiadorId && <small className="error-campo">{campos.financiadorId}</small>}
          </div>
          <div className="dos-columnas">
            <Campo
              etiqueta="Plan (opcional)"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              error={campos.plan}
            />
            <Campo
              etiqueta="Número de afiliado (opcional)"
              value={numeroAfiliado}
              onChange={(e) => setNumeroAfiliado(e.target.value)}
              error={campos.numeroAfiliado}
            />
          </div>
          <div className="dos-columnas">
            <Campo
              etiqueta="Vigente desde"
              type="date"
              value={vigenteDesde}
              onChange={(e) => setVigenteDesde(e.target.value)}
              error={campos.vigenteDesde}
            />
            <Campo
              etiqueta="Vigente hasta (opcional)"
              type="date"
              value={vigenteHasta}
              onChange={(e) => setVigenteHasta(e.target.value)}
              error={campos.vigenteHasta}
            />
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
