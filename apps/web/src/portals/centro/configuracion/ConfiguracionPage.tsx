import {
  formatearFechaHora,
  NOMBRES_DIA,
  PORTALES,
  RECURSOS,
  type FranjaHoraria,
  type ParametroConfiguracion,
  type TipoTurno,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';

/** D-046 (1): parámetros del sistema y tipos de turno, editables sin tocar código. */
export function ConfiguracionPage() {
  const { puede } = useAuth();
  const editable = puede(PORTALES.CENTRO, RECURSOS.CONFIGURACION, 'editar');
  const [parametros, setParametros] = useState<ParametroConfiguracion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setParametros(await api<ParametroConfiguracion[]>('GET', '/configuracion/parametros'));
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la configuración');
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function guardar(clave: string, valor: unknown) {
    setMensaje(null);
    await api('PUT', `/configuracion/parametros/${clave}`, { valor });
    setMensaje('Cambio guardado.');
    await cargar();
  }

  const grupos = [...new Set((parametros ?? []).map((p) => p.grupo))];
  return (
    <>
      <h1>Configuración</h1>
      <p className="sub">
        Parámetros del sistema. Cada cambio queda registrado en la auditoría con quién y cuándo lo
        hizo.
      </p>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!parametros && !error && <Cargando />}
      {grupos.map((g) => (
        <section key={g} className="tarjeta-seccion">
          <h2>{g}</h2>
          {parametros!
            .filter((p) => p.grupo === g)
            .map((p) => (
              <EditorParametro
                key={p.clave}
                parametro={p}
                editable={editable}
                alGuardar={guardar}
              />
            ))}
        </section>
      ))}
      <TiposDeTurno editable={editable} />
    </>
  );
}

function EditorParametro({
  parametro: p,
  editable,
  alGuardar,
}: {
  parametro: ParametroConfiguracion;
  editable: boolean;
  alGuardar: (clave: string, valor: unknown) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function enviar(valor: unknown) {
    setError(null);
    setGuardando(true);
    try {
      await alGuardar(p.clave, valor);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="parametro">
      <h3 className="subtitulo">{p.etiqueta}</h3>
      <p className="sub">{p.ayuda}</p>
      {p.clave === 'agenda_horario_centro' ? (
        <EditorHorario
          valor={p.valor as FranjaHoraria[]}
          editable={editable}
          guardando={guardando}
          alGuardar={enviar}
        />
      ) : p.clave === 'admision_consentimientos_requeridos' ? (
        <EditorLista
          valor={p.valor as string[]}
          editable={editable}
          guardando={guardando}
          alGuardar={enviar}
        />
      ) : typeof p.valor === 'boolean' ? (
        <EditorSiNo valor={p.valor} editable={editable} guardando={guardando} alGuardar={enviar} />
      ) : (
        <EditorNumero
          valor={p.valor as number}
          opciones={p.clave === 'agenda_intervalo_minutos' ? [5, 10, 15, 20, 30, 60] : undefined}
          editable={editable}
          guardando={guardando}
          alGuardar={enviar}
        />
      )}
      {error && <Alerta>{error}</Alerta>}
      <small className="sub">
        Último cambio: {formatearFechaHora(p.actualizadoEn)}
        {p.actualizadoPor ? ` · ${p.actualizadoPor}` : ''}
      </small>
    </div>
  );
}

type PropsEditor<T> = {
  valor: T;
  editable: boolean;
  guardando: boolean;
  alGuardar: (v: T) => Promise<void>;
};

function EditorNumero({
  valor,
  opciones,
  editable,
  guardando,
  alGuardar,
}: PropsEditor<number> & { opciones?: number[] }) {
  const [v, setV] = useState(valor);
  return (
    <form
      className="fila-parametro"
      onSubmit={(e) => {
        e.preventDefault();
        void alGuardar(v);
      }}
    >
      {opciones ? (
        <select
          aria-label="Valor"
          value={v}
          disabled={!editable}
          onChange={(e) => setV(Number(e.target.value))}
        >
          {opciones.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          aria-label="Valor"
          type="number"
          value={v}
          disabled={!editable}
          onChange={(e) => setV(Number(e.target.value))}
        />
      )}
      {editable && (
        <button className="boton secundario" disabled={guardando || v === valor}>
          Guardar
        </button>
      )}
    </form>
  );
}

function EditorSiNo({ valor, editable, guardando, alGuardar }: PropsEditor<boolean>) {
  return (
    <label className="casilla">
      <input
        type="checkbox"
        checked={valor}
        disabled={!editable || guardando}
        onChange={(e) => void alGuardar(e.target.checked)}
      />
      {valor ? 'Activado' : 'Desactivado'}
    </label>
  );
}

function EditorLista({ valor, editable, guardando, alGuardar }: PropsEditor<string[]>) {
  const [items, setItems] = useState(valor);
  const [nuevo, setNuevo] = useState('');
  const cambiado = JSON.stringify(items) !== JSON.stringify(valor);
  return (
    <div>
      <ul className="lista-simple">
        {items.map((t, i) => (
          <li key={t}>
            <span>{t}</span>
            {editable && (
              <button
                className="enlace peligro"
                onClick={() => setItems(items.filter((_, j) => j !== i))}
              >
                Quitar
              </button>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <form
          className="fila-parametro"
          onSubmit={(e) => {
            e.preventDefault();
            if (nuevo.trim()) setItems([...items, nuevo.trim()]);
            setNuevo('');
          }}
        >
          <input
            aria-label="Nuevo tipo"
            value={nuevo}
            maxLength={100}
            onChange={(e) => setNuevo(e.target.value)}
          />
          <button className="boton secundario">Agregar</button>
          <button
            type="button"
            className="boton primario"
            disabled={guardando || !cambiado}
            onClick={() => void alGuardar(items)}
          >
            Guardar lista
          </button>
        </form>
      )}
    </div>
  );
}

function EditorHorario({ valor, editable, guardando, alGuardar }: PropsEditor<FranjaHoraria[]>) {
  const [franjas, setFranjas] = useState(valor);
  const cambiado = JSON.stringify(franjas) !== JSON.stringify(valor);
  const cambiar = (i: number, campo: 'desde' | 'hasta', v: string) =>
    setFranjas(franjas.map((f, j) => (j === i ? { ...f, [campo]: v } : f)));
  return (
    <div>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>Día</th>
              <th>Franjas</th>
              <th>
                <span className="solo-lectores">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {NOMBRES_DIA.map((nombre, d) => {
              const dia = d + 1;
              const delDia = franjas.map((f, i) => ({ f, i })).filter(({ f }) => f.dia === dia);
              return (
                <tr key={dia}>
                  <td>{nombre}</td>
                  <td>
                    {delDia.length === 0 && <span className="sub">Cerrado</span>}
                    {delDia.map(({ f, i }) => (
                      <span key={i} className="franja">
                        <input
                          type="time"
                          aria-label={`${nombre} desde`}
                          value={f.desde}
                          disabled={!editable}
                          onChange={(e) => cambiar(i, 'desde', e.target.value)}
                        />
                        a
                        <input
                          type="time"
                          aria-label={`${nombre} hasta`}
                          value={f.hasta}
                          disabled={!editable}
                          onChange={(e) => cambiar(i, 'hasta', e.target.value)}
                        />
                        {editable && (
                          <button
                            className="enlace peligro"
                            aria-label={`Quitar franja del ${nombre}`}
                            onClick={() => setFranjas(franjas.filter((_, j) => j !== i))}
                          >
                            Quitar
                          </button>
                        )}
                      </span>
                    ))}
                  </td>
                  <td className="acciones">
                    {editable && (
                      <button
                        className="enlace"
                        onClick={() =>
                          setFranjas([...franjas, { dia, desde: '09:00', hasta: '13:00' }])
                        }
                      >
                        Agregar franja
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <button
          className="boton primario"
          disabled={guardando || !cambiado}
          onClick={() => void alGuardar(franjas)}
        >
          Guardar horario
        </button>
      )}
    </div>
  );
}

function TiposDeTurno({ editable }: { editable: boolean }) {
  const [tipos, setTipos] = useState<TipoTurno[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<TipoTurno | 'nuevo' | null>(null);

  const cargar = useCallback(async () => {
    try {
      setTipos(await api<TipoTurno[]>('GET', '/configuracion/tipos-turno?todos=1'));
    } catch (err) {
      setError(
        err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar los tipos de turno',
      );
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function alternar(t: TipoTurno) {
    setMensaje(null);
    setError(null);
    try {
      await api('PATCH', `/configuracion/tipos-turno/${t.id}`, { activo: !t.activo });
      setMensaje(t.activo ? 'Tipo de turno desactivado.' : 'Tipo de turno reactivado.');
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cambiar el tipo de turno');
    }
  }

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Tipos de turno</h2>
        {editable && (
          <button className="boton secundario" onClick={() => setDialogo('nuevo')}>
            Nuevo tipo
          </button>
        )}
      </div>
      <p className="sub">
        La duración es la sugerida al agendar. Los tipos grupales (talleres) tienen cupo. La
        evaluación de admisión es del sistema (A7).
      </p>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!tipos && !error && <Cargando />}
      {tipos && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Modalidad</th>
                <th>Duración</th>
                <th>Cupo</th>
                <th>Estado</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {tipos.map((t) => (
                <tr key={t.id} className={t.activo ? undefined : 'fila-archivada'}>
                  <td>
                    {t.nombre}
                    {t.esSistema && <em className="etiqueta"> del sistema</em>}
                  </td>
                  <td>{t.grupal ? 'Grupal' : 'Individual'}</td>
                  <td>{t.duracionMinutos} min</td>
                  <td>{t.cupoMaximo ?? '—'}</td>
                  <td>{t.activo ? 'Activo' : 'Desactivado'}</td>
                  <td className="acciones">
                    {editable && (
                      <button className="enlace" onClick={() => setDialogo(t)}>
                        Editar
                      </button>
                    )}
                    {editable && !t.esSistema && (
                      <button
                        className={t.activo ? 'enlace peligro' : 'enlace'}
                        onClick={() => void alternar(t)}
                      >
                        {t.activo ? 'Desactivar' : 'Reactivar'}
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
        <DialogoTipoTurno
          tipo={dialogo === 'nuevo' ? null : dialogo}
          alCerrar={() => setDialogo(null)}
          alGuardado={async (m) => {
            setDialogo(null);
            setMensaje(m);
            await cargar();
          }}
        />
      )}
    </section>
  );
}

function DialogoTipoTurno({
  tipo,
  alCerrar,
  alGuardado,
}: {
  tipo: TipoTurno | null;
  alCerrar: () => void;
  alGuardado: (mensaje: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(tipo?.nombre ?? '');
  const [grupal, setGrupal] = useState(tipo?.grupal ?? false);
  const [duracion, setDuracion] = useState(tipo?.duracionMinutos ?? 45);
  const [cupo, setCupo] = useState(tipo?.cupoMaximo ?? 8);
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});

  async function guardar(e: FormEvent) {
    e.preventDefault();
    try {
      if (tipo)
        await api('PATCH', `/configuracion/tipos-turno/${tipo.id}`, {
          nombre,
          duracionMinutos: duracion,
          ...(tipo.grupal ? { cupoMaximo: cupo } : {}),
        });
      else
        await api('POST', '/configuracion/tipos-turno', {
          nombre,
          grupal,
          duracionMinutos: duracion,
          cupoMaximo: grupal ? cupo : null,
        });
      await alGuardado(tipo ? 'Tipo de turno actualizado.' : 'Tipo de turno creado.');
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
      setCampos(err instanceof ErrorDeApi ? (err.campos ?? {}) : {});
    }
  }

  const esGrupal = tipo ? tipo.grupal : grupal;
  return (
    <Dialogo titulo={tipo ? 'Editar tipo de turno' : 'Nuevo tipo de turno'} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={(e) => void guardar(e)} noValidate>
          <Campo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={campos.nombre}
          />
          {!tipo && (
            <label className="casilla">
              <input
                type="checkbox"
                checked={grupal}
                onChange={(e) => setGrupal(e.target.checked)}
              />
              Grupal (taller o grupo, con cupo)
            </label>
          )}
          <div className="dos-columnas">
            <Campo
              etiqueta="Duración (minutos)"
              type="number"
              min={10}
              max={480}
              step={5}
              value={duracion}
              onChange={(e) => setDuracion(Number(e.target.value))}
              error={campos.duracionMinutos}
            />
            {esGrupal && (
              <Campo
                etiqueta="Cupo máximo"
                type="number"
                min={2}
                max={100}
                value={cupo}
                onChange={(e) => setCupo(Number(e.target.value))}
                error={campos.cupoMaximo}
              />
            )}
          </div>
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
