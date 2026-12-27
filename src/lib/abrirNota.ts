import { openPath, revealItemInDir } from '@tauri-apps/plugin-opener';
import { documentDir, join } from '@tauri-apps/api/path';

// El plugin opener necesita la ruta absoluta; las notas se manejan con rutas
// relativas a Documentos.
async function rutaAbsoluta(ruta: string): Promise<string> {
  return await join(await documentDir(), ...ruta.split('/'));
}

/**
 * Abre el PDF en el visor del sistema, que es desde donde se imprime. Devuelve
 * false en vez de lanzar: que no abra no significa que la nota no se guardó, y
 * quien llama debe poder decir justo eso.
 *
 * Qué rutas se pueden abrir lo limita `opener:allow-open-path` en
 * src-tauri/capabilities/default.json. Si cambia la carpeta de las notas, hay
 * que cambiarla también ahí.
 */
export async function abrirNota(ruta: string): Promise<boolean> {
  try {
    await openPath(await rutaAbsoluta(ruta));
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}

/** Abre el Explorador con la nota ya seleccionada. Devuelve false si no pudo. */
export async function mostrarNotaEnCarpeta(ruta: string): Promise<boolean> {
  try {
    await revealItemInDir(await rutaAbsoluta(ruta));
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}
