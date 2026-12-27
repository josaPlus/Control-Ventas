import { useEffect, useMemo, useState } from "react";
import { listarNotasVenta, leerDatosNegocio } from "../db/database";
import type { VentaConComprador } from "../lib/dashboardStats";
import {
  carpetaLegible,
  exportarNotaDeVenta,
  exportarNotaEnBlanco,
} from "../lib/exportarNotaRemision";
import { abrirNota, mostrarNotaEnCarpeta } from "../lib/abrirNota";
import { useConfiguracion } from "../context/ConfiguracionContext";
import { formatMoney, formatDateLong } from "../lib/format";
import styles from "./NotasRemision.module.css";

const CARPETA_DESTINO = "Documentos / Control de Ventas / Save / Notas";

type Resultado =
  | {
      tipo: "exito";
      archivo: string;
      ruta: string;
      carpeta: string;
      /** false si se guardó pero el visor de PDF no abrió. */
      abierta: boolean;
      /** Solo nota en blanco: estaba abierta en otro programa y no se reescribió. */
      seConservoAnterior: boolean;
    }
  | { tipo: "cancelado" }
  | { tipo: "error"; titulo: string; detalle: string };

export default function NotasRemision() {
  const { manejaTipos } = useConfiguracion();

  const [notas, setNotas] = useState<VentaConComprador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [texto, setTexto] = useState("");
  const [seleccionada, setSeleccionada] = useState<VentaConComprador | null>(null);

  const [generando, setGenerando] = useState<null | "venta" | "blanco">(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [faltanDatosNegocio, setFaltanDatosNegocio] = useState(false);

  useEffect(() => {
    cargar();
  }, []);

  async function cargar() {
    setCargando(true);
    try {
      const [lista, negocio] = await Promise.all([listarNotasVenta(), leerDatosNegocio()]);
      setNotas(lista);
      setFaltanDatosNegocio(!negocio.nombre.trim());
    } catch (err) {
      console.error(err);
    } finally {
      setCargando(false);
    }
  }

  // Filtrado en cliente, igual que el Historial: el volumen de notas de este
  // negocio no justifica ir a la base en cada tecla.
  const filtradas = useMemo(() => {
    const busqueda = texto.trim().toLowerCase();
    const base = busqueda
      ? notas.filter(
          (n) =>
            n.comprador.toLowerCase().includes(busqueda) ||
            String(n.numero_nota).includes(busqueda)
        )
      : notas;
    // Sin búsqueda se muestran solo las más recientes para no pintar cientos.
    return busqueda ? base.slice(0, 30) : base.slice(0, 8);
  }, [notas, texto]);

  async function generarDeVenta() {
    if (!seleccionada) return;
    setGenerando("venta");
    setResultado(null);
    try {
      const { exportado, ruta, carpeta } = await exportarNotaDeVenta(seleccionada.id!, manejaTipos);
      if (!exportado) {
        setResultado({ tipo: "cancelado" });
        return;
      }
      setResultado({
        tipo: "exito",
        archivo: ruta.split("/").pop() ?? ruta,
        ruta,
        carpeta,
        abierta: await abrirNota(ruta),
        seConservoAnterior: false,
      });
    } catch (err) {
      console.error(err);
      setResultado({
        tipo: "error",
        titulo: "No se pudo generar la nota.",
        detalle:
          "Revisa que el archivo no esté abierto en otro programa.",
      });
    } finally {
      setGenerando(null);
    }
  }

  async function generarEnBlanco() {
    setGenerando("blanco");
    setResultado(null);
    try {
      const { ruta, carpeta, seConservoAnterior } = await exportarNotaEnBlanco(manejaTipos);
      setResultado({
        tipo: "exito",
        archivo: ruta.split("/").pop() ?? ruta,
        ruta,
        carpeta,
        abierta: await abrirNota(ruta),
        seConservoAnterior,
      });
    } catch (err) {
      console.error(err);
      setResultado({
        tipo: "error",
        titulo: "No se pudo generar la nota en blanco.",
        detalle:
          "Revisa que el archivo no esté abierto en otro programa.",
      });
    } finally {
      setGenerando(null);
    }
  }

  async function volverAAbrir(nota: Extract<Resultado, { tipo: "exito" }>) {
    setResultado({ ...nota, abierta: await abrirNota(nota.ruta) });
  }

  async function mostrarEnCarpeta(nota: Extract<Resultado, { tipo: "exito" }>) {
    if (await mostrarNotaEnCarpeta(nota.ruta)) return;
    setResultado({
      tipo: "error",
      titulo: "No se pudo mostrar la carpeta.",
      detalle: `Busca ${nota.archivo} en ${carpetaLegible(nota.carpeta)}.`,
    });
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.pageTitle}>Notas de remisión</h1>
      <p className={styles.pageSubtitle}>
        Genera la nota para entregar al cliente. Se imprime en la mitad de arriba
        de una hoja carta, para que la otra mitad sirva para otra nota.
      </p>

      {faltanDatosNegocio && (
        <div className={`${styles.aviso} ${styles.avisoNeutral}`}>
          <strong>Aún no has capturado los datos de tu negocio.</strong>
          <span>
            Las notas van a salir sin el nombre, domicilio ni teléfono de quien
            vende. Puedes capturarlos en Ajustes.
          </span>
        </div>
      )}

      <div className={`card ${styles.seccion}`}>
        <h3 className={styles.titulo}>Nota de una venta registrada</h3>
        <p className={styles.descripcion}>
          Se guarda en <strong>{CARPETA_DESTINO} / Clientes</strong>, en una
          carpeta para cada cliente y con el número de nota en el nombre, para
          que la encuentres fácil.
        </p>

        <div className="field">
          <label className="field-label" htmlFor="buscar-nota">
            Buscar por cliente o número de nota
          </label>
          <input
            id="buscar-nota"
            className="input"
            placeholder="Ej. cliente 1, o 5"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setSeleccionada(null);
              setResultado(null);
            }}
          />
        </div>

        {cargando && <div className={styles.vacio}>Cargando ventas...</div>}

        {!cargando && filtradas.length === 0 && (
          <div className={styles.vacio}>
            {texto
              ? "Ninguna venta coincide con esa búsqueda."
              : "Todavía no hay ventas registradas."}
          </div>
        )}

        {!cargando && filtradas.length > 0 && (
          <>
            {!texto && (
              <p className={styles.pista}>Ventas más recientes. Busca para ver otras.</p>
            )}
            <ul className={styles.lista}>
              {filtradas.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`${styles.opcion} ${
                      seleccionada?.id === n.id ? styles.opcionActiva : ""
                    }`}
                    onClick={() => {
                      setSeleccionada(n);
                      setResultado(null);
                    }}
                  >
                    <span className={styles.folio}>#{n.numero_nota}</span>
                    <span className={styles.comprador}>{n.comprador}</span>
                    <span className={styles.fecha}>{formatDateLong(n.fecha)}</span>
                    <span className={styles.total}>{formatMoney(n.total_venta)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className={styles.acciones}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={generarDeVenta}
            disabled={!seleccionada || generando !== null}
          >
            {generando === "venta" ? "Generando..." : "Abrir nota"}
          </button>
          {!seleccionada && !cargando && notas.length > 0 && (
            <span className={styles.pista}>Elige una venta de la lista.</span>
          )}
        </div>
      </div>

      <div className={`card ${styles.seccion}`}>
        <h3 className={styles.titulo}>Nota en blanco</h3>
        <p className={styles.descripcion}>
          El formato impreso con los renglones vacíos, para llenar a mano cuando
          haga falta. No consume ningún número de nota.
        </p>
        <div className={styles.acciones}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={generarEnBlanco}
            disabled={generando !== null}
          >
            {generando === "blanco" ? "Generando..." : "Abrir nota en blanco"}
          </button>
        </div>
      </div>

      {resultado?.tipo === "exito" && (
        <div
          className={`${styles.aviso} ${
            resultado.abierta ? styles.avisoExito : styles.avisoNeutral
          }`}
        >
          <strong>
            {resultado.abierta
              ? "Nota lista para imprimir."
              : "La nota se guardó, pero no se pudo abrir."}
          </strong>
          {resultado.seConservoAnterior && (
            <span>
              Ya la tenías abierta en otro programa, así que se usó esa misma. Si
              cambiaste los datos de tu negocio, ciérrala y vuelve a abrirla desde
              aquí para actualizarla.
            </span>
          )}
          <span>
            {resultado.seConservoAnterior ? "Está guardada como" : "Se guardó"} <strong>{resultado.archivo}</strong> en{" "}
            {carpetaLegible(resultado.carpeta)}.
          </span>
          <div className={styles.abrirAcciones}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => volverAAbrir(resultado)}
            >
              {resultado.abierta ? "Volver a abrir" : "Intentar abrir de nuevo"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => mostrarEnCarpeta(resultado)}
            >
              Mostrar en carpeta
            </button>
          </div>
        </div>
      )}

      {resultado?.tipo === "cancelado" && (
        <div className={`${styles.aviso} ${styles.avisoNeutral}`}>
          <span>No se reemplazó la nota anterior. El archivo que ya tenías sigue intacto.</span>
        </div>
      )}

      {resultado?.tipo === "error" && (
        <div className={`${styles.aviso} ${styles.avisoError}`}>
          <strong>{resultado.titulo}</strong>
          <span>{resultado.detalle}</span>
        </div>
      )}
    </div>
  );
}
