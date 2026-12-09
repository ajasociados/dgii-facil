const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dgiiDesktop', {
  guardarCarpetasPeriodo: (payload) =>
    ipcRenderer.invoke('guardar-carpetas-dgii', payload),
  abrirCarpeta: (ruta) => ipcRenderer.invoke('abrir-carpeta-dgii', ruta),
  sincronizarAutofill: (datos) =>
    ipcRenderer.invoke('sincronizar-autofill-dgii', datos),
  autocompletarPopup: () => ipcRenderer.invoke('autocompletar-popup-dgii'),
  onDocumentoEnviado: (cb) => {
    const fn = (_event, data) => cb(data);
    ipcRenderer.on('dgii-documento-enviado', fn);
    return () => ipcRenderer.removeListener('dgii-documento-enviado', fn);
  },
});
