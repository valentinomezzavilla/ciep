import {
  ESTADOS_PROFESIONAL,
  ETIQUETA_TIPO_PROFESIONAL,
  PORTALES,
  RECURSOS,
  TIPOS_PROFESIONAL,
  type Especialidad,
  type Pagina,
  type ProfesionalDetalle,
  type ProfesionalListado,
  type TipoProfesional,
  type UsuarioListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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

/** RF-10 · RF-13 · CU-03: listar, buscar y crear profesionales. */
export function ProfesionalesPage() {
  const { puede } = useAuth();
  const [q, setQ] = useState('');
  const [especialidadId, setEspecialidadId] = useState('');
  const [tipo, setTipo] = useState('');
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<ProfesionalListado> | null>(null);
  const [especialidades, setEspecialidades] = useState<Especialidad[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [verEsp, setVerEsp] = useState(false);

  const crear = puede(PORTALES.CENTRO, RECURSOS.PROFESIONALES, 'crear');

  const cargarEspecialidades = useCallback(async () => {
    try {
      setEspecialidades(await api<Especialidad[]>('GET', '/profesionales/especialidades'));
    } catch {
      /* el filtro queda vacío */
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void cargarEspecialidades(), 0);
    return () => clearTimeout(t);
  }, [cargarEspecialidades]);

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({ pagina: String(pagina), porPagina: '15' });
    for (const [k, v] of Object.entries({ q: q.trim(), especialidadId, tipo, estado }))
      if (v) params.set(k, v);
    try {
      setDatos(await api<Pagina<ProfesionalListado>>('GET', `/profesionales?${params}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la lista');
    }
  }, [pagina, q, especialidadId, tipo, estado]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  const filtrar = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPagina(1);
  };

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Profesionales</h1>
        <div className="acciones-inicio">
          {crear && (
            <button className="boton" onClick={() => setVerEsp(true)}>
              Especialidades
            </button>
          )}
          {crear && (
            <button className="boton primario" onClick={() => setNuevo(true)}>
              Nuevo profesional
            </button>
          )}
        </div>
      </div>
      <div className="filtros filtros-auditoria">
        <input
          type="search"
          placeholder="Buscar por nombre"
          aria-label="Buscar profesionales"
          value={q}
          onChange={(e) => filtrar(setQ)(e.target.value)}
        />
        <select
          aria-label="Especialidad"
          value={especialidadId}
          onChange={(e) => filtrar(setEspecialidadId)(e.target.value)}
        >
          <option value="">Todas las especialidades</option>
          {especialidades.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
        <select aria-label="Tipo" value={tipo} onChange={(e) => filtrar(setTipo)(e.target.value)}>
          <option value="">Centro y DAI</option>
          {TIPOS_PROFESIONAL.map((t) => (
            <option key={t} value={t}>
              {ETIQUETA_TIPO_PROFESIONAL[t]}
            </option>
          ))}
        </select>
        <select
          aria-label="Estado"
          value={estado}
          onChange={(e) => filtrar(setEstado)(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {ESTADOS_PROFESIONAL.map((s) => (
            <option key={s} value={s}>
              {s === 'ACTIVO' ? 'Activos' : 'Inactivos'}
            </option>
          ))}
        </select>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!datos && !error && <Cargando />}
      {datos && (
        <>
          <div className="tabla-contenedor">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Tipo</th>
                  <th>Especialidades</th>
                  <th>Estado</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="vacio">
                      No hay profesionales que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
                {datos.items.map((p) => (
                  <tr key={p.id} className={p.estado === 'ACTIVO' ? undefined : 'fila-archivada'}>
                    <td>
                      {p.apellido}, {p.nombre}
                    </td>
                    <td>{ETIQUETA_TIPO_PROFESIONAL[p.tipo]}</td>
                    <td>{p.especialidades.map((e) => e.nombre).join(', ') || '—'}</td>
                    <td>{p.estado === 'ACTIVO' ? 'Activo' : 'Inactivo'}</td>
                    <td className="acciones">
                      <Link to={`/centro/profesionales/${p.id}`}>Ver ficha</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'profesional' : 'profesionales'}
            </span>
            <button
              className="boton"
              disabled={pagina <= 1}
              onClick={() => setPagina((p) => p - 1)}
            >
              Anterior
            </button>
            <span>Página {datos.pagina}</span>
            <button
              className="boton"
              disabled={datos.pagina * datos.porPagina >= datos.total}
              onClick={() => setPagina((p) => p + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
      {nuevo && (
        <DialogoProfesional
          especialidades={especialidades}
          alCerrar={() => setNuevo(false)}
          alGuardado={async () => {
            setNuevo(false);
            setMensaje('Profesional creado.');
            await cargar();
          }}
        />
      )}
      {verEsp && (
        <DialogoEspecialidades
          alCerrar={() => {
            setVerEsp(false);
            void cargarEspecialidades();
          }}
        />
      )}
    </>
  );
}

/** Alta (sin `profesional`) o edición de la ficha. Con `soloContacto` solo se editan correo, teléfono y domicilio. */
export function DialogoProfesional({
  profesional,
  especialidades,
  soloContacto = false,
  alCerrar,
  alGuardado,
}: {
  profesional?: ProfesionalDetalle;
  especialidades: Especialidad[];
  soloContacto?: boolean;
  alCerrar: () => void;
  alGuardado: (p: ProfesionalDetalle) => Promise<void>;
}) {
  const { puede } = useAuth();
  const d = profesional?.datos;
  const [persona, setPersona] = useState<PersonaForm>(
    d
      ? {
          nombre: d.nombre,
          apellido: d.apellido,
          documentoTipo: d.documentoTipo ?? 'DNI',
          documentoNumero: d.documentoNumero ?? '',
          fechaNacimiento: d.fechaNacimiento ?? '',
          email: d.email ?? '',
          telefono: d.telefono ?? '',
          domicilio: d.domicilio ?? '',
        }
      : personaVacia(),
  );
  const [matricula, setMatricula] = useState(profesional?.matricula ?? '');
  const [tipo, setTipo] = useState<TipoProfesional>(profesional?.tipo ?? 'CENTRO');
  const [espIds, setEspIds] = useState<string[]>(
    profesional?.especialidades.map((e) => e.id) ?? [],
  );
  const [usuarioId, setUsuarioId] = useState(profesional?.usuarioId ?? '');
  const [usuarios, setUsuarios] = useState<UsuarioListado[]>([]);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (soloContacto || !puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver')) return;
    void api<Pagina<UsuarioListado>>('GET', '/usuarios?porPagina=100&estado=ACTIVO').then(
      (p) => setUsuarios(p.items),
      () => undefined,
    );
  }, [soloContacto, puede]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      const p = normalizarForm(persona);
      const cuerpo = soloContacto
        ? { email: p.email, telefono: p.telefono, domicilio: p.domicilio }
        : {
            ...p,
            matricula,
            tipo,
            especialidadIds: espIds,
            // D-045: solo quien administra usuarios cambia el vínculo con un usuario.
            ...(puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver') && { usuarioId }),
          };
      const r = profesional
        ? await api<ProfesionalDetalle>('PATCH', `/profesionales/${profesional.id}`, cuerpo)
        : await api<ProfesionalDetalle>('POST', '/profesionales', cuerpo);
      await alGuardado(r);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  const alternar = (id: string) =>
    setEspIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Dialogo
      titulo={
        !profesional
          ? 'Nuevo profesional'
          : soloContacto
            ? 'Mis datos de contacto'
            : 'Editar profesional'
      }
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <CamposPersona
            valor={persona}
            alCambiar={setPersona}
            errores={campos}
            soloContacto={soloContacto}
          />
          {!soloContacto && (
            <>
              <div className="dos-columnas">
                <Campo
                  etiqueta="Matrícula"
                  value={matricula}
                  onChange={(e) => setMatricula(e.target.value)}
                  error={campos.matricula}
                />
                <div className="campo">
                  <label htmlFor="prof-tipo">Trabaja en</label>
                  <select
                    id="prof-tipo"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as TipoProfesional)}
                  >
                    {TIPOS_PROFESIONAL.map((t) => (
                      <option key={t} value={t}>
                        {ETIQUETA_TIPO_PROFESIONAL[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <fieldset>
                <legend>Especialidades</legend>
                {especialidades.length === 0 && (
                  <p className="ayuda">Todavía no hay especialidades cargadas.</p>
                )}
                {especialidades.map((e) => (
                  <label key={e.id} className="casilla">
                    <input
                      type="checkbox"
                      checked={espIds.includes(e.id)}
                      onChange={() => alternar(e.id)}
                    />
                    {e.nombre}
                  </label>
                ))}
                {campos.especialidadIds && (
                  <small className="error-campo">{campos.especialidadIds}</small>
                )}
              </fieldset>
              {usuarios.length > 0 && (
                <div className="campo">
                  <label htmlFor="prof-usuario">Usuario del sistema (opcional)</label>
                  <select
                    id="prof-usuario"
                    value={usuarioId}
                    onChange={(e) => setUsuarioId(e.target.value)}
                  >
                    <option value="">Sin usuario vinculado</option>
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.apellido}, {u.nombre} · {u.correo}
                      </option>
                    ))}
                  </select>
                  <small className="ayuda">
                    Habilita que el profesional vea su agenda y sus pacientes y edite su contacto.
                  </small>
                  {campos.usuarioId && <small className="error-campo">{campos.usuarioId}</small>}
                </div>
              )}
            </>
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

function DialogoEspecialidades({ alCerrar }: { alCerrar: () => void }) {
  const [lista, setLista] = useState<Especialidad[]>([]);
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLista(await api<Especialidad[]>('GET', '/profesionales/especialidades?todas=1'));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar().catch(() => undefined), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api('POST', '/profesionales/especialidades', { nombre });
      setNombre('');
      await cargar();
    } catch (err) {
      setError(
        err instanceof ErrorDeApi ? (err.campos?.nombre ?? err.message) : 'No se pudo agregar',
      );
    }
  }

  async function alternar(esp: Especialidad) {
    try {
      await api('PATCH', `/profesionales/especialidades/${esp.id}`, { activo: !esp.activo });
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cambiar');
    }
  }

  return (
    <Dialogo titulo="Especialidades" alCerrar={alCerrar}>
      {(cerrar) => (
        <>
          {error && <Alerta>{error}</Alerta>}
          <ul className="lista-simple">
            {lista.map((e) => (
              <li key={e.id} className={e.activo ? undefined : 'fila-archivada'}>
                {e.nombre}
                <button className="enlace" onClick={() => void alternar(e)}>
                  {e.activo ? 'Desactivar' : 'Reactivar'}
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={agregar} noValidate>
            <Campo
              etiqueta="Nueva especialidad"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
            <div className="botones-dialogo">
              <button type="button" className="boton" onClick={cerrar}>
                Cerrar
              </button>
              <button type="submit" className="boton primario">
                Agregar
              </button>
            </div>
          </form>
        </>
      )}
    </Dialogo>
  );
}
