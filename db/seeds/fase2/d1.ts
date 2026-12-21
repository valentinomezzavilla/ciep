/**
 * Seed de la Fase 2 · Etapa D1 (A.7: todo ficticio). Zonas, ocho DAI (Delfina y Marta de la Fase 1 y
 * seis nuevos), documentación con un vencido y uno por vencer, cinco instituciones con contactos y
 * requisitos, y la institución de los pacientes de la Fase 1 tomada del catálogo. Accesos al portal DAI
 * para la Líder, Recepción y la DAI de prueba. Pasa por los servicios de la API.
 * Idempotente: si ya hay zonas, no hace nada.
 */
import {
  crearDaiSchema,
  crearDocumentoDaiSchema,
  hoyCordoba,
  sumarDias,
  type CrearDaiInput,
  type TipoInstitucion,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { Actor } from '../../../apps/api/src/core/audit/auditoria';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import type { Db } from '../../../apps/api/src/core/db';
import {
  crearDai,
  crearDocumento,
} from '../../../apps/api/src/modules/dai-directorio/dai-directorio.service';
import {
  crearContacto,
  crearInstitucion,
  crearRequisito,
  crearZona,
} from '../../../apps/api/src/modules/instituciones/instituciones.service';

const ZONAS = [
  'Zona Norte (ficticia)',
  'Zona Sur (ficticia)',
  'Centro (ficticio)',
  'Zona Oeste (ficticia)',
];

/** Nuevos DAI: documentos 90.300.xxx, correos @ciep.example. Franjas en hora de Córdoba. */
const DAI: {
  nombre: string;
  apellido: string;
  doc: string;
  nacimiento: string;
  esp: string[];
  zonas: number[];
  franjas: [number, string, string][];
  perfil: CrearDaiInput['perfil'];
  activo?: boolean;
}[] = [
  {
    nombre: 'Agustina',
    apellido: 'Acompañante Norte',
    doc: '90300001',
    nacimiento: '1994-03-02',
    esp: ['Acompañamiento terapéutico'],
    zonas: [0, 2],
    franjas: [
      [1, '08:00', '12:00'],
      [3, '08:00', '12:00'],
      [5, '08:00', '12:00'],
    ],
    perfil: { titulo: 'Acompañante terapéutica', experienciaAnios: 5, radioKm: 8 },
  },
  {
    nombre: 'Bautista',
    apellido: 'Maestro Integrador',
    doc: '90300002',
    nacimiento: '1988-11-20',
    esp: ['Psicopedagogía'],
    zonas: [1],
    franjas: [
      [1, '13:00', '17:00'],
      [2, '13:00', '17:00'],
      [4, '13:00', '17:00'],
    ],
    perfil: { titulo: 'Profesor de educación especial', experienciaAnios: 10, radioKm: 12 },
  },
  {
    nombre: 'Camila',
    apellido: 'Integradora Oeste',
    doc: '90300003',
    nacimiento: '1999-07-15',
    esp: ['Psicopedagogía', 'Acompañamiento terapéutico'],
    zonas: [3],
    franjas: [[2, '08:00', '12:00']],
    perfil: { titulo: 'Psicopedagoga', experienciaAnios: 2, radioKm: 5 },
  },
  {
    nombre: 'Diego',
    apellido: 'Acompañante Centro',
    doc: '90300004',
    nacimiento: '1985-01-30',
    esp: ['Acompañamiento terapéutico'],
    zonas: [2],
    franjas: [
      [1, '08:00', '17:00'],
      [2, '08:00', '17:00'],
      [3, '08:00', '17:00'],
    ],
    perfil: { titulo: 'Acompañante terapéutico', experienciaAnios: 12, radioKm: 15 },
  },
  {
    // Sin zonas ni franjas: aparece con "faltan zonas o franjas" (no recibe sugerencias).
    nombre: 'Emilia',
    apellido: 'Recién Llegada',
    doc: '90300005',
    nacimiento: '2000-09-09',
    esp: ['Terapia ocupacional'],
    zonas: [],
    franjas: [],
    perfil: { titulo: 'Terapista ocupacional' },
  },
  {
    // Perfil archivado: no aparece salvo que se filtre por "Inactivo".
    nombre: 'Fermín',
    apellido: 'Archivado',
    doc: '90300006',
    nacimiento: '1979-04-04',
    esp: ['Acompañamiento terapéutico'],
    zonas: [1],
    franjas: [[4, '08:00', '12:00']],
    perfil: { titulo: 'Acompañante terapéutico', experienciaAnios: 20 },
    activo: false,
  },
];

const INSTITUCIONES: {
  nombre: string;
  tipo: TipoInstitucion;
  zona: number;
  domicilio: string;
  contactos: { nombre: string; cargo: string; telefono: string }[];
  requisitos: string[];
}[] = [
  {
    nombre: 'Jardín Los Ficticios',
    tipo: 'JARDIN',
    zona: 0,
    domicilio: 'Calle Inventada 100',
    contactos: [{ nombre: 'Graciela Directora', cargo: 'Directora', telefono: '351 555 0101' }],
    requisitos: ['Seguro de responsabilidad civil vigente', 'Ingreso hasta las 8:15'],
  },
  {
    nombre: 'Escuela de Prueba N° 2',
    tipo: 'ESCUELA_COMUN',
    zona: 1,
    domicilio: 'Avenida Imaginaria 2000',
    contactos: [
      { nombre: 'Héctor Vicedirector', cargo: 'Vicedirector', telefono: '351 555 0102' },
      { nombre: 'Inés Maestra', cargo: 'Maestra de grado', telefono: '351 555 0103' },
    ],
    requisitos: ['Certificado de antecedentes', 'Reunión inicial con el equipo de orientación'],
  },
  {
    nombre: 'Escuela Especial Inventada',
    tipo: 'ESCUELA_ESPECIAL',
    zona: 2,
    domicilio: 'Pasaje de Prueba 45',
    contactos: [{ nombre: 'Julio Coordinador', cargo: 'Coordinador', telefono: '351 555 0104' }],
    requisitos: ['Seguro de accidentes personales'],
  },
  {
    nombre: 'Instituto Ficticio del Oeste',
    tipo: 'ESCUELA_COMUN',
    zona: 3,
    domicilio: 'Bulevar Falso 300',
    contactos: [],
    requisitos: [],
  },
  {
    nombre: 'Centro Recreativo de Ejemplo',
    tipo: 'OTRA',
    zona: 2,
    domicilio: 'Plaza Simulada s/n',
    contactos: [{ nombre: 'Karina Talleres', cargo: 'Responsable', telefono: '351 555 0105' }],
    requisitos: [],
  },
];

const PDF = Buffer.from('%PDF-1.4\n% documento ficticio del seed\n').toString('base64');

export async function sembrarD1(db: Db): Promise<string> {
  if (await db.selectFrom('zona').select('id').executeTakeFirst()) return 'DAI (ya había)';
  const cifrador = crearCifradorClinico(
    Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64'),
  );
  const usuario = async (correo: string) =>
    (
      await db
        .selectFrom('usuario')
        .select('id')
        .where('correo', '=', correo)
        .executeTakeFirstOrThrow()
    ).id;
  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const actor: Actor = { usuarioId: await usuario('admin@ciep.example'), portal: 'DAI' };

  // Accesos al portal DAI (la DAI de prueba pasa al rol nuevo, D-054 §3.2).
  const rolId = async (codigo: string) =>
    (await db.selectFrom('rol').select('id').where('codigo', '=', codigo).executeTakeFirstOrThrow())
      .id;
  const portalDai = (
    await db.selectFrom('portal').select('id').where('codigo', '=', 'DAI').executeTakeFirstOrThrow()
  ).id;
  for (const [correo, rol] of [
    ['lider@ciep.example', 'PROFESIONAL_LIDER'],
    ['recepcion@ciep.example', 'ADMINISTRATIVO'],
    ['profesional.dai@ciep.example', 'PROFESIONAL_DAI'],
  ] as const) {
    const rol_id = await rolId(rol);
    await db
      .insertInto('acceso_usuario')
      .values({ usuario_id: await usuario(correo), portal_id: portalDai, rol_id })
      .onConflict((oc) => oc.columns(['usuario_id', 'portal_id']).doUpdateSet({ rol_id }))
      .execute();
  }

  const zonas: string[] = [];
  for (const nombre of ZONAS) zonas.push((await crearZona(db, nombre, actor)).id);

  const especialidades = new Map(
    (await db.selectFrom('especialidad').select(['id', 'nombre']).execute()).map((e) => [
      e.nombre,
      e.id,
    ]),
  );

  // DAI de la Fase 1: Delfina (DAI) y Marta (Centro y DAI) ya tienen perfil (D-055); se completa.
  const delfina = await persona('90000002');
  const marta = await persona('90000003');
  await db
    .updateTable('perfil_dai')
    .set({ titulo: 'Acompañante terapéutica', experiencia_anios: 6, radio_km: 10 })
    .where('profesional_id', '=', delfina)
    .execute();
  await db
    .updateTable('perfil_dai')
    .set({ titulo: 'Psicopedagoga', experiencia_anios: 15, radio_km: 6 })
    .where('profesional_id', '=', marta)
    .execute();
  await db
    .insertInto('zona_dai')
    .values([
      { profesional_id: delfina, zona_id: zonas[0]! },
      { profesional_id: delfina, zona_id: zonas[2]! },
      { profesional_id: marta, zona_id: zonas[2]! },
    ])
    .execute();

  for (const d of DAI) {
    const id = await crearDai(
      db,
      crearDaiSchema.parse({
        nombre: d.nombre,
        apellido: d.apellido,
        documentoTipo: 'DNI',
        documentoNumero: d.doc,
        fechaNacimiento: d.nacimiento,
        email: `${d.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${d.doc}@ciep.example`,
        telefono: '351 555 0200',
        domicilio: `Calle Ficticia ${d.doc.slice(-3)}`,
        especialidadIds: d.esp.map((e) => especialidades.get(e)!),
        zonaIds: d.zonas.map((z) => zonas[z]!),
        perfil: d.perfil,
      }),
      actor,
    );
    if (d.franjas.length)
      await db
        .insertInto('disponibilidad')
        .values(
          d.franjas.map(([dia, desde, hasta]) => ({
            profesional_id: id,
            dia_semana: dia,
            minuto_desde: minutos(desde),
            minuto_hasta: minutos(hasta),
          })),
        )
        .execute();
    if (d.activo === false)
      await db
        .updateTable('perfil_dai')
        .set({
          archivado_en: sql<Date>`now()`,
          archivado_por: actor.usuarioId,
          motivo_archivo: 'Dejó de trabajar en el DAI (ficticio)',
        })
        .where('profesional_id', '=', id)
        .execute();
  }

  // Documentación: el seguro de Delfina vencido y el de Agustina por vencer (RN-D16).
  const hoy = hoyCordoba();
  const documento = (descripcion: string, tipo: 'SEGURO' | 'TITULO', venceEl: string | null) =>
    crearDocumentoDaiSchema.parse({
      tipo,
      descripcion,
      venceEl,
      archivo: { nombre: `${tipo.toLowerCase()}-ficticio.pdf`, contenido: PDF },
    });
  await crearDocumento(
    db,
    cifrador,
    delfina,
    documento('Título (ficticio)', 'TITULO', null),
    actor,
  );
  await crearDocumento(
    db,
    cifrador,
    delfina,
    documento('Seguro 2026 (ficticio)', 'SEGURO', sumarDias(hoy, -5)),
    actor,
  );
  const agustina = await persona('90300001');
  await crearDocumento(
    db,
    cifrador,
    agustina,
    documento('Seguro (ficticio)', 'SEGURO', sumarDias(hoy, 20)),
    actor,
  );

  for (const i of INSTITUCIONES) {
    const { id } = await crearInstitucion(
      db,
      { nombre: i.nombre, tipo: i.tipo, zonaId: zonas[i.zona]!, domicilio: i.domicilio },
      actor,
    );
    for (const c of i.contactos) await crearContacto(db, id, c, actor);
    for (const r of i.requisitos) await crearRequisito(db, id, r, actor);
  }

  // Pacientes de la Fase 1 con institución en texto: se toma del catálogo, como hace la migración.
  const conTexto = await db
    .selectFrom('paciente')
    .select(['persona_id', 'institucion_educativa'])
    .where('institucion_educativa', 'is not', null)
    .where('institucion_id', 'is', null)
    .execute();
  for (const p of conTexto) {
    const nombre = p.institucion_educativa!.trim();
    const existente = await db
      .selectFrom('institucion')
      .select('id')
      .where(sql<boolean>`lower(btrim(nombre)) = lower(${nombre})`)
      .executeTakeFirst();
    const institucionId =
      existente?.id ??
      (
        await db
          .insertInto('institucion')
          .values({ nombre, tipo: 'SIN_CLASIFICAR', creada_por_migracion: true })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    await db
      .updateTable('paciente')
      .set({ institucion_id: institucionId })
      .where('persona_id', '=', p.persona_id)
      .execute();
  }
  // Una de las que vinieron del texto ya se revisó; la otra queda "sin clasificar" para verlo.
  await db
    .updateTable('institucion')
    .set({ tipo: 'ESCUELA_COMUN', zona_id: zonas[0]!, domicilio: 'Calle Inventada 1' })
    .where('nombre', '=', 'Escuela Inventada N° 1')
    .execute();

  return `DAI: ${ZONAS.length} zonas, ${DAI.length + 2} DAI, ${INSTITUCIONES.length + conTexto.length} instituciones`;
}

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};
