import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { ResultadoDeclaracion } from '../types/fiscal';
import { formatearMoneda } from '../lib/dgiiEngine';
import { abrirBancoParaPagar, BANCOS_RD } from '../lib/bancosRd';

interface GuiaSiguientesPasosProps {
  rnc: string;
  resultado: ResultadoDeclaracion;
  onDescargar606: () => void;
  onDescargar607: () => void;
  onNuevoMes: () => void;
}

export function GuiaSiguientesPasos({
  rnc,
  resultado,
  onDescargar606,
  onDescargar607,
  onNuevoMes,
}: GuiaSiguientesPasosProps) {
  const [completados, setCompletados] = useState<Record<string, boolean>>({});
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);

  const togglePaso = (id: string) => {
    setCompletados((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copiarValor = (id: string, valor: string) => {
    navigator.clipboard.writeText(valor);
    setCopiadoCampo(id);
    setTimeout(() => setCopiadoCampo(null), 1800);
  };

  const tienePago = resultado.itbisAPagar > 0 && resultado.autorizacionPago;
  const totalPasos = tienePago ? 5 : 4;
  const pasosHechos = Object.values(completados).filter(Boolean).length;

  return (
    <section className="no-print space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Guía paso a paso: ¿Qué sigue ahora?
          </h3>
          <p className="text-xs text-slate-500">
            Marca cada paso conforme lo completes hasta terminar tu mes con la
            DGII.
          </p>
        </div>
        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
          {pasosHechos} de {totalPasos} completados
        </span>
      </div>

      {/* Paso 1: Descargar .TXT */}
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => togglePaso('descargar')}
            className="mt-0.5 text-blue-600"
            title="Marcar como completado"
          >
            {completados.descargar ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <Circle className="h-5 w-5 text-slate-300" />
            )}
          </button>
          <div className="flex-1 space-y-2">
            <div className="text-sm font-bold text-slate-900">
              1. Descarga tus archivos 606 y 607
            </div>
            <p className="text-xs text-slate-600">
              {resultado.esEnCero
                ? 'Aunque este mes fue en cero, la DGII exige enviar el 606 y 607 informativos (en 0) antes del día 15.'
                : 'Ya generamos los archivos .TXT listos con tus compras y ventas.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onDescargar606();
                  setCompletados((p) => ({ ...p, descargar: true }));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-blue-600" />
                Descargar 606_{rnc}_{resultado.periodo}.txt
              </button>
              <button
                type="button"
                onClick={() => {
                  onDescargar607();
                  setCompletados((p) => ({ ...p, descargar: true }));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-blue-600" />
                Descargar 607_{rnc}_{resultado.periodo}.txt
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Paso 2: Subir en la Oficina Virtual DGII */}
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => togglePaso('ofv_envios')}
            className="mt-0.5"
          >
            {completados.ofv_envios ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <Circle className="h-5 w-5 text-slate-300" />
            )}
          </button>
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900">
                2. Entra a la Oficina Virtual DGII y sube el 606 y 607
              </div>
              <a
                href="https://dgii.gov.do/ofv/login.aspx"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  setCompletados((p) => ({ ...p, ofv_envios: true }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Abrir Oficina Virtual DGII
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="text-xs text-slate-600">
              Inicia sesión con tu RNC/Cédula y clave → menú{' '}
              <strong>Formatos de Envío</strong> →{' '}
              <strong>Enviar Archivos</strong> → carga el <code>606</code> y el{' '}
              <code>607</code> para <strong>{resultado.periodoLabel}</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Paso 3: Presentar IT-1 con valores listos para copiar */}
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => togglePaso('it1')}
            className="mt-0.5"
          >
            {completados.it1 ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <Circle className="h-5 w-5 text-slate-300" />
            )}
          </button>
          <div className="flex-1 space-y-2.5">
            <div className="text-sm font-bold text-slate-900">
              3. Presenta el formulario IT-1 (antes del día 20)
            </div>
            <p className="text-xs text-slate-600">
              En la misma Oficina Virtual ve a{' '}
              <strong>Declaraciones Interactivas → IT-1</strong>. Aquí tienes
              tus montos listos para copiar si los necesitas:
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                {
                  id: 'ventas',
                  label: 'Ingresos Netos (Ventas)',
                  val: resultado.totalVentasNetas.toFixed(2),
                },
                {
                  id: 'itbis_cobrado',
                  label: 'ITBIS Cobrado',
                  val: resultado.itbisCobrado.toFixed(2),
                },
                {
                  id: 'itbis_compras',
                  label: 'ITBIS en Compras (606)',
                  val: resultado.itbisPagadoCompras.toFixed(2),
                },
                ...(resultado.totalItbisRetenidoTerceros > 0
                  ? [
                      {
                        id: 'itbis_ret',
                        label: 'ITBIS Retenido por Terceros',
                        val: resultado.totalItbisRetenidoTerceros.toFixed(2),
                      },
                    ]
                  : []),
              ].map((campo) => (
                <div
                  key={campo.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">
                      {campo.label}
                    </div>
                    <div className="font-mono font-bold text-slate-900">
                      RD$ {campo.val}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copiarValor(campo.id, campo.val)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" />
                    {copiadoCampo === campo.id ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Paso 4: Pagar en el banco (solo si hay saldo a pagar) */}
      {tienePago && resultado.autorizacionPago && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => togglePaso('banco')}
              className="mt-0.5"
            >
              {completados.banco ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <Circle className="h-5 w-5 text-blue-300" />
              )}
            </button>
            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-blue-950">
                  4. Paga {formatearMoneda(resultado.autorizacionPago.montoTotal)}{' '}
                  en tu banco en línea
                </div>
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                  Fecha límite: {resultado.autorizacionPago.fechaLimite}
                </span>
              </div>
              <p className="text-xs text-slate-700">
                Al enviar el IT-1 en la OFV se genera tu{' '}
                <strong>Autorización de Pago</strong>. Entra a tu banco y pega
                ese número de referencia:
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                {BANCOS_RD.map((banco) => (
                  <button
                    key={banco.id}
                    type="button"
                    onClick={() => {
                      abrirBancoParaPagar(
                        banco,
                        resultado.autorizacionPago?.referenciaReal
                      );
                      setCompletados((p) => ({ ...p, banco: true }));
                    }}
                    className="flex items-center justify-between rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-left text-xs transition hover:border-blue-400 hover:shadow-2xs"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <Landmark className="h-3.5 w-3.5 text-blue-600" />
                        {banco.nombre}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {banco.rutaPago}
                      </div>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-blue-600" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Paso final: Guardar respaldo */}
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => togglePaso('respaldo')}
            className="mt-0.5"
          >
            {completados.respaldo ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <Circle className="h-5 w-5 text-slate-300" />
            )}
          </button>
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                {tienePago ? '5.' : '4.'} Guarda tu recibo y certificaciones
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Conserva el acuse de la DGII, el comprobante del banco y tus
                certificaciones de retención.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  window.print();
                  setCompletados((p) => ({ ...p, respaldo: true }));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir / PDF
              </button>
              <button
                type="button"
                onClick={onNuevoMes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Declarar otro mes →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
