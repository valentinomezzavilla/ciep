import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Barra, type EnlaceBarra } from '../../shared/ui/Barra';
import { Cargando } from '../../shared/ui/componentes';
import { useMarco } from '../../shared/ui/useMarco';
import { MensajesSinLeer } from './notificaciones/NotificacionesPage';

/** Marco del portal CENTRO CIEP. Confirma con el servidor que el usuario puede ingresar (RN-21). */
export function CentroLayout() {
  const { portal, puede, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');
  const { nav, main, titulo } = useMarco(pathname, 'CENTRO', verificado === 'ok');

  useEffect(() => {
    api('GET', `/portales/${PORTALES.CENTRO}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  if (!portal(PORTALES.CENTRO) || verificado === 'denegado')
    return <Navigate to="/portales" replace />;
  if (verificado === 'pendiente') return <Cargando />;

  const ve = (...recursos: string[]) => recursos.some((r) => puede(PORTALES.CENTRO, r, 'ver'));
  const enlaces: EnlaceBarra[] = [
    { a: '/centro/agenda', texto: 'Agenda', ver: ve(RECURSOS.AGENDA) },
    { a: '/centro/pacientes', texto: 'Pacientes', ver: ve(RECURSOS.PACIENTES) },
    { a: '/centro/admisiones', texto: 'Admisiones', ver: ve('admisiones') },
    { a: '/centro/alertas', texto: 'Alertas', ver: ve(RECURSOS.ALERTAS, RECURSOS.REGLAS_ALERTA) },
    {
      a: '/centro/mensajes',
      texto: 'Mensajes',
      ver: ve(RECURSOS.MENSAJES),
      tambien: '/centro/avisos',
      extra: <MensajesSinLeer />,
    },
    { a: '/centro/reportes', texto: 'Reportes', ver: ve(RECURSOS.REPORTES), grupo: 'Gestión' },
    { a: '/centro/equipos', texto: 'Equipos', ver: ve(RECURSOS.EQUIPOS), grupo: 'Gestión' },
    {
      a: '/centro/profesionales',
      texto: 'Profesionales',
      ver: ve(RECURSOS.PROFESIONALES, RECURSOS.PROFESIONALES_DATOS_BASICOS),
      grupo: 'Gestión',
    },
    {
      a: '/centro/consultorios',
      texto: 'Consultorios',
      ver: ve(RECURSOS.CONSULTORIOS),
      grupo: 'Gestión',
    },
    {
      a: '/centro/financiadores',
      texto: 'Financiadores',
      ver: ve(RECURSOS.FINANCIADORES),
      grupo: 'Gestión',
    },
    { a: '/centro/usuarios', texto: 'Usuarios', ver: ve(RECURSOS.USUARIOS), grupo: 'Sistema' },
    { a: '/centro/roles', texto: 'Roles', ver: ve(RECURSOS.USUARIOS), grupo: 'Sistema' },
    {
      a: '/centro/configuracion',
      texto: 'Configuración',
      ver: ve(RECURSOS.CONFIGURACION),
      grupo: 'Sistema',
    },
    { a: '/centro/auditoria', texto: 'Auditoría', ver: ve(RECURSOS.AUDITORIA), grupo: 'Sistema' },
  ];
  return (
    <div className="app">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <Barra
        portal="CENTRO"
        inicio="/centro"
        rol={portal(PORTALES.CENTRO)!.rol.nombre}
        enlaces={enlaces}
        nav={nav}
        alSalir={() => void cerrarSesion()}
      />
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
    </div>
  );
}
