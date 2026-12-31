import { Component, Suspense, type ReactNode } from 'react';
import { Alerta, Cargando } from './componentes';

/** Pantallas que se descargan aparte: espera la descarga y, si falla (sin señal o versión nueva), ofrece reintentar. */
export class Diferido extends Component<{ children: ReactNode }, { fallo: boolean }> {
  override state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  override render() {
    if (!this.state.fallo)
      return <Suspense fallback={<Cargando />}>{this.props.children}</Suspense>;
    return (
      <div className="contenido">
        <Alerta>No se pudo abrir esta pantalla. Revisá la conexión y volvé a intentar.</Alerta>
        <button className="boton primario" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </div>
    );
  }
}
