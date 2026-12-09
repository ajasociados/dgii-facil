import Foundation

public enum FormaPago607: String, Codable, CaseIterable, Sendable {
    case efectivo
    case transferencia
    case tarjeta
    case credito

    public var label: String {
        switch self {
        case .efectivo: return "Efectivo"
        case .transferencia: return "Transferencia"
        case .tarjeta: return "Tarjeta"
        case .credito: return "Crédito"
        }
    }
}

public struct PerfilContribuyente: Codable, Sendable {
    public var rncOCedula: String
    public var nombreORazonSocial: String
    public var saldoAFavorAnterior: Double

    public init(
        rncOCedula: String = "",
        nombreORazonSocial: String = "",
        saldoAFavorAnterior: Double = 0
    ) {
        self.rncOCedula = rncOCedula
        self.nombreORazonSocial = nombreORazonSocial
        self.saldoAFavorAnterior = saldoAFavorAnterior
    }
}

public struct RegistroVenta: Identifiable, Codable, Sendable {
    public let id: UUID
    public var rncCliente: String
    public var nombreCliente: String
    public var ncf: String
    public var fecha: String // YYYY-MM-DD
    public var montoNeto: Double
    public var aplicaItbis: Bool
    public var itbis: Double
    public var itbisRetenido: Double
    public var isrRetenido: Double
    public var formaPago: FormaPago607

    public init(
        id: UUID = UUID(),
        rncCliente: String,
        nombreCliente: String,
        ncf: String,
        fecha: String,
        montoNeto: Double,
        aplicaItbis: Bool = true,
        itbis: Double,
        itbisRetenido: Double = 0,
        isrRetenido: Double = 0,
        formaPago: FormaPago607 = .transferencia
    ) {
        self.id = id
        self.rncCliente = rncCliente
        self.nombreCliente = nombreCliente
        self.ncf = ncf
        self.fecha = fecha
        self.montoNeto = montoNeto
        self.aplicaItbis = aplicaItbis
        self.itbis = itbis
        self.itbisRetenido = itbisRetenido
        self.isrRetenido = isrRetenido
        self.formaPago = formaPago
    }
}

public struct RegistroCompra: Identifiable, Codable, Sendable {
    public let id: UUID
    public var rncProveedor: String
    public var nombreProveedor: String
    public var ncf: String
    public var fecha: String // YYYY-MM-DD
    public var tipoGasto: String
    public var montoNeto: Double
    public var aplicaItbis: Bool
    public var itbis: Double

    public init(
        id: UUID = UUID(),
        rncProveedor: String,
        nombreProveedor: String,
        ncf: String,
        fecha: String,
        tipoGasto: String = "02",
        montoNeto: Double,
        aplicaItbis: Bool = true,
        itbis: Double
    ) {
        self.id = id
        self.rncProveedor = rncProveedor
        self.nombreProveedor = nombreProveedor
        self.ncf = ncf
        self.fecha = fecha
        self.tipoGasto = tipoGasto
        self.montoNeto = montoNeto
        self.aplicaItbis = aplicaItbis
        self.itbis = itbis
    }
}

public struct ResultadoDeclaracion: Codable, Sendable {
    public var periodo: String
    public var periodoLabel: String
    public var esEnCero: Bool
    public var totalVentasNetas: Double
    public var itbisCobrado: Double
    public var totalItbisRetenidoTerceros: Double
    public var totalIsrRetenidoTerceros: Double
    public var totalComprasNetas: Double
    public var itbisPagadoCompras: Double
    public var saldoAFavorAplicado: Double
    public var itbisAPagar: Double
    public var nuevoSaldoAFavor: Double
    public var fechaLimite: String
    public var autorizacionReferencia: String
    public var pagado: Bool
}

public struct BancoRD: Identifiable, Sendable {
    public let id: String
    public let nombre: String
    public let webURL: URL
}

public let bancosRD: [BancoRD] = [
    BancoRD(id: "banreservas", nombre: "Banreservas", webURL: URL(string: "https://www.banreservas.com")!),
    BancoRD(id: "popular", nombre: "Banco Popular", webURL: URL(string: "https://www.popularenlinea.com")!),
    BancoRD(id: "bhd", nombre: "Banco BHD", webURL: URL(string: "https://www.bhd.com.do")!),
    BancoRD(id: "scotiabank", nombre: "Scotiabank", webURL: URL(string: "https://do.scotiabank.com")!),
]
