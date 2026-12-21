/**
 * Seed de la Fase 2 · Etapa D2 (A.7: todo ficticio). Solicitudes y asignaciones para recorrer el flujo:
 * una asignación vigente de la DAI de prueba (Delfina), una con reemplazo (Agustina → Diego), una que
 * quedó sin cobertura, dos solicitudes abiertas con distinta prioridad y una cancelada. Suma un equipo
 * DAI que lidera Lucía Líder (alcance "propio" del Líder, D-054).
 * Las solicitudes pasan por el servicio (necesidad cifrada); las asignaciones que empezaron en el pasado
 * se cargan directo, porque la API solo asigna desde hoy.
 * Idempotente: si ya hay solicitudes, no hace nada.
 */
import { crearSolicitudSchema, hoyCordoba, sumarDias } from '@ciep/shared';
import type { Actor } from '../../../apps/api/src/core/audit/auditoria';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import type { Db } from '../../../apps/api/src/core/db';
import { crearSolicitud } from '../../../apps/api/src/modules/dai-asignaciones/dai-asignaciones.service';

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

export async function sembrarD2(db: Db): Promise<string> {
  if (await db.selectFrom('solicitud_acompanamiento').select('id').executeTakeFirst())
    return 'solicitudes DAI (ya había)';
  const cifrador = crearCifradorClinico(
    Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64'),
  );
  const admin = (
    await db
      .selectFrom('usuario')
      .select('id')
      .where('correo', '=', 'admin@ciep.example')
      .executeTakeFirstOrThrow()
  ).id;
  const actor: Actor = { usuarioId: admin, portal: 'DAI' };
  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const institucion = async (nombre: string) =>
    (
      await db
        .selectFrom('institucion')
        .select('id')
        .where('nombre', '=', nombre)
        .executeTakeFirstOrThrow()
    ).id;
  const hoy = hoyCordoba();

  // Pacientes: los de la Fase 1 y dos nuevos (documentos 90.100.0xx, ficticios).
  const escuelaNorte = await institucion('Escuela de Prueba N° 2');
  const nuevo = async (nombre: string, apellido: string, doc: string) => {
    const { id } = await db
      .insertInto('persona')
      .values({ nombre, apellido, documento_tipo: 'DNI', documento_numero: doc })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('paciente')
      .values({ persona_id: id, institucion_id: escuelaNorte })
      .execute();
    return id;
  };
  const lucas = await persona('90100001');
  const sofia = await persona('90100002');
  const tomas = await persona('90100003');
  const carla = await persona('90100004');
  await db
    .updateTable('paciente')
    .set({ institucion_id: escuelaNorte })
    .where('persona_id', 'in', [tomas, carla])
    .where('institucion_id', 'is', null)
    .execute();
  const valentina = await nuevo('Valentina', 'Pedido Urgente', '90100011');
  const bruno = await nuevo('Bruno', 'Pedido Normal', '90100012');

  const delfina = await persona('90000002');
  const agustina = await persona('90300001');
  const camila = await persona('90300003');
  const diego = await persona('90300004');

  type F = [number, string, string];
  const solicitud = async (
    pacienteId: string,
    datos: { prioridad: number; recibidaEl: string; franjas: F[]; necesidad: string },
  ) =>
    crearSolicitud(
      db,
      cifrador,
      crearSolicitudSchema.parse({
        pacienteId,
        origen: 'INSTITUCION',
        recibidaEl: datos.recibidaEl,
        necesidad: datos.necesidad,
        prioridad: datos.prioridad,
        franjas: datos.franjas.map(([diaSemana, desde, hasta]) => ({ diaSemana, desde, hasta })),
      }),
      actor,
    );

  /** Asignación que ya empezó: tramos [profesional, desde, hasta, motivo de fin]. */
  const asignacion = async (
    solicitudId: string,
    desde: string,
    franjas: F[],
    tramos: [string, string, string | null, string | null][],
    estado: 'ACTIVA' | 'SIN_COBERTURA',
  ) => {
    const s = await db
      .selectFrom('solicitud_acompanamiento')
      .select(['paciente_id', 'institucion_id'])
      .where('id', '=', solicitudId)
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('asignacion_dai')
      .values({
        solicitud_id: solicitudId,
        paciente_id: s.paciente_id,
        institucion_id: s.institucion_id,
        desde,
        estado,
        creada_por: admin,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const [i, [profesionalId, tDesde, tHasta, motivoFin]] of tramos.entries())
      await db
        .insertInto('tramo_asignacion')
        .values({
          asignacion_id: id,
          profesional_id: profesionalId,
          desde: tDesde,
          hasta: tHasta,
          motivo_inicio: i === 0 ? 'Asignación inicial' : 'Reemplazo por licencia (ficticio)',
          motivo_fin: motivoFin,
          creado_por: admin,
          cerrado_por: tHasta ? admin : null,
        })
        .execute();
    await db
      .insertInto('cronograma_asignacion')
      .values(
        franjas.map(([dia, d, h]) => ({
          asignacion_id: id,
          dia_semana: dia,
          minuto_desde: minutos(d),
          minuto_hasta: minutos(h),
          vigente_desde: desde,
          creado_por: admin,
        })),
      )
      .execute();
    await db
      .updateTable('solicitud_acompanamiento')
      .set({ estado: 'CUBIERTA' })
      .where('id', '=', solicitudId)
      .execute();
  };

  // 1. Lucas: acompañado por Delfina (la DAI de prueba) desde hace un mes.
  const franjasLucas: F[] = [
    [1, '09:00', '11:00'],
    [3, '09:00', '11:00'],
  ];
  await asignacion(
    await solicitud(lucas, {
      prioridad: 2,
      recibidaEl: sumarDias(hoy, -35),
      franjas: franjasLucas,
      necesidad: 'Apoyo para sostener la jornada en el aula (texto ficticio).',
    }),
    sumarDias(hoy, -30),
    franjasLucas,
    [[delfina, sumarDias(hoy, -30), null, null]],
    'ACTIVA',
  );

  // 2. Sofía: empezó con Agustina y hace 10 días la reemplazó Diego (historial por tramos).
  const franjasSofia: F[] = [[2, '08:00', '11:00']];
  await asignacion(
    await solicitud(sofia, {
      prioridad: 3,
      recibidaEl: sumarDias(hoy, -65),
      franjas: franjasSofia,
      necesidad: 'Acompañamiento en recreos y transiciones (texto ficticio).',
    }),
    sumarDias(hoy, -60),
    franjasSofia,
    [
      [agustina, sumarDias(hoy, -60), sumarDias(hoy, -11), 'Licencia prolongada (ficticio)'],
      [diego, sumarDias(hoy, -10), null, null],
    ],
    'ACTIVA',
  );

  // 3. Tomás: Camila dejó el acompañamiento y todavía no hay reemplazo (RN-D17).
  const franjasTomas: F[] = [[2, '08:00', '10:00']];
  await asignacion(
    await solicitud(tomas, {
      prioridad: 1,
      recibidaEl: sumarDias(hoy, -40),
      franjas: franjasTomas,
      necesidad: 'Acompañamiento en la entrada y el primer módulo (texto ficticio).',
    }),
    sumarDias(hoy, -30),
    franjasTomas,
    [[camila, sumarDias(hoy, -30), sumarDias(hoy, -3), 'Renuncia del DAI (ficticio)']],
    'SIN_COBERTURA',
  );

  // 4 y 5. Pedidos abiertos con distinta prioridad.
  await solicitud(valentina, {
    prioridad: 1,
    recibidaEl: sumarDias(hoy, -2),
    franjas: [
      [1, '09:00', '11:00'],
      [5, '09:00', '11:00'],
    ],
    necesidad: 'Necesita acompañamiento desde la semana próxima (texto ficticio).',
  });
  await solicitud(bruno, {
    prioridad: 3,
    recibidaEl: sumarDias(hoy, -7),
    franjas: [[1, '13:00', '15:00']],
    necesidad: 'Acompañamiento por la tarde (texto ficticio).',
  });

  // 6. Una cancelada, con motivo.
  const cancelada = await solicitud(carla, {
    prioridad: 4,
    recibidaEl: sumarDias(hoy, -20),
    franjas: [[4, '10:00', '12:00']],
    necesidad: 'Pedido que la familia retiró (texto ficticio).',
  });
  await db
    .updateTable('solicitud_acompanamiento')
    .set({
      estado: 'CANCELADA',
      motivo_cancelacion: 'La familia desistió (ficticio)',
      cancelada_por: admin,
      cancelada_en: new Date(),
    })
    .where('id', '=', cancelada)
    .execute();

  // Equipo DAI de Lucía Líder: Agustina y Diego. Con alcance propio, ve sus asignaciones (D-054).
  const lucia = await persona('90000005');
  const { id: equipo } = await db
    .insertInto('equipo')
    .values({ nombre: 'Equipo DAI Norte (ficticio)', creado_por: admin })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('integrante_equipo')
    .values([
      { equipo_id: equipo, profesional_id: lucia, es_lider: true },
      { equipo_id: equipo, profesional_id: agustina },
      { equipo_id: equipo, profesional_id: diego },
    ])
    .execute();

  return 'D2: 6 solicitudes (2 abiertas, 1 cancelada) y 3 asignaciones (1 con reemplazo, 1 sin cobertura)';
}
