import {
  codigo2faSchema,
  type ConfirmacionEnrolamiento2fa,
  type Enrolamiento2fa,
} from '@ciep/shared';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando, TarjetaCentrada } from '../../shared/ui/componentes';

/** A10: verificación en dos pasos. Obligatoria para los roles que la exigen (Roles) y para quien la activó. */
export function SegundoFactor() {
  const { estado, sesion, cerrarSesion } = useAuth();
  if (estado === 'cargando') return <Cargando />;
  if (estado === 'anonimo') return <Navigate to="/login" replace />;
  if (estado === 'autenticado') return <Navigate to="/portales" replace />;
  return sesion?.segundoFactor === 'ENROLAR' ? (
    <Enrolar alSalir={() => void cerrarSesion()} />
  ) : (
    <Verificar alSalir={() => void cerrarSesion()} />
  );
}

function Verificar({ alSalir }: { alSalir: () => void }) {
  const { verificarSegundoFactor } = useAuth();
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const v = codigo2faSchema.safeParse({ codigo });
    if (!v.success) {
      setError(v.error.issues[0]?.message ?? 'Código inválido');
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      await verificarSegundoFactor(v.data.codigo);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo verificar el código');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <TarjetaCentrada titulo="Verificación en dos pasos">
      <p className="sub">
        Ingresá el código de 6 dígitos de tu app de autenticación. Si perdiste el dispositivo, usá
        uno de tus códigos de respaldo.
      </p>
      {error && <Alerta>{error}</Alerta>}
      <form onSubmit={enviar} noValidate>
        <Campo
          etiqueta="Código"
          inputMode="text"
          autoComplete="one-time-code"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          autoFocus
        />
        <button className="boton primario ancho" type="submit" disabled={enviando}>
          {enviando ? 'Verificando…' : 'Verificar'}
        </button>
      </form>
      <p className="pie-tarjeta">
        <button className="enlace" onClick={alSalir}>
          Salir
        </button>
      </p>
    </TarjetaCentrada>
  );
}

function Enrolar({ alSalir }: { alSalir: () => void }) {
  const { refrescarSesion } = useAuth();
  const [datos, setDatos] = useState<Enrolamiento2fa | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [respaldo, setRespaldo] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!datos) return;
    void QRCode.toDataURL(datos.uri, { margin: 1, width: 220 }).then(setQr);
  }, [datos]);

  async function empezar() {
    setError(null);
    setEnviando(true);
    try {
      setDatos(await api<Enrolamiento2fa>('POST', '/auth/2fa/enrolar'));
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo generar el código QR');
    } finally {
      setEnviando(false);
    }
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    const v = codigo2faSchema.safeParse({ codigo });
    if (!v.success) {
      setError(v.error.issues[0]?.message ?? 'Código inválido');
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      const r = await api<ConfirmacionEnrolamiento2fa>('POST', '/auth/2fa/confirmar', v.data);
      setRespaldo(r.codigosRespaldo);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo confirmar el código');
    } finally {
      setEnviando(false);
    }
  }

  if (respaldo) {
    return (
      <TarjetaCentrada titulo="Guardá tus códigos de respaldo">
        <Alerta tipo="aviso">
          Cada código sirve una sola vez si perdés el acceso a tu app. Se muestran ahora y no van a
          volver a mostrarse: guardalos en un lugar seguro.
        </Alerta>
        <ul className="codigos-respaldo" aria-label="Códigos de respaldo">
          {respaldo.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button
          className="boton ancho"
          onClick={() => void navigator.clipboard?.writeText(respaldo.join('\n'))}
        >
          Copiar los códigos
        </button>
        <button className="boton primario ancho separado" onClick={() => void refrescarSesion()}>
          Ya los guardé, continuar
        </button>
      </TarjetaCentrada>
    );
  }

  return (
    <TarjetaCentrada titulo="Activá la verificación en dos pasos">
      <p className="sub">
        Tu rol exige un segundo paso al ingresar. Vas a necesitar una app de autenticación (Google
        Authenticator, Microsoft Authenticator, Aegis u otra).
      </p>
      {error && <Alerta>{error}</Alerta>}
      {!datos ? (
        <button className="boton primario ancho" onClick={() => void empezar()} disabled={enviando}>
          {enviando ? 'Generando…' : 'Empezar'}
        </button>
      ) : (
        <form onSubmit={confirmar} noValidate>
          <ol className="pasos">
            <li>Escaneá este código QR con tu app.</li>
          </ol>
          {qr ? (
            <img className="qr" src={qr} alt="Código QR para tu app de autenticación" />
          ) : (
            <Cargando />
          )}
          <details>
            <summary>¿No podés escanearlo? Cargalo a mano</summary>
            <code className="secreto">{datos.secreto}</code>
          </details>
          <ol className="pasos" start={2}>
            <li>Ingresá el código de 6 dígitos que muestra la app.</li>
          </ol>
          <Campo
            etiqueta="Código"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            autoFocus
          />
          <button className="boton primario ancho" type="submit" disabled={enviando}>
            {enviando ? 'Confirmando…' : 'Confirmar y activar'}
          </button>
        </form>
      )}
      <p className="pie-tarjeta">
        <button className="enlace" onClick={alSalir}>
          Salir
        </button>
      </p>
    </TarjetaCentrada>
  );
}
