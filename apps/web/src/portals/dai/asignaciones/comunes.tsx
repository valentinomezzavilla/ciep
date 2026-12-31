import {
  ETIQUETA_ADVERTENCIA,
  NOMBRES_DIA,
  formatearFecha,
  type Advertencia,
  type CodigoAdvertencia,
  type Franja,
} from '@ciep/shared';
import { useEffect, useState } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';

/** Fechas "AAAA-MM-DD" (sin hora) a "dd/mm/aaaa", sin correr el día por la zona horaria. */
export const fechaCorta = (iso: string | null | undefined) =>
  iso ? formatearFecha(new Date(`${iso}T12:00:00-03:00`)) : '—';

export const mensajeDe = (err: unknown, otro: string) =>
  err instanceof ErrorDeApi ? err.message : otro;

export const textoFranja = (f: Franja) => `${NOMBRES_DIA[f.diaSemana - 1]} ${f.desde} a ${f.hasta}`;

export const textoFranjas = (franjas: Franja[]) =>
  franjas.length ? franjas.map(textoFranja).join(' · ') : 'Sin franjas';

/** Editor controlado de franjas semanales (día, desde, hasta), en hora de Córdoba. */
export function EditorFranjas({
  franjas,
  alCambiar,
  error,
}: {
  franjas: Franja[];
  alCambiar: (f: Franja[]) => void;
  error?: string;
}) {
  const cambiar = (i: number, parte: Partial<Franja>) =>
    alCambiar(franjas.map((f, j) => (j === i ? { ...f, ...parte } : f)));
  return (
    <div className="campo">
      <span className="etiqueta-campo">Franjas semanales</span>
      {franjas.length === 0 && <p className="vacio">Sin franjas.</p>}
      {franjas.map((f, i) => (
        <div className="fila-franja" key={i}>
          <select
            aria-label={`Día de la franja ${i + 1}`}
            value={f.diaSemana}
            onChange={(e) => cambiar(i, { diaSemana: Number(e.target.value) })}
          >
            {NOMBRES_DIA.map((n, d) => (
              <option key={n} value={d + 1}>
                {n}
              </option>
            ))}
          </select>
          <input
            type="time"
            aria-label={`Desde, franja ${i + 1}`}
            value={f.desde}
            onChange={(e) => cambiar(i, { desde: e.target.value })}
          />
          <span>a</span>
          <input
            type="time"
            aria-label={`Hasta, franja ${i + 1}`}
            value={f.hasta}
            onChange={(e) => cambiar(i, { hasta: e.target.value })}
          />
          <button
            type="button"
            className="enlace peligro"
            onClick={() => alCambiar(franjas.filter((_, j) => j !== i))}
          >
            Quitar
          </button>
        </div>
      ))}
      <button
        type="button"
        className="boton"
        onClick={() => alCambiar([...franjas, { diaSemana: 1, desde: '09:00', hasta: '12:00' }])}
      >
        Agregar franja
      </button>
      {error && <small className="error-campo">{error}</small>}
    </div>
  );
}

/** Primer error de franjas que devuelve la API (campo "franjas" o "franjas.N.campo"). */
export const errorDeFranjas = (campos: Record<string, string>) =>
  campos.franjas ?? Object.entries(campos).find(([k]) => k.startsWith('franjas.'))?.[1];

/**
 * RF-D23: pide al servidor las advertencias de un DAI con un cronograma desde una fecha. No guarda nada;
 * se vuelve a pedir cuando cambian los datos.
 */
export function useAdvertencias(
  consulta: {
    profesionalId: string | null;
    desde: string;
    franjas: Franja[];
    asignacionId?: string;
  } | null,
) {
  const [advertencias, setAdvertencias] = useState<Advertencia[] | null>(null);
  const clave = JSON.stringify(consulta);
  useEffect(() => {
    const datos = JSON.parse(clave) as typeof consulta;
    if (!datos?.profesionalId || !datos.desde || !datos.franjas.length) {
      const t = setTimeout(() => setAdvertencias([]), 0);
      return () => clearTimeout(t);
    }
    let vigente = true;
    const t = setTimeout(
      () =>
        void api<{ advertencias: Advertencia[] }>('POST', '/dai/asignaciones/validar', datos).then(
          (r) => vigente && setAdvertencias(r.advertencias),
          // Si las franjas no son válidas todavía, el guardado mostrará el error.
          () => vigente && setAdvertencias([]),
        ),
      300,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [clave]);
  return advertencias;
}

/** RN-D03: muestra las advertencias y pide la justificación para confirmar igual. */
export function BloqueAdvertencias({
  advertencias,
  justificacion,
  alCambiar,
  error,
}: {
  advertencias: Advertencia[] | null;
  justificacion: string;
  alCambiar: (v: string) => void;
  error?: string;
}) {
  if (advertencias === null) return <p className="ayuda">Revisando disponibilidad y choques…</p>;
  if (!advertencias.length)
    return <p className="ayuda ok-texto">Sin advertencias: cubre las franjas sin choques.</p>;
  return (
    <div className="advertencias" role="alert">
      <strong>Antes de confirmar, revisá:</strong>
      <ul>
        {advertencias.map((a, i) => (
          <li key={i}>
            <em className="etiqueta etiqueta-advertencia">{ETIQUETA_ADVERTENCIA[a.codigo]}</em>{' '}
            {a.mensaje}
          </li>
        ))}
      </ul>
      <div className="campo">
        <label htmlFor="justificacion">Justificación para confirmar igual</label>
        <textarea
          id="justificacion"
          rows={2}
          value={justificacion}
          onChange={(e) => alCambiar(e.target.value)}
          aria-invalid={!!error}
        />
        <small className="ayuda">Queda registrada con la asignación (mínimo 10 caracteres).</small>
        {error && <small className="error-campo">{error}</small>}
      </div>
    </div>
  );
}

export function EtiquetasAdvertencia({ codigos }: { codigos: CodigoAdvertencia[] }) {
  return (
    <>
      {codigos.map((c) => (
        <em key={c} className="etiqueta etiqueta-advertencia">
          {ETIQUETA_ADVERTENCIA[c]}
        </em>
      ))}
    </>
  );
}

export const horas = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};
