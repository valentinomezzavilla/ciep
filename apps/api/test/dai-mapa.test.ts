import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { consultaDe, interpretar, nombraLaLocalidad } from '../src/core/geo/geocodificador';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  fotoDeRolesDeSistema,
  limpiarUsuarios,
  restaurarRolesDeSistema,
  type Cliente,
  type Contexto,
} from './helpers';

/** Mapa de DAI e instituciones (D-060, RN-D15). Todo es ficticio y nada sale a internet. */
let ctx: Contexto;
let admin: Cliente;
let dir: Cliente;
let escuela: string;
let ana: string;

const MAPA = '/api/v1/dai/mapa';
const ESCUELA = 'Calle Inventada 1';
const CASA = 'Pasaje Ficticio 45';

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

async function entrarEnDai(rol: string): Promise<Cliente> {
  const correo = `${rol.toLowerCase()}.mapa@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, { correo, accesos: [{ portal: 'DAI', rol }] });
  return entrar(ctx.app, correo);
}

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  Object.assign(ctx.geocodificador, {
    consultas: [],
    fallar: false,
    puntos: {
      [ESCUELA]: { lat: -31.41, lng: -64.18, precision: 'EXACTA' },
      [CASA]: { lat: -31.42, lng: -64.19, precision: 'APROXIMADA' },
    },
  });
  admin = await entrarEnDai('ADMINISTRADOR');
  dir = await entrarEnDai('DIRECCION');
  escuela = (
    await admin.post('/api/v1/dai/instituciones', {
      nombre: 'Escuela Ficticia',
      tipo: 'ESCUELA_COMUN',
      domicilio: ESCUELA,
    })
  ).body.id;
  ana = (
    await admin.post('/api/v1/dai/profesionales', {
      nombre: 'Ana',
      apellido: 'Acompañante',
      domicilio: CASA,
      especialidadIds: [],
      zonaIds: [],
      perfil: {},
    })
  ).body.id;
});

type Punto = { id: string; lat: number | null; precision: string | null };
const punto = (mapa: { puntos: Punto[] }, id: string) => mapa.puntos.find((p) => p.id === id)!;

describe('Mapa · quién lo ve', () => {
  it.each(['PROFESIONAL_LIDER', 'ADMINISTRATIVO', 'PROFESIONAL_DAI'])(
    '%s no entra ni puede buscar o marcar',
    async (rol) => {
      const c = await entrarEnDai(rol);
      expect((await c.get(MAPA)).status).toBe(403);
      expect((await c.post(`${MAPA}/ubicar`)).status).toBe(403);
      expect((await c.put(`${MAPA}/dai/${ana}`, { lat: -31, lng: -64 })).status).toBe(403);
      expect(ctx.geocodificador.consultas).toEqual([]);
    },
  );

  it('Dirección ve a los DAI y las instituciones, y queda auditado sin direcciones', async () => {
    const r = await dir.get(MAPA);
    expect(r.status).toBe(200);
    expect(r.body.puntos.map((p: Punto) => p.id).sort()).toEqual([ana, escuela].sort());
    expect(r.body.pendientes).toBe(2);
    await dir.post(`${MAPA}/ubicar`);
    await dir.put(`${MAPA}/dai/${ana}`, { lat: -31.5, lng: -64.2 });
    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['accion', 'detalle'])
      .where('usuario_id', '=', dir.usuarioId)
      .where('recurso', '=', 'dai_mapa')
      .orderBy('id')
      .execute();
    expect(eventos.map((e) => e.accion)).toEqual([
      'MAPA_DAI_CONSULTADO',
      'MAPA_DIRECCIONES_BUSCADAS',
      'MAPA_PUNTO_MARCADO',
    ]);
    expect(JSON.stringify(eventos)).not.toMatch(/Pasaje|Inventada|31\.5/);
  });

  it('sin permiso sobre los domicilios, el mapa no trae a los DAI ni busca su dirección (RN-D15)', async () => {
    const foto = await fotoDeRolesDeSistema(ctx.db);
    try {
      await ctx.db
        .deleteFrom('rol_permiso')
        .where('rol_id', '=', foto.roles.find((r) => r.codigo === 'DIRECCION')!.id)
        .where('permiso_id', 'in', (eb) =>
          eb.selectFrom('permiso').select('id').where('recurso', '=', 'dai_domicilio'),
        )
        .execute();
      expect((await dir.get(MAPA)).body.puntos.map((p: Punto) => p.id)).toEqual([escuela]);
      await dir.post(`${MAPA}/ubicar`);
      expect(ctx.geocodificador.consultas).toEqual([ESCUELA]);
      expect((await dir.put(`${MAPA}/dai/${ana}`, { lat: -31, lng: -64 })).status).toBe(404);
    } finally {
      await restaurarRolesDeSistema(ctx.db, foto);
    }
  });
});

describe('Mapa · ubicar direcciones', () => {
  it('busca cada dirección una sola vez y guarda qué tan precisa salió', async () => {
    const r = await dir.post(`${MAPA}/ubicar`);
    expect(r.body).toMatchObject({ disponible: true, mapa: { pendientes: 0 } });
    expect(punto(r.body.mapa, escuela)).toMatchObject({ lat: -31.41, precision: 'EXACTA' });
    expect(punto(r.body.mapa, ana)).toMatchObject({ lat: -31.42, precision: 'APROXIMADA' });
    await dir.post(`${MAPA}/ubicar`);
    // Sale solo la dirección: ni el nombre ni de quién es.
    expect(ctx.geocodificador.consultas.sort()).toEqual([ESCUELA, CASA].sort());
  });

  it('una dirección que no se encuentra queda sin ubicar y se puede marcar a mano', async () => {
    ctx.geocodificador.puntos = {};
    const r = await dir.post(`${MAPA}/ubicar`);
    expect(r.body.mapa.pendientes).toBe(0);
    expect(punto(r.body.mapa, ana)).toMatchObject({ lat: null, precision: 'SIN_RESULTADO' });
    const marcado = await dir.put(`${MAPA}/dai/${ana}`, { lat: -31.5, lng: -64.2 });
    expect(marcado.status).toBe(200);
    expect(punto(marcado.body, ana)).toMatchObject({ lat: -31.5, precision: 'MANUAL' });
    expect((await dir.put(`${MAPA}/dai/${ana}`, { lat: 200, lng: 0 })).status).toBe(400);
  });

  it('si cambia el domicilio, el punto anterior deja de valer y se busca de nuevo', async () => {
    await dir.put(`${MAPA}/dai/${ana}`, { lat: -31.5, lng: -64.2 });
    await admin.patch(`/api/v1/dai/profesionales/${ana}`, { domicilio: 'Otra Calle Ficticia 9' });
    const mapa = (await dir.get(MAPA)).body;
    expect(punto(mapa, ana)).toMatchObject({ lat: null, precision: null });
    expect(mapa.pendientes).toBe(2);
  });

  it('si el servicio no responde, avisa y no guarda nada', async () => {
    ctx.geocodificador.fallar = true;
    const r = await dir.post(`${MAPA}/ubicar`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ disponible: false, mapa: { pendientes: 2 } });
  });

  it('un DAI o una institución archivados no aparecen', async () => {
    const motivo = 'Cierre ficticio';
    await admin.post(`/api/v1/dai/instituciones/${escuela}/archivar`, { motivo });
    await admin.post(`/api/v1/dai/profesionales/${ana}/archivar`, { motivo });
    expect((await dir.get(MAPA)).body.puntos).toEqual([]);
  });
});

describe('Mapa · respuesta de OpenStreetMap', () => {
  it('agrega la ciudad solo si falta', () => {
    expect(consultaDe(' Calle  Falsa 1 ')).toBe('Calle Falsa 1, Córdoba, Argentina');
    expect(consultaDe('Calle Falsa 1, Cordoba')).toBe('Calle Falsa 1, Cordoba, Argentina');
  });
  it('con altura es exacta; una calle sola o un barrio, aproximada; vacía, nada', () => {
    const base = { lat: '-31.4', lon: '-64.1' };
    expect(
      interpretar([{ ...base, category: 'place', address: { house_number: '1' } }])?.precision,
    ).toBe('EXACTA');
    expect(interpretar([{ ...base, category: 'amenity' }])?.precision).toBe('EXACTA');
    expect(interpretar([{ ...base, category: 'highway' }])?.precision).toBe('APROXIMADA');
    expect(interpretar([])).toBeNull();
  });
  it('fuera de la capital, solo confía si la dirección nombra la localidad', () => {
    const r = { lat: '-31.3', lon: '-63.6', address: { town: 'Río Ficticio' } };
    expect(nombraLaLocalidad('Calle Falsa 1, Rio Ficticio', r)).toBe(true);
    expect(nombraLaLocalidad('Calle Falsa 1', r)).toBe(false);
  });
});
