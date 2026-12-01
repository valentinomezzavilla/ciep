import {
  ETIQUETA_TIPO_FINANCIADOR,
  PORTALES,
  RECURSOS,
  TIPOS_FINANCIADOR,
  type FinanciadorDetalle,
  type TipoFinanciador,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';

/** A5: catálogo de financiadores (obras sociales, prepagas, programas estatales y particular). */
export function FinanciadoresPage() {
  const { puede } = useAuth();
  const [lista, setLista] = useState<FinanciadorDetalle[] | null>(null);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState<FinanciadorDetalle | 'nuevo' | null>(null);

  const crear = puede(PORTALES.CENTRO, RECURSOS.FINANCIADORES, 'crear');
  const editar = puede(PORTALES.CENTRO, RECURSOS.FINANCIADORES, 'editar');
  const archivar = puede(PORTALES.CENTRO, RECURSOS.FINANCIADORES, 'archivar');

  const cargar = useCallback(async () => {
    try {
      setLista(await api<FinanciadorDetalle[]>('GET', `/financiadores${todos ? '?todos=1' : ''}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar el catálogo');
    }
  }, [todos]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function cambiarEstado(f: FinanciadorDetalle, accion: 'desactivar' | 'reactivar') {
    setMensaje(null);
    try {
      await api('POST', `/financiadores/${f.id}/${accion}`);
      setMensaje(accion === 'desactivar' ? 'Financiador desactivado.' : 'Financiador reactivado.');
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Financiadores</h1>
        {crear && (
          <button className="boton primario" onClick={() => setEditando('nuevo')}>
            Nuevo financiador
          </button>
        )}
      </div>
      <p className="sub">
        Obras sociales, prepagas y programas que cubren a los pacientes. Un financiador desactivado
        deja de ofrecerse para coberturas nuevas; las existentes se conservan.
      </p>
      <label className="casilla">
        <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
        Mostrar desactivados
      </label>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!lista && !error && <Cargando />}
      {lista && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Tipo</th>
                <th>CUIT</th>
                <th>Estado</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.id} className={f.activo ? undefined : 'fila-archivada'}>
                  <td>
                    {f.nombre}
                    {f.esSistema && <em className="etiqueta"> del sistema</em>}
                  </td>
                  <td>{ETIQUETA_TIPO_FINANCIADOR[f.tipo]}</td>
                  <td>{f.cuit ?? '—'}</td>
                  <td>{f.activo ? 'Activo' : 'Desactivado'}</td>
                  <td className="acciones">
                    {editar && (
                      <button className="enlace" onClick={() => setEditando(f)}>
                        Editar
                      </button>
                    )}
                    {archivar && !f.esSistema && f.activo && (
                      <button
                        className="enlace peligro"
                        onClick={() => void cambiarEstado(f, 'desactivar')}
                      >
                        Desactivar
                      </button>
                    )}
                    {archivar && !f.activo && (
                      <button className="enlace" onClick={() => void cambiarEstado(f, 'reactivar')}>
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
        <DialogoFinanciador
          financiador={editando === 'nuevo' ? null : editando}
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

function DialogoFinanciador({
  financiador,
  alCerrar,
  alGuardado,
}: {
  financiador: FinanciadorDetalle | null;
  alCerrar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(financiador?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoFinanciador>(financiador?.tipo ?? 'OBRA_SOCIAL');
  const [cuit, setCuit] = useState(financiador?.cuit ?? '');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const deSistema = financiador?.esSistema ?? false;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      const cuerpo = deSistema ? { cuit } : { nombre, tipo, cuit };
      if (financiador) {
        await api('PATCH', `/financiadores/${financiador.id}`, cuerpo);
        await alGuardado('Financiador actualizado.');
      } else {
        await api('POST', '/financiadores', cuerpo);
        await alGuardado('Financiador creado.');
      }
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo titulo={financiador ? 'Editar financiador' : 'Nuevo financiador'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={campos.nombre}
            disabled={deSistema}
            autoFocus
          />
          <div className="campo">
            <label htmlFor="fin-tipo">Tipo</label>
            <select
              id="fin-tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoFinanciador)}
              disabled={deSistema}
            >
              {TIPOS_FINANCIADOR.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_FINANCIADOR[t]}
                </option>
              ))}
            </select>
          </div>
          <Campo
            etiqueta="CUIT (opcional)"
            value={cuit}
            onChange={(e) => setCuit(e.target.value)}
            error={campos.cuit}
            ayuda="11 dígitos, con o sin guiones"
          />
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
