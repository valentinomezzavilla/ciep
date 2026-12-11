import {
  ETIQUETA_TIPO_CONSULTORIO,
  ETIQUETA_TIPO_LUGAR,
  PORTALES,
  RECURSOS,
  type Consultorio,
  type Lugar,
  type TipoConsultorio,
  type TipoLugar,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';

/** RF-45 y D-046 (3): la sede con sus consultorios y los lugares externos de los talleres. */
export function ConsultoriosPage() {
  const { puede } = useAuth();
  const [lugares, setLugares] = useState<Lugar[] | null>(null);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [lugar, setLugar] = useState<Lugar | 'nuevo' | null>(null);
  const [consultorio, setConsultorio] = useState<{ lugarId: string; c: Consultorio | null } | null>(
    null,
  );
  const crear = puede(PORTALES.CENTRO, RECURSOS.CONSULTORIOS, 'crear');
  const editar = puede(PORTALES.CENTRO, RECURSOS.CONSULTORIOS, 'editar');
  const archivar = puede(PORTALES.CENTRO, RECURSOS.CONSULTORIOS, 'archivar');

  const cargar = useCallback(async () => {
    try {
      setLugares(await api<Lugar[]>('GET', `/agenda/lugares${todos ? '?todos=1' : ''}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar los lugares');
    }
  }, [todos]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function ejecutar(metodo: 'POST' | 'PATCH', ruta: string, cuerpo: object, texto: string) {
    setMensaje(null);
    setError(null);
    try {
      await api(metodo, ruta, cuerpo);
      setMensaje(texto);
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Consultorios y lugares</h1>
        {crear && (
          <button className="boton primario" onClick={() => setLugar('nuevo')}>
            Nuevo lugar
          </button>
        )}
      </div>
      <p className="sub">
        La sede tiene sus consultorios y salas. Los talleres que se dan en otros lugares se cargan
        como lugares externos: ahí no rige el horario de la sede, sí la disponibilidad del
        profesional.
      </p>
      <label className="casilla">
        <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
        Mostrar desactivados
      </label>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!lugares && !error && <Cargando />}
      {lugares?.length === 0 && <p className="vacio">Todavía no hay lugares cargados.</p>}
      {lugares?.map((l) => (
        <section
          key={l.id}
          className={l.activo ? 'tarjeta-seccion' : 'tarjeta-seccion fila-archivada'}
        >
          <div className="encabezado-pagina">
            <h2>
              {l.nombre} <em className="etiqueta">{ETIQUETA_TIPO_LUGAR[l.tipo]}</em>
              {!l.activo && <em className="etiqueta"> desactivado</em>}
            </h2>
            <span className="acciones-fila">
              {editar && (
                <button className="enlace" onClick={() => setLugar(l)}>
                  Editar
                </button>
              )}
              {archivar && (
                <button
                  className={l.activo ? 'enlace peligro' : 'enlace'}
                  onClick={() =>
                    void ejecutar(
                      'PATCH',
                      `/agenda/lugares/${l.id}`,
                      { activo: !l.activo },
                      l.activo ? 'Lugar desactivado.' : 'Lugar reactivado.',
                    )
                  }
                >
                  {l.activo ? 'Desactivar' : 'Reactivar'}
                </button>
              )}
              {crear && l.activo && (
                <button
                  className="boton secundario"
                  onClick={() => setConsultorio({ lugarId: l.id, c: null })}
                >
                  Agregar consultorio o sala
                </button>
              )}
            </span>
          </div>
          {l.direccion && <p className="sub">{l.direccion}</p>}
          {l.consultorios.length ? (
            <div className="tabla-contenedor">
              <table>
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Tipo</th>
                    <th>Capacidad</th>
                    <th>Estado</th>
                    <th>
                      <span className="solo-lectores">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {l.consultorios.map((c) => (
                    <tr key={c.id} className={c.activo ? undefined : 'fila-archivada'}>
                      <td>
                        {c.nombre}
                        {c.observaciones && <small className="sub"> · {c.observaciones}</small>}
                      </td>
                      <td>{ETIQUETA_TIPO_CONSULTORIO[c.tipo]}</td>
                      <td>{c.capacidad}</td>
                      <td>{c.activo ? 'Activo' : 'Desactivado'}</td>
                      <td className="acciones">
                        {editar && (
                          <button
                            className="enlace"
                            onClick={() => setConsultorio({ lugarId: l.id, c })}
                          >
                            Editar
                          </button>
                        )}
                        {archivar && (
                          <button
                            className={c.activo ? 'enlace peligro' : 'enlace'}
                            onClick={() =>
                              void ejecutar(
                                'POST',
                                `/agenda/consultorios/${c.id}/${c.activo ? 'desactivar' : 'reactivar'}`,
                                {},
                                c.activo ? 'Consultorio desactivado.' : 'Consultorio reactivado.',
                              )
                            }
                          >
                            {c.activo ? 'Desactivar' : 'Reactivar'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="sub">Sin consultorios ni salas.</p>
          )}
        </section>
      ))}

      {lugar && (
        <DialogoLugar
          lugar={lugar === 'nuevo' ? null : lugar}
          alCerrar={() => setLugar(null)}
          alGuardado={async (t) => {
            setLugar(null);
            setMensaje(t);
            await cargar();
          }}
        />
      )}
      {consultorio && (
        <DialogoConsultorio
          lugarId={consultorio.lugarId}
          consultorio={consultorio.c}
          alCerrar={() => setConsultorio(null)}
          alGuardado={async (t) => {
            setConsultorio(null);
            setMensaje(t);
            await cargar();
          }}
        />
      )}
    </>
  );
}

function DialogoLugar({
  lugar,
  alCerrar,
  alGuardado,
}: {
  lugar: Lugar | null;
  alCerrar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(lugar?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoLugar>(lugar?.tipo ?? 'EXTERNO');
  const [direccion, setDireccion] = useState(lugar?.direccion ?? '');
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});

  async function guardar(e: FormEvent) {
    e.preventDefault();
    try {
      if (lugar)
        await api('PATCH', `/agenda/lugares/${lugar.id}`, { nombre, direccion: direccion || null });
      else await api('POST', '/agenda/lugares', { nombre, tipo, direccion: direccion || null });
      await alGuardado(lugar ? 'Lugar actualizado.' : 'Lugar creado.');
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
      setCampos(err instanceof ErrorDeApi ? (err.campos ?? {}) : {});
    }
  }

  return (
    <Dialogo titulo={lugar ? 'Editar lugar' : 'Nuevo lugar'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={(e) => void guardar(e)} noValidate>
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={campos.nombre}
          />
          {!lugar && (
            <div className="campo">
              <label htmlFor="lugar-tipo">Tipo</label>
              <select
                id="lugar-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoLugar)}
              >
                <option value="SEDE">Sede (rige el horario de atención)</option>
                <option value="EXTERNO">Lugar externo (talleres)</option>
              </select>
            </div>
          )}
          <Campo
            etiqueta="Dirección (opcional)"
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
          />
          {error && <Alerta>{error}</Alerta>}
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario">Guardar</button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function DialogoConsultorio({
  lugarId,
  consultorio,
  alCerrar,
  alGuardado,
}: {
  lugarId: string;
  consultorio: Consultorio | null;
  alCerrar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(consultorio?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoConsultorio>(consultorio?.tipo ?? 'CONSULTORIO');
  const [capacidad, setCapacidad] = useState(consultorio?.capacidad ?? 1);
  const [observaciones, setObservaciones] = useState(consultorio?.observaciones ?? '');
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const cuerpo = { nombre, tipo, capacidad, observaciones: observaciones || null };
    try {
      if (consultorio) await api('PATCH', `/agenda/consultorios/${consultorio.id}`, cuerpo);
      else await api('POST', '/agenda/consultorios', { ...cuerpo, lugarId });
      await alGuardado(consultorio ? 'Consultorio actualizado.' : 'Consultorio creado.');
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
      setCampos(err instanceof ErrorDeApi ? (err.campos ?? {}) : {});
    }
  }

  return (
    <Dialogo
      titulo={consultorio ? 'Editar consultorio o sala' : 'Nuevo consultorio o sala'}
      alCerrar={alCerrar}
    >
      {(cerrar) => (
        <form onSubmit={(e) => void guardar(e)} noValidate>
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={campos.nombre}
          />
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="cons-tipo">Tipo</label>
              <select
                id="cons-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoConsultorio)}
              >
                <option value="CONSULTORIO">Consultorio</option>
                <option value="SALA">Sala (grupos y talleres)</option>
              </select>
            </div>
            <Campo
              etiqueta="Capacidad (personas)"
              type="number"
              min={1}
              max={100}
              value={capacidad}
              onChange={(e) => setCapacidad(Number(e.target.value))}
              error={campos.capacidad}
            />
          </div>
          <Campo
            etiqueta="Observaciones (opcional)"
            value={observaciones}
            maxLength={300}
            onChange={(e) => setObservaciones(e.target.value)}
          />
          {error && <Alerta>{error}</Alerta>}
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario">Guardar</button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
