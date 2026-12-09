export type RegimenFiscal = 'ordinario' | 'rst';
export type TipoContribuyente = 'persona_fisica' | 'empresa';
export type ModoIntegracion = 'simulador_ofv' | 'copiloto_txt' | 'ecf_api';

export interface ArchivoAdjunto {
  nombre: string;
  tipo: string;
  previewUrl?: string;
}

export interface PerfilContribuyente {
  rncOCedula: string;
  nombreORazonSocial: string;
  tipo: TipoContribuyente;
  regimen: RegimenFiscal;
  saldoAFavorAnterior: number;
  modoIntegracion: ModoIntegracion;
}

export type FormaPago607 = 'efectivo' | 'transferencia' | 'tarjeta' | 'credito';

export interface ResumenConsumo607 {
  cantidadNcf: number;
  totalMontoFacturado: number;
  totalItbisFacturado: number;
  efectivo: number;
  transferencia: number;
  tarjeta: number;
  credito: number;
}

export interface RegistroVenta {
  id: string;
  rncCliente: string;
  nombreCliente: string;
  ncf: string;
  fecha: string; // YYYY-MM-DD
  montoNeto: number;
  aplicaItbis: boolean;
  itbis: number;
  porcentajeRetencionItbis: 0 | 30 | 100;
  itbisRetenido: number;
  porcentajeRetencionIsr: 0 | 2 | 5 | 10 | 15;
  isrRetenido: number;
  porcentajeIsrAsumido?: 0 | 10 | 15 | 25;
  isrAsumido?: number;
  formaPago?: FormaPago607;
  adjunto?: ArchivoAdjunto;
  certificacionRetencion?: ArchivoAdjunto;
}

export interface RegistroCompra {
  id: string;
  rncProveedor: string;
  nombreProveedor: string;
  ncf: string;
  fecha: string; // YYYY-MM-DD
  tipoGasto: string;
  montoNeto: number;
  aplicaItbis: boolean;
  itbis: number;
  adjunto?: ArchivoAdjunto;
}

export interface ResultadoDeclaracion {
  periodo: string; // YYYYMM
  periodoLabel: string;
  esEnCero: boolean;
  totalVentasNetas: number;
  itbisCobrado: number;
  totalItbisRetenidoTerceros: number;
  totalIsrRetenidoTerceros: number;
  ingresosSinRetencionIsr: number;
  isrAsumidoEstimado: number;
  totalComprasNetas: number;
  itbisPagadoCompras: number;
  saldoAFavorAplicado: number;
  itbisAPagar: number;
  nuevoSaldoAFavor: number;
  txt606: string;
  txt607: string;
  ventasDetalladasCount?: number;
  resumenConsumo607?: ResumenConsumo607;
  numeroAcuse: string;
  autorizacionPago?: {
    referenciaReal?: string;
    fechaLimite: string;
    montoTotal: number;
    impuesto: string;
  };
  fechaPresentacion: string;
}

export interface HistorialMes {
  periodo: string;
  periodoLabel: string;
  esEnCero: boolean;
  itbisAPagar: number;
  isrRetenido: number;
  numeroAcuse: string;
  autorizacionReferencia?: string;
  pagado?: boolean;
  fechaPresentacion: string;
}
