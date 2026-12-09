import { PerfilContribuyente } from '../types/fiscal';

const STORAGE_CREDS = 'dgii_facil_ofv_creds_v1';
const STORAGE_CLIENTES = 'dgii_facil_clientes_v1';

export interface CredencialesOfv {
  usuario: string;
  clave: string;
  guardarEnDispositivo: boolean;
}

export interface ClienteGuardadoDgii {
  id: string;
  perfil: PerfilContribuyente;
  ofvUsuario: string;
  ofvClave: string;
  actualizadoEn: string;
}

function codificarLocal(texto: string): string {
  try {
    const bytes = new TextEncoder().encode(texto);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b ^ 0x5a);
    });
    return btoa(bin);
  } catch {
    return '';
  }
}

function decodificarLocal(cifrado: string): string {
  try {
    const bin = atob(cifrado);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i) ^ 0x5a;
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export function cargarCredencialesOfv(): CredencialesOfv {
  try {
    const raw = localStorage.getItem(STORAGE_CREDS);
    if (!raw) return { usuario: '', clave: '', guardarEnDispositivo: false };
    const parsed = JSON.parse(raw) as { u?: string; c?: string };
    return {
      usuario: parsed.u ? decodificarLocal(parsed.u) : '',
      clave: parsed.c ? decodificarLocal(parsed.c) : '',
      guardarEnDispositivo: true,
    };
  } catch {
    return { usuario: '', clave: '', guardarEnDispositivo: false };
  }
}

export function guardarCredencialesOfv(creds: CredencialesOfv): void {
  try {
    if (!creds.guardarEnDispositivo) {
      localStorage.removeItem(STORAGE_CREDS);
      return;
    }
    localStorage.setItem(
      STORAGE_CREDS,
      JSON.stringify({
        u: codificarLocal(creds.usuario),
        c: codificarLocal(creds.clave),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function cargarClientesDgii(): ClienteGuardadoDgii[] {
  try {
    const raw = localStorage.getItem(STORAGE_CLIENTES);
    if (!raw) return [];
    const lista = JSON.parse(raw) as Array<{
      id: string;
      perfil: PerfilContribuyente;
      u?: string;
      c?: string;
      actualizadoEn: string;
    }>;
    return lista.map((item) => ({
      id: item.id,
      perfil: item.perfil,
      ofvUsuario: item.u ? decodificarLocal(item.u) : '',
      ofvClave: item.c ? decodificarLocal(item.c) : '',
      actualizadoEn: item.actualizadoEn,
    }));
  } catch {
    return [];
  }
}

export function guardarClientesDgii(clientes: ClienteGuardadoDgii[]): void {
  try {
    const serializado = clientes.map((c) => ({
      id: c.id,
      perfil: c.perfil,
      u: codificarLocal(c.ofvUsuario),
      c: codificarLocal(c.ofvClave),
      actualizadoEn: c.actualizadoEn,
    }));
    localStorage.setItem(STORAGE_CLIENTES, JSON.stringify(serializado));
  } catch {
    // ignore storage errors
  }
}
