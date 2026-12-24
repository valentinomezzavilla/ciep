import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';

/**
 * Inicio del portal DAI. El panel de cobertura llega en la Etapa D6 (RF-D60); por ahora, accesos a lo
 * que el rol puede usar, lo que espera un DAI (RN-D17) y, para el DAI, su agenda, ficha y asignaciones.
 */
export function InicioDai() {
  const { sesion, puede } = useAuth();
  const p = (recurso: string, accion = 'ver') => puede(PORTALES.DAI, recurso, accion);
  const [miFicha, setMiFicha] = useState<string | null>(null);
  const [sinCubrir, setSinCubrir] = useState<number | null>(null);
  const verSolicitudes = p(RECURSOS.DAI_SOLICITUDES);

  useEffect(() => {
    api<{ id: string | null }>('GET', '/dai/profesionales/mio')
      .then((r) => setMiFicha(r.id))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!verSolicitudes) return;
    api<unknown[]>('GET', '/dai/solicitudes/sin-cubrir')
      .then((l) => setSinCubrir(l.length))
      .catch(() => undefined);
  }, [verSolicitudes]);

  return (
    <>
      <h1>Hola, {sesion?.usuario.nombre}</h1>
      <p className="ayuda">Portal DAI: acompañamiento en la institución del paciente.</p>
      <div className="panel-rol">
        {miFicha && p(RECURSOS.DAI_ACOMPANAMIENTOS, 'crear') && (
          <section className="tarjeta-seccion destacada">
            <h2>Hoy</h2>
            <p className="ayuda">
              Tus jornadas de hoy: llegada, salida y "realizado" con un toque, aun sin señal.
            </p>
            <Link className="boton primario" to="/dai/hoy">
              Abrir Hoy
            </Link>
          </section>
        )}
        {p(RECURSOS.DAI_ACOMPANAMIENTOS) && (
          <section className="tarjeta-seccion">
            <h2>{miFicha ? 'Mi agenda' : 'Agenda'}</h2>
            <p className="ayuda">
              {miFicha
                ? 'Tus jornadas por día, semana y mes.'
                : 'Las jornadas de los DAI, con las que no tienen cobertura.'}
            </p>
            <Link to="/dai/agenda">Abrir la agenda</Link>
          </section>
        )}
        {miFicha && (
          <section className="tarjeta-seccion">
            <h2>Mi ficha</h2>
            <p className="ayuda">Tus datos de contacto, tu disponibilidad y tu documentación.</p>
            <Link to={`/dai/directorio/${miFicha}`}>Ver mi ficha</Link>
          </section>
        )}
        {verSolicitudes && (
          <section className="tarjeta-seccion">
            <h2>Sin cubrir</h2>
            <p className="ayuda">
              {sinCubrir === null
                ? 'Solicitudes abiertas y asignaciones sin DAI.'
                : sinCubrir === 0
                  ? 'No hay nada esperando un DAI.'
                  : `${sinCubrir} ${sinCubrir === 1 ? 'pedido espera' : 'pedidos esperan'} un DAI.`}
            </p>
            <Link to="/dai/solicitudes">Ver solicitudes</Link>
          </section>
        )}
        {p(RECURSOS.DAI_ASIGNACIONES) && (
          <section className="tarjeta-seccion">
            <h2>{miFicha ? 'Mis asignaciones' : 'Asignaciones'}</h2>
            <p className="ayuda">
              {miFicha
                ? 'Los pacientes que acompañás, con su institución y cronograma.'
                : 'Quién acompaña a quién, con tramos y cronograma.'}
            </p>
            <Link to="/dai/asignaciones">Ver asignaciones</Link>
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
