import { loginSchema } from '@ciep/shared';
import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ErrorDeApi } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Alerta, Campo, TarjetaCentrada } from '../../shared/ui/componentes';

/** RF-01: iniciar sesión con usuario y contraseña. */
export function Login() {
  const { estado, iniciarSesion, aviso } = useAuth();
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  if (estado === 'autenticado') return <Navigate to="/portales" replace />;
  if (estado === 'segundo-factor') return <Navigate to="/segundo-factor" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validacion = loginSchema.safeParse({ correo, password });
    if (!validacion.success) {
      setCampos(
        Object.fromEntries(validacion.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
      return;
    }
    setCampos({});
    setEnviando(true);
    try {
      await iniciarSesion(validacion.data.correo, validacion.data.password);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo iniciar sesión');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TarjetaCentrada titulo="Ingresar al sistema">
      {aviso && <Alerta tipo="info">{aviso}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      <form onSubmit={enviar} noValidate>
        <Campo
          etiqueta="Correo"
          type="email"
          autoComplete="username"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          error={campos.correo}
          autoFocus
        />
        <Campo
          etiqueta="Contraseña"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={campos.password}
        />
        <button className="boton primario ancho" type="submit" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
      <p className="pie-tarjeta">
        <Link to="/recuperar">Olvidé mi contraseña</Link>
      </p>
    </TarjetaCentrada>
  );
}
