import { PORTALES, RECURSOS, TIPOS_PUNTO, ubicarPuntoSchema, type Accion } from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { leerMapa, marcarPunto, ubicarPendientes } from './dai-mapa.service';

const paramsSchema = z.object({
  tipo: z.enum(TIPOS_PUNTO),
  id: z.uuid('Identificador inválido'),
});

/** Mapa de DAI e instituciones: solo Dirección y el Administrador por defecto (D-060). */
export function rutasMapaDai(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) => exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_MAPA, accion);

  /**
   * El mapa muestra a todos, así que no admite alcance "propio" (falla cerrado). Los DAI van solo si
   * además el rol ve los domicilios de todos (RN-D15).
   */
  async function veDai(req: Request, accion: Accion): Promise<boolean> {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
    if (!portal || alcanceDe(portal, RECURSOS.DAI_MAPA, accion) !== 'todos') throw prohibido();
    return alcanceDe(portal, RECURSOS.DAI_DOMICILIO, 'ver') === 'todos';
  }

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', puede('ver'), async (req, res) => {
    const mapa = await leerMapa(deps.db, await veDai(req, 'ver'));
    const dai = mapa.puntos.filter((p) => p.tipo === 'dai').length;
    // RN-D15: ver domicilios de otras personas queda registrado.
    if (dai)
      await auditar(deps.db, {
        accion: 'MAPA_DAI_CONSULTADO',
        actor: actor(req),
        recurso: RECURSOS.DAI_MAPA,
        detalle: { dai },
      });
    res.json(mapa);
  });

  router.post('/ubicar', puede('ver'), async (req, res) => {
    const conDai = await veDai(req, 'ver');
    const r = await ubicarPendientes(deps.db, deps.geocodificador, conDai, actor(req));
    if (!r.disponible) deps.logger.warn('el servicio de direcciones del mapa no respondió');
    res.json(r);
  });

  router.put('/:tipo/:id', puede('editar'), async (req, res) => {
    const { tipo, id } = validar(paramsSchema, req.params);
    const donde = validar(ubicarPuntoSchema, req.body);
    const conDai = await veDai(req, 'editar');
    res.json(await marcarPunto(deps.db, tipo, id, donde, conDai, actor(req)));
  });

  return router;
}
