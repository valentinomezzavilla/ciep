import { describe, expect, it } from 'vitest';
import { separarSuperpuestos } from './dai-mapa';

describe('separarSuperpuestos (D-060)', () => {
  it('separa los que comparten punto, sin tocar la ubicación real ni a los demás', () => {
    const mismo = { lat: -31.4167, lng: -64.1833 };
    const r = separarSuperpuestos([mismo, { ...mismo }, { lat: -31.5, lng: -64.2 }]);
    expect(r).toHaveLength(3);
    expect(new Set(r.map((p) => `${p.latDibujo},${p.lngDibujo}`)).size).toBe(3);
    expect(r[0]).toMatchObject(mismo);
    expect(r[1]).toMatchObject(mismo);
    expect(r[2]).toMatchObject({ latDibujo: -31.5, lngDibujo: -64.2 });
  });
});
