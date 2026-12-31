import {
  ETIQUETA_MOVIMIENTO,
  ETIQUETA_REPORTE,
  formatearFecha,
  formatearFechaHora,
  MOVIMIENTOS,
  type CifrasAsistencia,
  type CifrasOcupacion,
  type ReporteAsistencia,
  type ReporteMovimientos,
  type ReporteOcupacion,
  type TipoReporte,
} from '@ciep/shared';
import PDFDocument from 'pdfkit';

/** Un reporte como tabla, para exportarlo igual a CSV y a PDF (RF-74). */
export interface Tabla {
  titulo: string;
  subtitulo: string;
  columnas: string[];
  /** Ancho relativo de cada columna en el PDF. */
  anchos: number[];
  filas: (string | number | null)[][];
  pie: (string | number | null)[] | null;
}

/** Fechas "AAAA-MM-DD" a "DD/MM/AAAA" sin pasar por una zona horaria. */
const dia = (f: string) => f.split('-').reverse().join('/');
const pct = (v: number | null) => (v === null ? null : `${v.toLocaleString('es-AR')} %`);
const horas = (min: number | null) =>
  min === null ? null : (Math.round((min / 60) * 10) / 10).toLocaleString('es-AR');

const cifrasAsistencia = (c: CifrasAsistencia) => [
  c.turnos,
  c.presentes,
  c.ausentesConAviso,
  c.ausentesSinAviso,
  c.canceladosCentro,
  c.sinRegistrar,
  pct(c.porcentaje),
];
const cifrasOcupacion = (c: CifrasOcupacion) => [
  c.turnos,
  horas(c.minutosAgendados),
  horas(c.minutosDisponibles),
  pct(c.porcentaje),
];

export function tablaAsistencia(r: ReporteAsistencia): Tabla {
  return {
    titulo: `${ETIQUETA_REPORTE.asistencia} por ${r.agrupar}`,
    subtitulo: `Del ${dia(r.desde)} al ${dia(r.hasta)}. El porcentaje compara presentes contra ausencias; la cancelación del centro no cuenta como falta.`,
    columnas: [
      r.agrupar === 'paciente' ? 'Paciente' : 'Profesional',
      'Turnos',
      'Presentes',
      'Ausentes con aviso',
      'Ausentes sin aviso',
      'Cancelados por el centro',
      'Sin registrar',
      'Asistencia',
    ],
    anchos: [3, 1, 1, 1.2, 1.2, 1.3, 1.1, 1.1],
    filas: r.filas.map((f) => [f.nombre, ...cifrasAsistencia(f)]),
    pie: ['Total', ...cifrasAsistencia(r.total)],
  };
}

export function tablaOcupacion(r: ReporteOcupacion): Tabla {
  return {
    titulo: `${ETIQUETA_REPORTE.ocupacion} por ${r.agrupar}`,
    subtitulo: `Del ${dia(r.desde)} al ${dia(r.hasta)}. Horas agendadas contra ${
      r.agrupar === 'consultorio'
        ? 'el horario de la sede'
        : 'la disponibilidad del profesional menos sus licencias'
    }.`,
    columnas: [
      r.agrupar === 'consultorio' ? 'Consultorio' : 'Profesional',
      'Turnos',
      'Horas agendadas',
      'Horas disponibles',
      'Ocupación',
    ],
    anchos: [3, 1, 1.2, 1.2, 1],
    filas: r.filas.map((f) => [f.nombre, ...cifrasOcupacion(f)]),
    pie: ['Total', ...cifrasOcupacion(r.total)],
  };
}

export function tablaMovimientos(r: ReporteMovimientos): Tabla {
  return {
    titulo: ETIQUETA_REPORTE.movimientos,
    subtitulo: `Del ${dia(r.desde)} al ${dia(r.hasta)}. ${MOVIMIENTOS.map(
      (m) => `${ETIQUETA_MOVIMIENTO[m]}: ${r.totales[m]}`,
    ).join(' · ')}.`,
    columnas: ['Fecha', 'Paciente', 'Movimiento'],
    anchos: [1.4, 3, 1.6],
    filas: r.filas.map((f) => [
      formatearFecha(f.fecha),
      f.paciente,
      ETIQUETA_MOVIMIENTO[f.movimiento],
    ]),
    pie: null,
  };
}

/**
 * CSV para planillas en español: separador ";", BOM UTF-8 y comillas cuando hace falta. Una celda que
 * empieza con = + - @ se antecede con un apóstrofo para que la planilla no la ejecute como fórmula.
 */
export function enCsv(t: Tabla): Buffer {
  const celda = (v: string | number | null) => {
    let s = v === null ? '' : typeof v === 'number' ? v.toLocaleString('es-AR') : v;
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lineas = [t.columnas, ...t.filas, ...(t.pie ? [t.pie] : [])].map((f) =>
    f.map(celda).join(';'),
  );
  return Buffer.from(`\uFEFF${lineas.join('\r\n')}\r\n`, 'utf8');
}

/** PDF apaisado con encabezado, tabla paginada y pie con quién lo generó. */
export function enPdf(t: Tabla, meta: { generadoPor: string; generadoEn: Date }): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 48, bottom: 56, left: 48, right: 48 },
    bufferPages: true,
    info: { Title: t.titulo, Author: 'CIEP', Creator: 'CIEP – Sistema Integral' },
  });
  const partes: Buffer[] = [];
  doc.on('data', (p: Buffer) => partes.push(p));
  const fin = new Promise<Buffer>((ok, mal) => {
    doc.on('end', () => ok(Buffer.concat(partes)));
    doc.on('error', mal);
  });

  const gris = '#555555';
  const izquierda = doc.page.margins.left;
  const ancho = doc.page.width - izquierda - doc.page.margins.right;
  const suma = t.anchos.reduce((a, b) => a + b, 0);
  const anchos = t.anchos.map((a) => (a / suma) * ancho);
  const limite = () => doc.page.height - doc.page.margins.bottom;

  doc.font('Helvetica-Bold').fontSize(15).text(t.titulo);
  doc.font('Helvetica').fontSize(9).fillColor(gris).text(t.subtitulo).fillColor('black').moveDown();

  const fila = (valores: (string | number | null)[], negrita: boolean, fondo?: string) => {
    doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    const textos = valores.map((v) => (v === null ? '—' : String(v)));
    const alto =
      Math.max(...textos.map((s, i) => doc.heightOfString(s, { width: anchos[i]! - 6 }))) + 6;
    if (doc.y + alto > limite()) {
      doc.addPage();
      fila(t.columnas, true, '#eeeeee');
    }
    const y = doc.y;
    if (fondo) doc.rect(izquierda, y, ancho, alto).fill(fondo).fillColor('black');
    let x = izquierda;
    textos.forEach((s, i) => {
      doc.text(s, x + 3, y + 3, { width: anchos[i]! - 6, align: i === 0 ? 'left' : 'right' });
      x += anchos[i]!;
    });
    doc
      .moveTo(izquierda, y + alto)
      .lineTo(izquierda + ancho, y + alto)
      .strokeColor('#cccccc')
      .lineWidth(0.5)
      .stroke();
    doc.x = izquierda;
    doc.y = y + alto;
  };

  fila(t.columnas, true, '#eeeeee');
  if (!t.filas.length) {
    doc.moveDown(0.5).font('Helvetica').fontSize(9).text('No hay datos en el período.', izquierda);
  }
  for (const f of t.filas) fila(f, false);
  if (t.pie) fila(t.pie, true, '#f5f5f5');

  const rango = doc.bufferedPageRange();
  for (let n = 0; n < rango.count; n++) {
    doc.switchToPage(rango.start + n);
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(gris)
      .text(
        `Uso interno: contiene datos personales. Generado el ${formatearFechaHora(meta.generadoEn)} por ${meta.generadoPor}. Página ${n + 1} de ${rango.count}`,
        izquierda,
        doc.page.height - 36,
        { width: ancho, align: 'center', lineBreak: false },
      );
    doc.page.margins.bottom = margenInferior;
  }
  doc.end();
  return fin;
}

export const nombreArchivo = (tipo: TipoReporte, desde: string, hasta: string, ext: string) =>
  `reporte-${tipo}-${desde}-a-${hasta}.${ext}`;
