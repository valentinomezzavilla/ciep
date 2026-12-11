import {
  diaDeLaSemana,
  hoyCordoba,
  PORTALES,
  RECURSOS,
  sumarDias,
  type TurnoListado,
} from '@ciep/shared';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import {
  EstadoTurnoChip,
  lugarDe,
  moverMes,
  nombrePersona,
  pacientesDe,
  textoDia,
  textoDiaCorto,
  textoMes,
  ultimoDelMes,
} from './comun';
import { DialogoDetalleTurno } from './DetalleTurno';
import { DialogoNuevoTurno, useParametrosAgenda, useProfesionalesDeAgenda } from './NuevoTurno';

type Vista = 'dia' | 'semana' | 'mes';
const lunesDe = (f: string) => sumarDias(f, 1 - diaDeLaSemana(f));

function rangoDe(vista: Vista, fecha: string): [string, string] {
  if (vista === 'dia') return [fecha, fecha];
  if (vista === 'semana') return [lunesDe(fecha), sumarDias(lunesDe(fecha), 6)];
  const primero = `${fecha.slice(0, 8)}01`;
  const ultimo = ultimoDelMes(fecha);
  return [lunesDe(primero), sumarDias(lunesDe(ultimo), 6)];
}

/** RF-47: agenda por día, semana o mes, por profesional, consultorio o paciente; RF-48: check-in. */
export function AgendaPage() {
  const { puede } = useAuth();
  const [params, setParams] = useSearchParams();
  const vista = (params.get('vista') as Vista | null) ?? 'dia';
  const fecha = params.get('fecha') ?? hoyCordoba();
  const profesionalId = params.get('profesional') ?? '';
  const consultorioId = params.get('consultorio') ?? '';
  const pacienteId = params.get('paciente') ?? '';
  const [cancelados, setCancelados] = useState(false);
  const [turnos, setTurnos] = useState<TurnoListado[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const { parametros } = useParametrosAgenda();
  const profesionales = useProfesionalesDeAgenda();
  const [desde, hasta] = rangoDe(vista, fecha);

  const cambiar = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  // Se recarga al cambiar el rango o los filtros, y a pedido tras cada operación.
  const [version, setVersion] = useState(0);
  const cargar = () => setVersion((v) => v + 1);
  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams({ desde, hasta });
    if (profesionalId) q.set('profesionalId', profesionalId);
    if (consultorioId) q.set('consultorioId', consultorioId);
    if (pacienteId) q.set('pacienteId', pacienteId);
    if (cancelados) q.set('incluirCancelados', '1');
    api<TurnoListado[]>('GET', `/turnos?${q}`)
      .then((r) => {
        if (!vigente) return;
        setTurnos(r);
        setError(null);
      })
      .catch((err: unknown) => {
        if (vigente)
          setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la agenda');
      });
    return () => {
      vigente = false;
    };
  }, [desde, hasta, profesionalId, consultorioId, pacienteId, cancelados, version]);

  const mover = (n: number) =>
    cambiar({
      fecha:
        vista === 'dia'
          ? sumarDias(fecha, n)
          : vista === 'semana'
            ? sumarDias(fecha, 7 * n)
            : moverMes(fecha, n),
    });

  const titulo =
    vista === 'dia'
      ? textoDia(fecha)
      : vista === 'semana'
        ? `Semana del ${textoDiaCorto(desde)} al ${textoDiaCorto(hasta)}`
        : textoMes(fecha);
  const nombrePaciente = useMemo(() => {
    if (!pacienteId || !turnos) return null;
    const p = turnos.flatMap((t) => t.participantes).find((x) => x.pacienteId === pacienteId);
    return p ? nombrePersona(p) : 'paciente elegido';
  }, [pacienteId, turnos]);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Agenda</h1>
        {puede(PORTALES.CENTRO, RECURSOS.AGENDA, 'crear') && (
          <button className="boton primario" onClick={() => setNuevo(true)}>
            Nuevo turno
          </button>
        )}
      </div>

      <div className="barra-agenda">
        <div className="pestanas" role="tablist" aria-label="Vista">
          {(['dia', 'semana', 'mes'] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={vista === v}
              className={vista === v ? 'activa' : undefined}
              onClick={() => cambiar({ vista: v })}
            >
              {v === 'dia' ? 'Día' : v === 'semana' ? 'Semana' : 'Mes'}
            </button>
          ))}
        </div>
        <div className="navegacion-fecha">
          <button className="boton secundario" onClick={() => mover(-1)} aria-label="Anterior">
            ‹
          </button>
          <button className="boton secundario" onClick={() => cambiar({ fecha: '' })}>
            Hoy
          </button>
          <button className="boton secundario" onClick={() => mover(1)} aria-label="Siguiente">
            ›
          </button>
          <input
            type="date"
            aria-label="Ir a la fecha"
            value={fecha}
            onChange={(e) => e.target.value && cambiar({ fecha: e.target.value })}
          />
        </div>
      </div>

      <div className="filtros">
        <select
          aria-label="Profesional"
          value={profesionalId}
          onChange={(e) => cambiar({ profesional: e.target.value })}
        >
          <option value="">Todos los profesionales</option>
          {profesionales.map((p) => (
            <option key={p.id} value={p.id}>
              {nombrePersona(p)}
            </option>
          ))}
        </select>
        <select
          aria-label="Consultorio"
          value={consultorioId}
          onChange={(e) => cambiar({ consultorio: e.target.value })}
        >
          <option value="">Todos los lugares</option>
          {(parametros?.lugares ?? []).map((l) => (
            <optgroup key={l.id} label={l.nombre}>
              {l.consultorios.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {pacienteId && (
          <span className="chip-filtro">
            Paciente: {nombrePaciente}
            <button
              className="enlace"
              onClick={() => cambiar({ paciente: '' })}
              aria-label="Quitar el filtro de paciente"
            >
              ×
            </button>
          </span>
        )}
        <label className="casilla">
          <input
            type="checkbox"
            checked={cancelados}
            onChange={(e) => setCancelados(e.target.checked)}
          />
          Mostrar cancelados y reprogramados
        </label>
      </div>

      <h2 className="titulo-rango">{titulo}</h2>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!turnos && !error && <Cargando />}
      {turnos && vista === 'dia' && (
        <VistaDia
          turnos={turnos}
          alAbrir={setAbierto}
          alCambiar={async (m) => {
            setMensaje(m);
            cargar();
          }}
        />
      )}
      {turnos && vista === 'semana' && (
        <VistaSemana
          desde={desde}
          turnos={turnos}
          alAbrir={setAbierto}
          alElegirDia={(f) => cambiar({ vista: 'dia', fecha: f })}
        />
      )}
      {turnos && vista === 'mes' && (
        <VistaMes
          desde={desde}
          hasta={hasta}
          mes={fecha.slice(0, 7)}
          turnos={turnos}
          alAbrir={setAbierto}
          alElegirDia={(f) => cambiar({ vista: 'dia', fecha: f })}
        />
      )}

      {nuevo && (
        <DialogoNuevoTurno
          inicial={{
            fecha: fecha >= hoyCordoba() ? fecha : hoyCordoba(),
            profesionalId: profesionalId || undefined,
          }}
          alCerrar={() => setNuevo(false)}
          alCreado={(m) => {
            setNuevo(false);
            setMensaje(m);
            cargar();
          }}
        />
      )}
      {abierto && (
        <DialogoDetalleTurno
          turnoId={abierto}
          alCerrar={() => setAbierto(null)}
          alCambiar={(m) => {
            setMensaje(m);
            cargar();
          }}
        />
      )}
    </>
  );
}

/** Vista del día: la lista que usa recepción para el check-in (RF-48). */
function VistaDia({
  turnos,
  alAbrir,
  alCambiar,
}: {
  turnos: TurnoListado[];
  alAbrir: (id: string) => void;
  alCambiar: (mensaje: string) => Promise<void>;
}) {
  const { puede } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const llegada = puede(PORTALES.CENTRO, RECURSOS.ASISTENCIA, 'crear');
  const atencion = puede(PORTALES.CENTRO, RECURSOS.ASISTENCIA, 'editar');
  const hoy = hoyCordoba();

  async function accion(t: TurnoListado, ruta: string, mensaje: string) {
    setError(null);
    try {
      await api('POST', `/turnos/${t.id}/${ruta}`, {});
      await alCambiar(mensaje);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  if (!turnos.length) return <p className="vacio tarjeta-seccion">No hay turnos para este día.</p>;
  return (
    <>
      {error && <Alerta>{error}</Alerta>}
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>Hora</th>
              <th>Paciente</th>
              <th>Profesional</th>
              <th>Lugar</th>
              <th>Estado</th>
              <th>
                <span className="solo-lectores">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {turnos.map((t) => {
              const individual = !t.tipo.grupal;
              const deHoy = t.fecha === hoy;
              return (
                <tr
                  key={t.id}
                  className={
                    ['CANCELADO', 'REPROGRAMADO'].includes(t.estado) ? 'fila-archivada' : undefined
                  }
                >
                  <td>
                    {t.hora}–{t.horaFin}
                  </td>
                  <td>
                    {pacientesDe(t)}
                    {t.tipo.esEvaluacion && <em className="etiqueta"> evaluación</em>}
                  </td>
                  <td>{nombrePersona(t.profesional)}</td>
                  <td>{lugarDe(t)}</td>
                  <td>
                    <EstadoTurnoChip estado={t.estado} />
                  </td>
                  <td className="acciones">
                    {llegada &&
                      deHoy &&
                      individual &&
                      t.estado === 'PROGRAMADO' &&
                      t.modalidad === 'PRESENCIAL' && (
                        <button
                          className="enlace"
                          onClick={() => void accion(t, 'llegada', 'Llegada registrada.')}
                        >
                          Llegó
                        </button>
                      )}
                    {atencion &&
                      deHoy &&
                      (t.estado === 'EN_ESPERA' ||
                        (t.estado === 'PROGRAMADO' && t.modalidad === 'VIRTUAL')) && (
                        <button
                          className="enlace"
                          onClick={() => void accion(t, 'iniciar', 'Atención iniciada.')}
                        >
                          Iniciar
                        </button>
                      )}
                    {atencion && individual && t.estado === 'EN_ATENCION' && (
                      <button
                        className="enlace"
                        onClick={() => void accion(t, 'finalizar', 'Turno finalizado.')}
                      >
                        Finalizar
                      </button>
                    )}
                    <button className="enlace" onClick={() => alAbrir(t.id)}>
                      Ver
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TarjetaTurno({ t, alAbrir }: { t: TurnoListado; alAbrir: (id: string) => void }) {
  return (
    <button
      className={`turno-tarjeta turno-${t.estado.toLowerCase()}`}
      onClick={() => alAbrir(t.id)}
      title={`${t.hora}–${t.horaFin} · ${pacientesDe(t)} · ${nombrePersona(t.profesional)} · ${lugarDe(t)}`}
    >
      <strong>{t.hora}</strong> {pacientesDe(t)}
      <small>
        {t.profesional.apellido} ·{' '}
        {t.modalidad === 'VIRTUAL' ? 'Virtual' : (t.consultorio?.nombre ?? '')}
      </small>
    </button>
  );
}

function VistaSemana({
  desde,
  turnos,
  alAbrir,
  alElegirDia,
}: {
  desde: string;
  turnos: TurnoListado[];
  alAbrir: (id: string) => void;
  alElegirDia: (f: string) => void;
}) {
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(desde, i));
  const hoy = hoyCordoba();
  return (
    <div className="grilla-semana">
      {dias.map((d) => {
        const delDia = turnos.filter((t) => t.fecha === d);
        return (
          <section
            key={d}
            className={d === hoy ? 'dia-semana hoy' : 'dia-semana'}
            aria-label={textoDia(d)}
          >
            <button className="cabecera-dia enlace" onClick={() => alElegirDia(d)}>
              {textoDiaCorto(d)}
            </button>
            {delDia.map((t) => (
              <TarjetaTurno key={t.id} t={t} alAbrir={alAbrir} />
            ))}
            {!delDia.length && <p className="sub vacio-dia">Sin turnos</p>}
          </section>
        );
      })}
    </div>
  );
}

function VistaMes({
  desde,
  hasta,
  mes,
  turnos,
  alAbrir,
  alElegirDia,
}: {
  desde: string;
  hasta: string;
  mes: string;
  turnos: TurnoListado[];
  alAbrir: (id: string) => void;
  alElegirDia: (f: string) => void;
}) {
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  const hoy = hoyCordoba();
  return (
    <div className="grilla-mes" role="grid" aria-label={textoMes(`${mes}-01`)}>
      {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((n) => (
        <div key={n} className="cabecera-mes" role="columnheader">
          {n}
        </div>
      ))}
      {dias.map((d) => {
        const delDia = turnos.filter((t) => t.fecha === d);
        const clases = ['dia-mes', d.startsWith(mes) ? '' : 'fuera-de-mes', d === hoy ? 'hoy' : '']
          .filter(Boolean)
          .join(' ');
        return (
          <div key={d} className={clases} role="gridcell">
            <button
              className="enlace numero-dia"
              onClick={() => alElegirDia(d)}
              aria-label={textoDia(d)}
            >
              {Number(d.slice(8))}
            </button>
            {delDia.slice(0, 3).map((t) => (
              <TarjetaTurno key={t.id} t={t} alAbrir={alAbrir} />
            ))}
            {delDia.length > 3 && (
              <button className="enlace mas-turnos" onClick={() => alElegirDia(d)}>
                +{delDia.length - 3} más
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
