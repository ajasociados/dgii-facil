import SwiftUI
import WebKit
#if canImport(DGIIFacilCore)
import DGIIFacilCore
#endif

@MainActor
public final class DgiiWebController: ObservableObject {
    weak var webView: WKWebView?
    @Published public var currentURL: URL?

    public init() {}

    public func load(urlString: String) {
        guard let url = URL(string: urlString) else { return }
        webView?.load(URLRequest(url: url))
    }

    public func goHome() {
        load(urlString: "https://dgii.gov.do/ofv/")
    }

    public func goBack() {
        if webView?.canGoBack == true { webView?.goBack() }
    }

    public func goForward() {
        if webView?.canGoForward == true { webView?.goForward() }
    }

    public func reload() {
        webView?.reload()
    }

    public func autofill(resultado: ResultadoDeclaracion?, ventas: [RegistroVenta]) {
        guard let webView else { return }
        let ventasCf = ventas.filter { $0.ncf.uppercased().hasPrefix("B01") || $0.ncf.uppercased().hasPrefix("E31") }
        let montoCf = ventasCf.reduce(0.0) { $0 + $1.montoNeto }
        let totalBruto = ventas.reduce(0.0) { $0 + $1.montoNeto + $1.itbis }
        let totalNeto = resultado?.totalVentasNetas ?? ventas.reduce(0.0) { $0 + $1.montoNeto }
        let ret = resultado?.totalItbisRetenidoTerceros ?? 0

        let js = """
        (function() {
          const setVal = (el, val, dec = 2) => {
            if (!el || el.readOnly || el.disabled) return false;
            el.value = dec === 0 ? String(Math.round(val)) : Number(val).toFixed(dec);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.dispatchEvent(new Event('blur', { bubbles: true }));
            return true;
          };
          const fillRow = (num, kw, vals) => {
            for (const row of document.querySelectorAll('tr')) {
              const cells = Array.from(row.children || []);
              if (cells.length < 2) continue;
              if ((cells[0].textContent || '').trim() !== String(num)) continue;
              if (!(row.textContent || '').toLowerCase().includes(kw)) continue;
              const inputs = Array.from(row.querySelectorAll('input[type="text"], input:not([type])')).filter(i => !i.readOnly && !i.disabled);
              vals.forEach((v, idx) => {
                const target = inputs[idx] || inputs[inputs.length - 1];
                if (target) setVal(target, v.val, v.dec ?? 2);
              });
              return true;
            }
            return false;
          };
          fillRow(1, 'crédito fiscal', [{ val: \(ventasCf.count), dec: 0 }, { val: \(montoCf) }]);
          fillRow(13, 'cheque', [{ val: \(totalBruto) }]);
          fillRow(20, 'ingresos por operaciones', [{ val: \(totalNeto) }]);
          fillRow(29, '02-05', [{ val: \(ret) }]);
          fillRow(11, '18%', [{ val: \(totalNeto) }]);
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }
}

#if os(macOS)
public struct DgiiWebView: NSViewRepresentable {
    @ObservedObject var controller: DgiiWebController

    public init(controller: DgiiWebController) {
        self.controller = controller
    }

    public func makeCoordinator() -> Coordinator { Coordinator(controller: controller) }

    public func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        let wv = WKWebView(frame: .zero, configuration: config)
        wv.navigationDelegate = context.coordinator
        wv.uiDelegate = context.coordinator
        controller.webView = wv
        wv.load(URLRequest(url: URL(string: "https://dgii.gov.do/ofv/login.aspx")!))
        return wv
    }

    public func updateNSView(_ nsView: WKWebView, context: Context) {}
}
#else
public struct DgiiWebView: UIViewRepresentable {
    @ObservedObject var controller: DgiiWebController

    public init(controller: DgiiWebController) {
        self.controller = controller
    }

    public func makeCoordinator() -> Coordinator { Coordinator(controller: controller) }

    public func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        let wv = WKWebView(frame: .zero, configuration: config)
        wv.navigationDelegate = context.coordinator
        wv.uiDelegate = context.coordinator
        controller.webView = wv
        wv.load(URLRequest(url: URL(string: "https://dgii.gov.do/ofv/login.aspx")!))
        return wv
    }

    public func updateUIView(_ uiView: WKWebView, context: Context) {}
}
#endif

public extension DgiiWebView {
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let controller: DgiiWebController

        init(controller: DgiiWebController) {
            self.controller = controller
        }

        public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in
                controller.currentURL = webView.url
            }
        }

        public func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if navigationAction.targetFrame == nil {
                webView.load(navigationAction.request)
            }
            return nil
        }
    }
}
