import {
  CATEGORIAS_AUDITORIA,
  RESULTADOS_AUDITORIA,
  formatearFechaHora,
  type EventoAuditoriaListado,
  type Pagina,
  type UsuarioListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Cargando } from '../../../shared/ui/componentes';

interface AccionCatalogo {
  codigo: string;
  categoria: string;
  etiqueta: string;
}

const ETIQUETA_CATEGORIA: Record<string, string> = {
  ACCESO: 'Accesos',
  CAMBIO: 'Cambios',
  LECTURA_CLINICA: 'Lecturas clínicas',
  EXPORTACION: 'Exportaciones',
  EMERGENCIA: 'Emergencias',
  SEGURIDAD: 'Seguridad',
};
const ETIQUETA_RESULTADO: Record<string, string> = {
  OK: 'Correcto',
  FALLIDO: 'Fallido',
  DENEGADO: 'Denegado',
};

/** RF-08 · CU-20: consultar la auditoría, filtrable por usuario, paciente, acción y fecha. Solo lectura. */
export function AuditoriaPage() {
  const [acciones, setAcciones] = useState<AccionCatalogo[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioListado[]>([]);
  const [usuarioId, setUsuarioId] = useState('');
  const [pacienteId, setPacienteId] = useState('');
  const [accion, setAccion] = useState('');
  const [categoria, setCategoria] = useState('');
  const [resultado, setResultado] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<EventoAuditoriaListado> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<AccionCatalogo[]>('GET', '/auditoria/acciones').then(setAcciones, () => undefined);
    void api<Pagina<UsuarioListado>>('GET', '/usuarios?porPagina=100').then(
      (p) => setUsuarios(p.items),
      () => undefined,
    );
  }, []);

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({ pagina: String(pagina), porPagina: '25' });
    const filtros = {
      usuarioId,
      pacienteId: pacienteId.trim(),
      accion,
      categoria,
      resultado,
      desde,
      hasta,
    };
    for (const [k, v] of Object.entries(filtros)) if (v) params.set(k, v);
    try {
      setDatos(await api<Pagina<EventoAuditoriaListado>>('GET', `/auditoria?${params}`));
      setError(null);
    } catch (err) {
      setDatos(null);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo consultar la auditoría');
    }
  }, [pagina, usuarioId, pacienteId, accion, categoria, resultado, desde, hasta]);

  useEffect(() => {
    // Cada consulta queda registrada: se espera a que termine de tipear antes de pedirla.
    const t = setTimeout(() => void cargar(), 400);
    return () => clearTimeout(t);
  }, [cargar]);

  const filtrar =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPagina(1);
    };
  const etiquetaDe = (codigo: string) =>
    acciones.find((a) => a.codigo === codigo)?.etiqueta ?? codigo;

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Auditoría</h1>
      </div>
      <p className="sub">
        Registro de accesos, cambios, lecturas clínicas y accesos de emergencia. Es de solo lectura:
        nadie puede modificarlo ni borrarlo. Las fechas se muestran en hora de Córdoba.
      </p>

      <div className="filtros filtros-auditoria">
        <select
          aria-label="Usuario"
          value={usuarioId}
          onChange={(e) => filtrar(setUsuarioId)(e.target.value)}
        >
          <option value="">Todos los usuarios</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.apellido}, {u.nombre}
            </option>
          ))}
        </select>
        <select
          aria-label="Categoría"
          value={categoria}
          onChange={(e) => filtrar(setCategoria)(e.target.value)}
        >
          <option value="">Todas las categorías</option>
          {CATEGORIAS_AUDITORIA.map((c) => (
            <option key={c} value={c}>
              {ETIQUETA_CATEGORIA[c]}
            </option>
          ))}
        </select>
        <select
          aria-label="Acción"
          value={accion}
          onChange={(e) => filtrar(setAccion)(e.target.value)}
        >
          <option value="">Todas las acciones</option>
          {acciones
            .filter((a) => !categoria || a.categoria === categoria)
            .map((a) => (
              <option key={a.codigo} value={a.codigo}>
                {a.etiqueta}
              </option>
            ))}
        </select>
        <select
          aria-label="Resultado"
          value={resultado}
          onChange={(e) => filtrar(setResultado)(e.target.value)}
        >
          <option value="">Cualquier resultado</option>
          {RESULTADOS_AUDITORIA.map((r) => (
            <option key={r} value={r}>
              {ETIQUETA_RESULTADO[r]}
            </option>
          ))}
        </select>
        <label className="filtro-fecha">
          Desde
          <input type="date" value={desde} onChange={(e) => filtrar(setDesde)(e.target.value)} />
        </label>
        <label className="filtro-fecha">
          Hasta
          <input type="date" value={hasta} onChange={(e) => filtrar(setHasta)(e.target.value)} />
        </label>
        <input
          type="search"
          placeholder="ID de paciente"
          aria-label="ID de paciente"
          value={pacienteId}
          onChange={(e) => filtrar(setPacienteId)(e.target.value)}
        />
      </div>

      {error && <Alerta>{error}</Alerta>}
      {!datos && !error && <Cargando />}

      {datos && (
        <>
          <div className="tabla-contenedor">
            <table>
              <thead>
                <tr>
                  <th>Fecha y hora</th>
                  <th>Persona</th>
                  <th>Acción</th>
                  <th>Resultado</th>
                  <th>IP</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="vacio">
                      No hay eventos con esos filtros.
                    </td>
                  </tr>
                )}
                {datos.items.map((e) => (
                  <tr key={e.id}>
                    <td>{formatearFechaHora(e.ocurrioEn)}</td>
                    <td>
                      {e.usuario ? (
                        <>
                          {e.usuario.apellido}, {e.usuario.nombre}
                          <div className="ayuda">{e.usuario.correo}</div>
                        </>
                      ) : (
                        <em>Sin usuario</em>
                      )}
                    </td>
                    <td>
                      {etiquetaDe(e.accion)}
                      <div className="ayuda">{ETIQUETA_CATEGORIA[e.categoria]}</div>
                    </td>
                    <td>
                      <span className={`estado resultado-${e.resultado.toLowerCase()}`}>
                        {ETIQUETA_RESULTADO[e.resultado]}
                      </span>
                    </td>
                    <td>{e.ip ?? '—'}</td>
                    <td>
                      {Object.keys(e.detalle).length === 0 && !e.recurso && !e.pacienteId ? (
                        '—'
                      ) : (
                        <details>
                          <summary>Ver</summary>
                          <pre className="detalle">
                            {JSON.stringify(
                              {
                                portal: e.portal ?? undefined,
                                recurso: e.recurso ?? undefined,
                                recursoId: e.recursoId ?? undefined,
                                pacienteId: e.pacienteId ?? undefined,
                                ...e.detalle,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'evento' : 'eventos'}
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
    </>
  );
}
