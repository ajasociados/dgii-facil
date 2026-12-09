import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { HallazgoFactura } from '../lib/verificadorFacturas';
import { formatearMoneda } from '../lib/dgiiEngine';

interface ModalVerificacionProps {
  abierto: boolean;
  verificando: boolean;
  hallazgos: HallazgoFactura[];
  onCerrar: () => void;
  onRepararTodo?: () => void;
  onConfirmarContinuar: () => void;
}

export function ModalVerificacion({
  abierto,
  verificando,
  hallazgos,
  onCerrar,
  onRepararTodo,
  onConfirmarContinuar,
}: ModalVerificacionProps) {
  if (!abierto) return null;

  const errores = hallazgos.filter((h) => h.estado === 'error').length;
  const reparables = hallazgos.filter(
    (h) => h.reparaciones && h.reparaciones.length > 0
  ).length;
  const advertencias = hallazgos.filter(
    (h) => h.estado === 'advertencia'
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Verificación de Facturas antes de generar recibo
              </h3>
              <p className="text-xs text-slate-500">
                Revisamos formato NCF/e-CF, RNC en padrón DGII, duplicados y
                retenciones.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[58vh] space-y-3 overflow-y-auto p-5">
          {verificando ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
              <span>Verificando facturas y estados RNC en la DGII...</span>
            </div>
          ) : (
            <>
              {/* Resumen */}
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
                  Total revisadas: {hallazgos.length}
                </span>
                {errores > 0 && (
                  <span className="rounded-full bg-red-100 px-3 py-1 font-semibold text-red-800">
                    {errores} con error
                  </span>
                )}
                {advertencias > 0 && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-800">
                    {advertencias} advertencia(s)
                  </span>
                )}
                {errores === 0 && advertencias === 0 && (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">
                    Todas verificadas sin problemas
                  </span>
                )}
              </div>

              {/* Lista de facturas */}
              <div className="space-y-2">
                {hallazgos.map((h) => (
                  <div
                    key={h.id}
                    className={`rounded-xl border p-3 text-xs ${
                      h.estado === 'error'
                        ? 'border-red-200 bg-red-50/70'
                        : h.estado === 'advertencia'
                        ? 'border-amber-200 bg-amber-50/70'
                        : 'border-emerald-200 bg-emerald-50/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-slate-900">
                        {h.estado === 'error' && (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                        )}
                        {h.estado === 'advertencia' && (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        )}
                        {h.estado === 'ok' && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                        <span>
                          {h.tipo === 'venta' ? 'Venta' : 'Compra'} · {h.ncf} ·{' '}
                          {h.nombre}
                        </span>
                      </div>
                      <span className="shrink-0 font-semibold text-slate-700">
                        {formatearMoneda(h.montoNeto)}
                      </span>
                    </div>
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-[11px] text-slate-700">
                      {h.mensajes.map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                ¿Quieres validar además la vigencia oficial de un NCF
                directamente en el portal de la DGII?{' '}
                <a
                  href="https://dgii.gov.do/herramientas/consultas/Paginas/NCF.aspx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                >
                  Abrir Consulta NCF DGII
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          {reparables > 0 && onRepararTodo && (
            <button
              type="button"
              disabled={verificando}
              onClick={onRepararTodo}
              className="mr-auto rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              ✨ Reparar {reparables} automáticamente
            </button>
          )}
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Volver y corregir
          </button>
          <button
            type="button"
            disabled={verificando}
            onClick={onConfirmarContinuar}
            className={`rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 ${
              errores > 0
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {errores > 0
              ? 'Generar recibo de todos modos →'
              : 'Todo correcto, generar recibo →'}
          </button>
        </div>
      </div>
    </div>
  );
}
