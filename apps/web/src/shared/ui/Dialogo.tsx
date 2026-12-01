import { useEffect, useState, type ReactNode } from 'react';

/** Cuadro de diálogo modal accesible (usa <dialog>). Se cierra con Escape o llamando a `cerrar()`. */
export function Dialogo({
  titulo,
  alCerrar,
  ancho,
  children,
}: {
  titulo: string;
  alCerrar: () => void;
  ancho?: boolean;
  children: (cerrar: () => void) => ReactNode;
}) {
  const [elemento, setElemento] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    elemento?.showModal();
  }, [elemento]);
  return (
    <dialog
      ref={setElemento}
      className={ancho ? 'dialogo dialogo-ancho' : 'dialogo'}
      onClose={alCerrar}
      aria-labelledby="titulo-dialogo-generico"
    >
      <h2 id="titulo-dialogo-generico">{titulo}</h2>
      {children(() => elemento?.close())}
    </dialog>
  );
}
