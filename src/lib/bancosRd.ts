export interface BancoRd {
  id: string;
  nombre: string;
  webUrl: string;
  androidPackage: string;
  iosScheme: string;
  rutaPago: string;
}

export const BANCOS_RD: BancoRd[] = [
  {
    id: 'banreservas',
    nombre: 'Banreservas',
    webUrl: 'https://tubanco.banreservas.com',
    androidPackage: 'com.banreservas.tubancoappmobile',
    iosScheme: 'banreservas://',
    rutaPago: 'Pagos → Impuestos y Servicios → DGII',
  },
  {
    id: 'popular',
    nombre: 'Banco Popular',
    webUrl: 'https://www.popularenlinea.com',
    androidPackage: 'com.popular.app',
    iosScheme: 'popularenlinea://',
    rutaPago: 'Pagos → Impuestos → DGII',
  },
  {
    id: 'bhd',
    nombre: 'Banco BHD',
    webUrl: 'https://ib.bhd.com.do',
    androidPackage: 'com.bhd.bhdmovil',
    iosScheme: 'bhdmovil://',
    rutaPago: 'Pagos y Transferencias → Impuestos DGII',
  },
  {
    id: 'scotiabank',
    nombre: 'Scotiabank',
    webUrl: 'https://do.scotiabank.com',
    androidPackage: 'com.scotiabank.banking',
    iosScheme: 'scotiabank://',
    rutaPago: 'Scotia en Línea → Pago de Servicios → DGII',
  },
];

/**
 * Copia la autorización de pago al portapapeles e intenta abrir la app nativa
 * del banco en Android/iOS, con respaldo automático a la banca en línea web.
 */
export function abrirBancoParaPagar(
  banco: BancoRd,
  referenciaAutorizacion?: string
): 'app_android' | 'app_ios_con_respaldo' | 'web' {
  if (referenciaAutorizacion && navigator.clipboard) {
    navigator.clipboard.writeText(referenciaAutorizacion).catch(() => {
      // Ignorar si el navegador bloquea el portapapeles
    });
  }

  const ua = navigator.userAgent || '';
  const esAndroid = /Android/i.test(ua);
  const esIos = /iPhone|iPad|iPod/i.test(ua);

  if (esAndroid) {
    const intentUrl = `intent://#Intent;package=${banco.androidPackage};S.browser_fallback_url=${encodeURIComponent(banco.webUrl)};end`;
    window.location.href = intentUrl;
    return 'app_android';
  }

  if (esIos) {
    const inicio = Date.now();
    window.location.href = banco.iosScheme;
    setTimeout(() => {
      if (Date.now() - inicio < 2000 && !document.hidden) {
        window.open(banco.webUrl, '_blank', 'noopener,noreferrer');
      }
    }, 1200);
    return 'app_ios_con_respaldo';
  }

  window.open(banco.webUrl, '_blank', 'noopener,noreferrer');
  return 'web';
}
