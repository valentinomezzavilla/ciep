import {
  ETIQUETA_TIPO_INSTITUCION,
  PORTALES,
  RECURSOS,
  type ContactoInstitucion,
  type InstitucionDetalle,
  type VinculadosInstitucion,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo, DialogoConfirmar } from '../../../shared/ui/Dialogo';
import { DialogoInstitucion, useZonas } from './InstitucionesPage';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

/** Ficha de la institución: datos, contactos (RF-D11), requisitos (RF-D12) y vinculados (RF-D13). */
export function InstitucionFicha() {
  const { id = '' } = useParams();
  const { puede, alcance } = useAuth();
  const zonas = useZonas();
  const [i, setI] = useState<InstitucionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [archivando, setArchivando] = useState(false);
  const [contacto, setContacto] = useState<ContactoInstitucion | 'nuevo' | null>(null);

  const editar = puede(PORTALES.DAI, RECURSOS.INSTITUCIONES, 'editar');
  const archivar = puede(PORTALES.DAI, RECURSOS.INSTITUCIONES, 'archivar');
  const verVinculados = !!alcance(PORTALES.DAI, RECURSOS.INSTITUCIONES, 'ver');

  const cargar = useCallback(async () => {
    try {
      setI(await api<InstitucionDetalle>('GET', `/dai/instituciones/${id}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la institución'));
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function accion(metodo: () => Promise<unknown>, listo: string) {
    setError(null);
    setMensaje(null);
    try {
      await metodo();
      setMensaje(listo);
      await cargar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo completar la acción'));
    }
  }

  function archivarInstitucion(motivo: string) {
    void accion(
      () => api('POST', `/dai/instituciones/${id}/archivar`, { motivo }),
      'Institución archivada. Ya no se ofrece para pacientes nuevos.',
    );
  }

  if (error && !i) return <Alerta>{error}</Alerta>;
  if (!i) return <Cargando />;
  const editable = editar && !i.archivada;

  return (
    <>
      <p>
        <Link to="/dai/instituciones">← Instituciones</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {i.nombre}
          {i.archivada && <em className="etiqueta">archivada</em>}
        </h1>
        <div className="acciones-inicio">
          {editable && (
            <button className="boton" onClick={() => setEditando(true)}>
              Editar
            </button>
          )}
          {archivar && !i.archivada && (
            <button className="boton" onClick={() => setArchivando(true)}>
              Archivar
            </button>
          )}
          {archivar && i.archivada && (
            <button
              className="boton"
              onClick={() =>
                void accion(
                  () => api('POST', `/dai/instituciones/${id}/reactivar`),
                  'Institución reactivada.',
                )
              }
            >
              Reactivar
            </button>
          )}
        </div>
      </div>
      {archivando && (
        <DialogoConfirmar
          titulo="Archivar la institución"
          texto="Deja de ofrecerse para pacientes nuevos. Se puede reactivar."
          boton="Archivar"
          pideMotivo
          alConfirmar={archivarInstitucion}
          alCerrar={() => setArchivando(false)}
        />
      )}
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {i.archivada && i.motivoArchivo && (
        <p className="ayuda">Motivo del archivo: {i.motivoArchivo}</p>
      )}
      {i.creadaPorMigracion && i.tipo === 'SIN_CLASIFICAR' && (
        <p className="ayuda">
          Se creó a partir del texto que tenían las fichas de pacientes. Revisá el nombre, el tipo y
          la zona.
        </p>
      )}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Tipo</dt>
          <dd>{ETIQUETA_TIPO_INSTITUCION[i.tipo]}</dd>
          <dt>Zona</dt>
          <dd>{i.zona?.nombre ?? '—'}</dd>
          <dt>Domicilio</dt>
          <dd>{i.domicilio || '—'}</dd>
          <dt>Observaciones</dt>
          <dd>{i.observaciones || '—'}</dd>
        </dl>
      </section>

      <section className="tarjeta-seccion">
        <div className="encabezado-pagina">
          <h2>Contactos</h2>
          {editable && (
            <button className="boton" onClick={() => setContacto('nuevo')}>
              Agregar contacto
            </button>
          )}
        </div>
        {i.contactos.length === 0 ? (
          <p className="vacio">Sin contactos cargados.</p>
        ) : (
          <ul className="lista-simple">
            {i.contactos.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{c.nombre}</strong>
                  {c.cargo ? ` · ${c.cargo}` : ''}
                  {c.telefono ? ` · ${c.telefono}` : ''}
                  {c.correo ? ` · ${c.correo}` : ''}
                </span>
                {editable && (
                  <span className="acciones-inicio">
                    <button className="enlace" onClick={() => setContacto(c)}>
                      Editar
                    </button>
                    <button
                      className="enlace peligro"
                      onClick={() =>
                        void accion(
                          () => api('POST', `/dai/instituciones/${id}/contactos/${c.id}/archivar`),
                          'Contacto archivado.',
                        )
                      }
                    >
                      Archivar
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Requisitos institucion={i} editable={editable} accion={accion} />

      {verVinculados && <Vinculados id={id} />}

      {editando && (
        <DialogoInstitucion
          institucion={i}
          zonas={zonas}
          alCerrar={() => setEditando(false)}
          alGuardado={(nueva) => {
            setI(nueva);
            setEditando(false);
            setMensaje('Institución actualizada.');
          }}
        />
      )}
      {contacto && (
        <DialogoContacto
          institucionId={id}
          contacto={contacto === 'nuevo' ? undefined : contacto}
          alCerrar={() => setContacto(null)}
          alGuardado={async () => {
            setContacto(null);
            setMensaje('Contacto guardado.');
            await cargar();
          }}
        />
      )}
    </>
  );
}

function Requisitos({
  institucion,
  editable,
  accion,
}: {
  institucion: InstitucionDetalle;
  editable: boolean;
  accion: (metodo: () => Promise<unknown>, listo: string) => Promise<void>;
}) {
  const [descripcion, setDescripcion] = useState('');
  const base = `/dai/instituciones/${institucion.id}/requisitos`;

  async function agregar(e: FormEvent) {
    e.preventDefault();
    await accion(async () => {
      await api('POST', base, { descripcion });
      setDescripcion('');
    }, 'Requisito agregado.');
  }

  return (
    <section className="tarjeta-seccion">
      <h2>Requisitos de ingreso</h2>
      <p className="ayuda">
        Lo que pide la institución para que ingrese un acompañante (seguro, certificado, horario,
        etc.).
      </p>
      {institucion.requisitos.length === 0 ? (
        <p className="vacio">Sin requisitos cargados.</p>
      ) : (
        <ul className="lista-simple">
          {institucion.requisitos.map((r) => (
            <li key={r.id}>
              {r.descripcion}
              {editable && (
                <button
                  className="enlace peligro"
                  onClick={() =>
                    void accion(
                      () => api('POST', `${base}/${r.id}/archivar`),
                      'Requisito archivado.',
                    )
                  }
                >
                  Archivar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={agregar} noValidate className="form-en-linea">
          <Campo
            etiqueta="Nuevo requisito"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
          />
          <button className="boton primario" type="submit" disabled={descripcion.trim().length < 2}>
            Agregar
          </button>
        </form>
      )}
    </section>
  );
}

/**
 * RF-D13: pacientes con esta institución en su ficha y DAI que acompañan ahí. Con alcance propio, el DAI
 * ve solo a los pacientes que acompaña (RN-D14).
 */
function Vinculados({ id }: { id: string }) {
  const [v, setV] = useState<VinculadosInstitucion | null>(null);
  useEffect(() => {
    api<VinculadosInstitucion>('GET', `/dai/instituciones/${id}/vinculados`).then(setV, () =>
      setV({ pacientes: [], dai: [] }),
    );
  }, [id]);
  return (
    <section className="tarjeta-seccion">
      <h2>Vinculados</h2>
      {!v ? (
        <Cargando />
      ) : (
        <div className="dos-columnas">
          <div>
            <h3>Pacientes</h3>
            {v.pacientes.length === 0 ? (
              <p className="vacio">Ningún paciente vinculado.</p>
            ) : (
              <ul className="lista-simple">
                {v.pacientes.map((p) => (
                  <li key={p.id}>
                    {p.apellido}, {p.nombre}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3>DAI que acompañan</h3>
            {v.dai.length === 0 ? (
              <p className="vacio">Ningún DAI asignado.</p>
            ) : (
              <ul className="lista-simple">
                {v.dai.map((d) => (
                  <li key={d.id}>
                    <Link to={`/dai/directorio/${d.id}`}>
                      {d.apellido}, {d.nombre}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function DialogoContacto({
  institucionId,
  contacto,
  alCerrar,
  alGuardado,
}: {
  institucionId: string;
  contacto?: ContactoInstitucion;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    nombre: contacto?.nombre ?? '',
    cargo: contacto?.cargo ?? '',
    telefono: contacto?.telefono ?? '',
    correo: contacto?.correo ?? '',
  });
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    const base = `/dai/instituciones/${institucionId}/contactos`;
    try {
      if (contacto) await api('PATCH', `${base}/${contacto.id}`, form);
      else await api('POST', base, form);
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo titulo={contacto ? 'Editar contacto' : 'Nuevo contacto'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Nombre"
            value={form.nombre}
            onChange={set('nombre')}
            error={campos.nombre}
            autoFocus
          />
          <Campo etiqueta="Cargo" value={form.cargo} onChange={set('cargo')} error={campos.cargo} />
          <div className="dos-columnas">
            <Campo
              etiqueta="Teléfono"
              value={form.telefono}
              onChange={set('telefono')}
              error={campos.telefono}
            />
            <Campo
              etiqueta="Correo"
              type="email"
              value={form.correo}
              onChange={set('correo')}
              error={campos.correo}
            />
          </div>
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
