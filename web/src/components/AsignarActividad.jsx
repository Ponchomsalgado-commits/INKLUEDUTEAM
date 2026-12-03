import { useEffect, useRef, useState } from 'react';
import { obtenerMisSalones } from '../services/classroomService';
import { publicarActividad } from '../services/activityService';
import { colorDeSalon } from './shared/colorSalon';
import { mensajeDeError } from './shared/errorHandler';
import { ICONOS_SKIN } from './shared/iconosSkin';
import '../styles/asignar.css';

// Asignar una actividad ya creada: elige UN destino (grupo o tutoría individual), fija la fecha
// y hora límite, revisa el resumen visual y publica con POST /assignments (publicarActividad).

const COLOR_INDIVIDUAL = 'var(--suave)';

// Fecha local AAAA-MM-DD, que es lo que pide <input type="date">
const fechaLocal = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const formatearFecha = (d) =>
  d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const formatearHora = (d) => d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

const diasPara = (limite, ahora) => {
  const dias = Math.ceil((limite - ahora) / 86400000);
  return `${dias} ${dias === 1 ? 'día' : 'días'} para la entrega`;
};

export default function AsignarActividad({ actividad, onCerrar }) {
  const dialogo = useRef(null);
  // Momento en que se abrió la ventana: sirve para el mínimo de fecha y para validar la hora
  const [ahora] = useState(() => new Date());
  const [salones, setSalones] = useState(null); // null = cargando
  const [errorCarga, setErrorCarga] = useState('');
  const [destino, setDestino] = useState('');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  const [publicando, setPublicando] = useState(false);
  const [publicada, setPublicada] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const el = dialogo.current;
    if (el && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    let vigente = true;
    obtenerMisSalones()
      .then((data) => {
        if (vigente) setSalones(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!vigente) return;
        setSalones([]);
        setErrorCarga('No pudimos cargar tus grupos y tutorías. Intenta de nuevo más tarde.');
      });
    return () => {
      vigente = false;
    };
  }, []);

  const grupos = (salones ?? []).filter((s) => s.type === 'GRUPO');
  const individuales = (salones ?? []).filter((s) => s.type === 'INDIVIDUAL');
  const elegido = salones?.find((s) => s.id === destino) ?? null;

  const limite = fecha && hora ? new Date(`${fecha}T${hora}`) : null;
  const limiteValido = Boolean(limite) && limite > ahora;
  const listo = Boolean(elegido) && limiteValido && !publicada;
  const avisoFecha =
    limite && !limiteValido ? "Fecha invalida" : " ";

  const colorDe = (salon) =>
    salon.type === 'GRUPO' ? colorDeSalon(salones, salon.id) : COLOR_INDIVIDUAL;

  const handlePublicar = async (e) => {
    e.preventDefault();
    if (!listo || publicando) return;
    setError('');
    setPublicando(true);
    try {
      await publicarActividad({
        activityId: actividad.id,
        classroomId: elegido.id,
        dueDate: limite.toISOString(),
      });
      setPublicada(true);
    } catch (err) {
      // Mismo criterio que en el salón: si el servidor aún no tiene la ruta, la actividad sigue guardada
      setError(
        err.response?.status === 404
          ? 'La publicación en salones estará disponible pronto. La actividad sigue guardada en tu galería.'
          : mensajeDeError(err, 'No se pudo publicar la actividad'),
      );
    } finally {
      setPublicando(false);
    }
  };

  const renderOpcion = (salon) => {
    const elegidoAhora = destino === salon.id;
    return (
      <label key={salon.id} className={`asig-opcion${elegidoAhora ? ' elegida' : ''}`}>
        <input
          className="solo-lectores"
          type="radio"
          name="asig-destino"
          value={salon.id}
          checked={elegidoAhora}
          onChange={() => setDestino(salon.id)}
        />
        <span className="asig-icono" style={{ background: colorDe(salon) }} aria-hidden="true">
          {salon.type == 'INDIVIDUAL' ? '👥' : '👥'}
        </span>
        <span className="asig-texto">
          <strong>{salon.name}</strong>
          <small>
            {salon.type === 'GRUPO'
              ? `${salon._count?.members ?? 0} alumnos`
              : 'Tutoría uno a uno'}
          </small>
        </span>
      </label>
    );
  };

  return (
    <dialog
      ref={dialogo}
      className="asig-dialogo"
      aria-labelledby="asig-titulo"
      onClose={onCerrar}
    >
      <div className="dialogo-cab">
        <h2 id="asig-titulo">Asignar: {actividad.title}</h2>
        <button
          type="button"
          className="boton-icono"
          aria-label="Cerrar asignación"
          onClick={() => dialogo.current?.close()}
        >
          ✕
        </button>
      </div>

      <form className="dialogo-cuerpo asig-cuerpo" onSubmit={handlePublicar}>
        <fieldset className="asig-bloque">
          <legend className="asig-titulo">
            Asignar grupo o tutoría <small className="asig-nota">(elige solo uno)</small>
          </legend>

          {salones === null && (
            <p role="status" className="vacio">
              Cargando grupos y tutorías...
            </p>
          )}
          {errorCarga && (
            <p role="alert" className="mensaje error">
              {errorCarga}
            </p>
          )}
          {salones && !errorCarga && salones.length === 0 && (
            <p className="vacio">Aún no tienes grupos ni tutorías. Crea uno primero.</p>
          )}

          {grupos.length > 0 && (
            <>
              <h4 className="asig-subtitulo">Grupos</h4>
              <div className="asig-opciones">{grupos.map(renderOpcion)}</div>
            </>
          )}
          {individuales.length > 0 && (
            <>
              <h4 className="asig-subtitulo">Tutorías individuales</h4>
              <div className="asig-opciones">{individuales.map(renderOpcion)}</div>
            </>
          )}
        </fieldset>

        <fieldset className="asig-bloque">
          <legend className="asig-titulo"> límite de entrega</legend>
          <div className="asig-fecha-hora">
            <label className="campo">
              <span>Fecha</span>
              <input
                type="date"
                min={fechaLocal(ahora)}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
              />
            </label>
            <label className="campo">
              <span>Hora</span>
              <input
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                required
              />
            </label>
          </div>
          {avisoFecha && (
            <p role="alert" className="mensaje error">
              {avisoFecha}
            </p>
          )}
        </fieldset>

        <fieldset className="asig-bloque">
          <legend className="asig-titulo"> Entrega</legend>
          <div className="asig-resumen">
            <div className="asig-resumen-actividad">
              <span className="asig-icono" aria-hidden="true">
                {ICONOS_SKIN[actividad.template.skin] ?? '❓'}
              </span>
              <span className="asig-texto">
                <strong>{actividad.title}</strong>
                <small>{actividad.template.displayName}</small>
              </span>
            </div>
            {elegido && (
              <div className="asig-resumen-salon">
                <span className="asig-icono" style={{ background: colorDe(elegido) }} aria-hidden="true">
                  {elegido.type == 'INDIVIDUAL' ? '👥' : '👥'}
                </span>
                <span className="asig-texto">
                  <strong>{elegido.name}</strong>
                  <small>
                    {elegido.type === 'GRUPO'
                      ? `${elegido._count?.members ?? 0} alumnos`
                      : 'Tutoría uno a uno'}
                  </small>
                </span>
              </div>
            )}
            {limiteValido && (
              <div className="asig-resumen-limite">
                <span className="asig-icono" aria-hidden="true">
                  ⏰
                </span>
                <span className="asig-texto">
                  <strong>{formatearFecha(limite)}</strong>
                  <small>
                    {formatearHora(limite)} ({diasPara(limite, ahora)})
                  </small>
                </span>
              </div>
            )}
          </div>
        </fieldset> 

        <div className="asig-pie">
          {publicada ? (
            <p role="status" className="mensaje exito">
              Actividad publicada en {elegido?.name}.
            </p>
          ) : (
            <p role="status" className="mensaje">
              
            </p>
          )}

          {publicada ? (
            <button type="button" className="boton" onClick={() => dialogo.current?.close()}>
              Cerrar
            </button>
          ) : (
            <button type="submit" className="boton" disabled={!listo || publicando}>
              {publicando ? 'Publicando...' : 'Publicar'}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="mensaje error">
            {error}
          </p>
        )}
      </form>
    </dialog>
  );
}
