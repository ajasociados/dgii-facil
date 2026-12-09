import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import {
  buscarEnPadron,
  consultarRncEnLinea,
  validarRncOCedula,
} from './dgiiEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface DatosExtraidosFactura {
  rnc: string;
  nombre?: string;
  ncf: string;
  fecha?: string; // YYYY-MM-DD
  montoNeto: string;
  aplicaItbis: boolean;
  tipoGasto?: string;
  esCertificacionRetencion?: boolean;
  porcentajeRetencionItbis?: 0 | 30 | 100;
  porcentajeRetencionIsr?: 0 | 2 | 10 | 15;
  origen: 'xml_ecf' | 'pdf_texto' | 'pdf_imagen' | 'ocr_local';
  textoDetectado?: string;
}

const MESES_ES: Record<string, string> = {
  enero: '01',
  febrero: '02',
  marzo: '03',
  abril: '04',
  mayo: '05',
  junio: '06',
  julio: '07',
  agosto: '08',
  septiembre: '09',
  setiembre: '09',
  octubre: '10',
  noviembre: '11',
  diciembre: '12',
};

function normalizarFechaTexto(texto: string): string | undefined {
  // 1. DD/MM/YYYY o DD-MM-YYYY (ej. 30/11/2026 o 16-11-2026)
  const dmy = texto.match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2})\b/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }

  // 2. YYYY-MM-DD
  const ymd = texto.match(/\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }

  // 3. "16 de Noviembre del 2026"
  const textoMes = texto.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(20\d{2})\b/i
  );
  if (textoMes) {
    const mesNum = MESES_ES[textoMes[2].toLowerCase()];
    if (mesNum) {
      return `${textoMes[3]}-${mesNum}-${textoMes[1].padStart(2, '0')}`;
    }
  }

  return undefined;
}

/**
 * Parsea un archivo XML de Factura Electrónica (e-CF) de la DGII.
 */
export function parsearXmlEcf(
  xmlText: string,
  destino: 'venta' | 'compra'
): DatosExtraidosFactura | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) return null;

    const getTag = (tag: string) =>
      doc.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';

    const rnc =
      destino === 'venta'
        ? getTag('RNCComprador') || getTag('RNCEmisor')
        : getTag('RNCEmisor') || getTag('RNCComprador');
    const ncf = getTag('eNCF') || getTag('NCF');
    const fechaRaw = getTag('FechaEmision');
    const fecha = fechaRaw ? normalizarFechaTexto(fechaRaw) : undefined;
    const montoGravado =
      parseFloat(getTag('MontoGravadoTotal')) ||
      parseFloat(getTag('MontoGravadoI1')) ||
      parseFloat(getTag('MontoTotal')) ||
      0;
    const itbis =
      parseFloat(getTag('TotalITBIS')) ||
      parseFloat(getTag('TotalITBIS1')) ||
      0;

    if (!rnc && !ncf && montoGravado <= 0) return null;

    return {
      rnc,
      nombre: buscarEnPadron(rnc) ?? undefined,
      ncf: ncf || 'E310000000001',
      fecha,
      montoNeto: montoGravado > 0 ? montoGravado.toFixed(2) : '',
      aplicaItbis: itbis > 0,
      tipoGasto: '02',
      origen: 'xml_ecf',
    };
  } catch {
    return null;
  }
}

async function extraerTextoDePdf(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const paginas: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    paginas.push(strings.join(' '));
  }

  return paginas.join('\n').trim();
}

function parsearNumeroMoneda(raw?: string): number {
  if (!raw) return 0;
  // Normaliza formatos como "50,000.00" o "50000.00"
  const limpio = raw.replace(/[^\d.,]/g, '').replace(/,/g, '');
  const val = parseFloat(limpio);
  return Number.isFinite(val) ? val : 0;
}

async function extraerCamposDeTextoPdf(
  texto: string,
  destino: 'venta' | 'compra',
  rncPropio?: string
): Promise<DatosExtraidosFactura> {
  const propioDigits = rncPropio ? rncPropio.replace(/\D/g, '') : '';

  // 0. Si el PDF contiene una URL de verificación e-CF de la DGII (QR), extraer parámetros exactos
  const urlEcfMatch = texto.match(/https?:\/\/[^\s]*dgii\.gov\.do[^\s]*/i);
  if (urlEcfMatch) {
    try {
      const url = new URL(urlEcfMatch[0]);
      const p = url.searchParams;
      const rncEmisor = p.get('RncEmisor') || '';
      const rncComprador = p.get('RncComprador') || '';
      const encf = p.get('ENCF') || p.get('eNCF') || '';
      const montoTotal = parseFloat(p.get('MontoTotal') || '0');
      const rncElegido =
        destino === 'venta'
          ? rncComprador || rncEmisor
          : rncEmisor || rncComprador;
      if (rncElegido || encf || montoTotal > 0) {
        const info = rncElegido ? await consultarRncEnLinea(rncElegido) : null;
        return {
          rnc: rncElegido,
          nombre:
            info?.nombreCompleto ||
            (rncElegido ? buscarEnPadron(rncElegido) ?? undefined : undefined),
          ncf: encf.toUpperCase(),
          montoNeto: montoTotal > 0 ? (montoTotal / 1.18).toFixed(2) : '',
          aplicaItbis: true,
          tipoGasto: '02',
          origen: 'pdf_texto',
          textoDetectado: texto.slice(0, 200),
        };
      }
    } catch {
      // Continuar con extracción estándar
    }
  }

  // 1. Buscar NCF (Serie B de 11 chars o Serie E de 13 chars, incluso con espacios/guiones)
  const ncfMatch = texto.match(/\b([BE])\s*-?\s*(\d{2})\s*-?\s*(\d{8,10})\b/i);
  const ncf = ncfMatch
    ? `${ncfMatch[1]}${ncfMatch[2]}${ncfMatch[3]}`.toUpperCase()
    : '';

  // 2. Buscar RNCs/Cédulas válidos en el texto (con o sin guiones), preservando orden de aparición
  const extraerRncsDeBloque = (bloque: string) => {
    const etiquetados = [
      ...bloque.matchAll(/(?:R\.?N\.?C\.?|C[EÉ]DULA)[^\d]{0,12}([\d-]{9,14})/gi),
    ].map((m) => m[1].replace(/\D/g, ''));

    const conGuion = [
      ...bloque.matchAll(/\b(\d{1,3}-\d{2,7}-\d{1,5}(?:-\d)?)\b/g),
    ].map((m) => m[1].replace(/\D/g, ''));

    const planos = [...bloque.matchAll(/\b(\d{9}|\d{11})\b/g)].map(
      (m) => m[1]
    );

    return [...new Set([...etiquetados, ...conGuion, ...planos])].filter(
      (d) =>
        (d.length === 9 || d.length === 11) &&
        !d.startsWith('809') &&
        !d.startsWith('829') &&
        !d.startsWith('849') &&
        d !== propioDigits &&
        validarRncOCedula(d).valido
    );
  };

  const esCertificacion =
    /certificamos\s+que\s+hemos\s+retenido|ret\.?\s*itbis|ret\.?\s*isr/i.test(
      texto
    );

  let rnc = '';
  if (esCertificacion) {
    // En una certificación de retención, quien retiene (el cliente) está arriba primero
    const todos = extraerRncsDeBloque(texto);
    rnc = todos[0] ?? '';
  } else if (destino === 'venta') {
    // En una venta, el cliente suele aparecer después de COMPRADOR / CLIENTE
    const idxComprador = texto.search(/(?:COMPRADOR|CLIENTE|FACTURADO\s+A)/i);
    const rncsComprador =
      idxComprador >= 0
        ? extraerRncsDeBloque(texto.slice(idxComprador))
        : [];
    const todos = extraerRncsDeBloque(texto);
    rnc = rncsComprador[0] ?? (todos.length > 1 ? todos[1] : todos[0]) ?? '';
  } else {
    // En una compra/gasto, el proveedor es el emisor (el primero arriba)
    const todos = extraerRncsDeBloque(texto);
    rnc = todos[0] ?? '';
  }

  let nombre: string | undefined = rnc
    ? buscarEnPadron(rnc) ?? undefined
    : undefined;
  if (rnc && !nombre) {
    const info = await consultarRncEnLinea(rnc);
    nombre = info?.nombreCompleto;
  }

  // 3. Buscar montos: primero si es Certificación de Retención en tabla (Totales 34,000.00 6,120.00 6,120.00 3,400.00)
  let montoNeto = '';
  let aplicaItbis = true;
  let porcentajeRetencionItbis: 0 | 30 | 100 | undefined;
  let porcentajeRetencionIsr: 0 | 2 | 10 | 15 | undefined;

  if (esCertificacion) {
    const totalesMatch = texto.match(
      /Totales\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})(?:\s+([\d,]+\.\d{2}))?(?:\s+([\d,]+\.\d{2}))?/i
    );
    const filaNcfMatch = ncf
      ? texto.match(
          new RegExp(
            `${ncf}[^\\d]{0,30}(?:\\d+\\s+)?([\\d,]+\\.\\d{2})\\s+([\\d,]+\\.\\d{2})(?:\\s+([\\d,]+\\.\\d{2}))?(?:\\s+([\\d,]+\\.\\d{2}))?`,
            'i'
          )
        )
      : null;

    const m = totalesMatch || filaNcfMatch;
    if (m) {
      const importe = parsearNumeroMoneda(m[1]);
      const itbisFact = parsearNumeroMoneda(m[2]);
      const retItbisVal = parsearNumeroMoneda(m[3]);
      const retIsrVal = parsearNumeroMoneda(m[4]);

      if (importe > 0) montoNeto = importe.toFixed(2);
      aplicaItbis = itbisFact > 0;

      if (itbisFact > 0 && retItbisVal > 0) {
        const ratioItbis = Math.round((retItbisVal / itbisFact) * 100);
        porcentajeRetencionItbis =
          ratioItbis >= 90 ? 100 : ratioItbis >= 20 ? 30 : 0;
      }
      if (importe > 0 && retIsrVal > 0) {
        const ratioIsr = Math.round((retIsrVal / importe) * 100);
        porcentajeRetencionIsr =
          ratioIsr >= 13 ? 15 : ratioIsr >= 8 ? 10 : ratioIsr >= 1 ? 2 : 0;
      }
    }

    // Respaldo: leer porcentajes explícitos como "Ret ITBIS (100%)" y "Ret ISR (10%)"
    if (porcentajeRetencionItbis === undefined) {
      const pctItbisMatch = texto.match(/Ret\.?\s*ITBIS\s*\((\d{1,3})%\)/i);
      if (pctItbisMatch) {
        const p = Number(pctItbisMatch[1]);
        porcentajeRetencionItbis = p >= 90 ? 100 : p >= 20 ? 30 : 0;
      }
    }
    if (porcentajeRetencionIsr === undefined) {
      const pctIsrMatch = texto.match(/Ret\.?\s*ISR\s*\((\d{1,2})%\)/i);
      if (pctIsrMatch) {
        const p = Number(pctIsrMatch[1]);
        porcentajeRetencionIsr =
          p >= 13 ? 15 : p >= 8 ? 10 : p >= 1 ? 2 : 0;
      }
    }
  }

  // 4. Búsqueda estándar de montos (Subtotal, ITBIS, Total)
  if (!montoNeto) {
    const subtotalMatch = texto.match(
      /(?:SUB\s*-?\s*TOTAL|MONTO\s+GRAVADO|BASE\s+IMPONIBLE|VALOR\s+NETO)(?:\s+(?:GRAVADO|EXENTO))?(?:\s+\d{1,2}%)?[^\d\n]{0,20}(?:RD\$|\$)?\s*([\d,]+\.\d{2})/i
    );
    const itbisMatch = texto.match(
      /(?:ITBIS)(?:\s*\d{1,2}%)?[^\d\n]{0,20}(?:RD\$|\$)?\s*([\d,]+\.\d{2})/i
    );
    const totalMatch = texto.match(
      /(?:TOTAL\s+A\s+PAGAR|TOTAL\s+GENERAL|TOTAL\s+FACTURA|\bTOTAL\b)[^\d\n]{0,20}(?:RD\$|\$)?\s*([\d,]+\.\d{2})/i
    );

    const subtotal = parsearNumeroMoneda(subtotalMatch?.[1]);
    const itbis = parsearNumeroMoneda(itbisMatch?.[1]);
    const total = parsearNumeroMoneda(totalMatch?.[1]);

    if (subtotal > 0) {
      montoNeto = subtotal.toFixed(2);
    } else if (total > 0 && itbis > 0 && total > itbis) {
      montoNeto = (total - itbis).toFixed(2);
    } else if (total > 0) {
      montoNeto = total.toFixed(2);
    }
    aplicaItbis = itbis > 0 || subtotal > 0;
  }

  const fecha = normalizarFechaTexto(texto);

  return {
    rnc,
    nombre,
    ncf,
    fecha,
    montoNeto,
    aplicaItbis,
    tipoGasto: '02',
    esCertificacionRetencion: esCertificacion,
    porcentajeRetencionItbis,
    porcentajeRetencionIsr,
    origen: 'pdf_texto',
    textoDetectado: texto.slice(0, 200),
  };
}

/**
 * Extrae datos combinando 1 o múltiples archivos de una misma factura/recibo
 * (ej. foto parte de arriba + foto parte de abajo de una tira larga, o PDF/XML).
 */
export async function extraerDatosDeArchivos(
  files: File[],
  destino: 'venta' | 'compra',
  rncPropio?: string
): Promise<DatosExtraidosFactura> {
  if (files.length === 1) {
    return extraerDatosDeArchivo(files[0], destino, rncPropio);
  }

  const textos: string[] = [];
  let tuvoPdfImagen = false;
  let tuvoImagen = false;

  for (const file of files) {
    const nombreArchivo = file.name.toLowerCase();
    if (nombreArchivo.endsWith('.xml')) {
      const parsed = parsearXmlEcf(await file.text(), destino);
      if (parsed) return parsed;
    } else if (nombreArchivo.endsWith('.pdf') || file.type === 'application/pdf') {
      try {
        const t = await extraerTextoDePdf(file);
        if (t.length > 10) textos.push(t);
        else tuvoPdfImagen = true;
      } catch {
        tuvoPdfImagen = true;
      }
    } else {
      tuvoImagen = true;
      try {
        const worker = await createWorker('spa');
        const {
          data: { text },
        } = await worker.recognize(file);
        await worker.terminate();
        if (text && text.trim().length > 5) {
          textos.push(text);
        }
      } catch {
        // continuar con el resto de fotos
      }
    }
  }

  const textoCombinado = textos.join('\n').trim();
  if (textoCombinado.length > 10) {
    const extraido = await extraerCamposDeTextoPdf(
      textoCombinado,
      destino,
      rncPropio
    );
    return {
      ...extraido,
      origen: tuvoImagen ? 'ocr_local' : 'pdf_texto',
    };
  }

  return {
    rnc: '',
    ncf: '',
    montoNeto: '',
    aplicaItbis: true,
    tipoGasto: '02',
    origen: tuvoPdfImagen && !tuvoImagen ? 'pdf_imagen' : 'ocr_local',
  };
}

/**
 * Extrae datos reales de XML e-CF, PDFs digitales y fotos/imágenes mediante
 * OCR 100% local en el dispositivo (Tesseract.js).
 */
export async function extraerDatosDeArchivo(
  file: File,
  destino: 'venta' | 'compra',
  rncPropio?: string
): Promise<DatosExtraidosFactura> {
  const nombreArchivo = file.name.toLowerCase();

  if (nombreArchivo.endsWith('.xml')) {
    const texto = await file.text();
    const parsed = parsearXmlEcf(texto, destino);
    if (parsed) return parsed;
  }

  if (nombreArchivo.endsWith('.pdf') || file.type === 'application/pdf') {
    try {
      const textoPdf = await extraerTextoDePdf(file);
      if (textoPdf.length > 15) {
        return await extraerCamposDeTextoPdf(textoPdf, destino, rncPropio);
      }
      return {
        rnc: '',
        ncf: '',
        montoNeto: '',
        aplicaItbis: true,
        tipoGasto: '02',
        origen: 'pdf_imagen',
      };
    } catch {
      return {
        rnc: '',
        ncf: '',
        montoNeto: '',
        aplicaItbis: true,
        tipoGasto: '02',
        origen: 'pdf_imagen',
      };
    }
  }

  // OCR 100% local para fotos e imágenes con Tesseract.js (español)
  try {
    const worker = await createWorker('spa');
    const {
      data: { text },
    } = await worker.recognize(file);
    await worker.terminate();

    if (text && text.trim().length > 10) {
      const extraido = await extraerCamposDeTextoPdf(text, destino, rncPropio);
      return {
        ...extraido,
        origen: 'ocr_local',
      };
    }
  } catch {
    // Si falla el OCR local, devuelve formulario limpio con el archivo adjunto
  }

  return {
    rnc: '',
    ncf: '',
    montoNeto: '',
    aplicaItbis: true,
    tipoGasto: '02',
    origen: 'ocr_local',
  };
}
