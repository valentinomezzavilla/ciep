import {
  ETIQUETA_ESTADO_OBJETIVO,
  ETIQUETA_TIPO_ENTRADA,
  formatearFechaHora,
  type HistorialPaciente,
  type PlanTerapeutico,
} from '@ciep/shared';
import PDFDocument from 'pdfkit';

/** Las fechas del historial ya son días de Córdoba ("AAAA-MM-DD"): no se pasan por un instante UTC. */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/**
 * RF-37: exporta el historial a PDF en el servidor. Lleva el contenido vigente de cada entrada (no
 * las versiones anteriores ni lo archivado), los adjuntos solo por nombre y el plan terapéutico vigente.
 * Cada página marca el documento como confidencial y quién lo generó.
 */
export function historialEnPdf(
  h: HistorialPaciente,
  plan: PlanTerapeutico | null,
  meta: { generadoPor: string; generadoEn: Date; filtros: string | null },
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 64, left: 56, right: 56 },
    bufferPages: true,
    info: { Title: 'Historial clínico', Author: 'CIEP', Creator: 'CIEP – Sistema Integral' },
  });
  const partes: Buffer[] = [];
  doc.on('data', (p: Buffer) => partes.push(p));
  const fin = new Promise<Buffer>((ok, mal) => {
    doc.on('end', () => ok(Buffer.concat(partes)));
    doc.on('error', mal);
  });

  const gris = '#555555';
  const nombre = `${h.paciente.apellido}, ${h.paciente.nombre}`;
  doc.font('Helvetica-Bold').fontSize(16).text('Historial clínico');
  doc.font('Helvetica').fontSize(12).text(nombre);
  doc
    .fontSize(9)
    .fillColor(gris)
    .text(`Generado el ${formatearFechaHora(meta.generadoEn)} por ${meta.generadoPor}.`)
    .text(meta.filtros ? `Filtros: ${meta.filtros}.` : 'Sin filtros: historial completo.')
    .fillColor('black')
    .moveDown();

  if (plan) {
    doc.font('Helvetica-Bold').fontSize(12).text(`Plan terapéutico (versión ${plan.version})`);
    doc.font('Helvetica').fontSize(10).text(plan.resumen).moveDown(0.3);
    for (const o of plan.objetivos)
      doc.text(`• ${o.descripcion} (${ETIQUETA_ESTADO_OBJETIVO[o.estado]})`, { indent: 10 });
    if (plan.fechaRevision)
      doc.fillColor(gris).text(`Próxima revisión: ${dia(plan.fechaRevision)}`);
    doc.fillColor('black').moveDown();
  }

  doc.font('Helvetica-Bold').fontSize(12).text('Registros').moveDown(0.3);
  const entradas = h.items.filter((i) => i.clase !== 'PLAN');
  if (!entradas.length) doc.font('Helvetica').fontSize(10).text('No hay registros.');
  for (const i of entradas) {
    if (i.clase === 'ENTRADA') {
      const e = i.entrada;
      const quien = `${e.profesional.apellido}, ${e.profesional.nombre}`;
      const cabecera = [
        dia(e.fecha) + (e.turno?.hora ? ` ${e.turno.hora}` : ''),
        ETIQUETA_TIPO_ENTRADA[e.tipo],
        e.especialidad?.nombre,
        quien,
      ]
        .filter(Boolean)
        .join(' · ');
      doc.font('Helvetica-Bold').fontSize(10).text(cabecera);
      if (e.titulo) doc.font('Helvetica-Oblique').text(e.titulo);
      doc.font('Helvetica').text(e.texto);
      if (e.version > 1) doc.fillColor(gris).fontSize(8).text(`Versión ${e.version}`);
      for (const a of e.adjuntos)
        doc
          .fillColor(gris)
          .fontSize(8)
          .text(`Adjunto: ${a.titulo}${a.archivo ? ` (${a.archivo.nombre})` : ''}`);
      doc.fillColor('black').moveDown(0.6);
    } else if (i.clase === 'ADJUNTO') {
      const a = i.adjunto;
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(`${dia(i.fecha)} · Adjunto clínico · ${a.registradoPor}`);
      doc.font('Helvetica').text(a.titulo);
      if (a.texto) doc.text(a.texto);
      if (a.archivo) doc.fillColor(gris).fontSize(8).text(`Archivo: ${a.archivo.nombre}`);
      doc.fillColor('black').moveDown(0.6);
    }
  }

  const rango = doc.bufferedPageRange();
  for (let n = 0; n < rango.count; n++) {
    doc.switchToPage(rango.start + n);
    // Sin margen inferior mientras se escribe el pie, para que pdfkit no abra otra página.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 40;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(gris)
      .text(
        `Confidencial: datos de salud. ${nombre} · Página ${n + 1} de ${rango.count}`,
        doc.page.margins.left,
        y,
        {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
          align: 'center',
          lineBreak: false,
        },
      );
    doc.page.margins.bottom = margenInferior;
  }
  doc.end();
  return fin;
}
