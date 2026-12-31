import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';

export function Campo({
  etiqueta,
  error,
  ayuda,
  ...props
}: { etiqueta: string; error?: string; ayuda?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const esClave = props.type === 'password';
  const [visible, setVisible] = useState(false);
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-e` : ayuda ? `${id}-a` : undefined}
      {...props}
      type={esClave && visible ? 'text' : props.type}
    />
  );
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {esClave ? (
        <div className="campo-clave">
          {input}
          <button
            type="button"
            className="ver-clave"
            aria-controls={id}
            aria-pressed={visible}
            aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onClick={() => setVisible((v) => !v)}
          >
            <IconoOjo tachado={visible} />
          </button>
        </div>
      ) : (
        input
      )}
      {ayuda && !error && (
        <small id={`${id}-a`} className="ayuda">
          {ayuda}
        </small>
      )}
      {error && (
        <div className="error-slot">
          <small id={`${id}-e`} className="error-campo" role="alert">
            {error}
          </small>
        </div>
      )}
    </div>
  );
}

export function Alerta({
  tipo = 'error',
  children,
}: {
  tipo?: 'error' | 'ok' | 'info';
  children: ReactNode;
}) {
  return (
    <div className={`alerta alerta-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <p className="cargando" role="status">
      <span className="arcos" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      {texto}
    </p>
  );
}

export function TarjetaCentrada({
  titulo,
  pestana = titulo,
  children,
}: {
  titulo: string;
  /** Título de la pestaña del navegador, si no es el mismo. */
  pestana?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${pestana} · CIEP`;
  }, [pestana]);
  return (
    <main className="centrado">
      <section className="tarjeta">
        <img
          className="logo-tarjeta"
          src="/logo-ciep.png"
          alt="CIEP Camenas, Centro de Rehabilitación e Inclusión Escolar"
        />
        <h1>{titulo}</h1>
        {children}
      </section>
    </main>
  );
}

/** Ojo para mostrar u ocultar una contraseña (tachado: se está mostrando). */
function IconoOjo({ tachado }: { tachado: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {tachado && <path d="M3 3l18 18" />}
    </svg>
  );
}
