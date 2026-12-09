import Foundation

public enum DgiiEngine {
    public static func limpiarDigitos(_ valor: String) -> String {
        valor.filter(\.isNumber)
    }

    public static func validarRncOCedula(_ raw: String) -> (valido: Bool, tipo: String, mensaje: String) {
        let digits = limpiarDigitos(raw).compactMap { Int(String($0)) }
        if digits.count == 9 {
            let pesos = [7, 9, 8, 6, 5, 4, 3, 2]
            let suma = zip(digits.prefix(8), pesos).reduce(0) { $0 + $1.0 * $1.1 }
            let resto = suma % 11
            let verificador = resto == 0 ? 2 : (resto == 1 ? 1 : 11 - resto)
            let ok = verificador == digits[8]
            return (ok, "RNC", ok ? "RNC válido" : "Dígito verificador de RNC incorrecto")
        }
        if digits.count == 11 {
            var suma = 0
            for i in 0..<10 {
                let mult = i % 2 == 0 ? 1 : 2
                var prod = digits[i] * mult
                if prod >= 10 { prod = (prod / 10) + (prod % 10) }
                suma += prod
            }
            let verificador = (10 - (suma % 10)) % 10
            let ok = verificador == digits[10]
            return (ok, "Cédula", ok ? "Cédula válida" : "Dígito verificador de Cédula incorrecto")
        }
        return (false, "Inválido", "Debe tener 9 dígitos (RNC) u 11 dígitos (Cédula)")
    }

    public static func esComprobanteElectronico(_ ncf: String) -> Bool {
        let trimmed = ncf.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard trimmed.count >= 3, trimmed.hasPrefix("E") else { return false }
        return trimmed.dropFirst().prefix(2).allSatisfy(\.isNumber)
    }

    public static func esNotaCredito(_ ncf: String) -> Bool {
        let clean = ncf.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return clean.hasPrefix("E34") || clean.hasPrefix("B04")
    }

    public static func esGubernamental(_ ncf: String) -> Bool {
        let clean = ncf.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return clean.hasPrefix("E45") || clean.hasPrefix("B15")
    }

    public static func limpiarAutorizacionBanco(_ raw: String) -> String {
        let antesGuion = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: "-")
            .first ?? ""
        return limpiarDigitos(antesGuion)
    }

    public static func calcularVencimientoPeriodo(_ periodo: String) -> (fecha15: String, fecha20: String, diasPara20: Int) {
        let anio = Int(periodo.prefix(4)) ?? 2026
        let mes = Int(periodo.dropFirst(4).prefix(2)) ?? 11
        let mesSig = mes == 12 ? 1 : mes + 1
        let anioSig = mes == 12 ? anio + 1 : anio
        let fecha15 = String(format: "15/%02d/%04d", mesSig, anioSig)
        let fecha20 = String(format: "20/%02d/%04d", mesSig, anioSig)
        var comp = DateComponents()
        comp.year = anioSig
        comp.month = mesSig
        comp.day = 20
        let limite = Calendar.current.date(from: comp) ?? Date()
        let dias = Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: Date()), to: limite).day ?? 0
        return (fecha15, fecha20, dias)
    }

    public static func procesarDeclaracionMensual(
        perfil: PerfilContribuyente,
        periodo: String,
        periodoLabel: String,
        ventas: [RegistroVenta],
        compras: [RegistroCompra]
    ) -> ResultadoDeclaracion {
        let esEnCero = ventas.isEmpty && compras.isEmpty
        let totalVentasNetas = ventas.reduce(0.0) { $0 + $1.montoNeto * (esNotaCredito($1.ncf) ? -1 : 1) }
        let itbisCobrado = ventas.reduce(0.0) { $0 + $1.itbis * (esNotaCredito($1.ncf) ? -1 : 1) }
        let totalItbisRetenido = ventas.reduce(0.0) { $0 + $1.itbisRetenido }
        let totalIsrRetenido = ventas.reduce(0.0) { $0 + $1.isrRetenido }
        let totalComprasNetas = compras.reduce(0.0) { $0 + $1.montoNeto }
        let itbisPagadoCompras = compras.reduce(0.0) { $0 + $1.itbis }

        let difBruta = itbisCobrado - itbisPagadoCompras - totalItbisRetenido
        let saldoAplicado = difBruta > 0 ? min(difBruta, perfil.saldoAFavorAnterior) : 0
        let neto = difBruta - saldoAplicado
        let itbisAPagar = neto > 0 ? (neto * 100).rounded() / 100 : 0
        let nuevoSaldo = neto < 0
            ? ((perfil.saldoAFavorAnterior + abs(difBruta)) * 100).rounded() / 100
            : ((perfil.saldoAFavorAnterior - saldoAplicado) * 100).rounded() / 100

        let venc = calcularVencimientoPeriodo(periodo)

        return ResultadoDeclaracion(
            periodo: periodo,
            periodoLabel: periodoLabel,
            esEnCero: esEnCero,
            totalVentasNetas: totalVentasNetas,
            itbisCobrado: itbisCobrado,
            totalItbisRetenidoTerceros: totalItbisRetenido,
            totalIsrRetenidoTerceros: totalIsrRetenido,
            totalComprasNetas: totalComprasNetas,
            itbisPagadoCompras: itbisPagadoCompras,
            saldoAFavorAplicado: saldoAplicado,
            itbisAPagar: itbisAPagar,
            nuevoSaldoAFavor: nuevoSaldo,
            fechaLimite: venc.fecha20,
            autorizacionReferencia: "",
            pagado: false
        )
    }

    public static func calcularIr1Anual(ingresos: Double, gastos: Double, isrRetenido: Double) -> (rentaNeta: Double, impuesto: Double, aPagar: Double, saldoAFavor: Double) {
        let neta = max(0, ingresos - gastos)
        let imp: Double
        if neta > 867_123 {
            imp = 79_776 + (neta - 867_123) * 0.25
        } else if neta > 624_329 {
            imp = 31_216 + (neta - 624_329) * 0.20
        } else if neta > 416_220 {
            imp = (neta - 416_220) * 0.15
        } else {
            imp = 0
        }
        let impRound = (imp * 100).rounded() / 100
        let diff = impRound - isrRetenido
        return (neta, impRound, diff > 0 ? (diff * 100).rounded() / 100 : 0, diff < 0 ? (abs(diff) * 100).rounded() / 100 : 0)
    }

    public static func calcularIr17Mensual(alquileres: Double, honorarios: Double, premios: Double) -> Double {
        ((alquileres * 0.10 + honorarios * 0.10 + premios * 0.25) * 100).rounded() / 100
    }

    public static func calcularRstAnual(ingresosBrutos: Double, esServicios: Bool) -> Double {
        let tasa = esServicios ? 0.07 : 0.025
        return (max(0, ingresosBrutos) * tasa * 100).rounded() / 100
    }

    public static func describirTipoNcf(_ ncf: String) -> String {
        switch String(ncf.trimmingCharacters(in: .whitespacesAndNewlines).uppercased().prefix(3)) {
        case "E31": return "Crédito Fiscal Electrónico (e-CF)"
        case "E32": return "Consumo Electrónico (e-CF)"
        case "E33": return "Nota de Débito Electrónica"
        case "E34": return "Nota de Crédito Electrónica (resta)"
        case "E41": return "Compras Electrónico"
        case "E43": return "Gastos Menores Electrónico"
        case "E44": return "Regímenes Especiales Electrónico"
        case "E45": return "Gubernamental Electrónico"
        default: return "Comprobante Fiscal"
        }
    }

    public static func calcularMoraDgii(impuestoBase: Double, mesesAtraso: Int) -> (recargo: Double, interes: Double, totalConMora: Double) {
        guard impuestoBase > 0, mesesAtraso > 0 else { return (0, 0, impuestoBase) }
        let pctRec = 0.10 + Double(max(0, mesesAtraso - 1)) * 0.04
        let pctInt = Double(mesesAtraso) * 0.011
        let rec = (impuestoBase * pctRec * 100).rounded() / 100
        let intVal = (impuestoBase * pctInt * 100).rounded() / 100
        return (rec, intVal, ((impuestoBase + rec + intVal) * 100).rounded() / 100)
    }

    public static func formatearMoneda(_ monto: Double) -> String {
        let fmt = NumberFormatter()
        fmt.numberStyle = .currency
        fmt.currencySymbol = "RD$"
        fmt.locale = Locale(identifier: "es_DO")
        fmt.minimumFractionDigits = 2
        fmt.maximumFractionDigits = 2
        return fmt.string(from: NSNumber(value: monto)) ?? String(format: "RD$%.2f", monto)
    }
}
