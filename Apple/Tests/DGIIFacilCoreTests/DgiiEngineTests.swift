import Testing
@testable import DGIIFacilCore

@Test func validaCedulaYRncDominicanos() {
    let cedula = DgiiEngine.validarRncOCedula("05300286761")
    #expect(cedula.valido)
    #expect(cedula.tipo == "Cédula")

    let invalido = DgiiEngine.validarRncOCedula("12345")
    #expect(!invalido.valido)
}

@Test func limpiaAutorizacionBancoSinGuion() {
    #expect(DgiiEngine.limpiarAutorizacionBanco("26015622305-4") == "26015622305")
    #expect(DgiiEngine.limpiarAutorizacionBanco(" 26015622305 ") == "26015622305")
}

@Test func calculaIt1ConRetencionesYNotaCredito() {
    let ventas = [
        RegistroVenta(rncCliente: "132358511", nombreCliente: "FUDGO", ncf: "E310000000003", fecha: "2026-11-30", montoNeto: 100, itbis: 18, itbisRetenido: 0),
        RegistroVenta(rncCliente: "130574626", nombreCliente: "CLIENTE", ncf: "E310000000001", fecha: "2026-11-16", montoNeto: 34000, itbis: 6120, itbisRetenido: 6120),
    ]
    let res = DgiiEngine.procesarDeclaracionMensual(
        perfil: PerfilContribuyente(rncOCedula: "05300286761", nombreORazonSocial: "DANILO"),
        periodo: "202611",
        periodoLabel: "Noviembre 2026",
        ventas: ventas,
        compras: []
    )
    #expect(res.itbisCobrado == 6138)
    #expect(res.totalItbisRetenidoTerceros == 6120)
    #expect(res.itbisAPagar == 18)

    // Nota de crédito E34 resta del total
    let conNc = ventas + [
        RegistroVenta(rncCliente: "132358511", nombreCliente: "NC", ncf: "E340000000001", fecha: "2026-11-30", montoNeto: 100, itbis: 18, itbisRetenido: 0)
    ]
    let resNc = DgiiEngine.procesarDeclaracionMensual(
        perfil: PerfilContribuyente(), periodo: "202611", periodoLabel: "Noviembre 2026", ventas: conNc, compras: []
    )
    #expect(resNc.itbisAPagar == 0)
}

@Test func calculaMoraEIr1Anual() {
    let mora = DgiiEngine.calcularMoraDgii(impuestoBase: 1000, mesesAtraso: 1)
    #expect(mora.recargo == 100)
    #expect(mora.interes == 11)
    #expect(mora.totalConMora == 1111)

    let ir1 = DgiiEngine.calcularIr1Anual(ingresos: 500_000, gastos: 0, isrRetenido: 0)
    #expect(ir1.aPagar > 0)
}
