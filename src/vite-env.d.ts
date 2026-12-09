/// <reference types="vite/client" />

declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string;
          allowpopups?: string;
        },
        HTMLElement
      >;
    }
  }
}

interface ArchivoBinarioPayload {
  nombre: string;
  base64: string;
}

interface Window {
  dgiiDesktop?: {
    guardarCarpetasPeriodo: (payload: {
      rnc: string;
      periodo: string;
      txt606: string;
      txt607: string;
      archivosCompra?: ArchivoBinarioPayload[];
      archivosVenta?: ArchivoBinarioPayload[];
    }) => Promise<{ carpetaCompra: string; carpetaVenta: string }>;
    abrirCarpeta: (ruta: string) => Promise<boolean>;
    sincronizarAutofill?: (
      datos: {
        totalVentasNetas: number;
        itbisCobrado: number;
        totalItbisRetenidoTerceros: number;
        itbisPagadoCompras: number;
        saldoAFavorAnterior: number;
        cantidadCreditoFiscal?: number;
        montoCreditoFiscal?: number;
        cantidadConsumo?: number;
        montoConsumo?: number;
        cantidadGubernamental?: number;
        montoGubernamental?: number;
        retencionEstado?: number;
        efectivoBruto?: number;
        transferenciaBruto?: number;
        tarjetaBruto?: number;
        creditoBruto?: number;
      } | null
    ) => Promise<void>;
    autocompletarPopup?: () => Promise<boolean>;
    onDocumentoEnviado?: (
      cb: (data: { url?: string; tipo?: 'ita' | 'it1' }) => void
    ) => () => void;
  };
}
