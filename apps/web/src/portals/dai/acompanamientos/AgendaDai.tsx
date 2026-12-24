import {
  PORTALES,
  RECURSOS,
  hoyCordoba,
  sumarDias,
  type AcompanamientoAgenda,
  type DaiListado,
  type Pagina,
} from '@ciep/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { fechaCorta, mensajeDe } from '../asignaciones/comunes';
import {
  EtiquetaJornada,
  diasDesde,
  lunesDe,
  motivoSinCobertura,
  nombreDiaCorto,
  nombrePaciente,
  primeroDelMes,
  quienCubre,
  sumarMeses,
  tituloDia,
  tituloMes,
} from './comunes';

type Vista = 'dia' | 'semana' | 'mes' | 'sin-cobertura';
const VISTAS: [Vista, string][] = [
  ['dia', 'Día'],
  ['semana', 'Semana'],
  ['mes', 'Mes'],
  ['sin-cobertura', 'Sin cobertura'],
];

/** Período que se pide al servidor para cada vista. El mes abarca sus semanas completas. */
function periodo(vista: Vista, fecha: string) {
  if (vista === 'dia') return { desde: fecha, hasta: fecha };
  if (vista === 'semana') {
    const lunes = lunesDe(fecha);
    return { desde: lunes, hasta: sumarDias(lunes, 6) };
  }
  const desde = lunesDe(primeroDelMes(fecha));
  const ultimo = sumarDias(sumarMeses(fecha, 1), -1);
  return { desde, hasta: sumarDias(lunesDe(ultimo), 6) };
}

/**
 * RF-D32 · CU-D07: agenda de acompañamientos por día, semana y mes, con filtros por DAI, institución y
 * paciente. El DAI ve las suyas; el Líder, las de sus equipos (RN-D14). "Sin cobertura" es la lista de
 * jornadas futuras que nadie cubre, para asignar un suplente (CU-D09).
 */
export function AgendaDai() {
  const { puede } = useAuth();
  const [params, setParams] = useSearchParams();
  const vista = (params.get('vista') as Vista | null) ?? 'semana';
  const fecha = params.get('fecha') ?? hoyCordoba();
  const profesionalId = params.get('profesional') ?? '';
  const institucionId = params.get('institucion') ?? '';
  const pacienteId = params.get('paciente') ?? '';
  const coordina = puede(PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'editar');
  const verDirectorio = puede(PORTALES.DAI, RECURSOS.DAI_DIRECTORIO, 'ver');
  const verInstituciones = puede(PORTALES.DAI, RECURSOS.INSTITUCIONES, 'ver');

  const [items, setItems] = useState<AcompanamientoAgenda[] | null>(null);
  const [truncado, setTruncado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dais, setDais] = useState<DaiListado[]>([]);
  const [instituciones, setInstituciones] = useState<{ id: string; nombre: string }[]>([]);

  const cambiar = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  useEffect(() => {
    if (verDirectorio)
      api<Pagina<DaiListado>>('GET', '/dai/profesionales?porPagina=100')
        .then((r) => setDais(r.items))
        .catch(() => undefined);
    if (verInstituciones)
      api<Pagina<{ id: string; nombre: string }>>('GET', '/dai/instituciones?porPagina=100')
        .then((r) => setInstituciones(r.items))
        .catch(() => undefined);
  }, [verDirectorio, verInstituciones]);

  const rango = useMemo(() => periodo(vista, fecha), [vista, fecha]);

  const cargar = useCallback(async () => {
    setItems(null);
    try {
      if (vista === 'sin-cobertura') {
        setItems(await api<AcompanamientoAgenda[]>('GET', '/dai/acompanamientos/sin-cobertura'));
        setTruncado(false);
      } else {
        const q = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta });
        if (profesionalId) q.set('profesionalId', profesionalId);
        if (institucionId) q.set('institucionId', institucionId);
        if (pacienteId) q.set('pacienteId', pacienteId);
        const r = await api<{ items: AcompanamientoAgenda[]; truncado: boolean }>(
          'GET',
          `/dai/agenda?${q}`,
        );
        setItems(r.items);
        setTruncado(r.truncado);
      }
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la agenda'));
    }
  }, [vista, rango, profesionalId, institucionId, pacienteId]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  const mover = (paso: number) => {
    const nueva =
      vista === 'dia'
        ? sumarDias(fecha, paso)
        : vista === 'semana'
          ? sumarDias(fecha, 7 * paso)
          : sumarMeses(fecha, paso);
    cambiar({ fecha: nueva });
  };
  const titulo =
    vista === 'dia'
      ? tituloDia(fecha)
      : vista === 'semana'
        ? `Semana del ${fechaCorta(rango.desde)} al ${fechaCorta(rango.hasta)}`
        : tituloMes(fecha);
  const porDia = (dia: string) => (items ?? []).filter((a) => a.fecha === dia);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Agenda</h1>
      </div>
      <div className="pestanas" role="tablist" aria-label="Vista">
        {VISTAS.filter(([v]) => v !== 'sin-cobertura' || coordina).map(([v, texto]) => (
          <button
            key={v}
            role="tab"
            aria-selected={vista === v}
            className={vista === v ? 'activa' : undefined}
            onClick={() => cambiar({ vista: v })}
          >
            {texto}
          </button>
        ))}
      </div>

      {vista !== 'sin-cobertura' && (
        <div className="filtros agenda-filtros">
          <div className="navegacion-agenda">
            <button className="boton" onClick={() => mover(-1)} aria-label="Anterior">
              ←
            </button>
            <button className="boton" onClick={() => cambiar({ fecha: null })}>
              Hoy
            </button>
            <button className="boton" onClick={() => mover(1)} aria-label="Siguiente">
              →
            </button>
            <strong>{titulo}</strong>
          </div>
          {verDirectorio && dais.length > 0 && (
            <select
              aria-label="DAI"
              value={profesionalId}
              onChange={(e) => cambiar({ profesional: e.target.value })}
            >
              <option value="">Todos los DAI</option>
              {dais.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.apellido}, {d.nombre}
                </option>
              ))}
            </select>
          )}
          {verInstituciones && instituciones.length > 0 && (
            <select
              aria-label="Institución"
              value={institucionId}
              onChange={(e) => cambiar({ institucion: e.target.value })}
            >
              <option value="">Todas las instituciones</option>
              {instituciones.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.nombre}
                </option>
              ))}
            </select>
          )}
          {pacienteId && (
            <button className="boton" onClick={() => cambiar({ paciente: null })}>
              Quitar el filtro de paciente
            </button>
          )}
        </div>
      )}

      {error && <Alerta>{error}</Alerta>}
      {truncado && (
        <Alerta tipo="info">
          Hay más jornadas de las que se muestran: filtrá por DAI o institución.
        </Alerta>
      )}
      {!items && !error && <Cargando />}

      {items && vista === 'sin-cobertura' && <ListaSinCobertura items={items} />}
      {items && vista === 'dia' && <ListaDelDia items={items} />}
      {items && vista === 'semana' && (
        <div className="agenda-semana">
          {diasDesde(rango.desde, 7).map((dia) => (
            <section key={dia} className={dia === hoyCordoba() ? 'dia-agenda hoy' : 'dia-agenda'}>
              <h2>
                <button className="enlace" onClick={() => cambiar({ vista: 'dia', fecha: dia })}>
                  {nombreDiaCorto(dia)} {dia.slice(8)}
                </button>
              </h2>
              {porDia(dia).length === 0 && <p className="vacio">—</p>}
              {porDia(dia).map((a) => (
                <TarjetaJornada key={a.id} a={a} />
              ))}
            </section>
          ))}
        </div>
      )}
      {items && vista === 'mes' && (
        <div className="agenda-mes" role="grid" aria-label={tituloMes(fecha)}>
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
            <div key={d} className="cabecera-mes" role="columnheader">
              {d}
            </div>
          ))}
          {diasDesde(
            rango.desde,
            Math.round((Date.parse(rango.hasta) - Date.parse(rango.desde)) / 864e5) + 1,
          ).map((dia) => {
            const del = porDia(dia);
            const fuera = dia.slice(0, 7) !== fecha.slice(0, 7);
            return (
              <div
                key={dia}
                role="gridcell"
                className={`celda-mes${fuera ? ' fuera' : ''}${dia === hoyCordoba() ? ' hoy' : ''}`}
              >
                <button className="enlace" onClick={() => cambiar({ vista: 'dia', fecha: dia })}>
                  {Number(dia.slice(8))}
                </button>
                {del.slice(0, 3).map((a) => (
                  <Link key={a.id} to={`/dai/acompanamientos/${a.id}`} className="chip-jornada">
                    {a.desde} {nombrePaciente(a)}
                  </Link>
                ))}
                {del.length > 3 && <small>y {del.length - 3} más</small>}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function TarjetaJornada({ a }: { a: AcompanamientoAgenda }) {
  return (
    <Link to={`/dai/acompanamientos/${a.id}`} className="tarjeta-jornada">
      <strong>
        {a.desde} a {a.hasta}
      </strong>
      <span>{nombrePaciente(a)}</span>
      <small>{a.institucion.nombre}</small>
      <small>{quienCubre(a)}</small>
      <EtiquetaJornada a={a} />
    </Link>
  );
}

function ListaDelDia({ items }: { items: AcompanamientoAgenda[] }) {
  if (!items.length) return <p className="vacio">No hay acompañamientos este día.</p>;
  return (
    <ul className="lista-jornadas">
      {items.map((a) => (
        <li key={a.id}>
          <TarjetaJornada a={a} />
          {a.puedeRegistrar && (
            <Link className="boton primario" to={`/dai/acompanamientos/${a.id}`}>
              Registrar
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function ListaSinCobertura({ items }: { items: AcompanamientoAgenda[] }) {
  return (
    <div className="tabla-contenedor">
      <table>
        <thead>
          <tr>
            <th>Día</th>
            <th>Horario</th>
            <th>Paciente</th>
            <th>Institución</th>
            <th>DAI titular</th>
            <th>Motivo</th>
            <th>
              <span className="solo-lectores">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={7} className="vacio">
                Todas las jornadas próximas tienen quien las cubra.
              </td>
            </tr>
          )}
          {items.map((a) => (
            <tr key={a.id}>
              <td>{fechaCorta(a.fecha)}</td>
              <td>
                {a.desde} a {a.hasta}
              </td>
              <td>{nombrePaciente(a)}</td>
              <td>{a.institucion.nombre}</td>
              <td>{a.titular.nombre}</td>
              <td>{motivoSinCobertura(a)}</td>
              <td className="acciones">
                <Link to={`/dai/acompanamientos/${a.id}`}>Asignar suplente</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
