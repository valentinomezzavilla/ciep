import nodemailer from 'nodemailer';
import type { Config } from '../../config/env';

export interface MensajeCorreo {
  para: string;
  asunto: string;
  texto: string;
}

/** Interfaz de envío de correo: las pruebas la reemplazan por un registro en memoria. */
export interface Mailer {
  enviar(mensaje: MensajeCorreo): Promise<void>;
}

export function crearMailerSmtp(smtp: Config['smtp']): Mailer {
  const transporte = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password ?? '' } : undefined,
  });
  return {
    async enviar({ para, asunto, texto }) {
      await transporte.sendMail({ from: smtp.from, to: para, subject: asunto, text: texto });
    },
  };
}
