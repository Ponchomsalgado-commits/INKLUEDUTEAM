import { useEffect, useState } from "react";
import { obtenerProgresoSalon } from "../services/classroomService";
import { mensajeDeError } from "./shared/errorHandler";
import "../styles/tablero.css";

// Tablero de seguimiento por salón (UsuarioP): una fila por UsuarioA y una columna por
// asignación publicada, con el estado de cada una (pendiente / completado / atrasado).
// Los datos vienen de GET /classrooms/:id/progress; las asignaciones las crea el flujo de
// publicación (pestaña "Crear actividad"), así que mientras no haya ninguna se muestra un aviso.

const ESTADOS = {
  completado: { texto: "Completado", icono: "✓" },
  pendiente: { texto: "Pendiente", icono: "•" },
  atrasado: { texto: "Atrasado", icono: "!" },
};

const FILTROS = [
  { clave: "todos", texto: "Todos los alumnos" },
  { clave: "atrasado", texto: "Con atrasos" },
  { clave: "pendiente", texto: "Con pendientes" },
  { clave: "al-dia", texto: "Al día" },
];

const formatoFecha = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });
const formatoFechaHora = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });

function cumpleFiltro(alumno, filtro) {
  const estados = alumno.assignments.map((a) => a.estado);
  if (filtro === "todos") return true;
  if (filtro === "al-dia") return estados.every((e) => e === "completado");
  return estados.includes(filtro);
}

function Celda({ celda }) {
  const info = ESTADOS[celda.estado] ?? { texto: celda.estado, icono: "?" };
  const tieneNota = celda.score != null && celda.total != null;
  const detalle = celda.submittedAt
    ? `Entregado el ${formatoFechaHora.format(new Date(celda.submittedAt))}`
    : info.texto;

  return (
    <td className="tb-celda">
      <span className={`tb-estado tb-${celda.estado}`} title={detalle}>
        <span aria-hidden="true" className="tb-icono">{info.icono}</span>
        {info.texto}
      </span>
      {tieneNota && (
        <small className="tb-nota">
          {celda.score}/{celda.total}
        </small>
      )}
    </td>
  );
}

// `activo` evita pedir el tablero hasta que el profesor abre la pestaña.
export default function TableroSeguimiento({ classroomId, activo }) {
  const [filtro, setFiltro] = useState("todos");
  // Cada clic en "Actualizar" pide una carga nueva; la respuesta recuerda a qué pedido contesta.
  // Mientras llega se conservan los datos anteriores para que la tabla no parpadee.
  const [pedido, setPedido] = useState(0);
  const [respuesta, setRespuesta] = useState({ pedido: -1, datos: null, error: "" });
  const { datos, error } = respuesta;
  const cargando = activo && respuesta.pedido !== pedido;

  useEffect(() => {
    if (!activo || respuesta.pedido === pedido) return;
    let vigente = true;
    obtenerProgresoSalon(classroomId)
      .then((nuevos) => {
        if (vigente) setRespuesta({ pedido, datos: nuevos, error: "" });
      })
      .catch((err) => {
        if (!vigente) return;
        const mensaje =
          err.response?.status === 404
            ? "El tablero aún no está disponible en el servidor."
            : mensajeDeError(err, "No se pudo cargar el tablero de seguimiento.");
        setRespuesta((previa) => ({ pedido, datos: previa.datos, error: mensaje }));
      });
    return () => {
      vigente = false;
    };
  }, [activo, classroomId, pedido, respuesta.pedido]);

  const cargar = () => setPedido((p) => p + 1);

  if (cargando && !datos) {
    return <p role="status" className="vacio">Cargando tablero...</p>;
  }

  if (error && !datos) {
    return (
      <div className="tb-aviso">
        <p role="alert" className="mensaje error">{error}</p>
        <button type="button" className="boton boton-sec" onClick={cargar}>
          Reintentar
        </button>
      </div>
    );
  }

  if (!datos) return null;

  const { assignments, students } = datos;

  if (students.length === 0) {
    return <p className="vacio">Aún no hay alumnos unidos. Comparte el código del salón.</p>;
  }

  if (assignments.length === 0) {
    return (
      <p className="vacio">
        Aún no hay actividades publicadas en este salón. Cuando publiques una desde
        &ldquo;Crear actividad&rdquo;, aquí verás el avance de cada alumno.
      </p>
    );
  }

  // Resumen por asignación: cuántos alumnos la completaron
  const completados = assignments.map(
    (a) =>
      students.filter((s) =>
        s.assignments.some((c) => c.assignmentId === a.id && c.estado === "completado"),
      ).length,
  );
  const atrasos = students.reduce(
    (n, s) => n + s.assignments.filter((c) => c.estado === "atrasado").length,
    0,
  );
  const visibles = students.filter((s) => cumpleFiltro(s, filtro));

  return (
    <div className="tb">
      <div className="tb-barra">
        <p className="tb-resumen">
          <strong>{students.length}</strong> alumnos · <strong>{assignments.length}</strong>{" "}
          actividades · <strong>{atrasos}</strong> entregas atrasadas
        </p>
        <label className="tb-filtro" htmlFor="tb-filtro">
          <span>Mostrar</span>
          <select id="tb-filtro" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            {FILTROS.map((f) => (
              <option key={f.clave} value={f.clave}>
                {f.texto}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="boton-chico" onClick={cargar} disabled={cargando}>
          {cargando ? "Actualizando..." : "Actualizar"}
        </button>
      </div>

      {error && <p role="alert" className="mensaje error">{error}</p>}

      <div className="tb-scroll" tabIndex={0} aria-label="Tablero de seguimiento, desplázate para ver más">
        <table className="tb-tabla">
          <caption className="gr-oculto">
            Estado de cada actividad publicada por alumno
          </caption>
          <thead>
            <tr>
              <th scope="col" className="tb-alumno">Alumno</th>
              {assignments.map((a, i) => (
                <th scope="col" key={a.id}>
                  <span className="tb-titulo">{a.title}</span>
                  <small>Entrega: {formatoFecha.format(new Date(a.dueDate))}</small>
                  <small>
                    {completados[i]}/{students.length} completaron
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((s) => (
              <tr key={s.studentId}>
                <th scope="row" className="tb-alumno">
                  <span className="gr-avatar" aria-hidden="true">
                    {(s.email || "?").slice(0, 2).toUpperCase()}
                  </span>
                  <span className="tb-correo">{s.email}</span>
                </th>
                {assignments.map((a) => {
                  const celda = s.assignments.find((c) => c.assignmentId === a.id);
                  return celda ? (
                    <Celda key={a.id} celda={celda} />
                  ) : (
                    <td key={a.id} className="tb-celda">—</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {visibles.length === 0 && (
          <p className="vacio">Ningún alumno coincide con este filtro.</p>
        )}
      </div>
    </div>
  );
}
