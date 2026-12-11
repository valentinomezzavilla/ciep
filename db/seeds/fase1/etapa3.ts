/**
 * Seed de la Etapa 3: especialidades, financiadores, profesionales, pacientes, vínculos y coberturas FICTICIOS.
 * Nombres, documentos (90.000.xxx), teléfonos y correos inventados: nunca datos reales (A.7).
 * Idempotente: si el documento ya existe, no se vuelve a crear.
 */
import type { Db } from '../../../apps/api/src/core/db';

const ESPECIALIDADES = [
  'Psicología',
  'Psicopedagogía',
  'Fonoaudiología',
  'Terapia ocupacional',
  'Acompañamiento terapéutico',
];

const FINANCIADORES = [
  { nombre: 'Obra Social Ficticia del Centro', tipo: 'OBRA_SOCIAL' },
  { nombre: 'Prepaga Inventada Salud', tipo: 'PREPAGA' },
  { nombre: 'Programa Estatal de Prueba', tipo: 'PROGRAMA_ESTATAL' },
];

const PROFESIONALES = [
  {
    nombre: 'Pablo',
    apellido: 'Profesional',
    doc: '90000001',
    tipo: 'CENTRO',
    esp: ['Psicología'],
    usuario: 'profesional@ciep.example',
    matricula: 'MP 0001',
  },
  {
    nombre: 'Delfina',
    apellido: 'Acompañante',
    doc: '90000002',
    tipo: 'DAI',
    esp: ['Acompañamiento terapéutico'],
    usuario: 'profesional.dai@ciep.example',
    matricula: 'MP 0002',
  },
  {
    nombre: 'Marta',
    apellido: 'Psicopedagoga',
    doc: '90000003',
    tipo: 'AMBOS',
    esp: ['Psicopedagogía', 'Psicología'],
    usuario: null,
    matricula: 'MP 0003',
  },
  {
    nombre: 'Facundo',
    apellido: 'Fonoaudiólogo',
    doc: '90000004',
    tipo: 'CENTRO',
    esp: ['Fonoaudiología'],
    usuario: null,
    matricula: 'MP 0004',
  },
  {
    nombre: 'Lucía',
    apellido: 'Líder',
    doc: '90000005',
    tipo: 'CENTRO',
    esp: ['Psicología'],
    usuario: 'lider@ciep.example',
    matricula: 'MP 0005',
  },
];

const PACIENTES = [
  {
    nombre: 'Lucas',
    apellido: 'Ficticio',
    doc: '90100001',
    nacimiento: '2017-05-14',
    institucion: 'Escuela Inventada N° 1',
    obs: 'Prefiere turnos por la tarde',
    vinculos: [
      {
        nombre: 'María',
        apellido: 'Ficticia',
        doc: '90200001',
        tipo: 'MADRE',
        legal: true,
        pago: true,
        avisos: true,
        tel: '351 555 0101',
      },
    ],
    cobertura: 'Obra Social Ficticia del Centro',
  },
  {
    nombre: 'Sofía',
    apellido: 'Inventada',
    doc: '90100002',
    nacimiento: '2012-09-02',
    institucion: 'Colegio de Prueba',
    obs: null,
    vinculos: [
      {
        nombre: 'Jorge',
        apellido: 'Inventado',
        doc: '90200002',
        tipo: 'PADRE',
        legal: true,
        pago: false,
        avisos: true,
        tel: '351 555 0102',
      },
    ],
    cobertura: 'Prepaga Inventada Salud',
  },
  {
    nombre: 'Tomás',
    apellido: 'De Prueba',
    doc: '90100003',
    nacimiento: '2019-01-20',
    institucion: null,
    obs: null,
    vinculos: [],
    cobertura: null,
  },
  {
    nombre: 'Carla',
    apellido: 'Adulta',
    doc: '90100004',
    nacimiento: '1992-11-30',
    institucion: null,
    obs: 'Paciente adulta, se contacta directamente',
    vinculos: [],
    cobertura: 'Particular',
  },
];

export async function sembrarEtapa3(db: Db): Promise<string> {
  for (const nombre of ESPECIALIDADES) {
    await db
      .insertInto('especialidad')
      .values({ nombre })
      .onConflict((oc) => oc.column('nombre').doNothing())
      .execute();
  }
  for (const f of FINANCIADORES) {
    await db
      .insertInto('financiador')
      .values(f)
      .onConflict((oc) => oc.column('nombre').doNothing())
      .execute();
  }
  const esp = new Map(
    (await db.selectFrom('especialidad').select(['id', 'nombre']).execute()).map((e) => [
      e.nombre as string,
      e.id,
    ]),
  );
  const fin = new Map(
    (await db.selectFrom('financiador').select(['id', 'nombre']).execute()).map((f) => [
      f.nombre as string,
      f.id,
    ]),
  );

  const personaPorDoc = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_tipo', '=', 'DNI')
        .where('documento_numero', '=', doc)
        .executeTakeFirst()
    )?.id;
  const nuevaPersona = async (p: {
    nombre: string;
    apellido: string;
    doc: string;
    nacimiento?: string;
    tel?: string;
  }) =>
    (
      await db
        .insertInto('persona')
        .values({
          nombre: p.nombre,
          apellido: p.apellido,
          documento_tipo: 'DNI',
          documento_numero: p.doc,
          fecha_nacimiento: p.nacimiento ?? null,
          telefono: p.tel ?? '351 555 0000',
          email: `${p.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${p.doc}@ciep.example`,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;

  for (const p of PROFESIONALES) {
    if (await personaPorDoc(p.doc)) continue;
    const id = await nuevaPersona(p);
    const usuario = p.usuario
      ? await db
          .selectFrom('usuario')
          .select('id')
          .where('correo', '=', p.usuario)
          .executeTakeFirst()
      : undefined;
    await db
      .insertInto('profesional')
      .values({
        persona_id: id,
        matricula: p.matricula,
        tipo: p.tipo,
        usuario_id: usuario?.id ?? null,
      })
      .execute();
    await db
      .insertInto('profesional_especialidad')
      .values(p.esp.map((e) => ({ profesional_id: id, especialidad_id: esp.get(e)! })))
      .execute();
    // Lunes a viernes de 9 a 13 y de 15 a 19 (valores provisorios: D-011).
    await db
      .insertInto('disponibilidad')
      .values(
        [1, 2, 3, 4, 5].flatMap((d) => [
          { profesional_id: id, dia_semana: d, minuto_desde: 540, minuto_hasta: 780 },
          { profesional_id: id, dia_semana: d, minuto_desde: 900, minuto_hasta: 1140 },
        ]),
      )
      .execute();
  }

  for (const p of PACIENTES) {
    if (await personaPorDoc(p.doc)) continue;
    const id = await nuevaPersona(p);
    await db
      .insertInto('paciente')
      .values({ persona_id: id, institucion_educativa: p.institucion, observaciones: p.obs })
      .execute();
    for (const v of p.vinculos) {
      const personaId = (await personaPorDoc(v.doc)) ?? (await nuevaPersona(v));
      await db
        .insertInto('vinculo_paciente')
        .values({
          paciente_id: id,
          persona_id: personaId,
          tipo_vinculo: v.tipo,
          es_responsable_legal: v.legal,
          es_responsable_pago: v.pago,
          recibe_avisos: v.avisos,
          desde: '2026-01-01',
        })
        .execute();
    }
    if (p.cobertura) {
      await db
        .insertInto('cobertura_paciente')
        .values({
          paciente_id: id,
          financiador_id: fin.get(p.cobertura)!,
          plan: 'Plan ficticio',
          numero_afiliado: `FICT-${p.doc}`,
          vigente_desde: '2026-01-01',
        })
        .execute();
    }
  }
  return `${PROFESIONALES.length} profesionales, ${PACIENTES.length} pacientes, ${FINANCIADORES.length} financiadores y ${ESPECIALIDADES.length} especialidades ficticios`;
}
