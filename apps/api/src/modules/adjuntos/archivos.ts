import { TAMANO_MAXIMO_ADJUNTO, TIPOS_ADJUNTO, extensionDe } from '@ciep/shared';
import { ErrorApp } from '../../core/http/errores';

const empieza = (b: Buffer, firma: number[] | string, desde = 0) =>
  b
    .subarray(desde, desde + firma.length)
    .equals(typeof firma === 'string' ? Buffer.from(firma, 'latin1') : Buffer.from(firma));
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const marcaFtyp = (b: Buffer) =>
  empieza(b, 'ftyp', 4) ? b.subarray(8, 12).toString('latin1') : '';
const riff = (b: Buffer, tipo: string) => empieza(b, 'RIFF') && empieza(b, tipo, 8);
function esTextoUtf8(b: Buffer) {
  if (b.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

/** Comprueba que el contenido corresponda a la extensión (firma o "magic number"). */
const FIRMAS: Record<string, (b: Buffer) => boolean> = {
  pdf: (b) => empieza(b, '%PDF-'),
  png: (b) => empieza(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => empieza(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => empieza(b, [0xff, 0xd8, 0xff]),
  gif: (b) => empieza(b, 'GIF87a') || empieza(b, 'GIF89a'),
  webp: (b) => riff(b, 'WEBP'),
  heic: (b) =>
    ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(marcaFtyp(b)),
  heif: (b) => ['mif1', 'msf1', 'heic', 'heix', 'hevc', 'hevx'].includes(marcaFtyp(b)),
  doc: (b) => empieza(b, OLE),
  xls: (b) => empieza(b, OLE),
  ppt: (b) => empieza(b, OLE),
  docx: (b) => empieza(b, ZIP),
  xlsx: (b) => empieza(b, ZIP),
  pptx: (b) => empieza(b, ZIP),
  odt: (b) => empieza(b, ZIP),
  ods: (b) => empieza(b, ZIP),
  txt: esTextoUtf8,
  csv: esTextoUtf8,
  mp3: (b) => empieza(b, 'ID3') || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0),
  m4a: (b) => marcaFtyp(b) !== '',
  ogg: (b) => empieza(b, 'OggS'),
  opus: (b) => empieza(b, 'OggS'),
  wav: (b) => riff(b, 'WAVE'),
};

/**
 * Valida un archivo adjunto (D-043): extensión admitida, contenido que coincide con ella y hasta 20 MB.
 * Devuelve el contenido y el tipo MIME que fija el servidor (no se confía en el que manda el navegador).
 */
export function validarArchivo(nombre: string, base64: string) {
  const contenido = Buffer.from(base64, 'base64');
  const extension = extensionDe(nombre);
  const mime = TIPOS_ADJUNTO[extension];
  if (!contenido.length || contenido.length > TAMANO_MAXIMO_ADJUNTO)
    throw new ErrorApp(400, 'ADJUNTO_INVALIDO', 'El archivo tiene que pesar entre 1 byte y 20 MB');
  if (!mime || !FIRMAS[extension]?.(contenido))
    throw new ErrorApp(
      400,
      'ADJUNTO_INVALIDO',
      'El contenido del archivo no coincide con su tipo o ese tipo no está admitido',
    );
  return { contenido, mime };
}
