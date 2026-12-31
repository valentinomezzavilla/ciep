import { useEffect, useLayoutEffect, useRef } from 'react';

/** Título de cada pantalla: [listado, ficha]. Nunca lleva nombres: el título queda en el historial del navegador. */
const PANTALLAS: Record<string, [string, string?]> = {
  acompanamientos: ['Agenda', 'Jornada'],
  admisiones: ['Admisiones', 'Admisión'],
  agenda: ['Agenda'],
  alertas: ['Alertas', 'Alerta'],
  asignaciones: ['Asignaciones', 'Asignación'],
  auditoria: ['Auditoría'],
  avisos: ['Avisos'],
  configuracion: ['Configuración'],
  consultorios: ['Consultorios'],
  directorio: ['Directorio', 'Ficha del DAI'],
  equipos: ['Equipos', 'Equipo'],
  financiadores: ['Financiadores'],
  historial: ['Historial', 'Acceso de emergencia'],
  hoy: ['Hoy'],
  instituciones: ['Instituciones', 'Ficha de la institución'],
  mapa: ['Mapa'],
  mensajes: ['Mensajes', 'Conversación'],
  notificaciones: ['Notificaciones'],
  pacientes: ['Pacientes', 'Ficha del paciente'],
  profesionales: ['Profesionales', 'Ficha del profesional'],
  reportes: ['Reportes'],
  roles: ['Roles'],
  solicitudes: ['Solicitudes', 'Solicitud'],
  usuarios: ['Usuarios'],
  zonas: ['Zonas'],
};

function tituloDe(pathname: string) {
  const [, , seccion = '', id, sub] = pathname.split('/');
  if (sub === 'historial') return 'Historial clínico';
  const [listado, ficha] = PANTALLAS[seccion] ?? ['Inicio'];
  return (id && ficha) || listado;
}

/** Lo común al marco de los dos portales: el enlace activo de la barra, el título y el foco al cambiar de pantalla. */
export function useMarco(pathname: string, portal: string, listo: boolean) {
  const nav = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const anterior = useRef(pathname);
  const titulo = tituloDe(pathname);

  // La selección de la barra se desliza: se mide el enlace activo y se mueve un solo indicador.
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const mover = () => {
      const activo = el.querySelector<HTMLElement>(':scope > .active');
      el.style.setProperty('--x', `${activo?.offsetLeft ?? 0}px`);
      el.style.setProperty('--ancho', `${activo?.offsetWidth ?? 0}px`);
      el.style.setProperty('--y', `${activo?.offsetTop ?? 0}px`);
      el.style.setProperty('--alto', `${activo?.offsetHeight ?? 0}px`);
      if (!activo) return;
      el.dataset.listo = '1';
      // En pantallas angostas la barra se desplaza: el enlace activo queda centrado.
      el.scrollLeft = activo.offsetLeft - (el.clientWidth - activo.offsetWidth) / 2;
    };
    mover();
    window.addEventListener('resize', mover);
    void document.fonts?.ready.then(mover);
    return () => window.removeEventListener('resize', mover);
  }, [pathname, listo]);

  // Al cambiar de pantalla el foco pasa al contenido, salvo que la pantalla nueva ya haya enfocado un campo.
  useEffect(() => {
    document.title = `${titulo} · CIEP ${portal}`;
    if (anterior.current !== pathname && !main.current?.contains(document.activeElement))
      main.current?.focus({ preventScroll: true });
    anterior.current = pathname;
  }, [pathname, titulo, portal]);

  return { nav, main, titulo };
}
