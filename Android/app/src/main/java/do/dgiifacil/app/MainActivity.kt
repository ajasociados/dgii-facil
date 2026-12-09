package do.dgiifacil.app

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import java.util.UUID

data class PasoGuia(val titulo: String, val detalle: String, val url: String?)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                DgiiFacilScreen()
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun DgiiFacilScreen() {
    val context = LocalContext.current
    var paso by remember { mutableIntStateOf(0) }
    var periodo by remember { mutableStateOf("202611") }
    var rnc by remember { mutableStateOf("") }
    var nombre by remember { mutableStateOf("") }
    var ventas by remember { mutableStateOf(listOf<RegistroVenta>()) }
    var compras by remember { mutableStateOf(listOf<RegistroCompra>()) }
    var resultado by remember { mutableStateOf<ResultadoDeclaracion?>(null) }
    var autorizacion by remember { mutableStateOf("") }
    var pagado by remember { mutableStateOf(false) }
    var mostrarOfv by remember { mutableStateOf(false) }
    var pasoCinta by remember { mutableIntStateOf(0) }
    var nuevaVentaNcf by remember { mutableStateOf("E310000000001") }
    var nuevaVentaMonto by remember { mutableStateOf("") }
    var nuevaVentaRet by remember { mutableStateOf(false) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val pasos = remember(resultado, periodo) {
        val total = DgiiEngine.formatearMoneda(resultado?.itbisAPagar ?: 0.0)
        listOf(
            PasoGuia("1. Inicia sesión", "Pon tu Usuario y Clave en la DGII.", "https://dgii.gov.do/ofv/login.aspx"),
            PasoGuia("2. 606/607 en Cero (e-CF)", "Tus E31/E32 ya están en la DGII. Presenta 606 y 607 en Declaraciones en Cero ($periodo).", "https://dgii.gov.do/ofv/Utilidades/DeclaracionesInformativas.aspx"),
            PasoGuia("3. Menú IT-1", "Declaración Interactiva → IT1, Año ${periodo.take(4)}, Mes ${periodo.drop(4)} → Continuar.", "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia("4. Abre y envía ITA", "En ANEXOS REQUERIDOS entra a ITA, pon Token, toca Auto-llenar y Enviar Documento.", "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia("5. Abre y envía IT1", "En FORMULARIO PRINCIPAL entra a IT1, toca Auto-llenar (Casilla 11), verifica $total y envía.", "https://dgii.gov.do/ofv/Documentos/DatosBasicos.aspx"),
            PasoGuia("6. Busca Autorización", "Consultas → Autorizaciones de Pago (Vigentes). Copia el número sin guion.", "https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx"),
            PasoGuia("7. Paga en tu Banco", "Pega tu autorización limpia abajo y abre tu banco para pagar $total.", null),
            PasoGuia("8. Verifica pago en DGII", "Vuelve a Autorizaciones de Pago → Utilizadas → Buscar para confirmar.", "https://dgii.gov.do/ofv/CuentaCorriente/ListaAutorizaciones.aspx"),
        )
    }

    Column(modifier = Modifier.fillMaxSize().background(Color(0xFFF8FAFC))) {
        // Barra superior
        Row(
            modifier = Modifier.fillMaxWidth().background(Color.White).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { paso = 0 }) {
                    Icon(Icons.Default.Home, contentDescription = "Inicio")
                }
                Text("DGII Fácil", fontWeight = FontWeight.Bold, fontSize = 18.sp)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = {
                    ventas = emptyList()
                    compras = emptyList()
                    resultado = null
                    autorizacion = ""
                    pagado = false
                    pasoCinta = 0
                    paso = 0
                }) { Text("Limpiar") }
                Button(onClick = { mostrarOfv = !mostrarOfv }) {
                    Text(if (mostrarOfv) "Cerrar DGII" else "Oficina Virtual")
                }
            }
        }

        // Cintillo sticky siempre visible en Paso 3
        if (resultado != null && paso == 2) {
            val actual = pasos[pasoCinta.coerceIn(0, pasos.lastIndex)]
            Column(
                modifier = Modifier.fillMaxWidth().background(Color(0xFFEFF6FF)).padding(10.dp)
            ) {
                Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    pasos.forEachIndexed { idx, p ->
                        FilterChip(
                            selected = idx == pasoCinta,
                            onClick = { pasoCinta = idx },
                            label = { Text(p.titulo, fontSize = 11.sp) }
                        )
                    }
                }
                Text(actual.detalle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    actual.url?.let { url ->
                        Button(onClick = {
                            mostrarOfv = true
                            webViewRef?.loadUrl(url)
                        }) { Text("Ir en DGII") }
                    }
                    Button(
                        onClick = { if (pasoCinta < pasos.lastIndex) pasoCinta++ },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                    ) { Text("✓ Listo →") }
                }
            }
        }

        if (mostrarOfv) {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier.fillMaxWidth().background(Color(0xFF0F172A)).padding(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { webViewRef?.loadUrl("https://dgii.gov.do/ofv/") }) {
                        Icon(Icons.Default.Home, contentDescription = "Inicio DGII", tint = Color.White)
                    }
                    IconButton(onClick = { if (webViewRef?.canGoBack() == true) webViewRef?.goBack() }) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Atrás", tint = Color.White)
                    }
                    IconButton(onClick = { if (webViewRef?.canGoForward() == true) webViewRef?.goForward() }) {
                        Icon(Icons.Default.ArrowForward, contentDescription = "Adelante", tint = Color.White)
                    }
                    IconButton(onClick = { webViewRef?.reload() }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Recargar DGII", tint = Color.White)
                    }
                    Spacer(Modifier.weight(1f))
                    Button(
                        onClick = {
                            val totalNeto = resultado?.totalVentasNetas ?: 0.0
                            val ret = resultado?.totalItbisRetenidoTerceros ?: 0.0
                            webViewRef?.evaluateJavascript(
                                "document.querySelectorAll('tr').forEach(r=>{const c=r.children;if(c.length>=2&&c[0].textContent.trim()==='11'&&r.textContent.includes('18%')){const i=r.querySelector('input');if(i){i.value='${"%.2f".format(totalNeto)}';i.dispatchEvent(new Event('blur',{bubbles:true}));}}if(c.length>=2&&c[0].textContent.trim()==='29'&&r.textContent.includes('02-05')){const i=r.querySelector('input');if(i){i.value='${"%.2f".format(ret)}';}}});",
                                null
                            )
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                    ) { Text("✨ Auto-llenar") }
                }
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        WebView(ctx).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            webViewClient = WebViewClient()
                            loadUrl("https://dgii.gov.do/ofv/login.aspx")
                            webViewRef = this
                        }
                    }
                )
            }
        } else {
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val (_, fecha20, dias) = DgiiEngine.calcularVencimientoPeriodo(periodo)
                when (paso) {
                    0 -> {
                        Text("¿Quién declara hoy?", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                        Text("Vence IT-1: $fecha20 ($dias días)", color = Color(0xFF92400E), fontSize = 12.sp)
                        OutlinedTextField(value = rnc, onValueChange = { rnc = it }, label = { Text("RNC o Cédula") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = nombre, onValueChange = { nombre = it }, label = { Text("Nombre o Razón Social") }, modifier = Modifier.fillMaxWidth())
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = {
                                ventas = emptyList()
                                compras = emptyList()
                                resultado = DgiiEngine.procesarDeclaracionMensual(periodo, periodo, 0.0, ventas, compras)
                                paso = 2
                            }, modifier = Modifier.weight(1f)) { Text("Declarar en 0") }
                            Button(onClick = { paso = 1 }, modifier = Modifier.weight(1f)) { Text("Tuve ventas →") }
                        }
                    }
                    1 -> {
                        Text("Tus facturas electrónicas (e-CF)", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        OutlinedTextField(value = nuevaVentaNcf, onValueChange = { nuevaVentaNcf = it }, label = { Text("NCF (ej. E31... / E34...)") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = nuevaVentaMonto, onValueChange = { nuevaVentaMonto = it }, label = { Text("Monto neto RD$") }, modifier = Modifier.fillMaxWidth())
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = nuevaVentaRet, onCheckedChange = { nuevaVentaRet = it })
                            Text("Cliente retuvo 100% ITBIS")
                        }
                        Button(onClick = {
                            val m = nuevaVentaMonto.toDoubleOrNull() ?: return@Button
                            val itbis = (m * 18.0).roundToLong() / 100.0
                            ventas = ventas + RegistroVenta(UUID.randomUUID().toString(), nuevaVentaNcf.uppercase(), m, itbis, if (nuevaVentaRet) itbis else 0.0)
                            nuevaVentaMonto = ""
                        }) { Text("+ Agregar venta") }
                        ventas.forEach { v ->
                            Text("${v.ncf} · ${DgiiEngine.formatearMoneda(v.montoNeto)}", fontSize = 13.sp)
                        }
                        Button(onClick = {
                            resultado = DgiiEngine.procesarDeclaracionMensual(periodo, periodo, 0.0, ventas, compras)
                            paso = 2
                        }, modifier = Modifier.fillMaxWidth()) { Text("Calcular IT-1 y continuar →") }
                    }
                    2 -> {
                        resultado?.let { res ->
                            Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    Text("Total a Pagar: ${DgiiEngine.formatearMoneda(res.itbisAPagar)}", fontWeight = FontWeight.Bold, fontSize = 20.sp, color = Color(0xFF1D4ED8))
                                    Text("ITBIS cobrado: ${DgiiEngine.formatearMoneda(res.itbisCobrado)} · Retenido: ${DgiiEngine.formatearMoneda(res.totalItbisRetenidoTerceros)}", fontSize = 12.sp)
                                }
                            }
                            if (res.itbisAPagar > 0) {
                                OutlinedTextField(
                                    value = autorizacion,
                                    onValueChange = { autorizacion = DgiiEngine.limpiarAutorizacionBanco(it) },
                                    label = { Text("Autorización (se limpia -4 automático)") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                DgiiEngine.bancosRD.forEach { banco ->
                                    OutlinedButton(onClick = {
                                        val intent = context.packageManager.getLaunchIntentForPackage(banco.androidPackage)
                                            ?: Intent(Intent.ACTION_VIEW, Uri.parse(banco.webUrl))
                                        context.startActivity(intent)
                                    }, modifier = Modifier.fillMaxWidth()) {
                                        Text("Pagar en ${banco.nombre}")
                                    }
                                }
                                Button(
                                    onClick = { pagado = !pagado },
                                    colors = ButtonDefaults.buttonColors(containerColor = if (pagado) Color(0xFF059669) else Color(0xFF2563EB)),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(if (pagado) "✓ Pagado" else "Marcar como Pagado") }
                            }
                        }
                    }
                }
            }
        }
    }
}
