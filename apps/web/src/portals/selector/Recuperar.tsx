import { recuperarSchema } from '@ciep/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../shared/api/cliente';
import { Alerta, Campo, TarjetaCentrada } from '../../shared/ui/componentes';

/** RF-01: pedir el enlace para definir una contraseña nueva. La respuesta es la misma exista o no la cuenta. */
export function Recuperar() {
  const [correo, setCorreo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [campo, setCampo] = useState<string | undefined>();
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validacion = recuperarSchema.safeParse({ correo });
    if (!validacion.success) {
      setCampo(validacion.error.issues[0]?.message);
      return;
    }
    setCampo(undefined);
    setEnviando(true);
    try {
      await api('POST', '/auth/recuperar', validacion.data);
      setEnviado(true);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo enviar la solicitud');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TarjetaCentrada titulo="Recuperar contraseña">
      {enviado ? (
        <Alerta tipo="ok">
          Si el correo corresponde a una cuenta activa, te enviamos un enlace para definir una
          contraseña nueva. Revisá tu bandeja; el enlace vence en 60 minutos.
        </Alerta>
      ) : (
        <>
          {error && <Alerta>{error}</Alerta>}
          <form onSubmit={enviar} noValidate>
            <Campo
              etiqueta="Correo"
              type="email"
              autoComplete="username"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              error={campo}
              autoFocus
            />
            <button className="boton primario ancho" type="submit" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar enlace'}
            </button>
          </form>
        </>
      )}
      <p className="pie-tarjeta">
        <Link to="/login">Volver a ingresar</Link>
      </p>
    </TarjetaCentrada>
  );
}
