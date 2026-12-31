import type { NodoOrganigrama, OrganigramaCentro } from '@ciep/shared';
import { Link } from 'react-router-dom';

/** RF-63: árbol de un equipo (Líder arriba; cada integrante debajo de quien le reporta). */
export function ArbolEquipo({ raices }: { raices: NodoOrganigrama[] }) {
  if (!raices.length) return <p className="vacio">Sin integrantes.</p>;
  return (
    <div className="organigrama">
      <ul>
        {raices.map((n) => (
          <Nodo key={n.id} nodo={n} />
        ))}
      </ul>
    </div>
  );
}

function Nodo({ nodo }: { nodo: NodoOrganigrama }) {
  return (
    <li>
      <div className={nodo.esLider ? 'nodo nodo-lider' : 'nodo'}>
        <strong>{nodo.nombre}</strong>
        {(nodo.esLider || nodo.detalle) && (
          <small>{[nodo.esLider ? 'Líder' : null, nodo.detalle].filter(Boolean).join(' · ')}</small>
        )}
      </div>
      {nodo.hijos.length > 0 && (
        <ul>
          {nodo.hijos.map((h) => (
            <Nodo key={h.id} nodo={h} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** RF-63 y D-046 #4: organigrama del centro en el orden de los roles; Recepción va aparte. */
export function OrganigramaDelCentro({ datos }: { datos: OrganigramaCentro }) {
  return (
    <div className="organigrama-centro">
      {datos.niveles.map((n) => (
        <section key={n.rol} className="nivel-organigrama">
          <h3>{n.rol}</h3>
          <div className="personas-nivel">
            {n.personas.map((p) => (
              <div key={p.usuarioId} className="nodo">
                <strong>{p.nombre}</strong>
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="nivel-organigrama">
        <h3>Equipos</h3>
        {datos.equipos.length === 0 && <p className="vacio">Todavía no hay equipos.</p>}
        <div className="equipos-organigrama">
          {datos.equipos.map((e) => (
            <article key={e.id} className="equipo-organigrama">
              <h4>
                <Link to={`/centro/equipos/${e.id}`}>{e.nombre}</Link>
              </h4>
              <ArbolEquipo raices={e.arbol} />
            </article>
          ))}
        </div>
        {datos.sinEquipo.length > 0 && (
          <p className="sub">
            Profesionales sin equipo: {datos.sinEquipo.map((p) => p.nombre).join(', ')}.
          </p>
        )}
      </section>
      {datos.aparte.map((n) => (
        <section key={n.rol} className="nivel-organigrama aparte">
          <h3>{n.rol}</h3>
          <div className="personas-nivel">
            {n.personas.map((p) => (
              <div key={p.usuarioId} className="nodo">
                <strong>{p.nombre}</strong>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
