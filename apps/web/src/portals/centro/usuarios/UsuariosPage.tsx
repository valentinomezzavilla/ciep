import {
  ESTADOS_USUARIO,
  PORTALES,
  RECURSOS,
  crearUsuarioSchema,
  formatearFechaHora,
  type AccesoInput,
  type Pagina,
  type PortalCatalogo,
  type RolCatalogo,
  type UsuarioListado,
} from '@ciep/shared';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { DialogoConfirmar } from '../../../shared/ui/Dialogo';

const ETIQUETA_ESTADO: Record<string, string> = {
  ACTIVO: 'Activo',
  PENDIENTE: 'Pendiente',
  INACTIVO: 'Inactivo',
};

/** RF-05: crear, editar y desactivar usuarios, asignando acceso y rol por portal. */
export function UsuariosPage() {
  const { puede, sesion } = useAuth();
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<UsuarioListado> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [portales, setPortales] = useState<PortalCatalogo[]>([]);
  const [roles, setRoles] = useState<RolCatalogo[]>([]);
  const [nuevo, setNuevo] = useState(false);
  const [editando, setEditando] = useState<UsuarioListado | null>(null);
  const [confirmar, setConfirmar] = useState<{
    titulo: string;
    texto: string;
    boton: string;
    ruta: string;
    listo: string;
  } | null>(null);

  const puedeCrear = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'crear');
  const puedeEditar = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'editar');
  const puedeArchivar = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'archivar');

  const cargar = useCallback(async () => {
    try {
      const params = new URLSearchParams({ pagina: String(pagina), porPagina: '15' });
      if (q.trim()) params.set('q', q.trim());
      if (estado) params.set('estado', estado);
      setDatos(await api<Pagina<UsuarioListado>>('GET', `/usuarios?${params}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la lista');
    }
  }, [pagina, q, estado]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  useEffect(() => {
    void Promise.all([
      api<PortalCatalogo[]>('GET', '/portales'),
      api<RolCatalogo[]>('GET', '/roles'),
    ])
      .then(([p, r]) => {
        setPortales(p);
        setRoles(r);
      })
      .catch(() => undefined);
  }, []);

  async function accion(descripcion: string, tarea: () => Promise<unknown>) {
    setMensaje(null);
    try {
      await tarea();
      setMensaje(descripcion);
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Usuarios</h1>
        {puedeCrear && (
          <button className="boton primario" onClick={() => setNuevo(true)}>
            Nuevo usuario
          </button>
        )}
      </div>

      <div className="filtros">
        <input
          type="search"
          placeholder="Buscar por nombre o correo"
          aria-label="Buscar usuarios"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPagina(1);
          }}
        />
        <select
          aria-label="Filtrar por estado"
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            setPagina(1);
          }}
        >
          <option value="">Todos los estados</option>
          {ESTADOS_USUARIO.map((e) => (
            <option key={e} value={e}>
              {ETIQUETA_ESTADO[e]}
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
                  <th>Correo</th>
                  <th>Estado</th>
                  <th>Accesos</th>
                  <th>Dos pasos</th>
                  <th>Último ingreso</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="vacio">
                      No hay usuarios que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
                {datos.items.map((u) => {
                  const esYo = u.id === sesion?.usuario.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        {u.apellido}, {u.nombre}
                        {esYo && <em className="etiqueta"> vos</em>}
                      </td>
                      <td>{u.correo}</td>
                      <td>
                        <span className={`estado estado-${u.estado.toLowerCase()}`}>
                          {ETIQUETA_ESTADO[u.estado]}
                        </span>
                      </td>
                      <td>
                        {u.accesos.length === 0
                          ? '—'
                          : u.accesos.map((a) => (
                              <div key={a.portal}>
                                <strong>{a.portal}</strong> · {a.rol}
                              </div>
                            ))}
                      </td>
                      <td>{u.segundoFactorActivo ? 'Activo' : '—'}</td>
                      <td>{formatearFechaHora(u.ultimoIngreso)}</td>
                      <td className="acciones">
                        {puedeEditar && !esYo && (
                          <button className="enlace" onClick={() => setEditando(u)}>
                            Accesos
                          </button>
                        )}
                        {puedeEditar && u.estado === 'PENDIENTE' && (
                          <button
                            className="enlace"
                            onClick={() =>
                              void accion('Invitación reenviada.', () =>
                                api('POST', `/usuarios/${u.id}/reenviar-invitacion`),
                              )
                            }
                          >
                            Reenviar invitación
                          </button>
                        )}
                        {puedeEditar && u.estado !== 'INACTIVO' && !esYo && (
                          <button
                            className="enlace"
                            onClick={() =>
                              void accion('Sesiones cerradas.', () =>
                                api('POST', `/usuarios/${u.id}/cerrar-sesiones`),
                              )
                            }
                          >
                            Cerrar sesiones
                          </button>
                        )}
                        {puedeEditar && u.segundoFactorActivo && !esYo && (
                          <button
                            className="enlace"
                            onClick={() =>
                              setConfirmar({
                                titulo: `¿Reiniciar los dos pasos de ${u.nombre} ${u.apellido}?`,
                                texto:
                                  'Se cierran sus sesiones y tendrá que activar la verificación de nuevo al ingresar.',
                                boton: 'Reiniciar',
                                ruta: `/usuarios/${u.id}/reiniciar-2fa`,
                                listo: 'Verificación en dos pasos reiniciada.',
                              })
                            }
                          >
                            Reiniciar dos pasos
                          </button>
                        )}
                        {puedeArchivar && u.estado !== 'INACTIVO' && !esYo && (
                          <button
                            className="enlace peligro"
                            onClick={() =>
                              setConfirmar({
                                titulo: `¿Desactivar a ${u.nombre} ${u.apellido}?`,
                                texto: 'Se cierran sus sesiones. Se puede reactivar.',
                                boton: 'Desactivar',
                                ruta: `/usuarios/${u.id}/desactivar`,
                                listo: 'Usuario desactivado.',
                              })
                            }
                          >
                            Desactivar
                          </button>
                        )}
                        {puedeEditar && u.estado === 'INACTIVO' && (
                          <button
                            className="enlace"
                            onClick={() =>
                              void accion('Usuario reactivado.', () =>
                                api('POST', `/usuarios/${u.id}/activar`),
                              )
                            }
                          >
                            Reactivar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'usuario' : 'usuarios'}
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

      {confirmar && (
        <DialogoConfirmar
          titulo={confirmar.titulo}
          texto={confirmar.texto}
          boton={confirmar.boton}
          alConfirmar={() => void accion(confirmar.listo, () => api('POST', confirmar.ruta))}
          alCerrar={() => setConfirmar(null)}
        />
      )}
      {nuevo && (
        <DialogoUsuario
          titulo="Nuevo usuario"
          portales={portales}
          roles={roles}
          alCerrar={() => setNuevo(false)}
          alGuardar={async (valores) => {
            const r = await api<{ usuario: UsuarioListado; invitacionEnviada: boolean }>(
              'POST',
              '/usuarios',
              valores,
            );
            setNuevo(false);
            setMensaje(
              r.invitacionEnviada
                ? 'Usuario creado. Le enviamos la invitación para definir su contraseña.'
                : 'Usuario creado, pero no se pudo enviar el correo. Usá "Reenviar invitación".',
            );
            await cargar();
          }}
        />
      )}
      {editando && (
        <DialogoUsuario
          titulo={`Accesos de ${editando.nombre} ${editando.apellido}`}
          portales={portales}
          roles={roles}
          usuario={editando}
          alCerrar={() => setEditando(null)}
          alGuardar={async (valores) => {
            await api('PUT', `/usuarios/${editando.id}/accesos`, { accesos: valores.accesos });
            setEditando(null);
            setMensaje('Accesos actualizados.');
            await cargar();
          }}
        />
      )}
    </>
  );
}

interface PropsDialogo {
  titulo: string;
  portales: PortalCatalogo[];
  roles: RolCatalogo[];
  usuario?: UsuarioListado;
  alCerrar: () => void;
  alGuardar: (valores: {
    correo: string;
    nombre: string;
    apellido: string;
    accesos: AccesoInput[];
  }) => Promise<void>;
}

/** Alta de usuario (sin `usuario`) o edición de sus accesos por portal (con `usuario`). */
function DialogoUsuario({ titulo, portales, roles, usuario, alCerrar, alGuardar }: PropsDialogo) {
  const ref = useRef<HTMLDialogElement>(null);
  const [correo, setCorreo] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [rolPorPortal, setRolPorPortal] = useState<Record<string, string>>(
    Object.fromEntries((usuario?.accesos ?? []).map((a) => [a.portal, a.rolId])),
  );
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const accesos = Object.entries(rolPorPortal)
      .filter(([, rolId]) => rolId)
      .map(([portal, rolId]) => ({ portal, rolId }));
    if (!usuario) {
      const v = crearUsuarioSchema.safeParse({ correo, nombre, apellido, accesos });
      if (!v.success) {
        setCampos(Object.fromEntries(v.error.issues.map((i) => [String(i.path[0]), i.message])));
        return;
      }
    }
    setCampos({});
    setGuardando(true);
    try {
      await alGuardar({ correo, nombre, apellido, accesos });
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <dialog ref={ref} className="dialogo" onClose={alCerrar} aria-labelledby="titulo-dialogo">
      <form onSubmit={enviar} noValidate>
        <h2 id="titulo-dialogo">{titulo}</h2>
        {error && <Alerta>{error}</Alerta>}
        {!usuario && (
          <>
            <Campo
              etiqueta="Correo"
              type="email"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              error={campos.correo}
              autoFocus
            />
            <div className="dos-columnas">
              <Campo
                etiqueta="Nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                error={campos.nombre}
              />
              <Campo
                etiqueta="Apellido"
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                error={campos.apellido}
              />
            </div>
          </>
        )}
        <fieldset>
          <legend>Acceso por portal</legend>
          {portales.map((p) => (
            <div className="campo fila" key={p.codigo}>
              <label htmlFor={`rol-${p.codigo}`}>
                {p.nombre}
                {!p.disponible && <em className="etiqueta"> Próximamente</em>}
              </label>
              <select
                id={`rol-${p.codigo}`}
                value={rolPorPortal[p.codigo] ?? ''}
                onChange={(e) => setRolPorPortal({ ...rolPorPortal, [p.codigo]: e.target.value })}
              >
                <option value="">Sin acceso</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {campos.accesos && <small className="error-campo">{campos.accesos}</small>}
        </fieldset>
        {!usuario && (
          <p className="ayuda">
            El usuario recibe un correo con un enlace para definir su contraseña (vence en 72
            horas).
          </p>
        )}
        <div className="botones-dialogo">
          <button type="button" className="boton" onClick={() => ref.current?.close()}>
            Cancelar
          </button>
          <button type="submit" className="boton primario" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
