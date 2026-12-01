import {
  ACCIONES,
  PORTALES,
  RECURSOS,
  crearRolSchema,
  type Accion,
  type Alcance,
  type PermisoAsignado,
  type RecursoDelCatalogo,
  type RolDetalle,
} from '@ciep/shared';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';

const ETIQUETA_ACCION: Record<Accion, string> = {
  ver: 'Ver',
  crear: 'Crear',
  editar: 'Editar',
  archivar: 'Archivar',
};

/** Roles que siempre exigen el segundo factor (A10): la casilla queda fija. */
const ROLES_CON_2FA_FIJO = ['ADMINISTRADOR', 'DIRECCION'];

/** RF-06: roles editables con permisos por recurso y acción (sección 11 de la doc, ajuste A1). */
export function RolesPage() {
  const { puede, sesion } = useAuth();
  const [roles, setRoles] = useState<RolDetalle[] | null>(null);
  const [catalogo, setCatalogo] = useState<RecursoDelCatalogo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [verArchivados, setVerArchivados] = useState(false);
  const [editando, setEditando] = useState<RolDetalle | 'nuevo' | null>(null);

  const puedeCrear = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'crear');
  const puedeEditar = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'editar');
  const puedeArchivar = puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'archivar');

  const cargar = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([
        api<RolDetalle[]>('GET', `/roles${verArchivados ? '?todos=1' : ''}`),
        api<RecursoDelCatalogo[]>('GET', '/roles/catalogo-permisos'),
      ]);
      setRoles(r);
      setCatalogo(c);
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar los roles');
    }
  }, [verArchivados]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  // Un rol que uno mismo tiene asignado no se edita (nadie se otorga acceso a sí mismo).
  const rolesPropios = new Set(sesion?.portales.map((p) => p.rol.id));

  async function cambiarEstado(rol: RolDetalle, accion: 'archivar' | 'reactivar') {
    setMensaje(null);
    try {
      await api('POST', `/roles/${rol.id}/${accion}`);
      setMensaje(accion === 'archivar' ? 'Rol archivado.' : 'Rol reactivado.');
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Roles y permisos</h1>
        {puedeCrear && (
          <button className="boton primario" onClick={() => setEditando('nuevo')}>
            Nuevo rol
          </button>
        )}
      </div>
      <p className="sub">
        Cada rol define qué recursos puede ver, crear, editar o archivar. Los cambios se aplican de
        inmediato y quedan registrados en la auditoría.
      </p>
      <label className="casilla">
        <input
          type="checkbox"
          checked={verArchivados}
          onChange={(e) => setVerArchivados(e.target.checked)}
        />
        Mostrar roles archivados
      </label>

      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!roles && !error && <Cargando />}

      {roles && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Rol</th>
                <th>Usuarios</th>
                <th>Segundo factor</th>
                <th>Permisos</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id} className={r.activo ? undefined : 'fila-archivada'}>
                  <td>
                    <strong>{r.nombre}</strong>
                    {r.esSistema && <em className="etiqueta"> del sistema</em>}
                    {!r.activo && <em className="etiqueta"> archivado</em>}
                    {r.descripcion && <div className="ayuda">{r.descripcion}</div>}
                  </td>
                  <td>{r.cantidadUsuarios}</td>
                  <td>{r.requiere2fa ? 'Obligatorio' : '—'}</td>
                  <td>{r.permisos.length}</td>
                  <td className="acciones">
                    <button className="enlace" onClick={() => setEditando(r)}>
                      {puedeEditar && r.activo && !rolesPropios.has(r.id) ? 'Editar' : 'Ver'}
                    </button>
                    {puedeArchivar && !r.esSistema && r.activo && (
                      <button
                        className="enlace peligro"
                        onClick={() => void cambiarEstado(r, 'archivar')}
                      >
                        Archivar
                      </button>
                    )}
                    {puedeArchivar && !r.activo && (
                      <button className="enlace" onClick={() => void cambiarEstado(r, 'reactivar')}>
                        Reactivar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <DialogoRol
          rol={editando === 'nuevo' ? null : editando}
          catalogo={catalogo}
          soloLectura={
            editando === 'nuevo'
              ? !puedeCrear
              : !puedeEditar || !editando.activo || rolesPropios.has(editando.id)
          }
          motivoSoloLectura={
            editando !== 'nuevo' && rolesPropios.has(editando.id)
              ? 'Es un rol que tenés asignado: no podés editarlo. Pedile a otra persona con permiso que lo haga.'
              : undefined
          }
          alCerrar={() => setEditando(null)}
          alGuardado={async (texto) => {
            setEditando(null);
            setMensaje(texto);
            await cargar();
          }}
        />
      )}
    </>
  );
}

type Matriz = Record<string, Alcance | ''>;

const clave = (recurso: string, accion: string) => `${recurso}.${accion}`;

function aMatriz(permisos: PermisoAsignado[]): Matriz {
  return Object.fromEntries(permisos.map((p) => [clave(p.recurso, p.accion), p.alcance]));
}

function aPermisos(matriz: Matriz): PermisoAsignado[] {
  return Object.entries(matriz)
    .filter(([, alcance]) => alcance)
    .map(([k, alcance]) => {
      const [recurso = '', accion = ''] = k.split('.');
      return { recurso, accion: accion as Accion, alcance: alcance as Alcance };
    });
}

interface PropsDialogo {
  rol: RolDetalle | null;
  catalogo: RecursoDelCatalogo[];
  soloLectura: boolean;
  motivoSoloLectura?: string;
  alCerrar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}

function DialogoRol({
  rol,
  catalogo,
  soloLectura,
  motivoSoloLectura,
  alCerrar,
  alGuardado,
}: PropsDialogo) {
  const ref = useRef<HTMLDialogElement>(null);
  const [nombre, setNombre] = useState(rol?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(rol?.descripcion ?? '');
  const [requiere2fa, setRequiere2fa] = useState(rol?.requiere2fa ?? false);
  const [matriz, setMatriz] = useState<Matriz>(aMatriz(rol?.permisos ?? []));
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [tocoClinico, setTocoClinico] = useState(false);

  const fijo2fa = rol ? ROLES_CON_2FA_FIJO.includes(rol.codigo) : false;

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function cambiar(recurso: RecursoDelCatalogo, accion: Accion, valor: Alcance | '') {
    setMatriz((m) => ({ ...m, [clave(recurso.recurso, accion)]: valor }));
    if (recurso.clinico) setTocoClinico(true);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const cuerpo = {
      nombre,
      descripcion: descripcion || null,
      requiere2fa,
      permisos: aPermisos(matriz),
    };
    const v = crearRolSchema.safeParse(cuerpo);
    if (!v.success) {
      setCampos(Object.fromEntries(v.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setCampos({});
    setGuardando(true);
    try {
      if (rol) {
        await api('PUT', `/roles/${rol.id}`, cuerpo);
        await alGuardado('Rol actualizado. Los cambios ya están en vigencia.');
      } else {
        await api('POST', '/roles', cuerpo);
        await alGuardado('Rol creado.');
      }
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo-ancho"
      onClose={alCerrar}
      aria-labelledby="titulo-rol"
    >
      <form onSubmit={enviar} noValidate>
        <h2 id="titulo-rol">
          {rol ? (soloLectura ? `Rol: ${rol.nombre}` : `Editar ${rol.nombre}`) : 'Nuevo rol'}
        </h2>
        {motivoSoloLectura && <Alerta tipo="info">{motivoSoloLectura}</Alerta>}
        {error && <Alerta>{error}</Alerta>}
        <Campo
          etiqueta="Nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={campos.nombre}
          disabled={soloLectura}
          autoFocus={!soloLectura}
        />
        <Campo
          etiqueta="Descripción (opcional)"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          error={campos.descripcion}
          disabled={soloLectura}
        />
        <label className="casilla">
          <input
            type="checkbox"
            checked={requiere2fa}
            disabled={soloLectura || fijo2fa}
            onChange={(e) => setRequiere2fa(e.target.checked)}
          />
          Exigir verificación en dos pasos
          {fijo2fa && <em className="etiqueta"> obligatorio para este rol (A10)</em>}
        </label>

        <h3>Permisos</h3>
        <p className="ayuda">
          «Propio» limita el permiso a sus pacientes, su equipo o sus turnos. Sin selección = sin
          acceso.
        </p>
        {tocoClinico && (
          <Alerta tipo="info">
            Estás cambiando permisos sobre contenido clínico. El cambio queda registrado en la
            auditoría.
          </Alerta>
        )}
        {campos.permisos && <small className="error-campo">{campos.permisos}</small>}
        <div className="tabla-contenedor">
          <table className="matriz">
            <thead>
              <tr>
                <th>Recurso</th>
                {ACCIONES.map((a) => (
                  <th key={a}>{ETIQUETA_ACCION[a]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {catalogo.map((r) => (
                <tr key={r.recurso} className={r.clinico ? 'fila-clinica' : undefined}>
                  <th scope="row">
                    {r.etiqueta}
                    {r.clinico && <em className="etiqueta"> clínico</em>}
                  </th>
                  {ACCIONES.map((a) => (
                    <td key={a}>
                      {r.acciones.includes(a) ? (
                        <select
                          aria-label={`${r.etiqueta}: ${ETIQUETA_ACCION[a]}`}
                          value={matriz[clave(r.recurso, a)] ?? ''}
                          disabled={soloLectura}
                          onChange={(e) => cambiar(r, a, e.target.value as Alcance | '')}
                        >
                          <option value="">—</option>
                          <option value="todos">Todos</option>
                          <option value="propio">Propio</option>
                        </select>
                      ) : (
                        <span aria-hidden="true">·</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="botones-dialogo">
          <button type="button" className="boton" onClick={() => ref.current?.close()}>
            {soloLectura ? 'Cerrar' : 'Cancelar'}
          </button>
          {!soloLectura && (
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
