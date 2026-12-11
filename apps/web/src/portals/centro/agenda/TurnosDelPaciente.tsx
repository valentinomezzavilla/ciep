import { hoyCordoba, PORTALES, RECURSOS, sumarDias, type TurnoListado } from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta } from '../../../shared/ui/componentes';
import { EstadoTurnoChip, fechaCorta, lugarDe, nombrePersona, textoAsistencia } from './comun';
import { DialogoDetalleTurno } from './DetalleTurno';
import { DialogoNuevoTurno } from './NuevoTurno';

/** Turnos del paciente en su ficha (RF-47, vista por paciente): últimos 30 días y próximos 60. */
export function TurnosDelPaciente({
  paciente,
  editable,
}: {
  paciente: { id: string; nombre: string; apellido: string };
  editable: boolean;
}) {
  const { puede } = useAuth();
  const [turnos, setTurnos] = useState<TurnoListado[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const hoy = hoyCordoba();

  const cargar = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        desde: sumarDias(hoy, -30),
        hasta: sumarDias(hoy, 31),
        pacienteId: paciente.id,
        incluirCancelados: '1',
      });
      setTurnos(await api<TurnoListado[]>('GET', `/turnos?${q}`));
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar los turnos');
    }
  }, [paciente.id, hoy]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (!puede(PORTALES.CENTRO, RECURSOS.AGENDA, 'ver')) return null;
  const proximos = (turnos ?? []).filter((t) => t.fecha >= hoy);
  const pasados = (turnos ?? []).filter((t) => t.fecha < hoy).reverse();
  const fila = (t: TurnoListado) => {
    const yo = t.participantes.find((p) => p.pacienteId === paciente.id);
    return (
      <li key={t.id}>
        <span>
          {fechaCorta(t.fecha)} {t.hora} · {t.tipo.nombre} · {nombrePersona(t.profesional)} ·{' '}
          {lugarDe(t)}
          {yo?.asistencia && <small className="sub"> · {textoAsistencia(yo)}</small>}
        </span>
        <span className="acciones-fila">
          <EstadoTurnoChip estado={t.estado} />
          <button className="enlace" onClick={() => setAbierto(t.id)}>
            Ver
          </button>
        </span>
      </li>
    );
  };

  return (
    <section className="tarjeta-seccion" aria-labelledby="titulo-turnos">
      <div className="encabezado-pagina">
        <h2 id="titulo-turnos">Turnos</h2>
        <span className="acciones-fila">
          <Link to={`/centro/agenda?vista=mes&paciente=${paciente.id}`}>Ver en la agenda</Link>
          {editable && puede(PORTALES.CENTRO, RECURSOS.AGENDA, 'crear') && (
            <button className="boton secundario" onClick={() => setNuevo(true)}>
              Agendar turno
            </button>
          )}
        </span>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {turnos && (
        <>
          <h3 className="subtitulo">Próximos (30 días)</h3>
          {proximos.length ? (
            <ul className="lista-simple">{proximos.map(fila)}</ul>
          ) : (
            <p className="sub">Sin turnos próximos.</p>
          )}
          <h3 className="subtitulo">Últimos 30 días</h3>
          {pasados.length ? (
            <ul className="lista-simple">{pasados.map(fila)}</ul>
          ) : (
            <p className="sub">Sin turnos en los últimos 30 días.</p>
          )}
        </>
      )}
      {nuevo && (
        <DialogoNuevoTurno
          inicial={{ paciente }}
          alCerrar={() => setNuevo(false)}
          alCreado={(m) => {
            setNuevo(false);
            setMensaje(m);
            void cargar();
          }}
        />
      )}
      {abierto && (
        <DialogoDetalleTurno
          turnoId={abierto}
          alCerrar={() => setAbierto(null)}
          alCambiar={(m) => {
            setMensaje(m);
            void cargar();
          }}
        />
      )}
    </section>
  );
}
