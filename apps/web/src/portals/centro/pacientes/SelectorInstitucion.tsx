import {
  ETIQUETA_TIPO_INSTITUCION,
  PORTALES,
  RECURSOS,
  type InstitucionOpcion,
} from '@ciep/shared';
import { useEffect, useId, useState } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';

export interface InstitucionElegida {
  id: string;
  nombre: string;
}

/**
 * Fase 2 (AD-D08): la ficha del paciente elige una institución del catálogo en lugar de escribirla.
 * Si no está, quien tiene `instituciones.crear` la da de alta con el nombre; el tipo y la zona se
 * completan después desde el portal DAI.
 */
export function SelectorInstitucion({
  valor,
  alCambiar,
  textoAnterior,
  error,
}: {
  valor: InstitucionElegida | null;
  alCambiar: (v: InstitucionElegida | null) => void;
  /** Texto libre que tenía la ficha antes de la Fase 2, como referencia. */
  textoAnterior?: string | null;
  error?: string;
}) {
  const id = useId();
  const { puede } = useAuth();
  const crear = puede(PORTALES.CENTRO, RECURSOS.INSTITUCIONES, 'crear');
  const [q, setQ] = useState('');
  const [opciones, setOpciones] = useState<InstitucionOpcion[] | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    if (valor) return;
    const t = setTimeout(() => {
      const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      api<InstitucionOpcion[]>('GET', `/instituciones/opciones${params}`).then(setOpciones, () =>
        setOpciones([]),
      );
    }, 250);
    return () => clearTimeout(t);
  }, [q, valor]);

  async function crearRapida() {
    setFallo(null);
    try {
      const nueva = await api<InstitucionOpcion>('POST', '/instituciones/rapida', {
        nombre: q.trim(),
      });
      alCambiar({ id: nueva.id, nombre: nueva.nombre });
      setQ('');
    } catch (err) {
      setFallo(
        err instanceof ErrorDeApi
          ? (err.campos?.nombre ?? err.message)
          : 'No se pudo crear la institución',
      );
    }
  }

  const exacta = opciones?.some((o) => o.nombre.toLowerCase() === q.trim().toLowerCase());
  return (
    <div className="campo selector-institucion">
      <label htmlFor={id}>Institución educativa (opcional)</label>
      {valor ? (
        <div className="acciones-inicio">
          <strong>{valor.nombre}</strong>
          <button type="button" className="enlace" onClick={() => alCambiar(null)}>
            Cambiar o quitar
          </button>
        </div>
      ) : (
        <>
          <input
            id={id}
            type="search"
            placeholder="Buscar por nombre"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
          />
          {opciones && opciones.length > 0 && (
            <ul className="lista-simple opciones-institucion">
              {opciones.slice(0, 8).map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className="enlace"
                    onClick={() => alCambiar({ id: o.id, nombre: o.nombre })}
                  >
                    {o.nombre}
                  </button>
                  <small className="ayuda">{ETIQUETA_TIPO_INSTITUCION[o.tipo]}</small>
                </li>
              ))}
            </ul>
          )}
          {opciones && opciones.length === 0 && q.trim() && (
            <small className="ayuda">No hay instituciones con ese nombre.</small>
          )}
          {crear && q.trim().length >= 2 && !exacta && (
            <button type="button" className="boton" onClick={() => void crearRapida()}>
              Crear «{q.trim()}»
            </button>
          )}
        </>
      )}
      {textoAnterior && (
        <small className="ayuda">Dato anterior (texto libre): {textoAnterior}</small>
      )}
      {(error || fallo) && <small className="error-campo">{error ?? fallo}</small>}
    </div>
  );
}
