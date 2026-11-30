import type { PortalDelUsuario } from '@ciep/shared';

export interface ContextoAuth {
  usuario: { id: string; correo: string; nombre: string; apellido: string };
  sesionId: string;
  csrfToken: string;
  /** Se completa la primera vez que un guard lo necesita, para consultar una sola vez por petición. */
  portales?: PortalDelUsuario[];
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: ContextoAuth;
  }
}
