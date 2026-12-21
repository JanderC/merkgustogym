/**
 * AVISO DE VERSIÓN NUEVA: el sistema queda abierto todo el día en recepción y en los teléfonos,
 * y una pestaña abierta sigue con el código viejo aunque ya se haya subido una versión nueva.
 * Cada pocos minutos (y al volver a la pestaña) se mira si el index.html publicado apunta a otro
 * archivo de la aplicación; si cambió, aparece el botón "Actualizar".
 */
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

const CADA = 3 * 60 * 1000;

/** El nombre del script principal (index-XXXX.js): cambia en cada versión publicada. */
const scriptDe = (html: string) =>
  /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;

export function NuevaVersion() {
  const [hayNueva, setHayNueva] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const actual = scriptDe(document.documentElement.innerHTML);
    if (!actual) return;
    const revisar = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const html = await (
          await fetch(`/?v=${Date.now()}`, { cache: "no-store" })
        ).text();
        const publicado = scriptDe(html);
        if (publicado && publicado !== actual) setHayNueva(true);
      } catch {
        // sin conexión: se intenta en la próxima vuelta
      }
    };
    const reloj = setInterval(revisar, CADA);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);

  if (!hayNueva) return null;
  return (
    <div
      role="status"
      data-testid="nueva-version"
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto flex max-w-lg animate-rise items-center gap-3 rounded-2xl border border-flame-500/40 bg-ink-900/95 p-3 pl-4 shadow-2xl backdrop-blur-xl"
    >
      <RefreshCw className="h-5 w-5 shrink-0 text-flame-400" />
      <p className="flex-1 text-sm text-steel-100">
        Hay una versión nueva del sistema con cambios.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-xl bg-flame-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-flame-400"
      >
        Actualizar
      </button>
    </div>
  );
}
