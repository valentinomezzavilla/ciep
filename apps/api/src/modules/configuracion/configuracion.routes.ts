import {
  crearTipoTurnoSchema,
  editarParametroSchema,
  editarTipoTurnoSchema,
  esClaveConfiguracion,
  PORTALES,
  RECURSOS,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirAlgunPermiso,
  exigirCsrf,
  exigirPermiso,
} from '../../core/http/middleware';
import {
  crearTipoTurno,
  editarParametro,
  editarTipoTurno,
  listarParametros,
  listarTiposTurno,
} from './configuracion.service';

const idSchema = z.uuid('Identificador inválido');

/** Módulo "Configuración" (D-046): parámetros y tipos de turno, sin tocar código. */
export function rutasConfiguracion(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'editar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.CONFIGURACION, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/parametros', puede('ver'), async (_req, res) => {
    res.json(await listarParametros(deps.db));
  });

  router.put('/parametros/:clave', puede('editar'), async (req, res) => {
    const clave = String(req.params.clave);
    if (!esClaveConfiguracion(clave)) throw noEncontrado('No se encontró el parámetro');
    const { valor } = validar(editarParametroSchema, req.body);
    await editarParametro(deps.db, clave, valor, actor(req));
    res.status(204).end();
  });

  // Quien agenda necesita ver los tipos de turno aunque no administre la configuración.
  router.get(
    '/tipos-turno',
    exigirAlgunPermiso(deps, PORTALES.CENTRO, [
      [RECURSOS.CONFIGURACION, 'ver'],
      [RECURSOS.AGENDA, 'ver'],
    ]),
    async (req, res) => {
      res.json(await listarTiposTurno(deps.db, req.query.todos !== '1'));
    },
  );

  router.post('/tipos-turno', puede('editar'), async (req, res) => {
    res
      .status(201)
      .json(await crearTipoTurno(deps.db, validar(crearTipoTurnoSchema, req.body), actor(req)));
  });

  router.patch('/tipos-turno/:id', puede('editar'), async (req, res) => {
    res.json(
      await editarTipoTurno(
        deps.db,
        validar(idSchema, req.params.id),
        validar(editarTipoTurnoSchema, req.body),
        actor(req),
      ),
    );
  });

  return router;
}
