import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Home,
  KeyRound,
  Landmark,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  ArchivoAdjunto,
  FormaPago607,
  HistorialMes,
  PerfilContribuyente,
  RegistroCompra,
  RegistroVenta,
  ResultadoDeclaracion,
} from './types/fiscal';
import {
  buscarEnPadron,
  calcularIr17Mensual,
  calcularIr1Anual,
  calcularMoraDgii,
  calcularRstAnual,
  calcularVencimientoPeriodo,
  consultarRncEnLinea,
  describirTipoNcf,
  esComprobanteElectronico,
  formatearMoneda,
  InfoContribuyenteRnc,
  limpiarAutorizacionBanco,
  limpiarDigitos,
  procesarDeclaracionMensual,
  validarRncOCedula,
} from './lib/dgiiEngine';
import { CapturaFactura } from './components/CapturaFactura';
import { ModalVerificacion } from './components/ModalVerificacion';
import { abrirBancoParaPagar, BANCOS_RD } from './lib/bancosRd';
import {
  cargarClientesDgii,
  cargarCredencialesOfv,
  ClienteGuardadoDgii,
  CredencialesOfv,
  guardarClientesDgii,
  guardarCredencialesOfv,
} from './lib/credencialesLocal';
import {
  HallazgoFactura,
  verificarFacturasAntesDeRecibo,
} from './lib/verificadorFacturas';

type Paso = 'perfil' | 'movimientos' | 'resultado';

const PERIODOS = [
  { value: '202703', label: 'Marzo 2027' },
  { value: '202702', label: 'Febrero 2027' },
  { value: '202701', label: 'Enero 2027' },
  { value: '202612', label: 'Diciembre 2026' },
  { value: '202611', label: 'Noviembre 2026' },
  { value: '202610', label: 'Octubre 2026' },
  { value: '202609', label: 'Septiembre 2026' },
  { value: '202608', label: 'Agosto 2026' },
  { value: '202607', label: 'Julio 2026' },
  { value: '202606', label: 'Junio 2026' },
  { value: '202605', label: 'Mayo 2026' },
  { value: '202604', label: 'Abril 2026' },
  { value: '202603', label: 'Marzo 2026' },
  { value: '202602', label: 'Febrero 2026' },
  { value: '202601', label: 'Enero 2026' },
];

const TIPOS_GASTO_606 = [
  { code: '02', label: '02 - Trabajos, Suministros y Servicios' },
  { code: '09', label: '09 - Compras / Costo de Venta' },
  { code: '03', label: '03 - Arrendamientos' },
  { code: '01', label: '01 - Gastos de Personal' },
  { code: '04', label: '04 - Gastos de Activos Fijos' },
  { code: '05', label: '05 - Gastos de Representación' },
];

const STORAGE_PERFIL = 'dgii_facil_perfil_v1';
const STORAGE_HISTORIAL = 'dgii_facil_historial_v1';
const STORAGE_BORRADOR = 'dgii_facil_borrador_v1';

interface BorradorSesion {
  paso: Paso;
  periodo: string;
  ventas: RegistroVenta[];
  compras: RegistroCompra[];
  resultado: ResultadoDeclaracion | null;
  vistaDivididaDgii: boolean;
  pasoCintaDgii: number;
  pasosCintaHechos?: Record<number, boolean>;
}

function cargarBorrador(): Partial<BorradorSesion> {
  try {
    const raw = localStorage.getItem(STORAGE_BORRADOR);
    if (raw) return JSON.parse(raw) as Partial<BorradorSesion>;
  } catch {
    // ignore
  }
  return {};
}

function descargarArchivoTxt(nombre: string, contenido: string) {
  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [borradorInicial] = useState<Partial<BorradorSesion>>(() =>
    cargarBorrador()
  );
  const [paso, setPaso] = useState<Paso>(borradorInicial.paso ?? 'perfil');
  const [periodo, setPeriodo] = useState(borradorInicial.periodo ?? '202611');
  const periodoLabel =
    PERIODOS.find((p) => p.value === periodo)?.label ?? periodo;

  const [perfil, setPerfil] = useState<PerfilContribuyente>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PERFIL);
      if (saved) return JSON.parse(saved) as PerfilContribuyente;
    } catch {
      // ignore
    }
    return {
      rncOCedula: '',
      nombreORazonSocial: '',
      tipo: 'persona_fisica',
      regimen: 'ordinario',
      saldoAFavorAnterior: 0,
      modoIntegracion: 'simulador_ofv',
    };
  });

  const [historial, setHistorial] = useState<HistorialMes[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_HISTORIAL);
      if (saved) return JSON.parse(saved) as HistorialMes[];
    } catch {
      // ignore
    }
    return [];
  });

  const [ventas, setVentas] = useState<RegistroVenta[]>(
    () => borradorInicial.ventas ?? []
  );
  const [compras, setCompras] = useState<RegistroCompra[]>(
    () => borradorInicial.compras ?? []
  );
  const [resultado, setResultado] = useState<ResultadoDeclaracion | null>(
    () => borradorInicial.resultado ?? null
  );
  const [vistaDivididaDgii, setVistaDivididaDgii] = useState(
    () => borradorInicial.vistaDivididaDgii ?? false
  );
  const [pasoCintaDgii, setPasoCintaDgii] = useState(
    () => borradorInicial.pasoCintaDgii ?? 0
  );
  const [pasosCintaHechos, setPasosCintaHechos] = useState<
    Record<number, boolean>
  >(() => borradorInicial.pasosCintaHechos ?? {});

  const [credencialesOfv, setCredencialesOfv] = useState<CredencialesOfv>(() =>
    cargarCredencialesOfv()
  );
  const [mostrarClavePanel, setMostrarClavePanel] = useState(false);
  const [mostrarClaveOfv, setMostrarClaveOfv] = useState(false);
  const [ir1Ingresos, setIr1Ingresos] = useState('');
  const [ir1Gastos, setIr1Gastos] = useState('');
  const [ir1Retenido, setIr1Retenido] = useState('');
  const [ir17Alquiler, setIr17Alquiler] = useState('');
  const [ir17Honorarios, setIr17Honorarios] = useState('');
  const [rstIngresos, setRstIngresos] = useState('');
  const [clientesGuardados, setClientesGuardados] = useState<
    ClienteGuardadoDgii[]
  >(() => cargarClientesDgii());
  const [clienteActivoId, setClienteActivoId] = useState<string | null>(null);

  const [buscandoRnc, setBuscandoRnc] = useState(false);
  const [infoDgii, setInfoDgii] = useState<InfoContribuyenteRnc | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [modalVerificacionAbierto, setModalVerificacionAbierto] =
    useState(false);
  const [verificandoFacturas, setVerificandoFacturas] = useState(false);
  const [hallazgosFacturas, setHallazgosFacturas] = useState<HallazgoFactura[]>(
    []
  );
  const [rutasCarpetas, setRutasCarpetas] = useState<{
    carpetaCompra: string;
    carpetaVenta: string;
  } | null>(null);

  const webviewRef = useRef<HTMLElement | null>(null);
  const esAppNativa =
    typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

  // Persistencia automática
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PERFIL, JSON.stringify(perfil));
    } catch {
      // ignore
    }
  }, [perfil]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORIAL, JSON.stringify(historial));
    } catch {
      // ignore
    }
  }, [historial]);

  useEffect(() => {
    guardarCredencialesOfv(credencialesOfv);
  }, [credencialesOfv]);

  useEffect(() => {
    guardarClientesDgii(clientesGuardados);
  }, [clientesGuardados]);

  useEffect(() => {
    try {
      const limpiarAdjunto = (a?: ArchivoAdjunto) =>
        a ? { nombre: a.nombre, tipo: a.tipo } : undefined;
      const borrador: BorradorSesion = {
        paso,
        periodo,
        ventas: ventas.map((v) => ({
          ...v,
          adjunto: limpiarAdjunto(v.adjunto),
          certificacionRetencion: limpiarAdjunto(v.certificacionRetencion),
        })),
        compras: compras.map((c) => ({
          ...c,
          adjunto: limpiarAdjunto(c.adjunto),
        })),
        resultado,
        vistaDivididaDgii,
        pasoCintaDgii,
        pasosCintaHechos,
      };
      localStorage.setItem(STORAGE_BORRADOR, JSON.stringify(borrador));
    } catch {
      // ignore
    }
  }, [
    paso,
    periodo,
    ventas,
    compras,
    resultado,
    vistaDivididaDgii,
    pasoCintaDgii,
    pasosCintaHechos,
  ]);

  // Sincroniza el cintillo cuando navegas dentro de la OFV en Electron
  useEffect(() => {
    if (!esAppNativa || !vistaDivididaDgii) return;
    const wv = webviewRef.current;
    if (!wv) return;
    const manejarNavegacion = (ev: Event) => {
      const url = (ev as Event & { url?: string }).url?.toLowerCase() ?? '';
      if (!url) return;
      if (
        url.includes('listaautorizaciones') ||
        url.includes('autorizacion')
      ) {
        setPasoCintaDgii((prev) => Math.max(prev, 5));
      } else if (url.includes('datosbasicos')) {
        setPasoCintaDgii((prev) => Math.max(prev, 2));
      } else if (url.includes('declaracionesinformativas')) {
        setPasoCintaDgii((prev) => Math.max(prev, 1));
      } else if (url.includes('enviodatos')) {
        setPasoCintaDgii((prev) => Math.max(prev, 1));
      } else if (url.includes('home.aspx')) {
        setPasoCintaDgii((prev) => Math.max(prev, 1));
      }
    };
    wv.addEventListener('did-navigate', manejarNavegacion);
    wv.addEventListener('did-navigate-in-page', manejarNavegacion);
    return () => {
      wv.removeEventListener('did-navigate', manejarNavegacion);
      wv.removeEventListener('did-navigate-in-page', manejarNavegacion);
    };
  }, [esAppNativa, vistaDivididaDgii]);

  // Avanza automáticamente el paso a paso cuando se confirma envío de ITA o IT-1
  useEffect(() => {
    if (!window.dgiiDesktop?.onDocumentoEnviado) return;
    return window.dgiiDesktop.onDocumentoEnviado(({ tipo }) => {
      setPasoCintaDgii((prev) => {
        const objetivo = tipo === 'ita' ? Math.max(prev + 1, 4) : prev + 1;
        setPasosCintaHechos((h) => ({ ...h, [prev]: true }));
        return Math.min(objetivo, 7);
      });
    });
  }, []);

  // Consulta automática de RNC/Cédula del perfil
  useEffect(() => {
    const digits = limpiarDigitos(perfil.rncOCedula);
    if (digits.length !== 9 && digits.length !== 11) {
      setInfoDgii(null);
      return;
    }
    let cancelado = false;
    setBuscandoRnc(true);
    const timer = setTimeout(async () => {
      const info = await consultarRncEnLinea(digits);
      if (cancelado) return;
      setBuscandoRnc(false);
      setInfoDgii(info);
      if (info) {
        const esRst = info.categoria?.toUpperCase().includes('RST') ?? false;
        setPerfil((prev) => ({
          ...prev,
          nombreORazonSocial: info.nombreCompleto,
          tipo: digits.length === 11 ? 'persona_fisica' : 'empresa',
          regimen: esRst ? 'rst' : 'ordinario',
        }));
      }
    }, 350);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [perfil.rncOCedula]);

  // Formularios de Venta y Compra
  const [nuevaVenta, setNuevaVenta] = useState<{
    rncCliente: string;
    nombreCliente: string;
    estadoDgii?: string;
    buscandoDgii?: boolean;
    ncf: string;
    fecha: string;
    montoNeto: string;
    aplicaItbis: boolean;
    tieneRetencion: boolean;
    porcentajeRetencionItbis: 0 | 30 | 100;
    porcentajeRetencionIsr: 0 | 2 | 5 | 10 | 15;
    porcentajeIsrAsumido: 0 | 10 | 15 | 25;
    formaPago: FormaPago607;
    adjunto?: ArchivoAdjunto;
    certificacionRetencion?: ArchivoAdjunto;
  }>({
    rncCliente: '',
    nombreCliente: '',
    ncf: '',
    fecha: `${borradorInicial.periodo ?? '202611'}`.replace(
      /^(\d{4})(\d{2})$/,
      '$1-$2-15'
    ),
    montoNeto: '',
    aplicaItbis: true,
    tieneRetencion: false,
    porcentajeRetencionItbis: 100,
    porcentajeRetencionIsr: 10,
    porcentajeIsrAsumido: 15,
    formaPago: 'transferencia',
  });

  const [nuevaCompra, setNuevaCompra] = useState<{
    rncProveedor: string;
    nombreProveedor: string;
    estadoDgii?: string;
    buscandoDgii?: boolean;
    ncf: string;
    fecha: string;
    tipoGasto: string;
    montoNeto: string;
    aplicaItbis: boolean;
    adjunto?: ArchivoAdjunto;
  }>({
    rncProveedor: '',
    nombreProveedor: '',
    ncf: '',
    fecha: `${borradorInicial.periodo ?? '202611'}`.replace(
      /^(\d{4})(\d{2})$/,
      '$1-$2-10'
    ),
    tipoGasto: '02',
    montoNeto: '',
    aplicaItbis: true,
  });

  const validacionRnc = useMemo(
    () => validarRncOCedula(perfil.rncOCedula),
    [perfil.rncOCedula]
  );

  const fechaEnPeriodo = (fecha: string) => {
    if (!fecha) return true;
    const prefix = `${periodo.slice(0, 4)}-${periodo.slice(4, 6)}`;
    return fecha.startsWith(prefix);
  };

  const ventaFueraDePeriodo = !fechaEnPeriodo(nuevaVenta.fecha);
  const compraFueraDePeriodo = !fechaEnPeriodo(nuevaCompra.fecha);

  const estimadoEnVivo = useMemo(() => {
    const itbisVentas = ventas.reduce((acc, v) => acc + v.itbis, 0);
    const itbisRetenido = ventas.reduce((acc, v) => acc + v.itbisRetenido, 0);
    const itbisCompras = compras.reduce((acc, c) => acc + c.itbis, 0);
    return Math.max(
      0,
      itbisVentas - itbisRetenido - itbisCompras - perfil.saldoAFavorAnterior
    );
  }, [ventas, compras, perfil.saldoAFavorAnterior]);

  const copiar = (id: string, texto: string) => {
    navigator.clipboard.writeText(texto);
    setCopiado(id);
    setTimeout(() => setCopiado(null), 1800);
  };

  const guardarUsuarioActual = () => {
    const rncClean = limpiarDigitos(perfil.rncOCedula);
    if (!rncClean && !perfil.nombreORazonSocial) return;
    const existente = clientesGuardados.find(
      (c) =>
        c.id === clienteActivoId ||
        (rncClean && limpiarDigitos(c.perfil.rncOCedula) === rncClean)
    );
    const registro: ClienteGuardadoDgii = {
      id: existente?.id ?? crypto.randomUUID(),
      perfil: { ...perfil },
      ofvUsuario: credencialesOfv.usuario || rncClean,
      ofvClave: credencialesOfv.clave,
      actualizadoEn: new Date().toLocaleDateString('es-DO'),
    };
    setClientesGuardados((prev) => [
      registro,
      ...prev.filter((c) => c.id !== registro.id),
    ]);
    setClienteActivoId(registro.id);
  };

  const autocompletarEnWebviewOfv = () => {
    const wv = webviewRef.current as
      | (HTMLElement & { executeJavaScript?: (code: string) => Promise<unknown> })
      | null;
    if (!wv?.executeJavaScript) return;
    const u = JSON.stringify(credencialesOfv.usuario || '');
    const p = JSON.stringify(credencialesOfv.clave || '');
    const per = JSON.stringify(periodo);
    const resumen = resultado?.resumenConsumo607
      ? JSON.stringify(resultado.resumenConsumo607)
      : 'null';

    wv.executeJavaScript(`
      (function() {
        const href = (location.href || '').toLowerCase();
        const setVal = (el, val) => {
          if (!el) return;
          el.value = String(val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('blur', { bubbles: true }));
        };
        const setPorTexto = (texto, val) => {
          const rows = Array.from(document.querySelectorAll('tr, div'));
          for (const row of rows) {
            const t = (row.textContent || '').toLowerCase();
            if (!t.includes(texto.toLowerCase())) continue;
            const inp = row.querySelector('input[type="text"], input:not([type])');
            if (inp && row.querySelectorAll('input').length <= 2) {
              setVal(inp, val);
              return true;
            }
          }
          return false;
        };

        // 1. Login
        const passEl = document.querySelector('input[type="password"]');
        if (passEl) {
          const userEl = document.querySelector('input[name*="RNC" i], input[id*="RNC" i], input[type="text"]');
          setVal(userEl, ${u});
          setVal(passEl, ${p});
          return;
        }

        // 2. Declaraciones en Cero
        if (href.includes('declaracionesinformativas')) {
          setPorTexto('período', ${per}) || setPorTexto('periodo', ${per});
          return;
        }

        // 3. Envío Datos 607 (Resumen General de Facturas de Consumo)
        if (href.includes('enviodatos')) {
          const res = ${resumen};
          const chk = document.querySelector('input[type="checkbox"]');
          if (chk) {
            const debeMarcar = Boolean(res);
            if (chk.checked !== debeMarcar) chk.click();
          }
          setPorTexto('cantidad ncfs emitidos', res ? res.cantidadNcf : 0);
          setPorTexto('total monto facturado', res ? res.totalMontoFacturado.toFixed(2) : 0);
          setPorTexto('total itbis facturado', res ? res.totalItbisFacturado.toFixed(2) : 0);
          if (res) {
            if (res.efectivo > 0) setPorTexto('efectivo', res.efectivo.toFixed(2));
            if (res.transferencia > 0) setPorTexto('transferencia', res.transferencia.toFixed(2));
            if (res.tarjeta > 0) setPorTexto('tarjeta', res.tarjeta.toFixed(2));
            if (res.credito > 0) setPorTexto('venta a credito', res.credito.toFixed(2));
          }
        }
      })();
    `).catch(() => {});
    window.dgiiDesktop?.autocompletarPopup?.().catch(() => {});
    setCopiado('rellenado');
    setTimeout(() => setCopiado(null), 1800);
  };

  useEffect(() => {
    if (!window.dgiiDesktop?.sincronizarAutofill) return;
    if (!resultado) {
      window.dgiiDesktop.sincronizarAutofill(null).catch(() => {});
      return;
    }
    const ventasCf = ventas.filter((v) =>
      /^(B01|E31)/i.test((v.ncf || '').trim())
    );
    const ventasFc = ventas.filter((v) =>
      /^(B02|E32)/i.test((v.ncf || '').trim())
    );
    const ventasGob = ventas.filter((v) =>
      /^(B15|E45)/i.test((v.ncf || '').trim())
    );
    const retencionEstado = ventasGob.reduce((a, v) => a + (v.itbisRetenido || 0), 0);
    const sumarBrutoPago = (fp: string) =>
      ventas
        .filter((v) => (v.formaPago ?? 'transferencia') === fp)
        .reduce((acc, v) => acc + v.montoNeto + v.itbis, 0);

    window.dgiiDesktop
      .sincronizarAutofill({
        totalVentasNetas: resultado.totalVentasNetas,
        itbisCobrado: resultado.itbisCobrado,
        totalItbisRetenidoTerceros: Math.max(
          0,
          resultado.totalItbisRetenidoTerceros - retencionEstado
        ),
        itbisPagadoCompras: resultado.itbisPagadoCompras,
        saldoAFavorAnterior: perfil.saldoAFavorAnterior,
        cantidadCreditoFiscal: ventasCf.length,
        montoCreditoFiscal: ventasCf.reduce((a, v) => a + v.montoNeto, 0),
        cantidadConsumo: ventasFc.length,
        montoConsumo: ventasFc.reduce((a, v) => a + v.montoNeto, 0),
        cantidadGubernamental: ventasGob.length,
        montoGubernamental: ventasGob.reduce((a, v) => a + v.montoNeto, 0),
        retencionEstado,
        efectivoBruto: sumarBrutoPago('efectivo'),
        transferenciaBruto: sumarBrutoPago('transferencia'),
        tarjetaBruto: sumarBrutoPago('tarjeta'),
        creditoBruto: sumarBrutoPago('credito'),
      })
      .catch(() => {});
  }, [resultado, perfil.saldoAFavorAnterior, ventas]);

  const guardarCarpetasEnEquipo = async (
    res: ResultadoDeclaracion,
    ventasActuales: RegistroVenta[],
    comprasActuales: RegistroCompra[]
  ) => {
    if (!window.dgiiDesktop) return;
    try {
      const leerBase64 = async (adj?: ArchivoAdjunto) => {
        if (!adj?.previewUrl) return null;
        try {
          const resp = await fetch(adj.previewUrl);
          const buf = await resp.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = '';
          bytes.forEach((b) => {
            bin += String.fromCharCode(b);
          });
          return { nombre: adj.nombre, base64: btoa(bin) };
        } catch {
          return null;
        }
      };
      const archivosCompra = (
        await Promise.all(comprasActuales.map((c) => leerBase64(c.adjunto)))
      ).filter((x): x is { nombre: string; base64: string } => Boolean(x));
      const archivosVenta = (
        await Promise.all(
          ventasActuales.flatMap((v) => [
            leerBase64(v.adjunto),
            leerBase64(v.certificacionRetencion),
          ])
        )
      ).filter((x): x is { nombre: string; base64: string } => Boolean(x));

      const rutas = await window.dgiiDesktop.guardarCarpetasPeriodo({
        rnc: perfil.rncOCedula || 'CONTRIBUYENTE',
        periodo: res.periodo,
        txt606: res.txt606,
        txt607: res.txt607,
        archivosCompra,
        archivosVenta,
      });
      setRutasCarpetas(rutas);
    } catch {
      // ignore
    }
  };

  const finalizarDeclaracion = (
    res: ResultadoDeclaracion,
    vList: RegistroVenta[],
    cList: RegistroCompra[],
    abrirDgii: boolean
  ) => {
    setResultado(res);
    const nuevo: HistorialMes = {
      periodo: res.periodo,
      periodoLabel: res.periodoLabel,
      esEnCero: res.esEnCero,
      itbisAPagar: res.itbisAPagar,
      isrRetenido: res.totalIsrRetenidoTerceros,
      numeroAcuse: res.numeroAcuse,
      autorizacionReferencia: res.autorizacionPago?.referenciaReal,
      pagado: res.itbisAPagar === 0,
      fechaPresentacion: res.fechaPresentacion,
    };
    setHistorial((prev) => [
      nuevo,
      ...prev.filter((h) => h.periodo !== res.periodo),
    ]);
    guardarCarpetasEnEquipo(res, vList, cList);
    setPasosCintaHechos({});
    setPasoCintaDgii(0);
    if (abrirDgii) setVistaDivididaDgii(true);
    setPaso('resultado');
  };

  const declararEnCero = () => {
    setVentas([]);
    setCompras([]);
    const res = procesarDeclaracionMensual(
      perfil,
      periodo,
      periodoLabel,
      [],
      []
    );
    finalizarDeclaracion(res, [], [], true);
  };

  const iniciarVerificacionYPresentar = async () => {
    if (ventas.length === 0 && compras.length === 0) {
      declararEnCero();
      return;
    }
    setModalVerificacionAbierto(true);
    setVerificandoFacturas(true);
    try {
      const hallazgos = await verificarFacturasAntesDeRecibo(
        ventas,
        compras,
        periodo
      );
      setHallazgosFacturas(hallazgos);
    } finally {
      setVerificandoFacturas(false);
    }
  };

  const presentarDeclaracion = () => {
    setModalVerificacionAbierto(false);
    const res = procesarDeclaracionMensual(
      perfil,
      periodo,
      periodoLabel,
      ventas,
      compras
    );
    finalizarDeclaracion(res, ventas, compras, vistaDivididaDgii);
  };

  const agregarVenta = (e: React.FormEvent) => {
    e.preventDefault();
    if (ventaFueraDePeriodo) return;
    const monto = parseFloat(nuevaVenta.montoNeto);
    if (!monto || monto <= 0) return;
    const itbis = nuevaVenta.aplicaItbis ? Number((monto * 0.18).toFixed(2)) : 0;
    const pctItbis = nuevaVenta.tieneRetencion
      ? nuevaVenta.porcentajeRetencionItbis
      : 0;
    const pctIsr = nuevaVenta.tieneRetencion
      ? nuevaVenta.porcentajeRetencionIsr
      : 0;
    const itbisRetenido = Number(((itbis * pctItbis) / 100).toFixed(2));
    const isrRetenido = Number(((monto * pctIsr) / 100).toFixed(2));
    const pctIsrAsumido = nuevaVenta.tieneRetencion
      ? 0
      : nuevaVenta.porcentajeIsrAsumido;
    const isrAsumido = Number(((monto * pctIsrAsumido) / 100).toFixed(2));

    setVentas((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        rncCliente: nuevaVenta.rncCliente || '000000000',
        nombreCliente:
          nuevaVenta.nombreCliente ||
          buscarEnPadron(nuevaVenta.rncCliente) ||
          'Cliente',
        ncf: (nuevaVenta.ncf || 'E310000000001').toUpperCase(),
        fecha:
          nuevaVenta.fecha || `${periodo.slice(0, 4)}-${periodo.slice(4, 6)}-15`,
        montoNeto: monto,
        aplicaItbis: nuevaVenta.aplicaItbis,
        itbis,
        porcentajeRetencionItbis: pctItbis,
        itbisRetenido,
        porcentajeRetencionIsr: pctIsr,
        isrRetenido,
        porcentajeIsrAsumido: pctIsrAsumido,
        isrAsumido,
        formaPago: nuevaVenta.formaPago,
        adjunto: nuevaVenta.adjunto,
        certificacionRetencion: nuevaVenta.tieneRetencion
          ? nuevaVenta.certificacionRetencion
          : undefined,
      },
    ]);
    setNuevaVenta((prev) => ({
      ...prev,
      rncCliente: '',
      nombreCliente: '',
      estadoDgii: undefined,
      ncf: '',
      montoNeto: '',
      tieneRetencion: false,
      adjunto: undefined,
      certificacionRetencion: undefined,
    }));
  };

  const agregarCompra = (e: React.FormEvent) => {
    e.preventDefault();
    if (compraFueraDePeriodo) return;
    const monto = parseFloat(nuevaCompra.montoNeto);
    if (!monto || monto <= 0) return;
    const itbis = nuevaCompra.aplicaItbis
      ? Number((monto * 0.18).toFixed(2))
      : 0;

    setCompras((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        rncProveedor: nuevaCompra.rncProveedor || '000000000',
        nombreProveedor:
          nuevaCompra.nombreProveedor ||
          buscarEnPadron(nuevaCompra.rncProveedor) ||
          'Proveedor',
        ncf: (nuevaCompra.ncf || 'E310000000001').toUpperCase(),
        fecha:
          nuevaCompra.fecha || `${periodo.slice(0, 4)}-${periodo.slice(4, 6)}-10`,
        tipoGasto: nuevaCompra.tipoGasto,
        montoNeto: monto,
        aplicaItbis: nuevaCompra.aplicaItbis,
        itbis,
        adjunto: nuevaCompra.adjunto,
      },
    ]);
    setNuevaCompra((prev) => ({
      ...prev,
      rncProveedor: '',
      nombreProveedor: '',
      estadoDgii: undefined,
      ncf: '',
      montoNeto: '',
      adjunto: undefined,
    }));
  };

  // Pasos del cintillo según si es Declaración en 0 o con movimientos
  const anioPeriodo = periodo.slice(0, 4);
  const mesPeriodo = periodo.slice(4, 6);
  const totalPagar = resultado?.itbisAPagar ?? estimadoEnVivo;

  const pasosCinta = resultado?.esEnCero
    ? [
        {
          titulo: '1. Inicia sesión',
          detalle: `Pon tu Usuario (${
            perfil.rncOCedula || 'RNC/Cédula'
          }) y tu Clave, y dale a Entrar.`,
          urlDirecta: 'https://dgii.gov.do/ofv/login.aspx',
        },
        {
          titulo: '2. Menú Declaraciones en Cero',
          detalle:
            'En el menú izquierdo haz clic en "Declaraciones Juradas" → "Declaraciones en Cero".',
          urlDirecta:
            'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
        },
        {
          titulo: '3. Elige formato (ej. ITBIS)',
          detalle:
            'En el Paso 1 de esa pantalla elige el formato que vas a declarar en cero (ITBIS, 606 o 607).',
          urlDirecta:
            'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
        },
        {
          titulo: '4. Período y Presentar',
          detalle: `Verifica el período (${periodoLabel}) y haz clic en "Presentar" hasta terminar.`,
          urlDirecta:
            'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
        },
        {
          titulo: '5. Repite si falta otro',
          detalle:
            'Repite los pasos 3 y 4 con cada formato que te toque en cero (606, 607, ITBIS) y guarda tu comprobante.',
          urlDirecta:
            'https://dgii.gov.do/ofv/Documentos/ResumenDocumentos.aspx?tipo=dj',
        },
      ]
    : compras.length === 0 &&
        !ventas.some((v) => !esComprobanteElectronico(v.ncf))
      ? [
          {
            titulo: '1. Inicia sesión',
            detalle: `Pon tu Usuario (${
              perfil.rncOCedula || 'RNC/Cédula'
            }) y tu Clave, y dale a Entrar.`,
            urlDirecta: 'https://dgii.gov.do/ofv/login.aspx',
          },
          {
            titulo: '2. 606/607 en Cero (e-CF)',
            detalle: `Con Facturación Electrónica (e-CF), tus E31/E32 ya están en la DGII. Solo presenta 606 y 607 en "Declaraciones en Cero" (Período ${periodo}).`,
            urlDirecta:
              'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
          },
          {
            titulo: '3. Menú IT-1',
            detalle: `Menú izquierdo → "Declaraciones Juradas" → "Declaración Interactiva" → "IT1", Año ${anioPeriodo}, Mes ${mesPeriodo} → Continuar.`,
            urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
          },
          {
            titulo: '4. Primero: Abre y envía ITA',
            detalle: `Haz clic en "ITA- Anexo de la Declaración del ITBIS" (en ANEXOS REQUERIDOS) y pon tu Token Digital si lo pide. En la ventana emergente toca "✨ Auto-llenar con DGII Fácil", dale a "Enviar Documento" → "Aceptar" y verifica que pase a "ANEXOS PRESENTADOS".`,
            urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
          },
          {
            titulo: '5. Segundo: Abre y envía IT1',
            detalle: `Ahora haz clic en "IT1- Declaración del ITBIS" (en FORMULARIO PRINCIPAL) y pon tu Token Digital si lo pide. En la ventana emergente toca "✨ Auto-llenar con DGII Fácil" (Casilla 11), verifica el Total a Pagar (${formatearMoneda(
              totalPagar
            )}), dale a "Enviar Documento" → "Aceptar" y guarda tu constancia.`,
            urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
          },
          {
            titulo: '6. Busca tu Autorización',
            detalle:
              totalPagar > 0
                ? 'Menú izquierdo → "Consultas" → "Autorizaciones de Pago" (Estado: Vigentes). Copia el Número de Autorización sin guion (ej. 26015622305) y pégalo abajo.'
                : 'No da monto a pagar: guarda o imprime tu constancia de presentación.',
            urlDirecta:
              'https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx',
          },
          {
            titulo: '7. Paga en tu Banco',
            detalle:
              totalPagar > 0
                ? `Abre tu banco abajo, ve a Pago de Impuestos → DGII, pega el Número de Autorización sin guion y paga ${formatearMoneda(
                    totalPagar
                  )}.`
                : 'No tienes nada que pagar en el banco este mes.',
          },
          {
            titulo: '8. Verifica el pago en DGII',
            detalle:
              totalPagar > 0
                ? 'Vuelve a "Consultas" → "Autorizaciones de Pago": en Estado "Vigentes" debe quedar vacío, y al cambiar Estado a "Utilizadas" → Buscar debe aparecer tu pago confirmado.'
                : '¡Listo! Ya terminaste la declaración de este mes.',
            urlDirecta:
              'https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx',
          },
        ]
      : [
        {
          titulo: '1. Inicia sesión',
          detalle: `Pon tu Usuario (${
            perfil.rncOCedula || 'RNC/Cédula'
          }) y tu Clave, y dale a Entrar.`,
          urlDirecta: 'https://dgii.gov.do/ofv/login.aspx',
        },
        {
          titulo: '2. Menú Formatos de Envios',
          detalle:
            'Baja en el menú izquierdo hasta la sección verde "Formatos de Envios" y haz clic en "Enviar Archivos".',
          urlDirecta: 'https://dgii.gov.do/ofv/Cruces/EnvioDatos.aspx',
        },
        compras.length > 0
          ? {
              titulo: '3. Sube 606 (Compras)',
              detalle: `Elige "606 - COMPRAS DE BIENES Y SERVICIOS", Período "${periodo}", sube tu 606.txt y dale a Enviar.`,
              accionArchivo: '606' as const,
              urlDirecta: 'https://dgii.gov.do/ofv/Cruces/EnvioDatos.aspx',
            }
          : {
              titulo: '3. 606 en Cero (Sin compras)',
              detalle: `Tienes 0 compras: el 606 NO se sube por Enviar Archivos. Ve a "Declaraciones en Cero", elige Formato "606", Período "${periodo}" y presenta.`,
              urlDirecta:
                'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
            },
        ventas.some((v) => !esComprobanteElectronico(v.ncf))
          ? {
              titulo: '4. Sube 607 (Ventas)',
              detalle: `Elige "607 - VENTAS DE BIENES Y SERVICIOS", Período "${periodo}", sube tu 607.txt y dale a Enviar.`,
              accionArchivo: '607' as const,
              urlDirecta: 'https://dgii.gov.do/ofv/Cruces/EnvioDatos.aspx',
            }
          : ventas.length > 0
            ? {
                titulo: '4. 607 (Solo e-CF / E31)',
                detalle: `Tus ventas son electrónicas (E31/E32): NO se suben en 607.txt. Si no tienes facturas B01/B02, presenta 607 en "Declaraciones en Cero" o sigue al IT-1.`,
                urlDirecta:
                  'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
              }
            : {
                titulo: '4. 607 en Cero (Sin ventas)',
                detalle: `Tienes 0 ventas: el 607 NO se sube por Enviar Archivos. Ve a "Declaraciones en Cero", elige Formato "607", Período "${periodo}" y presenta.`,
                urlDirecta:
                  'https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx',
              },
        {
          titulo: '5. Menú IT-1',
          detalle: `Menú izquierdo → "Declaraciones Juradas" → "Declaración Interactiva" → "IT1", Año ${anioPeriodo}, Mes ${mesPeriodo} → Continuar.`,
          urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
        },
        {
          titulo: '6. Abre y envía ITA (Anexo)',
          detalle:
            'Haz clic en "ITA- Anexo de la Declaración del ITBIS" (en ANEXOS REQUERIDOS). En la ventana emergente toca "✨ Auto-llenar con DGII Fácil", dale a "Enviar Documento" → "Aceptar" → "Cerrar".',
          urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
        },
        {
          titulo: '7. Abre y envía IT1 (Carátula)',
          detalle: `Haz clic en "IT1- Declaración del ITBIS" (en FORMULARIO PRINCIPAL), verifica que el total sea ${formatearMoneda(
            totalPagar
          )} y dale a "Enviar Documento" → "Aceptar" → "Cerrar" la ventana emergente.`,
          urlDirecta: 'https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx',
        },
        {
          titulo: totalPagar > 0 ? '8. Paga en Banco' : '8. Guarda Acuse',
          detalle:
            totalPagar > 0
              ? 'Copia el Número de Autorización sin guion en "Consultas" → "Autorizaciones de Pago", pégalo abajo y paga en tu banco.'
              : 'Guarda o imprime el acuse final de la DGII.',
          urlDirecta:
            totalPagar > 0
              ? 'https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx'
              : 'https://dgii.gov.do/ofv/Documentos/ResumenDocumentos.aspx?tipo=dj',
        },
        {
          titulo: '9. Verifica el pago en DGII',
          detalle:
            totalPagar > 0
              ? 'Vuelve a "Consultas" → "Autorizaciones de Pago": en "Vigentes" debe quedar vacío y en "Utilizadas" → Buscar debe salir tu pago confirmado.'
              : '¡Listo! Declaración completada.',
          urlDirecta:
            'https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx',
        },
      ];

  const pasoActualCinta = pasosCinta[pasoCintaDgii] ?? pasosCinta[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header limpio */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setPaso('perfil')}
                className={`rounded-md p-1.5 transition ${
                  paso === 'perfil'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
                title="Volver al inicio (Paso 1)"
              >
                <Home className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={paso === 'perfil'}
                onClick={() => {
                  if (paso === 'resultado') setPaso('movimientos');
                  else if (paso === 'movimientos') setPaso('perfil');
                }}
                className="rounded-md p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
                title="Atrás"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={
                  paso === 'resultado' ||
                  (paso === 'movimientos' && !resultado)
                }
                onClick={() => {
                  if (paso === 'perfil') setPaso('movimientos');
                  else if (paso === 'movimientos' && resultado)
                    setPaso('resultado');
                }}
                className="rounded-md p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
                title="Adelante"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPaso('perfil')}
              className="flex items-center gap-2 text-left hover:opacity-80"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Landmark className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold text-slate-900">
                DGII Fácil
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-blue-600" />
              <select
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value)}
                className="bg-transparent outline-none"
              >
                {PERIODOS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setVentas([]);
                setCompras([]);
                setResultado(null);
                setPasoCintaDgii(0);
                setPasosCintaHechos({});
                setInfoDgii(null);
                setRutasCarpetas(null);
                setHallazgosFacturas([]);
                setModalVerificacionAbierto(false);
                setMostrarClavePanel(false);
                setClienteActivoId(null);
                setPerfil({
                  rncOCedula: '',
                  nombreORazonSocial: '',
                  tipo: 'persona_fisica',
                  regimen: 'ordinario',
                  saldoAFavorAnterior: 0,
                  modoIntegracion: 'simulador_ofv',
                });
                setHistorial([]);
                try {
                  localStorage.removeItem(STORAGE_BORRADOR);
                  localStorage.removeItem(STORAGE_PERFIL);
                  localStorage.removeItem(STORAGE_HISTORIAL);
                } catch {
                  // ignore
                }
                setPaso('perfil');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Borrar borrador, datos y empezar desde 0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Limpiar todo
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Recargar la app si se congela o queda en gris"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Recargar
            </button>

            <button
              type="button"
              onClick={() => setVistaDivididaDgii((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                vistaDivididaDgii
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              {vistaDivididaDgii ? 'Cerrar DGII' : 'Oficina Virtual'}
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto px-4 py-5 transition-all ${
          vistaDivididaDgii ? 'max-w-7xl' : 'max-w-4xl'
        }`}
      >
        {/* Cintillo superior siempre visible en Paso 3 (escritorio y móvil) o con Oficina Virtual abierta */}
        {(vistaDivididaDgii || (paso === 'resultado' && resultado)) && (
          <div className="no-print sticky top-14 z-10 mb-4 rounded-2xl border border-blue-200 bg-blue-50/95 p-3.5 shadow-xs backdrop-blur">
            <div className="flex flex-wrap items-center gap-1.5">
              {pasosCinta.map((p, idx) => {
                const activo = idx === pasoCintaDgii;
                const hecho = Boolean(pasosCintaHechos[idx]);
                return (
                  <button
                    key={p.titulo}
                    type="button"
                    onClick={() => setPasoCintaDgii(idx)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      activo
                        ? 'bg-blue-600 text-white'
                        : hecho
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {hecho ? '✓ ' : ''}
                    {p.titulo}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setPasosCintaHechos((prev) => ({
                    ...prev,
                    [pasoCintaDgii]: true,
                  }));
                  if (pasoCintaDgii < pasosCinta.length - 1) {
                    setPasoCintaDgii((prev) => prev + 1);
                  }
                }}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {pasosCintaHechos[pasoCintaDgii]
                  ? '✓ Realizado'
                  : '✓ Marcar realizado y seguir →'}
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-start gap-2 border-t border-blue-200/70 pt-2">
              <p className="text-xs font-semibold text-blue-950">
                {pasoActualCinta.detalle}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {pasoActualCinta.urlDirecta && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!pasoActualCinta.urlDirecta) return;
                      if (esAppNativa && vistaDivididaDgii) {
                        const wv = webviewRef.current as
                          | (HTMLElement & { loadURL?: (u: string) => void })
                          | null;
                        if (wv?.loadURL) wv.loadURL(pasoActualCinta.urlDirecta);
                        else if (wv)
                          wv.setAttribute('src', pasoActualCinta.urlDirecta);
                      } else {
                        window.open(
                          pasoActualCinta.urlDirecta,
                          'dgii_ofv',
                          'width=980,height=820,left=620,top=40'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Ir directo en DGII
                  </button>
                )}
                {(credencialesOfv.usuario || credencialesOfv.clave) &&
                  pasoCintaDgii === 0 && (
                    <>
                      {credencialesOfv.usuario && (
                        <button
                          type="button"
                          onClick={() =>
                            copiar('u', credencialesOfv.usuario)
                          }
                          className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900"
                        >
                          {copiado === 'u' ? 'Usuario ✓' : 'Copiar Usuario'}
                        </button>
                      )}
                      {credencialesOfv.clave && (
                        <button
                          type="button"
                          onClick={() => copiar('c', credencialesOfv.clave)}
                          className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900"
                        >
                          {copiado === 'c' ? 'Clave ✓' : 'Copiar Clave'}
                        </button>
                      )}
                      {esAppNativa && (
                        <button
                          type="button"
                          onClick={autocompletarEnWebviewOfv}
                          className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          {copiado === 'rellenado'
                            ? 'Rellenado ✓'
                            : 'Rellenar en DGII'}
                        </button>
                      )}
                    </>
                  )}
                {'accionArchivo' in pasoActualCinta &&
                  pasoActualCinta.accionArchivo === '606' &&
                  resultado && (
                    <button
                      type="button"
                      onClick={() =>
                        descargarArchivoTxt(
                          `606_${perfil.rncOCedula}_${resultado.periodo}.txt`,
                          resultado.txt606
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <Download className="h-3 w-3" />
                      Descargar 606.txt
                    </button>
                  )}
                {'accionArchivo' in pasoActualCinta &&
                  pasoActualCinta.accionArchivo === '607' &&
                  resultado && (
                    <button
                      type="button"
                      onClick={() =>
                        descargarArchivoTxt(
                          `607_${perfil.rncOCedula}_${resultado.periodo}.txt`,
                          resultado.txt607
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <Download className="h-3 w-3" />
                      Descargar 607.txt
                    </button>
                  )}
              </div>
            </div>
          </div>
        )}

        <div
          className={
            vistaDivididaDgii ? 'grid items-start gap-5 lg:grid-cols-12' : ''
          }
        >
          {/* COLUMNA IZQUIERDA (FLUJO PRINCIPAL) */}
          <div className={vistaDivididaDgii ? 'space-y-4 lg:col-span-5' : 'space-y-4'}>
            {/* Stepper compacto */}
            <div className="no-print grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
              {[
                { id: 'perfil', label: '1. Tus Datos' },
                { id: 'movimientos', label: '2. Tu Mes' },
                { id: 'resultado', label: '3. Listo / Pagar' },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'resultado' && !resultado) return;
                    setPaso(item.id as Paso);
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    paso === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* PASO 1: TUS DATOS */}
            {paso === 'perfil' && (
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                {/* Selector rápido de usuarios guardados */}
                {clientesGuardados.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Usuarios guardados ({clientesGuardados.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setClienteActivoId(null);
                          setPerfil({
                            rncOCedula: '',
                            nombreORazonSocial: '',
                            tipo: 'persona_fisica',
                            regimen: 'ordinario',
                            saldoAFavorAnterior: 0,
                            modoIntegracion: 'simulador_ofv',
                          });
                          setCredencialesOfv({
                            usuario: '',
                            clave: '',
                            guardarEnDispositivo: true,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Nuevo
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {clientesGuardados.map((c) => (
                        <div
                          key={c.id}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                            c.id === clienteActivoId
                              ? 'border-blue-600 bg-blue-50 font-semibold text-blue-900'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setPerfil(c.perfil);
                              setCredencialesOfv({
                                usuario: c.ofvUsuario,
                                clave: c.ofvClave,
                                guardarEnDispositivo: true,
                              });
                              setClienteActivoId(c.id);
                            }}
                          >
                            {c.perfil.nombreORazonSocial || c.perfil.rncOCedula}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setClientesGuardados((prev) =>
                                prev.filter((item) => item.id !== c.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      ¿Quién declara hoy?
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pon tu RNC o Cédula y elige si tuviste movimientos este mes.
                    </p>
                  </div>
                  {(() => {
                    const v = calcularVencimientoPeriodo(periodo);
                    return (
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                        Vence IT-1: {v.fecha20}
                        {v.diasPara20 >= 0
                          ? ` (${v.diasPara20} d)`
                          : ' (vencido)'}
                      </span>
                    );
                  })()}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">
                        RNC o Cédula
                      </label>
                      {buscandoRnc && (
                        <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
                      )}
                    </div>
                    <input
                      type="text"
                      value={perfil.rncOCedula}
                      onChange={(e) =>
                        setPerfil({ ...perfil, rncOCedula: e.target.value })
                      }
                      placeholder="Ej: 05300286761"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                    {perfil.rncOCedula && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          validacionRnc.valido
                            ? 'text-emerald-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {validacionRnc.mensaje}
                        {infoDgii?.estado ? ` · DGII: ${infoDgii.estado}` : ''}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nombre o Razón Social
                    </label>
                    <input
                      type="text"
                      value={perfil.nombreORazonSocial}
                      onChange={(e) =>
                        setPerfil({
                          ...perfil,
                          nombreORazonSocial: e.target.value,
                        })
                      }
                      placeholder="Se llena desde la DGII"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Acordeón discreto para guardar clave OFV y saldo a favor */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setMostrarClavePanel((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                      Opcional: Guardar clave Oficina Virtual y saldo a favor
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition ${
                        mostrarClavePanel ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {mostrarClavePanel && (
                    <div className="space-y-3 border-t border-slate-200 p-3.5">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Usuario OFV (RNC / Cédula)
                          </label>
                          <input
                            type="text"
                            value={credencialesOfv.usuario}
                            onChange={(e) =>
                              setCredencialesOfv({
                                ...credencialesOfv,
                                usuario: e.target.value,
                                guardarEnDispositivo: true,
                              })
                            }
                            placeholder={perfil.rncOCedula || 'Tu usuario DGII'}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Clave Oficina Virtual
                          </label>
                          <div className="relative">
                            <input
                              type={mostrarClaveOfv ? 'text' : 'password'}
                              value={credencialesOfv.clave}
                              onChange={(e) =>
                                setCredencialesOfv({
                                  ...credencialesOfv,
                                  clave: e.target.value,
                                  guardarEnDispositivo: true,
                                })
                              }
                              placeholder="Tu clave local"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 pr-8 text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setMostrarClaveOfv((v) => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                            >
                              {mostrarClaveOfv ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-slate-600">
                            Saldo a favor anterior (RD$):
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={perfil.saldoAFavorAnterior}
                            onChange={(e) =>
                              setPerfil({
                                ...perfil,
                                saldoAFavorAnterior:
                                  Number(e.target.value) || 0,
                              })
                            }
                            className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={guardarUsuarioActual}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Save className="h-3.5 w-3.5 text-blue-600" />
                          Guardar usuario
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Dos botones claros para empezar */}
                <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={declararEnCero}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                  >
                    <Zap className="h-4 w-4" />
                    Declarar en 0 (Sin movimientos)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaso('movimientos')}
                    className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700"
                  >
                    Tuve ventas o gastos →
                  </button>
                </div>

                {/* Otros impuestos (IR-1 Anual / IR-17 / RST / Mora) */}
                <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-700">
                    Otros impuestos y calculadoras (IR-1 Anual, IR-17, RST)
                  </summary>
                  <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-800">
                        IR-1 Anual (Personas Físicas)
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input
                          type="number"
                          placeholder="Ingresos anuales RD$"
                          value={ir1Ingresos}
                          onChange={(e) => setIr1Ingresos(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                        />
                        <input
                          type="number"
                          placeholder="Gastos deducibles RD$"
                          value={ir1Gastos}
                          onChange={(e) => setIr1Gastos(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                        />
                        <input
                          type="number"
                          placeholder="ISR retenido RD$"
                          value={ir1Retenido}
                          onChange={(e) => setIr1Retenido(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                        />
                      </div>
                      {(() => {
                        const ir1 = calcularIr1Anual(
                          Number(ir1Ingresos) || 0,
                          Number(ir1Gastos) || 0,
                          Number(ir1Retenido) || 0
                        );
                        return (
                          <div className="text-[11px] font-semibold text-blue-900">
                            Impuesto: {formatearMoneda(ir1.impuestoDeterminado)} · A pagar:{' '}
                            {formatearMoneda(ir1.saldoAPagar)} · Saldo a favor:{' '}
                            {formatearMoneda(ir1.saldoAFavor)}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="grid gap-3 border-t border-slate-200 pt-2.5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-800">
                          IR-17 (Retenciones 10%)
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            placeholder="Alquileres"
                            value={ir17Alquiler}
                            onChange={(e) => setIr17Alquiler(e.target.value)}
                            className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none"
                          />
                          <input
                            type="number"
                            placeholder="Honorarios"
                            value={ir17Honorarios}
                            onChange={(e) => setIr17Honorarios(e.target.value)}
                            className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none"
                          />
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700">
                          IR-17 estimado:{' '}
                          {formatearMoneda(
                            calcularIr17Mensual(
                              Number(ir17Alquiler) || 0,
                              Number(ir17Honorarios) || 0,
                              0
                            )
                          )}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-800">
                          RST Ingresos (Servicios)
                        </div>
                        <input
                          type="number"
                          placeholder="Ingresos brutos anuales RD$"
                          value={rstIngresos}
                          onChange={(e) => setRstIngresos(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none"
                        />
                        <div className="text-[11px] font-semibold text-slate-700">
                          RST estimado:{' '}
                          {formatearMoneda(
                            calcularRstAnual(Number(rstIngresos) || 0, 'servicios')
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </details>

                {historial.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Historial reciente
                    </div>
                    <div className="space-y-1.5">
                      {historial.slice(0, 4).map((h) => (
                        <div
                          key={h.periodo}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-slate-800">
                            {h.periodoLabel}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-700">
                              {h.esEnCero ? 'En 0' : formatearMoneda(h.itbisAPagar)}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                h.pagado || h.esEnCero || h.itbisAPagar === 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {h.pagado || h.esEnCero || h.itbisAPagar === 0
                                ? '✓ Listo'
                                : 'Pendiente'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* PASO 2: VENTAS Y GASTOS */}
            {paso === 'movimientos' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
                  <div>
                    <div className="text-xs text-slate-500">
                      ITBIS estimado ({periodoLabel})
                    </div>
                    <div className="text-xl font-extrabold text-slate-900">
                      {formatearMoneda(estimadoEnVivo)}
                    </div>
                  </div>
                  <button
                    onClick={iniciarVerificacionYPresentar}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
                  >
                    <Sparkles className="h-4 w-4" />
                    Verificar y Continuar →
                  </button>
                </div>

                <div
                  className={`grid gap-4 ${
                    vistaDivididaDgii ? 'grid-cols-1' : 'lg:grid-cols-2'
                  }`}
                >
                  {/* VENTAS */}
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        1. Mis Ventas ({ventas.length})
                      </h3>
                      <span className="text-[11px] text-slate-500">
                        Formato 607
                      </span>
                    </div>

                    <CapturaFactura
                      destino="venta"
                      rncPropio={perfil.rncOCedula}
                      adjunto={nuevaVenta.adjunto}
                      onLimpiarAdjunto={() =>
                        setNuevaVenta((p) => ({ ...p, adjunto: undefined }))
                      }
                      onDatosExtraidos={(datos, archivo) => {
                        const digits = limpiarDigitos(datos.rnc);
                        setNuevaVenta((prev) => ({
                          ...prev,
                          rncCliente: datos.rnc,
                          nombreCliente: datos.nombre ?? '',
                          ncf: datos.ncf,
                          fecha: datos.fecha ?? prev.fecha,
                          montoNeto: datos.montoNeto,
                          aplicaItbis: datos.aplicaItbis,
                          tieneRetencion: datos.esCertificacionRetencion
                            ? true
                            : prev.tieneRetencion,
                          porcentajeRetencionItbis:
                            datos.porcentajeRetencionItbis ??
                            prev.porcentajeRetencionItbis,
                          porcentajeRetencionIsr:
                            datos.porcentajeRetencionIsr ??
                            prev.porcentajeRetencionIsr,
                          adjunto: datos.esCertificacionRetencion
                            ? prev.adjunto
                            : archivo,
                          certificacionRetencion: datos.esCertificacionRetencion
                            ? archivo
                            : prev.certificacionRetencion,
                        }));
                        if (digits.length === 9 || digits.length === 11) {
                          consultarRncEnLinea(digits).then((info) => {
                            if (info) {
                              setNuevaVenta((p) => ({
                                ...p,
                                nombreCliente: info.nombreCompleto,
                                estadoDgii: info.estado,
                              }));
                            }
                          });
                        }
                      }}
                    />

                    <form onSubmit={agregarVenta} className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            RNC/Cédula cliente
                          </label>
                          <input
                            type="text"
                            value={nuevaVenta.rncCliente}
                            onChange={(e) => {
                              const rnc = e.target.value;
                              const digits = limpiarDigitos(rnc);
                              setNuevaVenta({
                                ...nuevaVenta,
                                rncCliente: rnc,
                                nombreCliente: buscarEnPadron(rnc) ?? '',
                              });
                              if (digits.length === 9 || digits.length === 11) {
                                consultarRncEnLinea(digits).then((info) => {
                                  if (info) {
                                    setNuevaVenta((p) => ({
                                      ...p,
                                      nombreCliente: info.nombreCompleto,
                                      estadoDgii: info.estado,
                                    }));
                                  }
                                });
                              }
                            }}
                            placeholder="Ej: 132358511"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            NCF / e-NCF
                          </label>
                          <input
                            type="text"
                            value={nuevaVenta.ncf}
                            onChange={(e) =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                ncf: e.target.value,
                              })
                            }
                            placeholder="Ej: E310000000003"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs uppercase outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Nombre cliente (DGII)
                          </label>
                          <input
                            type="text"
                            value={nuevaVenta.nombreCliente}
                            onChange={(e) =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                nombreCliente: e.target.value,
                              })
                            }
                            placeholder="Autocompletado"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Fecha factura
                          </label>
                          <input
                            type="date"
                            value={nuevaVenta.fecha}
                            onChange={(e) =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                fecha: e.target.value,
                              })
                            }
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${
                              ventaFueraDePeriodo
                                ? 'border-red-400 bg-red-50 text-red-900'
                                : 'border-slate-300'
                            }`}
                          />
                        </div>
                      </div>

                      {ventaFueraDePeriodo && (
                        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-medium text-red-800">
                          ⚠️ Fuera del mes ({periodoLabel}): la DGII no permite
                          agregar facturas de otro mes.
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={nuevaVenta.montoNeto}
                          onChange={(e) =>
                            setNuevaVenta({
                              ...nuevaVenta,
                              montoNeto: e.target.value,
                            })
                          }
                          placeholder="Monto neto sin ITBIS (RD$)"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                        />
                        <label className="flex shrink-0 items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            checked={nuevaVenta.aplicaItbis}
                            onChange={(e) =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                aplicaItbis: e.target.checked,
                              })
                            }
                          />
                          18%
                        </label>
                        <button
                          type="submit"
                          disabled={ventaFueraDePeriodo}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agregar
                        </button>
                      </div>

                      {/* Retenciones simple */}
                      <div className="rounded-lg bg-slate-50 p-2.5 text-[11px]">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                tieneRetencion: false,
                              })
                            }
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              !nuevaVenta.tieneRetencion
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-white text-slate-600'
                            }`}
                          >
                            Yo pago ITBIS + ISR
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setNuevaVenta({
                                ...nuevaVenta,
                                tieneRetencion: true,
                              })
                            }
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              nuevaVenta.tieneRetencion
                                ? 'bg-indigo-100 text-indigo-900'
                                : 'bg-white text-slate-600'
                            }`}
                          >
                            Cliente me retuvo (Cert.)
                          </button>
                        </div>

                        {!nuevaVenta.tieneRetencion ? (
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="text-slate-600">
                              ISR que asumes:
                            </span>
                            <div className="flex gap-1">
                              {([0, 10, 15, 25] as const).map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() =>
                                    setNuevaVenta({
                                      ...nuevaVenta,
                                      porcentajeIsrAsumido: pct,
                                    })
                                  }
                                  className={`rounded px-2 py-0.5 font-semibold ${
                                    nuevaVenta.porcentajeIsrAsumido === pct
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-white text-slate-600'
                                  }`}
                                >
                                  {pct}%
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>Ret. ITBIS:</span>
                              <div className="flex gap-1">
                                {([0, 30, 100] as const).map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    onClick={() =>
                                      setNuevaVenta({
                                        ...nuevaVenta,
                                        porcentajeRetencionItbis: pct,
                                      })
                                    }
                                    className={`rounded px-2 py-0.5 font-semibold ${
                                      nuevaVenta.porcentajeRetencionItbis ===
                                      pct
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white text-slate-600'
                                    }`}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>Ret. ISR:</span>
                              <div className="flex gap-1">
                                {([0, 2, 5, 10, 15] as const).map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    onClick={() =>
                                      setNuevaVenta({
                                        ...nuevaVenta,
                                        porcentajeRetencionIsr: pct,
                                      })
                                    }
                                    className={`rounded px-2 py-0.5 font-semibold ${
                                      nuevaVenta.porcentajeRetencionIsr === pct
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-white text-slate-600'
                                    }`}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {(/^(B02|E32)/i.test(nuevaVenta.ncf.trim())) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-2 text-[11px] text-emerald-900">
                          <span className="font-semibold">
                            Factura de Consumo · Forma de pago:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {(
                              [
                                { id: 'efectivo', label: 'Efectivo' },
                                { id: 'transferencia', label: 'Transferencia' },
                                { id: 'tarjeta', label: 'Tarjeta' },
                                { id: 'credito', label: 'Crédito' },
                              ] as const
                            ).map((fp) => (
                              <button
                                key={fp.id}
                                type="button"
                                onClick={() =>
                                  setNuevaVenta({
                                    ...nuevaVenta,
                                    formaPago: fp.id,
                                  })
                                }
                                className={`rounded px-2 py-0.5 font-semibold ${
                                  nuevaVenta.formaPago === fp.id
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-white text-emerald-900'
                                }`}
                              >
                                {fp.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </form>

                    {ventas.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-2">
                        {ventas.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold">
                                {v.ncf} · {v.nombreCliente}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatearMoneda(v.montoNeto)} + ITBIS{' '}
                                {formatearMoneda(v.itbis)}
                                {v.itbisRetenido > 0
                                  ? ` · Ret: -${formatearMoneda(v.itbisRetenido)}`
                                  : ''}
                              </div>
                            </div>
                            <button
                              onClick={() =>
                                setVentas((p) =>
                                  p.filter((item) => item.id !== v.id)
                                )
                              }
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* COMPRAS */}
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        2. Mis Gastos con NCF ({compras.length})
                      </h3>
                      <span className="text-[11px] text-slate-500">
                        Formato 606
                      </span>
                    </div>

                    <CapturaFactura
                      destino="compra"
                      rncPropio={perfil.rncOCedula}
                      adjunto={nuevaCompra.adjunto}
                      onLimpiarAdjunto={() =>
                        setNuevaCompra((p) => ({ ...p, adjunto: undefined }))
                      }
                      onDatosExtraidos={(datos, archivo) => {
                        const digits = limpiarDigitos(datos.rnc);
                        setNuevaCompra((prev) => ({
                          ...prev,
                          rncProveedor: datos.rnc,
                          nombreProveedor: datos.nombre ?? '',
                          ncf: datos.ncf,
                          fecha: datos.fecha ?? prev.fecha,
                          tipoGasto: datos.tipoGasto ?? '02',
                          montoNeto: datos.montoNeto,
                          aplicaItbis: datos.aplicaItbis,
                          adjunto: archivo,
                        }));
                        if (digits.length === 9 || digits.length === 11) {
                          consultarRncEnLinea(digits).then((info) => {
                            if (info) {
                              setNuevaCompra((p) => ({
                                ...p,
                                nombreProveedor: info.nombreCompleto,
                                estadoDgii: info.estado,
                              }));
                            }
                          });
                        }
                      }}
                    />

                    <form onSubmit={agregarCompra} className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            RNC proveedor
                          </label>
                          <input
                            type="text"
                            value={nuevaCompra.rncProveedor}
                            onChange={(e) => {
                              const rnc = e.target.value;
                              const digits = limpiarDigitos(rnc);
                              setNuevaCompra({
                                ...nuevaCompra,
                                rncProveedor: rnc,
                                nombreProveedor: buscarEnPadron(rnc) ?? '',
                              });
                              if (digits.length === 9 || digits.length === 11) {
                                consultarRncEnLinea(digits).then((info) => {
                                  if (info) {
                                    setNuevaCompra((p) => ({
                                      ...p,
                                      nombreProveedor: info.nombreCompleto,
                                      estadoDgii: info.estado,
                                    }));
                                  }
                                });
                              }
                            }}
                            placeholder="Ej: 101001577"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            NCF / e-NCF
                          </label>
                          <input
                            type="text"
                            value={nuevaCompra.ncf}
                            onChange={(e) =>
                              setNuevaCompra({
                                ...nuevaCompra,
                                ncf: e.target.value,
                              })
                            }
                            placeholder="Ej: E310000000001"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs uppercase outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Nombre proveedor (DGII)
                          </label>
                          <input
                            type="text"
                            value={nuevaCompra.nombreProveedor}
                            onChange={(e) =>
                              setNuevaCompra({
                                ...nuevaCompra,
                                nombreProveedor: e.target.value,
                              })
                            }
                            placeholder="Autocompletado"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Fecha factura
                          </label>
                          <input
                            type="date"
                            value={nuevaCompra.fecha}
                            onChange={(e) =>
                              setNuevaCompra({
                                ...nuevaCompra,
                                fecha: e.target.value,
                              })
                            }
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${
                              compraFueraDePeriodo
                                ? 'border-red-400 bg-red-50 text-red-900'
                                : 'border-slate-300'
                            }`}
                          />
                        </div>
                      </div>

                      {compraFueraDePeriodo && (
                        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-medium text-red-800">
                          ⚠️ Fuera del mes ({periodoLabel}): la DGII no permite
                          agregar facturas de otro mes.
                        </p>
                      )}

                      <select
                        value={nuevaCompra.tipoGasto}
                        onChange={(e) =>
                          setNuevaCompra({
                            ...nuevaCompra,
                            tipoGasto: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                      >
                        {TIPOS_GASTO_606.map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={nuevaCompra.montoNeto}
                          onChange={(e) =>
                            setNuevaCompra({
                              ...nuevaCompra,
                              montoNeto: e.target.value,
                            })
                          }
                          placeholder="Monto neto sin ITBIS (RD$)"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                        />
                        <label className="flex shrink-0 items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            checked={nuevaCompra.aplicaItbis}
                            onChange={(e) =>
                              setNuevaCompra({
                                ...nuevaCompra,
                                aplicaItbis: e.target.checked,
                              })
                            }
                          />
                          18%
                        </label>
                        <button
                          type="submit"
                          disabled={compraFueraDePeriodo}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agregar
                        </button>
                      </div>
                    </form>

                    {compras.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-2">
                        {compras.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold">
                                {c.ncf} · {c.nombreProveedor}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatearMoneda(c.montoNeto)} + ITBIS{' '}
                                {formatearMoneda(c.itbis)}
                              </div>
                            </div>
                            <button
                              onClick={() =>
                                setCompras((p) =>
                                  p.filter((item) => item.id !== c.id)
                                )
                              }
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* PASO 3: LISTO PARA DGII / PAGAR */}
            {paso === 'resultado' && resultado && (
              <div className="flex flex-col gap-4">
                {/* Tarjeta 0: Guía Paso a Paso siempre visible */}
                <div className="no-print order-0 rounded-2xl border-2 border-blue-600 bg-blue-50/70 p-4 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-blue-700">
                      Paso {pasoCintaDgii + 1} de {pasosCinta.length}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={pasoCintaDgii === 0}
                        onClick={() =>
                          setPasoCintaDgii((p) => Math.max(0, p - 1))
                        }
                        className="rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-800 disabled:opacity-40"
                      >
                        ← Anterior
                      </button>
                    </div>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">
                    {pasoActualCinta.titulo}
                  </h3>
                  <p className="mt-1 text-xs text-slate-700">
                    {pasoActualCinta.detalle}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {pasoActualCinta.urlDirecta && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!vistaDivididaDgii) setVistaDivididaDgii(true);
                          if (!pasoActualCinta.urlDirecta) return;
                          const wv = webviewRef.current as
                            | (HTMLElement & { loadURL?: (u: string) => void })
                            | null;
                          if (wv?.loadURL)
                            wv.loadURL(pasoActualCinta.urlDirecta);
                          else if (wv)
                            wv.setAttribute('src', pasoActualCinta.urlDirecta);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Ir directo en DGII
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPasosCintaHechos((prev) => ({
                          ...prev,
                          [pasoCintaDgii]: true,
                        }));
                        if (pasoCintaDgii < pasosCinta.length - 1) {
                          setPasoCintaDgii((prev) => prev + 1);
                        }
                      }}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {pasosCintaHechos[pasoCintaDgii]
                        ? '✓ Realizado'
                        : '✓ Listo, siguiente paso →'}
                    </button>
                  </div>
                </div>

                {/* Tarjeta 1: Resumen limpio */}
                <div
                  className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-xs ${
                    vistaDivididaDgii && pasoCintaDgii >= 4 && pasoCintaDgii <= 6
                      ? 'order-1 ring-2 ring-blue-500/30'
                      : 'order-2'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          {resultado.esEnCero
                            ? `Declaración en 0 (${resultado.periodoLabel})`
                            : `Resumen IT-1 (${resultado.periodoLabel})`}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {perfil.nombreORazonSocial || perfil.rncOCedula}
                        </p>
                      </div>
                    </div>
                    <div className="no-print flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const filas = [
                            ['Tipo', 'NCF', 'Descripcion', 'RNC/Cedula', 'Fecha', 'Monto Neto', 'ITBIS', 'ITBIS Retenido', 'ISR Retenido'],
                            ...ventas.map((v) => [
                              'Venta',
                              v.ncf,
                              describirTipoNcf(v.ncf),
                              v.rncCliente,
                              v.fecha,
                              v.montoNeto.toFixed(2),
                              v.itbis.toFixed(2),
                              v.itbisRetenido.toFixed(2),
                              v.isrRetenido.toFixed(2),
                            ]),
                            ...compras.map((c) => [
                              'Compra',
                              c.ncf,
                              describirTipoNcf(c.ncf),
                              c.rncProveedor,
                              c.fecha,
                              c.montoNeto.toFixed(2),
                              c.itbis.toFixed(2),
                              '0.00',
                              '0.00',
                            ]),
                          ];
                          const csv = filas.map((f) => f.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
                          descargarArchivoTxt(`DGII_Resumen_${resultado.periodo}.csv`, csv);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        PDF
                      </button>
                    </div>
                  </div>

                  {!resultado.esEnCero && (
                    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div className="rounded-xl bg-slate-50 p-3">
                        <div className="text-[11px] text-slate-500">
                          ITBIS Cobrado
                        </div>
                        <div className="text-sm font-bold">
                          {formatearMoneda(resultado.itbisCobrado)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3">
                        <div className="text-[11px] text-slate-500">
                          Compras / Ret.
                        </div>
                        <div className="text-sm font-bold text-emerald-700">
                          -{' '}
                          {formatearMoneda(
                            resultado.itbisPagadoCompras +
                              resultado.totalItbisRetenidoTerceros +
                              resultado.saldoAFavorAplicado
                          )}
                        </div>
                      </div>
                      <div className="col-span-2 rounded-xl bg-blue-50 p-3 sm:col-span-1">
                        <div className="text-[11px] font-semibold text-blue-700">
                          Total a Pagar
                        </div>
                        <div className="text-base font-extrabold text-blue-900">
                          {formatearMoneda(resultado.itbisAPagar)}
                        </div>
                      </div>
                    </div>
                  )}

                  {resultado.ingresosSinRetencionIsr > 0 && (
                    <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>ISR que asumes tú (IR-1 anual):</strong>{' '}
                      {formatearMoneda(resultado.isrAsumidoEstimado)}
                    </p>
                  )}
                  {resultado.totalIsrRetenidoTerceros > 0 && (
                    <p className="mt-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                      <strong>Crédito de ISR retenido por clientes:</strong>{' '}
                      {formatearMoneda(resultado.totalIsrRetenidoTerceros)}
                    </p>
                  )}
                  {!resultado.esEnCero && (
                    <details className="no-print mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-semibold text-slate-700">
                        Espejo de Casillas DGII (Anexo A e IT-1)
                      </summary>
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-700">
                        <span>Anexo A · Casilla 1 (Neto):</span>
                        <strong className="text-right">{resultado.totalVentasNetas.toFixed(2)}</strong>
                        <span>Anexo A · Casilla 13 (Bruto):</span>
                        <strong className="text-right">{(resultado.totalVentasNetas + resultado.itbisCobrado).toFixed(2)}</strong>
                        <span>Anexo A · Casilla 20 (Ingresos):</span>
                        <strong className="text-right">{resultado.totalVentasNetas.toFixed(2)}</strong>
                        <span>Anexo A · Casilla 29 (Ret. 02-05):</span>
                        <strong className="text-right">{resultado.totalItbisRetenidoTerceros.toFixed(2)}</strong>
                        <span>IT-1 · Casilla 11 (Gravadas 18%):</span>
                        <strong className="text-right">{resultado.totalVentasNetas.toFixed(2)}</strong>
                        <span>IT-1 · Casilla 38 (Total a Pagar):</span>
                        <strong className="text-right text-blue-800">{resultado.itbisAPagar.toFixed(2)}</strong>
                        {calcularVencimientoPeriodo(resultado.periodo).diasPara20 < 0 &&
                          resultado.itbisAPagar > 0 && (
                            <>
                              <span className="text-red-700">Mora estimada (1 mes):</span>
                              <strong className="text-right text-red-700">
                                {formatearMoneda(calcularMoraDgii(resultado.itbisAPagar, 1).totalConMora)}
                              </strong>
                            </>
                          )}
                      </div>
                    </details>
                  )}
                </div>

                {/* Tarjeta 2: Comprobantes Electrónicos (e-CF) o Archivos 606/607 */}
                {!resultado.esEnCero && (
                  <div
                    className={`no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs ${
                      vistaDivididaDgii && pasoCintaDgii <= 3
                        ? 'order-1 ring-2 ring-emerald-500/30'
                        : 'order-3'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">
                      {ventas.every((v) => esComprobanteElectronico(v.ncf)) &&
                      compras.length === 0
                        ? 'Comprobantes Electrónicos (e-CF)'
                        : 'Archivos para subir en «Formatos de Envios»'}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {compras.length > 0 && (
                        <button
                          onClick={() =>
                            descargarArchivoTxt(
                              `606_${perfil.rncOCedula}_${resultado.periodo}.txt`,
                              resultado.txt606
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          606.txt
                        </button>
                      )}
                      {ventas.length > 0 &&
                        (resultado.ventasDetalladasCount ?? ventas.length) >
                          0 && (
                          <button
                            onClick={() =>
                              descargarArchivoTxt(
                                `607_${perfil.rncOCedula}_${resultado.periodo}.txt`,
                                resultado.txt607
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            607.txt
                          </button>
                        )}
                      {rutasCarpetas && window.dgiiDesktop && (
                        <>
                          {compras.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                window.dgiiDesktop?.abrirCarpeta(
                                  rutasCarpetas.carpetaCompra
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              COMPRA 606 {resultado.periodo}
                            </button>
                          )}
                          {ventas.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                window.dgiiDesktop?.abrirCarpeta(
                                  rutasCarpetas.carpetaVenta
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-900"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              VENTA 607 {resultado.periodo}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {compras.length === 0 && (
                      <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                        <strong>Sin facturas de compra:</strong> No tienes que
                        subir archivo <strong>606</strong> en «Enviar Archivos»
                        (si te corresponde reportarlo sin gastos, usa{' '}
                        <strong>Declaraciones en Cero → Formato 606</strong>).
                      </p>
                    )}
                    {ventas.length === 0 && (
                      <p className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-900">
                        <strong>Sin facturas de venta:</strong> No tienes que
                        subir archivo <strong>607</strong> en «Enviar Archivos»
                        (usa{' '}
                        <strong>Declaraciones en Cero → Formato 607</strong>).
                      </p>
                    )}
                    {resultado.resumenConsumo607 ? (
                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950">
                        <div className="font-bold text-emerald-900">
                          ✓ Marca la casilla «Facturas de Consumo menores de
                          RD$250,000» en el 607 y llena esto:
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                          <span>Cantidad NCFs Emitidos:</span>
                          <strong className="text-right">
                            {resultado.resumenConsumo607.cantidadNcf}
                          </strong>
                          <span>Total Monto Facturado:</span>
                          <strong className="text-right">
                            {resultado.resumenConsumo607.totalMontoFacturado.toFixed(
                              2
                            )}
                          </strong>
                          <span>Total ITBIS Facturado:</span>
                          <strong className="text-right">
                            {resultado.resumenConsumo607.totalItbisFacturado.toFixed(
                              2
                            )}
                          </strong>
                          {resultado.resumenConsumo607.efectivo > 0 && (
                            <>
                              <span>Efectivo:</span>
                              <strong className="text-right">
                                {resultado.resumenConsumo607.efectivo.toFixed(
                                  2
                                )}
                              </strong>
                            </>
                          )}
                          {resultado.resumenConsumo607.transferencia > 0 && (
                            <>
                              <span>Cheque / Transferencia:</span>
                              <strong className="text-right">
                                {resultado.resumenConsumo607.transferencia.toFixed(
                                  2
                                )}
                              </strong>
                            </>
                          )}
                          {resultado.resumenConsumo607.tarjeta > 0 && (
                            <>
                              <span>Tarjeta Débito / Crédito:</span>
                              <strong className="text-right">
                                {resultado.resumenConsumo607.tarjeta.toFixed(2)}
                              </strong>
                            </>
                          )}
                          {resultado.resumenConsumo607.credito > 0 && (
                            <>
                              <span>Venta a Crédito:</span>
                              <strong className="text-right">
                                {resultado.resumenConsumo607.credito.toFixed(2)}
                              </strong>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      ventas.length > 0 &&
                      (ventas.every((v) => esComprobanteElectronico(v.ncf)) ? (
                        <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
                          <strong>Facturas Electrónicas (e-CF):</strong> Tus
                          ventas (<code>E31/E32</code>) ya están en la DGII y{' '}
                          <strong>NO se envían en 607.txt</strong>. Si no
                          emitiste facturas tradicionales <code>B01/B02</code>,
                          presenta el 607 en{' '}
                          <strong>Declaraciones en Cero → Formato 607</strong> o
                          pasa directo al <strong>IT-1</strong>.
                        </p>
                      ) : (
                        <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                          <strong>
                            Casilla Facturas de Consumo (&lt; RD$250,000):
                          </strong>{' '}
                          Déjala <strong>DESMARCADA</strong> y pon{' '}
                          <strong>0</strong> en <em>Cantidad NCFs</em>,{' '}
                          <em>Total Monto Facturado</em> y{' '}
                          <em>Total ITBIS Facturado</em> (la DGII exige{' '}
                          <code>0</code> si no tienes consumo; tus{' '}
                          <code>B01</code> van en el <code>607.txt</code>).
                        </p>
                      ))
                    )}
                  </div>
                )}

                {/* Tarjeta 3: Pago en Banco */}
                {resultado.autorizacionPago ? (
                  <div
                    className={`rounded-2xl border-2 border-blue-200 bg-blue-50/80 p-4 shadow-xs ${
                      vistaDivididaDgii && pasoCintaDgii >= 7
                        ? 'order-1 ring-2 ring-blue-600/40'
                        : 'order-4'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-blue-950">
                      <span>
                        Pagar en Banco:{' '}
                        {formatearMoneda(resultado.autorizacionPago.montoTotal)}
                      </span>
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] text-blue-800">
                        Vence {resultado.autorizacionPago.fechaLimite}
                      </span>
                    </div>
                    <div className="mt-2.5 flex gap-2">
                      <input
                        type="text"
                        placeholder="Pega aquí tu Autorización de Pago de la DGII"
                        value={resultado.autorizacionPago.referenciaReal ?? ''}
                        onChange={(e) => {
                          const ref = limpiarAutorizacionBanco(e.target.value);
                          setResultado((prev) =>
                            prev && prev.autorizacionPago
                              ? {
                                  ...prev,
                                  autorizacionPago: {
                                    ...prev.autorizacionPago,
                                    referenciaReal: ref,
                                  },
                                }
                              : prev
                          );
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs outline-none"
                      />
                      {resultado.autorizacionPago.referenciaReal && (
                        <button
                          type="button"
                          onClick={() =>
                            copiar(
                              'auth',
                              resultado.autorizacionPago!.referenciaReal!
                            )
                          }
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {copiado === 'auth' ? '✓' : 'Copiar'}
                        </button>
                      )}
                    </div>
                    <div className="no-print mt-3 grid grid-cols-2 gap-2">
                      {BANCOS_RD.map((banco) => (
                        <button
                          key={banco.id}
                          type="button"
                          onClick={() =>
                            abrirBancoParaPagar(
                              banco,
                              resultado.autorizacionPago?.referenciaReal
                            )
                          }
                          className="flex items-center justify-between rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:border-blue-500"
                        >
                          <span>{banco.nombre}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-blue-600" />
                        </button>
                      ))}
                    </div>
                    <div className="no-print mt-2.5 flex items-center justify-between gap-2 border-t border-blue-200/70 pt-2.5">
                      <span className="text-[11px] text-blue-900">
                        {historial.find((h) => h.periodo === resultado.periodo)
                          ?.pagado
                          ? '✓ Pago registrado en historial'
                          : 'Número limpio sin guion para banco'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setHistorial((prev) =>
                              prev.map((h) =>
                                h.periodo === resultado.periodo
                                  ? {
                                      ...h,
                                      pagado: !h.pagado,
                                      autorizacionReferencia:
                                        resultado.autorizacionPago
                                          ?.referenciaReal,
                                    }
                                  : h
                              )
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            historial.find(
                              (h) => h.periodo === resultado.periodo
                            )?.pagado
                              ? 'bg-emerald-600 text-white'
                              : 'border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                          }`}
                        >
                          {historial.find((h) => h.periodo === resultado.periodo)
                            ?.pagado
                            ? '✓ Pagado'
                            : 'Marcar como Pagado'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const anio = Number(resultado.periodo.slice(0, 4)) || 2026;
                            const mes = Number(resultado.periodo.slice(4, 6)) || 11;
                            const proxAnio = mes === 12 ? anio + 1 : anio;
                            const proxMes = mes === 12 ? 1 : mes + 1;
                            const proxPeriodo = `${proxAnio}${String(proxMes).padStart(2, '0')}`;
                            setHistorial((prev) =>
                              prev.map((h) =>
                                h.periodo === resultado.periodo
                                  ? {
                                      ...h,
                                      pagado: true,
                                      autorizacionReferencia:
                                        resultado.autorizacionPago?.referenciaReal,
                                    }
                                  : h
                              )
                            );
                            setPerfil((p) => ({
                              ...p,
                              saldoAFavorAnterior: resultado.nuevoSaldoAFavor,
                            }));
                            setPeriodo(proxPeriodo);
                            setVentas([]);
                            setCompras([]);
                            setResultado(null);
                            setPasoCintaDgii(0);
                            setPasosCintaHechos({});
                            setPaso('perfil');
                          }}
                          className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          Cerrar mes y pasar al próximo →
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="order-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    No pagas nada este mes (RD$ 0.00). Sigue los 5 pasos del
                    cintillo arriba en la Oficina Virtual.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* COLUMNA DERECHA: OFICINA VIRTUAL DGII */}
          {vistaDivididaDgii && (
            <div className="no-print overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-16 lg:col-span-7">
              <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">
                <span className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-sky-400" />
                  Oficina Virtual DGII
                </span>
                <div className="flex items-center gap-2">
                  {esAppNativa && (
                    <>
                      <div className="flex items-center rounded-lg bg-slate-800 p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            const wv = webviewRef.current as
                              | (HTMLElement & {
                                  loadURL?: (u: string) => void;
                                })
                              | null;
                            wv?.loadURL?.('https://dgii.gov.do/ofv/');
                          }}
                          className="rounded p-1 text-slate-200 hover:bg-slate-700"
                          title="Ir al inicio de la Oficina Virtual DGII"
                        >
                          <Home className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const wv = webviewRef.current as
                              | (HTMLElement & {
                                  canGoBack?: () => boolean;
                                  goBack?: () => void;
                                })
                              | null;
                            if (wv?.canGoBack?.()) wv.goBack?.();
                          }}
                          className="rounded p-1 text-slate-200 hover:bg-slate-700"
                          title="Atrás en DGII"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const wv = webviewRef.current as
                              | (HTMLElement & {
                                  canGoForward?: () => boolean;
                                  goForward?: () => void;
                                })
                              | null;
                            if (wv?.canGoForward?.()) wv.goForward?.();
                          }}
                          className="rounded p-1 text-slate-200 hover:bg-slate-700"
                          title="Adelante en DGII"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const wv = webviewRef.current as
                            | (HTMLElement & { loadURL?: (u: string) => void })
                            | null;
                          wv?.loadURL?.('https://dgii.gov.do/OFV/msgNotificaciones.aspx');
                        }}
                        className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                        title="Revisar mensajes y notificaciones de la DGII"
                      >
                        Buzón DGII
                      </button>
                      <button
                        type="button"
                        onClick={autocompletarEnWebviewOfv}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        title="Completa automáticamente login, período o Resumen F.C. del 607"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {copiado === 'rellenado' ? '✓ Completado' : 'Auto-llenar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const wv = webviewRef.current as
                            | (HTMLElement & { reload?: () => void })
                            | null;
                          wv?.reload?.();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-600"
                        title="Recargar página de la DGII si se bloquea o queda en gris"
                      >
                        <RotateCw className="h-3 w-3" />
                        Recargar DGII
                      </button>
                    </>
                  )}
                  {!esAppNativa && (
                    <button
                      type="button"
                      onClick={() =>
                        window.open(
                          'https://dgii.gov.do/ofv/login.aspx',
                          'dgii_ofv',
                          'width=900,height=820,left=680,top=40'
                        )
                      }
                      className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold hover:bg-blue-500"
                    >
                      Ventana al lado
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setVistaDivididaDgii(false)}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  >
                    Cerrar
                  </button>
                </div>
              </div>

              {esAppNativa ? (
                <webview
                  ref={webviewRef}
                  src="https://dgii.gov.do/ofv/login.aspx"
                  allowpopups={'true' as unknown as boolean}
                  className="h-[74vh] w-full bg-white"
                />
              ) : (
                <>
                  <iframe
                    src="https://dgii.gov.do/ofv/login.aspx"
                    title="Oficina Virtual DGII"
                    className="h-[68vh] w-full border-0 bg-slate-50"
                  />
                  <div className="border-t border-slate-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-900">
                    Si el navegador web bloquea el recuadro, usa{' '}
                    <strong>«Ventana al lado»</strong> o abre la app de
                    escritorio <strong>DGII Fácil</strong>.
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      <ModalVerificacion
        abierto={modalVerificacionAbierto}
        verificando={verificandoFacturas}
        hallazgos={hallazgosFacturas}
        onCerrar={() => setModalVerificacionAbierto(false)}
        onRepararTodo={async () => {
          const mapa = new Map(hallazgosFacturas.map((h) => [h.id, h.reparaciones ?? []]));
          const fechaDefault = `${periodo.slice(0, 4)}-${periodo.slice(4, 6)}-15`;
          const nuevasVentas = ventas
            .filter((v) => !(mapa.get(v.id) ?? []).includes('eliminar_duplicado'))
            .map((v) => {
              const reps = mapa.get(v.id) ?? [];
              return {
                ...v,
                ncf: reps.includes('limpiar_ncf') ? v.ncf.replace(/[\s-]/g, '').toUpperCase() : v.ncf,
                fecha: reps.includes('ajustar_fecha') ? fechaDefault : v.fecha,
              };
            });
          const nuevasCompras = compras
            .filter((c) => !(mapa.get(c.id) ?? []).includes('eliminar_duplicado'))
            .map((c) => {
              const reps = mapa.get(c.id) ?? [];
              const quitarItbis = reps.includes('quitar_itbis_consumo');
              return {
                ...c,
                ncf: reps.includes('limpiar_ncf') ? c.ncf.replace(/[\s-]/g, '').toUpperCase() : c.ncf,
                fecha: reps.includes('ajustar_fecha') ? fechaDefault : c.fecha,
                aplicaItbis: quitarItbis ? false : c.aplicaItbis,
                itbis: quitarItbis ? 0 : c.itbis,
              };
            });
          setVentas(nuevasVentas);
          setCompras(nuevasCompras);
          setVerificandoFacturas(true);
          try {
            const recheck = await verificarFacturasAntesDeRecibo(nuevasVentas, nuevasCompras, periodo);
            setHallazgosFacturas(recheck);
          } finally {
            setVerificandoFacturas(false);
          }
        }}
        onConfirmarContinuar={presentarDeclaracion}
      />
    </div>
  );
}
