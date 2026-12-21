import { PORTALES, RECURSOS, type Zona } from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';

/** Catálogo de zonas (D-054, P1): las usan el directorio DAI, las instituciones y las sugerencias. */
export function ZonasPage() {
  const { puede } = useAuth();
  const editable = puede(PORTALES.DAI, RECURSOS.CONFIGURACION, 'editar');
  const [lista, setLista] = useState<Zona[] | null>(null);
  const [nombre, setNombre] = useState('');
  const [renombrando, setRenombrando] = useState<{ id: string; nombre: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLista(await api<Zona[]>('GET', '/dai/zonas?todas=1'));
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar');
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function hacer(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await cargar();
    } catch (err) {
      setError(
        err instanceof ErrorDeApi ? (err.campos?.nombre ?? err.message) : 'No se pudo guardar',
      );
    }
  }

  async function agregar(e: FormEvent) {
    e.preventDefault();
    await hacer(async () => {
      await api('POST', '/dai/zonas', { nombre });
      setNombre('');
    });
  }

  return (
    <>
      <h1>Zonas</h1>
      <p className="ayuda">
        Zonas donde trabajan los DAI y donde están las instituciones. Una zona desactivada deja de
        ofrecerse, pero se conserva donde ya estaba cargada.
      </p>
      {error && <Alerta>{error}</Alerta>}
      <section className="tarjeta-seccion">
        {!lista ? (
          <Cargando />
        ) : lista.length === 0 ? (
          <p className="vacio">Todavía no hay zonas.</p>
        ) : (
          <ul className="lista-simple">
            {lista.map((z) => (
              <li key={z.id} className={z.activa ? undefined : 'fila-archivada'}>
                {renombrando?.id === z.id ? (
                  <form
                    className="form-en-linea"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void hacer(async () => {
                        await api('PATCH', `/dai/zonas/${z.id}`, { nombre: renombrando.nombre });
                        setRenombrando(null);
                      });
                    }}
                  >
                    <Campo
                      etiqueta="Nombre"
                      value={renombrando.nombre}
                      onChange={(e) => setRenombrando({ id: z.id, nombre: e.target.value })}
                      autoFocus
                    />
                    <button className="boton primario" type="submit">
                      Guardar
                    </button>
                    <button type="button" className="boton" onClick={() => setRenombrando(null)}>
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <>
                    <span>
                      {z.nombre}
                      {!z.activa && <em className="etiqueta"> inactiva</em>}
                    </span>
                    {editable && (
                      <span className="acciones-inicio">
                        <button
                          className="enlace"
                          onClick={() => setRenombrando({ id: z.id, nombre: z.nombre })}
                        >
                          Renombrar
                        </button>
                        <button
                          className="enlace"
                          onClick={() =>
                            void hacer(() =>
                              api('PATCH', `/dai/zonas/${z.id}`, { activa: !z.activa }),
                            )
                          }
                        >
                          {z.activa ? 'Desactivar' : 'Reactivar'}
                        </button>
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && (
          <form onSubmit={agregar} noValidate className="form-en-linea">
            <Campo
              etiqueta="Nueva zona"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
            <button className="boton primario" type="submit">
              Agregar
            </button>
          </form>
        )}
      </section>
    </>
  );
}
