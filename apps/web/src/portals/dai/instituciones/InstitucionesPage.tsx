import {
  ETIQUETA_TIPO_INSTITUCION,
  PORTALES,
  RECURSOS,
  TIPOS_INSTITUCION,
  type InstitucionDetalle,
  type InstitucionListado,
  type Pagina,
  type TipoInstitucion,
  type Zona,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';

export function useZonas() {
  const [zonas, setZonas] = useState<Zona[]>([]);
  useEffect(() => {
    void api<Zona[]>('GET', '/dai/zonas').then(setZonas, () => undefined);
  }, []);
  return zonas;
}

/** RF-D10 a RF-D13: instituciones donde se acompaña a los pacientes. */
export function InstitucionesPage() {
  const { puede } = useAuth();
  const navegar = useNavigate();
  const zonas = useZonas();
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [zonaId, setZonaId] = useState('');
  const [archivadas, setArchivadas] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<InstitucionListado> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);

  const crear = puede(PORTALES.DAI, RECURSOS.INSTITUCIONES, 'crear');

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({ pagina: String(pagina), porPagina: '20' });
    for (const [k, v] of Object.entries({ q: q.trim(), tipo, zonaId })) if (v) params.set(k, v);
    if (archivadas) params.set('archivadas', '1');
    try {
      setDatos(await api<Pagina<InstitucionListado>>('GET', `/dai/instituciones?${params}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la lista');
    }
  }, [pagina, q, tipo, zonaId, archivadas]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  const filtrar = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setPagina(1);
  };

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Instituciones</h1>
        {crear && (
          <button className="boton primario" onClick={() => setNueva(true)}>
            Nueva institución
          </button>
        )}
      </div>
      <div className="filtros filtros-auditoria">
        <input
          type="search"
          placeholder="Buscar por nombre"
          aria-label="Buscar instituciones"
          value={q}
          onChange={filtrar(setQ)}
        />
        <select aria-label="Tipo" value={tipo} onChange={filtrar(setTipo)}>
          <option value="">Todos los tipos</option>
          {TIPOS_INSTITUCION.map((t) => (
            <option key={t} value={t}>
              {ETIQUETA_TIPO_INSTITUCION[t]}
            </option>
          ))}
        </select>
        <select aria-label="Zona" value={zonaId} onChange={filtrar(setZonaId)}>
          <option value="">Todas las zonas</option>
          {zonas.map((z) => (
            <option key={z.id} value={z.id}>
              {z.nombre}
            </option>
          ))}
        </select>
        <label className="casilla">
          <input
            type="checkbox"
            checked={archivadas}
            onChange={(e) => {
              setArchivadas(e.target.checked);
              setPagina(1);
            }}
          />
          Incluir archivadas
        </label>
      </div>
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
                  <th>Zona</th>
                  <th>Pacientes</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="vacio">
                      No hay instituciones que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
                {datos.items.map((i) => (
                  <tr key={i.id} className={i.archivada ? 'fila-archivada' : undefined}>
                    <td>
                      {i.nombre}
                      {i.archivada && <em className="etiqueta"> archivada</em>}
                    </td>
                    <td>{ETIQUETA_TIPO_INSTITUCION[i.tipo]}</td>
                    <td>{i.zona?.nombre ?? '—'}</td>
                    <td>{i.cantidadPacientes}</td>
                    <td className="acciones">
                      <Link to={`/dai/instituciones/${i.id}`}>Ver ficha</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'institución' : 'instituciones'}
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
      {nueva && (
        <DialogoInstitucion
          zonas={zonas}
          alCerrar={() => setNueva(false)}
          alGuardado={(i) => navegar(`/dai/instituciones/${i.id}`)}
        />
      )}
    </>
  );
}

export function DialogoInstitucion({
  institucion,
  zonas,
  alCerrar,
  alGuardado,
}: {
  institucion?: InstitucionDetalle;
  zonas: Zona[];
  alCerrar: () => void;
  alGuardado: (i: InstitucionDetalle) => void;
}) {
  const [nombre, setNombre] = useState(institucion?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoInstitucion>(institucion?.tipo ?? 'ESCUELA_COMUN');
  const [domicilio, setDomicilio] = useState(institucion?.domicilio ?? '');
  const [zonaId, setZonaId] = useState(institucion?.zona?.id ?? '');
  const [observaciones, setObservaciones] = useState(institucion?.observaciones ?? '');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    const cuerpo = { nombre, tipo, domicilio, zonaId, observaciones };
    try {
      alGuardado(
        institucion
          ? await api<InstitucionDetalle>('PATCH', `/dai/instituciones/${institucion.id}`, cuerpo)
          : await api<InstitucionDetalle>('POST', '/dai/instituciones', cuerpo),
      );
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    }
  }

  return (
    <Dialogo titulo={institucion ? 'Editar institución' : 'Nueva institución'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={campos.nombre}
            autoFocus
          />
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="inst-tipo">Tipo</label>
              <select
                id="inst-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoInstitucion)}
              >
                {TIPOS_INSTITUCION.map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_TIPO_INSTITUCION[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="inst-zona">Zona</label>
              <select id="inst-zona" value={zonaId} onChange={(e) => setZonaId(e.target.value)}>
                <option value="">Sin zona</option>
                {zonas.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.nombre}
                  </option>
                ))}
              </select>
              {campos.zonaId && <small className="error-campo">{campos.zonaId}</small>}
            </div>
          </div>
          <Campo
            etiqueta="Domicilio"
            value={domicilio}
            onChange={(e) => setDomicilio(e.target.value)}
            error={campos.domicilio}
          />
          <div className="campo">
            <label htmlFor="inst-obs">Observaciones</label>
            <textarea
              id="inst-obs"
              rows={3}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
            <small className="ayuda">
              Datos de la institución; no anotes información de pacientes.
            </small>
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
