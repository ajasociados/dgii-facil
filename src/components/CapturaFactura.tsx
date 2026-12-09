import { useRef, useState } from 'react';
import { Camera, FileCheck2, Loader2, Plus, Upload, X } from 'lucide-react';
import { ArchivoAdjunto } from '../types/fiscal';
import {
  DatosExtraidosFactura,
  extraerDatosDeArchivos,
} from '../lib/facturaParser';

interface CapturaFacturaProps {
  destino: 'venta' | 'compra';
  rncPropio?: string;
  adjunto?: ArchivoAdjunto;
  onLimpiarAdjunto: () => void;
  onDatosExtraidos: (
    datos: DatosExtraidosFactura,
    archivo: ArchivoAdjunto
  ) => void;
}

export function CapturaFactura({
  destino,
  rncPropio,
  adjunto,
  onLimpiarAdjunto,
  onDatosExtraidos,
}: CapturaFacturaProps) {
  const [procesando, setProcesando] = useState(false);
  const [mensajeOrigen, setMensajeOrigen] = useState<string | null>(null);
  const [archivosActuales, setArchivosActuales] = useState<File[]>([]);
  const inputArchivoRef = useRef<HTMLInputElement>(null);
  const inputCamaraRef = useRef<HTMLInputElement>(null);
  const inputExtraRef = useRef<HTMLInputElement>(null);

  const manejarArchivos = async (nuevos: File[], agregarAlActual = false) => {
    if (nuevos.length === 0) return;
    const lista = agregarAlActual ? [...archivosActuales, ...nuevos] : nuevos;
    setArchivosActuales(lista);
    setProcesando(true);
    setMensajeOrigen(null);

    try {
      const datos = await extraerDatosDeArchivos(lista, destino, rncPropio);
      const primero = lista[0];
      const previewUrl =
        primero.type.startsWith('image/') ||
        primero.type === 'application/pdf' ||
        primero.name.toLowerCase().endsWith('.pdf')
          ? URL.createObjectURL(primero)
          : undefined;

      const nombreResumen =
        lista.length === 1
          ? primero.name
          : `${lista.length} archivos (${lista.map((f) => f.name).join(', ')})`;

      onDatosExtraidos(datos, {
        nombre: nombreResumen,
        tipo: primero.type || 'archivo',
        previewUrl,
      });

      setMensajeOrigen(
        datos.origen === 'xml_ecf'
          ? 'XML e-CF leído automáticamente. Verifica y presiona Agregar.'
          : datos.origen === 'pdf_texto'
          ? 'PDF leído localmente: extrajimos RNC, NCF, fecha y montos.'
          : datos.origen === 'pdf_imagen'
          ? 'PDF adjuntado (es una imagen escaneada sin texto seleccionable). Completa los campos abajo.'
          : datos.rnc || datos.ncf || datos.montoNeto
          ? lista.length > 1
            ? `Se combinaron ${lista.length} fotos con OCR local. Verifica y presiona Agregar.`
            : 'Imagen leída con OCR local en tu equipo. Si es tira larga, puedes agregar la 2da foto abajo.'
          : 'Imagen adjuntada (no se detectó texto claro). Completa los campos abajo.'
      );
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          ¿Tienes la factura o recibo a mano?
        </span>

        <div className="flex flex-wrap gap-2">
          <input
            ref={inputArchivoRef}
            type="file"
            multiple
            accept="image/*,.pdf,.xml"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              manejarArchivos(files, false);
              e.target.value = '';
            }}
          />
          <input
            ref={inputCamaraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              manejarArchivos(files, false);
              e.target.value = '';
            }}
          />
          <input
            ref={inputExtraRef}
            type="file"
            accept="image/*,.pdf"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              manejarArchivos(files, true);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={procesando}
            onClick={() => inputArchivoRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-100 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            Subir PDF / Foto(s) / XML
          </button>

          <button
            type="button"
            disabled={procesando}
            onClick={() => inputCamaraRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            Escanear con teléfono
          </button>
        </div>
      </div>

      {procesando && (
        <div className="mt-2.5 flex items-center gap-2 text-xs font-medium text-blue-700">
          <Loader2 className="h-4 w-4 animate-spin" />
          Leyendo RNC, NCF, fecha y monto de la factura...
        </div>
      )}

      {adjunto && !procesando && (
        <div className="mt-2.5 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-hidden">
              {adjunto.previewUrl && adjunto.tipo.startsWith('image/') ? (
                <img
                  src={adjunto.previewUrl}
                  alt={adjunto.nombre}
                  className="h-8 w-8 shrink-0 rounded object-cover"
                />
              ) : (
                <FileCheck2 className="h-5 w-5 shrink-0 text-emerald-600" />
              )}
              <div className="truncate">
                <div className="truncate font-semibold">{adjunto.nombre}</div>
                {mensajeOrigen && (
                  <div className="truncate text-[11px] text-emerald-700">
                    {mensajeOrigen}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMensajeOrigen(null);
                setArchivosActuales([]);
                onLimpiarAdjunto();
              }}
              className="shrink-0 rounded p-1 text-emerald-700 hover:bg-emerald-100"
              title="Quitar archivo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-1.5">
            <span className="text-[10px] text-emerald-800">
              ¿Es una tira larga? Agrega la 2da foto (arriba o abajo) para
              combinarlas:
            </span>
            <button
              type="button"
              onClick={() => inputExtraRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Plus className="h-3 w-3" />
              Agregar otra foto
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
