import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export function Campo({
  etiqueta,
  error,
  ayuda,
  ...props
}: { etiqueta: string; error?: string; ayuda?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        {...props}
      />
      {ayuda && !error && <small className="ayuda">{ayuda}</small>}
      {error && (
        <small id={`${id}-e`} className="error-campo" role="alert">
          {error}
        </small>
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
      {texto}
    </p>
  );
}

export function TarjetaCentrada({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="centrado">
      <section className="tarjeta">
        <div className="marca">CIEP</div>
        <h1>{titulo}</h1>
        {children}
      </section>
    </main>
  );
}
