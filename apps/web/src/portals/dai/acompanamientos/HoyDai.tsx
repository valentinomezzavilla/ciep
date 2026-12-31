import { type HoyDai, type ItemSincronizacion, type JornadaHoy } from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { guardarSinConexion, type CambioSinConexion } from '../../../shared/sin-conexion/cola';
import { useColaSinConexion } from '../../../shared/sin-conexion/sincronizacion';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { fechaCorta, mensajeDe } from '../asignaciones/comunes';
import { EtiquetaJornada, nombrePaciente, tituloDia } from './comunes';

type Marca = 'llegada' | 'salida' | 'realizado';

const horaLocal = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'America/Argentina/Cordoba',
      }).format(new Date(iso))
    : null;

/**
 * RNF-D01 · RNF-D02 (D4): lo que el DAI hace hoy, desde el celular. Cada marca es un toque. Sin señal, la
 * llegada, la salida y "realizado" quedan guardados cifrados en el celular y se envían solos al volver la
 * conexión. La lista vive solo en la memoria de la página: no se guarda en el dispositivo (RNF-D03).
 */
export function HoyDai() {
  const [datos, setDatos] = useState<HoyDai | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'info'; texto: string } | null>(null);
  const { pendientes, rechazos, enLinea, olvidarRechazos } = useColaSinConexion();

  const cargar = useCallback(async () => {
    try {
      setDatos(await api<HoyDai>('GET', '/dai/hoy'));
      setError(null);
    } catch (err) {
      setError(
        err instanceof ErrorDeApi && err.estado === 0
          ? 'Sin señal. Las jornadas se ven con conexión; lo que ya marcaste sigue guardado.'
          : mensajeDe(err, 'No se pudo cargar el día'),
      );
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    const alSincronizar = () => void cargar();
    window.addEventListener('ciep-cola-sincronizada', alSincronizar);
    return () => {
      clearTimeout(t);
      window.removeEventListener('ciep-cola-sincronizada', alSincronizar);
    };
  }, [cargar]);

  async function marcar(j: JornadaHoy, marca: Marca) {
    setError(null);
    setMensaje(null);
    if (navigator.onLine) {
      try {
        if (marca === 'realizado')
          await api('POST', `/dai/acompanamientos/${j.id}/resultado`, { resultado: 'REALIZADO' });
        else await api('POST', `/dai/acompanamientos/${j.id}/${marca}`);
        setMensaje({
          tipo: 'ok',
          texto:
            marca === 'llegada'
              ? 'Llegada registrada.'
              : marca === 'salida'
                ? 'Salida registrada.'
                : 'Jornada registrada como realizada.',
        });
        await cargar();
        return;
      } catch (err) {
        if (!(err instanceof ErrorDeApi && err.estado === 0)) {
          setError(mensajeDe(err, 'No se pudo guardar'));
          return;
        }
      }
    }
    const ahora = new Date().toISOString();
    const cambio: CambioSinConexion =
      marca === 'llegada'
        ? { llegadaEn: ahora }
        : marca === 'salida'
          ? { salidaEn: ahora }
          : { resultado: 'REALIZADO' };
    try {
      await guardarSinConexion(j.id, cambio, datos?.horasSinConexion ?? 12);
      setMensaje({
        tipo: 'info',
        texto: 'Sin señal: quedó guardado en el celular y se envía solo cuando vuelva la conexión.',
      });
    } catch {
      setError(
        'Sin señal y este navegador no puede guardar el registro. Probá de nuevo con conexión.',
      );
    }
  }

  const porId = new Map(
    [...(datos?.jornadas ?? []), ...(datos?.pendientes ?? [])].map((j) => [j.id, j]),
  );
  const local = (id: string) => pendientes.find((p) => p.acompanamientoId === id);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Hoy{datos ? ` · ${tituloDia(datos.fecha)}` : ''}</h1>
        <div className="acciones-inicio">
          <Link className="boton" to="/dai/agenda?vista=semana">
            Ver la semana
          </Link>
        </div>
      </div>
      {!enLinea && (
        <Alerta tipo="info">
          Sin señal. Podés marcar llegada, salida y "realizado": se guardan cifrados en el celular
          {datos ? ` hasta ${datos.horasSinConexion} horas` : ''} y se envían solos al volver la
          conexión.
        </Alerta>
      )}
      {mensaje && <Alerta tipo={mensaje.tipo}>{mensaje.texto}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {rechazos.length > 0 && (
        <Alerta>
          <p>No se pudo enviar lo guardado sin señal de:</p>
          <ul>
            {rechazos.map((r) => {
              const j = porId.get(r.acompanamientoId);
              return (
                <li key={r.acompanamientoId}>
                  {j ? `${fechaCorta(j.fecha)} ${j.desde} · ${nombrePaciente(j)}` : 'Una jornada'}:{' '}
                  {r.mensaje}
                </li>
              );
            })}
          </ul>
          <button className="boton" onClick={olvidarRechazos}>
            Entendido
          </button>
        </Alerta>
      )}
      {!datos && !error && <Cargando />}

      {datos && (
        <>
          {datos.jornadas.length === 0 ? (
            <p className="vacio">No tenés acompañamientos hoy.</p>
          ) : (
            <div className="jornadas-hoy">
              {datos.jornadas.map((j) => (
                <TarjetaHoy key={j.id} j={j} local={local(j.id)} conHoras alMarcar={marcar} />
              ))}
            </div>
          )}
          {datos.pendientes.length > 0 && (
            <section>
              <h2>Te faltan registrar</h2>
              <div className="jornadas-hoy">
                {datos.pendientes.map((j) => (
                  <TarjetaHoy key={j.id} j={j} local={local(j.id)} alMarcar={marcar} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

function TarjetaHoy({
  j,
  local,
  conHoras = false,
  alMarcar,
}: {
  j: JornadaHoy;
  local: ItemSincronizacion | undefined;
  /** Llegada y salida solo el mismo día: la hora del toque es la hora real. */
  conHoras?: boolean;
  alMarcar: (j: JornadaHoy, m: Marca) => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const llegada = j.llegadaEn ?? local?.llegadaEn;
  const salida = j.salidaEn ?? local?.salidaEn;
  const realizada = j.estado === 'REGISTRADO' || !!local?.resultado;
  const marcar = async (m: Marca) => {
    setOcupado(true);
    try {
      await alMarcar(j, m);
    } finally {
      setOcupado(false);
    }
  };
  const habilitado = j.puedeRegistrar && !ocupado;

  return (
    <article className="jornada-hoy">
      <header>
        <strong>
          {!conHoras ? `${fechaCorta(j.fecha)} · ` : ''}
          {j.desde} a {j.hasta}
        </strong>
        {local ? (
          <em className="etiqueta jornada-guardada">Guardado sin señal</em>
        ) : (
          <EtiquetaJornada a={j} />
        )}
      </header>
      <p className="paciente-hoy">{nombrePaciente(j)}</p>
      <p className="ayuda">{j.institucion.nombre}</p>
      {j.suplente && <p className="ayuda">Suplencia de {j.titular.nombre}</p>}
      {j.estado !== 'CANCELADO' && (
        <div className="botones-grandes">
          {conHoras && (
            <>
              <button
                className="boton grande"
                disabled={!habilitado || !!llegada}
                onClick={() => void marcar('llegada')}
              >
                {llegada ? `Llegué · ${horaLocal(llegada)}` : 'Llegué'}
              </button>
              <button
                className="boton grande"
                disabled={!habilitado || !!salida}
                onClick={() => void marcar('salida')}
              >
                {salida ? `Me fui · ${horaLocal(salida)}` : 'Me voy'}
              </button>
            </>
          )}
          <button
            className="boton primario grande"
            disabled={!habilitado || realizada}
            onClick={() => void marcar('realizado')}
          >
            {realizada ? 'Registrada' : 'Realizado'}
          </button>
        </div>
      )}
      {!realizada && j.puedeRegistrar && (
        <Link to={`/dai/acompanamientos/${j.id}`} className="enlace-otro">
          Otro resultado o una novedad (con señal)
        </Link>
      )}
    </article>
  );
}
