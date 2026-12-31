import {
  ACEPTA_ADJUNTO,
  ETIQUETA_CATEGORIA_ADJUNTO,
  PORTALES,
  RECURSOS,
  TAMANO_MAXIMO_ADJUNTO,
  TIPOS_ADJUNTO,
  extensionDe,
  formatearFecha,
  formatearFechaHora,
  type AdjuntoListado,
  type CategoriaAdjunto,
  type FirmanteConsentimiento,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo, DialogoConfirmar } from '../../../shared/ui/Dialogo';

const fechaCorta = (iso: string) => formatearFecha(new Date(`${iso}T12:00:00-03:00`));
export const peso = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

/** Lee el archivo como base64 sin pasar por cadenas intermedias enormes. */
export function leerBase64(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(',')[1] ?? '');
    lector.onerror = () => rechazar(new Error('No se pudo leer el archivo'));
    lector.readAsDataURL(archivo);
  });
}

/**
 * "Adjuntar otros" (D-043): notas, archivos e imágenes del paciente. Cada categoría tiene su permiso:
 * administrativos y consentimientos con `adjuntos`, clínicos con `historial_clinico` (lectura auditada).
 */
export function AdjuntarOtros({ pacienteId, editable }: { pacienteId: string; editable: boolean }) {
  const { puede } = useAuth();
  const p = (recurso: string, accion: string) => puede(PORTALES.CENTRO, recurso, accion);
  const ver = p(RECURSOS.ADJUNTOS, 'ver') || p(RECURSOS.HISTORIAL_CLINICO, 'ver');
  const categoriasQueCarga = (
    [
      ['ADMINISTRATIVO', RECURSOS.ADJUNTOS],
      ['CLINICO', RECURSOS.HISTORIAL_CLINICO],
      ['CONSENTIMIENTO', RECURSOS.ADJUNTOS],
    ] as const
  )
    .filter(([, recurso]) => p(recurso, 'crear'))
    .map(([c]) => c as CategoriaAdjunto);
  const puedeEditar = (c: CategoriaAdjunto) =>
    p(c === 'CLINICO' ? RECURSOS.HISTORIAL_CLINICO : RECURSOS.ADJUNTOS, 'editar');

  const [lista, setLista] = useState<AdjuntoListado[] | null>(null);
  const [verArchivados, setVerArchivados] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [confirmar, setConfirmar] = useState<{
    titulo: string;
    texto?: string;
    boton: string;
    ruta: string;
    listo: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!ver) return;
    try {
      setLista(await api<AdjuntoListado[]>('GET', `/pacientes/${pacienteId}/adjuntos`));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar los adjuntos'));
    }
  }, [pacienteId, ver]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function conMotivo(ruta: string, listo: string, motivo: string) {
    setError(null);
    setOk(null);
    try {
      await api('POST', ruta, { motivo });
      setOk(listo);
      await cargar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo completar la acción'));
    }
  }

  if (!ver && categoriasQueCarga.length === 0) return null;
  const visibles = (lista ?? []).filter((a) => verArchivados || !a.archivado);
  const hayArchivados = (lista ?? []).some((a) => a.archivado);

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Adjuntar otros</h2>
        {editable && categoriasQueCarga.length > 0 && (
          <button className="boton" onClick={() => setCargando(true)}>
            Adjuntar
          </button>
        )}
      </div>
      <p className="ayuda">
        Notas, documentos, imágenes y audios del paciente. Lo clínico solo lo ve quien tiene acceso
        clínico, y cada lectura queda registrada.
      </p>
      {ok && <Alerta tipo="ok">{ok}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {ver && lista === null && !error && <Cargando />}
      {ver && lista !== null && visibles.length === 0 && (
        <p className="vacio">Todavía no hay nada adjunto.</p>
      )}
      {visibles.length > 0 && (
        <ul className="lista-adjuntos">
          {visibles.map((a) => (
            <li key={a.id} className={a.archivado ? 'fila-archivada' : undefined}>
              <div className="adjunto-encabezado">
                <strong>{a.titulo}</strong>
                <em className="etiqueta">{ETIQUETA_CATEGORIA_ADJUNTO[a.categoria]}</em>
                {a.archivado && <em className="etiqueta">archivado</em>}
              </div>
              <div className="ayuda">
                {formatearFechaHora(a.registradoEn)} · {a.registradoPor}
              </div>
              {a.consentimiento && (
                <div>
                  {a.consentimiento.tipo} · firma {a.consentimiento.firmante} · vigencia{' '}
                  {fechaCorta(a.consentimiento.desde)} –{' '}
                  {a.consentimiento.hasta ? fechaCorta(a.consentimiento.hasta) : 'sin fin'}{' '}
                  <em className="etiqueta">
                    {a.consentimiento.revocado
                      ? 'revocado'
                      : a.consentimiento.vigente
                        ? 'vigente'
                        : 'no vigente'}
                  </em>
                </div>
              )}
              {a.texto && <p className="texto-adjunto">{a.texto}</p>}
              {a.archivado && a.motivoArchivo && (
                <div className="ayuda">Motivo del archivo: {a.motivoArchivo}</div>
              )}
              <div className="acciones">
                {a.archivo && (
                  <a
                    className="enlace"
                    href={`/api/v1/pacientes/${pacienteId}/adjuntos/${a.id}/archivo`}
                    download
                  >
                    Descargar {a.archivo.nombre} ({peso(a.archivo.tamano)})
                  </a>
                )}
                {editable &&
                  a.consentimiento &&
                  !a.consentimiento.revocado &&
                  puedeEditar('CONSENTIMIENTO') && (
                    <button
                      className="enlace peligro"
                      onClick={() =>
                        setConfirmar({
                          titulo: 'Revocar el consentimiento',
                          boton: 'Revocar',
                          ruta: `/pacientes/${pacienteId}/consentimientos/${a.consentimiento!.id}/revocar`,
                          listo: 'Consentimiento revocado.',
                        })
                      }
                    >
                      Revocar
                    </button>
                  )}
                {editable &&
                  !a.archivado &&
                  a.categoria !== 'CONSENTIMIENTO' &&
                  puedeEditar(a.categoria) && (
                    <button
                      className="enlace peligro"
                      onClick={() =>
                        setConfirmar({
                          titulo: `Archivar "${a.titulo}"`,
                          texto: 'Se conserva, no se borra.',
                          boton: 'Archivar',
                          ruta: `/pacientes/${pacienteId}/adjuntos/${a.id}/archivar`,
                          listo: 'Adjunto archivado. Se conserva en el historial.',
                        })
                      }
                    >
                      Archivar
                    </button>
                  )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {hayArchivados && (
        <label className="campo fila">
          <input
            type="checkbox"
            checked={verArchivados}
            onChange={(e) => setVerArchivados(e.target.checked)}
          />{' '}
          Ver archivados
        </label>
      )}
      {confirmar && (
        <DialogoConfirmar
          titulo={confirmar.titulo}
          texto={confirmar.texto}
          boton={confirmar.boton}
          pideMotivo
          alConfirmar={(motivo) => void conMotivo(confirmar.ruta, confirmar.listo, motivo)}
          alCerrar={() => setConfirmar(null)}
        />
      )}
      {cargando && (
        <DialogoAdjunto
          pacienteId={pacienteId}
          categorias={categoriasQueCarga}
          alCerrar={() => setCargando(false)}
          alGuardado={async () => {
            setCargando(false);
            setOk('Adjunto guardado.');
            await cargar();
          }}
        />
      )}
    </section>
  );
}

function DialogoAdjunto({
  pacienteId,
  categorias,
  alCerrar,
  alGuardado,
}: {
  pacienteId: string;
  categorias: CategoriaAdjunto[];
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const idTexto = useId();
  const idCategoria = useId();
  const idFirmante = useId();
  const [categoria, setCategoria] = useState<CategoriaAdjunto>(categorias[0]!);
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [tipo, setTipo] = useState('Tratamiento');
  const [firmanteId, setFirmanteId] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [firmantes, setFirmantes] = useState<FirmanteConsentimiento[]>([]);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const esConsentimiento = categoria === 'CONSENTIMIENTO';

  useEffect(() => {
    if (!esConsentimiento || firmantes.length) return;
    void api<FirmanteConsentimiento[]>('GET', `/pacientes/${pacienteId}/firmantes`).then(
      setFirmantes,
      (err) => setError(mensajeDe(err, 'No se pudieron cargar los firmantes')),
    );
  }, [esConsentimiento, firmantes.length, pacienteId]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    if (archivo && archivo.size > TAMANO_MAXIMO_ADJUNTO) {
      setError('El archivo supera los 20 MB.');
      return;
    }
    if (archivo && !(extensionDe(archivo.name) in TIPOS_ADJUNTO)) {
      setError('Ese tipo de archivo no está admitido.');
      return;
    }
    setGuardando(true);
    try {
      await api('POST', `/pacientes/${pacienteId}/adjuntos`, {
        categoria,
        titulo,
        texto,
        archivo: archivo
          ? { nombre: archivo.name, contenido: await leerBase64(archivo) }
          : undefined,
        consentimiento: esConsentimiento
          ? { tipo, firmanteId, desde, hasta: hasta || undefined }
          : undefined,
      });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo titulo="Adjuntar" alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor={idCategoria}>Categoría</label>
            <select
              id={idCategoria}
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaAdjunto)}
            >
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {ETIQUETA_CATEGORIA_ADJUNTO[c]}
                </option>
              ))}
            </select>
            <small className="ayuda">
              {categoria === 'CLINICO'
                ? 'Solo lo ve quien tiene acceso clínico al paciente; cada lectura queda registrada.'
                : categoria === 'CONSENTIMIENTO'
                  ? 'Documento firmado. Cuenta para el ingreso mientras esté vigente.'
                  : 'Lo ve quien puede ver los adjuntos del paciente (por ejemplo, Recepción).'}
            </small>
          </div>
          <Campo
            etiqueta="Título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            maxLength={150}
            error={campos.titulo}
            autoFocus
          />
          <div className="campo">
            <label htmlFor={idTexto}>Nota (opcional si adjuntás un archivo)</label>
            <textarea
              id={idTexto}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={10000}
              rows={5}
              aria-invalid={campos.texto ? true : undefined}
            />
            {campos.texto && <small className="error-campo">{campos.texto}</small>}
          </div>
          <Campo
            etiqueta={esConsentimiento ? 'Archivo firmado' : 'Archivo (opcional)'}
            type="file"
            accept={ACEPTA_ADJUNTO}
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            ayuda="PDF, imágenes (también fotos del celular), Word, Excel, PowerPoint, texto o audio. Hasta 20 MB."
            error={campos['archivo.nombre'] ?? campos['archivo.contenido']}
          />
          {esConsentimiento && (
            <>
              <div className="dos-columnas">
                <Campo
                  etiqueta="Tipo de consentimiento"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  maxLength={100}
                  error={campos['consentimiento.tipo']}
                />
                <div className="campo">
                  <label htmlFor={idFirmante}>Firmante</label>
                  <select
                    id={idFirmante}
                    value={firmanteId}
                    onChange={(e) => setFirmanteId(e.target.value)}
                  >
                    <option value="">Paciente o responsable legal</option>
                    {firmantes.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.apellido}, {f.nombre}
                      </option>
                    ))}
                  </select>
                  {campos['consentimiento.firmanteId'] && (
                    <small className="error-campo">{campos['consentimiento.firmanteId']}</small>
                  )}
                </div>
              </div>
              <div className="dos-columnas">
                <Campo
                  etiqueta="Vigente desde"
                  type="date"
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                  error={campos['consentimiento.desde']}
                />
                <Campo
                  etiqueta="Vigente hasta (opcional)"
                  type="date"
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                  error={campos['consentimiento.hasta']}
                />
              </div>
            </>
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
