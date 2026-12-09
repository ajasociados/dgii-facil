package do.dgiifacil.app

import java.text.NumberFormat
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

enum class FormaPago607(val label: String) {
    EFECTIVO("Efectivo"),
    TRANSFERENCIA("Transferencia"),
    TARJETA("Tarjeta"),
    CREDITO("Crédito"),
}

data class RegistroVenta(
    val id: String,
    val ncf: String,
    val montoNeto: Double,
    val itbis: Double,
    val itbisRetenido: Double = 0.0,
    val isrRetenido: Double = 0.0,
    val formaPago: FormaPago607 = FormaPago607.TRANSFERENCIA,
)

data class RegistroCompra(
    val id: String,
    val ncf: String,
    val montoNeto: Double,
    val itbis: Double,
)

data class ResultadoDeclaracion(
    val periodo: String,
    val periodoLabel: String,
    val esEnCero: Boolean,
    val totalVentasNetas: Double,
    val itbisCobrado: Double,
    val totalItbisRetenidoTerceros: Double,
    val totalComprasNetas: Double,
    val itbisPagadoCompras: Double,
    val saldoAFavorAplicado: Double,
    val itbisAPagar: Double,
    val nuevoSaldoAFavor: Double,
    val fechaLimite: String,
)

data class BancoRD(
    val id: String,
    val nombre: String,
    val webUrl: String,
    val androidPackage: String,
)

object DgiiEngine {
    val bancosRD = listOf(
        BancoRD("banreservas", "Banreservas", "https://www.banreservas.com", "com.banreservas.appbanreservas"),
        BancoRD("popular", "Banco Popular", "https://www.popularenlinea.com", "com.popular.app"),
        BancoRD("bhd", "Banco BHD", "https://www.bhd.com.do", "com.bhdleon.mobile"),
        BancoRD("scotiabank", "Scotiabank", "https://do.scotiabank.com", "com.scotiabank.mobile.do"),
    )

    fun limpiarDigitos(raw: String): String = raw.filter { it.isDigit() }

    fun limpiarAutorizacionBanco(raw: String): String =
        limpiarDigitos(raw.trim().substringBefore("-"))

    fun esComprobanteElectronico(ncf: String): Boolean {
        val t = ncf.trim().uppercase()
        return t.length >= 3 && t.startsWith("E") && t[1].isDigit() && t[2].isDigit()
    }

    fun esNotaCredito(ncf: String): Boolean {
        val t = ncf.trim().uppercase()
        return t.startsWith("E34") || t.startsWith("B04")
    }

    fun esGubernamental(ncf: String): Boolean {
        val t = ncf.trim().uppercase()
        return t.startsWith("E45") || t.startsWith("B15")
    }

    fun calcularVencimientoPeriodo(periodo: String): Triple<String, String, Long> {
        val anio = periodo.take(4).toIntOrNull() ?: 2026
        val mes = periodo.drop(4).take(2).toIntOrNull() ?: 11
        val mesSig = if (mes == 12) 1 else mes + 1
        val anioSig = if (mes == 12) anio + 1 else anio
        val fecha15 = "15/%02d/%04d".format(mesSig, anioSig)
        val fecha20 = "20/%02d/%04d".format(mesSig, anioSig)
        val limite = LocalDate.of(anioSig, mesSig, 20)
        val dias = ChronoUnit.DAYS.between(LocalDate.now(), limite)
        return Triple(fecha15, fecha20, dias)
    }

    fun procesarDeclaracionMensual(
        periodo: String,
        periodoLabel: String,
        saldoAFavorAnterior: Double,
        ventas: List<RegistroVenta>,
        compras: List<RegistroCompra>,
    ): ResultadoDeclaracion {
        val esEnCero = ventas.isEmpty() && compras.isEmpty()
        val totalVentasNetas = ventas.sumOf { it.montoNeto * if (esNotaCredito(it.ncf)) -1 else 1 }
        val itbisCobrado = ventas.sumOf { it.itbis * if (esNotaCredito(it.ncf)) -1 else 1 }
        val totalRet = ventas.sumOf { it.itbisRetenido }
        val totalComprasNetas = compras.sumOf { it.montoNeto }
        val itbisCompras = compras.sumOf { it.itbis }

        val difBruta = itbisCobrado - itbisCompras - totalRet
        val saldoAplicado = if (difBruta > 0) min(difBruta, saldoAFavorAnterior) else 0.0
        val neto = difBruta - saldoAplicado
        val aPagar = if (neto > 0) (neto * 100.0).roundToLong() / 100.0 else 0.0
        val nuevoSaldo = if (neto < 0) {
            ((saldoAFavorAnterior + abs(difBruta)) * 100.0).roundToLong() / 100.0
        } else {
            ((saldoAFavorAnterior - saldoAplicado) * 100.0).roundToLong() / 100.0
        }
        val (_, fecha20, _) = calcularVencimientoPeriodo(periodo)

        return ResultadoDeclaracion(
            periodo = periodo,
            periodoLabel = periodoLabel,
            esEnCero = esEnCero,
            totalVentasNetas = totalVentasNetas,
            itbisCobrado = itbisCobrado,
            totalItbisRetenidoTerceros = totalRet,
            totalComprasNetas = totalComprasNetas,
            itbisPagadoCompras = itbisCompras,
            saldoAFavorAplicado = saldoAplicado,
            itbisAPagar = aPagar,
            nuevoSaldoAFavor = nuevoSaldo,
            fechaLimite = fecha20,
        )
    }

    fun calcularIr1Anual(ingresos: Double, gastos: Double, isrRetenido: Double): Pair<Double, Double> {
        val neta = max(0.0, ingresos - gastos)
        val imp = when {
            neta > 867_123.0 -> 79_776.0 + (neta - 867_123.0) * 0.25
            neta > 624_329.0 -> 31_216.0 + (neta - 624_329.0) * 0.20
            neta > 416_220.0 -> (neta - 416_220.0) * 0.15
            else -> 0.0
        }
        val diff = ((imp * 100.0).roundToLong() / 100.0) - isrRetenido
        return Pair(max(0.0, diff), max(0.0, -diff))
    }

    fun calcularMoraDgii(impuestoBase: Double, mesesAtraso: Int): Triple<Double, Double, Double> {
        if (impuestoBase <= 0 || mesesAtraso <= 0) return Triple(0.0, 0.0, impuestoBase)
        val pctRec = 0.10 + max(0, mesesAtraso - 1) * 0.04
        val pctInt = mesesAtraso * 0.011
        val rec = (impuestoBase * pctRec * 100.0).roundToLong() / 100.0
        val intVal = (impuestoBase * pctInt * 100.0).roundToLong() / 100.0
        return Triple(rec, intVal, ((impuestoBase + rec + intVal) * 100.0).roundToLong() / 100.0)
    }

    fun describirTipoNcf(ncf: String): String = when (ncf.trim().uppercase().take(3)) {
        "E31" -> "Crédito Fiscal Electrónico (e-CF)"
        "E32" -> "Consumo Electrónico (e-CF)"
        "E33" -> "Nota de Débito Electrónica"
        "E34" -> "Nota de Crédito Electrónica (resta)"
        "E41" -> "Compras Electrónico"
        "E43" -> "Gastos Menores Electrónico"
        else -> "Comprobante Fiscal"
    }

    fun formatearMoneda(monto: Double): String {
        val fmt = NumberFormat.getCurrencyInstance(Locale("es", "DO"))
        return fmt.format(monto)
    }
}
