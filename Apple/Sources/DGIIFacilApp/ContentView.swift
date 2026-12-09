import SwiftUI
#if canImport(DGIIFacilCore)
import DGIIFacilCore
#endif

enum PasoApp: Int, CaseIterable {
    case datos = 0
    case mes = 1
    case listo = 2

    var titulo: String {
        switch self {
        case .datos: return "1. Datos"
        case .mes: return "2. Tu Mes"
        case .listo: return "3. Pagar"
        }
    }
}

struct PasoGuia: Identifiable {
    let id = UUID()
    let titulo: String
    let detalle: String
    let url: String?
}

public struct ContentView: View {
    @State private var paso: PasoApp = .datos
    @State private var periodo: String = "202611"
    @State private var perfil = PerfilContribuyente()
    @State private var ventas: [RegistroVenta] = []
    @State private var compras: [RegistroCompra] = []
    @State private var resultado: ResultadoDeclaracion?
    @State private var mostrarOfv = false
    @State private var pasoCinta = 0
    @State private var pasosHechos: Set<Int> = []

    // Nuevo ingreso / gasto
    @State private var nuevaVentaNcf = "E310000000001"
    @State private var nuevaVentaMonto = ""
    @State private var nuevaVentaRet = false
    @State private var nuevaVentaPago: FormaPago607 = .transferencia
    @State private var nuevaCompraNcf = "E310000000001"
    @State private var nuevaCompraMonto = ""

    // Calculadoras adicionales
    @State private var mostrarOtrosImpuestos = false
    @State private var ir1Ingresos = ""
    @State private var ir1Gastos = ""
    @State private var ir1Retenido = ""

    @StateObject private var webController = DgiiWebController()

    private let periodos = [
        ("202703", "Marzo 2027"),
        ("202702", "Febrero 2027"),
        ("202701", "Enero 2027"),
        ("202612", "Diciembre 2026"),
        ("202611", "Noviembre 2026"),
        ("202610", "Octubre 2026"),
        ("202609", "Septiembre 2026"),
    ]

    private var periodoLabel: String {
        periodos.first(where: { $0.0 == periodo })?.1 ?? periodo
    }

    private var bgColor: Color {
        #if os(iOS)
        return Color(.systemGroupedBackground)
        #else
        return Color(nsColor: .windowBackgroundColor)
        #endif
    }

    private var cardBg: Color {
        #if os(iOS)
        return Color(.secondarySystemGroupedBackground)
        #else
        return Color(nsColor: .controlBackgroundColor)
        #endif
    }

    private var pasosCinta: [PasoGuia] {
        let total = resultado?.itbisAPagar ?? 0
        if resultado?.esEnCero == true {
            return [
                PasoGuia(titulo: "1. Inicia sesión", detalle: "Pon tu Usuario y Clave en la DGII.", url: "https://dgii.gov.do/ofv/login.aspx"),
                PasoGuia(titulo: "2. Declaraciones en Cero", detalle: "Menú izquierdo → Declaraciones Juradas → Declaraciones en Cero.", url: "https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx"),
                PasoGuia(titulo: "3. Elige formato", detalle: "Elige ITBIS, 606 o 607, verifica el período \(periodo) y dale a Presentar.", url: "https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx"),
            ]
        }
        return [
            PasoGuia(titulo: "1. Inicia sesión", detalle: "Pon tu Usuario y Clave en la DGII.", url: "https://dgii.gov.do/ofv/login.aspx"),
            PasoGuia(titulo: "2. 606/607 en Cero (e-CF)", detalle: "Tus E31/E32 ya están en la DGII. Presenta 606 y 607 en Declaraciones en Cero (\(periodo)).", url: "https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx"),
            PasoGuia(titulo: "3. Menú IT-1", detalle: "Declaración Interactiva → IT1, Año \(periodo.prefix(4)), Mes \(periodo.dropFirst(4)) → Continuar.", url: "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia(titulo: "4. Abre y envía ITA", detalle: "En ANEXOS REQUERIDOS entra a ITA, pon Token Digital, toca Auto-llenar y Enviar Documento.", url: "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia(titulo: "5. Abre y envía IT1", detalle: "En FORMULARIO PRINCIPAL entra a IT1, toca Auto-llenar (Casilla 11), verifica \(DgiiEngine.formatearMoneda(total)) y envía.", url: "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia(titulo: "6. Busca Autorización", detalle: "Consultas → Autorizaciones de Pago (Vigentes). Copia el número sin guion.", url: "https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx"),
            PasoGuia(titulo: "7. Paga en tu Banco", detalle: "Pega tu autorización limpia abajo y abre tu banco para pagar \(DgiiEngine.formatearMoneda(total)).", url: nil),
            PasoGuia(titulo: "8. Verifica pago en DGII", detalle: "Vuelve a Autorizaciones de Pago → Estado Utilizadas → Buscar para confirmar.", url: "https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx"),
        ]
    }

    public init() {}

    public var body: some View {
        #if os(macOS)
        HStack(spacing: 0) {
            mainWizard
                .frame(minWidth: 440, maxWidth: mostrarOfv ? 520 : .infinity)
            if mostrarOfv {
                Divider()
                ofvPanel
                    .frame(minWidth: 500)
            }
        }
        .background(bgColor)
        #else
        NavigationStack {
            mainWizard
                .navigationTitle("DGII Fácil")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { paso = .datos } label: {
                            Image(systemName: "house.fill")
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        HStack(spacing: 8) {
                            Menu {
                                Picker("Período", selection: $periodo) {
                                    ForEach(periodos, id: \.0) { item in
                                        Text(item.1).tag(item.0)
                                    }
                                }
                                Button("Limpiar todo", role: .destructive) { limpiarTodo() }
                            } label: {
                                Label(periodoLabel, systemImage: "calendar")
                                    .font(.caption.bold())
                            }
                            Button {
                                mostrarOfv = true
                            } label: {
                                Text("DGII")
                                    .font(.caption.bold())
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 5)
                                    .background(Color.blue)
                                    .foregroundColor(.white)
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }
                .sheet(isPresented: $mostrarOfv) {
                    VStack(spacing: 0) {
                        if resultado != nil && paso == .listo {
                            cintilloGuia
                        }
                        ofvPanel
                    }
                }
        }
        #endif
    }

    private var mainWizard: some View {
        VStack(spacing: 0) {
            #if os(macOS)
            topHeaderMac
            #endif
            if resultado != nil && paso == .listo {
                cintilloGuia
            }
            ScrollView {
                VStack(spacing: 14) {
                    stepIndicator
                    switch paso {
                    case .datos: paso1View
                    case .mes: paso2View
                    case .listo: paso3View
                    }
                }
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
                .padding()
            }
        }
        .background(bgColor)
    }

    private var topHeaderMac: some View {
        HStack(spacing: 10) {
            Button { paso = .datos } label: { Image(systemName: "house.fill") }
                .buttonStyle(.bordered)
                .help("Volver al inicio (Paso 1)")
            Label("DGII Fácil", systemImage: "building.columns.fill")
                .font(.headline)
                .foregroundColor(.blue)
            Spacer()
            Picker("Período", selection: $periodo) {
                ForEach(periodos, id: \.0) { item in
                    Text(item.1).tag(item.0)
                }
            }
            .frame(maxWidth: 160)
            Button("Limpiar") { limpiarTodo() }
                .buttonStyle(.bordered)
            Button(mostrarOfv ? "Cerrar DGII" : "Oficina Virtual") {
                mostrarOfv.toggle()
            }
            .buttonStyle(.borderedProminent)
        }
        .padding(.horizontal)
        .padding(.vertical, 10)
        .background(cardBg)
    }

    private var cintilloGuia: some View {
        let actual = pasosCinta[min(pasoCinta, pasosCinta.count - 1)]
        return VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(Array(pasosCinta.enumerated()), id: \.offset) { idx, item in
                        Button {
                            pasoCinta = idx
                        } label: {
                            Text((pasosHechos.contains(idx) ? "✓ " : "") + item.titulo)
                                .font(.caption2.bold())
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(idx == pasoCinta ? Color.blue : (pasosHechos.contains(idx) ? Color.green.opacity(0.2) : cardBg))
                                .foregroundColor(idx == pasoCinta ? .white : .primary)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            Text(actual.detalle)
                .font(.caption.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                if let url = actual.url {
                    Button {
                        mostrarOfv = true
                        webController.load(urlString: url)
                    } label: {
                        Label("Ir en DGII", systemImage: "arrow.up.right.square")
                            .font(.caption.bold())
                    }
                    .buttonStyle(.borderedProminent)
                }
                Button {
                    pasosHechos.insert(pasoCinta)
                    if pasoCinta < pasosCinta.count - 1 { pasoCinta += 1 }
                } label: {
                    Text(pasosHechos.contains(pasoCinta) ? "✓ Realizado" : "✓ Listo, siguiente →")
                        .font(.caption.bold())
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
            }
        }
        .padding(12)
        .background(Color.blue.opacity(0.09))
    }

    private var stepIndicator: some View {
        HStack(spacing: 6) {
            ForEach(PasoApp.allCases, id: \.rawValue) { p in
                Button {
                    if p != .listo || resultado != nil { paso = p }
                } label: {
                    Text(p.titulo)
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 9)
                        .background(paso == p ? Color.blue : cardBg)
                        .foregroundColor(paso == p ? .white : .primary)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var paso1View: some View {
        let venc = DgiiEngine.calcularVencimientoPeriodo(periodo)
        let rncVal = DgiiEngine.validarRncOCedula(perfil.rncOCedula)
        return VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("¿Quién declara hoy?")
                            .font(.title3.bold())
                        Text("Fácil, rápido y guiado paso a paso.")
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                    Spacer()
                    Text("Vence \(venc.fecha20)")
                        .font(.caption2.bold())
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(Color.orange.opacity(0.16))
                        .foregroundColor(.orange)
                        .clipShape(Capsule())
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text("RNC o Cédula")
                        .font(.caption.bold())
                        .foregroundColor(.secondary)
                    TextField("Ej. 05300286761", text: $perfil.rncOCedula)
                        .textFieldStyle(.roundedBorder)
                    if !perfil.rncOCedula.isEmpty {
                        Text(rncVal.valido ? "✓ \(rncVal.tipo) válido" : rncVal.mensaje)
                            .font(.caption2.bold())
                            .foregroundColor(rncVal.valido ? .green : .red)
                    }
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text("Nombre o Razón Social")
                        .font(.caption.bold())
                        .foregroundColor(.secondary)
                    TextField("Tu nombre o empresa", text: $perfil.nombreORazonSocial)
                        .textFieldStyle(.roundedBorder)
                }

                VStack(spacing: 10) {
                    Button {
                        ventas.removeAll()
                        compras.removeAll()
                        resultado = DgiiEngine.procesarDeclaracionMensual(
                            perfil: perfil, periodo: periodo, periodoLabel: periodoLabel, ventas: [], compras: []
                        )
                        pasoCinta = 0
                        pasosHechos.removeAll()
                        paso = .listo
                    } label: {
                        Label("Declarar en 0 (Sin movimientos)", systemImage: "bolt.fill")
                            .font(.subheadline.bold())
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)

                    Button {
                        paso = .mes
                    } label: {
                        Text("Tuve ventas o gastos →")
                            .font(.subheadline.bold())
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
            .padding()
            .background(cardBg)
            .clipShape(RoundedRectangle(cornerRadius: 16))

            DisclosureGroup("Otros impuestos (IR-1 Anual / IR-17 / RST)", isExpanded: $mostrarOtrosImpuestos) {
                VStack(alignment: .leading, spacing: 8) {
                    TextField("Ingresos anuales RD$", text: $ir1Ingresos).textFieldStyle(.roundedBorder)
                    TextField("Gastos deducibles RD$", text: $ir1Gastos).textFieldStyle(.roundedBorder)
                    TextField("ISR retenido por clientes RD$", text: $ir1Retenido).textFieldStyle(.roundedBorder)
                    let ir1 = DgiiEngine.calcularIr1Anual(
                        ingresos: Double(ir1Ingresos) ?? 0,
                        gastos: Double(ir1Gastos) ?? 0,
                        isrRetenido: Double(ir1Retenido) ?? 0
                    )
                    Text("IR-1 Estimado: \(DgiiEngine.formatearMoneda(ir1.aPagar)) a pagar · \(DgiiEngine.formatearMoneda(ir1.saldoAFavor)) a favor")
                        .font(.caption.bold())
                        .foregroundColor(.blue)
                }
                .padding(.top, 8)
            }
            .padding()
            .background(cardBg)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }

    private var paso2View: some View {
        let preview = DgiiEngine.procesarDeclaracionMensual(
            perfil: perfil, periodo: periodo, periodoLabel: periodoLabel, ventas: ventas, compras: compras
        )
        return VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading) {
                    Text("ITBIS estimado (\(periodoLabel))")
                        .font(.caption)
                        .foregroundColor(.secondary)
                    Text(DgiiEngine.formatearMoneda(preview.itbisAPagar))
                        .font(.title2.bold())
                        .foregroundColor(.blue)
                }
                Spacer()
                Button("Calcular IT-1 →") {
                    resultado = preview
                    pasoCinta = 0
                    pasosHechos.removeAll()
                    paso = .listo
                }
                .buttonStyle(.borderedProminent)
            }
            .padding()
            .background(cardBg)
            .clipShape(RoundedRectangle(cornerRadius: 16))

            VStack(alignment: .leading, spacing: 10) {
                Text("1. Mis Ventas (e-CF / B01)")
                    .font(.headline)
                TextField("NCF (ej. E310000000001)", text: $nuevaVentaNcf)
                    .textFieldStyle(.roundedBorder)
                Text(DgiiEngine.describirTipoNcf(nuevaVentaNcf))
                    .font(.caption2)
                    .foregroundColor(.secondary)
                TextField("Monto neto sin ITBIS (RD$)", text: $nuevaVentaMonto)
                    .textFieldStyle(.roundedBorder)
                Toggle("Cliente retuvo 100% ITBIS", isOn: $nuevaVentaRet)
                    .font(.subheadline)
                Picker("Forma de pago", selection: $nuevaVentaPago) {
                    ForEach(FormaPago607.allCases, id: \.self) { fp in
                        Text(fp.label).tag(fp)
                    }
                }
                .pickerStyle(.segmented)

                Button {
                    guard let m = Double(nuevaVentaMonto), m > 0 else { return }
                    let itbis = (m * 0.18 * 100).rounded() / 100
                    ventas.append(RegistroVenta(
                        rncCliente: "000000000",
                        nombreCliente: "Cliente",
                        ncf: nuevaVentaNcf.uppercased(),
                        fecha: "\(periodo.prefix(4))-\(periodo.dropFirst(4))-15",
                        montoNeto: m,
                        itbis: itbis,
                        itbisRetenido: nuevaVentaRet ? itbis : 0,
                        formaPago: nuevaVentaPago
                    ))
                    nuevaVentaMonto = ""
                } label: {
                    Label("Agregar venta", systemImage: "plus.circle.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                ForEach(ventas) { v in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(v.ncf).font(.caption.bold())
                            Text("\(DgiiEngine.formatearMoneda(v.montoNeto)) + ITBIS \(DgiiEngine.formatearMoneda(v.itbis))")
                                .font(.caption2)
                                .foregroundColor(.secondary)
                        }
                        Spacer()
                        Button(role: .destructive) {
                            ventas.removeAll { $0.id == v.id }
                        } label: { Image(systemName: "trash") }
                    }
                    .padding(.vertical, 4)
                }
            }
            .padding()
            .background(cardBg)
            .clipShape(RoundedRectangle(cornerRadius: 16))

            VStack(alignment: .leading, spacing: 10) {
                Text("2. Mis Gastos (opcional)")
                    .font(.headline)
                TextField("NCF gasto (ej. E31...)", text: $nuevaCompraNcf)
                    .textFieldStyle(.roundedBorder)
                TextField("Monto neto gasto (RD$)", text: $nuevaCompraMonto)
                    .textFieldStyle(.roundedBorder)
                Button {
                    guard let m = Double(nuevaCompraMonto), m > 0 else { return }
                    let itbis = (m * 0.18 * 100).rounded() / 100
                    compras.append(RegistroCompra(
                        rncProveedor: "000000000",
                        nombreProveedor: "Proveedor",
                        ncf: nuevaCompraNcf.uppercased(),
                        fecha: "\(periodo.prefix(4))-\(periodo.dropFirst(4))-10",
                        montoNeto: m,
                        itbis: itbis
                    ))
                    nuevaCompraMonto = ""
                } label: {
                    Label("Agregar gasto", systemImage: "plus.circle")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
            }
            .padding()
            .background(cardBg)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }

    private var paso3View: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let res = resultado {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Resumen IT-1 · \(res.periodoLabel)")
                        .font(.headline)
                    HStack {
                        VStack(alignment: .leading) {
                            Text("ITBIS Cobrado").font(.caption2).foregroundColor(.secondary)
                            Text(DgiiEngine.formatearMoneda(res.itbisCobrado)).font(.subheadline.bold())
                        }
                        Spacer()
                        VStack(alignment: .leading) {
                            Text("Retenciones").font(.caption2).foregroundColor(.secondary)
                            Text("-\(DgiiEngine.formatearMoneda(res.totalItbisRetenidoTerceros))").font(.subheadline.bold()).foregroundColor(.green)
                        }
                        Spacer()
                        VStack(alignment: .trailing) {
                            Text("Total a Pagar").font(.caption2).foregroundColor(.blue)
                            Text(DgiiEngine.formatearMoneda(res.itbisAPagar)).font(.title3.bold()).foregroundColor(.blue)
                        }
                    }

                    if !res.esEnCero {
                        Divider()
                        Text("Espejo Casillas DGII: Anexo A (C1: \(String(format: "%.2f", res.totalVentasNetas)) · C29: \(String(format: "%.2f", res.totalItbisRetenidoTerceros))) · IT-1 (C11: \(String(format: "%.2f", res.totalVentasNetas)) · C38: \(String(format: "%.2f", res.itbisAPagar)))")
                            .font(.caption2)
                            .foregroundColor(.secondary)
                    }
                }
                .padding()
                .background(cardBg)
                .clipShape(RoundedRectangle(cornerRadius: 16))

                if res.itbisAPagar > 0 {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Pagar en Banco: \(DgiiEngine.formatearMoneda(res.itbisAPagar))")
                                .font(.subheadline.bold())
                            Spacer()
                            Text("Vence \(res.fechaLimite)")
                                .font(.caption2.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Color.blue.opacity(0.15))
                                .clipShape(Capsule())
                        }
                        TextField(
                            "Pega aquí tu Autorización (quita -4 automático)",
                            text: Binding(
                                get: { resultado?.autorizacionReferencia ?? "" },
                                set: { resultado?.autorizacionReferencia = DgiiEngine.limpiarAutorizacionBanco($0) }
                            )
                        )
                        .textFieldStyle(.roundedBorder)
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                            ForEach(bancosRD) { banco in
                                Link(destination: banco.webURL) {
                                    HStack {
                                        Text(banco.nombre).font(.caption.bold())
                                        Spacer()
                                        Image(systemName: "arrow.up.right")
                                    }
                                    .padding(10)
                                    .background(cardBg)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                        Button {
                            resultado?.pagado.toggle()
                        } label: {
                            Text(res.pagado ? "✓ Pagado" : "Marcar como Pagado")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(res.pagado ? .green : .blue)

                        Button {
                            cerrarMesYPrepararProximo(res: res)
                        } label: {
                            Text("Cerrar mes y pasar al próximo →")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding()
                    .background(Color.blue.opacity(0.08))
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                }
            }
        }
    }

    private var ofvPanel: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button { webController.goHome() } label: { Image(systemName: "house") }
                Button { webController.goBack() } label: { Image(systemName: "chevron.left") }
                Button { webController.goForward() } label: { Image(systemName: "chevron.right") }
                Button { webController.reload() } label: { Image(systemName: "arrow.clockwise") }
                Button("Buzón") {
                    webController.load(urlString: "https://dgii.gov.do/OFV/msgNotificaciones.aspx")
                }
                .font(.caption.bold())
                Spacer()
                Button("✨ Auto-llenar") {
                    webController.autofill(resultado: resultado, ventas: ventas)
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
                #if os(iOS)
                Button("Cerrar") { mostrarOfv = false }
                    .font(.caption.bold())
                #endif
            }
            .padding(10)
            .background(Color.black.opacity(0.88))
            .foregroundColor(.white)
            DgiiWebView(controller: webController)
        }
    }

    private func limpiarTodo() {
        ventas.removeAll()
        compras.removeAll()
        resultado = nil
        pasoCinta = 0
        pasosHechos.removeAll()
        perfil = PerfilContribuyente()
        paso = .datos
    }

    private func cerrarMesYPrepararProximo(res: ResultadoDeclaracion) {
        let anio = Int(periodo.prefix(4)) ?? 2026
        let mes = Int(periodo.dropFirst(4)) ?? 11
        let proxAnio = mes == 12 ? anio + 1 : anio
        let proxMes = mes == 12 ? 1 : mes + 1
        perfil.saldoAFavorAnterior = res.nuevoSaldoAFavor
        periodo = String(format: "%04d%02d", proxAnio, proxMes)
        ventas.removeAll()
        compras.removeAll()
        resultado = nil
        pasoCinta = 0
        pasosHechos.removeAll()
        paso = .datos
    }
}
