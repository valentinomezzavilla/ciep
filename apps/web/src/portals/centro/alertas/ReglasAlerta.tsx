import {
  ETIQUETA_TIPO_REGLA,
  formatearFechaHora,
  PORTALES,
  RECURSOS,
  TIPOS_REGLA_ALERTA,
  UMBRAL_REGLA,
  type ReglaAlerta,
  type TipoReglaAlerta,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

/** RF-52 / CU-15: reglas de alerta configurables desde la interfaz (valores iniciales provisorios, P2). */
export function ReglasAlerta() {
  const { puede } = useAuth();
  const crear = puede(PORTALES.CENTRO, RECURSOS.REGLAS_ALERTA, 'crear');
  const editar = puede(PORTALES.CENTRO, RECURSOS.REGLAS_ALERTA, 'editar');
  const [reglas, setReglas] = useState<ReglaAlerta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<ReglaAlerta | 'nueva' | null>(null);

  const cargar = useCallback(async () => {
    try {
      setReglas(await api<ReglaAlerta[]>('GET', '/reglas-alerta'));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar las reglas'));
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Reglas de alerta</h2>
        {crear && (
          <button className="boton primario" onClick={() => setDialogo('nueva')}>
            Nueva regla
          </button>
        )}
      </div>
      <p className="sub">
        Se evalúan después de cada registro de asistencia y una vez por día, solo para pacientes en
        tratamiento. Al crear o cambiar una regla activa se evalúa enseguida.
      </p>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!reglas && !error && <Cargando />}
      {reglas && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Regla</th>
                <th>Condición</th>
                <th>Alertas abiertas</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {reglas.length === 0 && (
                <tr>
                  <td colSpan={4} className="vacio">
                    No hay reglas: no se abrirán alertas.
                  </td>
                </tr>
              )}
              {reglas.map((r) => (
                <tr key={r.id} className={r.activa ? undefined : 'fila-archivada'}>
                  <td>
                    {r.nombre}
                    {!r.activa && <em className="etiqueta"> inactiva</em>}
                    <br />
                    <small className="sub">
                      Cambiada {formatearFechaHora(r.actualizadaEn)}
                      {r.actualizadaPor ? ` · ${r.actualizadaPor}` : ''}
                    </small>
                  </td>
                  <td>
                    {r.tipo === 'FALTAS_CONSECUTIVAS'
                      ? `${r.umbral} faltas seguidas${r.cuentaAusenciasConAviso ? '' : ' (sin contar las avisadas)'}`
                      : `${r.umbral} días sin asistir`}
                  </td>
                  <td>{r.alertasAbiertas}</td>
                  <td className="acciones">
                    {editar && (
                      <button className="enlace" onClick={() => setDialogo(r)}>
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialogo && (
        <DialogoRegla
          regla={dialogo === 'nueva' ? null : dialogo}
          alCerrar={() => setDialogo(null)}
          alGuardar={async (abiertas) => {
            setDialogo(null);
            setMensaje(
              abiertas
                ? `Regla guardada. Se ${abiertas === 1 ? 'abrió 1 alerta' : `abrieron ${abiertas} alertas`}.`
                : 'Regla guardada.',
            );
            await cargar();
          }}
        />
      )}
    </section>
  );
}

function DialogoRegla({
  regla,
  alCerrar,
  alGuardar,
}: {
  regla: ReglaAlerta | null;
  alCerrar: () => void;
  alGuardar: (abiertas: number) => Promise<void>;
}) {
  const idTipo = useId();
  const [nombre, setNombre] = useState(regla?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoReglaAlerta>(regla?.tipo ?? 'FALTAS_CONSECUTIVAS');
  const [umbral, setUmbral] = useState(regla?.umbral ?? 3);
  const [conAviso, setConAviso] = useState(regla?.cuentaAusenciasConAviso ?? true);
  const [activa, setActiva] = useState(regla?.activa ?? true);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const limites = UMBRAL_REGLA[tipo];

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setEnviando(true);
    const datos = { nombre, umbral, cuentaAusenciasConAviso: conAviso, activa };
    try {
      const r = regla
        ? await api<{ alertasAbiertas: number }>('PUT', `/reglas-alerta/${regla.id}`, datos)
        : await api<{ alertasAbiertas: number }>('POST', '/reglas-alerta', { ...datos, tipo });
      await alGuardar(r.alertasAbiertas);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar la regla'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo titulo={regla ? 'Editar regla' : 'Nueva regla de alerta'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={80}
            error={campos.nombre}
            autoFocus
          />
          <div className="campo">
            <label htmlFor={idTipo}>Tipo</label>
            <select
              id={idTipo}
              value={tipo}
              disabled={Boolean(regla)}
              onChange={(e) => {
                const t = e.target.value as TipoReglaAlerta;
                setTipo(t);
                setUmbral(t === 'FALTAS_CONSECUTIVAS' ? 3 : 30);
              }}
            >
              {TIPOS_REGLA_ALERTA.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_REGLA[t]}
                </option>
              ))}
            </select>
            {regla && <small className="ayuda">El tipo no se cambia: creá otra regla.</small>}
          </div>
          <Campo
            etiqueta={
              tipo === 'FALTAS_CONSECUTIVAS'
                ? 'Cantidad de faltas seguidas'
                : 'Cantidad de días sin asistir'
            }
            type="number"
            min={limites.min}
            max={limites.max}
            value={umbral}
            onChange={(e) => setUmbral(Number(e.target.value))}
            error={campos.umbral}
            ayuda={`Entre ${limites.min} y ${limites.max}.`}
          />
          {tipo === 'FALTAS_CONSECUTIVAS' && (
            <label className="casilla">
              <input
                type="checkbox"
                checked={conAviso}
                onChange={(e) => setConAviso(e.target.checked)}
              />
              Contar también las ausencias avisadas
            </label>
          )}
          <label className="casilla">
            <input type="checkbox" checked={activa} onChange={(e) => setActiva(e.target.checked)} />
            Activa
          </label>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button
              type="submit"
              className="boton primario"
              disabled={enviando || nombre.trim().length < 2}
            >
              {enviando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
