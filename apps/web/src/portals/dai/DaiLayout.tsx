import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { prepararCola } from '../../shared/sin-conexion/cola';
import {
  sincronizarPendientes,
  useColaSinConexion,
} from '../../shared/sin-conexion/sincronizacion';
import { Barra, type EnlaceBarra } from '../../shared/ui/Barra';
import { Cargando } from '../../shared/ui/componentes';
import { Dialogo } from '../../shared/ui/Dialogo';
import { useMarco } from '../../shared/ui/useMarco';

/**
 * Marco del portal DAI (Fase 2). Confirma con el servidor que el usuario puede ingresar (RN-21).
 * El menú solo oculta opciones: cada pedido se valida en el servidor con el rol del portal DAI.
 */
export function DaiLayout() {
  const { sesion, portal, puede, alcance, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');
  const { nav, main, titulo } = useMarco(pathname, 'DAI', verificado === 'ok');
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const { pendientes, enLinea } = useColaSinConexion();
  const usuarioId = sesion?.usuario.id;

  useEffect(() => {
    api('GET', `/portales/${PORTALES.DAI}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  // D4 · RNF-D02: la cola sin señal es de este usuario; lo que haya quedado de antes se envía al entrar.
  useEffect(() => {
    if (verificado !== 'ok' || !usuarioId) return;
    void prepararCola(usuarioId)
      .then(() => sincronizarPendientes())
      .catch(() => undefined);
  }, [verificado, usuarioId]);

  if (!portal(PORTALES.DAI) || verificado === 'denegado')
    return <Navigate to="/portales" replace />;
  if (verificado === 'pendiente') return <Cargando />;

  const ve = (recurso: string) => puede(PORTALES.DAI, recurso, 'ver');
  const enlaces: EnlaceBarra[] = [
    {
      a: '/dai/hoy',
      texto: 'Hoy',
      ver: alcance(PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'crear') === 'propio',
    },
    { a: '/dai/agenda', texto: 'Agenda', ver: ve(RECURSOS.DAI_ACOMPANAMIENTOS) },
    { a: '/dai/pacientes', texto: 'Pacientes', ver: ve(RECURSOS.DAI_PACIENTES) },
    { a: '/dai/solicitudes', texto: 'Solicitudes', ver: ve(RECURSOS.DAI_SOLICITUDES) },
    { a: '/dai/asignaciones', texto: 'Asignaciones', ver: ve(RECURSOS.DAI_ASIGNACIONES) },
    { a: '/dai/directorio', texto: 'Directorio', ver: ve(RECURSOS.DAI_DIRECTORIO) },
    { a: '/dai/instituciones', texto: 'Instituciones', ver: ve(RECURSOS.INSTITUCIONES) },
    { a: '/dai/mapa', texto: 'Mapa', ver: ve(RECURSOS.DAI_MAPA) },
    { a: '/dai/zonas', texto: 'Zonas', ver: ve(RECURSOS.CONFIGURACION) },
  ];
  return (
    <div className="app">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <Barra
        portal="DAI"
        inicio="/dai"
        rol={portal(PORTALES.DAI)!.rol.nombre}
        enlaces={enlaces}
        nav={nav}
        alSalir={() => (pendientes.length ? setConfirmarSalida(true) : void cerrarSesion())}
      />
      {(!enLinea || pendientes.length > 0) && (
        <div className="aviso-sin-conexion" role="status">
          {!enLinea && <strong>Sin señal.</strong>}{' '}
          {pendientes.length > 0
            ? `${pendientes.length} ${pendientes.length === 1 ? 'jornada guardada espera' : 'jornadas guardadas esperan'} conexión para enviarse.`
            : 'Lo que marques en Hoy se guarda en el celular y se envía al volver la conexión.'}
        </div>
      )}
      <main
        id="contenido"
        className="contenido"
        key={pathname}
        ref={main}
        tabIndex={-1}
        aria-label={titulo}
      >
        <Outlet />
      </main>
      {confirmarSalida && (
        <Dialogo titulo="¿Salir sin enviar?" alCerrar={() => setConfirmarSalida(false)}>
          {(cerrar) => (
            <>
              <p>
                Hay {pendientes.length}{' '}
                {pendientes.length === 1 ? 'jornada guardada' : 'jornadas guardadas'} sin señal que
                todavía no se enviaron. Si salís, se borran del celular y vas a tener que
                registrarlas de nuevo con conexión.
              </p>
              <div className="botones-dialogo">
                <button type="button" className="boton" onClick={cerrar}>
                  Quedarme
                </button>
                <button type="button" className="boton peligro" onClick={() => void cerrarSesion()}>
                  Salir y borrar
                </button>
              </div>
            </>
          )}
        </Dialogo>
      )}
    </div>
  );
}
