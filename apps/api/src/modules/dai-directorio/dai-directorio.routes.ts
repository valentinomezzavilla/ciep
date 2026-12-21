import {
  actualizarDaiSchema,
  archivarConMotivoSchema,
  crearDaiSchema,
  crearDocumentoDaiSchema,
  listarDaiQuerySchema,
  perfilDaiSchema,
  PORTALES,
  RECURSOS,
  reemplazarDisponibilidadSchema,
  type Accion,
} from '@ciep/shared';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorDe, auditar } from '../../core/audit/auditoria';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import type { Deps } from '../../core/http/deps';
import { prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import {
  listarEspecialidades,
  reemplazarDisponibilidad,
} from '../profesionales/profesionales.service';
import {
  actualizarDai,
  agregarPerfilDai,
  archivarDai,
  archivarDocumento,
  archivoDeDocumento,
  crearDai,
  crearDocumento,
  daiDelUsuario,
  existePerfilDai,
  listarDai,
  listarDocumentos,
  obtenerDai,
  profesionalesSinPerfil,
  type VistaDai,
} from './dai-directorio.service';

const idSchema = z.uuid('Identificador inválido');
const agregarPerfilSchema = z.object({
  perfil: perfilDaiSchema.default({}),
  zonaIds: z.array(z.uuid()).max(50).default([]),
});

/**
 * Fase 2 · D1. Directorio DAI en el portal DAI (RF-D01 a RF-D08, RN-D05, RN-D15, RN-D16).
 * Alcance "propio" = la ficha del propio DAI (su usuario vinculado): edita su contacto y disponibilidad,
 * ve su domicilio y su documentación. El domicilio de otros solo con `dai_domicilio.ver` en "todos".
 */
export function rutasDirectorioDai(deps: Deps): Router {
  const router = Router();
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_DIRECTORIO, accion);
  const puedeDocs = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_DOCUMENTACION, accion);
  const sinCache: RequestHandler = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };

  async function alcances(req: Request) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
    if (!portal) throw prohibido('PORTAL_NO_HABILITADO', 'No tenés acceso a este portal');
    return (recurso: string, accion: Accion) => alcanceDe(portal, recurso, accion);
  }

  /** Qué puede ver y hacer quien consulta sobre la ficha `id`. */
  async function vistaDe(req: Request, id: string): Promise<VistaDai & { esPropia: boolean }> {
    const a = await alcances(req);
    const esPropia = (await daiDelUsuario(deps.db, req.auth!.usuario.id)) === id;
    const sobre = (recurso: string, accion: Accion) => {
      const x = a(recurso, accion);
      return x === 'todos' || (x === 'propio' && esPropia);
    };
    const editar = a(RECURSOS.DAI_DIRECTORIO, 'editar');
    return {
      esPropia,
      edicion: editar === 'todos' ? 'TOTAL' : editar === 'propio' && esPropia ? 'CONTACTO' : null,
      verDomicilio: sobre(RECURSOS.DAI_DOMICILIO, 'ver'),
      verDocumentos: sobre(RECURSOS.DAI_DOCUMENTACION, 'ver'),
      cargarDocumentos: sobre(RECURSOS.DAI_DOCUMENTACION, 'crear'),
      archivarDocumentos: sobre(RECURSOS.DAI_DOCUMENTACION, 'archivar'),
      archivar: a(RECURSOS.DAI_DIRECTORIO, 'archivar') === 'todos',
    };
  }

  /** `consulta`: es la lectura de la ficha (GET), no la respuesta de un alta o un cambio. */
  async function detalle(req: Request, id: string, consulta = false) {
    const vista = await vistaDe(req, id);
    const dai = await obtenerDai(deps.db, id, vista);
    // RN-D15: consultar el domicilio exacto de otra persona queda registrado.
    if (consulta && vista.verDomicilio && !vista.esPropia && dai.domicilio)
      await auditar(deps.db, {
        accion: 'DAI_DOMICILIO_CONSULTADO',
        actor: actor(req),
        recurso: RECURSOS.DAI_DOMICILIO,
        recursoId: id,
      });
    return dai;
  }

  router.use(autenticar(deps), exigirCsrf, sinCache);

  router.get('/', puede('ver'), async (req, res) => {
    res.json(await listarDai(deps.db, validar(listarDaiQuerySchema, req.query)));
  });

  /** Catálogo de especialidades activas, para filtrar y cargar fichas desde el portal DAI. */
  router.get('/especialidades', puede('ver'), async (_req, res) => {
    res.json(await listarEspecialidades(deps.db, { soloActivas: true }));
  });

  /** "Mi ficha": la del DAI vinculado al usuario, si existe. */
  router.get('/mio', async (req, res) => {
    res.json({ id: await daiDelUsuario(deps.db, req.auth!.usuario.id) });
  });

  router.get('/sin-perfil', puede('crear'), async (req, res) => {
    if ((await alcances(req))(RECURSOS.DAI_DIRECTORIO, 'crear') !== 'todos') throw prohibido();
    res.json(await profesionalesSinPerfil(deps.db));
  });

  router.post('/', puede('crear'), async (req, res) => {
    if ((await alcances(req))(RECURSOS.DAI_DIRECTORIO, 'crear') !== 'todos') throw prohibido();
    const id = await crearDai(deps.db, validar(crearDaiSchema, req.body), actor(req));
    res.status(201).json(await detalle(req, id));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    res.json(await detalle(req, validar(idSchema, req.params.id), true));
  });

  /** Suma el perfil DAI a un profesional del Centro (AD-D02). */
  router.post('/:id/perfil', puede('crear'), async (req, res) => {
    if ((await alcances(req))(RECURSOS.DAI_DIRECTORIO, 'crear') !== 'todos') throw prohibido();
    const id = validar(idSchema, req.params.id);
    await agregarPerfilDai(deps.db, id, validar(agregarPerfilSchema, req.body), actor(req));
    res.status(201).json(await detalle(req, id));
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const { edicion } = await vistaDe(req, id);
    if (!edicion) throw prohibido();
    await actualizarDai(deps.db, id, validar(actualizarDaiSchema, req.body), actor(req), {
      soloContacto: edicion === 'CONTACTO',
    });
    res.json(await detalle(req, id));
  });

  // RF-D02: misma disponibilidad que en el Centro (AD-D09). El DAI edita la suya (matriz §5.2).
  router.put('/:id/disponibilidad', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const { edicion } = await vistaDe(req, id);
    if (!edicion) throw prohibido();
    if (!(await existePerfilDai(deps.db, id))) throw prohibido();
    const { franjas } = validar(reemplazarDisponibilidadSchema, req.body);
    await reemplazarDisponibilidad(deps.db, id, franjas, actor(req));
    res.json(await detalle(req, id));
  });

  router.post('/:id/archivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (!(await vistaDe(req, id)).archivar) throw prohibido();
    const { motivo } = validar(archivarConMotivoSchema, req.body);
    await archivarDai(deps.db, id, motivo, actor(req));
    res.json(await detalle(req, id));
  });

  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (!(await vistaDe(req, id)).archivar) throw prohibido();
    await archivarDai(deps.db, id, null, actor(req));
    res.json(await detalle(req, id));
  });

  // ---- documentación (RF-D06, RN-D16)
  router.get('/:id/documentos', puedeDocs('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (!(await vistaDe(req, id)).verDocumentos) throw prohibido();
    res.json(await listarDocumentos(deps.db, id, req.query.archivados === '1'));
  });

  router.post('/:id/documentos', puedeDocs('crear'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (!(await vistaDe(req, id)).cargarDocumentos) throw prohibido();
    const datos = validar(crearDocumentoDaiSchema, req.body);
    res.status(201).json(await crearDocumento(deps.db, cifrador, id, datos, actor(req)));
  });

  router.get('/:id/documentos/:documentoId/archivo', puedeDocs('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const documentoId = validar(idSchema, req.params.documentoId);
    if (!(await vistaDe(req, id)).verDocumentos) throw prohibido();
    const archivo = await archivoDeDocumento(deps.db, cifrador, id, documentoId);
    await auditar(deps.db, {
      accion: 'DOCUMENTO_DAI_DESCARGADO',
      actor: actor(req),
      recurso: RECURSOS.DAI_DOCUMENTACION,
      recursoId: id,
      detalle: { documentoId },
    });
    // Siempre como descarga, como los adjuntos del paciente (D-043).
    res.attachment(archivo.nombre);
    res
      .set({
        'Content-Type': archivo.mime,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      })
      .send(archivo.contenido);
  });

  router.post('/:id/documentos/:documentoId/archivar', puedeDocs('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (!(await vistaDe(req, id)).archivarDocumentos) throw prohibido();
    const { motivo } = validar(archivarConMotivoSchema, req.body);
    await archivarDocumento(
      deps.db,
      id,
      validar(idSchema, req.params.documentoId),
      motivo,
      actor(req),
    );
    res.status(204).end();
  });

  return router;
}
