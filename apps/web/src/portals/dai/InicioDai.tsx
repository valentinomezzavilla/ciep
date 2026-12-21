import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';

/**
 * Inicio del portal DAI (D1). El panel de cobertura llega en la Etapa D6 (RF-D60);
 * por ahora, accesos a lo que el rol puede usar y, para el DAI, su propia ficha.
 */
export function InicioDai() {
  const { sesion, puede } = useAuth();
  const p = (recurso: string, accion = 'ver') => puede(PORTALES.DAI, recurso, accion);
  const [miFicha, setMiFicha] = useState<string | null>(null);

  useEffect(() => {
    api<{ id: string | null }>('GET', '/dai/profesionales/mio')
      .then((r) => setMiFicha(r.id))
      .catch(() => undefined);
  }, []);

  return (
    <>
      <h1>Hola, {sesion?.usuario.nombre}</h1>
      <p className="ayuda">
        Portal DAI: acompañamiento en la institución del paciente. Las solicitudes, asignaciones y
        el cronograma se suman en las próximas etapas.
      </p>
      <div className="panel-rol">
        {miFicha && (
          <section className="tarjeta-seccion">
            <h2>Mi ficha</h2>
            <p className="ayuda">Tus datos de contacto, tu disponibilidad y tu documentación.</p>
            <Link to={`/dai/directorio/${miFicha}`}>Ver mi ficha</Link>
          </section>
        )}
        {p(RECURSOS.DAI_DIRECTORIO) && (
          <section className="tarjeta-seccion">
            <h2>Directorio</h2>
            <p className="ayuda">
              Profesionales DAI con su estado, zonas, especialidades y disponibilidad.
            </p>
            <Link to="/dai/directorio">Abrir el directorio</Link>
          </section>
        )}
        {p(RECURSOS.INSTITUCIONES) && (
          <section className="tarjeta-seccion">
            <h2>Instituciones</h2>
            <p className="ayuda">Escuelas y jardines con sus contactos y requisitos.</p>
            <Link to="/dai/instituciones">Ver instituciones</Link>
          </section>
        )}
      </div>
    </>
  );
}
