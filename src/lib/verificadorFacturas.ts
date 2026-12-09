import { RegistroCompra, RegistroVenta } from '../types/fiscal';
import {
  consultarRncEnLinea,
  limpiarDigitos,
  validarRncOCedula,
} from './dgiiEngine';

export type EstadoVerificacion = 'ok' | 'advertencia' | 'error';

export type TipoReparacionFactura =
  | 'ajustar_fecha'
  | 'quitar_itbis_consumo'
  | 'eliminar_duplicado'
  | 'limpiar_ncf';

export interface HallazgoFactura {
  id: string;
  tipo: 'venta' | 'compra';
  ncf: string;
  rnc: string;
  nombre: string;
  montoNeto: number;
  estado: EstadoVerificacion;
  mensajes: string[];
  reparaciones?: TipoReparacionFactura[];
}

const TIPOS_NCF_B = new Set([
  '01',
  '02',
  '03',
  '04',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
]);

const TIPOS_ECF_E = new Set([
  '31',
  '32',
  '33',
  '34',
  '41',
  '43',
  '44',
  '45',
  '46',
  '47',
]);

export function validarFormatoNcf(ncfRaw: string): {
  valido: boolean;
  esElectronico: boolean;
  mensaje: string;
} {
  const ncf = ncfRaw.trim().toUpperCase();
  if (/^B\d{10}$/.test(ncf)) {
    const tipo = ncf.slice(1, 3);
    if (TIPOS_NCF_B.has(tipo)) {
      return {
        valido: true,
        esElectronico: false,
        mensaje: `NCF Serie B${tipo} válido (11 caracteres)`,
      };
    }
    return {
      valido: false,
      esElectronico: false,
      mensaje: `Tipo de NCF B${tipo} no reconocido por la DGII`,
    };
  }

  if (/^E\d{12}$/.test(ncf)) {
    const tipo = ncf.slice(1, 3);
    if (TIPOS_ECF_E.has(tipo)) {
      return {
        valido: true,
        esElectronico: true,
        mensaje: `e-CF Serie E${tipo} válido (13 caracteres)`,
      };
    }
    return {
      valido: false,
      esElectronico: true,
      mensaje: `Tipo de e-CF E${tipo} no reconocido por la DGII`,
    };
  }

  return {
    valido: false,
    esElectronico: false,
    mensaje:
      'Formato NCF inválido (debe ser B + 10 dígitos, ej: B0100000015, o E + 12 dígitos)',
  };
}

/**
 * Verifica todas las facturas (ventas y compras) antes de generar el recibo:
 * - Formato oficial de NCF / e-CF
 * - Dígito verificador y estado en padrón DGII del RNC/Cédula
 * - Detección de duplicados (RNC + NCF)
 * - Coherencia de retenciones y certificaciones
 */
export async function verificarFacturasAntesDeRecibo(
  ventas: RegistroVenta[],
  compras: RegistroCompra[],
  periodo?: string
): Promise<HallazgoFactura[]> {
  const vistos = new Set<string>();
  const hallazgos: HallazgoFactura[] = [];
  const periodoPrefix =
    periodo && periodo.length === 6
      ? `${periodo.slice(0, 4)}-${periodo.slice(4, 6)}`
      : null;

  const procesar = async (
    item: {
      id: string;
      rnc: string;
      nombre: string;
      ncf: string;
      fecha: string;
      montoNeto: number;
      itbis?: number;
      isrRetenido?: number;
      tieneRetencionSinCert?: boolean;
    },
    tipo: 'venta' | 'compra'
  ) => {
    const mensajes: string[] = [];
    const reparaciones: TipoReparacionFactura[] = [];
    let estado: EstadoVerificacion = 'ok';

    const elevar = (nuevo: EstadoVerificacion) => {
      if (nuevo === 'error') estado = 'error';
      else if (nuevo === 'advertencia' && estado === 'ok') estado = 'advertencia';
    };

    // 0. Fecha dentro del período que se reporta
    if (periodoPrefix && item.fecha && !item.fecha.startsWith(periodoPrefix)) {
      elevar('error');
      reparaciones.push('ajustar_fecha');
      mensajes.push(
        `Fecha fuera del período (${item.fecha}): no pertenece al mes que estás declarando (${periodoPrefix}). La DGII la rechaza o requiere rectificativa de su mes original.`
      );
    }

    // 1. Formato NCF
    const ncfCheck = validarFormatoNcf(item.ncf);
    if (!ncfCheck.valido) {
      elevar('error');
      if (/[\s-]/.test(item.ncf)) reparaciones.push('limpiar_ncf');
      mensajes.push(ncfCheck.mensaje);
    }

    // 2. Duplicado RNC + NCF
    const clave = `${tipo}:${limpiarDigitos(item.rnc)}:${item.ncf.trim().toUpperCase()}`;
    if (vistos.has(clave)) {
      elevar('error');
      reparaciones.push('eliminar_duplicado');
      mensajes.push('Factura duplicada (mismo RNC y NCF en este período).');
    } else {
      vistos.add(clave);
    }

    // 2b. Consumo en compras no da crédito fiscal
    const ncfUpper = item.ncf.trim().toUpperCase();
    if (
      tipo === 'compra' &&
      (ncfUpper.startsWith('E32') || ncfUpper.startsWith('B02')) &&
      (item.itbis ?? 0) > 0
    ) {
      elevar('advertencia');
      reparaciones.push('quitar_itbis_consumo');
      mensajes.push(
        'Factura de Consumo (E32/B02) en compras no da crédito fiscal de ITBIS ante la DGII (solo E31/B01).'
      );
    }

    // 2c. Comprobante Gubernamental (E45 / B15)
    if (
      tipo === 'venta' &&
      (ncfUpper.startsWith('E45') || ncfUpper.startsWith('B15')) &&
      (item.isrRetenido ?? 0) === 0
    ) {
      elevar('advertencia');
      mensajes.push(
        'Comprobante Gubernamental (E45/B15): verifica si la institución estatal retuvo 5% de ISR y 100% de ITBIS.'
      );
    }

    // 3. Validación RNC/Cédula + estado en padrón
    const rncDigits = limpiarDigitos(item.rnc);
    const rncCheck = validarRncOCedula(rncDigits);
    if (!rncCheck.valido) {
      elevar('error');
      mensajes.push(`RNC/Cédula: ${rncCheck.mensaje}`);
    } else {
      const info = await consultarRncEnLinea(rncDigits);
      if (info?.estado && info.estado.toUpperCase() !== 'ACTIVO') {
        elevar('advertencia');
        mensajes.push(
          `El RNC figura con estado "${info.estado}" en la DGII (verifica antes de enviar el 606/607).`
        );
      }
    }

    // 4. Retención sin certificación adjunta
    if (item.tieneRetencionSinCert) {
      elevar('advertencia');
      mensajes.push(
        'Tiene retención aplicada pero aún no adjuntaste la Certificación de Retención.'
      );
    }

    if (mensajes.length === 0) {
      mensajes.push(
        ncfCheck.esElectronico
          ? 'e-CF y RNC verificados correctamente.'
          : 'NCF y RNC verificados correctamente.'
      );
    }

    hallazgos.push({
      id: item.id,
      tipo,
      ncf: item.ncf,
      rnc: item.rnc,
      nombre: item.nombre,
      montoNeto: item.montoNeto,
      estado,
      mensajes,
      reparaciones: reparaciones.length > 0 ? reparaciones : undefined,
    });
  };

  for (const v of ventas) {
    await procesar(
      {
        id: v.id,
        rnc: v.rncCliente,
        nombre: v.nombreCliente,
        ncf: v.ncf,
        fecha: v.fecha,
        montoNeto: v.montoNeto,
        itbis: v.itbis,
        isrRetenido: v.isrRetenido,
        tieneRetencionSinCert:
          (v.itbisRetenido > 0 || v.isrRetenido > 0) &&
          !v.certificacionRetencion,
      },
      'venta'
    );
  }

  for (const c of compras) {
    await procesar(
      {
        id: c.id,
        rnc: c.rncProveedor,
        nombre: c.nombreProveedor,
        ncf: c.ncf,
        fecha: c.fecha,
        montoNeto: c.montoNeto,
        itbis: c.itbis,
      },
      'compra'
    );
  }

  return hallazgos;
}
