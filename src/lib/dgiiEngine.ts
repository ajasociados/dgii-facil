import {
  PerfilContribuyente,
  RegistroCompra,
  RegistroVenta,
  ResultadoDeclaracion,
  ResumenConsumo607,
} from '../types/fiscal';

// Muestra local del padrón RNC para autocompletado instantáneo en pruebas
export const PADRON_MUESTRA: Record<string, string> = {
  '101010632': 'BANCO POPULAR DOMINICANO S A BANCO MULTIPLE',
  '101869191': 'EDESUR DOMINICANA S.A.',
  '101577287': 'BANCO MULTIPLE BHD S.A.',
  '101001577': 'COMPANIA DOMINICANA DE TELEFONOS S A (CLARO)',
};

export function limpiarDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

/**
 * Valida formato y dígito verificador de RNC (9 dígitos) o Cédula (11 dígitos) en RD.
 */
export function validarRncOCedula(raw: string): {
  valido: boolean;
  tipo: 'RNC' | 'Cédula' | 'Inválido';
  mensaje: string;
} {
  const digits = limpiarDigitos(raw);

  if (digits.length === 9) {
    const pesos = [7, 9, 8, 6, 5, 4, 3, 2];
    let suma = 0;
    for (let i = 0; i < 8; i++) {
      suma += Number(digits[i]) * pesos[i];
    }
    const resto = suma % 11;
    let verificador = 0;
    if (resto === 0) verificador = 2;
    else if (resto === 1) verificador = 1;
    else verificador = 11 - resto;

    const ok = verificador === Number(digits[8]);
    return {
      valido: ok,
      tipo: 'RNC',
      mensaje: ok ? 'RNC válido' : 'Dígito verificador de RNC incorrecto',
    };
  }

  if (digits.length === 11) {
    let suma = 0;
    for (let i = 0; i < 10; i++) {
      const mult = i % 2 === 0 ? 1 : 2;
      let prod = Number(digits[i]) * mult;
      if (prod >= 10) prod = Math.floor(prod / 10) + (prod % 10);
      suma += prod;
    }
    const verificador = (10 - (suma % 10)) % 10;
    const ok = verificador === Number(digits[10]);
    return {
      valido: ok,
      tipo: 'Cédula',
      mensaje: ok ? 'Cédula válida' : 'Dígito verificador de Cédula incorrecto',
    };
  }

  return {
    valido: false,
    tipo: 'Inválido',
    mensaje: 'Debe tener 9 dígitos (RNC) u 11 dígitos (Cédula)',
  };
}

export interface InfoContribuyenteRnc {
  rnc: string;
  nombreCompleto: string;
  nombreComercial?: string;
  estado?: string;
  categoria?: string;
  facturadorElectronico?: boolean;
  actividadCompleta?: string;
  administracionLocal?: string;
}

export function buscarEnPadron(raw: string): string | null {
  const digits = limpiarDigitos(raw);
  return PADRON_MUESTRA[digits] ?? null;
}

/**
 * Consulta en línea los datos públicos del RNC/Cédula (vía proxy /api/rnc)
 * con respaldo al padrón de muestra local si no hay conexión.
 */
export async function consultarRncEnLinea(
  raw: string
): Promise<InfoContribuyenteRnc | null> {
  const digits = limpiarDigitos(raw);
  if (digits.length !== 9 && digits.length !== 11) return null;

  try {
    const resp = await fetch(`/api/rnc/${digits}`);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.nombreCompleto) {
        return {
          rnc: data.rnc ?? digits,
          nombreCompleto: data.nombreCompleto,
          nombreComercial: data.nombreComercial,
          estado: data.estado,
          categoria: data.categoria,
          facturadorElectronico: Boolean(data.facturadorElectronico),
          actividadCompleta: data.actividadCompleta || data.actividad,
          administracionLocal: data.administracionLocal,
        };
      }
    }
  } catch {
    // Fallback al padrón local si falla la red
  }

  const local = PADRON_MUESTRA[digits];
  if (local) {
    return { rnc: digits, nombreCompleto: local, estado: 'ACTIVO' };
  }
  return null;
}

export function formatearMoneda(monto: number): string {
  return new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    minimumFractionDigits: 2,
  }).format(monto);
}

/**
 * Genera el contenido oficial .TXT del Formato 606 (Compras de Bienes y Servicios).
 */
export function generarTxt606(
  rncEmisor: string,
  periodo: string,
  compras: RegistroCompra[]
): string {
  const rnc = limpiarDigitos(rncEmisor);
  const encabezado = `606|${rnc}|${periodo}|${compras.length}`;
  if (compras.length === 0) return encabezado;

  const filas = compras.map((c) => {
    const rncProv = limpiarDigitos(c.rncProveedor);
    const tipoId = rncProv.length === 9 ? '1' : '2';
    const fechaCompacta = c.fecha.replace(/-/g, '');
    const itbis = c.itbis.toFixed(2);
    const monto = c.montoNeto.toFixed(2);
    // Estructura simplificada compatible con columnas principales del 606
    return `${rncProv}|${tipoId}|${c.tipoGasto}|${c.ncf}||${fechaCompacta}|${fechaCompacta}|0.00|${monto}|${monto}|${itbis}|0.00|0.00|0.00|${itbis}|0.00|0.00|0.00|0.00|0.00|0.00|0.00|01`;
  });

  return [encabezado, ...filas].join('\n');
}

/**
 * Genera el contenido oficial .TXT del Formato 607 (Ventas de Bienes y Servicios).
 */
export function esComprobanteElectronico(ncf: string): boolean {
  return /^E\d{2}/i.test((ncf || '').trim());
}

export function esNotaCredito(ncf: string): boolean {
  const clean = (ncf || '').trim().toUpperCase();
  return clean.startsWith('E34') || clean.startsWith('B04');
}

export function esGubernamental(ncf: string): boolean {
  const clean = (ncf || '').trim().toUpperCase();
  return clean.startsWith('E45') || clean.startsWith('B15');
}

/**
 * Limpia el dígito verificador (-4) de la Autorización de Pago DGII para evitar 0 en bancos.
 */
export function limpiarAutorizacionBanco(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const antesGuion = trimmed.split('-')[0];
  return antesGuion.replace(/\D/g, '');
}

/**
 * Calcula días restantes para fecha límite (día 15 para 606/607 y día 20 para IT-1/IR-17).
 */
export function calcularVencimientoPeriodo(periodo: string): {
  fecha15: string;
  fecha20: string;
  diasPara20: number;
} {
  const anio = Number((periodo || '202611').slice(0, 4)) || 2026;
  const mes = Number((periodo || '202611').slice(4, 6)) || 11;
  const mesSig = mes === 12 ? 1 : mes + 1;
  const anioSig = mes === 12 ? anio + 1 : anio;
  const pad = (n: number) => String(n).padStart(2, '0');
  const fecha15 = `15/${pad(mesSig)}/${anioSig}`;
  const fecha20 = `20/${pad(mesSig)}/${anioSig}`;
  const hoy = new Date();
  const limite = new Date(anioSig, mesSig - 1, 20);
  const diff = Math.ceil((limite.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
  return { fecha15, fecha20, diasPara20: diff };
}

export function calcularIr1Anual(
  ingresosAnuales: number,
  gastosDeducibles: number,
  isrRetenidoTerceros: number
): {
  rentaNetaImponible: number;
  impuestoDeterminado: number;
  creditoRetenciones: number;
  saldoAPagar: number;
  saldoAFavor: number;
} {
  const rentaNetaImponible = Math.max(0, ingresosAnuales - gastosDeducibles);
  let imp = 0;
  if (rentaNetaImponible > 867123) {
    imp = 79776 + (rentaNetaImponible - 867123) * 0.25;
  } else if (rentaNetaImponible > 624329) {
    imp = 31216 + (rentaNetaImponible - 624329) * 0.2;
  } else if (rentaNetaImponible > 416220) {
    imp = (rentaNetaImponible - 416220) * 0.15;
  }
  const impuestoDeterminado = Number(imp.toFixed(2));
  const diff = impuestoDeterminado - isrRetenidoTerceros;
  return {
    rentaNetaImponible: Number(rentaNetaImponible.toFixed(2)),
    impuestoDeterminado,
    creditoRetenciones: Number(isrRetenidoTerceros.toFixed(2)),
    saldoAPagar: diff > 0 ? Number(diff.toFixed(2)) : 0,
    saldoAFavor: diff < 0 ? Number(Math.abs(diff).toFixed(2)) : 0,
  };
}

export function calcularIr17Mensual(
  alquileresPersonasFisicas: number,
  honorariosServicios: number,
  premiosOTros: number
): number {
  return Number(
    (
      alquileresPersonasFisicas * 0.1 +
      honorariosServicios * 0.1 +
      premiosOTros * 0.25
    ).toFixed(2)
  );
}

export function calcularRstAnual(
  ingresosBrutos: number,
  modalidad: 'servicios' | 'comercio'
): number {
  // Estimación referencial RST por ingresos
  const tasaEfectiva = modalidad === 'servicios' ? 0.07 : 0.025;
  return Number((Math.max(0, ingresosBrutos) * tasaEfectiva).toFixed(2));
}

/**
 * Describe en español simple qué tipo de comprobante fiscal es un NCF o e-CF.
 */
export function describirTipoNcf(ncf: string): string {
  const c = (ncf || '').trim().toUpperCase().slice(0, 3);
  const mapa: Record<string, string> = {
    E31: 'Crédito Fiscal Electrónico (e-CF)',
    E32: 'Consumo Electrónico (e-CF)',
    E33: 'Nota de Débito Electrónica',
    E34: 'Nota de Crédito Electrónica (resta)',
    E41: 'Compras Electrónico',
    E43: 'Gastos Menores Electrónico',
    E44: 'Regímenes Especiales Electrónico',
    E45: 'Gubernamental Electrónico',
    E46: 'Exportaciones Electrónico',
    E47: 'Pagos al Exterior Electrónico',
    B01: 'Crédito Fiscal Tradicional',
    B02: 'Consumo Tradicional',
    B04: 'Nota de Crédito Tradicional (resta)',
  };
  return mapa[c] ?? 'Comprobante Fiscal';
}

/**
 * Calcula recargos e interés indemnizatorio DGII por pago fuera de fecha (10% primer mes + 4% meses adic. + 1.10% mensual).
 */
export function calcularMoraDgii(
  impuestoBase: number,
  mesesAtraso: number
): {
  recargo: number;
  interes: number;
  totalConMora: number;
} {
  if (impuestoBase <= 0 || mesesAtraso <= 0) {
    return { recargo: 0, interes: 0, totalConMora: impuestoBase };
  }
  const pctRecargo = 0.1 + Math.max(0, mesesAtraso - 1) * 0.04;
  const pctInteres = mesesAtraso * 0.011;
  const recargo = Number((impuestoBase * pctRecargo).toFixed(2));
  const interes = Number((impuestoBase * pctInteres).toFixed(2));
  return {
    recargo,
    interes,
    totalConMora: Number((impuestoBase + recargo + interes).toFixed(2)),
  };
}

export function esFacturaConsumoMenor250k(v: RegistroVenta): boolean {
  const ncf = (v.ncf || '').trim().toUpperCase();
  const esConsumo = ncf.startsWith('B02') || ncf.startsWith('E32');
  return esConsumo && v.montoNeto + v.itbis < 250000;
}

export function generarTxt607(
  rncEmisor: string,
  periodo: string,
  ventas: RegistroVenta[]
): string {
  const rnc = limpiarDigitos(rncEmisor);
  const ventasDetalladas = ventas.filter(
    (v) => !esComprobanteElectronico(v.ncf) && !esFacturaConsumoMenor250k(v)
  );
  const encabezado = `607|${rnc}|${periodo}|${ventasDetalladas.length}`;
  if (ventasDetalladas.length === 0) return encabezado;

  const filas = ventasDetalladas.map((v) => {
    const rncCli = limpiarDigitos(v.rncCliente);
    const tipoId = rncCli.length === 9 ? '1' : rncCli.length === 11 ? '2' : '3';
    const fechaCompacta = v.fecha.replace(/-/g, '');
    const tieneRetencion = (v.itbisRetenido || 0) > 0 || (v.isrRetenido || 0) > 0;
    const fechaRetencion = tieneRetencion ? fechaCompacta : '';
    const itbis = v.itbis.toFixed(2);
    const itbisRet = (v.itbisRetenido || 0).toFixed(2);
    const isrRet = (v.isrRetenido || 0).toFixed(2);
    const monto = v.montoNeto.toFixed(2);
    const totalCobrado = (v.montoNeto + v.itbis).toFixed(2);
    const pago = v.formaPago ?? 'transferencia';
    const efectivo = pago === 'efectivo' ? totalCobrado : '0.00';
    const transferencia = pago === 'transferencia' ? totalCobrado : '0.00';
    const tarjeta = pago === 'tarjeta' ? totalCobrado : '0.00';
    const credito = pago === 'credito' ? totalCobrado : '0.00';

    // 23 campos oficiales del Formato 607 (Norma General 07-2018)
    // Col 11 (ITBIS Percibido) y Col 13 (ISR Percibido) deben ir vacías si no aplican
    return [
      rncCli,
      tipoId,
      v.ncf,
      '',
      '01',
      fechaCompacta,
      fechaRetencion,
      monto,
      itbis,
      itbisRet,
      '',
      isrRet,
      '',
      '0.00',
      '0.00',
      '0.00',
      efectivo,
      transferencia,
      tarjeta,
      credito,
      '0.00',
      '0.00',
      '0.00',
    ].join('|');
  });

  return [encabezado, ...filas].join('\n');
}

function generarCodigoAleatorio(longitud: number): string {
  let res = '';
  for (let i = 0; i < longitud; i++) {
    res += Math.floor(Math.random() * 10).toString();
  }
  return res;
}

/**
 * Calcula el IT-1 y genera los formatos + acuse / autorización de pago.
 */
export function procesarDeclaracionMensual(
  perfil: PerfilContribuyente,
  periodo: string,
  periodoLabel: string,
  ventas: RegistroVenta[],
  compras: RegistroCompra[]
): ResultadoDeclaracion {
  const esEnCero = ventas.length === 0 && compras.length === 0;

  const signoVenta = (v: RegistroVenta) => (esNotaCredito(v.ncf) ? -1 : 1);
  const totalVentasNetas = ventas.reduce(
    (acc, v) => acc + v.montoNeto * signoVenta(v),
    0
  );
  const itbisCobrado = ventas.reduce(
    (acc, v) => acc + v.itbis * signoVenta(v),
    0
  );
  const totalItbisRetenidoTerceros = ventas.reduce(
    (acc, v) => acc + (v.itbisRetenido || 0),
    0
  );
  const totalIsrRetenidoTerceros = ventas.reduce(
    (acc, v) => acc + (v.isrRetenido || 0),
    0
  );
  const ingresosSinRetencionIsr = ventas
    .filter((v) => !v.isrRetenido || v.isrRetenido === 0)
    .reduce((acc, v) => acc + v.montoNeto, 0);
  const isrAsumidoEstimado = Number(
    ventas
      .filter((v) => !v.isrRetenido || v.isrRetenido === 0)
      .reduce(
        (acc, v) =>
          acc +
          (v.isrAsumido !== undefined ? v.isrAsumido : v.montoNeto * 0.15),
        0
      )
      .toFixed(2)
  );
  const totalComprasNetas = compras.reduce((acc, c) => acc + c.montoNeto, 0);
  const itbisPagadoCompras = compras.reduce((acc, c) => acc + c.itbis, 0);

  const diferenciaBruta =
    itbisCobrado - itbisPagadoCompras - totalItbisRetenidoTerceros;
  const saldoAplicado =
    diferenciaBruta > 0
      ? Math.min(diferenciaBruta, perfil.saldoAFavorAnterior)
      : 0;

  const neto = diferenciaBruta - saldoAplicado;
  const itbisAPagar = neto > 0 ? Number(neto.toFixed(2)) : 0;
  const nuevoSaldoAFavor =
    neto < 0
      ? Number((perfil.saldoAFavorAnterior + Math.abs(diferenciaBruta)).toFixed(2))
      : Number((perfil.saldoAFavorAnterior - saldoAplicado).toFixed(2));

  const txt606 = generarTxt606(perfil.rncOCedula, periodo, compras);
  const txt607 = generarTxt607(perfil.rncOCedula, periodo, ventas);
  const ventasConsumoMenores = ventas.filter(
    (v) => !esComprobanteElectronico(v.ncf) && esFacturaConsumoMenor250k(v)
  );
  const ventasDetalladasCount = ventas.filter(
    (v) => !esComprobanteElectronico(v.ncf) && !esFacturaConsumoMenor250k(v)
  ).length;

  let resumenConsumo607: ResumenConsumo607 | undefined;
  if (ventasConsumoMenores.length > 0) {
    resumenConsumo607 = ventasConsumoMenores.reduce<ResumenConsumo607>(
      (acc, v) => {
        const total = v.montoNeto + v.itbis;
        const pago = v.formaPago ?? 'transferencia';
        return {
          cantidadNcf: acc.cantidadNcf + 1,
          totalMontoFacturado: Number(
            (acc.totalMontoFacturado + v.montoNeto).toFixed(2)
          ),
          totalItbisFacturado: Number(
            (acc.totalItbisFacturado + v.itbis).toFixed(2)
          ),
          efectivo:
            pago === 'efectivo'
              ? Number((acc.efectivo + total).toFixed(2))
              : acc.efectivo,
          transferencia:
            pago === 'transferencia'
              ? Number((acc.transferencia + total).toFixed(2))
              : acc.transferencia,
          tarjeta:
            pago === 'tarjeta'
              ? Number((acc.tarjeta + total).toFixed(2))
              : acc.tarjeta,
          credito:
            pago === 'credito'
              ? Number((acc.credito + total).toFixed(2))
              : acc.credito,
        };
      },
      {
        cantidadNcf: 0,
        totalMontoFacturado: 0,
        totalItbisFacturado: 0,
        efectivo: 0,
        transferencia: 0,
        tarjeta: 0,
        credito: 0,
      }
    );
  }

  // Calcular fecha límite (día 20 del mes siguiente al período)
  const anio = Number(periodo.slice(0, 4));
  const mes = Number(periodo.slice(4, 6));
  const mesSig = mes === 12 ? 1 : mes + 1;
  const anioSig = mes === 12 ? anio + 1 : anio;
  const fechaLimite = `20/${String(mesSig).padStart(2, '0')}/${anioSig}`;

  return {
    periodo,
    periodoLabel,
    esEnCero,
    totalVentasNetas,
    itbisCobrado,
    totalItbisRetenidoTerceros,
    totalIsrRetenidoTerceros,
    ingresosSinRetencionIsr,
    isrAsumidoEstimado,
    totalComprasNetas,
    itbisPagadoCompras,
    saldoAFavorAplicado: saldoAplicado,
    itbisAPagar,
    nuevoSaldoAFavor,
    txt606,
    txt607,
    ventasDetalladasCount,
    resumenConsumo607,
    numeroAcuse: `BORRADOR-${periodo}-${generarCodigoAleatorio(4)}`,
    autorizacionPago:
      itbisAPagar > 0
        ? {
            fechaLimite,
            montoTotal: itbisAPagar,
            impuesto: 'IT-1 (ITBIS Mensual)',
          }
        : undefined,
    fechaPresentacion: new Date().toLocaleString('es-DO'),
  };
}
