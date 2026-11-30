import { LARGO_MIN_PASSWORD, passwordSchema } from '@ciep/shared';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../shared/api/cliente';
import { Alerta, Campo, TarjetaCentrada } from '../../shared/ui/componentes';

/** RF-01 · RF-05: definir la contraseña con el enlace recibido por correo (recuperación o invitación). */
export function Restablecer() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repetida, setRepetida] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validacion = passwordSchema.safeParse(password);
    if (!validacion.success) {
      setCampos({ password: validacion.error.issues[0]?.message ?? 'Contraseña inválida' });
      return;
    }
    if (password !== repetida) {
      setCampos({ repetida: 'Las contraseñas no coinciden' });
      return;
    }
    setCampos({});
    setEnviando(true);
    try {
      await api('POST', '/auth/restablecer', { token, password });
      setListo(true);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos?.password)
        setCampos({ password: err.campos.password });
      else setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar la contraseña');
    } finally {
      setEnviando(false);
    }
  }

  if (!token) {
    return (
      <TarjetaCentrada titulo="Enlace inválido">
        <Alerta>El enlace está incompleto. Pedí uno nuevo.</Alerta>
        <p className="pie-tarjeta">
          <Link to="/recuperar">Pedir un enlace nuevo</Link>
        </p>
      </TarjetaCentrada>
    );
  }

  return (
    <TarjetaCentrada titulo="Definir contraseña">
      {listo ? (
        <>
          <Alerta tipo="ok">Listo: ya podés ingresar con tu contraseña nueva.</Alerta>
          <p className="pie-tarjeta">
            <Link className="boton primario ancho" to="/login">
              Ir a ingresar
            </Link>
          </p>
        </>
      ) : (
        <>
          {error && <Alerta>{error}</Alerta>}
          <form onSubmit={enviar} noValidate>
            <Campo
              etiqueta="Contraseña nueva"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={campos.password}
              ayuda={`Mínimo ${LARGO_MIN_PASSWORD} caracteres.`}
              autoFocus
            />
            <Campo
              etiqueta="Repetir contraseña"
              type="password"
              autoComplete="new-password"
              value={repetida}
              onChange={(e) => setRepetida(e.target.value)}
              error={campos.repetida}
            />
            <button className="boton primario ancho" type="submit" disabled={enviando}>
              {enviando ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </form>
          <p className="pie-tarjeta">
            <Link to="/recuperar">Pedir un enlace nuevo</Link>
          </p>
        </>
      )}
    </TarjetaCentrada>
  );
}
