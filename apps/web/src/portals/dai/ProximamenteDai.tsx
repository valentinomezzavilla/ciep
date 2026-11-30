import { Link } from 'react-router-dom';
import { TarjetaCentrada } from '../../shared/ui/componentes';

/** RF-04: en la Fase 1 el portal DAI solo muestra "Próximamente". */
export function ProximamenteDai() {
  return (
    <TarjetaCentrada titulo="Portal DAI">
      <p className="sub">Próximamente. Este portal todavía no está disponible.</p>
      <p className="pie-tarjeta">
        <Link to="/portales">Volver a elegir portal</Link>
      </p>
    </TarjetaCentrada>
  );
}
