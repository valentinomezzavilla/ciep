import { TIPOS_DOCUMENTO } from '@ciep/shared';
import { Campo } from './componentes';

/** Datos de una persona tal como se editan en un formulario (todo texto; vacío = no informado). */
export interface PersonaForm {
  nombre: string;
  apellido: string;
  documentoTipo: string;
  documentoNumero: string;
  fechaNacimiento: string;
  email: string;
  telefono: string;
  domicilio: string;
}

export const personaVacia = (): PersonaForm => ({
  nombre: '',
  apellido: '',
  documentoTipo: 'DNI',
  documentoNumero: '',
  fechaNacimiento: '',
  email: '',
  telefono: '',
  domicilio: '',
});

/** Si no hay número de documento, el tipo tampoco se informa. */
export function normalizarForm(f: PersonaForm) {
  return { ...f, documentoTipo: f.documentoNumero.trim() ? f.documentoTipo : '' };
}

export function CamposPersona({
  valor,
  alCambiar,
  errores,
  soloContacto = false,
}: {
  valor: PersonaForm;
  alCambiar: (nuevo: PersonaForm) => void;
  errores: Record<string, string>;
  /** Solo email, teléfono y domicilio (un profesional editando su propia ficha). */
  soloContacto?: boolean;
}) {
  const set = (campo: keyof PersonaForm) => (e: { target: { value: string } }) =>
    alCambiar({ ...valor, [campo]: e.target.value });
  return (
    <>
      {!soloContacto && (
        <>
          <div className="dos-columnas">
            <Campo
              etiqueta="Nombre"
              value={valor.nombre}
              onChange={set('nombre')}
              error={errores.nombre}
              autoFocus
            />
            <Campo
              etiqueta="Apellido"
              value={valor.apellido}
              onChange={set('apellido')}
              error={errores.apellido}
            />
          </div>
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="doc-tipo">Tipo de documento</label>
              <select id="doc-tipo" value={valor.documentoTipo} onChange={set('documentoTipo')}>
                {TIPOS_DOCUMENTO.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <Campo
              etiqueta="Número de documento"
              value={valor.documentoNumero}
              onChange={set('documentoNumero')}
              error={errores.documentoNumero ?? errores.documentoTipo}
              inputMode="numeric"
            />
          </div>
          <Campo
            etiqueta="Fecha de nacimiento"
            type="date"
            value={valor.fechaNacimiento}
            onChange={set('fechaNacimiento')}
            error={errores.fechaNacimiento}
          />
        </>
      )}
      <div className="dos-columnas">
        <Campo
          etiqueta="Correo"
          type="email"
          value={valor.email}
          onChange={set('email')}
          error={errores.email}
        />
        <Campo
          etiqueta="Teléfono"
          type="tel"
          value={valor.telefono}
          onChange={set('telefono')}
          error={errores.telefono}
        />
      </div>
      <Campo
        etiqueta="Domicilio"
        value={valor.domicilio}
        onChange={set('domicilio')}
        error={errores.domicilio}
      />
    </>
  );
}
