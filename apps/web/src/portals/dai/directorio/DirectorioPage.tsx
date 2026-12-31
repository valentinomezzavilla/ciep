import {
  ESTADOS_DAI,
  ETIQUETA_ESTADO_DAI,
  NOMBRES_DIA,
  PORTALES,
  RECURSOS,
  type DaiDetalle,
  type DaiListado,
  type Especialidad,
  type Pagina,
  type ProfesionalSinPerfilDai,
  type Zona,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { DialogoDai } from './DialogoDai';

/** Minutos semanales → "12 h 30 min". */
export const horasSemana = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** Catálogos del directorio (especialidades y zonas activas), compartidos por la lista y la ficha. */
export function useCatalogosDai() {
  const [especialidades, setEspecialidades] = useState<Especialidad[]>([]);
  const [zonas, setZonas] = useState<Zona[]>([]);
  useEffect(() => {
    void api<Especialidad[]>('GET', '/dai/profesionales/especialidades').then(
      setEspecialidades,
      () => undefined,
    );
    void api<Zona[]>('GET', '/dai/zonas').then(setZonas, () => undefined);
  }, []);
  return { especialidades, zonas };
}

export function EtiquetaEstado({ estado }: { estado: DaiListado['estado'] }) {
  return (
    <em className={`etiqueta estado-dai estado-${estado.toLowerCase()}`}>
      {ETIQUETA_ESTADO_DAI[estado]}
    </em>
  );
}

/** RF-D01 a RF-D05 · CU-D01: directorio de profesionales DAI con filtros y estado calculado (RN-D05). */
export function DirectorioPage() {
  const { alcance } = useAuth();
  const navegar = useNavigate();
  const { especialidades, zonas } = useCatalogosDai();
  const [filtros, setFiltros] = useState({
    q: '',
    especialidadId: '',
    zonaId: '',
    edadMin: '',
    edadMax: '',
    diaSemana: '',
    desde: '',
    hasta: '',
    estado: '',
  });
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<DaiListado> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [desdeCentro, setDesdeCentro] = useState(false);

  // Crear fichas o sumar el perfil a un profesional del Centro es de quien gestiona todo el directorio.
  const crear = alcance(PORTALES.DAI, RECURSOS.DAI_DIRECTORIO, 'crear') === 'todos';

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({ pagina: String(pagina), porPagina: '20' });
    for (const [k, v] of Object.entries(filtros)) if (v.trim()) params.set(k, v.trim());
    try {
      setDatos(await api<Pagina<DaiListado>>('GET', `/dai/profesionales?${params}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar el directorio');
    }
  }, [pagina, filtros]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  const filtro = (campo: keyof typeof filtros) => (e: { target: { value: string } }) => {
    setFiltros((f) => ({ ...f, [campo]: e.target.value }));
    setPagina(1);
  };

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Directorio DAI</h1>
        {crear && (
          <div className="acciones-inicio">
            <button className="boton" onClick={() => setDesdeCentro(true)}>
              Sumar profesional del Centro
            </button>
            <button className="boton primario" onClick={() => setNuevo(true)}>
              Nuevo DAI
            </button>
          </div>
        )}
      </div>
      <div className="filtros filtros-auditoria filtros-reporte">
        <input
          type="search"
          placeholder="Buscar por nombre"
          aria-label="Buscar profesionales DAI"
          value={filtros.q}
          onChange={filtro('q')}
        />
        <select
          aria-label="Especialidad"
          value={filtros.especialidadId}
          onChange={filtro('especialidadId')}
        >
          <option value="">Todas las especialidades</option>
          {especialidades.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
        <select aria-label="Zona" value={filtros.zonaId} onChange={filtro('zonaId')}>
          <option value="">Todas las zonas</option>
          {zonas.map((z) => (
            <option key={z.id} value={z.id}>
              {z.nombre}
            </option>
          ))}
        </select>
        <select aria-label="Estado" value={filtros.estado} onChange={filtro('estado')}>
          <option value="">Activos (sin inactivos)</option>
          {ESTADOS_DAI.map((s) => (
            <option key={s} value={s}>
              {ETIQUETA_ESTADO_DAI[s]}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          max={120}
          placeholder="Edad desde"
          aria-label="Edad desde"
          value={filtros.edadMin}
          onChange={filtro('edadMin')}
        />
        <input
          type="number"
          min={0}
          max={120}
          placeholder="Edad hasta"
          aria-label="Edad hasta"
          value={filtros.edadMax}
          onChange={filtro('edadMax')}
        />
        <select
          aria-label="Disponible el día"
          value={filtros.diaSemana}
          onChange={filtro('diaSemana')}
        >
          <option value="">Cualquier día</option>
          {NOMBRES_DIA.map((n, i) => (
            <option key={n} value={i + 1}>
              {n}
            </option>
          ))}
        </select>
        <label className="filtro-fecha">
          Disponible desde
          <input type="time" value={filtros.desde} onChange={filtro('desde')} />
        </label>
        <label className="filtro-fecha">
          Disponible hasta
          <input type="time" value={filtros.hasta} onChange={filtro('hasta')} />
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
                  <th>Edad</th>
                  <th>Especialidades</th>
                  <th>Zonas</th>
                  <th>Disponibilidad semanal</th>
                  <th>Estado</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="vacio">
                      No hay profesionales DAI que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
                {datos.items.map((d) => (
                  <tr key={d.id} className={d.estado === 'INACTIVO' ? 'fila-archivada' : undefined}>
                    <td>
                      {d.apellido}, {d.nombre}
                      {d.documentacionVencida && (
                        <em className="etiqueta etiqueta-vencida">documentación vencida</em>
                      )}
                      {d.datosIncompletos && <em className="etiqueta">faltan zonas o franjas</em>}
                    </td>
                    <td>{d.edad ?? '—'}</td>
                    <td>{d.especialidades.map((e) => e.nombre).join(', ') || '—'}</td>
                    <td>{d.zonas.map((z) => z.nombre).join(', ') || '—'}</td>
                    <td>
                      {horasSemana(d.minutosDisponibles)}
                      {d.minutosAsignados > 0 && ` · ${horasSemana(d.minutosAsignados)} asignadas`}
                    </td>
                    <td>
                      <EtiquetaEstado estado={d.estado} />
                    </td>
                    <td className="acciones">
                      <Link to={`/dai/directorio/${d.id}`}>Ver ficha</Link>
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
        <DialogoDai
          especialidades={especialidades}
          zonas={zonas}
          alCerrar={() => setNuevo(false)}
          alGuardado={async (d) => {
            setNuevo(false);
            navegar(`/dai/directorio/${d.id}`);
          }}
        />
      )}
      {desdeCentro && (
        <DialogoDesdeCentro
          zonas={zonas}
          alCerrar={() => setDesdeCentro(false)}
          alGuardado={(id) => navegar(`/dai/directorio/${id}`)}
        />
      )}
    </>
  );
}

/** CU-D02: un profesional del Centro suma el perfil DAI y pasa a trabajar en ambos. */
function DialogoDesdeCentro({
  zonas,
  alCerrar,
  alGuardado,
}: {
  zonas: Zona[];
  alCerrar: () => void;
  alGuardado: (id: string) => void;
}) {
  const [lista, setLista] = useState<ProfesionalSinPerfilDai[] | null>(null);
  const [id, setId] = useState('');
  const [zonaIds, setZonaIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ProfesionalSinPerfilDai[]>('GET', '/dai/profesionales/sin-perfil').then(setLista, (err) =>
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la lista'),
    );
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const r = await api<DaiDetalle>('POST', `/dai/profesionales/${id}/perfil`, { zonaIds });
      alGuardado(r.id);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo sumar el perfil');
    }
  }

  return (
    <Dialogo titulo="Sumar un profesional del Centro al DAI" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {!lista ? (
            !error && <Cargando />
          ) : lista.length === 0 ? (
            <p className="vacio">
              Todos los profesionales activos del Centro ya tienen perfil DAI.
            </p>
          ) : (
            <>
              <div className="campo">
                <label htmlFor="dai-centro">Profesional</label>
                <select id="dai-centro" value={id} onChange={(e) => setId(e.target.value)}>
                  <option value="">Elegí un profesional</option>
                  {lista.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apellido}, {p.nombre}
                    </option>
                  ))}
                </select>
                <small className="ayuda">
                  Pasa a trabajar en el Centro y en el DAI; su agenda del Centro no cambia.
                </small>
              </div>
              <SelectorZonas zonas={zonas} valor={zonaIds} alCambiar={setZonaIds} />
            </>
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={!id}>
              Sumar al DAI
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

export function SelectorZonas({
  zonas,
  valor,
  alCambiar,
  error,
}: {
  zonas: Zona[];
  valor: string[];
  alCambiar: (ids: string[]) => void;
  error?: string;
}) {
  const alternar = (id: string) =>
    alCambiar(valor.includes(id) ? valor.filter((x) => x !== id) : [...valor, id]);
  return (
    <fieldset>
      <legend>Zonas donde trabaja</legend>
      {zonas.length === 0 && <p className="ayuda">Todavía no hay zonas cargadas.</p>}
      {zonas.map((z) => (
        <label key={z.id} className="casilla">
          <input type="checkbox" checked={valor.includes(z.id)} onChange={() => alternar(z.id)} />
          {z.nombre}
        </label>
      ))}
      {error && <small className="error-campo">{error}</small>}
    </fieldset>
  );
}
