import { type DaiDetalle, type Especialidad, type Zona } from '@ciep/shared';
import { useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Campo } from '../../../shared/ui/componentes';
import {
  CamposPersona,
  normalizarForm,
  personaVacia,
  type PersonaForm,
} from '../../../shared/ui/CamposPersona';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { SelectorZonas } from './DirectorioPage';

const numero = (v: string) => (v.trim() === '' ? null : Number(v));

/**
 * Alta (sin `dai`, CU-D01) o edición de la ficha DAI. Con edición "CONTACTO" (el propio DAI)
 * solo se cambian correo, teléfono y domicilio; el resto lo carga Coordinación (matriz §5.2).
 */
export function DialogoDai({
  dai,
  especialidades,
  zonas,
  alCerrar,
  alGuardado,
}: {
  dai?: DaiDetalle;
  especialidades: Especialidad[];
  zonas: Zona[];
  alCerrar: () => void;
  alGuardado: (d: DaiDetalle) => Promise<void>;
}) {
  const soloContacto = dai?.edicion === 'CONTACTO';
  const d = dai?.datos;
  // RN-D15: si quien edita no ve el domicilio, el campo no se muestra ni se envía (no se borra).
  const veDomicilio = !dai || 'domicilio' in dai;
  const [persona, setPersona] = useState<PersonaForm>(
    dai
      ? {
          nombre: dai.nombre,
          apellido: dai.apellido,
          documentoTipo: d?.documentoTipo ?? 'DNI',
          documentoNumero: d?.documentoNumero ?? '',
          fechaNacimiento: d?.fechaNacimiento ?? '',
          email: dai.email ?? '',
          telefono: dai.telefono ?? '',
          domicilio: dai.domicilio ?? '',
        }
      : personaVacia(),
  );
  const [matricula, setMatricula] = useState(dai?.matricula ?? '');
  const [espIds, setEspIds] = useState<string[]>(dai?.especialidades.map((e) => e.id) ?? []);
  const [zonaIds, setZonaIds] = useState<string[]>(dai?.zonas.map((z) => z.id) ?? []);
  const pf = dai?.perfil;
  const [perfil, setPerfil] = useState({
    titulo: pf?.titulo ?? '',
    formacion: pf?.formacion ?? '',
    experienciaAnios: pf?.experienciaAnios?.toString() ?? '',
    experiencia: pf?.experiencia ?? '',
    radioKm: pf?.radioKm?.toString() ?? '',
    observaciones: pf?.observaciones ?? '',
  });
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const setP = (campo: keyof typeof perfil) => (e: { target: { value: string } }) =>
    setPerfil((p) => ({ ...p, [campo]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    setGuardando(true);
    try {
      const { domicilio, ...p } = normalizarForm(persona);
      const conDomicilio = veDomicilio ? { domicilio } : {};
      const cuerpo = soloContacto
        ? { email: p.email, telefono: p.telefono, ...conDomicilio }
        : {
            ...p,
            ...conDomicilio,
            matricula,
            especialidadIds: espIds,
            zonaIds,
            perfil: {
              ...perfil,
              experienciaAnios: numero(perfil.experienciaAnios),
              radioKm: numero(perfil.radioKm),
            },
          };
      const r = dai
        ? await api<DaiDetalle>('PATCH', `/dai/profesionales/${dai.id}`, cuerpo)
        : await api<DaiDetalle>('POST', '/dai/profesionales', cuerpo);
      await alGuardado(r);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  }

  const alternar = (id: string) =>
    setEspIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Dialogo
      titulo={
        !dai ? 'Nuevo profesional DAI' : soloContacto ? 'Mis datos de contacto' : 'Editar ficha DAI'
      }
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <CamposPersona
            valor={persona}
            alCambiar={setPersona}
            errores={campos}
            soloContacto={soloContacto}
          />
          {!veDomicilio && (
            <p className="ayuda">
              El domicilio exacto solo lo ve quien tiene ese permiso (RN-D15).
            </p>
          )}
          {!soloContacto && (
            <>
              <Campo
                etiqueta="Matrícula (opcional)"
                value={matricula}
                onChange={(e) => setMatricula(e.target.value)}
                error={campos.matricula}
              />
              <fieldset>
                <legend>Especialidades</legend>
                {especialidades.length === 0 && (
                  <p className="ayuda">Todavía no hay especialidades cargadas.</p>
                )}
                {especialidades.map((e) => (
                  <label key={e.id} className="casilla">
                    <input
                      type="checkbox"
                      checked={espIds.includes(e.id)}
                      onChange={() => alternar(e.id)}
                    />
                    {e.nombre}
                  </label>
                ))}
                {campos.especialidadIds && (
                  <small className="error-campo">{campos.especialidadIds}</small>
                )}
              </fieldset>
              <SelectorZonas
                zonas={zonas}
                valor={zonaIds}
                alCambiar={setZonaIds}
                error={campos.zonaIds}
              />
              <fieldset>
                <legend>Perfil profesional</legend>
                <div className="dos-columnas">
                  <Campo
                    etiqueta="Título"
                    value={perfil.titulo}
                    onChange={setP('titulo')}
                    error={campos['perfil.titulo']}
                  />
                  <Campo
                    etiqueta="Formación"
                    value={perfil.formacion}
                    onChange={setP('formacion')}
                    error={campos['perfil.formacion']}
                  />
                  <Campo
                    etiqueta="Años de experiencia"
                    type="number"
                    min={0}
                    value={perfil.experienciaAnios}
                    onChange={setP('experienciaAnios')}
                    error={campos['perfil.experienciaAnios']}
                  />
                  <Campo
                    etiqueta="Distancia que acepta (km)"
                    type="number"
                    min={0}
                    value={perfil.radioKm}
                    onChange={setP('radioKm')}
                    error={campos['perfil.radioKm']}
                  />
                </div>
                <div className="campo">
                  <label htmlFor="dai-experiencia">Experiencia</label>
                  <textarea
                    id="dai-experiencia"
                    rows={3}
                    value={perfil.experiencia}
                    onChange={setP('experiencia')}
                  />
                  {campos['perfil.experiencia'] && (
                    <small className="error-campo">{campos['perfil.experiencia']}</small>
                  )}
                </div>
                <div className="campo">
                  <label htmlFor="dai-observaciones">Observaciones</label>
                  <textarea
                    id="dai-observaciones"
                    rows={2}
                    value={perfil.observaciones}
                    onChange={setP('observaciones')}
                  />
                  <small className="ayuda">
                    Datos laborales, no de salud. No anotes información de pacientes.
                  </small>
                </div>
              </fieldset>
            </>
          )}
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
