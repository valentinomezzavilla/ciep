import { useEffect, useId, useState, type ReactNode } from 'react';
import { Campo } from './componentes';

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
  const idTitulo = useId();
  const [elemento, setElemento] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    elemento?.showModal();
  }, [elemento]);
  return (
    <dialog
      ref={setElemento}
      className={ancho ? 'dialogo dialogo-ancho' : 'dialogo'}
      // React propaga el cierre de un diálogo anidado: solo cuenta el propio.
      onClose={(e) => e.target === e.currentTarget && alCerrar()}
      aria-labelledby={idTitulo}
    >
      <h2 id={idTitulo}>{titulo}</h2>
      {children(() => elemento?.close())}
    </dialog>
  );
}

/** Confirma una acción que no se deshace sola. Con `pideMotivo`, el motivo es obligatorio y se pasa a `alConfirmar`. */
export function DialogoConfirmar({
  titulo,
  texto,
  boton,
  pideMotivo,
  alConfirmar,
  alCerrar,
}: {
  titulo: string;
  texto?: string;
  boton: string;
  pideMotivo?: boolean;
  alConfirmar: (motivo: string) => void;
  alCerrar: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string>();
  return (
    <Dialogo titulo={titulo} alCerrar={alCerrar}>
      {(cerrar) => (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (pideMotivo && motivo.trim().length < 3) {
              setError('Escribí el motivo (mínimo 3 caracteres).');
              return;
            }
            cerrar();
            alConfirmar(motivo.trim());
          }}
        >
          {texto && <p>{texto}</p>}
          {pideMotivo && (
            <Campo
              etiqueta="Motivo"
              ayuda="Queda registrado."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={300}
              error={error}
            />
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Volver
            </button>
            <button type="submit" className="boton peligro">
              {boton}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
