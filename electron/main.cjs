const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

let mainWindow = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    icon: path.join(__dirname, '..', 'assets', 'app-icon-1024.png'),
    title: 'DGII Fácil — Tus impuestos sin estrés',
    webPreferences: {
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  mainWindow = win;

  const devUrl = process.env.DGII_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Abrir enlaces externos (bancos, etc.) en el navegador del sistema
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

let ultimosDatosAutofill = null;
let ultimaVentanaDgii = null;

function generarScriptAutofillFormulario(datos) {
  const payload = JSON.stringify(datos || {});
  return `
    (function() {
      const d = ${payload};
      if (!d || typeof d.totalVentasNetas !== 'number') return 0;

      const docs = [document];
      try {
        document.querySelectorAll('iframe, frame').forEach((f) => {
          try { if (f.contentDocument) docs.push(f.contentDocument); } catch {}
        });
      } catch {}

      const setVal = (el, val, decimals = 2) => {
        if (!el || el.readOnly || el.disabled) return false;
        el.value = decimals === 0 ? String(Math.round(Number(val || 0))) : Number(val || 0).toFixed(decimals);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('blur', { bubbles: true }));
        return true;
      };

      const fillAnexoRow = (casillaNum, keyword, values) => {
        for (const doc of docs) {
          const rows = Array.from(doc.querySelectorAll('tr'));
          for (const row of rows) {
            const cells = Array.from(row.children || []);
            if (cells.length < 2) continue;
            const c0 = (cells[0].textContent || '').trim();
            const txt = (row.textContent || '').toLowerCase();
            if (c0 !== String(casillaNum) || !txt.includes(keyword.toLowerCase())) continue;
            const inputs = Array.from(
              row.querySelectorAll('input[type="text"], input:not([type])')
            ).filter((i) => !i.readOnly && !i.disabled);
            if (inputs.length === 0) continue;
            let ok = false;
            values.forEach((v, idx) => {
              const target = inputs[idx] || inputs[inputs.length - 1];
              if (v !== null && v !== undefined && setVal(target, v.val, v.decimals ?? 2)) {
                ok = true;
              }
            });
            if (ok) return true;
          }
        }
        return false;
      };

      let count = 0;
      // Sección II - Casilla 1: Comprobantes Crédito Fiscal (01 y 31) -> Cantidad + Monto
      if ((d.cantidadCreditoFiscal || 0) > 0) {
        if (fillAnexoRow(1, 'crédito fiscal', [
          { val: d.cantidadCreditoFiscal, decimals: 0 },
          { val: d.montoCreditoFiscal },
        ])) count++;
      }
      // Sección II - Casilla 2: Comprobantes de Consumo (02 y 32) -> Cantidad + Monto
      if ((d.cantidadConsumo || 0) > 0) {
        if (fillAnexoRow(2, 'consumo', [
          { val: d.cantidadConsumo, decimals: 0 },
          { val: d.montoConsumo },
        ])) count++;
      }
      // Sección II - Casilla 7: Comprobantes Gubernamentales (15 y 45) -> Cantidad + Monto
      if ((d.cantidadGubernamental || 0) > 0) {
        if (fillAnexoRow(7, 'gubernamentales', [
          { val: d.cantidadGubernamental, decimals: 0 },
          { val: d.montoGubernamental },
        ])) count++;
      }

      // Sección III - Tipo de Venta (Monto Bruto incluyendo impuestos)
      if ((d.efectivoBruto || 0) > 0 && fillAnexoRow(12, 'efectivo', [{ val: d.efectivoBruto }])) count++;
      if ((d.transferenciaBruto || 0) > 0 && fillAnexoRow(13, 'cheque', [{ val: d.transferenciaBruto }])) count++;
      if ((d.tarjetaBruto || 0) > 0 && fillAnexoRow(14, 'tarjeta', [{ val: d.tarjetaBruto }])) count++;
      if ((d.creditoBruto || 0) > 0 && fillAnexoRow(15, 'crédito', [{ val: d.creditoBruto }])) count++;

      // Sección IV - Casilla 20: Ingresos por Operaciones (No Financieros)
      if ((d.totalVentasNetas || 0) > 0 && fillAnexoRow(20, 'ingresos por operaciones', [{ val: d.totalVentasNetas }])) count++;

      // Sección V - Casilla 29: Pagos Computables por Otras Retenciones (Norma No. 02-05)
      if ((d.totalItbisRetenidoTerceros || 0) > 0 && fillAnexoRow(29, '02-05', [{ val: d.totalItbisRetenidoTerceros }])) count++;

      // Sección V - Casilla 31: Crédito por Retención Realizada por Entidades del Estado
      if ((d.retencionEstado || 0) > 0 && fillAnexoRow(31, 'entidades del estado', [{ val: d.retencionEstado }])) count++;

      // Sección IX - Casilla 51: ITBIS Pagado en Servicios Gravados (si hay compras)
      if ((d.itbisPagadoCompras || 0) > 0 && fillAnexoRow(51, 'servicios gravados', [{ val: d.itbisPagadoCompras }])) count++;

      // IT-1 (Carátula) - Casilla 11: Operaciones Gravadas al 18%
      if ((d.totalVentasNetas || 0) > 0 && fillAnexoRow(11, '18%', [{ val: d.totalVentasNetas }])) count++;

      // IT-1 (Carátula) - Casilla 29: Saldo a Favor Anterior
      if ((d.saldoAFavorAnterior || 0) > 0 && fillAnexoRow(29, 'saldo a favor anterior', [{ val: d.saldoAFavorAnterior }])) count++;

      return count;
    })();
  `;
}

// Permitir ventanas emergentes de dgii.gov.do (ITA, IT-1, Token) compartiendo sesión
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      if (!url || url === 'about:blank' || url.includes('dgii.gov.do')) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1100,
            height: 820,
            autoHideMenuBar: true,
            title: 'Formulario DGII — Oficina Virtual',
          },
        };
      }
      shell.openExternal(url);
      return { action: 'deny' };
    });

    contents.on('did-create-window', (childWin) => {
      ultimaVentanaDgii = childWin;
      childWin.on('closed', () => {
        if (ultimaVentanaDgii === childWin) ultimaVentanaDgii = null;
      });
      childWin.webContents.on('console-message', (_e, _lvl, msg) => {
        if (msg === '__DGII_FACIL_DOC_ENVIADO__' && mainWindow && !mainWindow.isDestroyed()) {
          const url = childWin.webContents.getURL() || '';
          const tipo = url.toLowerCase().includes('ita') ? 'ita' : 'it1';
          mainWindow.webContents.send('dgii-documento-enviado', { url, tipo });
        }
      });
      childWin.webContents.on('did-finish-load', () => {
        // Auto-cerrar ventana emergente y avanzar paso a paso al confirmar envío exitoso
        childWin.webContents
          .executeJavaScript(
            `
            (function() {
              if (window.__dgiiAutoCloseHooked) return;
              window.__dgiiAutoCloseHooked = true;
              document.addEventListener('click', function(ev) {
                const target = ev.target && ev.target.closest ? ev.target.closest('button, input[type="button"], input[type="submit"], a') : ev.target;
                if (!target) return;
                const label = (target.value || target.textContent || '').trim().toLowerCase();
                if (label === 'aceptar' || label === 'ok') {
                  const bodyTxt = (document.body.innerText || '').toLowerCase();
                  if (bodyTxt.includes('recibido') || bodyTxt.includes('presentado') || bodyTxt.includes('presentada')) {
                    console.log('__DGII_FACIL_DOC_ENVIADO__');
                    setTimeout(function() { window.close(); }, 300);
                  }
                }
              }, true);
            })();
          `
          )
          .catch(() => {});

        if (!ultimosDatosAutofill) return;
        const scriptFill = generarScriptAutofillFormulario(ultimosDatosAutofill);
        childWin.webContents
          .executeJavaScript(
            `
            (function() {
              if (document.getElementById('dgii-facil-autofill-btn')) return;
              const btn = document.createElement('button');
              btn.id = 'dgii-facil-autofill-btn';
              btn.type = 'button';
              btn.textContent = '✨ Auto-llenar con DGII Fácil';
              btn.style.cssText = 'position:fixed;top:10px;right:14px;z-index:999999;background:#059669;color:#fff;border:none;border-radius:8px;padding:8px 14px;font:600 12px/1.2 sans-serif;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.2);';
              btn.onclick = function() {
                ${scriptFill}
                btn.textContent = '✓ Campos completados';
                setTimeout(() => { btn.textContent = '✨ Auto-llenar con DGII Fácil'; }, 2000);
              };
              document.body.appendChild(btn);
            })();
          `
          )
          .catch(() => {});
      });
    });
  }
});

ipcMain.handle('guardar-carpetas-dgii', async (_event, payload) => {
  const { rnc, periodo, txt606, txt607, archivosCompra, archivosVenta } = payload;
  const rncSeguro = (rnc || 'CONTRIBUYENTE').replace(/[^a-zA-Z0-9_-]/g, '');
  const anio = (periodo || '').slice(0, 4) || '2026';

  // Si Google Drive para escritorio está montado en Mac, guarda directo en Mi unidad;
  // de lo contrario, usa Documentos/declaracion dgii/AAAA/AAAAMM
  let raizBase = path.join(app.getPath('documents'), 'declaracion dgii');
  try {
    const cloudDir = path.join(app.getPath('home'), 'Library', 'CloudStorage');
    if (fs.existsSync(cloudDir)) {
      const gdrive = fs
        .readdirSync(cloudDir)
        .find((d) => d.startsWith('GoogleDrive-'));
      if (gdrive) {
        const miUnidad = path.join(cloudDir, gdrive, 'Mi unidad');
        const myDrive = path.join(cloudDir, gdrive, 'My Drive');
        const driveRoot = fs.existsSync(miUnidad)
          ? miUnidad
          : fs.existsSync(myDrive)
          ? myDrive
          : path.join(cloudDir, gdrive);
        raizBase = path.join(driveRoot, 'declaracion dgii');
      }
    }
  } catch {
    // usar Documents como respaldo
  }

  const baseDir = path.join(raizBase, anio, periodo, rncSeguro);
  const carpetaCompra = path.join(baseDir, `COMPRA 606 ${periodo}`);
  const carpetaVenta = path.join(baseDir, `VENTA 607 ${periodo}`);

  fs.mkdirSync(carpetaCompra, { recursive: true });
  fs.mkdirSync(carpetaVenta, { recursive: true });

  fs.writeFileSync(
    path.join(carpetaCompra, `606_${rncSeguro}_${periodo}.txt`),
    txt606,
    'utf8'
  );
  fs.writeFileSync(
    path.join(carpetaVenta, `607_${rncSeguro}_${periodo}.txt`),
    txt607,
    'utf8'
  );

  const guardarAdjuntos = (carpeta, lista = []) => {
    for (const item of lista) {
      if (item?.nombre && item?.base64) {
        const nombreSeguro = path.basename(item.nombre);
        fs.writeFileSync(
          path.join(carpeta, nombreSeguro),
          Buffer.from(item.base64, 'base64')
        );
      }
    }
  };

  guardarAdjuntos(carpetaCompra, archivosCompra);
  guardarAdjuntos(carpetaVenta, archivosVenta);

  return { carpetaCompra, carpetaVenta };
});

ipcMain.handle('abrir-carpeta-dgii', async (_event, ruta) => {
  if (ruta && fs.existsSync(ruta)) {
    await shell.openPath(ruta);
    return true;
  }
  return false;
});

ipcMain.handle('sincronizar-autofill-dgii', async (_event, datos) => {
  ultimosDatosAutofill = datos || null;
});

ipcMain.handle('autocompletar-popup-dgii', async () => {
  if (
    !ultimaVentanaDgii ||
    ultimaVentanaDgii.isDestroyed() ||
    !ultimosDatosAutofill
  ) {
    return false;
  }
  try {
    await ultimaVentanaDgii.webContents.executeJavaScript(
      generarScriptAutofillFormulario(ultimosDatosAutofill)
    );
    return true;
  } catch {
    return false;
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
