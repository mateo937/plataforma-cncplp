/**
 * ============================================================================
 *  PLATAFORMA DE LA COMISIÓN NACIONAL DE LA CPLP — GUINEA ECUATORIAL
 *  Servidor en Google Apps Script (sin coste)
 * ============================================================================
 *
 *  - Los datos se guardan en una Hoja de cálculo de Google ("Base de datos CN-CPLP").
 *  - Los documentos, adjuntos e imágenes se guardan en Google Drive.
 *  - Las videollamadas se crean con Google Meet (Google Calendar).
 *  - Responde a la página de la plataforma con la misma forma que tenía Supabase,
 *    de modo que la plataforma funciona igual que antes.
 *
 *  Funciones que se ejecutan a mano desde el editor (menú ▶ Ejecutar):
 *    1. instalar()               → crea la Hoja de cálculo y las carpetas de Drive.
 *    2. migrarDesdeSupabase()    → copia todo lo que había en Supabase (datos y archivos).
 *                                  Si tarda mucho, se para sola: vuelva a ejecutarla
 *                                  hasta que diga «MIGRACIÓN COMPLETADA».
 *    3. probarVideollamada()     → comprueba que Google Meet funciona.
 *    4. refrescarPagina()        → tras subir un index.html nuevo a GitHub, para que
 *                                  se vea al momento (si no, tarda unos 10 minutos).
 * ============================================================================
 */

const CONFIG = {
  NOMBRE_HOJA: 'Base de datos CN-CPLP',
  NOMBRE_CARPETA: 'Plataforma CN-CPLP — Archivos',
  ZONA_HORARIA: 'Africa/Malabo',
  TITULO_PAGINA: 'Comisión Nacional CPLP · Guinea Ecuatorial',
  // Página de la plataforma (se descarga de GitHub, igual que la publica Netlify).
  URL_PAGINA: 'https://raw.githubusercontent.com/mateo937/plataforma-cncplp/main/index.html',
  // Datos de la antigua base de datos (solo se usan para la migración).
  SUPABASE_URL: 'https://nxzyhxkzjrigzcwmvcqe.supabase.co',
  SUPABASE_CLAVE: 'sb_publishable_7cb11OB3DqcnALGeQ5LIGg_SrUGj4x7',
  SUPABASE_CUBO: 'documentos',
  // Tamaño máximo de archivo que se acepta (en MB).
  MAX_MB: 25
};

const TABLA_PERSONAS = 'Puntos Focales';

// Columnas de cada tabla (si llega una columna nueva, se añade sola).
const ESQUEMAS = {
  'Puntos Focales': ['id', 'created_at', 'codigo_acceso', 'nombre_completo', 'correo', 'correo_institucional', 'telefono', 'whatsapp', 'subcomite', 'rol', 'foto_url'],
  'Subcomites': ['id', 'letra', 'nombre', 'ministerio', 'direccion_general'],
  'documentos': ['id', 'created_at', 'nombre_archivo', 'subcomite', 'subido_por', 'version', 'confidencialidad', 'url_archivo', 'importante', 'tipo_documento', 'referencia', 'asunto', 'origen', 'destinatario', 'fecha_documento', 'idioma', 'palabras_clave', 'descripcion', 'plazo', 'estado_doc', 'metadatos', 'anexo'],
  'metadatos_def': ['id', 'created_at', 'nombre', 'tipo', 'opciones', 'orden', 'creado_por'],
  'mensajes': ['id', 'created_at', 'grupo', 'remitente_nombre', 'remitente_rol', 'remitente_codigo', 'contenido', 'archivo_nombre', 'archivo_url'],
  'reuniones': ['id', 'created_at', 'titulo', 'fecha', 'hora', 'hora_fin', 'subcomite', 'descripcion', 'videollamada', 'invitar', 'meet_link', 'evento_id'],
  'muro': ['id', 'created_at', 'autor_codigo', 'autor_nombre', 'autor_rol', 'autor_subcomite', 'autor_foto_url', 'texto', 'archivo_nombre', 'archivo_url'],
  'muro_comentarios': ['id', 'created_at', 'post_id', 'autor_codigo', 'autor_nombre', 'texto'],
  'muro_likes': ['id', 'created_at', 'post_id', 'autor_codigo'],
  '_archivos': ['ruta', 'file_id', 'url', 'url_antigua', 'created_at'],
  'proyectos': ['id', 'created_at', 'updated_at', 'titulo', 'tipo', 'tipologia', 'subcomite', 'estado', 'equipo', 'creado_por', 'creado_por_nombre', 'puntuacion', 'datos'],
  'bandeja': ['id', 'created_at', 'gmail_id', 'fecha', 'remitente', 'asunto', 'cuerpo', 'adjuntos', 'estado', 'asignado_a', 'plazo', 'notas', 'repartido_por', 'repartido_el', 'importante', 'ayuda_memoria', 'ayuda_url', 'cuerpo_html', 'remitente_original', 'origen', 'enlace'],
  'noticias': ['id', 'created_at', 'clave', 'titulo', 'enlace', 'fuente', 'fecha', 'resumen', 'tema', 'categoria', 'puntuacion', 'relevancia', 'revisada'],
  'paises': ['id', 'codigo', 'orden', 'nombre', 'nombre_pt', 'bandera', 'capital', 'datos', 'actualizado'],
  '_sesiones': ['token', 'codigo', 'correo', 'creado', 'expira'],
  'proy_secciones': ['id', 'created_at', 'updated_at', 'proyecto_id', 'clave', 'html', 'estado', 'actualizado_por', 'actualizado_por_nombre'],
  'proy_comentarios': ['id', 'created_at', 'proyecto_id', 'seccion', 'autor_codigo', 'autor_nombre', 'texto', 'archivo_nombre', 'archivo_url'],
  'proy_insumos': ['id', 'created_at', 'proyecto_id', 'titulo', 'responsable', 'fecha_limite', 'estado', 'archivos', 'notas', 'creado_por', 'creado_por_nombre'],
  'proy_entregables': ['id', 'created_at', 'proyecto_id', 'titulo', 'estado', 'archivos', 'enlace', 'orden', 'creado_por'],
  'proy_actividad': ['id', 'created_at', 'proyecto_id', 'autor_codigo', 'autor_nombre', 'texto'],
  'grupos_chat': ['id', 'created_at', 'nombre', 'descripcion', 'miembros', 'admins', 'creado_por', 'creado_por_nombre'],
  '_archivado': ['id', 'creado', 'estado', 'archivos', 'total_bytes', 'procesados', 'liberado', 'aprobado_por', 'aprobado_el', 'terminado', 'errores'],
  '_accesos': ['id', 'creado', 'correo', 'codigo', 'nombre', 'cargo', 'estado', 'clave', 'clave_enviada', 'aprobado_por', 'aprobado_el', 'expira']
};

// Grupos de permisos por el prefijo del código interno de cada cargo.
function esCoordinacion_(codigo) { const c = String(codigo || '').toUpperCase(); return c.indexOf('CN-') === 0 || c.indexOf('PFN-') === 0; }
function veTodo_(codigo) { const c = String(codigo || '').toUpperCase(); return esCoordinacion_(c) || c.indexOf('EA-') === 0; }
const DIAS_ACCESO = 30;   // cada autorización da una clave válida durante un mes

// Columnas que contienen números (el resto se guarda como texto).
const COLUMNAS_NUMERICAS = { id: true, post_id: true };
// Columnas que apuntan a archivos de Drive (al borrar_ la fila se borra también el archivo).
const COLUMNAS_ARCHIVO = ['url_archivo', 'archivo_url'];
const LIMITE_CELDA = 45000;

// ============================================================================
//  ENTRADA WEB
// ============================================================================

function doGet(e) {
  if (e && e.parameter && e.parameter.solicitud) return paginaAutorizacion_(e.parameter);
  if (e && e.parameter && e.parameter.archivado) return paginaArchivado_(e.parameter);
  if (e && e.parameter && e.parameter.estado) {
    return salidaJson_({ ok: true, plataforma: 'CN-CPLP', hora: new Date().toISOString() });
  }
  const html = HtmlService.createHtmlOutput(obtenerPaginaHtml_())
    .setTitle(CONFIG.TITULO_PAGINA)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return html;
}

function doPost(e) {
  const texto = (e && e.postData && e.postData.contents) || '{}';
  return ContentService.createTextOutput(api(texto)).setMimeType(ContentService.MimeType.JSON);
}

function salidaJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** La página: si existe un archivo "Index" en este proyecto se usa ese; si no, la de GitHub. */
function obtenerPaginaHtml_() {
  try {
    return HtmlService.createHtmlOutputFromFile('Index').getContent();
  } catch (err) { /* no hay archivo Index en el proyecto: se usa GitHub */ }

  const cache = CacheService.getScriptCache();
  const partes = Number(cache.get('pagina_partes') || 0);
  if (partes > 0) {
    const claves = [];
    for (let i = 0; i < partes; i++) claves.push('pagina_' + i);
    const trozos = cache.getAll(claves);
    if (claves.every(c => trozos[c] !== undefined && trozos[c] !== null)) {
      return claves.map(c => trozos[c]).join('');
    }
  }
  const resp = UrlFetchApp.fetch(CONFIG.URL_PAGINA + '?v=' + Date.now(), { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) {
    return '<p style="font-family:sans-serif;padding:30px">No se pudo cargar la plataforma (GitHub respondió ' +
      resp.getResponseCode() + '). Inténtelo de nuevo en unos minutos.</p>';
  }
  const html = resp.getContentText('UTF-8');
  try {
    const TAM = 90000;
    const valores = {};
    let n = 0;
    for (let i = 0; i < html.length; i += TAM) valores['pagina_' + (n++)] = html.substring(i, i + TAM);
    valores.pagina_partes = String(n);
    cache.putAll(valores, 600);
  } catch (err) { /* sin caché no pasa nada */ }
  return html;
}

/** Ejecutar tras subir un index.html nuevo a GitHub para verlo al momento. */
function refrescarPagina() {
  CacheService.getScriptCache().remove('pagina_partes');
  Logger.log('Listo: la próxima vez que se abra la plataforma se cargará la versión nueva de GitHub.');
}

// ============================================================================
//  API (la usa la página: google.script.run.api(...) o POST)
// ============================================================================

function api(texto) {
  let peticion;
  try {
    peticion = JSON.parse(texto || '{}');
  } catch (err) {
    return JSON.stringify({ data: null, error: { message: 'Petición no válida' } });
  }
  try {
    const resultado = ejecutarPeticion_(peticion);
    return JSON.stringify({ data: resultado === undefined ? null : resultado, error: null });
  } catch (err) {
    console.error(err && err.stack || err);
    return JSON.stringify({ data: null, error: { message: String(err && err.message || err) } });
  }
}

function ejecutarPeticion_(p) {
  const op = p.op;
  const sesion = obtenerSesion_(p.sesion);

  if (op === 'traducirUrls') return traducirUrls_(p.urls || []);
  if (op === 'pedirClave' || op === 'pedirAcceso') return pedirAcceso_(p.correo, p.nombre, p.cargo, p.codigo);
  if (op === 'reenviarClave') return reenviarClave_(p.correo);
  if (op === 'cargosDisponibles') return cargosDisponibles_();
  if (op === 'verificarClave') return verificarClave_(p.correo, p.clave);
  if (op === 'cerrarSesion') return cerrarSesionServidor_(p.sesion);

  // ---- Operaciones sobre tablas ----
  if (op === 'select' || op === 'insert' || op === 'update' || op === 'delete') {
    if (!ESQUEMAS[p.tabla] || String(p.tabla).charAt(0) === '_') throw new Error('Tabla desconocida: ' + p.tabla);
    autorizarTabla_(p, sesion);
    if (op === 'select') return consultar_(p, sesion);
    return conBloqueo_(() => {
      if (op === 'insert') return resultadoUnico_(insertar_(p.tabla, p.valores, sesion), p.unico);
      if (op === 'update') {
        const r = actualizar_(p.tabla, p.valores, p.filtros || [], sesion);
        if (p.tabla === TABLA_PERSONAS) r.forEach(f => CacheService.getScriptCache().remove('ses_' + String(f.codigo_acceso || '').toUpperCase()));
        return resultadoUnico_(r, p.unico);
      }
      return borrar_(p.tabla, p.filtros || []);
    });
  }

  // ---- Archivos ----
  if (!sesion) throw new Error('Sesión no válida. Vuelva a entrar con su correo.');
  if (op === 'subir') return conBloqueo_(() => subirArchivo_(p.ruta, p.nombre, p.tipo, p.base64));
  if (op === 'borrarArchivos') return conBloqueo_(() => borrarArchivosPorRuta_(p.rutas || []));
  if (op === 'videollamada') return crearVideollamadaInstantanea_(p.titulo, sesion, p.grupo);
  if (op === 'yo') return leerTabla_(TABLA_PERSONAS).find(f => String(f.codigo_acceso) === String(sesion.codigo_acceso)) || null;
  if (op === 'invitar') return conBloqueo_(() => invitarPersona_(p.codigo, sesion));
  if (op === 'accesosListar') return accesosListar_(sesion);
  if (op === 'accesoAprobar') return conBloqueo_(() => accesoAprobar_(p.id, p.codigo, sesion));
  if (op === 'accesoRechazar') return conBloqueo_(() => accesoRechazar_(p.id, sesion));
  if (op === 'accesoRetirar') return conBloqueo_(() => accesoRetirar_(p.codigo, sesion));
  if (op === 'almacenamiento') { if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); return estadoAlmacenamiento_(); }
  if (op === 'almacenamientoRevisar') { if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); revisarAlmacenamiento(); return estadoAlmacenamiento_(); }
  if (op === 'archivadoAprobar') { if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); return aprobarArchivado_(p.id, sesion.nombre_completo || sesion.codigo_acceso); }
  if (op === 'archivadoDescartar') { if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); return conBloqueo_(() => actualizar_('_archivado', { estado: 'descartado' }, [['eq', 'id', p.id], ['eq', 'estado', 'pendiente']]).length > 0); }
  if (op === 'bandejaRepartir') return bandejaRepartir_(p.id, p.asignado_a, p.plazo, p.notas, sesion, p.ayuda);
  if (op === 'bandejaEstado') return conBloqueo_(() => bandejaEstado_(p.id, p.estado, p.notas, sesion));
  if (op === 'noticiaABandeja') return noticiaABandeja_(p.id, sesion);
  if (op === 'revisarAlertasPais') return revisarAlertasPais_(p.codigo, sesion);
  if (op === 'actualizarNoticias') { if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la Coordinación'); return actualizarNoticias(); }
  if (op === 'bandejaImportar') { if (!veTodo_(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); return importarCorreoCPLP(); }
  if (op === 'avisarEquipoProyecto') return avisarEquipoProyecto_(p.id, p.nuevos || [], sesion);

  throw new Error('Operación desconocida: ' + op);
}

// ---------- Sesión y permisos ----------

function obtenerSesion_(token) {
  if (!token) return null;
  const codigo = codigoDeToken_(token);
  if (!codigo) return null;
  const cache = CacheService.getScriptCache();
  const claveCache = 'ses_' + String(codigo).toUpperCase();
  const enCache = cache.get(claveCache);
  if (enCache) return JSON.parse(enCache);
  const filas = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'nombre_completo', 'subcomite', 'correo']);
  const persona = filas.find(f => String(f.codigo_acceso || '').toUpperCase() === String(codigo).toUpperCase());
  if (!persona) return null;
  cache.put(claveCache, JSON.stringify(persona), 600);
  return persona;
}

/** Lee solo algunas columnas (más rápido que leer la tabla entera con las fotos). */
function leerColumnas_(tabla, columnas) {
  const h = hoja_(tabla);
  const n = h.getLastRow();
  const cab = cabeceras_(h);
  if (n < 2) return [];
  const datos = {};
  columnas.forEach(c => {
    const j = cab.indexOf(c);
    datos[c] = j === -1 ? null : h.getRange(2, j + 1, n - 1, 1).getValues();
  });
  const filas = [];
  for (let i = 0; i < n - 1; i++) {
    const o = {};
    columnas.forEach(c => { o[c] = datos[c] ? desdeCelda_(c, datos[c][i][0]) : null; });
    filas.push(o);
  }
  return filas;
}

function autorizarTabla_(p, sesion) {
  if (!sesion) throw new Error('Sesión no válida. Vuelva a entrar con su correo.');
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  const filtros = p.filtros || [];
  const porCodigo = filtros.length === 1 && filtros[0][0] === 'eq' && filtros[0][1] === 'codigo_acceso';

  if (p.tabla === TABLA_PERSONAS) {
    if (p.op === 'select') return;
    if (p.op === 'update') {
      if (!porCodigo) throw new Error('Operación no permitida');
      const codigo = String(filtros[0][2] || '').toUpperCase();
      if (codigo !== yo && !esCoordinacion_(yo)) throw new Error('Solo puede modificar su propio perfil');
      if (!esCoordinacion_(yo)) ['codigo_acceso', 'rol', 'subcomite', 'id', 'correo'].forEach(c => { if (p.valores) delete p.valores[c]; });
      if (p.valores && p.valores.correo) p.valores.correo = String(p.valores.correo).trim().toLowerCase();
      if (p.valores && Object.prototype.hasOwnProperty.call(p.valores, 'correo')) {
        const antes = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'correo']).find(f => String(f.codigo_acceso).toUpperCase() === codigo);
        if (antes && normalizarCorreo_(antes.correo) !== normalizarCorreo_(p.valores.correo)) conBloqueo_(() => cerrarSesionesDe_(codigo));
      }
      return;
    }
    if (!esCoordinacion_(yo)) throw new Error('Solo la coordinación puede gestionar usuarios');
    if (p.op === 'insert') {
      const lista = Array.isArray(p.valores) ? p.valores : [p.valores];
      const existentes = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso']).map(f => String(f.codigo_acceso).toUpperCase());
      lista.forEach(v => {
        v.codigo_acceso = String(v.codigo_acceso || '').toUpperCase().trim();
        if (!v.codigo_acceso || existentes.indexOf(v.codigo_acceso) !== -1) throw new Error('Código interno vacío o repetido: ' + v.codigo_acceso);
        if (v.correo) v.correo = String(v.correo).trim().toLowerCase();
      });
    }
    if (p.op === 'delete' && porCodigo && String(filtros[0][2]).toUpperCase() === yo) throw new Error('No puede borrarse a sí mismo');
    return;
  }
  if ((p.tabla === 'Subcomites' || p.tabla === 'paises' || p.tabla === 'metadatos_def' || p.tabla === 'noticias') && p.op !== 'select' && !esCoordinacion_(yo)) throw new Error('Solo la coordinación puede modificar esto');
  if (p.tabla === 'bandeja' && p.op !== 'select' && !esCoordinacion_(yo)) throw new Error('Solo la coordinación puede modificar la bandeja');
  if (p.tabla === 'mensajes' && p.op === 'insert') {
    const ok = gruposChatPermitidos_(sesion);
    (Array.isArray(p.valores) ? p.valores : [p.valores]).forEach(v => {
      if (!ok[String(v.grupo || '')]) throw new Error('No pertenece a este grupo');
      v.remitente_codigo = yo; v.remitente_nombre = sesion.nombre_completo || v.remitente_nombre;
    });
  }
  if (p.tabla === 'mensajes' && (p.op === 'delete' || p.op === 'update')) {
    leerTabla_('mensajes').filter(f => cumpleFiltros_(f, filtros)).forEach(m => {
      if (String(m.remitente_codigo || '').toUpperCase() !== yo && !esCoordinacion_(yo)) throw new Error('Solo puede borrar sus propios mensajes');
    });
  }
  if (p.tabla === 'grupos_chat') {
    if (p.op === 'insert') {
      const v = p.valores || {};
      const miembros = String(v.miembros || '').toUpperCase().split(',').map(x => x.trim()).filter(Boolean);
      if (miembros.indexOf(yo) === -1) miembros.unshift(yo);
      v.miembros = miembros.filter((x, i) => miembros.indexOf(x) === i).join(',');
      v.admins = yo; v.creado_por = yo; v.creado_por_nombre = sesion.nombre_completo || yo;
      if (!String(v.nombre || '').trim()) throw new Error('Escriba el nombre del grupo');
      return;
    }
    if (p.op === 'update' || p.op === 'delete') {
      leerTabla_('grupos_chat').filter(f => cumpleFiltros_(f, filtros)).forEach(g => {
        const admins = String(g.admins || '').toUpperCase().split(',');
        const miembros = String(g.miembros || '').toUpperCase().split(',');
        const esAdmin = admins.indexOf(yo) !== -1 || esCoordinacion_(yo);
        if (p.op === 'delete' && !esAdmin) throw new Error('Solo el administrador del grupo puede eliminarlo');
        if (p.op === 'update' && !esAdmin) {
          // un miembro solo puede salirse del grupo
          const nuevos = String((p.valores || {}).miembros || '').toUpperCase().split(',');
          const soloSale = miembros.filter(x => x !== yo).join(',') === nuevos.join(',') && Object.keys(p.valores || {}).length === 1;
          if (!soloSale) throw new Error('Solo el administrador del grupo puede cambiarlo');
        }
      });
      if (p.valores) { delete p.valores.creado_por; if (p.valores.miembros) p.valores.miembros = String(p.valores.miembros).toUpperCase(); }
    }
  }
  if (TABLAS_PROYECTO.indexOf(p.tabla) !== -1) {
    const vals = Array.isArray(p.valores) ? p.valores : (p.valores ? [p.valores] : []);
    if (p.op === 'insert') {
      vals.forEach(v => {
        const pr = proyectoPorId_(v.proyecto_id);
        if (!pr || !esMiembroProyecto_(pr, sesion)) throw new Error('No forma parte del equipo de este proyecto');
        if (p.tabla === 'proy_comentarios' || p.tabla === 'proy_actividad') { v.autor_codigo = yo; v.autor_nombre = sesion.nombre_completo || yo; }
        if (p.tabla === 'proy_insumos' || p.tabla === 'proy_entregables') { v.creado_por = yo; if (p.tabla === 'proy_insumos') v.creado_por_nombre = sesion.nombre_completo || yo; }
        if (p.tabla === 'proy_secciones') { v.actualizado_por = yo; v.actualizado_por_nombre = sesion.nombre_completo || yo; v.updated_at = new Date().toISOString(); }
      });
      return;
    }
    if (p.op === 'update' || p.op === 'delete') {
      leerTabla_(p.tabla).filter(f => cumpleFiltros_(f, filtros)).forEach(f => {
        const pr = proyectoPorId_(f.proyecto_id);
        if (!pr || !esMiembroProyecto_(pr, sesion)) throw new Error('No forma parte del equipo de este proyecto');
        const autor = String(f.autor_codigo || f.creado_por || '').toUpperCase();
        const admin = esCoordinacion_(yo) || String(pr.creado_por).toUpperCase() === yo;
        if (p.tabla === 'proy_comentarios' || p.tabla === 'proy_actividad') { if (autor !== yo && !admin) throw new Error('Solo puede modificar o borrar sus propios comentarios'); }
        if (p.op === 'delete' && (p.tabla === 'proy_insumos' || p.tabla === 'proy_entregables' || p.tabla === 'proy_secciones') && autor !== yo && !admin) throw new Error('Solo quien lo creó o la Coordinación puede borrarlo');
      });
      if (p.valores) {
        ['proyecto_id', 'autor_codigo', 'autor_nombre', 'creado_por', 'creado_por_nombre'].forEach(c => delete p.valores[c]);
        if (p.tabla === 'proy_secciones') { p.valores.actualizado_por = yo; p.valores.actualizado_por_nombre = sesion.nombre_completo || yo; p.valores.updated_at = new Date().toISOString(); }
      }
    }
    return;
  }
  if (p.tabla === 'proyectos') {
    if (p.op === 'insert') {
      const v = p.valores || {};
      v.creado_por = yo;
      v.creado_por_nombre = sesion.nombre_completo || yo;
      return;
    }
    if (p.op === 'update' || p.op === 'delete') {
      const proy = leerTabla_('proyectos').filter(f => cumpleFiltros_(f, filtros));
      proy.forEach(pr => {
        const equipo = String(pr.equipo || '').toUpperCase().split(',');
        const puede = esCoordinacion_(yo) || String(pr.creado_por).toUpperCase() === yo || (p.op === 'update' && equipo.indexOf(yo) !== -1);
        if (!puede) throw new Error('No forma parte del equipo de este proyecto');
      });
      if (p.valores) { delete p.valores.creado_por; p.valores.updated_at = new Date().toISOString(); }
    }
  }
}

/** Grupos de mensajería en los que una persona puede leer y escribir. */
function gruposChatPermitidos_(sesion) {
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  const sub = String(sesion.subcomite || '');
  const fijos = {};
  if (veTodo_(yo)) { fijos.COORDGENERAL = 1; fijos.ENLACE = 1; leerColumnas_('Subcomites', ['letra']).forEach(s => { fijos[s.letra] = 1; }); }
  else if (yo.indexOf('ML-') === 0) fijos.ENLACE = 1;
  else if (yo.indexOf('CS-') === 0) { fijos.COORDGENERAL = 1; if (sub) fijos[sub] = 1; }
  else if (sub && sub !== 'GENERAL') fijos[sub] = 1;
  leerTabla_('grupos_chat').forEach(g => { if (String(g.miembros || '').toUpperCase().split(',').indexOf(yo) !== -1) fijos['G-' + g.id] = 1; });
  leerColumnas_('proyectos', ['id', 'equipo', 'creado_por', 'subcomite']).forEach(p => {
    if (veTodo_(yo) || String(p.creado_por).toUpperCase() === yo || String(p.equipo || '').toUpperCase().split(',').indexOf(yo) !== -1 || (sub && String(p.subcomite) === sub)) fijos['PROY-' + p.id] = 1;
  });
  return fijos;
}

/** Correos de las personas de un grupo de mensajería (para invitarlas a la videollamada). */
function correosDeGrupoChat_(grupo) {
  const g = String(grupo || '');
  const personas = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'subcomite', 'correo']).filter(p => p.correo);
  const cod = p => String(p.codigo_acceso || '').toUpperCase();
  let codigos = null;
  if (g.indexOf('G-') === 0) {
    const gr = leerTabla_('grupos_chat').find(x => 'G-' + x.id === g);
    codigos = gr ? String(gr.miembros || '').toUpperCase().split(',') : [];
  } else if (g.indexOf('PROY-') === 0) {
    const pr = leerColumnas_('proyectos', ['id', 'equipo', 'creado_por']).find(x => 'PROY-' + x.id === g);
    codigos = pr ? String(pr.equipo || '').toUpperCase().split(',').concat([String(pr.creado_por || '').toUpperCase()]) : [];
  }
  const lista = personas.filter(p => {
    const c = cod(p);
    if (codigos) return codigos.indexOf(c) !== -1 || /^CN-/.test(c);
    if (veTodo_(c)) return true;
    if (g === 'COORDGENERAL') return c.indexOf('CS-') === 0;
    if (g === 'ENLACE') return c.indexOf('ML-') === 0;
    return String(p.subcomite || '') === g;
  }).map(p => normalizarCorreo_(p.correo));
  return lista.filter((x, i) => x && lista.indexOf(x) === i);
}

const TABLAS_PROYECTO = ['proy_secciones', 'proy_comentarios', 'proy_insumos', 'proy_entregables', 'proy_actividad'];
function proyectoPorId_(id) {
  return leerColumnas_('proyectos', ['id', 'creado_por', 'equipo', 'subcomite']).find(f => String(f.id) === String(id));
}
function esMiembroProyecto_(pr, sesion) {
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  if (veTodo_(yo)) return true;
  if (String(pr.creado_por || '').toUpperCase() === yo) return true;
  if (String(pr.equipo || '').toUpperCase().split(',').indexOf(yo) !== -1) return true;
  const sub = String(sesion.subcomite || '');
  return !!(sub && String(pr.subcomite || '') === sub);
}

/** Lo que cada persona puede ver de las tablas con acceso restringido. */
function filtrarVisibles_(tabla, filas, sesion) {
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  if (tabla === 'mensajes') { const ok = gruposChatPermitidos_(sesion); return filas.filter(f => ok[String(f.grupo || '')]); }
  if (tabla === 'grupos_chat') return filas.filter(g => String(g.miembros || '').toUpperCase().split(',').indexOf(yo) !== -1);
  if (TABLAS_PROYECTO.indexOf(tabla) !== -1) {
    if (veTodo_(yo)) return filas;
    const ok = {}; leerColumnas_('proyectos', ['id', 'creado_por', 'equipo', 'subcomite']).forEach(pr => { if (esMiembroProyecto_(pr, sesion)) ok[String(pr.id)] = 1; });
    return filas.filter(f => ok[String(f.proyecto_id)]);
  }
  if (veTodo_(yo)) return filas;
  const misGrupos = [String(sesion.subcomite || '')];
  if (yo.indexOf('ML-') === 0) misGrupos.push('ML');
  if (yo.indexOf('CS-') === 0) misGrupos.push('CS');
  if (tabla === 'bandeja') {
    return filas.filter(f => String(f.asignado_a || '').split(',').some(g => g && misGrupos.indexOf(g) !== -1));
  }
  if (tabla === 'proyectos') {
    return filas.filter(f => String(f.creado_por).toUpperCase() === yo ||
      String(f.equipo || '').toUpperCase().split(',').indexOf(yo) !== -1 ||
      misGrupos.indexOf(String(f.subcomite || '')) !== -1);
  }
  return filas;
}

function conBloqueo_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ============================================================================
//  BASE DE DATOS (Hoja de cálculo)
// ============================================================================

function libro_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ID_HOJA');
  if (!id) throw new Error('La plataforma no está instalada. Ejecute instalar() en el editor de Apps Script.');
  return SpreadsheetApp.openById(id);
}

function hoja_(tabla) {
  const ss = libro_();
  let h = ss.getSheetByName(tabla);
  if (!h) {
    h = ss.insertSheet(tabla);
    const cab = ESQUEMAS[tabla] || ['id', 'created_at'];
    h.getRange(1, 1, 1, cab.length).setNumberFormat('@').setValues([cab]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

function cabeceras_(h) {
  const n = h.getLastColumn();
  if (n === 0) return [];
  return h.getRange(1, 1, 1, n).getValues()[0].map(String);
}

function asegurarColumnas_(h, cab, claves) {
  const nuevas = claves.filter(k => cab.indexOf(k) === -1);
  if (nuevas.length === 0) return cab;
  h.getRange(1, cab.length + 1, 1, nuevas.length).setNumberFormat('@').setValues([nuevas]).setFontWeight('bold');
  return cab.concat(nuevas);
}

function leerTabla_(tabla) {
  const h = hoja_(tabla);
  const filas = h.getLastRow();
  const cab = cabeceras_(h);
  if (filas < 2 || cab.length === 0) return [];
  const valores = h.getRange(2, 1, filas - 1, cab.length).getValues();
  return valores.map((fila, i) => {
    const obj = {};
    cab.forEach((c, j) => { obj[c] = desdeCelda_(c, fila[j]); });
    Object.defineProperty(obj, '__fila', { value: i + 2, enumerable: false });
    return obj;
  });
}

function desdeCelda_(col, v) {
  if (v === '' || v === null || v === undefined) return null;
  if (col === 'datos' && typeof v === 'string' && v.indexOf('drive:') === 0) {
    try { return DriveApp.getFileById(v.substring(6)).getBlob().getDataAsString('UTF-8'); } catch (err) { return null; }
  }
  if (v instanceof Date) return v.toISOString();
  if (COLUMNAS_NUMERICAS[col]) {
    const n = Number(v);
    return isNaN(n) ? v : n;
  }
  if (typeof v !== 'string') return String(v);
  return v;
}

function aCelda_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function compararValores_(a, b) {
  if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : -1;
  if (b === null || b === undefined) return 1;
  const na = Number(a), nb = Number(b);
  if (typeof a === 'number' || typeof b === 'number') {
    if (!isNaN(na) && !isNaN(nb)) return na < nb ? -1 : na > nb ? 1 : 0;
  }
  const sa = String(a), sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function cumpleFiltros_(fila, filtros) {
  return filtros.every(f => {
    const tipo = f[0], col = f[1], valor = f[2];
    const actual = fila[col];
    if (tipo === 'eq') {
      if (valor === null || valor === undefined) return actual === null || actual === undefined;
      return actual !== null && actual !== undefined && String(actual) === String(valor);
    }
    if (tipo === 'neq') return String(actual) !== String(valor);
    if (tipo === 'gte') return actual !== null && compararValores_(actual, valor) >= 0;
    if (tipo === 'gt') return actual !== null && compararValores_(actual, valor) > 0;
    if (tipo === 'lte') return actual !== null && compararValores_(actual, valor) <= 0;
    if (tipo === 'lt') return actual !== null && compararValores_(actual, valor) < 0;
    if (tipo === 'in') return (valor || []).map(String).indexOf(String(actual)) !== -1;
    if (tipo === 'ilike' || tipo === 'like') {
      const patron = String(valor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
      return new RegExp('^' + patron + '$', tipo === 'ilike' ? 'i' : '').test(String(actual || ''));
    }
    return true;
  });
}

function recortarColumnas_(filas, columnas) {
  if (!columnas || columnas === '*') return filas;
  const lista = String(columnas).split(',').map(s => s.trim()).filter(Boolean);
  return filas.map(f => {
    const o = {};
    lista.forEach(c => { o[c] = f[c] === undefined ? null : f[c]; });
    return o;
  });
}

function consultar_(p, sesion) {
  let filas = leerTabla_(p.tabla).filter(f => cumpleFiltros_(f, p.filtros || []));
  if (sesion && (/^(bandeja|proyectos|mensajes|grupos_chat)$/.test(p.tabla) || TABLAS_PROYECTO.indexOf(p.tabla) !== -1)) filas = filtrarVisibles_(p.tabla, filas, sesion);
  if (p.tabla === TABLA_PERSONAS) filas = filas.map(f => Object.assign({}, f));
  const ordenes = p.orden || [];
  if (ordenes.length) {
    filas.sort((a, b) => {
      for (let i = 0; i < ordenes.length; i++) {
        const o = ordenes[i];
        const va = a[o.columna], vb = b[o.columna];
        const nulaA = va === null || va === undefined, nulaB = vb === null || vb === undefined;
        if (nulaA !== nulaB) return nulaA ? (o.ascendente === false ? -1 : 1) : (o.ascendente === false ? 1 : -1);
        const c = compararValores_(va, vb);
        if (c !== 0) return o.ascendente === false ? -c : c;
      }
      return 0;
    });
  }
  if (p.limite) filas = filas.slice(0, p.limite);
  filas = recortarColumnas_(filas, p.columnas);
  return resultadoUnico_(filas, p.unico);
}

function resultadoUnico_(filas, unico) {
  if (unico === 'maybe') return filas[0] || null;
  if (unico === 'single') {
    if (filas.length !== 1) throw new Error('Se esperaba una sola fila');
    return filas[0];
  }
  return filas;
}

function siguienteId_(tabla, h, cab) {
  const props = PropertiesService.getScriptProperties();
  const clave = 'SEQ_' + tabla;
  let actual = Number(props.getProperty(clave) || 0);
  if (!actual) {
    const col = cab.indexOf('id');
    if (col !== -1 && h.getLastRow() > 1) {
      const ids = h.getRange(2, col + 1, h.getLastRow() - 1, 1).getValues().map(r => Number(r[0]) || 0);
      actual = Math.max.apply(null, ids.concat([0]));
    }
  }
  actual += 1;
  props.setProperty(clave, String(actual));
  return actual;
}

/** Prepara los valores antes de guardarlos (imágenes grandes → Drive). */
function limpiarValores_(obj) {
  const limpio = {};
  Object.keys(obj || {}).forEach(k => {
    if (k.indexOf('_') === 0 && k !== '_') return;
    let v = obj[k];
    if (k === 'datos' && v && typeof v === 'object') v = JSON.stringify(v);
    if (typeof v === 'string' && v.length > LIMITE_CELDA) {
      if (k === 'datos') {
        v = 'drive:' + guardarTextoGrandeEnDrive_(v);
      } else if (v.indexOf('data:') === 0) {
        v = guardarDataUriEnDrive_(v, 'imagenes');
      } else {
        v = v.substring(0, LIMITE_CELDA);
      }
    }
    limpio[k] = v;
  });
  return limpio;
}

function insertar_(tabla, valores, sesion) {
  const lista = Array.isArray(valores) ? valores : [valores];
  const h = hoja_(tabla);
  let cab = cabeceras_(h);
  const insertadas = [];
  lista.forEach(v => {
    const extra = (tabla === 'reuniones') ? v : null;
    const fila = limpiarValores_(v);
    if (cab.indexOf('id') !== -1 && (fila.id === undefined || fila.id === null)) fila.id = siguienteId_(tabla, h, cab);
    if (cab.indexOf('created_at') !== -1 && !fila.created_at) fila.created_at = new Date().toISOString();
    if (tabla === 'reuniones') aplicarVideollamadaReunion_(fila, null, extra);
    cab = asegurarColumnas_(h, cab, Object.keys(fila));
    const nueva = cab.map(c => aCelda_(fila[c]));
    const r = h.getLastRow() + 1;
    h.getRange(r, 1, 1, cab.length).setNumberFormat('@').setValues([nueva]);
    const devuelta = {};
    cab.forEach(c => { devuelta[c] = desdeCelda_(c, aCelda_(fila[c])); });
    insertadas.push(devuelta);
  });
  return insertadas;
}

function actualizar_(tabla, valores, filtros, sesion) {
  const h = hoja_(tabla);
  let cab = cabeceras_(h);
  const cambios = limpiarValores_(valores);
  delete cambios.id;
  cab = asegurarColumnas_(h, cab, Object.keys(cambios));
  const filas = leerTabla_(tabla).filter(f => cumpleFiltros_(f, filtros));
  const resultado = [];
  filas.forEach(f => {
    const anterior = Object.assign({}, f);
    const nueva = Object.assign({}, f, cambios);
    if (tabla === 'reuniones') aplicarVideollamadaReunion_(nueva, anterior, valores);
    // Las columnas que no cambian se reescriben tal cual estaban (p. ej. «datos» guardados en Drive).
    const crudo = h.getRange(f.__fila, 1, 1, cab.length).getValues()[0];
    const celdas = cab.map((c, j) => (Object.prototype.hasOwnProperty.call(cambios, c) || nueva[c] !== f[c]) ? aCelda_(nueva[c]) : aCelda_(crudo[j] instanceof Date ? crudo[j].toISOString() : crudo[j]));
    h.getRange(f.__fila, 1, 1, cab.length).setNumberFormat('@').setValues([celdas]);
    const devuelta = {};
    cab.forEach((c, j) => { devuelta[c] = desdeCelda_(c, celdas[j]); });
    resultado.push(devuelta);
  });
  return resultado;
}

function borrar_(tabla, filtros) {
  if (!filtros || filtros.length === 0) throw new Error('Borrado sin filtro no permitido');
  const h = hoja_(tabla);
  const filas = leerTabla_(tabla).filter(f => cumpleFiltros_(f, filtros));
  filas.sort((a, b) => b.__fila - a.__fila).forEach(f => {
    COLUMNAS_ARCHIVO.forEach(c => { if (f[c]) borrarArchivoPorUrl_(f[c]); });
    if (tabla === 'reuniones' && f.evento_id) borrarEventoCalendario_(f.evento_id);
    h.deleteRow(f.__fila);
  });
  return filas.map(f => Object.assign({}, f));
}

// ============================================================================
//  ARCHIVOS (Google Drive)
// ============================================================================

function carpetaRaiz_() {
  const id = PropertiesService.getScriptProperties().getProperty('ID_CARPETA');
  if (!id) throw new Error('La plataforma no está instalada. Ejecute instalar().');
  return DriveApp.getFolderById(id);
}

function carpetaPara_(ruta) {
  const partes = String(ruta || '').split('/').filter(Boolean);
  partes.pop(); // el último trozo es el nombre del archivo
  let carpeta = carpetaRaiz_();
  partes.forEach(nombre => {
    const it = carpeta.getFoldersByName(nombre);
    carpeta = it.hasNext() ? it.next() : carpeta.createFolder(nombre);
  });
  return carpeta;
}

function urlPublicaDrive_(archivo) {
  const id = archivo.getId();
  const tipo = String(archivo.getMimeType() || '');
  if (tipo.indexOf('image/') === 0) return 'https://lh3.googleusercontent.com/d/' + id;
  return 'https://drive.google.com/uc?export=download&id=' + id;
}

function crearArchivoPublico_(ruta, blob) {
  const archivo = carpetaPara_(ruta).createFile(blob);
  try {
    archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    console.error('No se pudo compartir el archivo: ' + err);
  }
  return archivo;
}

function registrarArchivo_(ruta, archivo, url, urlAntigua) {
  const h = hoja_('_archivos');
  const cab = cabeceras_(h);
  const fila = { ruta: ruta, file_id: archivo.getId(), url: url, url_antigua: urlAntigua || '', created_at: new Date().toISOString() };
  h.getRange(h.getLastRow() + 1, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(c => aCelda_(fila[c]))]);
}

function subirArchivo_(ruta, nombre, tipo, base64) {
  if (!ruta || !base64) throw new Error('Falta el archivo');
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.MAX_MB * 1024 * 1024) throw new Error('El archivo supera ' + CONFIG.MAX_MB + ' MB');
  const nombreArchivo = String(ruta).split('/').pop() || nombre || 'archivo';
  const blob = Utilities.newBlob(bytes, tipo || 'application/octet-stream', nombreArchivo);
  const archivo = crearArchivoPublico_(ruta, blob);
  const url = urlPublicaDrive_(archivo);
  registrarArchivo_(ruta, archivo, url, '');
  return { path: ruta, publicUrl: url, id: archivo.getId() };
}

function guardarDataUriEnDrive_(dataUri, carpeta) {
  const m = String(dataUri).match(/^data:([^;,]+)?(;base64)?,(.*)$/);
  if (!m) return '';
  const tipo = m[1] || 'application/octet-stream';
  const ext = (tipo.split('/')[1] || 'bin').replace('jpeg', 'jpg');
  const ruta = carpeta + '/' + Date.now() + '_' + Utilities.getUuid().slice(0, 8) + '.' + ext;
  const bytes = m[2] ? Utilities.base64Decode(m[3]) : Utilities.newBlob(decodeURIComponent(m[3])).getBytes();
  const archivo = crearArchivoPublico_(ruta, Utilities.newBlob(bytes, tipo, ruta.split('/').pop()));
  const url = urlPublicaDrive_(archivo);
  registrarArchivo_(ruta, archivo, url, '');
  return url;
}

function idDesdeUrlDrive_(url) {
  const m = String(url || '').match(/(?:[?&]id=|\/d\/)([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : null;
}

function borrarArchivoPorUrl_(url) {
  const id = idDesdeUrlDrive_(url);
  if (!id) return;
  try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { console.error('No se pudo borrar_ ' + id + ': ' + err); }
}

function borrarArchivosPorRuta_(rutas) {
  const registro = leerTabla_('_archivos');
  rutas.forEach(r => {
    const f = registro.find(x => x.ruta === r);
    if (f && f.file_id) {
      try { DriveApp.getFileById(f.file_id).setTrashed(true); } catch (err) { /* ya no existe */ }
    }
  });
  return rutas;
}

/** Enlaces antiguos de Supabase escritos en la página → su nueva dirección en Drive. */
function traducirUrls_(urls) {
  const registro = leerTabla_('_archivos');
  const mapa = {};
  urls.forEach(u => {
    const f = registro.find(x => x.url_antigua && x.url_antigua === u);
    if (f) mapa[u] = f.url;
  });
  return mapa;
}

// ============================================================================
//  GOOGLE MEET (videollamadas)
// ============================================================================

function correosDeInvitados_(subcomite) {
  const personas = leerTabla_(TABLA_PERSONAS).filter(p => p.correo);
  if (/^PROY-\d+$/.test(String(subcomite || ''))) {
    const pr = proyectoPorId_(String(subcomite).slice(5));
    const eq = pr ? String(pr.equipo || '').toUpperCase().split(',').concat([String(pr.creado_por || '').toUpperCase()]) : [];
    const lista = personas.filter(p => { const c = String(p.codigo_acceso || '').toUpperCase(); return c.indexOf('CN-') === 0 || c.indexOf('PFN-') === 0 || eq.indexOf(c) !== -1 || (pr && pr.subcomite && String(p.subcomite || '') === String(pr.subcomite)); })
      .map(p => String(p.correo).trim()).filter(c => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
    return lista.filter((c, i) => lista.indexOf(c) === i);
  }
  const correos = personas.filter(p => {
    if (!subcomite) return true; // reunión general: toda la red
    const cod = String(p.codigo_acceso || '').toUpperCase();
    // Coordinación nacional siempre invitada; y los miembros del subcomité.
    return cod.indexOf('CN-') === 0 || cod.indexOf('PFN-') === 0 || String(p.subcomite || '') === String(subcomite);
  }).map(p => String(p.correo).trim()).filter(c => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
  return correos.filter((c, i) => correos.indexOf(c) === i);
}

function sumarUnaHora_(hora) {
  const partes = String(hora || '10:00').split(':').map(Number);
  const total = (partes[0] || 0) * 60 + (partes[1] || 0) + 60;
  const h = Math.min(23, Math.floor(total / 60)), m = (h === 23 && total >= 24 * 60) ? 59 : total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function cuerpoEvento_(fila) {
  const hora = fila.hora || '10:00';
  const horaFin = fila.hora_fin || sumarUnaHora_(hora);
  return {
    summary: fila.titulo || 'Reunión CN-CPLP',
    description: (fila.descripcion ? fila.descripcion + '\n\n' : '') + 'Reunión convocada desde la Plataforma de la Comisión Nacional de la CPLP — Guinea Ecuatorial.',
    start: { dateTime: fila.fecha + 'T' + hora + ':00', timeZone: CONFIG.ZONA_HORARIA },
    end: { dateTime: fila.fecha + 'T' + horaFin + ':00', timeZone: CONFIG.ZONA_HORARIA }
  };
}

function servicioCalendario_() {
  if (typeof Calendar === 'undefined') {
    throw new Error('Falta activar el servicio «Google Calendar API» en el editor de Apps Script (Servicios ＋).');
  }
  return Calendar;
}

/** Crea, cambia o quita la videollamada de una reunión al guardarla. */
function aplicarVideollamadaReunion_(fila, anterior, originales) {
  const quiere = String(fila.videollamada || '') === 'si';
  const invitar = String(fila.invitar || '') === 'si';
  if (!fila.fecha) return;

  if (!quiere) {
    if (anterior && anterior.evento_id) borrarEventoCalendario_(anterior.evento_id);
    fila.meet_link = null;
    fila.evento_id = null;
    return;
  }

  const cal = servicioCalendario_();
  const ev = cuerpoEvento_(fila);
  ev.attendees = correosDeInvitados_(fila.subcomite).map(c => ({ email: c }));   // así entran sin esperar

  if (anterior && anterior.evento_id) {
    try {
      const actualizado = cal.Events.patch(ev, 'primary', anterior.evento_id, { sendUpdates: invitar ? 'all' : 'none' });
      fila.meet_link = actualizado.hangoutLink || anterior.meet_link;
      fila.evento_id = actualizado.id;
      return;
    } catch (err) {
      console.error('No se pudo actualizar_ el evento, se crea uno nuevo: ' + err);
    }
  }
  ev.conferenceData = { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  const creado = cal.Events.insert(ev, 'primary', { conferenceDataVersion: 1, sendUpdates: invitar ? 'all' : 'none' });
  fila.meet_link = creado.hangoutLink || '';
  fila.evento_id = creado.id;
}

function borrarEventoCalendario_(eventoId) {
  try {
    servicioCalendario_().Events.remove('primary', eventoId, { sendUpdates: 'all' });
  } catch (err) {
    console.error('No se pudo borrar_ el evento ' + eventoId + ': ' + err);
  }
}

/** Videollamada inmediata desde un grupo de Mensajería. */
function crearVideollamadaInstantanea_(titulo, sesion, grupo) {
  if (grupo && !gruposChatPermitidos_(sesion)[String(grupo)]) throw new Error('No pertenece a este grupo');
  const invitados = grupo ? correosDeGrupoChat_(grupo) : [];
  if (sesion.correo && invitados.indexOf(normalizarCorreo_(sesion.correo)) === -1) invitados.push(normalizarCorreo_(sesion.correo));
  const cal = servicioCalendario_();
  const inicio = new Date();
  const fin = new Date(inicio.getTime() + 60 * 60 * 1000);
  const ev = {
    summary: titulo || 'Videollamada CN-CPLP',
    description: 'Videollamada iniciada por ' + (sesion.nombre_completo || sesion.codigo_acceso) + ' desde la Plataforma CN-CPLP.',
    start: { dateTime: inicio.toISOString() },
    end: { dateTime: fin.toISOString() },
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    // Las personas invitadas entran en Meet directamente (sin «esperando a que le admitan»)
    // si abren la reunión con la cuenta de Google de su correo de la plataforma.
    attendees: invitados.map(c => ({ email: c })), guestsCanModify: false, guestsCanInviteOthers: true
  };
  const creado = cal.Events.insert(ev, 'primary', { conferenceDataVersion: 1, sendUpdates: 'none' });
  if (!creado.hangoutLink) throw new Error('Google no devolvió enlace de Meet');
  return { meet_link: creado.hangoutLink, evento_id: creado.id };
}

// ============================================================================
//  INSTALACIÓN
// ============================================================================

function instalar() {
  soloEditor_();
  const props = PropertiesService.getScriptProperties();
  let ss;
  if (props.getProperty('ID_HOJA')) {
    ss = SpreadsheetApp.openById(props.getProperty('ID_HOJA'));
  } else {
    ss = SpreadsheetApp.create(CONFIG.NOMBRE_HOJA);
    props.setProperty('ID_HOJA', ss.getId());
  }
  ss.setSpreadsheetTimeZone(CONFIG.ZONA_HORARIA);
  Object.keys(ESQUEMAS).forEach(t => hoja_(t));
  const sobrante = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Hoja1');
  if (sobrante && ss.getSheets().length > 1) ss.deleteSheet(sobrante);

  if (!props.getProperty('ID_CARPETA')) {
    const carpeta = DriveApp.createFolder(CONFIG.NOMBRE_CARPETA);
    props.setProperty('ID_CARPETA', carpeta.getId());
  }
  Logger.log('✅ INSTALACIÓN CORRECTA');
  Logger.log('Hoja de cálculo: ' + ss.getUrl());
  Logger.log('Carpeta de archivos: ' + DriveApp.getFolderById(props.getProperty('ID_CARPETA')).getUrl());
  Logger.log('Siguiente paso: ejecute migrarDesdeSupabase()');
}

// ============================================================================
//  MIGRACIÓN DESDE SUPABASE (se puede ejecutar varias veces; continúa donde se quedó)
// ============================================================================

const TABLAS_MIGRAR = ['Puntos Focales', 'Subcomites', 'documentos', 'mensajes', 'reuniones', 'muro', 'muro_comentarios', 'muro_likes'];
const URLS_EXTRA_MIGRAR = [
  'https://nxzyhxkzjrigzcwmvcqe.supabase.co/storage/v1/object/public/documentos/base-juridica/cuadro-bienal-cooperacion.pdf'
];

function migrarDesdeSupabase() {
  soloEditor_();
  const inicio = Date.now();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ID_HOJA')) instalar();

  // ---- Fase 1: datos ----
  if (props.getProperty('MIGRACION_DATOS') !== 'ok') {
    TABLAS_MIGRAR.forEach(t => {
      const filas = descargarTablaSupabase_(t);
      escribirTablaCompleta_(t, filas);
      Logger.log('Tabla «' + t + '»: ' + filas.length + ' filas copiadas.');
    });
    props.setProperty('MIGRACION_DATOS', 'ok');
  } else {
    Logger.log('Los datos ya estaban copiados; se continúa con los archivos.');
  }

  // ---- Fase 2: archivos ----
  const pendientes = urlsSupabasePendientes_();
  Logger.log('Archivos por copiar: ' + pendientes.length);
  let copiados = 0, fallidos = 0;
  for (let i = 0; i < pendientes.length; i++) {
    if (Date.now() - inicio > 4.5 * 60 * 1000) {
      Logger.log('⏸ Pausa para no superar el tiempo máximo. Copiados ahora: ' + copiados +
        '. VUELVA A EJECUTAR migrarDesdeSupabase() para continuar.');
      return;
    }
    if (copiarArchivoSupabase_(pendientes[i])) copiados++; else fallidos++;
  }

  // ---- Fase 3: sustituir enlaces antiguos por los nuevos ----
  sustituirEnlacesAntiguos();
  props.setProperty('MIGRACION_ARCHIVOS', 'ok');
  Logger.log('✅ MIGRACIÓN COMPLETADA. Archivos copiados en esta ejecución: ' + copiados +
    (fallidos ? ' — no se pudieron copiar: ' + fallidos + ' (vea los avisos de arriba)' : ''));
}

/** Por si hiciera falta empezar la migración desde cero (borra lo copiado de las tablas). */
function reiniciarMigracion() {
  soloEditor_();
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty('MIGRACION_DATOS');
  props.deleteProperty('MIGRACION_ARCHIVOS');
  Logger.log('Listo. Ejecute de nuevo migrarDesdeSupabase().');
}

function descargarTablaSupabase_(tabla) {
  const filas = [];
  const PAG = 1000;
  for (let desde = 0; ; desde += PAG) {
    const url = CONFIG.SUPABASE_URL + '/rest/v1/' + encodeURIComponent(tabla) + '?select=*&limit=' + PAG + '&offset=' + desde;
    const resp = UrlFetchApp.fetch(url, { headers: { apikey: CONFIG.SUPABASE_CLAVE }, muteHttpExceptions: true });
    const codigo = resp.getResponseCode();
    if (codigo !== 200) {
      throw new Error('Supabase no responde para la tabla «' + tabla + '» (código ' + codigo + '). ' +
        '¿Está el proyecto pausado? Entre en supabase.com y pulse «Restore project». Respuesta: ' +
        resp.getContentText().slice(0, 300));
    }
    const lote = JSON.parse(resp.getContentText());
    lote.forEach(f => filas.push(f));
    if (lote.length < PAG) break;
  }
  return filas;
}

function escribirTablaCompleta_(tabla, filas) {
  const h = hoja_(tabla);
  let cab = ESQUEMAS[tabla].slice();
  filas.forEach(f => Object.keys(f).forEach(k => { if (cab.indexOf(k) === -1) cab.push(k); }));
  h.clear();
  h.getRange(1, 1, 1, cab.length).setNumberFormat('@').setValues([cab]).setFontWeight('bold');
  h.setFrozenRows(1);
  if (filas.length) {
    const matriz = filas.map(f => {
      const limpio = limpiarValores_(f);
      return cab.map(c => aCelda_(limpio[c]));
    });
    h.getRange(2, 1, matriz.length, cab.length).setNumberFormat('@').setValues(matriz);
  }
  // El contador de identificadores continúa desde el mayor id copiado.
  const maxId = filas.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
  PropertiesService.getScriptProperties().setProperty('SEQ_' + tabla, String(maxId));
}

function esUrlSupabase_(v) {
  return typeof v === 'string' && v.indexOf(CONFIG.SUPABASE_URL + '/storage/') === 0;
}

function urlsSupabasePendientes_() {
  const ya = {};
  leerTabla_('_archivos').forEach(f => { if (f.url_antigua) ya[f.url_antigua] = true; });
  const todas = {};
  TABLAS_MIGRAR.forEach(t => {
    leerTabla_(t).forEach(f => Object.keys(f).forEach(k => { if (esUrlSupabase_(f[k])) todas[f[k]] = true; }));
  });
  URLS_EXTRA_MIGRAR.forEach(u => { todas[u] = true; });
  return Object.keys(todas).filter(u => !ya[u]);
}

function copiarArchivoSupabase_(urlAntigua) {
  const marcador = '/object/public/' + CONFIG.SUPABASE_CUBO + '/';
  const idx = urlAntigua.indexOf(marcador);
  const ruta = idx !== -1 ? decodeURIComponent(urlAntigua.substring(idx + marcador.length).split('?')[0]) : ('otros/' + Date.now());
  try {
    const resp = UrlFetchApp.fetch(urlAntigua, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) {
      Logger.log('⚠ No se pudo descargar (' + resp.getResponseCode() + '): ' + ruta);
      return false;
    }
    const blob = resp.getBlob().setName(ruta.split('/').pop());
    const archivo = crearArchivoPublico_(ruta, blob);
    registrarArchivo_(ruta, archivo, urlPublicaDrive_(archivo), urlAntigua);
    return true;
  } catch (err) {
    Logger.log('⚠ Error con ' + ruta + ': ' + err);
    return false;
  }
}

function sustituirEnlacesAntiguos() {
  soloEditor_();
  const mapa = {};
  leerTabla_('_archivos').forEach(f => { if (f.url_antigua) mapa[f.url_antigua] = f.url; });
  TABLAS_MIGRAR.forEach(t => {
    const h = hoja_(t);
    const n = h.getLastRow();
    const cab = cabeceras_(h);
    if (n < 2) return;
    const rango = h.getRange(2, 1, n - 1, cab.length);
    const valores = rango.getValues();
    let cambiado = false;
    valores.forEach(fila => fila.forEach((v, j) => {
      if (typeof v === 'string' && mapa[v]) { fila[j] = mapa[v]; cambiado = true; }
    }));
    if (cambiado) rango.setNumberFormat('@').setValues(valores);
  });
}

// ============================================================================
//  PRUEBAS
// ============================================================================

function probarVideollamada() {
  soloEditor_();
  const r = crearVideollamadaInstantanea_('Prueba de videollamada CN-CPLP', { nombre_completo: 'Prueba' });
  Logger.log('✅ Google Meet funciona. Enlace de prueba: ' + r.meet_link);
  borrarEventoCalendario_(r.evento_id);
}


// ============================================================================
//  VERSIÓN 2 — ENTRADA CON CORREO, ADMINISTRACIÓN, BANDEJA CPLP, PROYECTOS, PAÍSES
// ============================================================================

function guardarTextoGrandeEnDrive_(texto) {
  const archivo = carpetaPara_('proyectos-datos/x').createFile(Utilities.newBlob(texto, 'application/json', 'proyecto_' + Date.now() + '.json'));
  return archivo.getId();
}

function normalizarCorreo_(c) { return String(c || '').trim().toLowerCase(); }

function personasPorCorreo_(correo) {
  const c = normalizarCorreo_(correo);
  if (!c) return [];
  return leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'nombre_completo', 'correo', 'correo_institucional', 'rol', 'subcomite'])
    .filter(f => normalizarCorreo_(f.correo) === c || normalizarCorreo_(f.correo_institucional) === c);
}

// ---------- Acceso autorizado por la Coordinación (clave válida un mes) ----------
//  1. La persona escribe su correo → se crea una solicitud y se avisa a la Coordinación.
//  2. La Coordinación la autoriza (en Administración o desde el enlace del correo).
//  3. La persona recibe una clave de 6 cifras que le sirve durante 30 días.
//  Al caducar, vuelve a pedir acceso y la Coordinación lo autoriza de nuevo.

function ahoraIso_() { return new Date().toISOString(); }
function fechaCorta_(iso) { try { return Utilities.formatDate(new Date(iso), 'Africa/Malabo', 'dd/MM/yyyy'); } catch (e) { return String(iso || '').slice(0, 10); } }
function ocultarCorreo_(c) { return String(c || '').replace(/(^.).*(@.*$)/, '$1•••$2'); }
function autorizaSolo_(codigo) { return /^CN-/i.test(String(codigo || '')); }   // el Coordinador Nacional no necesita que nadie le autorice

function accesoVigente_(correo) {
  const c = normalizarCorreo_(correo), ahora = ahoraIso_();
  return leerTabla_('_accesos').filter(a => normalizarCorreo_(a.correo) === c && a.estado === 'aprobado' && String(a.expira || '') > ahora)
    .sort((a, b) => String(b.expira).localeCompare(String(a.expira)))[0] || null;
}
function solicitudPendiente_(correo) {
  const c = normalizarCorreo_(correo);
  return leerTabla_('_accesos').find(a => normalizarCorreo_(a.correo) === c && a.estado === 'pendiente') || null;
}
function limitar_(clave, maximo, segundos, mensaje) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(clave) || 0);
  if (n >= maximo) throw new Error(mensaje);
  cache.put(clave, String(n + 1), segundos);
}
function secretoAccesos_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SECRETO_ACCESOS');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SECRETO_ACCESOS', s); }
  return s;
}
function firmaSolicitud_(id, accion) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('acceso:' + id + ':' + accion, secretoAccesos_())).replace(/=+$/, '').slice(0, 32);
}
function enlaceSolicitud_(id, accion) {
  return urlPlataforma_() + '?solicitud=' + id + '&accion=' + accion + '&firma=' + firmaSolicitud_(id, accion);
}

/** Lista pública de cargos para que quien pide acceso elija el suyo (sin datos personales). */
function cargosDisponibles_() {
  const nombres = {};
  leerTabla_('Subcomites').forEach(s => { if (!nombres[s.letra]) nombres[s.letra] = s.nombre; });
  return leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'rol', 'subcomite', 'correo']).map(p => ({
    codigo: p.codigo_acceso, rol: p.rol || '', subcomite: p.subcomite || '',
    subcomite_nombre: p.subcomite === 'GENERAL' ? 'Coordinación de la Comisión Nacional' : p.subcomite === 'LISBOA' ? 'Misión Permanente en Lisboa' : (nombres[p.subcomite] || ''),
    ocupado: !!p.correo
  })).filter(p => !/^CN-/i.test(p.codigo));
}

function pedirAcceso_(correo, nombre, cargo, codigoElegido) {
  const c = normalizarCorreo_(correo);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) throw new Error('Escriba un correo electrónico válido.');
  const vig = accesoVigente_(c);
  if (vig && vig.clave_enviada === 'no') {
    limitar_('acc_reenv_' + c, 6, 3600, 'Ha pedido demasiadas claves. Espere una hora.');
    enviarClave_(c, personasPorCorreo_(c)[0] || null, vig.clave, vig.expira, true);
    conBloqueo_(() => actualizar_('_accesos', { clave_enviada: 'si' }, [['eq', 'id', vig.id]]));
    return { estado: 'activo', enviado: true, correo: ocultarCorreo_(c), expira: vig.expira };
  }
  if (vig) return { estado: 'activo', correo: ocultarCorreo_(c), expira: vig.expira };
  const p = personasPorCorreo_(c)[0] || null;
  if (p && autorizaSolo_(p.codigo_acceso)) {
    limitar_('acc_auto_' + c, 4, 3600, 'Ha pedido demasiadas claves. Espere una hora.');
    const a = conBloqueo_(() => concederAcceso_(c, p, 'Automático (Coordinador Nacional)', null));
    return { estado: 'activo', enviado: true, correo: ocultarCorreo_(c), expira: a.expira };
  }
  if (solicitudPendiente_(c)) return { estado: 'pendiente', correo: ocultarCorreo_(c) };
  if (!p && !String(nombre || '').trim()) return { estado: 'desconocido' };
  let elegido = null;
  if (!p) {
    elegido = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'rol', 'subcomite', 'correo']).find(f => String(f.codigo_acceso).toUpperCase() === String(codigoElegido || '').toUpperCase() && !/^CN-/i.test(f.codigo_acceso));
    if (!elegido) throw new Error('Elija su cargo o responsabilidad en la lista.');
  }
  limitar_('acc_sol_' + c, 3, 3600, 'Ya ha enviado varias solicitudes. Espere a que la Coordinación responda.');
  const sol = conBloqueo_(() => insertar_('_accesos', {
    creado: ahoraIso_(), correo: c, codigo: p ? p.codigo_acceso : elegido.codigo_acceso,
    nombre: (p && p.nombre_completo) || String(nombre || '').trim().slice(0, 120),
    cargo: p ? (p.rol || '') + (p.subcomite && p.subcomite !== 'GENERAL' ? ' · Subcomité ' + p.subcomite : '')
      : (elegido.rol || '') + (elegido.subcomite && elegido.subcomite !== 'GENERAL' ? ' · Subcomité ' + elegido.subcomite : '') + (String(cargo || '').trim() ? ' — ' + String(cargo).trim().slice(0, 150) : '') + (elegido.correo ? ' (este cargo ya tiene otro correo)' : ''),
    estado: 'pendiente'
  })[0]);
  avisarAprobadores_(sol, !!p || !elegido.correo, !p);
  return { estado: 'pendiente', correo: ocultarCorreo_(c) };
}

function correosAprobadores_() {
  const lista = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'correo']).filter(f => esCoordinacion_(f.codigo_acceso) && f.correo).map(f => normalizarCorreo_(f.correo));
  return lista.filter((c, i) => lista.indexOf(c) === i);
}

function avisarAprobadores_(sol, registrado, elegidoPorLaPersona) {
  const destinos = correosAprobadores_();
  if (destinos.length === 0) return;
  const datos = '<table style="font-size:14px;border-collapse:collapse;margin:10px 0">' +
    '<tr><td style="padding:4px 12px 4px 0;color:#5B6B7F">Nombre</td><td><b>' + escaparHtmlServidor_(sol.nombre || '—') + '</b></td></tr>' +
    '<tr><td style="padding:4px 12px 4px 0;color:#5B6B7F">Correo</td><td><b>' + escaparHtmlServidor_(sol.correo) + '</b></td></tr>' +
    '<tr><td style="padding:4px 12px 4px 0;color:#5B6B7F">Cargo</td><td>' + escaparHtmlServidor_(sol.cargo || '—') + (elegidoPorLaPersona ? ' <span style="color:#B7791F">(cargo elegido por la persona; compruébelo)</span>' : '') + '</td></tr></table>';
  const botones = registrado
    ? '<p><a href="' + enlaceSolicitud_(sol.id, 'aprobar') + '" style="background:#1E8A4C;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Autorizar (30 días)</a> &nbsp; ' +
      '<a href="' + enlaceSolicitud_(sol.id, 'rechazar') + '" style="color:#C8312B;font-weight:700">Rechazar</a></p>'
    : '<p>El cargo elegido ya tiene otra persona con acceso. Entre en <b>Administración → Solicitudes de acceso</b> para revisarlo y autorizarlo.</p>';
  enviarCorreo_(destinos.join(','), 'Solicitud de acceso: ' + (sol.nombre || sol.correo) + ' — Plataforma CN-CPLP',
    plantillaCorreo_('Nueva solicitud de acceso', '<p>Una persona pide entrar en la plataforma:</p>' + datos + botones +
      '<p style="color:#5B6B7F;font-size:12px">Si la autoriza, recibirá por correo una clave de 6 cifras válida durante ' + DIAS_ACCESO + ' días.</p>'), false);
}

/** Da acceso durante 30 días y envía la clave. Debe llamarse dentro de conBloqueo_. */
function concederAcceso_(correo, persona, aprobadoPor, idSolicitud) {
  const c = normalizarCorreo_(correo);
  const clave = String(Math.floor(100000 + Math.random() * 900000));
  const expira = new Date(Date.now() + DIAS_ACCESO * 86400000).toISOString();
  // Las claves anteriores de este correo dejan de valer.
  actualizar_('_accesos', { estado: 'sustituido' }, [['eq', 'correo', c], ['eq', 'estado', 'aprobado']]);
  const datos = { codigo: persona.codigo_acceso, estado: 'aprobado', clave: clave, clave_enviada: 'si', aprobado_por: aprobadoPor, aprobado_el: ahoraIso_(), expira: expira };
  let fila;
  if (idSolicitud) fila = actualizar_('_accesos', datos, [['eq', 'id', idSolicitud]])[0];
  else fila = insertar_('_accesos', Object.assign({ creado: ahoraIso_(), correo: c, nombre: persona.nombre_completo || '', cargo: persona.rol || '' }, datos))[0];
  enviarClave_(c, persona, clave, expira, true);
  return fila;
}

function enviarClave_(correo, persona, clave, expira, obligatorio) {
  return enviarCorreo_(correo, 'Su clave de acceso: ' + clave + ' — Plataforma CN-CPLP',
    plantillaCorreo_('Acceso autorizado',
      '<p>' + (persona && persona.nombre_completo ? 'Estimado/a ' + escaparHtmlServidor_(persona.nombre_completo) + ':' : 'Estimado/a:') + '</p>' +
      '<p>La Coordinación de la Comisión Nacional de la CPLP ha autorizado su acceso a la plataforma' + (persona && persona.rol ? ' como <b>' + escaparHtmlServidor_(persona.rol) + '</b>' : '') + '.</p>' +
      '<p>Su clave personal es:</p>' +
      '<p style="font-size:30px;font-weight:700;letter-spacing:6px;color:#0A2540;margin:14px 0">' + clave + '</p>' +
      '<p>Para entrar: abra <b>tinyurl.com/CNCPLP-GE</b>, escriba su correo (<b>' + escaparHtmlServidor_(correo) + '</b>) y esta clave.</p>' +
      '<p style="color:#5B6B7F">La clave es válida hasta el <b>' + fechaCorta_(expira) + '</b> (' + DIAS_ACCESO + ' días). Sirve en todos sus dispositivos. Si pulsa «Salir», esta clave deja de valer y al volver a entrar recibirá otra nueva. Pasados los ' + DIAS_ACCESO + ' días tendrá que pedir acceso de nuevo. No la comparta con nadie.</p>'), obligatorio);
}

function reenviarClave_(correo) {
  const c = normalizarCorreo_(correo);
  const vig = accesoVigente_(c);
  if (!vig) throw new Error('Este correo no tiene un acceso autorizado en este momento.');
  limitar_('acc_reenv_' + c, 6, 3600, 'Ya le hemos enviado varias claves. Espere una hora y revise también la carpeta de spam.');
  const p = personasPorCorreo_(c)[0] || null;
  const nueva = String(Math.floor(100000 + Math.random() * 900000));
  conBloqueo_(() => actualizar_('_accesos', { clave: nueva, clave_enviada: 'si' }, [['eq', 'id', vig.id]]));
  enviarClave_(c, p, nueva, vig.expira, true);
  return { enviado: true, correo: ocultarCorreo_(c) };
}

function verificarClave_(correo, clave) {
  const c = normalizarCorreo_(correo);
  limitar_('acc_int_' + c, 8, 900, 'Demasiados intentos. Espere 15 minutos.');
  const vig = accesoVigente_(c);
  if (!vig) {
    if (solicitudPendiente_(c)) throw new Error('Su solicitud todavía no ha sido autorizada por la Coordinación.');
    throw new Error('No tiene un acceso vigente. Pulse «Cambiar correo» y vuelva a pedir acceso.');
  }
  if (String(clave || '').trim() !== String(vig.clave)) throw new Error('Clave incorrecta. Use la última clave que recibió por correo.');
  const persona = leerTabla_(TABLA_PERSONAS).find(f => String(f.codigo_acceso).toUpperCase() === String(vig.codigo).toUpperCase());
  if (!persona || (normalizarCorreo_(persona.correo) !== c && normalizarCorreo_(persona.correo_institucional) !== c)) {
    throw new Error('Su cargo en la plataforma ha cambiado. Pida acceso de nuevo.');
  }
  CacheService.getScriptCache().remove('acc_int_' + c);
  const token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  conBloqueo_(() => {
    const h = hoja_('_sesiones');
    const cab = cabeceras_(h);
    const fila = { token: token, codigo: persona.codigo_acceso, correo: c, creado: ahoraIso_(), expira: vig.expira };
    h.getRange(h.getLastRow() + 1, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(k => aCelda_(fila[k]))]);
  });
  CacheService.getScriptCache().put(claveCacheToken_(token), persona.codigo_acceso, 21600);
  return { token: token, persona: Object.assign({}, persona), expira: vig.expira };
}

// ---------- Gestión de accesos (Coordinación) ----------

function accesosListar_(sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  const ahora = ahoraIso_();
  const correoDe = {};
  leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'correo']).forEach(f => { correoDe[String(f.codigo_acceso).toUpperCase()] = normalizarCorreo_(f.correo); });
  return leerTabla_('_accesos').map(a => ({
    id: a.id, creado: a.creado, correo: a.correo, codigo: a.codigo, nombre: a.nombre, cargo: a.cargo,
    registrado: !!a.codigo && correoDe[String(a.codigo).toUpperCase()] === normalizarCorreo_(a.correo),
    estado: a.estado === 'aprobado' && String(a.expira || '') <= ahora ? 'caducado' : a.estado,
    aprobado_por: a.aprobado_por, aprobado_el: a.aprobado_el, expira: a.expira
  })).filter(a => a.estado === 'pendiente' || a.estado === 'aprobado' || String(a.creado || '') > new Date(Date.now() - 60 * 86400000).toISOString())
    .sort((a, b) => String(b.creado || '').localeCompare(String(a.creado || '')));
}

function accesoAprobar_(id, codigo, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  const sol = leerTabla_('_accesos').find(a => String(a.id) === String(id));
  if (!sol || sol.estado !== 'pendiente') throw new Error('Esta solicitud ya no está pendiente.');
  return aprobarSolicitud_(sol, codigo, sesion.nombre_completo || sesion.codigo_acceso);
}

function aprobarSolicitud_(sol, codigo, quien) {
  const cod = String(codigo || sol.codigo || '').toUpperCase();
  if (!cod) throw new Error('Elija el cargo de esta persona antes de autorizarla.');
  const personas = leerTabla_(TABLA_PERSONAS);
  const p = personas.find(f => String(f.codigo_acceso).toUpperCase() === cod);
  if (!p) throw new Error('Cargo no encontrado: ' + cod);
  const c = normalizarCorreo_(sol.correo);
  if (normalizarCorreo_(p.correo) !== c && normalizarCorreo_(p.correo_institucional) !== c) {
    // Se asigna el correo de la solicitud a ese cargo (y su nombre si estaba vacío).
    const cambios = { correo: c };
    if (!p.nombre_completo && sol.nombre) cambios.nombre_completo = sol.nombre;
    actualizar_(TABLA_PERSONAS, cambios, [['eq', 'codigo_acceso', p.codigo_acceso]]);
    cerrarSesionesDe_(p.codigo_acceso);
    CacheService.getScriptCache().remove('ses_' + cod);
    Object.assign(p, cambios);
  }
  const fila = concederAcceso_(c, p, quien, sol.id);
  return { id: fila.id, estado: 'aprobado', expira: fila.expira };
}

function accesoRechazar_(id, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  actualizar_('_accesos', { estado: 'rechazado', aprobado_por: sesion.nombre_completo || sesion.codigo_acceso, aprobado_el: ahoraIso_() }, [['eq', 'id', id], ['eq', 'estado', 'pendiente']]);
  return true;
}

/** Quita el acceso a un cargo: su clave deja de valer y se cierran sus sesiones. */
function accesoRetirar_(codigo, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  const cod = String(codigo || '').toUpperCase();
  if (cod === String(sesion.codigo_acceso).toUpperCase()) throw new Error('No puede retirarse el acceso a sí mismo.');
  actualizar_('_accesos', { estado: 'retirado' }, [['eq', 'codigo', cod], ['eq', 'estado', 'aprobado']]);
  cerrarSesionesDe_(cod);
  return true;
}

/** La Coordinación invita a un cargo: equivale a autorizarlo y le llega su clave. */
function invitarPersona_(codigo, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  const p = leerTabla_(TABLA_PERSONAS).find(f => String(f.codigo_acceso).toUpperCase() === String(codigo).toUpperCase());
  if (!p || !p.correo) throw new Error('Esta persona no tiene correo registrado');
  const pend = solicitudPendiente_(p.correo);
  const fila = concederAcceso_(p.correo, p, sesion.nombre_completo || sesion.codigo_acceso, pend ? pend.id : null);
  return { expira: fila.expira };
}

/** Página que se abre desde el enlace «Autorizar / Rechazar» del correo a la Coordinación. */
function paginaAutorizacion_(par) {
  const id = String(par.solicitud || ''), accion = par.accion === 'rechazar' ? 'rechazar' : 'aprobar';
  const sol = leerTabla_('_accesos').find(a => String(a.id) === id);
  let cuerpo;
  if (!sol || firmaSolicitud_(id, accion) !== String(par.firma || '')) cuerpo = '<p>Enlace no válido.</p>';
  else if (sol.estado !== 'pendiente') cuerpo = '<p>Esta solicitud ya fue tramitada (' + escaparHtmlServidor_(sol.estado) + ').</p>';
  else cuerpo = '<p>' + (accion === 'aprobar' ? '¿Autorizar el acceso durante ' + DIAS_ACCESO + ' días a:' : '¿Rechazar la solicitud de:') + '</p>' +
    '<p><b>' + escaparHtmlServidor_(sol.nombre || '') + '</b><br>' + escaparHtmlServidor_(sol.correo) + '<br><span style="color:#5B6B7F">' + escaparHtmlServidor_(sol.cargo || '') + '</span></p>' +
    '<button id="b" onclick="this.disabled=true;google.script.run.withSuccessHandler(function(m){document.getElementById(\'r\').innerHTML=m;document.getElementById(\'b\').style.display=\'none\'}).withFailureHandler(function(e){document.getElementById(\'r\').textContent=e.message;}).tramitarSolicitudDesdeEnlace(\'' + id + '\',\'' + accion + '\',\'' + escaparHtmlServidor_(par.firma) + '\')" style="background:' + (accion === 'aprobar' ? '#1E8A4C' : '#C8312B') + ';color:#fff;border:0;padding:12px 20px;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer">' + (accion === 'aprobar' ? 'Sí, autorizar' : 'Sí, rechazar') + '</button><div id="r" style="margin-top:16px;font-weight:600"></div>';
  return HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;max-width:480px;margin:40px auto;padding:24px;border:1px solid #E3E8EF;border-radius:12px"><div style="font-size:12px;color:#5B6B7F">Comisión Nacional de la CPLP · Guinea Ecuatorial</div><h2 style="color:#0A2540;margin:6px 0 16px">Solicitud de acceso</h2>' + cuerpo + '</div>')
    .setTitle('Solicitud de acceso — CN-CPLP').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function tramitarSolicitudDesdeEnlace(id, accion, firma) {
  if (firmaSolicitud_(String(id), accion) !== String(firma)) throw new Error('Enlace no válido.');
  return conBloqueo_(() => {
    const sol = leerTabla_('_accesos').find(a => String(a.id) === String(id));
    if (!sol || sol.estado !== 'pendiente') return 'Esta solicitud ya fue tramitada.';
    if (accion === 'rechazar') {
      actualizar_('_accesos', { estado: 'rechazado', aprobado_por: 'Coordinación (enlace del correo)', aprobado_el: ahoraIso_() }, [['eq', 'id', sol.id]]);
      return 'Solicitud rechazada.';
    }
    const ocupante = leerColumnas_(TABLA_PERSONAS, ['codigo_acceso', 'correo']).find(f => String(f.codigo_acceso).toUpperCase() === String(sol.codigo || '').toUpperCase());
    if (!ocupante) return 'Esta solicitud no tiene cargo. Autorícela desde Administración en la plataforma.';
    if (ocupante.correo && normalizarCorreo_(ocupante.correo) !== normalizarCorreo_(sol.correo)) return 'Ese cargo ya lo ocupa otra persona. Revíselo y autorícelo desde Administración en la plataforma.';
    const r = aprobarSolicitud_(sol, null, 'Coordinación (enlace del correo)');
    return '✅ Acceso autorizado hasta el ' + fechaCorta_(r.expira) + '. La persona ya ha recibido su clave por correo.';
  });
}

// ---------- Sesiones ----------

function generacionSesiones_() { return PropertiesService.getScriptProperties().getProperty('GEN_SESIONES') || '1'; }
function claveCacheToken_(token) { return 'tok' + generacionSesiones_() + '_' + token; }

function cerrarSesionesDe_(codigo) {
  const cod = String(codigo || '').toUpperCase();
  const h = hoja_('_sesiones');
  leerTabla_('_sesiones').filter(f => String(f.codigo).toUpperCase() === cod).sort((a, b) => b.__fila - a.__fila).forEach(f => h.deleteRow(f.__fila));
  const props = PropertiesService.getScriptProperties();   // invalida todas las sesiones guardadas en caché
  props.setProperty('GEN_SESIONES', String(Number(generacionSesiones_()) + 1));
}

function codigoDeToken_(token) {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get(claveCacheToken_(token));
  if (enCache) return enCache;
  const fila = leerTabla_('_sesiones').find(f => f.token === token);
  if (!fila || !fila.expira || fila.expira < ahoraIso_()) return null;
  cache.put(claveCacheToken_(token), fila.codigo, 21600);
  return fila.codigo;
}

function cerrarSesionServidor_(token) {
  if (!token) return true;
  CacheService.getScriptCache().remove(claveCacheToken_(token));
  conBloqueo_(() => {
    const h = hoja_('_sesiones');
    const filas = leerTabla_('_sesiones').filter(f => f.token === token);
    filas.sort((a, b) => b.__fila - a.__fila).forEach(f => h.deleteRow(f.__fila));
    // Al salir, la clave usada deja de valer: para volver a entrar se pide una nueva de 6 cifras.
    filas.forEach(f => {
      const vig = accesoVigente_(f.correo);
      if (vig) actualizar_('_accesos', { clave: String(Math.floor(100000 + Math.random() * 900000)), clave_enviada: 'no' }, [['eq', 'id', vig.id]]);
    });
  });
  return true;
}

// ---------- Correos ----------

function escaparHtmlServidor_(t) {
  return String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function urlPlataforma_() {
  try { return ScriptApp.getService().getUrl() || 'https://tinyurl.com/CNCPLP-GE'; } catch (e) { return 'https://tinyurl.com/CNCPLP-GE'; }
}

function plantillaCorreo_(titulo, cuerpoHtml) {
  return '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #E3E8EF;border-radius:10px;overflow:hidden">' +
    '<div style="background:#0A2540;color:#fff;padding:18px 22px"><div style="font-size:12px;opacity:.75">Comisión Nacional de la CPLP · Guinea Ecuatorial</div>' +
    '<div style="font-size:19px;font-weight:700;margin-top:4px">' + escaparHtmlServidor_(titulo) + '</div></div>' +
    '<div style="height:4px;background:linear-gradient(90deg,#1E8A4C 33%,#fff 33%,#fff 66%,#C8312B 66%)"></div>' +
    '<div style="padding:20px 22px;font-size:14px;line-height:1.55;color:#0f1c2d">' + cuerpoHtml +
    '<p style="margin-top:22px"><a href="https://tinyurl.com/CNCPLP-GE" style="background:#0A2540;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Abrir la plataforma</a></p></div>' +
    '<div style="background:#F4F6FA;padding:12px 22px;font-size:11px;color:#5B6B7F">Oficina de la Lusofonía — Ministerio de Asuntos Exteriores, Cooperación Internacional y Diáspora</div></div>';
}

/** Envía un correo si queda cuota diaria (Gmail gratuito: unos 100 al día). */
function enviarCorreo_(para, asunto, html, obligatorio, adjuntos) {
  try {
    const restante = MailApp.getRemainingDailyQuota();
    if (restante < (obligatorio ? 1 : 15)) { console.warn('Sin cuota de correo para: ' + asunto); if (obligatorio) throw new Error('Se ha agotado el cupo diario de correos de Google. Inténtelo mañana.'); return false; }
    const opciones = { to: para, subject: asunto, htmlBody: html, name: 'Plataforma CN-CPLP' };
    if (adjuntos && adjuntos.length) opciones.attachments = adjuntos;
    MailApp.sendEmail(opciones);
    return true;
  } catch (err) {
    if (obligatorio) throw err;
    console.error(err); return false;
  }
}

function correosDeGrupos_(grupos) {
  const personas = leerTabla_(TABLA_PERSONAS).filter(p => p.correo);
  const lista = personas.filter(p => {
    const c = String(p.codigo_acceso || '').toUpperCase();
    return grupos.some(g => g === String(p.subcomite || '') || (g === 'ML' && c.indexOf('ML-') === 0) || (g === 'CS' && c.indexOf('CS-') === 0));
  }).map(p => normalizarCorreo_(p.correo));
  return lista.filter((c, i) => c && lista.indexOf(c) === i);
}

// ---------- Bandeja CPLP (correo entrante) ----------

function importarCorreoCPLP() {
  const etiqueta = GmailApp.getUserLabelByName('Plataforma-importado') || GmailApp.createLabel('Plataforma-importado');
  // Hilos nuevos + respuestas recientes en hilos ya importados (no se duplican: se comprueba cada mensaje).
  const hilos = GmailApp.search('in:inbox -label:Plataforma-importado newer_than:60d', 0, 25)
    .concat(GmailApp.search('in:inbox label:Plataforma-importado newer_than:2d', 0, 25));
  let nuevos = 0;
  const yaIds = {};
  leerColumnas_('bandeja', ['gmail_id']).forEach(f => { yaIds[f.gmail_id] = true; });
  hilos.forEach(hilo => {
    hilo.getMessages().forEach(m => {
      const de = m.getFrom();
      if (RUIDO_CORREO.test(de)) return;
      if (yaIds[m.getId()]) return;
      const adjuntos = [];
      m.getAttachments({ includeInlineImages: false }).forEach(a => {
        if (a.getSize() > 25 * 1024 * 1024) return;
        const ruta = 'bandeja/' + m.getId() + '/' + a.getName().replace(/[\\/]/g, '_');
        const archivo = crearArchivoPublico_(ruta, a.copyBlob());
        adjuntos.push({ nombre: a.getName(), url: urlPublicaDrive_(archivo) });
      });
      conBloqueo_(() => insertar_('bandeja', {
        gmail_id: m.getId(), fecha: m.getDate().toISOString(), remitente: de, asunto: m.getSubject() || '(sin asunto)',
        cuerpo: (m.getPlainBody() || '').substring(0, 30000), cuerpo_html: sanearHtmlCorreo_(m.getBody()), remitente_original: remitenteOriginal_(m.getPlainBody()), origen: 'correo',
        adjuntos: JSON.stringify(adjuntos), estado: 'sin_repartir'
      }));
      nuevos++;
    });
    hilo.addLabel(etiqueta);
  });
  if (nuevos > 0) {
    const coord = leerTabla_(TABLA_PERSONAS).filter(p => p.correo && veTodo_(p.codigo_acceso)).map(p => p.correo);
    if (coord.length) enviarCorreo_(coord.join(','), 'Bandeja CPLP: ' + nuevos + ' correo(s) nuevo(s) por repartir',
      plantillaCorreo_('Nuevos correos en la Bandeja CPLP', '<p>Han llegado <b>' + nuevos + '</b> correo(s) nuevo(s) del Secretariado Ejecutivo y otros remitentes de la CPLP. Entre en la plataforma para repartirlos a los subcomités.</p>'));
  }
  return { nuevos: nuevos };
}

function bandejaRepartir_(id, asignado, plazo, notas, sesion, ayuda) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la coordinación puede repartir');
  const grupos = (Array.isArray(asignado) ? asignado : String(asignado || '').split(',')).filter(Boolean);
  if (ayuda) {
    const fila = leerTabla_('bandeja').find(f => String(f.id) === String(id));
    if (!fila) throw new Error('No encontrado');
    const am = generarAyudaMemoria_(fila, grupos, plazo, ayuda, sesion);
    const r = conBloqueo_(() => actualizar_('bandeja', { asignado_a: grupos.join(','), plazo: plazo || '', notas: notas || '', estado: 'repartido',
      repartido_por: sesion.nombre_completo || sesion.codigo_acceso, repartido_el: new Date().toISOString(),
      ayuda_memoria: JSON.stringify(ayuda), ayuda_url: am.url }, [['eq', 'id', id]], sesion)[0]);
    const destinos = correosDeGrupos_(grupos);
    if (destinos.length) {
      let anexos = []; try { anexos = JSON.parse(fila.adjuntos || '[]'); } catch (e) {}
      const elegidos = anexos.filter(a => !ayuda.anexos || ayuda.anexos.indexOf(a.url) !== -1);
      enviarCorreo_(destinos.join(','), 'Ayuda Memoria — ' + fila.asunto,
        plantillaCorreo_('Ayuda Memoria: asunto asignado a su subcomité',
          '<p>La Coordinación de la Comisión Nacional le ha asignado el siguiente asunto de la CPLP:</p><p style="font-size:15px"><b>' + escaparHtmlServidor_(fila.asunto) + '</b></p>' +
          (plazo ? '<p>Plazo de respuesta: <b>' + escaparHtmlServidor_(fechaCorta_(plazo)) + '</b></p>' : '') +
          '<p>Adjuntamos la <b>Ayuda Memoria</b> con el resumen, lo que se solicita y las recomendaciones de lo que debe hacer. También está guardada en la carpeta de Documentos de su subcomité en la plataforma.</p>' +
          (elegidos.length ? '<p>Anexos del expediente:</p><ul>' + elegidos.map(a => '<li><a href="' + a.url + '">' + escaparHtmlServidor_(a.nombre) + '</a></li>').join('') + '</ul>' : '')),
        false, [am.blob]);
    }
    return r;
  }
  const r = actualizar_('bandeja', { asignado_a: grupos.join(','), plazo: plazo || '', notas: notas || '', estado: 'repartido',
    repartido_por: sesion.nombre_completo || sesion.codigo_acceso, repartido_el: new Date().toISOString() }, [['eq', 'id', id]], sesion)[0];
  const destinos = correosDeGrupos_(grupos);
  if (destinos.length && r) {
    enviarCorreo_(destinos.join(','), 'CPLP — asunto asignado a su subcomité: ' + r.asunto,
      plantillaCorreo_('Nuevo asunto de la CPLP para su subcomité',
        '<p>La Coordinación le ha asignado el siguiente asunto:</p><p style="font-size:15px"><b>' + escaparHtmlServidor_(r.asunto) + '</b></p>' +
        (plazo ? '<p>Plazo de respuesta: <b>' + escaparHtmlServidor_(plazo) + '</b></p>' : '') +
        (notas ? '<p>Indicaciones: ' + escaparHtmlServidor_(notas) + '</p>' : '') +
        '<p>Consulte el correo completo y sus adjuntos en la Bandeja CPLP de la plataforma.</p>'));
  }
  return r;
}

function bandejaEstado_(id, estado, notas, sesion) {
  const fila = leerTabla_('bandeja').find(f => String(f.id) === String(id));
  if (!fila) throw new Error('No encontrado');
  if (filtrarVisibles_('bandeja', [fila], sesion).length === 0) throw new Error('No tiene acceso a este asunto');
  const cambios = { estado: estado };
  if (notas) cambios.notas = (fila.notas ? fila.notas + '\n' : '') + '[' + (sesion.nombre_completo || sesion.codigo_acceso) + '] ' + notas;
  return actualizar_('bandeja', cambios, [['eq', 'id', id]], sesion)[0];
}

function avisarEquipoProyecto_(id, nuevos, sesion) {
  const pr = leerTabla_('proyectos').find(f => String(f.id) === String(id));
  if (!pr) return false;
  const personas = leerTabla_(TABLA_PERSONAS).filter(p => p.correo && nuevos.map(String).indexOf(String(p.codigo_acceso)) !== -1);
  if (!personas.length) return false;
  enviarCorreo_(personas.map(p => p.correo).join(','), 'Le han incluido en el equipo de redacción: ' + pr.titulo,
    plantillaCorreo_('Equipo de redacción de un proyecto CPLP',
      '<p>' + escaparHtmlServidor_(sesion.nombre_completo || '') + ' le ha incluido en el equipo que redacta:</p><p style="font-size:15px"><b>' + escaparHtmlServidor_(pr.titulo || '') + '</b></p>' +
      '<p>Entre en la pestaña «Proyectos y actividades» de la plataforma para trabajar en la propuesta, sus documentos y su grupo de mensajes.</p>'));
  return true;
}

// ---------- Instalación de la versión 2 ----------

function instalarVersion2() {
  soloEditor_();
  instalar();
  Object.keys(ESQUEMAS).forEach(t => hoja_(t));
  // Cargos: Embajador Adjunto y los dos Coordinadores (antes Puntos Focales Nacionales).
  const personas = leerTabla_(TABLA_PERSONAS);
  const h = hoja_(TABLA_PERSONAS);
  const cab = cabeceras_(h);
  personas.forEach(p => {
    const c = String(p.codigo_acceso || '').toUpperCase();
    if (c.indexOf('PFN-') === 0 && /punto focal nacional/i.test(String(p.rol || ''))) {
      h.getRange(p.__fila, cab.indexOf('rol') + 1).setNumberFormat('@').setValue('Coordinador/a de la Comisión Nacional');
    }
    if (p.correo) h.getRange(p.__fila, cab.indexOf('correo') + 1).setNumberFormat('@').setValue(normalizarCorreo_(p.correo));
  });
  if (!personas.some(p => String(p.codigo_acceso).toUpperCase() === 'EA-001')) {
    insertar_(TABLA_PERSONAS, { codigo_acceso: 'EA-001', rol: 'Embajador Adjunto', subcomite: 'GENERAL' });
  }
  if (leerTabla_('paises').length === 0) sembrarPaises();
  // Revisión automática del correo cada 15 minutos.
  const yaHay = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'importarCorreoCPLP');
  if (!yaHay) ScriptApp.newTrigger('importarCorreoCPLP').timeBased().everyMinutes(15).create();
  Logger.log('✅ VERSIÓN 2 INSTALADA. Correos que quedan hoy: ' + MailApp.getRemainingDailyQuota());
  const sinCorreo = leerTabla_(TABLA_PERSONAS).filter(p => !p.correo).length;
  Logger.log('Cargos sin correo asignado todavía: ' + sinCorreo + ' (asígnelos en la pestaña Administración).');
}

function sembrarPaises() {
  soloEditor_();
  PAISES_CPLP.forEach((p, i) => insertar_('paises', {
    codigo: p.codigo, orden: i + 1, nombre: p.nombre, nombre_pt: p.nombre_pt, bandera: p.bandera, capital: p.capital,
    datos: JSON.stringify(ampliarDatosPais_(p.codigo, p.datos)), actualizado: '2026-12-16'
  }));
}

// Añade a los datos de un país el gobierno, las instituciones, la geografía, el mapa, etc.
// Sustituye los textos por la versión desarrollada (dic. 2026); los datos de la ficha que falten se añaden.
function ampliarDatosPais_(codigo, datos) {
  const a = PAISES_AMPLIACION[codigo]; if (!a) return datos;
  const d = Object.assign({}, datos);
  const ficha = Object.assign({}, d.ficha || {});
  Object.keys(a.ficha || {}).forEach(k => { if (!ficha[k]) ficha[k] = a.ficha[k]; });
  d.ficha = ficha;
  ['geografia', 'historia', 'politica', 'economia', 'sociedad', 'cultura', 'relaciones', 'instituciones', 'gobierno', 'bbox', 'fuentes'].forEach(k => { if (a[k]) d[k] = a[k]; });
  return d;
}

// Mantenimiento: carga la información ampliada y los gobiernos actualizados (diciembre de 2026).
function actualizarPaises() {
  soloEditor_();
  const filas = leerTabla_('paises');
  if (!filas.length) { sembrarPaises(); Logger.log('Países sembrados con la información ampliada.'); return; }
  let n = 0;
  filas.forEach(f => {
    let d = {}; try { d = JSON.parse(f.datos || '{}'); } catch (e) {}
    actualizar_('paises', { datos: JSON.stringify(ampliarDatosPais_(f.codigo, d)), actualizado: '2026-12-16' }, [['eq', 'id', f.id]]);
    n++;
  });
  Logger.log('✅ PAÍSES ACTUALIZADOS: ' + n);
}

const PAISES_AMPLIACION = {"AO": {"bbox": [11.6, -18.1, 24.1, -4.3], "ficha": {"Capital": "Luanda", "Organización territorial": "21 provincias (reforma de 2024)", "Fiesta nacional": "11 de noviembre (Día de la Independencia)", "Huso horario": "UTC+1", "Prefijo telefónico": "+244", "Dominio de internet": ".ao", "Organizaciones": "ONU, UA, SADC, CEEAC, OPEP (hasta 2024), CPLP, ZOPACAS"}, "geografia": "Angola es el séptimo país más extenso de África, con algo más de 1,24 millones de km², una superficie equivalente a dos veces y media la de España. Se sitúa en la costa occidental del África austral, frente al océano Atlántico, con una línea de costa de unos 1 650 km que se extiende desde la desembocadura del río Congo hasta la del Cunene, en la frontera con Namibia. Limita al norte y al nordeste con la República Democrática del Congo, al este con Zambia y al sur con Namibia. La provincia de Cabinda, rica en petróleo, forma un enclave separado del resto del territorio por una estrecha franja de la RD del Congo y limita también con la República del Congo.\nEl relieve se organiza en tres grandes franjas. La llanura litoral, estrecha y árida en el sur, se ensancha hacia el norte. Tras ella se elevan escarpes y una zona de transición que da paso a la gran meseta central (el Planalto), con altitudes de entre 1 000 y 1 800 metros; allí se encuentra el pico más alto del país, el Morro do Moco, de 2 620 metros, en la provincia de Huambo. Hacia el este el terreno desciende suavemente hacia las cuencas del Zambeze y del Congo.\nAngola es un gran depósito de agua del continente: en su meseta nacen ríos como el Kwanza, el más largo íntegramente angoleño y fundamental para la producción hidroeléctrica (presas de Capanda, Cambambe y Laúca), el Cunene, el Kubango (Okavango), que alimenta el delta del mismo nombre en Botsuana, y afluentes del Zambeze y del Congo.\nEl clima es tropical, con una estación de lluvias de octubre a abril y una estación seca y más fresca (cacimbo) de mayo a septiembre, suavizada en la costa por la corriente fría de Benguela. El sur es semiárido y el suroeste está ocupado por el desierto de Namibe, donde crece la Welwitschia mirabilis, planta emblemática que figura en el escudo nacional. El norte y Cabinda conservan selva húmeda (bosque del Maiombe), y el país cuenta con parques nacionales como Quiçama, Iona, Cangandala —refugio de la palanca negra gigante, antílope símbolo nacional— y Luengue-Luiana, integrado en el área transfronteriza Kavango-Zambeze (KAZA).\nTras la reforma de la división político-administrativa aprobada en 2024, el país pasó de 18 a 21 provincias, con la creación de, entre otras, Icolo e Bengo, Cuando y Cubango, y Moxico Leste. Luanda, la capital, es con diferencia la mayor aglomeración urbana, con varios millones de habitantes; otras ciudades importantes son Huambo, Lobito, Benguela, Lubango, Cabinda, Malanje y Saurimo.", "relaciones": "Angola y Guinea Ecuatorial comparten la condición de Estados del Golfo de Guinea y del África central y austral productores de petróleo y gas, y mantienen relaciones de cooperación en los ámbitos político, energético y de seguridad marítima. Ambos son miembros de la CEEAC (Comunidad Económica de los Estados del África Central), de la Comisión del Golfo de Guinea —cuya sede se encuentra en Luanda—, de la Unión Africana y de la ZOPACAS.\nEn el marco de la CPLP, Angola fue uno de los Estados que apoyaron la adhesión de Guinea Ecuatorial como miembro de pleno derecho en la Cumbre de Dili de 2014. Angola ocupó la presidencia de turno de la Comunidad entre 2021 y 2023 y la angoleña Maria de Fátima Jardim es actualmente Secretaria Ejecutiva de la CPLP, lo que hace de Luanda un interlocutor especialmente relevante para la Oficina de la Lusofonía.\nÁreas de interés para la cooperación bilateral son el intercambio de experiencias en la gestión del sector de hidrocarburos y del contenido local (Sonangol, ANPG), la formación en lengua portuguesa, la diplomacia de la paz en la región y la seguridad marítima frente a la piratería en el Golfo de Guinea.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 220 diputados. Presidente: Adão de Almeida (desde noviembre de 2025)."], ["Tribunal Constitucional", "Garante de la Constitución de 2010 y juez de los procesos electorales."], ["Tribunal Supremo", "Máxima instancia de la jurisdicción común."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco Nacional de Angola (BNA)", "Banco central; emite el kwanza."], ["Comisión Nacional Electoral (CNE)", "Organiza las elecciones generales (próximas: 2027)."], ["Consejo de la República", "Órgano consultivo del Presidente."], ["Sonangol", "Empresa nacional de hidrocarburos."], ["Agencia Nacional de Petróleo, Gas y Biocombustibles (ANPG)", "Regulador y concesionario del sector petrolero."]], "fuentes": "Decretos presidenciales publicados en el Diário da República (lex.ao), Presidencia de la República de Angola, CIA World Leaders (mayo de 2026), prensa (Ver Angola, ANGOP).", "gobierno": {"nota": "Gobierno de João Lourenço — composición a abril de 2026 (últimos cambios: Casa Civil y Administración del Territorio en nov. 2025; Educación en feb. 2026; Casa Militar y Defensa en abr. 2026).", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "João Manuel Gonçalves Lourenço"], ["Vicepresidenta de la República", "Esperança Maria Eduardo Francisco da Costa"], ["Ministro de Estado para la Coordinación Económica", "José de Lima Massano"], ["Ministro de Estado y Jefe de la Casa Civil del Presidente", "Dionísio Manuel da Fonseca"], ["Ministra de Estado para el Área Social", "Maria do Rosário Teixeira de Alva Sequeira Bragança"], ["Ministro de Estado y Jefe de la Casa Militar del Presidente", "João Ernesto dos Santos «Liberdade»"], ["Ministro de Defensa Nacional, Antiguos Combatientes y Veteranos de la Patria", "Lúcio Gonçalves Amaral"], ["Ministro del Interior", "Manuel Gomes da Conceição Homem"], ["Ministro de Relaciones Exteriores", "Téte António"], ["Ministro de la Administración del Territorio", "Daniel Félix Neto"], ["Ministro de Justicia y Derechos Humanos", "Marcy Cláudio Lopes"], ["Ministra de Finanzas", "Vera Esperança dos Santos Daves de Sousa"], ["Ministro de Economía y Planificación", "Victor Hugo Guilherme"], ["Ministra de Administración Pública, Trabajo y Seguridad Social", "Teresa Rodrigues Dias"], ["Ministro de Agricultura y Bosques", "Isaac Francisco Maria dos Anjos"], ["Ministra de Pesca y Recursos Marinos", "Carmen do Sacramento Neto"], ["Ministro de Industria y Comercio", "Rui Miguêns de Oliveira"], ["Ministro de Recursos Minerales, Petróleo y Gas", "Diamantino Pedro Azevedo"], ["Ministro de Energía y Aguas", "João Baptista Borges"], ["Ministro de Transportes", "Ricardo Daniel Sandão Queirós Viegas de Abreu"], ["Ministro de Obras Públicas, Urbanismo y Vivienda", "Carlos Alberto Gregório dos Santos"], ["Ministro de Telecomunicaciones, Tecnologías de la Información y Comunicación Social", "Mário Augusto da Silva Oliveira"], ["Ministro de Enseñanza Superior, Ciencia, Tecnología e Innovación", "Albano Vicente Lopes Ferreira"], ["Ministra de Educación", "Erika Linete Batalha de Carvalho Aires"], ["Ministra de Salud", "Sílvia Paula Valentim Lutucuta"], ["Ministra de Acción Social, Familia y Promoción de la Mujer", "Ana Paula da Silva do Sacramento Neto"], ["Ministra de Ambiente", "Ana Paula Chantre Luna de Carvalho Pereira"], ["Ministro de Cultura", "Filipe Silvino de Pina Zau"], ["Ministro de Turismo", "Márcio de Jesus Lopes Daniel"], ["Ministro de Juventud y Deportes", "Rui Luís Falcão Pinto de Andrade"]]}, "historia": "El territorio de la actual Angola estuvo habitado desde antiguo por pueblos cazadores-recolectores de lengua joisán, que fueron desplazados progresivamente por las migraciones bantúes a lo largo del primer milenio. A finales de la Edad Media se habían consolidado varios estados organizados: el Reino del Congo en el norte, con capital en Mbanza Kongo (cuyo centro histórico es hoy Patrimonio Mundial de la UNESCO), el Reino de Ndongo en el valle del Kwanza —cuyos soberanos llevaban el título de ngola, origen del nombre del país—, el Reino de Matamba y los reinos ovimbundu de la meseta central.\nLos navegantes portugueses, con Diogo Cão, llegaron a la desembocadura del Congo en 1482 y establecieron relaciones diplomáticas y comerciales con el Reino del Congo. En 1575 Paulo Dias de Novais fundó São Paulo de Luanda, base de la conquista del interior. Durante más de tres siglos, la economía colonial giró en torno a la trata atlántica de esclavos, que deportó a varios millones de personas, en gran parte hacia Brasil, con el que Angola mantuvo una relación muy estrecha. La resistencia más recordada es la de la reina Njinga Mbande de Ndongo y Matamba (siglo XVII), que combinó la diplomacia y la guerra frente a los portugueses y es hoy una figura de referencia nacional. Luanda estuvo ocupada por los neerlandeses entre 1641 y 1648.\nTras la abolición de la trata en el siglo XIX y la Conferencia de Berlín (1884-1885), Portugal impuso la ocupación efectiva del interior, que no se completó hasta las primeras décadas del siglo XX. El régimen colonial, con el trabajo forzado, los cultivos obligatorios y la distinción entre «indígenas» y «asimilados», generó un fuerte descontento. En la década de 1950 surgieron los movimientos nacionalistas: el MPLA (1956), el FNLA y, más tarde, la UNITA (1966). La lucha armada comenzó en 1961, con la revuelta de la Baixa de Cassanje y los ataques del 4 de febrero en Luanda.\nLa Revolución de los Claveles en Portugal (25 de abril de 1974) abrió el camino a la descolonización. Los Acuerdos de Alvor (enero de 1975) preveían un gobierno de transición de los tres movimientos, pero el enfrentamiento entre ellos, con intervención de potencias extranjeras en el contexto de la Guerra Fría, desembocó en guerra. El 11 de noviembre de 1975 Agostinho Neto, líder del MPLA, proclamó la independencia en Luanda.\nSiguió una larga guerra civil entre el gobierno del MPLA, apoyado por la URSS y Cuba, y la UNITA de Jonas Savimbi, apoyada por Sudáfrica y Estados Unidos. Tras la muerte de Neto en 1979, José Eduardo dos Santos asumió la presidencia, que ocupó hasta 2017. La batalla de Cuito Cuanavale (1987-1988) y los Acuerdos de Nueva York (1988) llevaron a la retirada de las tropas cubanas y sudafricanas y a la independencia de Namibia. Los Acuerdos de Bicesse (1991) introdujeron el multipartidismo y las primeras elecciones (1992), pero la UNITA no aceptó los resultados y la guerra se reanudó; el Protocolo de Lusaka (1994) tampoco logró una paz duradera.\nLa guerra terminó tras la muerte de Savimbi en combate, con el Memorando de Entendimiento de Luena del 4 de abril de 2002, fecha que se celebra como Día de la Paz y la Reconciliación Nacional. Comenzó entonces una etapa de reconstrucción impulsada por el auge petrolero. En 2010 se aprobó una nueva Constitución y en 2017 João Lourenço sucedió a dos Santos, lanzando una campaña contra la corrupción y reformas económicas; fue reelegido en 2022. En noviembre de 2025 el país celebró el cincuentenario de su independencia.", "politica": "Angola es una república presidencialista regida por la Constitución de 2010, revisada en 2021. El Presidente de la República es a la vez Jefe de Estado y Jefe del Ejecutivo, y Comandante en Jefe de las Fuerzas Armadas. No existe la figura del Primer Ministro: el Presidente dirige el Gobierno con el apoyo de la Vicepresidenta, de los Ministros de Estado (coordinación económica, área social y jefaturas de la Casa Civil y la Casa Militar) y de los ministros sectoriales.\nEl sistema electoral es singular: no hay elección presidencial separada. En las elecciones generales, celebradas cada cinco años, se eligen los 220 diputados de la Asamblea Nacional por representación proporcional y es elegido Presidente el cabeza de lista del partido más votado, y Vicepresidente el número dos. El mandato presidencial está limitado a dos periodos. Las últimas elecciones generales se celebraron en agosto de 2022 y las próximas están previstas para 2027.\nEl MPLA (Movimiento Popular de Liberación de Angola) gobierna desde la independencia. En 2022 obtuvo cerca del 51 % de los votos y 124 escaños, mientras que la UNITA, principal fuerza de oposición, alcanzó su mejor resultado histórico, con alrededor del 44 % y 90 escaños, especialmente fuerte en Luanda. Otras formaciones con representación son el PRS, la FNLA y el PHA. En la oposición destaca el Frente Patriótico Unido, plataforma que agrupa a la UNITA, al Bloque Democrático y a otros sectores.\nEl poder judicial está encabezado por el Tribunal Constitucional, el Tribunal Supremo, el Tribunal de Cuentas y el Tribunal Supremo Militar; la Procuraduría General de la República ejerce la acción penal. Un tema recurrente del debate político es la descentralización: la Constitución prevé autarquías locales (municipios con órganos electos), cuya implantación lleva años aplazada y forma parte de la agenda legislativa.\nEn la agenda del Gobierno de João Lourenço destacan la lucha contra la corrupción y la recuperación de activos, la diversificación de la economía, la reforma del Estado y la nueva división administrativa, así como un papel diplomático activo en la región, en particular como mediador en el conflicto del este de la RD del Congo. Angola ejerció la presidencia de turno de la Unión Africana en 2025.", "economia": "Angola es una de las mayores economías del África subsahariana y el segundo productor de petróleo del continente tras Nigeria, con una producción en torno a 1,1 millones de barriles diarios procedentes sobre todo de yacimientos marinos en aguas profundas. El petróleo y el gas representan más del 90 % de las exportaciones y una parte importante de los ingresos fiscales, lo que hace a la economía muy sensible a los precios internacionales. En enero de 2024 Angola abandonó la OPEP por desacuerdo con las cuotas de producción. Exporta también gas natural licuado desde la planta de Soyo.\nEl segundo gran recurso es el diamante: Angola figura entre los primeros productores mundiales por valor, con la mina de Catoca y el nuevo proyecto de Luele en Lunda Sul. La empresa pública Endiama dirige el sector y el país impulsa la talla y la comercialización local. Hay además yacimientos de hierro, oro, cobre, fosfatos y tierras raras en exploración.\nLa agricultura ocupa a una parte muy grande de la población, aunque gran parte es de subsistencia. Antes de la independencia Angola fue un gran exportador de café, algodón y sisal. El Gobierno promueve la recuperación agrícola y la reducción de importaciones de alimentos mediante programas como el PRODESI y el Plan Nacional de Fomento de la Producción de Granos (Planagrão). La pesca, favorecida por la corriente de Benguela, es otro sector con potencial.\nEn infraestructuras destacan el Corredor del Lobito, que une el puerto de Lobito por el ferrocarril de Benguela con las zonas mineras de la RD del Congo y Zambia, con apoyo de Estados Unidos y la Unión Europea; el nuevo Aeropuerto Internacional Dr. António Agostinho Neto de Luanda; y una red de presas hidroeléctricas que aporta la mayor parte de la electricidad.\nLa moneda es el kwanza (AOA), que sufrió fuertes devaluaciones en 2016-2018 y 2023, con alta inflación. El país arrastra un elevado endeudamiento externo, en buena parte con China y garantizado con petróleo. Los principales socios comerciales son China, India, la Unión Europea (Portugal, España, Países Bajos), Emiratos Árabes Unidos y Sudáfrica. La economía crece de forma moderada y los retos principales son la diversificación, el empleo juvenil, la reducción de la pobreza y el clima de negocios.", "sociedad": "Angola tiene más de 37 millones de habitantes y una de las poblaciones más jóvenes del mundo: la edad media ronda los 16 años y la tasa de fecundidad es alta, por lo que la población crece cerca de un 3 % anual. Alrededor de dos tercios vive en zonas urbanas, y la provincia de Luanda concentra a más de una cuarta parte de la población.\nLa sociedad es étnicamente diversa. Los principales grupos son los ovimbundu (cerca de un tercio de la población, en la meseta central), los ambundu (en torno a una cuarta parte, en Luanda y el valle del Kwanza) y los bakongo (en el norte), seguidos de los lunda-chokwe, nganguela, nyaneka-humbe, ovambo y herero, además de pequeñas comunidades joisán. Hay una población mestiza y comunidades de origen portugués, así como importantes colectivos de migrantes.\nEl portugués es la lengua oficial y la más hablada, sobre todo en las ciudades, donde es lengua materna de gran parte de los jóvenes. Conviven con él las lenguas nacionales, entre ellas el umbundu, el kimbundu, el kikongo, el chokwe, el nganguela y el kwanyama, que el Estado promueve en la enseñanza.\nLa mayoría de la población es cristiana: católicos y protestantes de numerosas confesiones, con un fuerte crecimiento de las iglesias evangélicas y de iglesias de origen africano como la tocoísta. Pervive también la religiosidad tradicional.\nLa guerra dejó secuelas en educación, sanidad y en minas antipersona, cuya retirada continúa. Se han logrado avances en escolarización y esperanza de vida, pero persisten grandes desigualdades entre Luanda y el interior y entre ricos y pobres, y la pobreza, la malnutrición y el desempleo juvenil siguen siendo desafíos importantes. Las universidades principales son la Universidad Agostinho Neto, pública, y numerosas universidades privadas.", "cultura": "La cultura angoleña es el resultado de la mezcla de las tradiciones bantúes con siglos de contacto con Portugal y Brasil. La música y la danza ocupan un lugar central: el semba, ritmo urbano de Luanda considerado antecesor de la samba brasileña, fue popularizado por grupos como N'gola Ritmos y artistas como Bonga, Elias dia Kimuezo y Paulo Flores. La kizomba, nacida en los años ochenta, se ha extendido por todo el mundo, y el kuduro, música electrónica y danza enérgica surgida en los barrios de Luanda, es un fenómeno juvenil internacional.\nLa literatura angoleña es una de las más ricas de la lengua portuguesa. Agostinho Neto, primer Presidente, fue también un poeta destacado; entre los autores más reconocidos figuran José Luandino Vieira, Pepetela (Premio Camões 1997), José Eduardo Agualusa, Ondjaki, Ana Paula Tavares y Arlindo Barbeitos.\nEl arte tradicional es muy apreciado, en especial la escultura de los pueblos chokwe —máscaras como Mwana Pwo y la figura del Pensador (Kuku Ngambo), símbolo de la cultura nacional—, así como los textiles, la cestería y la cerámica. El Carnaval de Luanda, con sus grupos tradicionales que desfilan por la Marginal, es una de las fiestas más populares.\nLa gastronomía se basa en el funge (pasta de harina de mandioca o maíz) que acompaña guisos como la muamba de galinha (pollo con aceite de palma y quiabo), el calulu de pescado y el mufete (pescado a la parrilla con frijoles en aceite de palma). La capoeira tiene raíces en las tradiciones angoleñas.\nEn el deporte, el baloncesto ocupa un lugar especial: la selección angoleña ha sido durante décadas la más laureada de África, con más de diez títulos continentales. El fútbol es muy popular y la selección, los «Palancas Negras», participó en el Mundial de 2006. Mbanza Kongo, antigua capital del Reino del Congo, es Patrimonio Mundial de la UNESCO desde 2017."}, "BR": {"bbox": [-74.0, -33.8, -34.7, 5.3], "ficha": {"Capital": "Brasilia", "Organización territorial": "26 estados y el Distrito Federal", "Fiesta nacional": "7 de septiembre (Día de la Independencia)", "Husos horarios": "UTC−2 a UTC−5 (Brasilia: UTC−3)", "Prefijo telefónico": "+55", "Dominio de internet": ".br", "Organizaciones": "ONU, G20, BRICS, Mercosur, OEA, CPLP, ZOPACAS"}, "geografia": "Brasil es el país más extenso de América Latina y el quinto del mundo, con unos 8,5 millones de km²: ocupa casi la mitad del continente sudamericano y tiene frontera con todos los países de América del Sur excepto Chile y Ecuador. Su costa atlántica se extiende a lo largo de unos 7 400 km, y su territorio incluye islas oceánicas como Fernando de Noronha y el archipiélago de São Pedro y São Paulo.\nBrasil se divide en cinco grandes regiones: Norte (la Amazonía), Nordeste, Centro-Oeste, Sudeste y Sur. La Amazonía brasileña abarca cerca del 60 % de la mayor selva tropical del planeta y la mayor parte de la cuenca del río Amazonas, el más caudaloso del mundo. Otros biomas son el Cerrado, la gran sabana del centro del país, de enorme biodiversidad y hoy principal frontera agrícola; la Mata Atlántica, muy reducida por la urbanización; la Caatinga semiárida del Nordeste; el Pantanal, uno de los mayores humedales del mundo; y la Pampa del extremo sur.\nEl relieve está dominado por mesetas antiguas (los planaltos brasileño y de las Guayanas) y por grandes llanuras fluviales. El punto más alto es el Pico da Neblina (2 995 m), en la frontera con Venezuela. Además del Amazonas, destacan las cuencas del Paraná —con la central de Itaipú, compartida con Paraguay, y las cataratas del Iguazú— y del São Francisco, el «río de la integración nacional».\nEl clima es mayoritariamente tropical y ecuatorial, con un sur subtropical en el que puede helar en invierno. Brasil es el país con mayor biodiversidad del planeta y una potencia en agua dulce. La deforestación de la Amazonía y del Cerrado es uno de los grandes desafíos ambientales; el país acogió en 2025 la COP30 sobre cambio climático en Belém.\nLa organización territorial es federal, con 26 estados y el Distrito Federal, donde se encuentra Brasilia, capital desde 1960. Las mayores ciudades son São Paulo, una de las mayores metrópolis del mundo, Río de Janeiro, Brasilia, Salvador de Bahía, Fortaleza, Belo Horizonte, Manaos, Curitiba y Recife.", "relaciones": "Brasil es el país más poblado y la mayor economía de la CPLP, de la que fue fundador en 1996. Su peso en la Comunidad se refleja en la difusión del portugués —gran parte de los hablantes de la lengua son brasileños— y en su política de cooperación Sur-Sur con los países africanos de lengua portuguesa, canalizada a través de la Agência Brasileira de Cooperação (ABC) y de instituciones como Embrapa, Fiocruz, el SENAI y las universidades federales.\nCon Guinea Ecuatorial comparte la pertenencia a la ZOPACAS y a la CPLP, y existen relaciones diplomáticas bilaterales con embajadas residentes. Ámbitos de interés para la cooperación son la formación técnica y universitaria, la agricultura tropical, la salud pública, la gestión de recursos energéticos y la enseñanza del portugués, en la que Brasil ofrece becas y lectorados. El nuevo mandato de Lula (desde enero de 2027) anuncia la continuidad de la apuesta brasileña por África.", "instituciones": [["Congreso Nacional", "Parlamento bicameral: Cámara de los Diputados (513 escaños; presidente Hugo Motta desde febrero de 2025) y Senado Federal (81 escaños; presidente Davi Alcolumbre desde febrero de 2025)."], ["Supremo Tribunal Federal (STF)", "Corte constitucional y suprema, de 11 magistrados."], ["Tribunal Superior Electoral (TSE)", "Organiza y supervisa las elecciones."], ["Banco Central do Brasil", "Banco central autónomo. Presidente: Gabriel Galípolo (desde enero de 2025)."], ["Ministério das Relações Exteriores (Itamaraty)", "Diplomacia brasileña."], ["Agência Brasileira de Cooperação (ABC)", "Coordina la cooperación técnica Sur-Sur, incluida la dirigida a los PALOP."], ["Petrobras", "Empresa estatal de petróleo."], ["BNDES", "Banco Nacional de Desarrollo Económico y Social."]], "fuentes": "Planalto y portales ministeriales (gov.br), CIA World Leaders (mayo de 2026), prensa. El nuevo mandato de Lula comienza el 1 de enero de 2027 y puede traer cambios de gabinete.", "gobierno": {"nota": "Gobierno de Lula da Silva — composición a mayo de 2026, tras la salida de los ministros que se presentaron a las elecciones de octubre. Puede cambiar con el nuevo mandato que empieza el 1 de enero de 2027.", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "Luiz Inácio Lula da Silva"], ["Vicepresidente de la República", "Geraldo Alckmin"], ["Ministra Jefa de la Casa Civil", "Miriam Belchior"], ["Ministro Secretario General de la Presidencia", "Guilherme Boulos"], ["Ministro del Gabinete de Seguridad Institucional", "Marcos Antonio Amaro dos Santos"], ["Ministro de Relaciones Exteriores", "Mauro Vieira"], ["Ministro de Hacienda", "Dario Durigan"], ["Ministro de Planificación y Presupuesto", "Bruno Moretti"], ["Ministra de Gestión e Innovación en los Servicios Públicos", "Esther Dweck"], ["Ministro de Defensa", "José Múcio Monteiro"], ["Ministro de Justicia y Seguridad Pública", "Wellington César Lima e Silva"], ["Ministro de Desarrollo, Industria, Comercio y Servicios", "Márcio Elias Rosa"], ["Ministro de Agricultura y Ganadería", "André de Paula"], ["Ministra de Desarrollo Agrario y Agricultura Familiar", "Fernanda Machiaveli"], ["Ministro de Minas y Energía", "Alexandre Silveira"], ["Ministro de Medio Ambiente y Cambio Climático", "João Paulo Capobianco"], ["Ministro de Educación", "Leonardo Barchini"], ["Ministro de Salud", "Alexandre Padilha"], ["Ministra de Ciencia, Tecnología e Innovación", "Luciana Santos"], ["Ministro de Desarrollo y Asistencia Social, Familia y Combate al Hambre", "Wellington Dias"], ["Ministro de Trabajo y Empleo", "Luiz Marinho"], ["Ministro de Previsión Social", "Wolney Queiroz"], ["Ministro de Integración y Desarrollo Regional", "Waldez Góes"], ["Ministro de las Ciudades", "Vladimir Lima"], ["Ministro de Transportes", "George Santoro"], ["Ministro de Puertos y Aeropuertos", "Tomé Barros Monteiro da Franca"], ["Ministro de Comunicaciones", "Frederico Siqueira"], ["Ministra de Cultura", "Margareth Menezes"], ["Ministro de Turismo", "Gustavo Feliciano"], ["Ministro del Deporte", "Paulo Henrique Cordeiro Perna"], ["Ministra de Derechos Humanos y Ciudadanía", "Janine Mello dos Santos"], ["Ministra de Igualdad Racial", "Raquel Barros"], ["Ministra de las Mujeres", "Márcia Lopes"], ["Ministro de los Pueblos Indígenas", "Eloy Terena"], ["Ministro de la Contraloría General de la Unión", "Vinícius Marques de Carvalho"], ["Abogado General de la Unión", "Jorge Messias"]]}, "historia": "Antes de la llegada de los europeos, el territorio estaba habitado por millones de indígenas de pueblos tupí-guaraní, macro-yê, arawak, karib y otros. El 22 de abril de 1500 la flota de Pedro Álvares Cabral llegó a la costa de la actual Bahía y tomó posesión de la tierra para la Corona portuguesa, en virtud del Tratado de Tordesillas (1494).\nLa explotación inicial del palo brasil dio nombre al país. A partir de 1530 Portugal organizó la colonización mediante las capitanías hereditarias y, en 1549, con un Gobierno General con sede en Salvador. La economía colonial se basó en el ciclo del azúcar en el Nordeste, con trabajo de africanos esclavizados —Brasil recibió alrededor de cuatro millones, la mayor cifra de las Américas, en gran parte procedentes de Angola, el golfo de Benín y Mozambique—, y desde finales del siglo XVII en el ciclo del oro y los diamantes de Minas Gerais. La resistencia de los esclavizados tuvo su símbolo en el quilombo de Palmares y en su líder Zumbi, cuya muerte (20 de noviembre) se recuerda como Día de la Conciencia Negra.\nEn 1808 la familia real portuguesa, huyendo de las tropas de Napoleón, se instaló en Río de Janeiro, que pasó a ser la capital del Imperio portugués, y en 1815 Brasil fue elevado a reino unido con Portugal. Tras el regreso de Juan VI a Lisboa, su hijo Pedro proclamó la independencia el 7 de septiembre de 1822 («Grito de Ipiranga») y se convirtió en el emperador Pedro I. El Imperio duró hasta 1889, con Pedro II como gran figura del siglo XIX. La esclavitud fue abolida en 1888 con la Ley Áurea, siendo Brasil el último país de las Américas en hacerlo.\nLa República fue proclamada el 15 de noviembre de 1889. La «República Vieja» estuvo dominada por las oligarquías cafeteras de São Paulo y Minas Gerais. La Revolución de 1930 llevó al poder a Getúlio Vargas, que gobernó hasta 1945 —incluido el Estado Novo autoritario— y de nuevo entre 1951 y 1954, impulsando la industrialización y la legislación laboral. Juscelino Kubitschek (1956-1961) construyó Brasilia.\nEn 1964 un golpe militar instauró una dictadura que duró hasta 1985, marcada por la represión y por el llamado «milagro económico». La redemocratización culminó con la Constitución de 1988. Tras la hiperinflación de los años ochenta, el Plan Real (1994) estabilizó la economía con Fernando Henrique Cardoso. Luiz Inácio Lula da Silva gobernó entre 2003 y 2010, con fuertes programas sociales; le sucedió Dilma Rousseff, destituida en 2016. Tras los gobiernos de Michel Temer y Jair Bolsonaro (2019-2022), Lula volvió a la presidencia en 2023 y fue reelegido en octubre de 2026 para un nuevo mandato que comienza el 1 de enero de 2027.", "politica": "Brasil es una república federal presidencialista regida por la Constitución de 1988. El Presidente de la República, elegido por sufragio universal directo a dos vueltas para un mandato de cuatro años con posibilidad de una reelección consecutiva, es Jefe de Estado y de Gobierno y nombra libremente a los ministros. El voto es obligatorio para los ciudadanos de 18 a 70 años.\nEl poder legislativo corresponde al Congreso Nacional, bicameral: la Cámara de los Diputados, con 513 miembros elegidos por representación proporcional en cada estado, y el Senado Federal, con 81 senadores (tres por estado y por el Distrito Federal) elegidos para ocho años. El sistema de partidos está muy fragmentado, por lo que los gobiernos dependen de coaliciones amplias; tiene gran peso el bloque de partidos de centro conocido como «Centrão».\nCada estado cuenta con su propio gobernador y asamblea legislativa, y los más de 5 500 municipios eligen alcalde y cámara municipal. El poder judicial es independiente: el Supremo Tribunal Federal, con 11 ministros, actúa como corte constitucional y ha tenido un papel destacado en la vida política reciente; el Tribunal Superior Electoral organiza unas elecciones con urnas electrónicas reconocidas por su rapidez.\nEl Partido de los Trabajadores (PT) de Lula gobierna en coalición con partidos de centro y de izquierda, con Geraldo Alckmin (PSB) como Vicepresidente. La oposición está liderada por el Partido Liberal (PL) del expresidente Jair Bolsonaro, declarado inelegible por la justicia electoral y condenado en 2025 por el Supremo Tribunal Federal por su participación en la trama golpista posterior a las elecciones de 2022.\nEn política exterior, Brasil defiende el multilateralismo, la reforma del Consejo de Seguridad de la ONU —al que aspira como miembro permanente—, la cooperación Sur-Sur y la integración regional. En los últimos años ha presidido el G20 (2024), acogido la cumbre de los BRICS y la COP30 (2025) y desempeña un papel activo en el Mercosur, que en 2024 cerró un acuerdo comercial con la Unión Europea.", "economia": "Brasil es la mayor economía de América Latina y una de las diez mayores del mundo, con un PIB que supera los 2 billones de dólares. Es una economía diversificada, con un importante sector de servicios, una base industrial amplia y una agricultura de altísima productividad.\nEl agronegocio es el gran motor exportador: Brasil es el primer productor y exportador mundial de soja, café, azúcar, zumo de naranja y carne de vacuno y de pollo, y uno de los grandes en maíz y algodón. La Embrapa, empresa pública de investigación agropecuaria, es una referencia mundial en agricultura tropical y ha cooperado ampliamente con países africanos.\nEn recursos minerales destaca el hierro (Vale es una de las mayores mineras del mundo), además de bauxita, niobio, oro y manganeso. En energía, Petrobras explota los grandes yacimientos marinos del presal, que han convertido a Brasil en uno de los diez mayores productores de petróleo. La matriz eléctrica es una de las más limpias del mundo gracias a la hidroelectricidad y al rápido crecimiento de la eólica y la solar, y el etanol de caña de azúcar es un combustible de uso masivo.\nLa industria comprende los sectores automovilístico, siderúrgico, químico, alimentario y aeronáutico; Embraer es el tercer fabricante mundial de aviones comerciales. Instituciones financieras como el BNDES, el Banco do Brasil y la Caixa desempeñan un papel clave. El sistema de pagos instantáneos PIX, creado por el Banco Central, es un referente internacional de inclusión financiera.\nLa moneda es el real (BRL). Entre los retos económicos figuran la desigualdad de ingresos, el déficit y la deuda públicas, la complejidad tributaria —en proceso de reforma desde 2023—, los altos tipos de interés y la productividad. Los principales socios comerciales son China, Estados Unidos, la Unión Europea y Argentina.", "sociedad": "Con más de 210 millones de habitantes, Brasil es el país más poblado de América Latina y el país de lengua portuguesa más poblado del mundo. Más del 85 % de la población vive en ciudades y la mayor parte se concentra en la franja costera y en el Sudeste.\nLa sociedad brasileña es fruto del mestizaje entre pueblos indígenas, portugueses, africanos e inmigrantes de Italia, Alemania, España, Japón, Líbano y Siria, entre otros. En el censo de 2022, por primera vez, la mayoría se declaró «parda» (mestiza), seguida de la población blanca y de la negra; Brasil tiene la mayor población de origen africano fuera de África. Viven además cerca de 1,7 millones de indígenas de más de 300 pueblos.\nEl portugués de Brasil es la lengua oficial y prácticamente universal; se hablan además unas 270 lenguas indígenas y lenguas de inmigración. Brasil es el país con más católicos del mundo, aunque las iglesias evangélicas crecen con rapidez y ya agrupan a alrededor de un tercio de la población; tienen también presencia las religiones de matriz africana (candomblé, umbanda) y el espiritismo.\nEl país ha reducido la pobreza en las últimas décadas gracias a programas como Bolsa Família y al aumento del salario mínimo, pero mantiene una de las mayores desigualdades del mundo, con grandes diferencias regionales y raciales. Dispone de un sistema público y gratuito de salud, el Sistema Único de Saúde (SUS), uno de los mayores del mundo, y de una amplia red de universidades federales. La violencia urbana, la vivienda en las favelas y la calidad educativa son retos persistentes.", "cultura": "La cultura brasileña es una de las más influyentes del mundo lusófono. La música es quizá su expresión más conocida: la samba, nacida en Río de Janeiro con raíces africanas; la bossa nova de Tom Jobim, João Gilberto y Vinicius de Moraes; la MPB de Caetano Veloso, Gilberto Gil, Chico Buarque, Milton Nascimento y Elis Regina; y estilos como el forró, el frevo, el axé, el sertanejo y el funk carioca.\nEl Carnaval, con los desfiles de las escuelas de samba en Río y São Paulo, los tríos eléctricos de Salvador y los blocos de Recife y Olinda, es la gran fiesta nacional. Las fiestas juninas del Nordeste y el bumba-meu-boi de Maranhão son otras celebraciones populares destacadas.\nLa literatura incluye a Machado de Assis, considerado el gran clásico, y a Euclides da Cunha, Jorge Amado, Graciliano Ramos, Guimarães Rosa, Clarice Lispector, Carlos Drummond de Andrade y João Cabral de Melo Neto. En arquitectura sobresale Oscar Niemeyer, autor de los edificios de Brasilia, ciudad Patrimonio Mundial. El cine brasileño, con títulos recientes reconocidos internacionalmente, vive una etapa de prestigio.\nLa gastronomía es muy regional: la feijoada (frijoles negros con carne de cerdo) es el plato nacional; destacan además el churrasco del sur, la moqueca y el acarajé de Bahía —de herencia africana—, el pão de queijo de Minas Gerais y el açaí amazónico. La caipiriña es la bebida más conocida.\nEl fútbol es una pasión nacional: Brasil es el único país que ha ganado cinco Copas del Mundo y ha dado figuras como Pelé, Garrincha, Zico, Ronaldo, Ronaldinho, Marta y Neymar. Son muy populares también el voleibol —con selecciones campeonas olímpicas—, la capoeira y la Fórmula 1, con Ayrton Senna como mito nacional."}, "CV": {"bbox": [-25.5, 14.7, -22.5, 17.3], "ficha": {"Capital": "Praia (isla de Santiago)", "Organización territorial": "22 municipios en 10 islas (9 habitadas)", "Fiesta nacional": "5 de julio (Día de la Independencia)", "Huso horario": "UTC−1", "Prefijo telefónico": "+238", "Dominio de internet": ".cv", "Organizaciones": "ONU, UA, CEDEAO, CPLP, ZOPACAS"}, "geografia": "Cabo Verde es un archipiélago de origen volcánico situado en el océano Atlántico, a unos 570 km de la costa de Senegal, con una superficie total de 4 033 km². Lo forman diez islas, nueve de ellas habitadas, y varios islotes, agrupados en dos conjuntos según su posición respecto a los vientos alisios: las islas de Barlavento (Santo Antão, São Vicente, Santa Luzia —deshabitada—, São Nicolau, Sal y Boa Vista) y las de Sotavento (Maio, Santiago, Fogo y Brava).\nEl paisaje varía mucho de una isla a otra. Las islas orientales (Sal, Boa Vista y Maio) son llanas, arenosas y con grandes playas, base del turismo de sol y playa. Las occidentales son montañosas y de relieve abrupto: Santo Antão, con valles verdes y profundas gargantas; Santiago, la mayor y más poblada, donde se encuentra la capital, Praia; y Fogo, dominada por el volcán activo Pico do Fogo, de 2 829 metros, punto más alto del país, cuya última erupción tuvo lugar en 2014-2015.\nEl clima es tropical seco, de tipo saheliano, con temperaturas suaves gracias al océano y lluvias escasas e irregulares concentradas entre agosto y octubre. Las sequías prolongadas han marcado la historia del país, provocando hambrunas y emigración. El harmatán trae a veces polvo del Sáhara. El agua es un recurso escaso: buena parte del consumo procede de la desalinización y se construyen embalses y sistemas de riego por goteo.\nEl país tiene una vasta zona económica exclusiva marítima, muy superior a su superficie terrestre, con importantes recursos pesqueros y biodiversidad marina; Boa Vista y Sal acogen una de las mayores colonias de desove de la tortuga boba del Atlántico. La capital es Praia; otras ciudades relevantes son Mindelo (São Vicente), centro cultural y portuario, Espargos y Santa Maria (Sal) y Assomada (Santiago).", "relaciones": "Cabo Verde es miembro fundador de la CPLP y una referencia en la Comunidad por su estabilidad democrática y su buena gobernanza. Ejerció la presidencia de turno de la CPLP entre 2018 y 2021, periodo en el que se negoció el Acuerdo sobre la Movilidad entre los Estados miembros, firmado en la Cumbre de Luanda de 2021.\nCon Guinea Ecuatorial comparte la pertenencia a la CPLP, a la Unión Africana y a la ZOPACAS. Los ámbitos en los que la experiencia caboverdiana puede resultar útil para Guinea Ecuatorial son el turismo, la economía azul, la gestión de la diáspora, la gobernanza electrónica, la enseñanza del portugués y la transición energética. El nuevo Gobierno del PAICV ha anunciado una política exterior más orientada al continente africano.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 72 diputados; mayoría absoluta del PAICV (37) desde las elecciones de mayo de 2026."], ["Tribunal Constitucional", "Control de constitucionalidad y contencioso electoral."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial."], ["Banco de Cabo Verde", "Banco central; mantiene la paridad fija del escudo con el euro."], ["Comisión Nacional de Elecciones (CNE)", "Supervisa los procesos electorales."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Defensor del Pueblo (Provedor de Justiça)", "Defensa de los derechos de los ciudadanos."]], "fuentes": "Gobierno de Cabo Verde (governo.cv), toma de posesión del 19 de junio de 2026, Comisión Nacional de Elecciones (presidenciales del 15 de noviembre de 2026), prensa (Inforpress, Lusa).", "gobierno": {"nota": "Gobierno de la XI Legislatura (PAICV), en funciones desde el 19 de junio de 2026: 15 ministros y 3 secretarios de Estado.", "miembros": [["Presidente de la República", "José Maria Pereira Neves"], ["Primer Ministro y Ministro de Finanzas", "Francisco Avelino Vieira de Carvalho"], ["Ministro de Justicia, Presidencia del Consejo de Ministros, Asuntos Parlamentarios y Comunicación Social", "Clóvis Isildo Barbosa da Lomba da Silva"], ["Ministro de Administración Interna", "Carlos Sena Teixeira"], ["Ministro de Negocios Extranjeros, Comunidades y Defensa Nacional", "Manuel Augusto Lima Amante da Rosa"], ["Ministro de Infraestructuras, Vivienda y Ordenamiento del Territorio", "Carlos Alberto dos Santos Tavares"], ["Ministro de Transportes y del Mar", "João do Carmo Brito Soares"], ["Ministra de Familia, Inclusión, Desarrollo Social y Trabajo", "Adelsia de Jesus Mendes Almeida"], ["Ministro de Economía, Comercio, Industria y Transición Digital", "António Manuel da Graça Baptista"], ["Ministro de Salud", "Lúcio Miranda Fernandes"], ["Ministro de Educación, Formación Profesional, Enseñanza Superior, Ciencia e Innovación", "Arnaldo Jorge Mendes de Brito"], ["Ministra de Agricultura, Desarrollo Rural y Pesca", "Eveline Nair Monteiro Ramos"], ["Ministro de Cultura, Industrias Creativas, Juventud y Deportes", "António Augusto Sequeira Duarte"], ["Ministro de Reforma del Estado, Poder Local y Descentralización", "José Casemiro Barbosa Gomes de Pina"], ["Ministro de Ambiente, Acción Climática y Energía", "Carlos Alberto Ramos Varela"], ["Ministro de Coordinación de Proyectos Especiales y Acceso a Fondos", "José Carlos Moniz Varela"], ["Secretaria de Estado de Finanzas", "Maria José Pereira Lopes"], ["Secretario de Estado de Salud", "Artur Jorge da Conceição Tavares da Veiga"], ["Secretario de Estado de Turismo", "José Manuel Gomes Pimenta Lima"]]}, "historia": "Las islas estaban deshabitadas cuando los navegantes al servicio de la Corona portuguesa, entre ellos Diogo Gomes y António de Noli, las descubrieron entre 1456 y 1462. En 1462 se fundó en Santiago la Ribeira Grande, hoy Cidade Velha, primera ciudad colonial europea en los trópicos y Patrimonio Mundial de la UNESCO desde 2009.\nDurante los siglos XVI y XVII, Cabo Verde fue un centro clave de la trata atlántica de esclavos, como escala entre la costa de Guinea, Europa y las Américas. De la convivencia entre colonos portugueses y africanos esclavizados, sobre todo procedentes de la costa de la actual Guinea-Bisáu y de Senegal, surgió una sociedad mestiza y la lengua criolla caboverdiana. La Ribeira Grande sufrió ataques de piratas y corsarios, entre ellos Francis Drake en 1585, y la capital se trasladó a Praia en el siglo XVIII.\nCon el declive de la trata, el archipiélago se convirtió en un enclave pobre, castigado por sequías y hambrunas devastadoras —como las de los años cuarenta del siglo XX—, que impulsaron la emigración hacia Estados Unidos, Portugal, Santo Tomé, Senegal y, más tarde, Países Bajos y Francia. En el siglo XIX, el puerto de Mindelo prosperó como estación de carbón para la navegación transatlántica.\nLa lucha por la independencia se organizó conjuntamente con Guinea-Bisáu a través del PAIGC (Partido Africano para la Independencia de Guinea y Cabo Verde), fundado en 1956 por Amílcar Cabral, intelectual y líder anticolonial de enorme influencia, asesinado en Conakri en 1973. Tras la Revolución de los Claveles, Cabo Verde proclamó su independencia el 5 de julio de 1975, con Aristides Pereira como Presidente y Pedro Pires como Primer Ministro.\nEl proyecto de unión con Guinea-Bisáu terminó tras el golpe de Estado de 1980 en Bisáu, y la rama caboverdiana se convirtió en el PAICV, partido único hasta 1990. La transición al multipartidismo fue pacífica: en 1991 el Movimiento para la Democracia (MpD) ganó las primeras elecciones libres. Desde entonces el país ha alternado pacíficamente gobiernos del MpD y del PAICV y es considerado una de las democracias más sólidas de África. En las legislativas de mayo de 2026 el PAICV obtuvo la mayoría absoluta y Francisco Carvalho formó gobierno en junio de 2026.", "politica": "Cabo Verde es una república democrática de sistema semipresidencial, regida por la Constitución de 1992. El Presidente de la República, elegido por sufragio universal para un mandato de cinco años, renovable una vez, es Jefe de Estado, garante de la Constitución y Comandante Supremo de las Fuerzas Armadas; puede vetar leyes y disolver el Parlamento en determinadas condiciones. José Maria Neves, antiguo Primer Ministro procedente del PAICV, fue elegido en 2021 y reelegido en primera vuelta el 15 de noviembre de 2026, con cerca del 64 % de los votos frente a la exministra Joana Rosa, apoyada por el MpD, en unas elecciones marcadas por una abstención elevada.\nEl Gobierno, dirigido por el Primer Ministro, responde ante la Asamblea Nacional, parlamento unicameral de 72 diputados elegidos para cinco años por representación proporcional, incluidos seis que representan a la diáspora (África, Américas y Europa). Las dos fuerzas principales son el PAICV, de centroizquierda, y el MpD, de centroderecha, que gobernó entre 2016 y 2026 con Ulisses Correia e Silva. Otra formación con representación tradicional es la UCID.\nEn las elecciones legislativas de mayo de 2026 el PAICV obtuvo la mayoría absoluta, con 37 escaños, y su líder, Francisco Carvalho, antiguo alcalde de Praia, fue investido Primer Ministro; asumió también la cartera de Finanzas.\nCabo Verde destaca en los índices internacionales de democracia, libertad de prensa y buena gobernanza, en los que figura entre los primeros de África. Cuenta con un poder judicial independiente encabezado por el Tribunal Constitucional y el Supremo Tribunal de Justicia, y con 22 municipios con órganos electos, que constituyen el núcleo del poder local.\nSu política exterior se basa en la vinculación con la diáspora, la integración en la CEDEAO, la relación especial con la Unión Europea —con la que mantiene una «asociación especial» desde 2007—, y el aprovechamiento de su posición atlántica en materia de seguridad marítima.", "economia": "Cabo Verde tiene una economía de renta media basada en los servicios, que representan cerca de tres cuartas partes del PIB. El turismo es el principal motor: el país recibe alrededor de un millón de visitantes al año, sobre todo europeos, que se concentran en las islas de Sal y Boa Vista, con hoteles en régimen de todo incluido. El sector se recuperó con fuerza tras la crisis de la COVID-19, aunque su dependencia de un solo mercado y de pocas islas hace vulnerable a la economía.\nLas remesas de una diáspora que supera en número a la población residente son otra fuente esencial de ingresos, junto con la ayuda al desarrollo y la inversión extranjera. Cabo Verde salió de la categoría de País Menos Adelantado de la ONU en 2007.\nLa agricultura está muy limitada por la escasez de agua y de suelo cultivable, y el país importa la mayor parte de sus alimentos. La pesca, en especial de túnidos, y la industria conservera en São Vicente tienen un peso relevante en las exportaciones, al igual que la confección y el calzado.\nLa moneda, el escudo caboverdiano (CVE), mantiene un tipo de cambio fijo con el euro gracias a un acuerdo de cooperación monetaria con Portugal, lo que asegura estabilidad de precios. El Estado arrastra una deuda pública elevada, y entre los objetivos de los últimos gobiernos figuran la economía azul, la economía digital —con el Parque Tecnológico de Praia—, la transición hacia energías renovables (eólica y solar), la mejora de los transportes interinsulares y la reducción de la pobreza y del desempleo juvenil.", "sociedad": "Cabo Verde tiene alrededor de 500 000 habitantes, de los que más de la mitad vive en la isla de Santiago, y cerca de un tercio en el área de Praia. Más de dos tercios de la población es urbana. La diáspora caboverdiana es enorme, con comunidades importantes en Estados Unidos (Massachusetts y Rhode Island), Portugal, Francia, Países Bajos, Luxemburgo, Italia, Senegal, Angola y Santo Tomé.\nLa mayoría de la población es mestiza, fruto de cinco siglos de mezcla entre europeos y africanos. El portugués es la lengua oficial, utilizada en la administración y la enseñanza, mientras que el criollo caboverdiano (kriolu), con variantes de Barlavento y Sotavento, es la lengua materna de casi toda la población y un fuerte elemento de identidad; su oficialización es un debate abierto.\nLa religión mayoritaria es el catolicismo, con presencia de iglesias protestantes y evangélicas, el nazareno y comunidades musulmanas pequeñas.\nLos indicadores sociales son de los mejores de África occidental: alta tasa de alfabetización, esperanza de vida superior a los 70 años y escolarización casi universal en la enseñanza básica. La Universidad de Cabo Verde (Uni-CV), pública, y varias universidades privadas forman a los cuadros del país. Persisten desigualdades entre islas y entre el medio urbano y rural, y retos como el desempleo juvenil y la vivienda.", "cultura": "La cultura caboverdiana es un singular encuentro entre África y Europa que se expresa sobre todo en la música. La morna, canción melancólica que habla de la nostalgia (sodade), el amor y la emigración, fue declarada Patrimonio Cultural Inmaterial de la Humanidad por la UNESCO en 2019; su intérprete más célebre fue Cesária Évora, «la diva de los pies descalzos», y su gran compositor, Eugénio Tavares. Otros géneros son la coladeira, el funaná —de acordeón y ferrinho, nacido en el interior de Santiago—, la batuque, de raíz africana, y la tabanka. Artistas como Mayra Andrade, Lura, Tito Paris y Bana han llevado la música caboverdiana a todo el mundo.\nLa literatura tuvo un hito en la revista Claridade (1936), que fundó la literatura moderna caboverdiana, con autores como Baltasar Lopes, Jorge Barbosa y Manuel Lopes. Germano Almeida, Corsino Fortes y Arménio Vieira (Premio Camões 2009) son nombres destacados.\nLas fiestas populares incluyen el Carnaval de Mindelo, uno de los más vistosos de África, el Festival de Música de la Baía das Gatas (São Vicente) y las fiestas de los santos patronos, como la de São João en Santo Antão y Brava. El Mindelact es un festival internacional de teatro de referencia.\nLa cachupa, guiso de maíz, frijoles, verduras y carne o pescado, es el plato nacional, servido a menudo frito (cachupa refogada) en el desayuno. El grogue, aguardiente de caña de Santo Antão y Santiago, y el queso de cabra de Fogo son productos típicos. El fútbol es el deporte más popular: los «Tubarões Azuis» se han clasificado varias veces para la Copa Africana de Naciones y lograron su primera clasificación para un Mundial en 2026."}, "GW": {"bbox": [-16.8, 10.8, -13.6, 12.7], "ficha": {"Capital": "Bisáu", "Organización territorial": "8 regiones y el Sector Autónomo de Bisáu", "Fiesta nacional": "24 de septiembre (Día de la Independencia)", "Huso horario": "UTC+0", "Prefijo telefónico": "+245", "Dominio de internet": ".gw", "Organizaciones": "ONU, UA (suspendida), CEDEAO (suspendida), UEMOA, CPLP, ZOPACAS"}, "geografia": "Guinea-Bisáu es un pequeño país de África occidental de unos 36 125 km², situado entre Senegal al norte y Guinea al este y al sur, con costa en el océano Atlántico. Su territorio comprende una parte continental y el archipiélago de los Bijagós, formado por 88 islas e islotes, de los que una veintena están habitados.\nEl relieve es mayoritariamente llano y bajo: buena parte de la franja costera está por debajo de los 50 metros de altitud y queda atravesada por amplios estuarios y rías —del Cacheu, del Mansoa, del Geba y del Corubal— donde se mezclan agua dulce y salada y crecen extensos manglares. Hacia el este el terreno se eleva ligeramente en la sabana arbolada de Gabú y Bafatá, donde se alcanzan los cerca de 300 metros, el punto más alto del país.\nEl clima es tropical, cálido y húmedo, con una estación de lluvias de junio a octubre y una estación seca de noviembre a mayo, en la que sopla el harmatán. La subida del nivel del mar y la erosión costera son amenazas importantes para un país tan bajo.\nGuinea-Bisáu tiene un patrimonio natural notable: el archipiélago de los Bijagós es Reserva de la Biosfera de la UNESCO y fue inscrito en la lista del Patrimonio Mundial en 2024 por su biodiversidad marina y costera, con hipopótamos de agua salada, tortugas marinas y grandes colonias de aves migratorias. Otros espacios protegidos son el Parque Natural de los Tarrafes del Río Cacheu y el Parque Nacional de Cantanhez, con poblaciones de chimpancés.\nLa capital, Bisáu, situada en el estuario del Geba, concentra cerca de un tercio de la población. El país se divide en ocho regiones —Bafatá, Biombo, Bolama-Bijagós, Cacheu, Gabú, Oio, Quinara y Tombali— y el Sector Autónomo de Bisáu.", "relaciones": "Guinea-Bisáu es miembro fundador de la CPLP. Tras el golpe militar de noviembre de 2025 la Comunidad condenó la interrupción del orden constitucional y pidió una transición inclusiva y breve, y la presidencia de turno que debía ejercer Bisáu pasó a Timor Oriental. La evolución de la transición es un asunto recurrente en el Consejo de Ministros y en el Comité de Concertación Permanente de la CPLP.\nGuinea Ecuatorial mantiene relaciones con Guinea-Bisáu en el marco de la CPLP, de la Unión Africana y de la ZOPACAS. Los ámbitos de interés compartido son la seguridad marítima en el Atlántico, la lucha contra el narcotráfico, la cooperación agrícola y pesquera y el acompañamiento de la transición política.", "instituciones": [["Consejo Nacional de Transición / Alto Mando Militar", "Órganos que dirigen la transición iniciada en noviembre de 2025."], ["Asamblea Nacional Popular", "Parlamento unicameral de 102 diputados; su funcionamiento quedó afectado por la transición."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial y juez constitucional."], ["Comisión Nacional de Elecciones (CNE)", "Organiza los procesos electorales (elecciones generales aplazadas a 2028)."], ["BCEAO — Agencia Nacional", "Banco central común de la UEMOA (franco CFA)."], ["Procuraduría General de la República", "Fiscalía del Estado."]], "fuentes": "CIA World Leaders (junio de 2026), comunicados de la Presidencia de Transición, prensa (Lusa, RFI). La composición del Gobierno cambia con frecuencia.", "gobierno": {"nota": "Gobierno de transición tras el golpe militar de noviembre de 2025 — composición a octubre de 2026 (reajuste de mayo de 2026; cambios en Interior y Pesca el 6 de octubre de 2026). La Unión Africana y la CEDEAO mantienen suspendido al país.", "miembros": [["Presidente de Transición y Jefe del Alto Mando Militar", "General Horta Inta-A Na Man"], ["Primer Ministro", "Ilídio Vieira Té"], ["Ministro de la Presidencia del Consejo de Ministros y de Asuntos Parlamentarios", "Usna António Quadé"], ["Ministra de Negocios Extranjeros, Cooperación Internacional y Comunidades", "Fatumata Jau"], ["Ministro del Interior y Orden Público", "António Suca Ntchama"], ["Ministro de Defensa Nacional", "Stive Lassana Manssaly"], ["Ministro de Justicia y Derechos Humanos", "João Bernardo Vieira"], ["Ministro de Economía, Planificación e Integración Regional", "Mamadu Mudjetaba Djaló"], ["Ministro de Salud Pública", "Comodoro Quinhin Nantote"], ["Ministro de Educación Nacional, Enseñanza Superior e Investigación Científica", "Barros Bacar Banjai"], ["Ministro de Obras Públicas, Vivienda y Urbanismo", "José Carlos Esteves"], ["Ministro de Recursos Naturales", "Celedónio Plácido Vieira"], ["Ministro de Energía", "Mário Muzante da Silva Loureiro"], ["Ministro de Transportes, Telecomunicaciones y Economía Digital", "Florentino Mendes Pereira"], ["Ministro de Comercio e Industria", "Jaimentino Có"], ["Ministro de Agricultura y Desarrollo Rural", "Amadu Uri Guissé"], ["Ministro de Pesca y Economía Marítima", "Fidelis Forbs"], ["Ministro de Ambiente y Acción Climática", "Carlos Pinto Pereira"], ["Ministra de Administración Pública, Trabajo y Seguridad Social", "Assucénia Nesbi Emília Seide Donate de Barros"], ["Ministro de Administración Territorial y Poder Local", "Carlos Nelson Sano"], ["Ministro de Comunicación Social", "Abduramane Turé"], ["Ministra de la Mujer, Familia y Solidaridad Social", "Khady Florence Dabo Correia"], ["Ministra de Turismo y Artesanía", "Catarina Raquel Mendonça Taborda"], ["Ministra de Cultura, Juventud y Deportes", "Juelma Cubala"]]}, "historia": "El territorio formó parte durante siglos del área de influencia de los grandes imperios del Sahel, en particular del Imperio de Malí, del que se desgajó el reino de Kaabu (Gabú), que dominó el este del país hasta el siglo XIX. La costa estaba habitada por pueblos como los balanta, papel, manjaco, biafada y bijagó.\nLos navegantes portugueses llegaron a la costa en la década de 1440. A partir del siglo XVI se establecieron en ella factorías comerciales, como Cacheu (fundada en 1588) y más tarde Bisáu (1687), desde donde se practicó la trata de esclavos, administrada durante mucho tiempo desde Cabo Verde. La presencia portuguesa se limitó durante siglos a algunos enclaves costeros; la llamada Guinea Portuguesa no se convirtió en una colonia separada hasta 1879, y la ocupación del interior, frente a una fuerte resistencia, no se completó hasta la década de 1930.\nEn 1956 Amílcar Cabral y otros nacionalistas fundaron el PAIGC (Partido Africano para la Independencia de Guinea y Cabo Verde). Tras la masacre de los estibadores del muelle de Pidjiguiti en 1959, el partido optó por la lucha armada, que comenzó en 1963 y se convirtió en una de las guerras de liberación más exitosas de África: el PAIGC llegó a controlar buena parte del territorio. Cabral fue asesinado en Conakri en enero de 1973, pero el 24 de septiembre de ese año la Asamblea Nacional Popular proclamó unilateralmente la independencia en las colinas de Boé, reconocida por Portugal en septiembre de 1974 tras la Revolución de los Claveles.\nLuís Cabral, hermano de Amílcar, fue el primer Presidente. En 1980 un golpe de Estado de João Bernardo «Nino» Vieira puso fin al proyecto de unión con Cabo Verde. El multipartidismo se introdujo a comienzos de los años noventa y las primeras elecciones plurales se celebraron en 1994. Entre 1998 y 1999 una guerra civil enfrentó a Vieira con el jefe del Ejército, Ansumane Mané.\nDesde entonces la historia del país ha estado marcada por la inestabilidad: golpes de Estado o intentos de golpe (2003, 2012, entre otros), el asesinato del presidente Vieira y del jefe del Estado Mayor en 2009, y frecuentes crisis entre la Presidencia, el Gobierno y el Parlamento. Umaro Sissoco Embaló fue Presidente desde 2020. Tras las elecciones generales de noviembre de 2025, los militares tomaron el poder antes de la proclamación de los resultados y crearon un Alto Mando Militar para la Restauración de la Seguridad Nacional y del Orden Público; el general Horta Inta-A Na Man asumió la presidencia de transición y se aplazaron las elecciones.", "politica": "La Constitución de Guinea-Bisáu establece un régimen semipresidencial, con un Presidente de la República elegido por sufragio universal para cinco años, un Gobierno encabezado por un Primer Ministro responsable ante el Parlamento, y una Asamblea Nacional Popular unicameral de 102 diputados. En la práctica, las relaciones entre esos poderes han sido conflictivas y las Fuerzas Armadas han tenido un peso político decisivo.\nDesde el golpe militar de noviembre de 2025 el país vive un periodo de transición. El poder lo ejerce el Alto Mando Militar, con el general Horta Inta-A Na Man como Presidente de Transición, y un Gobierno de transición dirigido por el Primer Ministro Ilídio Vieira Té, que asume también Finanzas. Una carta de transición fija el calendario de retorno al orden constitucional, con elecciones generales aplazadas hasta 2028. La composición del Gobierno ha cambiado en varias ocasiones, la más reciente en octubre de 2026.\nLa Unión Africana y la CEDEAO suspendieron a Guinea-Bisáu de sus órganos tras el golpe y exigen un calendario creíble de transición; la CPLP condenó la interrupción del orden constitucional y Guinea-Bisáu, que debía ejercer la presidencia de turno de la Comunidad, la cedió a Timor Oriental.\nEl panorama político tradicional está dominado por el PAIGC, el partido histórico de la independencia, y por formaciones como el Madem G15, el PRS y la coalición PAI-Terra Ranka. Entre los desafíos estructurales del país figuran la reforma del sector de la defensa y la seguridad, la lucha contra el narcotráfico —Guinea-Bisáu ha sido utilizado como plataforma de tránsito de cocaína hacia Europa—, la consolidación de las instituciones y la estabilidad política.", "economia": "Guinea-Bisáu es uno de los países de menor renta del mundo y su economía depende en gran medida de un solo producto: el anacardo (caju). El país es uno de los mayores productores mundiales de este fruto seco, cuya nuez en bruto representa alrededor del 90 % de las exportaciones y ocupa a la mayoría de las familias rurales. Casi toda la producción se exporta sin procesar, sobre todo a la India y Vietnam, por lo que la transformación local es una prioridad.\nLa agricultura de subsistencia —arroz, que es el alimento básico, mijo, sorgo, maíz, mandioca y cacahuete— ocupa a la mayor parte de la población activa. La pesca es otro recurso importante: las aguas guineanas son muy ricas y el Estado obtiene ingresos considerables de las licencias concedidas a flotas extranjeras, en particular a la Unión Europea en virtud de un acuerdo de pesca sostenible. La madera, los fosfatos de Farim y la bauxita de Boé son recursos con potencial; la exploración de petróleo en el mar continúa.\nEl país forma parte de la UEMOA y utiliza el franco CFA de África occidental, ligado al euro, lo que garantiza una inflación baja. Las infraestructuras son limitadas: el suministro eléctrico ha mejorado gracias a la central flotante y a la interconexión eléctrica regional de la OMVG, pero el acceso a la electricidad sigue siendo bajo fuera de Bisáu.\nLa ayuda internacional y las remesas de la diáspora, presente sobre todo en Portugal, Senegal y Francia, son importantes para la economía. La inestabilidad política, la debilidad institucional y la falta de diversificación son los principales obstáculos al desarrollo.", "sociedad": "Guinea-Bisáu tiene alrededor de 2,2 millones de habitantes, con una población muy joven y en rápido crecimiento. Cerca de la mitad vive en ciudades, sobre todo en Bisáu.\nEs un país étnicamente muy diverso, con más de veinte grupos. Los más numerosos son los fula (peul) y los balanta, cada uno en torno a una cuarta parte de la población, seguidos de los mandinga, los papel, los manjaco, los beafada, los mancanha y los bijagó. Existe también una pequeña comunidad de origen caboverdiano.\nEl portugués es la lengua oficial, utilizada en la administración y en la enseñanza, aunque solo una minoría lo habla con fluidez. La lengua de comunicación general es el criollo guineano (kriol), de base portuguesa, hablado por la gran mayoría. Cada grupo conserva además su propia lengua.\nEn materia religiosa, alrededor de la mitad de la población es musulmana —sobre todo fula y mandinga—, una parte importante sigue religiones tradicionales africanas y una minoría es cristiana, principalmente católica.\nLos indicadores sociales son bajos: la esperanza de vida es reducida, la mortalidad materna e infantil es elevada y la alfabetización de adultos no alcanza a la mitad de la población. El sistema educativo sufre frecuentes huelgas por impagos de salarios, y la sanidad depende en gran medida de la ayuda exterior.", "cultura": "La cultura guineana refleja la diversidad de sus pueblos. La música gumbé, ritmo popular que mezcla tradiciones de distintos grupos, es el género nacional, junto con la kussundé, la tina y la música de los mandinga, con la kora y el balafón. Artistas como el grupo Super Mama Djombo, que acompañó la independencia, Manecas Costa, Kimi Djabaté, Eneida Marta y Dulce Neves son referentes de la música guineana.\nEl Carnaval de Bisáu es la gran fiesta del país, en la que cada grupo étnico desfila con máscaras, trajes y danzas tradicionales. En el archipiélago de los Bijagós se conserva una cultura singular, con sociedades de carácter matrilineal, ritos de iniciación y máscaras con forma de animales (toro, tiburón, pez espada) usadas en ceremonias.\nLa literatura en portugués y en criollo cuenta con autores como Abdulai Sila, autor de la primera novela guineana, Hélder Proença y Odete Semedo. El cineasta Flora Gomes es uno de los grandes nombres del cine africano.\nLa gastronomía se basa en el arroz, acompañado de salsas como el caldo de mancarra (cacahuete), el caldo de chabéu (aceite de palma), pescados y mariscos —ostras de los manglares— y del sumo de caju y el vino de palma. El fútbol es el deporte más popular; la selección, los «Djurtus», ha participado varias veces en la Copa Africana de Naciones."}, "GQ": {"bbox": [5.4, -1.6, 11.4, 3.9], "ficha": {"Capital": "Malabo (en traslado a Ciudad de la Paz)", "Organización territorial": "8 provincias: Annobón, Bioko Norte, Bioko Sur, Centro Sur, Djibloho, Kié-Ntem, Litoral y Wele-Nzas", "Fiesta nacional": "12 de octubre (Día de la Independencia)", "Huso horario": "UTC+1", "Prefijo telefónico": "+240", "Dominio de internet": ".gq", "Organizaciones": "ONU, UA, CEMAC, CEEAC, OPEP, Foro de Países Exportadores de Gas, CPLP, ZOPACAS, OIF"}, "geografia": "Guinea Ecuatorial, con 28 051 km², está formada por dos regiones separadas por el mar. La Región Continental, antiguo Río Muni, ocupa cerca del 90 % del territorio, entre Camerún al norte y Gabón al este y al sur, y está cubierta en gran parte por selva tropical; su relieve asciende desde la llanura costera hacia las montañas de Monte Alén y los montes de Cristal, y la recorren ríos como el Wele (Benito), el Muni y el Campo (Ntem).\nLa Región Insular comprende la isla de Bioko, en el Golfo de Guinea, a unos 40 km de la costa de Camerún, de origen volcánico, con el pico Basilé (3 011 m), el punto más alto del país, y la caldera de Luba; la isla de Annobón, a unos 600 km al suroeste, más allá de Santo Tomé y Príncipe; y los islotes de Corisco, Elobey Grande y Elobey Chico, en la bahía de Corisco.\nEl clima es ecuatorial, cálido y húmedo, con lluvias abundantes durante gran parte del año —el sur de Bioko figura entre los lugares más lluviosos de África— y dos estaciones secas en el continente. La biodiversidad es excepcional: el Parque Nacional de Monte Alén y la Reserva Científica de la Caldera de Luba albergan primates como el gorila de llanura y el dril, y las playas del sur de Bioko son lugares de desove de cuatro especies de tortugas marinas.\nEl país se divide en ocho provincias: Annobón, Bioko Norte, Bioko Sur, Centro Sur, Djibloho, Kié-Ntem, Litoral y Wele-Nzas. Malabo, en Bioko, es la capital; Bata, en el continente, es la mayor ciudad y principal puerto. En la provincia de Djibloho se construye Ciudad de la Paz, destinada a ser la nueva capital administrativa. Guinea Ecuatorial cuenta con una amplia zona económica exclusiva, gracias a sus islas, en la que se encuentran los yacimientos de hidrocarburos.", "relaciones": "Guinea Ecuatorial es miembro de pleno derecho de la CPLP desde la X Cumbre de Jefes de Estado y de Gobierno, celebrada en Dili en julio de 2014, tras haber sido Observador Asociado desde 2006. Su adhesión fue acompañada de la adopción del portugués como lengua oficial y de compromisos con los principios de la Comunidad. Annobón, con su criollo de base portuguesa, es testimonio histórico del vínculo lusófono del país.\nLa participación nacional en la Comunidad se coordina desde la Oficina de la Lusofonía del Ministerio de Asuntos Exteriores, Cooperación Internacional y Diáspora y la Comisión Nacional de la CPLP, con un Comité Técnico de subcomités sectoriales y una Misión Permanente ante la CPLP en Lisboa. Los objetivos son la plena integración en las reuniones ministeriales sectoriales, la participación en proyectos financiados por el Fondo Especial, la enseñanza del portugués y el aprovechamiento de la cooperación con los Estados miembros, en el marco de la Agenda Guinea Ecuatorial 2035.", "instituciones": [["Presidencia de la República", "Jefatura del Estado: Obiang Nguema Mbasogo."], ["Vicepresidencia de la República", "Encargada de la Defensa Nacional y la Seguridad del Estado."], ["Parlamento", "Bicameral: Cámara de los Diputados (100 escaños) y Senado."], ["Tribunal Constitucional", "Control de constitucionalidad."], ["Corte Suprema de Justicia", "Máxima instancia judicial."], ["Tribunal de Cuentas", "Control externo de las cuentas públicas."], ["Consejo de la República", "Órgano consultivo del Jefe de Estado."], ["Defensor del Pueblo", "Defensa de los derechos de los ciudadanos."], ["Junta Electoral Nacional", "Organiza los procesos electorales."], ["BEAC — Dirección Nacional", "Banco central común de la CEMAC (franco CFA)."], ["GEPetrol y Sonagas", "Empresas nacionales de petróleo y gas."]], "fuentes": "Decreto n.º 60/2026, de 23 de junio, publicado en guineaecuatorialpress.com (portal oficial del Gobierno).", "gobierno": {"nota": "Gobierno nombrado por el Decreto n.º 60/2026, de 23 de junio de 2026 (58 miembros: Viceprimer Ministro, 10 Ministros de Estado, 12 Ministros, 15 Ministros Delegados y 20 Viceministros).", "miembros": [["Presidente de la República, Jefe de Estado", "Obiang Nguema Mbasogo"], ["Vicepresidente de la República", "Teodoro Nguema Obiang Mangue"], ["Primer Ministro del Gobierno, encargado de la Coordinación Administrativa", "Manuel Osa Nsue Nsua"], ["Viceprimer Ministro, encargado de la Función Pública, Reforma Administrativa y Seguridad Social", "Cándido Muatetema Baita"], ["Ministro de Estado de la Presidencia del Gobierno, encargado de Relaciones con el Parlamento y Asuntos Jurídicos", "Sergio Esono Abeso Tomo"], ["Ministro de Estado de Seguridad Nacional", "Nicolás Obama Nchama"], ["Ministro de Estado de Asuntos Exteriores, Cooperación Internacional y Diáspora", "Simeón Oyono Esono Angue"], ["Ministro de Estado de Defensa Nacional", "Victoriano Nsue Okomo"], ["Ministro de Estado de Educación, Ciencia, Juventud y Deportes", "Clemente Engonga Nguema Onguene"], ["Ministro de Estado de Obras Públicas, Ordenación del Territorio y Vivienda", "Clemente Ferreiro Villarino"], ["Ministro de Estado de Hacienda, Presupuestos y Planificación Nacional", "Iván Bacale Ebe Molina"], ["Ministro de Estado de Hidrocarburos, Minas y Electricidad", "Antonio Oburu Ondo"], ["Ministro de Estado de Transportes, Telecomunicaciones y Aviación Civil", "Honorato Evita Oma"], ["Ministro de Estado de Trabajo y Formación Ocupacional", "Alfredo Mitogo Mitogo Ada"], ["Ministro de la Presidencia de la República, encargado del Gabinete Civil", "Ramón Nka Elá Nchama"], ["Ministro de la Presidencia de la República, encargado de la Seguridad Exterior", "Juan Antonio Bibang Nchuchuma"], ["Ministro Secretario General de la Presidencia del Gobierno", "Job Obiang Esono Mba Nguane"], ["Ministra de Integración Regional", "Rosario Mbasogo Kung"], ["Ministro del Interior y Administración Territorial", "Victoriano Engonga Ondo Nkea"], ["Ministro de Justicia, Culto y Derechos Humanos", "Simón Ngomo Mibuy"], ["Ministro de Información, Prensa, Cultura y Turismo", "Juan José Ekuna Esono Mangue"], ["Ministro de Economía, Comercio, Industria y Promoción de Inversiones", "Jerónimo Carlos Osa Osa Nzang"], ["Ministro de Agricultura, Ganadería y Bosques", "Benjamín Bielo Mitogo"], ["Ministro de Medio Ambiente y Economía Azul", "Fidel Esono Mba Eyono"], ["Ministro de Sanidad e Infraestructuras Sanitarias", "Mitoha Ondo Ayecaba"], ["Ministra de Igualdad de Género y Asuntos Sociales", "Consuelo Nguema Oyana"], ["Ministro Delegado de la Presidencia, encargado de Protocolo y Traducciones", "Armando Dougan Champion"], ["Ministro Delegado de Seguridad Nacional", "Heriberto Meko Mbengono"], ["Ministro Delegado de Asuntos Exteriores, Cooperación Internacional y Diáspora", "Marcos Mba Ondó"], ["Ministro Delegado del Interior y Administración Territorial", "Fidel Nsue Michá"], ["Ministro Delegado de Defensa Nacional", "Cándido Nkogo Nguema Nchama"], ["Ministra Delegada de Hacienda, Presupuestos y Planificación Nacional", "Milagrosa Obono Angüe"], ["Ministro Delegado de Hidrocarburos, Minas y Electricidad, encargado del Contenido Nacional", "Domingo Mba Esono"], ["Ministro Delegado de Agricultura, Ganadería y Bosques", "Diosdado Obiang Mbomio"], ["Ministro Delegado de Obras Públicas, Ordenación del Territorio y Vivienda", "Justino Nchama Ondo"], ["Ministro Delegado de Transportes, Telecomunicaciones y Aviación Civil", "Norberto Bartolomé Monsuy Mañe Andeme"], ["Ministro Delegado de Educación, encargado de Infraestructuras Educativas y Deportivas", "Constantino Obiang Esono Nguanduan"], ["Ministro Delegado de Educación, encargado de Juventud y Deportes", "Andrés Ikuga Fernández"], ["Ministro Delegado de Sanidad e Infraestructuras Sanitarias", "Antonio Martín Elo Elo"], ["Ministro Delegado de Trabajo y Formación Ocupacional", "Manuel Cristóbal Morgades Ichaka"], ["Ministro Delegado de Función Pública, Reforma Administrativa y Seguridad Social", "Lucas Nguema Mbulito"], ["Viceministra de la Presidencia, encargada de Misiones", "María Jesús Evuna Andeme"], ["Viceministro del Gabinete Civil", "Salvador Ndong Nsue"], ["Viceministro de la Presidencia, encargado de Auditorías", "Juan Abaha Elo"], ["Viceministro de Seguridad Exterior", "Carmelo Ovono Obiang"], ["Viceministra de Asuntos Exteriores, encargada de Asuntos Económicos y Patrimonio de las Misiones Diplomáticas", "María Ángeles Miaga Bibang"], ["Viceministro de Defensa Nacional, encargado de Planificación y Desarrollo Militar", "Alfredo Abeso Ngomo Onguene"], ["Viceministra de Justicia, Culto y Derechos Humanos", "Rimme Bosio Riocalo"], ["Viceministro de Información, Prensa y Cultura", "Leoncio Brigol Piño"], ["Viceministro de Hacienda, encargado de Administración Territorial", "José Domingo Bacale Ayetebe"], ["Viceministra encargada del Tesoro y Patrimonio del Estado", "Pilar Abogo Nguema"], ["Viceministro de Economía, encargado de Industria y Desarrollo Empresarial", "Avelino Mocache Mehenga"], ["Viceministro encargado de Electricidad", "César Augusto Hinestrosa Gómez"], ["Viceministro encargado de Obras Públicas y Vivienda", "Tomás Esono Ndong Ayang"], ["Viceministro de Medio Ambiente, Economía Azul y Recursos Hídricos", "Juan Nko Mbula"], ["Viceministro de Transportes, Telecomunicaciones y Aviación Civil", "Alberto Nguema Obiang Lima"], ["Viceministro de Educación, Ciencia y Enseñanza Profesional", "Vicente Nsue Nguema"], ["Viceministro de Sanidad, encargado de Atención Integral y Bienestar Social", "Eduardo Oroby Lajay"], ["Viceministro de Trabajo, encargado de Inserción Laboral y Emprendimiento", "Antonio Nguema Mba Eyang"], ["Viceministra de Igualdad de Género y Asuntos Sociales", "María del Pilar Madja Nvono Nsa"], ["Viceministro de Función Pública, Reforma Administrativa y Seguridad Social", "Pedro Nguema Ndong"]]}, "historia": "Los primeros habitantes de Bioko fueron los bubis, llegados del continente hace siglos, mientras que en la región continental se asentaron los pueblos ndowe (playeros) y, más tarde, los fang, procedentes del interior. El navegante portugués Fernão do Pó llegó a la isla en 1472, que llevó su nombre durante siglos (Fernando Poo); las islas de Annobón y Fernando Poo quedaron bajo soberanía portuguesa.\nPor los Tratados de San Ildefonso (1777) y El Pardo (1778), Portugal cedió a España las islas de Fernando Poo y Annobón y derechos sobre la costa continental, a cambio de territorios en América del Sur. Durante buena parte del siglo XIX, Gran Bretaña utilizó la isla como base de su escuadra contra la trata de esclavos y en ella se asentaron libertos de distintas procedencias, origen de la comunidad krio o fernandina. La ocupación española efectiva del interior continental no llegó hasta el siglo XX, tras el Tratado de París de 1900, que fijó las fronteras de Río Muni.\nLa economía colonial se basó en las plantaciones de cacao y café de Bioko, que recurrieron a mano de obra contratada en Liberia, Nigeria y otros territorios, y en la explotación forestal del continente. En 1959 los territorios pasaron a ser provincias españolas y en 1963 obtuvieron un régimen de autonomía. Tras una conferencia constitucional y un referéndum, Guinea Ecuatorial accedió a la independencia el 12 de octubre de 1968, con Francisco Macías Nguema como primer Presidente.\nEl régimen de Macías derivó pronto en una dictadura que provocó el exilio de una parte considerable de la población y el colapso económico. El 3 de agosto de 1979, el Golpe de Libertad dirigido por Teodoro Obiang Nguema Mbasogo puso fin a ese periodo. Siguieron la Constitución de 1982, la adopción del franco CFA y el ingreso en la UDEAC (1983-1985), y la apertura al multipartidismo a partir de 1991.\nEl descubrimiento de petróleo en aguas de Bioko en los años noventa —el campo Zafiro comenzó a producir en 1996— transformó el país, que vivió una etapa de rápido crecimiento económico e inversiones en infraestructuras. La reforma constitucional de 2011 creó el Senado, el Defensor del Pueblo y el cargo de Vicepresidente. En 2014 Guinea Ecuatorial ingresó como miembro de pleno derecho en la CPLP. Obiang Nguema Mbasogo fue reelegido en noviembre de 2022 y en junio de 2026 nombró un nuevo Gobierno, encabezado por Manuel Osa Nsue Nsua.", "politica": "Guinea Ecuatorial es una república presidencialista regida por la Ley Fundamental de 1991, reformada en 1995 y en 2011. El Presidente de la República, Jefe de Estado, es elegido por sufragio universal para un mandato de siete años y ejerce amplias competencias: define la política de la Nación, preside el Consejo de Ministros y nombra y cesa al Primer Ministro y a los miembros del Gobierno. Obiang Nguema Mbasogo ocupa el cargo desde 1979.\nEl Vicepresidente de la República, Teodoro Nguema Obiang Mangue, tiene a su cargo la Defensa Nacional y la Seguridad del Estado. El Gobierno, presidido por el Primer Ministro encargado de la Coordinación Administrativa, está compuesto por Ministros de Estado, Ministros, Ministros Delegados y Viceministros; el Gobierno nombrado en junio de 2026 cuenta con 58 miembros.\nEl Parlamento es bicameral desde la reforma de 2011: la Cámara de los Diputados, con 100 miembros, y el Senado, con 70, de los cuales una parte es designada por el Jefe del Estado. Ambos se eligen por cinco años. El Partido Democrático de Guinea Ecuatorial (PDGE), fundado en 1987, domina la vida política en coalición con varios partidos aliados; en la oposición legal figura Convergencia para la Democracia Social (CPDS). Las últimas elecciones generales se celebraron en noviembre de 2022.\nOtros órganos constitucionales son el Tribunal Constitucional, la Corte Suprema de Justicia, el Tribunal de Cuentas, el Consejo de la República, el Defensor del Pueblo y el Consejo Nacional para el Desarrollo Económico y Social. La organización territorial combina provincias, distritos y municipios, con alcaldías y consejos municipales electos.\nLa acción del Gobierno se enmarca en la Agenda Guinea Ecuatorial 2035, que persigue la diversificación económica, la mejora de los servicios sociales y la modernización de la Administración. En política exterior, el país ha tenido un perfil activo en la ONU —fue miembro no permanente del Consejo de Seguridad en 2018-2019—, en la Unión Africana, en la CEMAC y en la CEEAC, y forma parte de la OPEP y del Foro de Países Exportadores de Gas, cuya sede se encuentra en Doha.", "economia": "Desde mediados de los años noventa, la economía de Guinea Ecuatorial depende de los hidrocarburos. La producción de petróleo, iniciada en los yacimientos de Zafiro, Alba y Ceiba, llegó a superar los 300 000 barriles diarios a mediados de la década de 2000 y ha descendido desde entonces por la madurez de los campos. El gas natural ha adquirido un peso creciente gracias a la planta de gas natural licuado de Punta Europa (EG LNG), en Bioko, y a la estrategia del Gas Mega Hub, que aprovecha la infraestructura existente para procesar gas de yacimientos nacionales y de países vecinos, como Camerún. Petróleo y gas representan la gran mayoría de las exportaciones y de los ingresos del Estado; las empresas públicas GEPetrol y Sonagas participan en el sector.\nLos ingresos petroleros permitieron grandes inversiones en carreteras, puertos, aeropuertos, centrales eléctricas como la hidroeléctrica de Djibloho, vivienda social y edificios públicos, y situaron al país entre los de mayor renta per cápita del África subsahariana. Sin embargo, la caída de la producción y de los precios desde 2014 provocó varios años de recesión, y la distribución de la riqueza sigue siendo un reto.\nLa diversificación es el eje de la Agenda 2035: el Gobierno promueve la agricultura —el cacao y el café de Bioko tuvieron en el pasado gran prestigio—, la pesca y la economía azul, el turismo, la minería —oro, coltán y otros minerales en exploración—, la petroquímica y los servicios financieros. El país forma parte de la CEMAC y usa el franco CFA de África central, emitido por el BEAC y ligado al euro.\nLos principales socios comerciales son China, España, India, Estados Unidos, Países Bajos y los vecinos de la CEMAC. En 2019 se firmó un programa con el FMI orientado a la estabilidad fiscal, la transparencia y la mejora del clima de negocios.", "sociedad": "Guinea Ecuatorial tiene una población estimada de alrededor de 1,8 millones de habitantes, con una estructura muy joven. Más del 70 % vive en zonas urbanas, en particular en Malabo y Bata.\nEl grupo étnico mayoritario son los fang, predominantes en la Región Continental, que representan más de las tres cuartas partes de la población. Los bubis son el pueblo originario de Bioko. Completan la diversidad del país los ndowe (combe, benga y otros pueblos playeros), los annoboneses, los bisio y los fernandinos o krio, además de importantes comunidades de inmigrantes de países africanos vecinos, así como de origen libanés, chino y europeo.\nGuinea Ecuatorial es el único país de África con el español como lengua oficial, compartida con el francés (desde 1998) y el portugués (desde 2010). El español es la lengua de la administración, de la enseñanza y de los medios de comunicación, y lo habla la gran mayoría. Se hablan también el fang, el bubi, el ndowe, el bisio y el fá d'ambô —criollo de base portuguesa de Annobón—, así como el pichi, criollo de base inglesa de Bioko. La Academia Ecuatoguineana de la Lengua Española, creada en 2013, forma parte de la Asociación de Academias de la Lengua Española.\nLa mayoría de la población es cristiana, en su mayor parte católica, con presencia de iglesias protestantes y evangélicas, y de una minoría musulmana.\nEn los últimos decenios se han ampliado las redes de escuelas, hospitales —como La Paz de Malabo y de Bata— y universidades, con la Universidad Nacional de Guinea Ecuatorial (UNGE) y la Universidad Afroamericana de África Central (AAUCA). Los desafíos sociales incluyen la calidad de la educación y de la sanidad, el acceso al agua potable y la creación de empleo para los jóvenes.", "cultura": "La cultura ecuatoguineana combina las tradiciones de sus pueblos con la huella hispánica, única en el continente africano. Entre los fang destaca el mvet, instrumento de cuerda que acompaña la recitación de largas epopeyas y que da nombre al género épico de los narradores; la danza del balélé, el ibanga de los ndowe y el abira son otras expresiones tradicionales. Entre los bubis tienen gran importancia las sociedades y ceremonias tradicionales y la danza del bonkó.\nLa literatura ecuatoguineana en español es una de las singularidades culturales del país, con autores como Leoncio Evita, autor de la primera novela ecuatoguineana («Cuando los combes luchaban», 1953), Donato Ndongo-Bidyogo, María Nsue Angüe, autora de «Ekomo», Juan Tomás Ávila Laurel, Justo Bolekia Boleká y Trifonia Melibea Obono. El Centro Cultural Ecuatoguineano y los centros culturales de España y Francia en Malabo y Bata son focos de la vida cultural.\nEn música, la cantante Nelida Karr, grupos como Desmali y artistas de afropop y de música urbana han ganado proyección regional. La artesanía incluye la talla en madera, las máscaras y los objetos rituales fang.\nLa gastronomía se basa en la yuca, el plátano, el malanga y el arroz, acompañados de pescado, marisco y carne; platos típicos son el pepesup (sopa de pescado picante), el succotash, el pescado a la brasa y el ndong-mba. El fútbol es el deporte más popular: la selección, el «Nzalang Nacional», fue coanfitriona de la Copa Africana de Naciones en 2012 y anfitriona en 2015, y la selección femenina ganó dos veces el campeonato africano."}, "MZ": {"bbox": [30.2, -26.9, 40.9, -10.4], "ficha": {"Capital": "Maputo", "Organización territorial": "10 provincias y la ciudad de Maputo", "Fiesta nacional": "25 de junio (Día de la Independencia)", "Huso horario": "UTC+2", "Prefijo telefónico": "+258", "Dominio de internet": ".mz", "Organizaciones": "ONU, UA, SADC, Commonwealth, CPLP, ZOPACAS"}, "geografia": "Mozambique es un país del sudeste de África de unos 800 000 km², con una larga costa de cerca de 2 500 km sobre el océano Índico, frente a la isla de Madagascar, de la que lo separa el canal de Mozambique. Limita al norte con Tanzania, al oeste con Malaui, Zambia y Zimbabue, y al sur con Sudáfrica y Esuatini.\nEl relieve está formado por una amplia llanura costera, que ocupa casi la mitad del país y es especialmente ancha en el sur, y por mesetas y montañas en el oeste y el norte; el punto más alto es el Monte Binga (2 436 m), en la frontera con Zimbabue. Lo atraviesan grandes ríos que desembocan en el Índico, entre ellos el Zambeze —en el que se encuentra la presa de Cahora Bassa, una de las mayores de África—, el Limpopo, el Save, el Rovuma, que marca la frontera con Tanzania, y el Lúrio. El lago Niassa (Malaui) se comparte con Malaui y Tanzania.\nEl clima es tropical, con una estación de lluvias de noviembre a marzo. El país es muy vulnerable a fenómenos extremos: ciclones como Idai y Kenneth (2019) o Freddy (2023), inundaciones y sequías, agravados por el cambio climático.\nSu patrimonio natural incluye el Parque Nacional de Gorongosa, símbolo de la recuperación de la fauna tras la guerra, la Reserva Especial de Maputo, el archipiélago de Bazaruto, el archipiélago de las Quirimbas y largas playas con arrecifes de coral. La isla de Mozambique, antigua capital, es Patrimonio Mundial de la UNESCO.\nEl país se divide en diez provincias —Cabo Delgado, Niassa, Nampula, Zambézia, Tete, Manica, Sofala, Inhambane, Gaza y Maputo— y la ciudad de Maputo, la capital. Otras ciudades importantes son Matola, Nampula, Beira, Chimoio, Quelimane, Tete, Nacala y Pemba.", "relaciones": "Mozambique es miembro fundador de la CPLP y ejerció su presidencia de turno entre 2012 y 2014. Es además miembro de la Commonwealth desde 1995 y de la SADC, en cuya organización desempeña un papel destacado.\nCon Guinea Ecuatorial comparte su pertenencia a la CPLP, a la Unión Africana y a la ZOPACAS, y la condición de país productor de gas natural licuado. Ámbitos de interés para la cooperación son la gestión de grandes proyectos de gas y la regulación del contenido local, la seguridad y la lucha contra el terrorismo, la gestión de riesgos de desastres y la cooperación entre universidades y en la enseñanza del portugués.", "instituciones": [["Asamblea de la República", "Parlamento unicameral de 250 diputados, con mayoría del FRELIMO."], ["Consejo Constitucional", "Control de constitucionalidad y validación de las elecciones."], ["Tribunal Supremo", "Máxima instancia judicial."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco de Moçambique", "Banco central; gobernador Felisberto Navalha (desde septiembre de 2026)."], ["Comisión Nacional de Elecciones (CNE) y STAE", "Organización de los procesos electorales."], ["Instituto Nacional de Petróleo (INP) y ENH", "Regulador y empresa nacional de hidrocarburos."]], "fuentes": "Portal del Gobierno de Mozambique, Presidencia de la República, CIA World Leaders, prensa (AIM, Club of Mozambique).", "gobierno": {"nota": "Gobierno de Daniel Chapo — composición a octubre de 2026 (cambio en Educación y Cultura el 14 de octubre de 2026).", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "Daniel Francisco Chapo"], ["Primera Ministra", "Maria Benvinda Delfina Levi"], ["Ministro en la Presidencia para los Asuntos de la Casa Civil", "Ricardo Sengo"], ["Ministra de Negocios Extranjeros y Cooperación", "Maria Manuela dos Santos Lucas"], ["Ministro de Defensa Nacional", "Cristóvão Artur Chume"], ["Ministro del Interior", "Paulo Chachine"], ["Ministra de Finanzas", "Carla Alexandra Louveira"], ["Ministro de Economía", "Basílio Zefanias Muhate"], ["Ministro de Planificación y Desarrollo", "Salim Valá"], ["Ministro de Administración Estatal y Función Pública", "Inocêncio Impissa"], ["Ministro de Justicia y Asuntos Constitucionales y Religiosos", "Mateus da Cecília Finiasse Saize"], ["Ministro de Agricultura, Ambiente y Pesca", "Roberto Mito Albino"], ["Ministro de Recursos Minerales y Energía", "Estêvão Rafael Pale"], ["Ministro de Obras Públicas, Vivienda y Recursos Hídricos", "Fernando Rafael"], ["Ministro de Transportes y Logística", "João Jorge Matlombe"], ["Ministro de Comunicaciones y Transformación Digital", "Américo Muchanga"], ["Ministro de Salud", "Ussene Hilário Isse"], ["Ministro de Educación y Cultura", "Édson da Graça Francisco Macuácua"], ["Ministra de Trabajo, Género y Acción Social", "Ivete Ferrão Alane"], ["Ministra de los Combatientes", "Nyeleti Brooke Mondlane"], ["Ministro de Juventud y Deportes", "Caifadine Paulo Manasse"]]}, "historia": "El territorio estuvo habitado por pueblos joisán y, a partir de los primeros siglos de nuestra era, por pueblos bantúes. Desde el siglo IX la costa se integró en las redes de comercio del océano Índico, con ciudades swahili y mercaderes árabes, persas e indios que intercambiaban oro, marfil y otros productos del interior, vinculado con el Estado del Gran Zimbabue y, más tarde, con el reino de Mwenemutapa (Monomotapa).\nVasco da Gama llegó a la isla de Mozambique en 1498, en su viaje hacia la India. Los portugueses establecieron factorías y fortalezas en la costa, como Sofala y la isla de Mozambique, y penetraron en el valle del Zambeze, donde surgieron los prazos, grandes concesiones de tierras. La trata de esclavos alcanzó su apogeo en los siglos XVIII y XIX.\nTras la Conferencia de Berlín, Portugal impuso su dominio sobre el interior y concedió grandes extensiones a compañías privadas, como la Compañía de Mozambique y la del Niassa. El régimen colonial se basó en el trabajo forzado, los cultivos obligatorios de algodón y la emigración de trabajadores a las minas de Sudáfrica. Lourenço Marques (hoy Maputo) pasó a ser la capital en 1898.\nEn 1962 se fundó en Dar es Salaam el FRELIMO (Frente de Liberación de Mozambique), dirigido por Eduardo Mondlane, que inició la lucha armada en 1964. Tras el asesinato de Mondlane en 1969, Samora Machel tomó el liderazgo. Después de la Revolución de los Claveles y los Acuerdos de Lusaka (1974), Mozambique proclamó la independencia el 25 de junio de 1975, con Samora Machel como Presidente.\nEl nuevo Estado, de orientación socialista, se vio pronto envuelto en una guerra civil con la RENAMO, apoyada por Rodesia y Sudáfrica, que causó cerca de un millón de muertos y millones de desplazados. Machel murió en 1986 en un accidente aéreo y le sucedió Joaquim Chissano. La Constitución de 1990 introdujo el multipartidismo y el Acuerdo General de Paz de Roma (1992), mediado por la Comunidad de Sant'Egidio, puso fin a la guerra. Las primeras elecciones multipartidistas se celebraron en 1994.\nGobernaron después Armando Guebuza (2005-2015) y Filipe Nyusi (2015-2025). Desde 2017 la provincia de Cabo Delgado sufre una insurgencia armada vinculada al yihadismo, que ha desplazado a cientos de miles de personas y paralizó los proyectos de gas, con intervención de tropas de Ruanda y de la SADC. Daniel Chapo, del FRELIMO, ganó las elecciones de octubre de 2024, cuyos resultados fueron impugnados y seguidos de graves protestas, y asumió la presidencia en enero de 2025.", "politica": "Mozambique es una república presidencialista regida por la Constitución de 2004, revisada en 2018 para profundizar la descentralización. El Presidente de la República, elegido por sufragio universal para un mandato de cinco años renovable una vez, es Jefe de Estado y de Gobierno y Comandante en Jefe de las Fuerzas de Defensa y Seguridad. Nombra al Primer Ministro, que coordina la acción del Consejo de Ministros, y a los ministros.\nEl Parlamento, la Asamblea de la República, es unicameral y cuenta con 250 diputados elegidos por representación proporcional para cinco años. Tras la revisión de 2018 se eligen también asambleas provinciales y gobernadores provinciales, mientras que el Gobierno central nombra un Secretario de Estado en cada provincia. Los municipios (autarquías) eligen sus propios órganos.\nEl FRELIMO gobierna desde la independencia. En las elecciones generales de octubre de 2024 obtuvo la mayoría de los escaños; el segundo lugar correspondió al partido Podemos, que apoyó la candidatura de Venâncio Mondlane, mientras que la RENAMO, principal fuerza de oposición durante décadas, retrocedió. Los resultados fueron contestados por la oposición y desencadenaron meses de protestas y una grave crisis poselectoral; en 2025 se abrió un diálogo político inclusivo para reformas institucionales.\nEl poder judicial está encabezado por el Tribunal Supremo y el Consejo Constitucional, que valida los resultados electorales. Entre los grandes desafíos políticos figuran la estabilización de Cabo Delgado, la reconciliación tras la crisis poselectoral, la lucha contra la corrupción —tras el escándalo de las «deudas ocultas» revelado en 2016— y la descentralización.", "economia": "Mozambique tiene una economía de renta baja, pero con un gran potencial basado en sus recursos naturales y su posición geográfica. La agricultura emplea a la mayoría de la población, en gran parte en pequeñas explotaciones de subsistencia (maíz, mandioca, arroz, cacahuete), y aporta productos de exportación como el tabaco, el azúcar, el anacardo, el algodón, el té y la madera.\nLos recursos energéticos y minerales han cambiado las perspectivas del país. En la cuenca del Rovuma, frente a Cabo Delgado, se descubrieron a partir de 2010 algunas de las mayores reservas de gas natural de África. La planta flotante Coral Sul FLNG, de Eni, exporta gas natural licuado desde 2022, y los grandes proyectos en tierra de TotalEnergies (Mozambique LNG) y ExxonMobil (Rovuma LNG) avanzan tras haber sido suspendidos por la insurgencia. Mozambique es además gran productor de carbón en Tete, de aluminio en la fundición Mozal, de grafito, rubíes y arenas pesadas.\nLa presa de Cahora Bassa, en el Zambeze, convierte al país en exportador de electricidad a Sudáfrica y a otros vecinos. Los corredores de transporte de Maputo, Beira y Nacala, con sus puertos y ferrocarriles, dan salida al mar a países sin litoral como Zimbabue, Zambia y Malaui. El turismo de naturaleza y de playa es otro sector con potencial.\nLa moneda es el metical (MZN). El país arrastra los efectos del escándalo de las «deudas ocultas» de 2016, que provocó la suspensión de la ayuda presupuestaria y una crisis financiera. La pobreza afecta a una gran parte de la población, sobre todo en el medio rural, y los fenómenos climáticos extremos y el conflicto de Cabo Delgado pesan sobre el crecimiento.", "sociedad": "Mozambique tiene más de 34 millones de habitantes, con una población muy joven y en rápido crecimiento. Alrededor de un tercio vive en ciudades. Las provincias más pobladas son Nampula y Zambézia.\nEl país es étnicamente diverso, con predominio de pueblos bantúes: los macua-lomwe, mayoritarios en el norte y el centro, los tsonga (changana, ronga, tswa) en el sur, los sena y ndau en el centro, los maconde en Cabo Delgado, los yao y nyanja en Niassa, y otros. Existen pequeñas comunidades de origen europeo, indio, paquistaní y chino.\nEl portugués es la lengua oficial y de unidad nacional, cada vez más extendida como lengua materna en las ciudades. Se hablan además más de cuarenta lenguas bantúes, entre ellas el emakhuwa, el xichangana, el cisena, el elomwe y el echuwabo, que se introducen progresivamente en la enseñanza bilingüe.\nEn cuanto a la religión, la mayoría es cristiana (católicos, protestantes, iglesias sionistas y evangélicas), con una importante minoría musulmana, en torno a una quinta parte de la población, concentrada en el norte y la costa.\nLos indicadores sociales han mejorado desde el fin de la guerra, pero siguen siendo bajos: la esperanza de vida, la escolarización secundaria y el acceso a la sanidad y al agua potable son limitados, y la prevalencia del VIH es de las más altas del mundo. La Universidad Eduardo Mondlane, en Maputo, es la principal institución de enseñanza superior.", "cultura": "La cultura mozambiqueña refleja el encuentro de las tradiciones bantúes con las influencias árabes, swahili, indias y portuguesas. En la música destacan la marrabenta, género urbano nacido en Maputo y considerado la música nacional, con artistas como Fanny Mpfumo, Wazimbo y Ghorwane; la timbila de los chopes de Inhambane —orquesta de xilófonos de madera declarada Patrimonio Cultural Inmaterial por la UNESCO—; y la pandza y el hip hop entre los jóvenes.\nMozambique tiene una literatura de gran prestigio en lengua portuguesa: Mia Couto, uno de los escritores africanos más leídos en el mundo (Premio Camões 2013), José Craveirinha, poeta nacional y primer Premio Camões africano (1991), Paulina Chiziane (Premio Camões 2021), primera mujer mozambiqueña en publicar una novela, Noémia de Sousa y Ungulani Ba Ka Khosa.\nEn artes plásticas sobresalen el pintor Malangatana Ngwenya y el escultor Alberto Chissano, así como la tradicional escultura maconde en madera de ébano, muy apreciada internacionalmente. La isla de Mozambique conserva un rico patrimonio arquitectónico.\nLa gastronomía es famosa por los mariscos, como el camarón (gambas) a la parrilla, la matapa (hojas de mandioca con cacahuete y coco), la xima (pasta de maíz), el frango à zambeziana y el peri-peri, la guindilla que se usa en muchos platos. El fútbol es el deporte más popular; Eusébio da Silva Ferreira, nacido en Maputo, es una de las mayores leyendas del fútbol mundial. La atleta María Mutola fue campeona olímpica de 800 metros en 2000."}, "PT": {"bbox": [-9.6, 36.9, -6.1, 42.2], "ficha": {"Capital": "Lisboa", "Organización territorial": "18 distritos en el continente y las regiones autónomas de Azores y Madeira", "Huso horario": "UTC+0 (Azores: UTC−1)", "Prefijo telefónico": "+351", "Dominio de internet": ".pt", "Organizaciones": "ONU, UE, OTAN, OCDE, Consejo de Europa, CPLP"}, "geografia": "Portugal ocupa el extremo occidental de la península ibérica y de Europa continental, con unos 92 000 km² que incluyen los archipiélagos atlánticos de Azores y Madeira, regiones autónomas. Su única frontera terrestre, con España, es una de las más antiguas y estables de Europa; el resto del territorio está abierto al Atlántico a lo largo de unos 1 800 km de costa continental.\nEl río Tajo divide el país en dos mitades muy distintas. Al norte predominan las montañas y los valles verdes y húmedos —el Minho, Trás-os-Montes, el Duero, con sus viñedos en terrazas, y la Serra da Estrela, cuyo punto más alto alcanza los 1 993 m—. Al sur se extienden las llanuras del Alentejo, con alcornocales, olivares y trigales, y el Algarve, con su costa de acantilados y playas. El punto más alto de Portugal es el volcán del Pico, en las Azores (2 351 m).\nEl clima es mediterráneo, con influencia atlántica: inviernos suaves y lluviosos en el norte y veranos cálidos y secos, sobre todo en el interior sur. Los incendios forestales, la sequía y la erosión costera son los principales riesgos ambientales. Portugal es uno de los líderes europeos en electricidad de origen renovable (eólica, hidráulica y solar) y tiene una de las mayores zonas económicas exclusivas de la Unión Europea.\nLa organización territorial continental se basa en 18 distritos y 308 municipios, agrupados en cinco regiones de planificación (Norte, Centro, Lisboa y Valle del Tajo, Alentejo y Algarve). Lisboa, la capital, y Oporto son las dos grandes áreas metropolitanas; otras ciudades destacadas son Braga, Coímbra, con una de las universidades más antiguas de Europa, Aveiro, Faro, Funchal y Ponta Delgada.", "relaciones": "Portugal es miembro fundador de la CPLP y sede del Secretariado Ejecutivo de la Comunidad en Lisboa (Palacio de Penafiel). Allí se encuentra también la Misión Permanente de Guinea Ecuatorial ante la CPLP, a través de la cual se canaliza la participación ecuatoguineana en los órganos de la Comunidad.\nPortugal es un socio clave para la enseñanza y la difusión del portugués, a través del Camões — Instituto da Cooperação e da Língua, de lectorados, becas y centros de lengua, y para la formación de cuadros de la Administración, la justicia y la diplomacia. Ámbitos de interés para Guinea Ecuatorial son la formación en lengua portuguesa de funcionarios y diplomáticos, la cooperación universitaria, la cooperación técnica en el marco de la CPLP y el acceso a programas europeos en los que Portugal actúa como puente entre la Unión Europea y los países lusófonos.", "instituciones": [["Asamblea de la República", "Parlamento unicameral de 230 diputados. Presidente: José Pedro Aguiar-Branco."], ["Tribunal Constitucional", "Control de constitucionalidad."], ["Supremo Tribunal de Justicia", "Máxima instancia de la jurisdicción común."], ["Banco de Portugal", "Banco central, integrado en el Eurosistema."], ["Camões — Instituto da Cooperação e da Língua", "Promoción de la lengua portuguesa y cooperación al desarrollo."], ["Comisión Nacional de Elecciones (CNE)", "Supervisión electoral."], ["Consejo de Estado", "Órgano consultivo del Presidente de la República."]], "fuentes": "Portal del Gobierno de Portugal (portugal.gov.pt), Presidencia de la República, prensa (Lusa, RTP).", "gobierno": {"nota": "XXV Gobierno Constitucional (PSD/CDS-PP), en funciones desde el 5 de junio de 2025; único cambio: Administración Interna en febrero de 2026.", "miembros": [["Presidente de la República", "António José Seguro (desde el 9 de marzo de 2026)"], ["Primer Ministro", "Luís Montenegro"], ["Ministro de Estado y de Negocios Extranjeros", "Paulo Rangel"], ["Ministro de Estado y de Finanzas", "Joaquim Miranda Sarmento"], ["Ministro de la Presidencia", "António Leitão Amaro"], ["Ministro de Economía y Cohesión Territorial", "Manuel Castro Almeida"], ["Ministro Adjunto y de la Reforma del Estado", "Gonçalo Saraiva Matias"], ["Ministro de Asuntos Parlamentarios", "Carlos Abreu Amorim"], ["Ministro de Defensa Nacional", "Nuno Melo"], ["Ministro de Infraestructuras y Vivienda", "Miguel Pinto Luz"], ["Ministra de Justicia", "Rita Alarcão Júdice"], ["Ministro de Administración Interna", "Luís Neves (desde el 23 de febrero de 2026)"], ["Ministro de Educación, Ciencia e Innovación", "Fernando Alexandre"], ["Ministra de Salud", "Ana Paula Martins"], ["Ministra de Trabajo, Solidaridad y Seguridad Social", "Maria do Rosário Palma Ramalho"], ["Ministra de Ambiente y Energía", "Maria da Graça Carvalho"], ["Ministra de Cultura, Juventud y Deporte", "Margarida Balseiro Lopes"], ["Ministro de Agricultura y Mar", "José Manuel Fernandes"]]}, "historia": "El territorio fue habitado por pueblos celtas e íberos, como los lusitanos —que dieron nombre a la provincia romana de Lusitania y resistieron a Roma bajo el caudillo Viriato—, y después romanizado. Tras las invasiones germánicas de suevos y visigodos, la mayor parte del territorio quedó bajo dominio musulmán desde el siglo VIII.\nEl Condado Portucalense, en torno a Oporto (Portus Cale) y Guimarães, se convirtió en reino independiente con Afonso Henriques, que se proclamó rey tras la batalla de Ourique (1139) y fue reconocido por León en 1143 y por el Papa en 1179. La Reconquista portuguesa culminó con la toma del Algarve en 1249, y las fronteras quedaron fijadas por el Tratado de Alcañices (1297), lo que hace de Portugal uno de los Estados nación más antiguos de Europa. La crisis de 1383-1385 terminó con la victoria de Aljubarrota y el inicio de la dinastía de Avis; la alianza con Inglaterra, sellada en el Tratado de Windsor (1386), es la más antigua del mundo aún en vigor.\nCon la toma de Ceuta (1415) comenzó la expansión ultramarina impulsada por el infante Enrique el Navegante. Los navegantes portugueses recorrieron la costa africana, alcanzaron el cabo de Buena Esperanza (Bartolomeu Dias, 1488), abrieron la ruta marítima a la India (Vasco da Gama, 1498) y llegaron a Brasil (Pedro Álvares Cabral, 1500). Se constituyó así un imperio marítimo que se extendía desde América del Sur y África hasta la India, Malaca, Macao, Japón y Timor, y que difundió la lengua portuguesa por cuatro continentes.\nEntre 1580 y 1640 Portugal estuvo unido a la Corona española (Unión Ibérica), hasta la Restauración de 1640 con la dinastía de Braganza. El terremoto de Lisboa de 1755 destruyó la capital, que fue reconstruida por el marqués de Pombal. Durante las invasiones napoleónicas, la corte se trasladó a Río de Janeiro (1808-1821), y en 1822 Brasil se independizó. El siglo XIX estuvo marcado por las luchas entre liberales y absolutistas.\nLa República se proclamó el 5 de octubre de 1910. La inestabilidad de la Primera República condujo al golpe de 1926 y al Estado Novo de António de Oliveira Salazar, una dictadura que se prolongó, con Marcelo Caetano, hasta 1974. Las guerras coloniales en Angola, Guinea-Bisáu y Mozambique (1961-1974) desgastaron al régimen. El 25 de abril de 1974, la Revolución de los Claveles, encabezada por el Movimiento de las Fuerzas Armadas, restauró la democracia y abrió la descolonización. La Constitución de 1976 consagró el Estado de derecho democrático y en 1986 Portugal ingresó en la Comunidad Económica Europea. En 1999 entregó Macao a China, cerrando el ciclo imperial, y en 2024 celebró el cincuentenario del 25 de Abril.", "politica": "Portugal es una república democrática de sistema semipresidencial, regida por la Constitución de 1976, revisada en varias ocasiones. El Presidente de la República, elegido por sufragio universal directo para un mandato de cinco años renovable una vez, es Jefe de Estado y Comandante Supremo de las Fuerzas Armadas; puede vetar leyes, disolver la Asamblea y nombra al Primer Ministro teniendo en cuenta los resultados electorales. António José Seguro, antiguo secretario general del Partido Socialista, asumió la presidencia el 9 de marzo de 2026, sucediendo a Marcelo Rebelo de Sousa.\nEl Gobierno, dirigido por el Primer Ministro, responde ante la Asamblea de la República, parlamento unicameral de 230 diputados elegidos por representación proporcional para cuatro años. Tras las elecciones legislativas anticipadas de mayo de 2025, la Alianza Democrática (PSD y CDS-PP), liderada por Luís Montenegro, volvió a ser la fuerza más votada y formó el XXV Gobierno Constitucional, en minoría. El partido de derecha radical Chega se convirtió en la segunda fuerza parlamentaria, por delante del Partido Socialista; otros partidos con representación son Iniciativa Liberal, Livre, el PCP, el Bloco de Esquerda y el PAN.\nLas regiones autónomas de Azores y Madeira tienen gobiernos y parlamentos propios. El poder local se organiza en 308 municipios y más de 3 000 freguesias. El poder judicial es independiente, con el Tribunal Constitucional, el Supremo Tribunal de Justicia y el Supremo Tribunal Administrativo.\nEn política exterior, Portugal es miembro de la Unión Europea, de la zona euro, de la OTAN —de la que es fundador—, de la OCDE y del Consejo de Europa. Mantiene una relación privilegiada con los países de lengua portuguesa y alberga en Lisboa la sede del Secretariado Ejecutivo de la CPLP. El portugués António Guterres es Secretario General de las Naciones Unidas desde 2017; su segundo mandato concluye a finales de 2026.", "economia": "Portugal es una economía de renta alta, integrada en el mercado único europeo y en la zona euro, que utiliza el euro desde su introducción en 1999-2002. Los servicios representan cerca de tres cuartas partes del PIB, con el turismo como gran motor: el país recibe cada año decenas de millones de visitantes, atraídos por Lisboa, Oporto, el Algarve, Madeira y las Azores.\nLa industria es diversificada: automóvil (con la planta de Volkswagen Autoeuropa), componentes, textil y calzado, corcho —Portugal es el primer productor mundial, con la empresa Corticeira Amorim—, papel y celulosa, moldes, agroalimentación y vino (con el oporto, el madeira y el vinho verde como emblemas). El sector tecnológico y de startups ha crecido con fuerza, con Lisboa como sede de la Web Summit.\nEn energía, Portugal es pionero en renovables, que generan la mayor parte de su electricidad, y apuesta por el hidrógeno verde y la energía eólica marina. La economía azul —pesca, puertos como Sines, que conecta el Atlántico con Europa— tiene un papel estratégico.\nTras la crisis de la deuda soberana y el programa de rescate de 2011-2014, Portugal recuperó el crecimiento, redujo la deuda pública y logró superávits presupuestarios. Los fondos europeos del Plan de Recuperación y Resiliencia apoyan la transición verde y digital. Entre los retos figuran la baja productividad, los salarios relativamente bajos, el envejecimiento de la población y el precio de la vivienda. Sus principales socios comerciales son España, Francia, Alemania, Estados Unidos y el Reino Unido, y mantiene fuertes vínculos económicos con Brasil, Angola y Mozambique.", "sociedad": "Portugal tiene alrededor de 10,6 millones de habitantes, con una población muy envejecida y una baja natalidad, compensadas en los últimos años por la inmigración. La población se concentra en la franja litoral, sobre todo en las áreas metropolitanas de Lisboa y Oporto, mientras que el interior sufre despoblación.\nEl país ha sido históricamente de emigración: varios millones de portugueses y descendientes viven en Francia, Suiza, Brasil, Estados Unidos, Canadá, Venezuela, Sudáfrica, el Reino Unido y Luxemburgo. Hoy es también tierra de inmigración: los extranjeros residentes superan el millón, con los brasileños como comunidad más numerosa, seguidos de personas procedentes de la India, Angola, Cabo Verde, Reino Unido, Ucrania, Nepal, Guinea-Bisáu y Santo Tomé y Príncipe.\nEl portugués es la lengua oficial y la de casi toda la población; el mirandés, hablado en Miranda do Douro, está reconocido como lengua regional. La mayoría de la población se declara católica, aunque la práctica religiosa ha disminuido; el santuario de Fátima es un gran centro de peregrinación mundial.\nPortugal dispone de un Servicio Nacional de Salud universal, de un sistema educativo con altos niveles de escolarización y de universidades de prestigio, como las de Coímbra, Lisboa y Oporto. Es reconocido por su seguridad y su tolerancia: fue pionero en la despenalización del consumo de drogas (2001) y en la aprobación del matrimonio igualitario (2010).", "cultura": "La cultura portuguesa, de raíz atlántica y marinera, ha dejado su huella en todo el mundo lusófono. El fado, canción urbana de Lisboa y Coímbra que expresa la saudade, fue declarado Patrimonio Cultural Inmaterial de la Humanidad por la UNESCO en 2011; Amália Rodrigues es su gran figura, seguida de intérpretes como Carlos do Carmo, Mariza, Ana Moura y Camané.\nLa literatura portuguesa tiene a Luís de Camões, autor de «Os Lusíadas» (1572), como poeta nacional; el 10 de junio, Día de Portugal, de Camões y de las Comunidades Portuguesas, recuerda su muerte, y el Premio Camões es el mayor galardón literario de la lengua. Son también grandes nombres Gil Vicente, Eça de Queirós, Fernando Pessoa y sus heterónimos, Sophia de Mello Breyner, Agustina Bessa-Luís, António Lobo Antunes y José Saramago, Premio Nobel de Literatura en 1998.\nEn arquitectura y arte destacan el estilo manuelino del Monasterio de los Jerónimos y la Torre de Belém, el azulejo, presente en fachadas e iglesias, y arquitectos contemporáneos como Álvaro Siza y Eduardo Souto de Moura, ambos premios Pritzker. El país cuenta con numerosos sitios del Patrimonio Mundial, como los centros históricos de Oporto, Évora y Guimarães, Sintra y el Valle del Duero.\nLa gastronomía se basa en el bacalao —con cientos de recetas—, el pescado y el marisco, el cocido a la portuguesa, las sardinas asadas de las fiestas populares de junio y una repostería conventual célebre, con el pastel de nata como emblema. El fútbol es una pasión nacional: la selección fue campeona de Europa en 2016 y de la Liga de Naciones en 2019 y 2025, y Cristiano Ronaldo y Eusébio son sus grandes leyendas."}, "ST": {"bbox": [6.4, -0.1, 7.5, 1.75], "ficha": {"Capital": "Santo Tomé", "Organización territorial": "6 distritos y la Región Autónoma de Príncipe", "Fiesta nacional": "12 de julio (Día de la Independencia)", "Huso horario": "UTC+0", "Prefijo telefónico": "+239", "Dominio de internet": ".st", "Organizaciones": "ONU, UA, CEEAC, CPLP, ZOPACAS, OIF"}, "geografia": "Santo Tomé y Príncipe es el segundo país más pequeño de África, con unos 1 001 km². Está formado por dos islas principales de origen volcánico situadas en el golfo de Guinea —Santo Tomé, la mayor, y Príncipe, a unos 150 km al nordeste—, además de varios islotes, como el de las Rolas, por el que pasa la línea del ecuador. Se encuentra a unos 250 km de la costa de Gabón, al sur de Bioko y al norte de Annobón, por lo que es vecino marítimo directo de Guinea Ecuatorial.\nEl relieve es montañoso y abrupto, con picos volcánicos cubiertos de selva tropical. El Pico de Santo Tomé, de 2 024 metros, es el punto más alto, y el Pico Cão Grande, una aguja de roca volcánica que se eleva de forma espectacular sobre la selva del sur de la isla, es uno de sus paisajes más conocidos. El clima es ecuatorial, cálido y húmedo, con una estación seca más fresca (gravana) de junio a septiembre.\nLa biodiversidad es excepcional para un territorio tan pequeño, con numerosas especies de aves, plantas y anfibios endémicas, protegidas en el Parque Natural Obô de Santo Tomé y en el de Príncipe. La isla de Príncipe y su entorno marino fueron declarados Reserva de la Biosfera por la UNESCO en 2012. Las playas acogen el desove de tortugas marinas y las aguas, el paso de ballenas jorobadas.\nEl país se divide en seis distritos en la isla de Santo Tomé —Água Grande, donde se encuentra la capital, Santo Tomé; Cantagalo, Caué, Lembá, Lobata y Mé-Zóchi— y la Región Autónoma de Príncipe, con capital en Santo António.", "relaciones": "Santo Tomé y Príncipe es miembro fundador de la CPLP y ejerció su presidencia de turno entre 2023 y 2025, durante la cual acogió la Cumbre de Jefes de Estado y de Gobierno. Es el vecino marítimo directo de Guinea Ecuatorial, con fronteras marítimas delimitadas por un tratado bilateral.\nLos dos países comparten la pertenencia a la CPLP, a la CEEAC, a la Comisión del Golfo de Guinea, a la Unión Africana y a la ZOPACAS. Existen vínculos históricos y humanos estrechos, en especial entre Santo Tomé y la isla de Annobón, que comparten la herencia de criollos de base portuguesa. Son ámbitos de interés para la cooperación bilateral el transporte marítimo y aéreo regional, la seguridad marítima frente a la piratería, la pesca, la energía y el intercambio de experiencias en la enseñanza del portugués y en el funcionamiento de la CPLP.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 55 diputados. Tras las elecciones de septiembre de 2026: MLSTP-PSD 24 escaños y ADI 23, sin mayoría absoluta."], ["Tribunal Constitucional", "Control de constitucionalidad y contencioso electoral."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial."], ["Banco Central de Santo Tomé y Príncipe", "Emite la dobra, ligada al euro."], ["Comisión Electoral Nacional (CEN)", "Organiza los procesos electorales."], ["Gobierno Regional de Príncipe", "Autonomía regional de la isla de Príncipe."], ["Agencia Nacional del Petróleo (ANP-STP)", "Regulador del sector petrolero."]], "fuentes": "CIA World Leaders (noviembre de 2026), Presidencia de la República, prensa (Téla Nón, STP-Press). El nuevo Gobierno podía estar todavía completándose.", "gobierno": {"nota": "Gobierno de Américo Ramos tras las legislativas de septiembre de 2026 — composición a noviembre de 2026.", "miembros": [["Presidente de la República", "Carlos Manuel Vila Nova"], ["Primer Ministro", "Américo Ramos"], ["Ministra de Negocios Extranjeros, Cooperación y Comunidades", "Ilza Maria dos Santos Amado Vaz"], ["Ministra de Diplomacia, Cooperación y Diáspora", "Esterline Gonçalves Género"], ["Ministro de Defensa y Seguridad Nacional", "General de Brigada Olinto Amado de Ceita Paquete"], ["Ministro de Finanzas, Estrategia y Administración Pública", "Hélio Silva Vaz de Almeida"], ["Ministro de Economía, Energía y Transformación Digital", "Orlando Borges da Mata"], ["Ministro de Justicia, Asuntos Parlamentarios y Descentralización", "Wilfred Viegas Moniz"], ["Ministro de Agricultura, Pesca y Desarrollo Rural", "Nilton Garrido de Sousa Pontes"], ["Ministro de Infraestructuras, Obras Públicas, Transportes y Recursos Naturales", "Nelson Mário de Carvalho Rosa Cardoso"], ["Ministro de Ambiente y Turismo Sostenible", "Adilson Real Nunes Monteiro"], ["Ministra de Educación, Cultura y Ciencia", "Isabel Maria Correia Viegas de Abreu"], ["Ministro de Salud", "Eliezer Pereira Ferreira Nunes"], ["Ministra de Trabajo, Igualdad y Asuntos Sociales", "Jailça da Silva Managem Lima"], ["Secretario de Estado de Juventud, Deportes y Comunicación Social", "Adnilson de Sousa Pereira Rosa"]]}, "historia": "Las islas estaban deshabitadas cuando los navegantes portugueses João de Santarém y Pêro Escobar llegaron a Santo Tomé el 21 de diciembre de 1470, día de Santo Tomás, y poco después a Príncipe. A partir de 1493 Portugal emprendió su poblamiento con colonos, degredados (condenados), niños judíos separados de sus familias y africanos esclavizados del continente.\nEn el siglo XVI Santo Tomé se convirtió en el primer gran productor mundial de azúcar de caña, con plantaciones trabajadas por esclavos, y en un centro de la trata atlántica entre la costa africana, Brasil y Europa. Las revueltas de esclavizados fueron frecuentes; la más célebre, la dirigida por Amador en 1595, lo convirtió en héroe nacional. Con la competencia del azúcar brasileño, la economía decayó durante los siglos XVII y XVIII.\nEn el siglo XIX se introdujeron el café y, sobre todo, el cacao, cultivados en grandes haciendas (roças). A comienzos del siglo XX el archipiélago llegó a ser el primer productor mundial de cacao. Tras la abolición de la esclavitud, las roças se basaron en trabajadores contratados (serviçais) de Angola, Mozambique y Cabo Verde en condiciones de trabajo forzado, denunciadas internacionalmente. En 1919 el astrónomo Arthur Eddington observó en Príncipe un eclipse solar que confirmó la teoría de la relatividad de Einstein.\nLa matanza de Batepá, en febrero de 1953, en la que las autoridades coloniales mataron a cientos de nativos forros, marcó la conciencia nacional y se conmemora cada 3 de febrero. En 1960 se fundó el movimiento independentista, que más tarde se convirtió en el MLSTP. Tras la Revolución de los Claveles, el país proclamó su independencia el 12 de julio de 1975, con Manuel Pinto da Costa como Presidente.\nEl MLSTP gobernó como partido único con orientación socialista hasta que la Constitución de 1990 introdujo el multipartidismo. En 1991 se celebraron las primeras elecciones libres y Miguel Trovoada fue elegido Presidente. Desde entonces el país ha vivido alternancias pacíficas en el poder, con algunos episodios de intentos de golpe de Estado (1995, 2003 y 2022). Carlos Vila Nova fue elegido Presidente en 2021. En las elecciones legislativas de septiembre de 2026, el MLSTP-PSD fue la fuerza más votada y Américo Ramos encabeza el Gobierno.", "politica": "Santo Tomé y Príncipe es una república democrática de sistema semipresidencial, regida por la Constitución de 1990, revisada en 2003. El Presidente de la República, elegido por sufragio universal para un mandato de cinco años renovable una vez, es Jefe de Estado y Comandante Supremo de las Fuerzas Armadas, y nombra al Primer Ministro según los resultados electorales. Carlos Vila Nova ocupa el cargo desde 2021.\nEl Gobierno, encabezado por el Primer Ministro, responde ante la Asamblea Nacional, parlamento unicameral de 55 diputados elegidos por representación proporcional para cuatro años. Las dos principales fuerzas políticas son el MLSTP-PSD (Movimiento de Liberación de Santo Tomé y Príncipe — Partido Social Demócrata), el partido histórico de la independencia, y la ADI (Acción Democrática Independiente). En las legislativas de septiembre de 2026 el MLSTP-PSD obtuvo 24 escaños y la ADI 23, sin que ninguno alcanzara la mayoría absoluta; el resto se repartió entre formaciones menores, como el movimiento Basta.\nLa isla de Príncipe goza de autonomía, con una Asamblea y un Gobierno Regional propios. El poder judicial lo encabezan el Tribunal Constitucional y el Supremo Tribunal de Justicia.\nEntre los retos políticos del país figuran la estabilidad de las mayorías parlamentarias, la reforma de la justicia, la lucha contra la corrupción y la mejora de los servicios públicos. En política exterior, Santo Tomé y Príncipe es miembro de la ONU, de la Unión Africana, de la CEEAC, de la Comisión del Golfo de Guinea, de la CPLP y de la Organización Internacional de la Francofonía, y mantiene estrechos vínculos con Portugal, Angola, Guinea Ecuatorial y Gabón.", "economia": "Santo Tomé y Príncipe tiene una economía pequeña, insular y muy dependiente del exterior. El cacao sigue siendo el principal producto de exportación, hoy orientado a la calidad, con plantaciones orgánicas y de comercio justo y chocolates de prestigio internacional producidos en las propias islas. Otros productos agrícolas son el café, el aceite de palma, la pimienta y la vainilla. La pesca, artesanal en su mayor parte, es una fuente importante de alimento y empleo, y el Estado obtiene ingresos de los acuerdos pesqueros con la Unión Europea.\nEl turismo, de naturaleza y de alto valor, es el sector con mayor potencial de crecimiento, con alojamientos en antiguas roças restauradas y en la isla de Príncipe. Las remesas de la diáspora y la ayuda al desarrollo son esenciales para la economía, al igual que el apoyo presupuestario de los socios internacionales.\nLa exploración petrolera en el mar —tanto en la Zona Económica Exclusiva como en la Zona de Desarrollo Conjunto con Nigeria— ha generado expectativas desde hace dos décadas, pero aún no ha dado lugar a producción comercial; varias compañías internacionales continúan las perforaciones.\nLa moneda, la dobra (STN), mantiene un tipo de cambio fijo con el euro gracias a un acuerdo con Portugal. El país depende de las importaciones de combustibles y alimentos, sufre problemas en el suministro de electricidad y un elevado endeudamiento. El Gobierno trabaja con el FMI en un programa de estabilización y en la transición hacia energías renovables.", "sociedad": "Santo Tomé y Príncipe tiene alrededor de 230 000 habitantes, la gran mayoría en la isla de Santo Tomé y unos 9 000 en Príncipe. La población es muy joven y más de dos tercios vive en zonas urbanas, en especial en la capital y sus alrededores.\nLa sociedad santotomense es fruto del mestizaje entre portugueses y africanos de distintos orígenes. Tradicionalmente se distinguen los forros, descendientes de los primeros pobladores y de esclavos liberados; los angolares, descendientes, según la tradición, de esclavos de origen angoleño supervivientes de un naufragio, que viven de la pesca en el sur de la isla; los serviçais y tongas, descendientes de los trabajadores contratados en las roças, de origen angoleño, mozambiqueño y caboverdiano; y los minuyés de Príncipe.\nEl portugués es la lengua oficial, hablada por la práctica totalidad de la población. Se hablan también tres lenguas criollas de base portuguesa: el forro (santomé), el angolar y el lung'ie (principense), así como el criollo caboverdiano. La población es mayoritariamente católica, con presencia creciente de iglesias evangélicas.\nLos indicadores de educación y salud son relativamente buenos para la región: alta escolarización primaria, alfabetización elevada y avances notables en la lucha contra el paludismo. Los retos son la pobreza, el desempleo juvenil, la emigración de jóvenes cualificados y la calidad de los servicios públicos.", "cultura": "La cultura santotomense combina las tradiciones africanas con la herencia portuguesa. El Tchiloli, representación teatral basada en un drama portugués del siglo XVI sobre la tragedia del marqués de Mântua y el emperador Carlomagno, interpretado con máscaras, trajes y música propios, es su expresión más singular. El Auto de Floripes, en Príncipe, y el Danço-Congo son otras representaciones tradicionales de gran valor.\nLa música popular incluye ritmos como la ússua, la socopé, el puíta y la dêxa, y artistas como Camilo Domingos, Juka y el grupo África Negra. La literatura tiene en Francisco José Tenreiro, Alda Espírito Santo —autora de la letra del himno nacional— y Conceição Lima a sus grandes voces poéticas. El país celebra la Bienal de Arte y Cultura de Santo Tomé y Príncipe.\nLa gastronomía se basa en el pescado, el plátano, el fruto del pan, la mandioca y el aceite de palma. El calulu, guiso de pescado o pollo con hierbas y verduras, es el plato nacional, y el chocolate y el café de las roças tienen fama internacional. La fiesta de la Independencia, el 12 de julio, y las fiestas de los santos patronos de cada localidad son las celebraciones principales. El fútbol es el deporte más popular."}, "TL": {"bbox": [124.0, -9.55, 127.4, -8.1], "ficha": {"Capital": "Dili", "Organización territorial": "13 municipios, incluida la Región Administrativa Especial de Oecusse-Ambeno", "Fiesta nacional": "28 de noviembre y 20 de mayo (Restauración de la Independencia)", "Huso horario": "UTC+9", "Prefijo telefónico": "+670", "Dominio de internet": ".tl", "Organizaciones": "ONU, ASEAN (desde 2025), g7+, CPLP"}, "geografia": "Timor Oriental (Timor-Leste) ocupa la mitad oriental de la isla de Timor, en el sudeste asiático, junto con el enclave de Oecusse-Ambeno, situado en la parte occidental de la isla, rodeado por territorio indonesio, y las islas de Ataúro y Jaco. Tiene una superficie de unos 15 000 km². Limita por tierra con Indonesia, que posee la mitad occidental de la isla, y por mar con Australia, separada por el mar de Timor.\nEl relieve es muy montañoso: una cordillera central recorre la isla de este a oeste y culmina en el monte Ramelau o Tatamailau (2 963 m), lugar de peregrinación nacional. La costa norte es seca y la sur, más húmeda y llana. El clima es tropical monzónico, con una estación de lluvias de diciembre a abril y una larga estación seca.\nSus aguas forman parte del Triángulo de Coral, una de las zonas de mayor biodiversidad marina del planeta, y en torno a Ataúro se han registrado algunos de los arrecifes con mayor diversidad de peces del mundo. El Parque Nacional Nino Konis Santana, en el extremo oriental, protege bosques, arrecifes y lugares sagrados.\nEl país se divide en 13 municipios —Aileu, Ainaro, Ataúro (desde 2022), Baucau, Bobonaro, Covalima, Díli, Ermera, Lautém, Liquiçá, Manatuto, Manufahi y Viqueque— y la Región Administrativa Especial de Oecusse-Ambeno. Díli, la capital, es la única gran ciudad; otras localidades importantes son Baucau, Maliana, Suai y Pante Macassar.", "relaciones": "Timor Oriental se incorporó a la CPLP en 2002, tras restaurar su independencia, y ejerce actualmente la presidencia de turno de la Comunidad, después de que Guinea-Bisáu la cediera tras el golpe de noviembre de 2025. Fue también la sede de la histórica X Cumbre de la CPLP celebrada en Dili en julio de 2014, en la que Guinea Ecuatorial fue admitida como miembro de pleno derecho.\nAmbos países comparten la experiencia de economías basadas en los hidrocarburos y el reto de la diversificación; el Fondo Petrolífero timorense es una referencia internacional de transparencia. Son ámbitos de interés para la cooperación la gestión de recursos petroleros, la enseñanza del portugués en contextos multilingües, el intercambio entre las presidencias de la CPLP y la coordinación en la preparación de las reuniones ministeriales de la Comunidad.", "instituciones": [["Parlamento Nacional", "Parlamento unicameral de 65 diputados; mayoría del CNRT con el PD."], ["Tribunal de Recurso", "Máxima instancia judicial y juez constitucional mientras no exista el Supremo Tribunal."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco Central de Timor-Leste", "Supervisa el sistema financiero (moneda: dólar estadounidense) y gestiona el Fondo Petrolífero."], ["Comisión Nacional de Elecciones (CNE) y STAE", "Supervisión y administración electoral."], ["Autoridad Nacional del Petróleo y Minerales (ANPM) y TIMOR GAP", "Regulador y empresa nacional del sector."]], "fuentes": "Portal del Gobierno de Timor-Leste (timor-leste.gov.tl), Jornal da República, prensa (Tatoli, Lusa).", "gobierno": {"nota": "IX Gobierno Constitucional (desde el 1 de julio de 2023) — composición a octubre de 2026 (el ministro de Enseñanza Superior falleció en abril de 2026; la cartera la asume interinamente un Viceprimer Ministro).", "miembros": [["Presidente de la República", "José Ramos-Horta"], ["Primer Ministro", "Kay Rala Xanana Gusmão"], ["Viceprimer Ministro, Coordinador de Asuntos Económicos y Ministro de Turismo y Ambiente", "Francisco Kalbuadi Lay"], ["Viceprimer Ministro, Coordinador de Desarrollo Rural (y Enseñanza Superior, interino)", "Mariano Assanami Sabino"], ["Ministro de la Presidencia del Consejo de Ministros", "Agio Pereira"], ["Ministro de Negocios Extranjeros y Cooperación", "Bendito dos Santos Freitas"], ["Ministra de Finanzas", "Santina José Rodrigues F. Viegas Cardoso"], ["Ministro de Justicia", "Sérgio de Jesus Fernandes da Costa Hornai"], ["Ministro de Administración Estatal", "Tomás do Rosário Cabral"], ["Ministro de Defensa", "Donaciano do Rosário Gomes «Pedro Klamar Fuik»"], ["Ministro del Interior", "Francisco da Costa Guterres"], ["Ministra de Salud", "Élia A. A. dos Reis Amaral"], ["Ministra de Educación", "Dulce de Jesus Soares"], ["Ministro de Petróleo y Recursos Minerales", "Francisco da Costa Monteiro"], ["Ministro de Planificación e Inversión Estratégica", "Gastão Francisco de Sousa"], ["Ministro de Obras Públicas", "Samuel Marçal"], ["Ministro de Transportes y Comunicaciones", "Miguel Marques Gonçalves Manetelu"], ["Ministro de Comercio e Industria", "Filipus Nino Pereira"], ["Ministro de Agricultura, Ganadería, Pesca y Bosques", "Marcos da Cruz"], ["Ministra de Solidaridad Social e Inclusión", "Verónica das Dores"], ["Ministro de Asuntos de los Combatientes de la Liberación Nacional", "Gil da Costa Monteiro «Oan Soru»"], ["Ministro de Juventud, Deporte, Arte y Cultura", "Nélio Isaac Sarmento"]]}, "historia": "La isla de Timor estuvo habitada desde hace decenas de miles de años por oleadas de pueblos de origen melanesio y austronesio, organizados en pequeños reinos (liurais). Antes de la llegada de los europeos, la isla era conocida por el comercio de madera de sándalo con mercaderes chinos, javaneses y malayos.\nLos portugueses llegaron a Timor a comienzos del siglo XVI, atraídos por el sándalo; los misioneros dominicos se establecieron en la isla de Solor y en Lifau (Oecusse), donde se fundó el primer asentamiento en 1515, recordado como el momento de llegada de los portugueses. La competencia con los neerlandeses llevó a la división de la isla: el oeste quedó bajo dominio holandés y el este bajo el portugués, división fijada definitivamente en 1914. La capital del Timor portugués se trasladó a Díli en 1769. Durante la Segunda Guerra Mundial, Japón ocupó la isla (1942-1945), con un enorme coste humano para la población timorense, que ayudó a las tropas australianas.\nTras la Revolución de los Claveles, surgieron los partidos políticos timorenses, entre ellos el FRETILIN, que proclamó la independencia el 28 de noviembre de 1975. Nueve días después, el 7 de diciembre, Indonesia invadió el territorio y en 1976 lo anexionó como su 27.ª provincia, sin reconocimiento de la ONU. La ocupación, que duró 24 años, causó la muerte de una parte muy grande de la población por la violencia, el hambre y las enfermedades. La resistencia armada (FALINTIL) y la resistencia clandestina y diplomática, con figuras como Xanana Gusmão y José Ramos-Horta, mantuvieron viva la causa; la masacre del cementerio de Santa Cruz (1991) atrajo la atención internacional, y en 1996 el obispo Carlos Ximenes Belo y Ramos-Horta recibieron el Premio Nobel de la Paz.\nTras la caída de Suharto, el 30 de agosto de 1999 se celebró una consulta popular organizada por la ONU en la que el 78,5 % votó por la independencia. Las milicias proindonesias respondieron con una ola de violencia y destrucción, que terminó con el despliegue de una fuerza internacional liderada por Australia. El territorio quedó bajo la administración de las Naciones Unidas (UNTAET) y el 20 de mayo de 2002 Timor Oriental restauró su independencia, con Xanana Gusmão como primer Presidente.\nLos primeros años estuvieron marcados por la crisis de 2006 y el atentado contra el presidente Ramos-Horta en 2008. Desde entonces el país ha consolidado sus instituciones democráticas. En 2018 firmó con Australia un tratado que fijó la frontera marítima en el mar de Timor, y en octubre de 2025 se convirtió en el undécimo miembro de la ASEAN.", "politica": "Timor Oriental es una república democrática de sistema semipresidencial, regida por la Constitución de 2002. El Presidente de la República, elegido por sufragio universal para un mandato de cinco años renovable una vez, es Jefe de Estado, símbolo de la unidad nacional y Comandante Supremo de las Fuerzas de Defensa; puede vetar leyes y disolver el Parlamento en ciertos supuestos. José Ramos-Horta, Premio Nobel de la Paz, ocupa la presidencia desde 2022, tras haberla desempeñado ya entre 2007 y 2012.\nEl Gobierno, encabezado por el Primer Ministro, responde ante el Parlamento Nacional, cámara única de 65 diputados elegidos por representación proporcional para cinco años. En las elecciones legislativas de mayo de 2023, el CNRT (Congreso Nacional de Reconstrucción Timorense) de Xanana Gusmão fue el partido más votado y formó el IX Gobierno Constitucional en coalición con el Partido Democrático. El FRETILIN, el partido histórico de la independencia, es la principal fuerza de oposición, junto con el KHUNTO y el PLP.\nEl poder judicial lo encabeza el Tribunal de Recurso, que ejerce también funciones constitucionales en tanto no se cree el Supremo Tribunal. La Región Administrativa Especial de Oecusse-Ambeno goza de un régimen especial de autonomía y en los últimos años se ha avanzado en la descentralización municipal.\nTimor Oriental es considerado una de las democracias más abiertas de Asia, con elecciones libres y alternancia en el poder y una prensa libre. En política exterior, el país ha culminado su adhesión a la ASEAN (2025), mantiene relaciones estrechas con Indonesia y Australia, preside el g7+ de Estados frágiles y ejerce la presidencia de turno de la CPLP.", "economia": "La economía timorense depende en gran medida de los ingresos del petróleo y del gas del mar de Timor, que se ingresan en el Fondo Petrolífero, un fondo soberano creado en 2005 que se ha convertido en uno de los más transparentes del mundo y financia la mayor parte del presupuesto del Estado. Sin embargo, la producción del yacimiento Bayu-Undan ha llegado a su fin, lo que hace urgente encontrar nuevas fuentes de ingresos.\nEl gran proyecto estratégico es el desarrollo del yacimiento Greater Sunrise, compartido con Australia, que el Gobierno quiere procesar en tierra, en la costa sur, a través de la empresa nacional TIMOR GAP y del proyecto Tasi Mane. La exploración de otros yacimientos, en tierra y en el mar, continúa.\nFuera del sector petrolero, la economía es fundamentalmente agrícola: la mayoría de la población vive de la agricultura de subsistencia (maíz, arroz, mandioca) y el café, de alta calidad y en gran parte orgánico, es el principal producto de exportación no petrolero. Otros sectores con potencial son la pesca, el turismo —de naturaleza y de buceo— y la agroindustria. La adhesión a la ASEAN y a la Organización Mundial del Comercio (2024) abre nuevas oportunidades comerciales.\nTimor Oriental utiliza el dólar estadounidense como moneda oficial, con monedas propias (centavos). Los principales desafíos económicos son la diversificación, el empleo para una población joven, el desarrollo de infraestructuras y la sostenibilidad de las finanzas públicas tras el agotamiento de los yacimientos actuales.", "sociedad": "Timor Oriental tiene alrededor de 1,4 millones de habitantes, con una de las poblaciones más jóvenes de Asia. Cerca de un tercio vive en zonas urbanas, sobre todo en Díli.\nLa población es de origen mayoritariamente austronesio y melanesio, con una gran diversidad de grupos etnolingüísticos, como los tetun, mambai, makasae, kemak, bunak, tokodede, galoli y fataluku. Existen pequeñas comunidades de origen chino, portugués y árabe.\nEl tetun y el portugués son las lenguas oficiales según la Constitución, mientras que el indonesio y el inglés tienen el estatus de lenguas de trabajo. El tetun, en su variante de Díli (tetun-prasa), es la lengua franca, y se hablan además una quincena de lenguas nacionales. El portugués, que fue la lengua de la resistencia y de la Iglesia, es la lengua de la ley y de la enseñanza, y su conocimiento ha crecido entre los jóvenes.\nTimor Oriental es uno de los países más católicos del mundo: más del 95 % de la población profesa esta religión, que desempeñó un papel fundamental durante la ocupación. El papa Francisco visitó el país en septiembre de 2024.\nDesde la independencia se han logrado grandes avances en escolarización, esperanza de vida y reducción de la mortalidad infantil, pero persisten retos importantes como la malnutrición infantil, la pobreza rural, la calidad de la educación y el empleo juvenil. La Universidad Nacional de Timor Lorosa'e (UNTL) es la principal institución de enseñanza superior.", "cultura": "La cultura timorense combina las tradiciones austronesias y melanesias con la herencia portuguesa y católica. Las casas sagradas (uma lulik), con sus tejados altos y apuntados, son centros de la vida espiritual y del linaje de cada comunidad, y el tais, tejido tradicional elaborado a mano por las mujeres, es un símbolo de identidad nacional inscrito por la UNESCO en 2021 en su lista de Patrimonio Cultural Inmaterial que requiere medidas urgentes de salvaguardia.\nLa danza y la música ocupan un lugar central en las ceremonias: el tebe-tebe, danza en círculo, y el likurai, danza de bienvenida de los guerreros, acompañados de tambores (babadok). La música popular moderna mezcla influencias locales, portuguesas e indonesias.\nLa literatura timorense tiene en Fernando Sylvan, Ruy Cinatti, Xanana Gusmão —autor de poesía y pintura durante su encarcelamiento— y Luís Cardoso a algunos de sus nombres destacados. La memoria de la resistencia está presente en museos y lugares de memoria, como el Archivo y Museo de la Resistencia Timorense en Díli y el Chega!, antiguo centro de detención reconvertido en espacio de memoria.\nLa gastronomía se basa en el arroz, el maíz, la mandioca y el pescado, con platos como el ikan pepes (pescado con especias), el batar daan (maíz con calabaza y frijoles) y el café timorense, de gran calidad. Las fiestas nacionales más importantes son el 20 de mayo (Restauración de la Independencia), el 30 de agosto (Consulta Popular) y el 28 de noviembre (Proclamación de la Independencia). El Tour de Timor, carrera ciclista de montaña, y las artes marciales son populares, junto con el fútbol."}};


// ---------- Contenido inicial de la sección «Países de la CPLP» (editable desde la plataforma) ----------
// Datos actualizados a diciembre de 2026. Las cifras de población son estimaciones aproximadas.
const PAISES_CPLP = [
  { codigo: 'AO', nombre: 'Angola', nombre_pt: 'Angola', bandera: '🇦🇴', capital: 'Luanda', datos: {
    ficha: { 'Población': 'aprox. 37 millones', 'Superficie': '1 246 700 km²', 'Idioma oficial': 'Portugués (además de lenguas nacionales: umbundu, kimbundu, kikongo, chokwe…)', 'Moneda': 'Kwanza (AOA)', 'Independencia': '11 de noviembre de 1975', 'Forma de gobierno': 'República presidencialista', 'Jefe de Estado y de Gobierno': 'Presidente João Lourenço (desde 2017; reelegido en 2022)', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'Sistema presidencialista: el cabeza de lista del partido más votado en las elecciones generales es elegido Presidente. El MPLA gobierna desde la independencia; la UNITA es la principal fuerza de oposición. Las próximas elecciones generales están previstas para 2027. Angola ha tenido un papel diplomático activo en la región de los Grandes Lagos y presidió la Unión Africana en 2025. La actual Secretaria Ejecutiva de la CPLP, Maria de Fátima Jardim, es angoleña.',
    historia: 'Territorio de los reinos del Congo y Ndongo, fue colonia portuguesa desde el siglo XVI y uno de los grandes puertos de la trata atlántica. La lucha de liberación (1961-1974) desembocó en la independencia en 1975, seguida de una larga guerra civil que terminó en 2002. Desde entonces el país ha vivido un periodo de reconstrucción de infraestructuras.',
    economia: 'Segunda productora de petróleo del África subsahariana; el crudo representa la mayor parte de las exportaciones. También destacan los diamantes, el gas y un potencial agrícola muy grande. Prioridades actuales: diversificar la economía, la agricultura, el Corredor del Lobito (ferrocarril hacia la RDC y Zambia) y el turismo.',
    sociedad: 'Población muy joven y en rápido crecimiento, concentrada en Luanda. Mayoría cristiana (católica y protestante). El portugués es lengua materna de una parte creciente de la población urbana.',
    cultura: 'Cuna del semba, la kizomba y el kuduro. Literatura de gran tradición (Pepetela, Agostinho Neto, Ondjaki, José Eduardo Agualusa). Las máscaras chokwe y la escultura del «Pensador» son símbolos del país.' } },
  { codigo: 'BR', nombre: 'Brasil', nombre_pt: 'Brasil', bandera: '🇧🇷', capital: 'Brasilia', datos: {
    ficha: { 'Población': 'aprox. 212 millones', 'Superficie': '8 515 767 km²', 'Idioma oficial': 'Portugués', 'Moneda': 'Real (BRL)', 'Independencia': '7 de septiembre de 1822', 'Forma de gobierno': 'República federal presidencialista', 'Jefe de Estado y de Gobierno': 'Presidente Luiz Inácio Lula da Silva (reelegido el 25 de octubre de 2026 para un cuarto mandato, desde el 1 de enero de 2027)', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'Federación de 26 estados y el Distrito Federal, con un Congreso bicameral. El Presidente es jefe de Estado y de Gobierno. En las elecciones de octubre de 2026 Lula da Silva (PT) venció en segunda vuelta a Flávio Bolsonaro (PL). Brasil es miembro de los BRICS y del G20, y aspira a la presidencia de turno de la CPLP para 2027-2029.',
    historia: 'Colonia portuguesa desde 1500; sede de la Corte portuguesa entre 1808 y 1821. Independiente como Imperio en 1822, república desde 1889. Tras la dictadura militar (1964-1985) se recuperó la democracia con la Constitución de 1988.',
    economia: 'La mayor economía de la CPLP y de América Latina: gran potencia agrícola (soja, café, carne, azúcar), minera (hierro) y petrolera (presal), con una industria diversificada y un sector de servicios muy desarrollado. Principal socio comercial: China.',
    sociedad: 'Más del 80 % de la población es urbana (São Paulo, Río de Janeiro). Sociedad muy diversa, fruto de la mezcla indígena, europea y africana; es el país con mayor población afrodescendiente fuera de África. Persisten fuertes desigualdades sociales.',
    cultura: 'Samba, bossa nova, MPB y el carnaval. Literatura de referencia (Machado de Assis, Jorge Amado, Clarice Lispector). Gran influencia mundial en fútbol, telenovelas y música.' } },
  { codigo: 'CV', nombre: 'Cabo Verde', nombre_pt: 'Cabo Verde', bandera: '🇨🇻', capital: 'Praia', datos: {
    ficha: { 'Población': 'aprox. 0,5 millones (y una diáspora mayor que la población residente)', 'Superficie': '4 033 km² (10 islas)', 'Idioma oficial': 'Portugués (lengua nacional: criollo caboverdiano)', 'Moneda': 'Escudo caboverdiano (CVE), ligado al euro', 'Independencia': '5 de julio de 1975', 'Forma de gobierno': 'República semipresidencial', 'Jefe de Estado': 'Presidente José María Neves (reelegido en noviembre de 2026)', 'Jefe de Gobierno': 'Primer Ministro Francisco Carvalho (PAICV, desde 2026)', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'Considerada una de las democracias más estables de África, con alternancia pacífica entre el PAICV y el MpD. En las legislativas de mayo de 2026 el PAICV ganó con mayoría absoluta y Francisco Carvalho sustituyó a Ulisses Correia e Silva; en noviembre José María Neves fue reelegido Presidente.',
    historia: 'Archipiélago deshabitado hasta la llegada de los portugueses en 1460; fue un enclave clave en las rutas atlánticas. La lucha por la independencia se libró junto a Guinea-Bisáu bajo el PAIGC de Amílcar Cabral. Tras un periodo de partido único, el multipartidismo llegó en 1991.',
    economia: 'Economía de servicios basada en el turismo (Sal, Boa Vista), las remesas de la diáspora y la economía azul. Pocos recursos naturales y fuerte dependencia de las importaciones; apuesta por las energías renovables y la transformación digital.',
    sociedad: 'Indicadores sociales entre los mejores de África. La emigración (Estados Unidos, Portugal, Francia, Países Bajos) es parte central de la identidad nacional.',
    cultura: 'La morna, declarada Patrimonio Cultural Inmaterial por la UNESCO en 2019, y figuras como Cesária Évora. También la coladeira, el funaná y el batuque. Ciudad Vieja (Santiago) es Patrimonio Mundial.' } },
  { codigo: 'GW', nombre: 'Guinea-Bisáu', nombre_pt: 'Guiné-Bissau', bandera: '🇬🇼', capital: 'Bisáu', datos: {
    ficha: { 'Población': 'aprox. 2,2 millones', 'Superficie': '36 125 km²', 'Idioma oficial': 'Portugués (lengua de uso común: criollo guineano)', 'Moneda': 'Franco CFA de África Occidental (XOF)', 'Independencia': '24 de septiembre de 1973 (proclamada)', 'Forma de gobierno': 'Régimen de transición militar', 'Jefe de Estado': 'Presidente de Transición, general Horta Inta-a (desde noviembre de 2025)', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'El 26 de noviembre de 2025 los militares interrumpieron el proceso electoral y depusieron al presidente Umaro Sissoco Embaló. Una nueva Constitución concentró el poder en el Presidente. Las elecciones generales, previstas para diciembre de 2026, se aplazaron hasta el 26 de noviembre de 2028. Por esta situación la presidencia de turno de la CPLP pasó de Guinea-Bisáu a Timor Oriental.',
    historia: 'Colonia portuguesa; el PAIGC de Amílcar Cabral dirigió una de las luchas de liberación más destacadas de África (1963-1974). La historia posterior ha estado marcada por golpes de Estado e inestabilidad institucional.',
    economia: 'Economía agrícola: la castaña de cajú es la principal exportación y fuente de ingresos de buena parte de la población. Pesca, arroz y potencial minero. Miembro de la UEMOA.',
    sociedad: 'Gran diversidad étnica (fula, balanta, mandinga, papel, manjaco…) y religiosa (islam, cristianismo y religiones tradicionales). Población joven con importantes retos en salud y educación.',
    cultura: 'El gumbe y el carnaval de Bisáu. El archipiélago de los Bijagós, reserva de la biosfera de la UNESCO, con sus tradiciones matriarcales.' } },
  { codigo: 'GQ', nombre: 'Guinea Ecuatorial', nombre_pt: 'Guiné Equatorial', bandera: '🇬🇶', capital: 'Malabo', datos: {
    ficha: { 'Población': 'aprox. 1,8 millones', 'Superficie': '28 051 km² (Región Continental e Insular)', 'Idiomas oficiales': 'Español, francés y portugués', 'Moneda': 'Franco CFA de África Central (XAF)', 'Independencia': '12 de octubre de 1968', 'Forma de gobierno': 'República presidencialista', 'Jefe de Estado': 'Presidente Obiang Nguema Mbasogo', 'Vicepresidente': 'Teodoro Nguema Obiang Mangue', 'Jefe de Gobierno': 'Primer Ministro Manuel Osa Nsue Nsua (reconducido en junio de 2026)', 'En la CPLP desde': '2014 (Cumbre de Dili)' },
    politica: 'República presidencialista con un Parlamento bicameral (Senado y Cámara de los Diputados). El Partido Democrático de Guinea Ecuatorial (PDGE) es la fuerza mayoritaria. En junio de 2026 el Gobierno presentó su dimisión colectiva por no alcanzar los objetivos fijados y el Primer Ministro fue reconducido para formar un equipo más reducido. Guinea Ecuatorial es candidata a ejercer la presidencia de turno de la CPLP.',
    historia: 'Las islas de Bioko y Annobón fueron portuguesas hasta 1778 y pasaron después a España, junto con la Región Continental (Río Muni). Independiente en 1968. La adhesión a la CPLP en 2014 incorporó el portugués como lengua oficial, con raíces históricas en Annobón, donde se habla el fá d\'ambô, un criollo de base portuguesa.',
    economia: 'Economía basada en los hidrocarburos (petróleo y gas natural licuado), que suponen la gran mayoría de las exportaciones. La Agenda Guinea Ecuatorial 2035 busca la diversificación hacia la pesca, la agricultura, el turismo y los servicios financieros. Miembro de la CEMAC.',
    sociedad: 'Pueblos fang, bubi, ndowé, bisio y annobonés; mayoría católica. Uno de los pocos países hispanohablantes de África.',
    cultura: 'Danzas como el balélé y el ibanga, la música de los bubis y la tradición oral fang (mvet). Literatura en español (Donato Ndongo, Juan Tomás Ávila Laurel, Trifonia Melibea Obono).' } },
  { codigo: 'MZ', nombre: 'Mozambique', nombre_pt: 'Moçambique', bandera: '🇲🇿', capital: 'Maputo', datos: {
    ficha: { 'Población': 'aprox. 35 millones', 'Superficie': '801 590 km²', 'Idioma oficial': 'Portugués (además de lenguas bantúes: emakhuwa, xichangana, cisena…)', 'Moneda': 'Metical (MZN)', 'Independencia': '25 de junio de 1975', 'Forma de gobierno': 'República presidencialista', 'Jefe de Estado': 'Presidente Daniel Chapo (desde enero de 2025)', 'Jefe de Gobierno': 'Primera Ministra Maria Benvinda Levi', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'El FRELIMO gobierna desde la independencia; la RENAMO y nuevas fuerzas como PODEMOS forman la oposición. Las elecciones de 2024 fueron seguidas de fuertes protestas. El Gobierno afronta la insurgencia armada en Cabo Delgado, en el norte del país.',
    historia: 'Colonia portuguesa hasta 1975, tras una guerra de liberación dirigida por el FRELIMO. La guerra civil (1977-1992) terminó con los Acuerdos de Roma. Miembro también de la Commonwealth desde 1995.',
    economia: 'Grandes reservas de gas natural en la cuenca del Rovuma, carbón, aluminio (Mozal), arenas pesadas y energía hidroeléctrica (Cahora Bassa). Mayoría de la población dedicada a la agricultura. Corredores logísticos de Maputo, Beira y Nacala.',
    sociedad: 'Población joven y mayoritariamente rural, con gran diversidad étnica y lingüística. Exposición frecuente a ciclones e inundaciones.',
    cultura: 'La marrabenta y la timbila de los chopi (Patrimonio de la UNESCO). Pintura de Malangatana y literatura de Mia Couto, Paulina Chiziane (Premio Camões 2021) y José Craveirinha. La Isla de Mozambique es Patrimonio Mundial.' } },
  { codigo: 'PT', nombre: 'Portugal', nombre_pt: 'Portugal', bandera: '🇵🇹', capital: 'Lisboa', datos: {
    ficha: { 'Población': 'aprox. 10,7 millones', 'Superficie': '92 212 km² (con Azores y Madeira)', 'Idioma oficial': 'Portugués (y mirandés como lengua cooficial regional)', 'Moneda': 'Euro (EUR)', 'Fiesta nacional': '10 de junio (Día de Portugal, de Camões y de las Comunidades)', 'Forma de gobierno': 'República semipresidencial', 'Jefe de Estado': 'Presidente António José Seguro (desde el 9 de marzo de 2026)', 'Jefe de Gobierno': 'Primer Ministro Luís Montenegro', 'En la CPLP desde': '1996 (miembro fundador; sede del Secretariado Ejecutivo en Lisboa)' },
    politica: 'Democracia parlamentaria con un Presidente elegido por sufragio directo. António José Seguro ganó las presidenciales de febrero de 2026 con un récord de votos y sucedió a Marcelo Rebelo de Sousa. Miembro de la Unión Europea, la OTAN y la zona euro.',
    historia: 'Reino desde 1143; pionero de los descubrimientos marítimos de los siglos XV y XVI, con presencia en África, América y Asia. La Revolución de los Claveles (25 de abril de 1974) puso fin a la dictadura y abrió paso a la descolonización. Ingresó en la Comunidad Europea en 1986.',
    economia: 'Economía de servicios integrada en la UE: turismo, tecnología, energías renovables, automoción, calzado, textil, vino y corcho. Importante cooperante de los países africanos de lengua portuguesa.',
    sociedad: 'Población envejecida, con fuerte inmigración reciente (Brasil, PALOP, Asia) y una gran diáspora en Europa y América. Mayoría católica.',
    cultura: 'El fado (Patrimonio de la UNESCO), la literatura de Camões, Pessoa y Saramago (Premio Nobel 1998), el azulejo y una gastronomía muy reconocida. Numerosos sitios Patrimonio Mundial.' } },
  { codigo: 'ST', nombre: 'Santo Tomé y Príncipe', nombre_pt: 'São Tomé e Príncipe', bandera: '🇸🇹', capital: 'Santo Tomé', datos: {
    ficha: { 'Población': 'aprox. 0,23 millones', 'Superficie': '1 001 km²', 'Idioma oficial': 'Portugués (y criollos forro, angolar y lung\'ie)', 'Moneda': 'Dobra (STN), ligada al euro', 'Independencia': '12 de julio de 1975', 'Forma de gobierno': 'República semipresidencial', 'Jefe de Estado': 'Presidente Carlos Vila Nova (reelegido en julio de 2026)', 'Jefe de Gobierno': 'Primer Ministro Américo Ramos (reconducido en noviembre de 2026)', 'En la CPLP desde': '1996 (miembro fundador)' },
    politica: 'Democracia multipartidista desde 1991, con alternancia entre la ADI y el MLSTP-PSD. En 2026 hubo elecciones presidenciales (julio) y legislativas (septiembre); Carlos Vila Nova ganó en primera vuelta y volvió a nombrar Primer Ministro a Américo Ramos. Vecino marítimo de Guinea Ecuatorial en el Golfo de Guinea.',
    historia: 'Islas deshabitadas hasta la llegada de los portugueses (1470-1471). Fueron grandes productoras de azúcar y, más tarde, de cacao y café en el sistema de las «roças». Independientes en 1975.',
    economia: 'Pequeña economía insular basada en el cacao de alta calidad, la pesca y el turismo de naturaleza, con fuerte dependencia de la ayuda exterior. Potencial petrolero en la zona de desarrollo conjunto con Nigeria.',
    sociedad: 'Población joven concentrada en la isla de Santo Tomé. Mayoría católica. La isla de Príncipe es reserva de la biosfera de la UNESCO.',
    cultura: 'El tchiloli, teatro popular de origen europeo reinventado en las islas, la danza congo y la ússua. Poesía de Alda Espírito Santo y Francisco José Tenreiro.' } },
  { codigo: 'TL', nombre: 'Timor Oriental', nombre_pt: 'Timor-Leste', bandera: '🇹🇱', capital: 'Dili', datos: {
    ficha: { 'Población': 'aprox. 1,4 millones', 'Superficie': '14 874 km²', 'Idiomas oficiales': 'Tetun y portugués', 'Moneda': 'Dólar estadounidense (USD)', 'Independencia': 'Proclamada el 28 de noviembre de 1975; restaurada el 20 de mayo de 2002', 'Forma de gobierno': 'República semipresidencial', 'Jefe de Estado': 'Presidente José Ramos-Horta (Premio Nobel de la Paz 1996)', 'Jefe de Gobierno': 'Primer Ministro Kay Rala Xanana Gusmão', 'En la CPLP desde': '2002' },
    politica: 'Democracia parlamentaria joven y consolidada. Ejerce la presidencia de turno de la CPLP tras la suspensión de Guinea-Bisáu, con el lema de la consolidación del Estado de derecho. Se incorporó a la ASEAN como undécimo miembro.',
    historia: 'Colonia portuguesa durante más de cuatro siglos. Tras la proclamación de la independencia en 1975 fue invadido y ocupado por Indonesia hasta 1999. Después de un periodo de administración de la ONU, recuperó la independencia en 2002.',
    economia: 'Muy dependiente del petróleo y el gas del mar de Timor, gestionados a través del Fondo Petrolífero. El proyecto Greater Sunrise es clave para su futuro. También exporta café de calidad.',
    sociedad: 'Una de las poblaciones más jóvenes del mundo. Mayoría católica. Más de una docena de lenguas locales junto al tetun y el portugués.',
    cultura: 'El tais, tejido tradicional inscrito en la lista de patrimonio inmaterial de la UNESCO que requiere salvaguardia urgente; las casas sagradas (uma lulik) y la tradición oral.' } }
];
const CPLP_INFO = { secretaria: 'Maria de Fátima Jardim (Angola)', presidencia: 'Timor Oriental (presidencia de turno)', sede: 'Lisboa', fundacion: '17 de julio de 1996' };


/**
 * VERSIÓN 3 — Acceso autorizado por la Coordinación, con clave válida un mes.
 * Ejecutar UNA VEZ: anula todas las claves y sesiones anteriores.
 */
function instalarAccesoMensual() {
  soloEditor_();
  hoja_('_accesos');
  const h = hoja_('_sesiones');
  if (h.getLastRow() > 1) h.deleteRows(2, h.getLastRow() - 1);
  const props = PropertiesService.getScriptProperties();
  props.setProperty('GEN_SESIONES', String(Number(generacionSesiones_()) + 1));
  secretoAccesos_();
  const ha = hoja_('_accesos');
  if (ha.getLastRow() > 1) ha.getRange(2, ha.getRange(1, 1, 1, ha.getLastColumn()).getValues()[0].indexOf('estado') + 1, ha.getLastRow() - 1, 1).setValue('anulado');
  Logger.log('✅ ACCESO MENSUAL INSTALADO. Todas las claves y sesiones anteriores han quedado anuladas.');
  Logger.log('Aprobadores (reciben las solicitudes): ' + (correosAprobadores_().join(', ') || 'ninguno con correo'));
}

/**
 * Las funciones de mantenimiento solo se ejecutan si antes se ha creado en
 * «Configuración del proyecto → Propiedades de la secuencia de comandos» la propiedad
 * MANTENIMIENTO = si. Se borra sola al usarse, así nadie puede lanzarlas desde la web.
 */
var MANTENIMIENTO_ABIERTO = false;  // solo dura una ejecución
function soloEditor_() {
  if (MANTENIMIENTO_ABIERTO) return;
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('MANTENIMIENTO') !== 'si') throw new Error('Para ejecutar esto, cree antes la propiedad MANTENIMIENTO = si en Configuración del proyecto.');
  props.deleteProperty('MANTENIMIENTO');
  MANTENIMIENTO_ABIERTO = true;
}


// ============================================================================
//  ALMACENAMIENTO: aviso al 70 %, archivado a texto (.txt) al 80 % con aprobación
// ============================================================================
const AVISO_ALMACEN = 0.70, UMBRAL_ARCHIVADO = 0.80, OBJETIVO_TRAS_ARCHIVAR = 0.65;
const DIAS_ANTIGUEDAD_ARCHIVO = 365;
const TIPOS_CONVERTIBLES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/rtf', 'application/vnd.oasis.opendocument.text'];
const ESTADOS_PROYECTO_CERRADO = ['Cerrado', 'No aprobado'];

function estadoAlmacenamiento_() {
  const usado = DriveApp.getStorageUsed(), limite = DriveApp.getStorageLimit() || 15 * 1024 * 1024 * 1024;
  const lote = leerTabla_('_archivado').filter(l => l.estado !== 'descartado').sort((a, b) => Number(b.id) - Number(a.id))[0] || null;
  return {
    usado: usado, limite: limite, porcentaje: Math.round(usado / limite * 1000) / 10,
    lote: lote ? { id: lote.id, estado: lote.estado, creado: lote.creado, archivos: JSON.parse(lote.archivos || '[]').length, total_bytes: Number(lote.total_bytes || 0), procesados: Number(lote.procesados || 0), liberado: Number(lote.liberado || 0), terminado: lote.terminado, errores: lote.errores } : null
  };
}

/** Se ejecuta cada día (activador). También limpia de Gmail los correos ya copiados en la Bandeja. */
function revisarAlmacenamiento() {
  try { limpiarGmailDuplicado_(); } catch (e) { console.error('Limpieza de Gmail: ' + e); }
  const est = estadoAlmacenamiento_();
  const pct = est.usado / est.limite;
  const props = PropertiesService.getScriptProperties();
  const ultimoAviso = Number(props.getProperty('AVISO_ALMACEN_ENVIADO') || 0);
  const destinos = correosAprobadores_();
  if (pct >= UMBRAL_ARCHIVADO && !(est.lote && /pendiente|aprobado|en_curso/.test(est.lote.estado))) {
    const lote = prepararLoteArchivado_(est);
    if (lote && destinos.length) {
      enviarCorreo_(destinos.join(','), 'Almacenamiento al ' + Math.round(pct * 100) + ' % — archivado pendiente de su aprobación',
        plantillaCorreo_('Archivado de documentos antiguos',
          '<p>El almacenamiento de la plataforma está al <b>' + Math.round(pct * 100) + ' %</b>.</p>' +
          '<p>Se han seleccionado <b>' + lote.n + ' documentos</b> de más de un año (' + (lote.bytes / 1048576).toFixed(1) + ' MB). No incluye la Base Jurídica, los proyectos activos ni los marcados como «importante».</p>' +
          '<p>Si lo aprueba, cada documento se convertirá en un archivo de texto (.txt) que se podrá seguir leyendo en la plataforma, y el original irá a la papelera de Drive (se borra solo a los 30 días). Se pierden imágenes, sellos y formato.</p>' +
          '<p><a href="' + urlPlataforma_() + '?archivado=' + lote.id + '&firma=' + firmaSolicitud_(lote.id, 'archivado') + '" style="background:#1E8A4C;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Ver la lista y aprobar</a></p>' +
          '<p style="color:#5B6B7F;font-size:12px">También puede revisarlo en Administración → Almacenamiento.</p>'), false);
    }
  } else if (pct >= AVISO_ALMACEN && Date.now() - ultimoAviso > 14 * 86400000 && destinos.length) {
    enviarCorreo_(destinos.join(','), 'Almacenamiento de la plataforma al ' + Math.round(pct * 100) + ' %',
      plantillaCorreo_('Aviso de almacenamiento', '<p>El almacenamiento de la plataforma (15 GB gratuitos) está al <b>' + Math.round(pct * 100) + ' %</b>. Al llegar al 80 % le propondremos pasar a texto los documentos de más de un año que no sean importantes.</p><p>Puede marcar como «importante» los documentos que no deban tocarse nunca.</p>'), false);
    props.setProperty('AVISO_ALMACEN_ENVIADO', String(Date.now()));
  }
  return est;
}

/** Quita de Gmail los correos ya copiados en la Bandeja (con sus adjuntos) hace más de 30 días. */
function limpiarGmailDuplicado_() {
  const copiados = {};
  leerColumnas_('bandeja', ['gmail_id']).forEach(f => { if (f.gmail_id) copiados[f.gmail_id] = true; });
  const hilos = GmailApp.search('label:Plataforma-importado has:attachment older_than:30d', 0, 100);
  const aBorrar = hilos.filter(h => h.getMessages().every(m => {
    if (!copiados[m.getId()] && !RUIDO_CORREO.test(m.getFrom())) return false;
    return m.getAttachments({ includeInlineImages: false }).every(a => a.getSize() <= 25 * 1024 * 1024);
  }));
  for (let i = 0; i < aBorrar.length; i += 100) GmailApp.moveThreadsToTrash(aBorrar.slice(i, i + 100));
  return aBorrar.length;
}

function idsEnTexto_(texto) {
  const ids = [];
  String(texto || '').replace(/(?:[?&]id=|\/d\/)([A-Za-z0-9_-]{20,})/g, (m, id) => { ids.push(id); return m; });
  return ids;
}

/** Archivos que nunca se archivan: Base Jurídica, proyectos activos y documentos marcados «importante». */
function archivosProtegidos_() {
  const prot = {};
  const marcar = t => idsEnTexto_(t).forEach(id => { prot[id] = true; });
  const activos = {};
  leerColumnas_('proyectos', ['id', 'estado']).forEach(p => { if (ESTADOS_PROYECTO_CERRADO.indexOf(String(p.estado)) === -1) activos['PROY-' + p.id] = true; });
  leerColumnas_('documentos', ['subcomite', 'url_archivo', 'importante']).forEach(d => {
    const sc = String(d.subcomite || '');
    if (sc === 'BASE-JURIDICA' || d.importante === 'si' || activos[sc]) marcar(d.url_archivo);
  });
  leerColumnas_('bandeja', ['adjuntos', 'importante']).forEach(b => { if (b.importante === 'si') marcar(b.adjuntos); });
  return prot;
}

function prepararLoteArchivado_(est) {
  const protegidos = archivosProtegidos_();
  const limite = new Date(Date.now() - DIAS_ANTIGUEDAD_ARCHIVO * 86400000);
  const candidatos = [];
  const recorrer = carpeta => {
    const it = carpeta.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (TIPOS_CONVERTIBLES.indexOf(f.getMimeType()) === -1) continue;
      if (f.getDateCreated() > limite || protegidos[f.getId()]) continue;
      candidatos.push({ id: f.getId(), nombre: f.getName(), bytes: f.getSize(), fecha: f.getDateCreated().toISOString() });
    }
    const sub = carpeta.getFolders();
    while (sub.hasNext()) { const c = sub.next(); if (c.getName() !== 'archivado-texto') recorrer(c); }
  };
  recorrer(carpetaRaiz_());
  if (candidatos.length === 0) return null;
  candidatos.sort((a, b) => a.fecha.localeCompare(b.fecha));   // primero lo más antiguo
  const hayQueLiberar = Math.max(est.usado - OBJETIVO_TRAS_ARCHIVAR * est.limite, 0);
  const lista = []; let suma = 0;
  for (const c of candidatos) { if (suma >= hayQueLiberar && lista.length) break; lista.push(c); suma += c.bytes; if (lista.length >= 400) break; }
  const fila = conBloqueo_(() => insertar_('_archivado', { creado: ahoraIso_(), estado: 'pendiente', archivos: JSON.stringify(lista), total_bytes: suma, procesados: 0, liberado: 0 })[0]);
  return { id: fila.id, n: lista.length, bytes: suma };
}

function aprobarArchivado_(id, quien) {
  const r = conBloqueo_(() => actualizar_('_archivado', { estado: 'aprobado', aprobado_por: quien, aprobado_el: ahoraIso_() }, [['eq', 'id', id], ['eq', 'estado', 'pendiente']]));
  if (r.length === 0) throw new Error('Este archivado ya no está pendiente.');
  programarArchivado_(1);
  return true;
}

function programarArchivado_(minutos) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'procesarArchivado').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('procesarArchivado').timeBased().after(minutos * 60 * 1000).create();
}

function paginaArchivado_(par) {
  const id = String(par.archivado || '');
  const lote = leerTabla_('_archivado').find(l => String(l.id) === id);
  let cuerpo;
  if (!lote || firmaSolicitud_(id, 'archivado') !== String(par.firma || '')) cuerpo = '<p>Enlace no válido.</p>';
  else if (lote.estado !== 'pendiente') cuerpo = '<p>Este archivado ya fue tramitado (' + escaparHtmlServidor_(lote.estado) + ').</p>';
  else {
    const lista = JSON.parse(lote.archivos || '[]');
    cuerpo = '<p>Se convertirán a texto <b>' + lista.length + ' documentos</b> (' + (Number(lote.total_bytes) / 1048576).toFixed(1) + ' MB):</p><div style="max-height:320px;overflow:auto;border:1px solid #E3E8EF;border-radius:8px;padding:8px 12px;font-size:13px">' +
      lista.map(a => '<div style="padding:3px 0;border-bottom:1px solid #F0F2F6">' + escaparHtmlServidor_(a.nombre) + ' <span style="color:#5B6B7F">· ' + a.fecha.slice(0, 10) + ' · ' + (a.bytes / 1048576).toFixed(1) + ' MB</span></div>').join('') + '</div>' +
      '<p style="font-size:13px;color:#5B6B7F">Seguirán apareciendo en la plataforma como texto. Los originales van a la papelera de Drive y se borran solos a los 30 días.</p>' +
      '<button id="b" onclick="this.disabled=true;google.script.run.withSuccessHandler(function(m){document.getElementById(\'r\').innerHTML=m;document.getElementById(\'b\').style.display=\'none\'}).withFailureHandler(function(e){document.getElementById(\'r\').textContent=e.message;}).aprobarArchivadoDesdeEnlace(\'' + id + '\',\'' + escaparHtmlServidor_(par.firma) + '\')" style="background:#1E8A4C;color:#fff;border:0;padding:12px 20px;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer">Aprobar el archivado</button><div id="r" style="margin-top:16px;font-weight:600"></div>';
  }
  return HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;max-width:560px;margin:40px auto;padding:24px;border:1px solid #E3E8EF;border-radius:12px"><div style="font-size:12px;color:#5B6B7F">Comisión Nacional de la CPLP · Guinea Ecuatorial</div><h2 style="color:#0A2540;margin:6px 0 16px">Archivado de documentos antiguos</h2>' + cuerpo + '</div>')
    .setTitle('Archivado — CN-CPLP').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function aprobarArchivadoDesdeEnlace(id, firma) {
  if (firmaSolicitud_(String(id), 'archivado') !== String(firma)) throw new Error('Enlace no válido.');
  aprobarArchivado_(id, 'Coordinación (enlace del correo)');
  return '✅ Archivado aprobado. Empezará en un minuto y recibirá un resumen por correo al terminar.';
}

/** Activador: convierte por tandas (máx. ~4,5 min por ejecución) y se vuelve a programar si queda trabajo. */
function procesarArchivado() {
  const inicio = Date.now();
  const lote = leerTabla_('_archivado').find(l => l.estado === 'aprobado' || l.estado === 'en_curso');
  if (!lote) return;
  const lista = JSON.parse(lote.archivos || '[]');
  let procesados = Number(lote.procesados || 0), liberado = Number(lote.liberado || 0);
  const errores = lote.errores ? String(lote.errores).split('\n') : [];
  const protegidos = archivosProtegidos_();   // por si alguien lo ha marcado «importante» después
  while (procesados < lista.length && Date.now() - inicio < 270000) {
    const a = lista[procesados];
    try {
      if (!protegidos[a.id]) liberado += archivarUno_(a);
    } catch (e) { errores.push(a.nombre + ': ' + (e && e.message || e)); }
    procesados++;
    conBloqueo_(() => actualizar_('_archivado', { estado: 'en_curso', procesados: procesados, liberado: liberado, errores: errores.slice(-50).join('\n') }, [['eq', 'id', lote.id]]));
  }
  if (procesados < lista.length) { programarArchivado_(1); return; }
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'procesarArchivado').forEach(t => ScriptApp.deleteTrigger(t));
  conBloqueo_(() => actualizar_('_archivado', { estado: 'terminado', terminado: ahoraIso_() }, [['eq', 'id', lote.id]]));
  const destinos = correosAprobadores_();
  if (destinos.length) enviarCorreo_(destinos.join(','), 'Archivado terminado — ' + (liberado / 1048576).toFixed(1) + ' MB liberados',
    plantillaCorreo_('Archivado terminado', '<p>Se han pasado a texto <b>' + (lista.length - errores.length) + '</b> documentos y se han liberado <b>' + (liberado / 1048576).toFixed(1) + ' MB</b> (el espacio se recupera del todo cuando Drive vacía la papelera, a los 30 días).</p>' +
      (errores.length ? '<p>No se pudieron convertir ' + errores.length + ' documentos; se han dejado como estaban.</p>' : '')), false);
}

function llamadaDrive_(metodo, url, cuerpo) {
  const op = { method: metodo, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (cuerpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(cuerpo); }
  const r = UrlFetchApp.fetch(url, op);
  if (r.getResponseCode() >= 300) throw new Error('Drive ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  return r;
}

/** Convierte un documento a .txt, cambia los enlaces de la plataforma y manda el original a la papelera. */
function archivarUno_(a) {
  const original = DriveApp.getFileById(a.id);
  if (original.isTrashed()) return 0;
  const copia = JSON.parse(llamadaDrive_('post', 'https://www.googleapis.com/drive/v3/files/' + a.id + '/copy?ocrLanguage=es&fields=id',
    { name: 'tmp-' + a.nombre, mimeType: 'application/vnd.google-apps.document' }).getContentText());
  let texto;
  try { texto = llamadaDrive_('get', 'https://www.googleapis.com/drive/v3/files/' + copia.id + '/export?mimeType=text/plain').getContentText('UTF-8'); }
  finally { try { llamadaDrive_('delete', 'https://www.googleapis.com/drive/v3/files/' + copia.id); } catch (e) {} }
  if (!texto || texto.replace(/\s/g, '').length < 20) throw new Error('no se pudo extraer texto legible');
  const cabecera = 'DOCUMENTO ARCHIVADO EN VERSIÓN DE TEXTO — Plataforma CN-CPLP\n' +
    'Original: ' + a.nombre + '\nFecha del original: ' + a.fecha.slice(0, 10) + '\nConvertido el: ' + ahoraIso_().slice(0, 10) + '\n' +
    'Nota: se conservan las palabras; se han perdido imágenes, firmas, sellos y formato.\n' + new Array(60).join('=') + '\n\n';
  const nombreTxt = a.nombre.replace(/\.[^.]+$/, '') + '.txt';
  const txt = carpetaPara_('archivado-texto/' + a.fecha.slice(0, 4) + '/x').createFile(Utilities.newBlob(cabecera + texto, 'text/plain', nombreTxt));
  try { txt.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  const urlNueva = 'https://drive.google.com/file/d/' + txt.getId() + '/view';
  sustituirEnlacesArchivo_(a.id, urlNueva, nombreTxt);
  const bytes = original.getSize();
  original.setTrashed(true);
  return bytes;
}

function sustituirEnlacesArchivo_(idViejo, urlNueva, nombreTxt) {
  const re = new RegExp('https?://[^"\\s]*?(?:[?&]id=|/d/)' + idViejo.replace(/[-]/g, '\\-') + '[^"\\s]*', 'g');
  const tablas = { documentos: ['url_archivo', 'nombre_archivo'], mensajes: ['archivo_url', 'archivo_nombre'], muro: ['archivo_url', 'archivo_nombre'] };
  conBloqueo_(() => {
    Object.keys(tablas).forEach(t => {
      const [colUrl, colNombre] = tablas[t];
      leerTabla_(t).filter(f => String(f[colUrl] || '').indexOf(idViejo) !== -1).forEach(f => {
        const cambios = {}; cambios[colUrl] = String(f[colUrl]).replace(re, urlNueva);
        cambios[colNombre] = String(f[colNombre] || nombreTxt).replace(/\.[^.]+$/, '') + ' [texto archivado].txt';
        actualizar_(t, cambios, [['eq', 'id', f.id]]);
      });
    });
    leerTabla_('bandeja').filter(f => String(f.adjuntos || '').indexOf(idViejo) !== -1).forEach(f => {
      let lista = []; try { lista = JSON.parse(f.adjuntos); } catch (e) {}
      lista.forEach(x => { if (String(x.url).indexOf(idViejo) !== -1) { x.url = urlNueva; x.nombre = String(x.nombre).replace(/\.[^.]+$/, '') + ' [texto archivado].txt'; } });
      actualizar_('bandeja', { adjuntos: JSON.stringify(lista) }, [['eq', 'id', f.id]]);
    });
  });
}

/** Ejecutar UNA VEZ (con MANTENIMIENTO = si): activa la revisión diaria del almacenamiento. */
function instalarArchivado() {
  soloEditor_();
  hoja_('_archivado');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'revisarAlmacenamiento').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisarAlmacenamiento').timeBased().everyDays(1).atHour(3).create();
  const est = revisarAlmacenamiento();
  Logger.log('✅ REVISIÓN DIARIA DEL ALMACENAMIENTO ACTIVADA. Uso actual: ' + est.porcentaje + ' % (' + (est.usado / 1073741824).toFixed(2) + ' GB de ' + (est.limite / 1073741824).toFixed(0) + ' GB).');
}


// ============================================================================
//  AYUDA MEMORIA (Bandeja CPLP → carpeta de Documentos de cada subcomité)
// ============================================================================
function carpetaDocumentosDeGrupo_(g) {
  if (g === 'ML') return 'ENLACE';
  if (g === 'CS') return 'GENERAL';
  return g;
}

function htmlAyudaMemoria_(fila, grupos, plazo, a, sesion) {
  const e = escaparHtmlServidor_;
  const nombres = {};
  leerColumnas_('Subcomites', ['letra', 'nombre']).forEach(x => { if (!nombres[x.letra]) nombres[x.letra] = x.nombre; });
  const destino = grupos.map(g => g === 'CS' ? 'Coordinadores Sectoriales' : g === 'ML' ? 'Misión Permanente ante la CPLP (Lisboa)' : 'Subcomité ' + g + (nombres[g] ? ' — ' + nombres[g] : '')).join('; ');
  const parrafos = t => String(t || '').split(/\n\s*\n|\n/).map(x => x.trim()).filter(Boolean).map(x => '<p>' + e(x) + '</p>').join('');
  const lista = t => { const l = String(t || '').split('\n').map(x => x.replace(/^\s*[-•\d.)]+\s*/, '').trim()).filter(Boolean); return l.length ? '<ol>' + l.map(x => '<li>' + e(x) + '</li>').join('') + '</ol>' : '<p>—</p>'; };
  let anexos = []; try { anexos = JSON.parse(fila.adjuntos || '[]'); } catch (x) {}
  anexos = anexos.filter(x => !a.anexos || a.anexos.indexOf(x.url) !== -1);
  return '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:12pt;line-height:1.6;color:#000;margin:0}' +
    '.cab{text-align:center;border-bottom:1px solid #000;padding-bottom:8px;margin-bottom:14px}' +
    '.cab div{font-size:10pt}.cab h1{font-size:15pt;letter-spacing:2px;margin:8px 0 0}' +
    'table.datos{width:100%;border-collapse:collapse;margin:0 0 14px;font-size:11pt}table.datos td{border:1px solid #999;padding:4px 8px;vertical-align:top}table.datos td.k{width:30%;font-weight:bold}' +
    'h2{font-size:12.5pt;margin:16px 0 6px;text-align:justify;text-indent:0}' +
    'p{text-align:justify;text-indent:1.25cm;margin:0 0 8px}ol{margin:0 0 8px 1.2cm;padding:0}li{text-align:justify;margin-bottom:5px}' +
    '.pie{margin-top:22px;font-size:10pt;border-top:1px solid #999;padding-top:6px}</style></head><body>' +
    '<div class="cab"><div>REPÚBLICA DE GUINEA ECUATORIAL</div><div>Ministerio de Asuntos Exteriores, Cooperación Internacional y Diáspora</div><div>Oficina de la Lusofonía — Comisión Nacional de la CPLP</div><h1>AYUDA MEMORIA</h1></div>' +
    '<table class="datos"><tr><td class="k">Referencia</td><td>' + e(a.referencia || ('AM-' + new Date().getFullYear() + '-' + fila.id)) + '</td></tr>' +
    '<tr><td class="k">Asunto</td><td>' + e(fila.asunto) + '</td></tr>' +
    '<tr><td class="k">Origen</td><td>' + e(String(fila.remitente || '').replace(/<.*>/, '').trim() || fila.remitente) + (fila.fecha ? ' — recibido el ' + e(fechaCorta_(fila.fecha)) : '') + '</td></tr>' +
    '<tr><td class="k">Destinatarios</td><td>' + e(destino) + '</td></tr>' +
    '<tr><td class="k">Plazo de respuesta</td><td>' + (plazo ? '<b>' + e(fechaCorta_(plazo)) + '</b>' : 'Sin plazo fijado') + '</td></tr>' +
    '<tr><td class="k">Elaborada por</td><td>' + e(sesion.nombre_completo || sesion.codigo_acceso) + ' — ' + e(fechaCorta_(new Date().toISOString())) + '</td></tr></table>' +
    '<h2>1. Antecedentes y resumen del asunto</h2>' + parrafos(a.antecedentes) +
    '<h2>2. Lo que se solicita</h2>' + lista(a.solicitado) +
    '<h2>3. Recomendaciones: lo que debe hacer el Punto Focal</h2>' + lista(a.recomendaciones) +
    (String(a.observaciones || '').trim() ? '<h2>4. Observaciones de la Coordinación</h2>' + parrafos(a.observaciones) : '') +
    '<h2>' + (String(a.observaciones || '').trim() ? '5' : '4') + '. Anexos del expediente</h2>' +
    (anexos.length ? '<ol>' + anexos.map(x => '<li>' + e(x.nombre) + '</li>').join('') + '</ol><p style="text-indent:0">Los anexos se encuentran en la carpeta de Documentos del subcomité y en la Bandeja CPLP de la plataforma.</p>' : '<p>Sin anexos.</p>') +
    '<div class="pie">Plataforma de la Comisión Nacional de la CPLP · tinyurl.com/CNCPLP-GE</div></body></html>';
}

function generarAyudaMemoria_(fila, grupos, plazo, ayuda, sesion) {
  const html = htmlAyudaMemoria_(fila, grupos, plazo, ayuda, sesion);
  const nombre = 'Ayuda Memoria — ' + String(fila.asunto || 'asunto').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 90) + '.pdf';
  const blob = HtmlService.createHtmlOutput(html).getAs('application/pdf').setName(nombre);
  const archivo = crearArchivoPublico_('ayudas-memoria/' + fila.id + '/' + nombre, blob);
  const url = urlPublicaDrive_(archivo);
  let anexos = []; try { anexos = JSON.parse(fila.adjuntos || '[]'); } catch (x) {}
  anexos = anexos.filter(x => !ayuda.anexos || ayuda.anexos.indexOf(x.url) !== -1);
  const quien = (sesion.nombre_completo || sesion.codigo_acceso) + ' (Coordinación)';
  const ref = ayuda.referencia || ('AM-' + new Date().getFullYear() + '-' + fila.id);
  const carpetas = grupos.map(carpetaDocumentosDeGrupo_).filter((x, i, l) => x && l.indexOf(x) === i);
  conBloqueo_(() => {
    carpetas.forEach(cp => {
      insertar_('documentos', { nombre_archivo: nombre, subcomite: cp, subido_por: quien, version: 'v1', confidencialidad: 'interno', url_archivo: url,
        tipo_documento: 'Ayuda memoria', referencia: ref, asunto: fila.asunto, origen: String(fila.remitente || '').replace(/<.*>/, '').trim(), fecha_documento: new Date().toISOString().slice(0, 10), plazo: plazo || '' });
      anexos.forEach(x => insertar_('documentos', { nombre_archivo: 'Anexo — ' + x.nombre, subcomite: cp, subido_por: quien, version: 'v1', confidencialidad: 'interno', url_archivo: x.url,
        tipo_documento: 'Anexo de expediente', referencia: ref, asunto: fila.asunto, origen: String(fila.remitente || '').replace(/<.*>/, '').trim(), fecha_documento: String(fila.fecha || '').slice(0, 10) }));
    });
  });
  return { url: url, blob: blob, nombre: nombre };
}

// ============================================================================
//  NOTICIAS INTERNACIONALES DE LA CPLP Y ACTUALIZACIÓN AUTOMÁTICA DE LOS PAÍSES
//  (Google Noticias, sin coste; se revisa cada 6 horas)
// ============================================================================
const RUIDO_CORREO = /(calendar-notification|mailer-daemon|no-?reply@(accounts\.)?google\.com|noreply-apps-scripts|no-reply@accounts\.google|account-security-noreply@accountprotection\.microsoft|msonlineservicesteam|@communication\.microsoft\.com|no-?reply@youtube|googlecommunityteam|workspace-noreply@google)/i;
const PAISES_NOTICIAS = {
  AO: { n: 'Angola', hl: 'pt-PT', gl: 'AO' }, BR: { n: 'Brasil', hl: 'pt-BR', gl: 'BR' }, CV: { n: 'Cabo Verde', hl: 'pt-PT', gl: 'PT' },
  GW: { n: 'Guiné-Bissau', hl: 'pt-PT', gl: 'PT' }, GQ: { n: 'Guinea Ecuatorial', hl: 'es', gl: 'ES' }, MZ: { n: 'Moçambique', hl: 'pt-PT', gl: 'MZ' },
  PT: { n: 'Portugal', hl: 'pt-PT', gl: 'PT' }, ST: { n: 'São Tomé e Príncipe', hl: 'pt-PT', gl: 'PT' }, TL: { n: 'Timor-Leste', hl: 'pt-PT', gl: 'PT' }
};
const CLAVES_ALTA = /(cimeira|cumbre|c[úu]pula|secret[áa]ri[oa][ -]executiv|secretario ejecutivo|conselho de ministros|consejo de ministros|reuni[ãa]o ministerial|reuni[óo]n ministerial|presid[êe]ncia|presidencia|guin[ée] equatorial|guinea ecuatorial|mobilidade|movilidad|ades[ãa]o|observador|estatuto|declara[çc][ãa]o|declaraci[óo]n|resolu[çc]|fundo especial|fondo especial|plano estrat[ée]gico|dia da l[íi]ngua|golpe|transi[çc][ãa]o|transici[óo]n|elei[çc][õo]es|elecciones|miss[ãa]o de observa|acordo|acuerdo|coopera[çc][ãa]o|cooperaci[óo]n)/ig;
const CLAVES_GOBIERNO = /(nomeia|nomeou|nombra|exonera|empossa|nomead[oa]|empossad[oa]|toma(u)? posse|tomada de posse|exonerad[oa]|demiss[ãa]o|demitid[oa]|remodela[çc][ãa]o|novo governo|nova ministra|novo ministro|primeir[oa][- ]ministr[oa]|destitu[íi]d[oa]|ren[úu]ncia|nombrad[oa]|cesad[oa]|nuevo gobierno|toma de posesi[óo]n|destituid[oa]|dimite|dimisi[óo]n|remodelaci[óo]n|nuev[oa] ministr[oa])/i;

const TOKENS_PAIS = {
  AO: /angol|luanda|louren[çc]o/i, BR: /brasil|lula|planalto|alckmin/i, CV: /cabo verde|cabo-verd|caboverd|praia/i, GW: /guin[ée]-?bissau|guineense|bissau/i,
  GQ: /guinea ecuatorial|ecuatoguinean|malabo|obiang|osa nsue/i, MZ: /mo[çc]ambi|maputo|chapo/i, PT: /portug|montenegro|lisboa|s\u00e3o bento|bel[ée]m/i,
  ST: /s[ãa]o tom|santomens|s[ãa]o-tomens|santo tom[ée]/i, TL: /timor|xanana|ramos-horta|d[íi]li/i
};
const NIVEL_GOBIERNO = /(ministr|governo|gobierno|gabinete|primeir[oa][- ]ministr|primer ministro|secret[áa]ri[oa] de estado|secretario de estado|vice-?presidente|vicepresidente|presidente da rep[úu]blica|presidente de la rep[úu]blica|chefe de estado|executivo)/i;
/** Solo se considera posible cambio de Gobierno si el titular habla del país, del nivel ministerial y de un nombramiento, cese o nuevo Gobierno. */
function esCambioGobierno_(titulo, cod) {
  const t = String(titulo || '');
  if (!TOKENS_PAIS[cod] || !TOKENS_PAIS[cod].test(t)) return false;
  if (!NIVEL_GOBIERNO.test(t) || !CLAVES_GOBIERNO.test(t)) return false;
  return !/(israel|netanyahu|eisenkot|espanha|espa[ñn]a|macau|eua|trump|fran[çc]a|alemanha|reitor|universidade|instituto de|servi[çc]os de|embaixad|embajad)/i.test(t);
}

function leerRss_(consulta, hl, gl) {
  const ceid = gl + ':' + (hl.indexOf('-') !== -1 ? hl.split('-')[0] : hl);
  const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(consulta) + '&hl=' + hl + '&gl=' + gl + '&ceid=' + ceid;
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() !== 200) return [];
    return analizarRss_(r.getContentText());
  } catch (e) { console.error('RSS ' + consulta + ': ' + e); return []; }
}
function analizarRss_(xml) {
  const doc = XmlService.parse(xml);
  const canal = doc.getRootElement().getChild('channel'); if (!canal) return [];
  return canal.getChildren('item').map(it => {
    const fuenteEl = it.getChild('source');
    let titulo = it.getChildText('title') || '';
    const fuente = fuenteEl ? fuenteEl.getText() : '';
    if (fuente && titulo.slice(-(fuente.length + 3)) === ' - ' + fuente) titulo = titulo.slice(0, -(fuente.length + 3));
    const desc = String(it.getChildText('description') || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const f = new Date(it.getChildText('pubDate') || '');
    return { titulo: titulo.trim(), enlace: it.getChildText('link') || '', fuente: fuente, fecha: isNaN(f) ? '' : f.toISOString(), resumen: desc.slice(0, 400) };
  }).filter(n => n.titulo && n.enlace);
}
function puntuarNoticia_(n) {
  const t = (n.titulo + ' ' + n.resumen).toLowerCase();
  let p = /cplp|comunidade dos pa[íi]ses de l[íi]ngua portuguesa|comunidad de pa[íi]ses de lengua portuguesa/.test(n.titulo.toLowerCase()) ? 3 : 0;
  const claves = (t.match(CLAVES_ALTA) || []).map(x => x.toLowerCase()).filter((x, i, l) => l.indexOf(x) === i);
  p += Math.min(claves.length, 3) * 2;
  if (/guin[ée] equatorial|guinea ecuatorial|equatorial guinea/.test(t)) p += 4;
  const dias = n.fecha ? (Date.now() - new Date(n.fecha).getTime()) / 864e5 : 30;
  if (dias < 3) p += 1;
  return p;
}
function normalizarTitulo_(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90); }

/** Revisa Google Noticias: noticias de la CPLP y cambios de gobierno en los Estados miembros. Se ejecuta cada 6 horas. */
function actualizarNoticias() {
  const props = PropertiesService.getScriptProperties();
  const ultima = Number(props.getProperty('NOTICIAS_ULTIMA') || 0);
  if (!MANTENIMIENTO_ABIERTO && Date.now() - ultima < 20 * 60 * 1000) return { omitido: true };
  props.setProperty('NOTICIAS_ULTIMA', String(Date.now()));
  hoja_('noticias');
  // Limpieza de avisos de Gobierno que no cumplen el filtro (p. ej. noticias de otros países)
  const ruido = leerColumnas_('noticias', ['id', 'titulo', 'tema', 'categoria']).filter(f => f.categoria === 'gobierno' && !esCambioGobierno_(f.titulo, f.tema)).map(f => f.id);
  if (ruido.length) conBloqueo_(() => borrar_('noticias', [['in', 'id', ruido]]));
  const existentes = {}; leerColumnas_('noticias', ['id', 'clave']).forEach(f => { existentes[f.clave] = f.id; });
  const nuevas = [];
  const guardar = (n, tema, categoria) => {
    const clave = normalizarTitulo_(n.titulo);
    if (!clave || existentes[clave]) return false;
    const p = categoria === 'gobierno' ? 6 + puntuarNoticia_(n) : puntuarNoticia_(n);
    const fila = { clave: clave, titulo: n.titulo, enlace: n.enlace, fuente: n.fuente, fecha: n.fecha, resumen: n.resumen, tema: tema, categoria: categoria, puntuacion: p,
      relevancia: p >= 7 ? 'alta' : p >= 4 ? 'media' : 'baja', revisada: '' };
    existentes[clave] = true; nuevas.push(fila); return true;
  };
  // 1) Noticias internacionales sobre la CPLP (portugués y español)
  leerRss_('CPLP OR "Comunidade dos Países de Língua Portuguesa" when:30d', 'pt-PT', 'PT').forEach(n => guardar(n, 'CPLP', 'cplp'));
  leerRss_('CPLP when:30d', 'pt-BR', 'BR').forEach(n => guardar(n, 'CPLP', 'cplp'));
  leerRss_('CPLP OR "Comunidad de Países de Lengua Portuguesa" when:30d', 'es', 'ES').forEach(n => guardar(n, 'CPLP', 'cplp'));
  // 2) Cada país: cambios en el Gobierno y actualidad
  const filasPaises = leerTabla_('paises');
  const alertasNuevas = [];
  Object.keys(PAISES_NOTICIAS).forEach(cod => {
    const c = PAISES_NOTICIAS[cod];
    const consultaGob = c.hl === 'es'
      ? '"' + c.n + '" (ministro OR ministra OR gobierno) (nombrado OR nombrada OR cesado OR "nuevo gobierno" OR "toma de posesión" OR remodelación OR decreto) when:21d'
      : '"' + c.n + '" (ministro OR ministra OR governo) (nomeado OR nomeada OR exonerado OR exonerada OR "toma posse" OR "tomou posse" OR remodelação OR "novo governo") when:21d';
    leerRss_(consultaGob, c.hl, c.gl).filter(n => esCambioGobierno_(n.titulo, cod)).slice(0, 8).forEach(n => { if (guardar(n, cod, 'gobierno')) alertasNuevas.push({ cod: cod, n: n }); });
    const actualidad = leerRss_('"' + c.n + '" when:14d', c.hl, c.gl).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 8);
    const fila = filasPaises.find(f => f.codigo === cod);
    if (fila && actualidad.length) {
      let d = {}; try { d = JSON.parse(fila.datos || '{}'); } catch (e) {}
      d.actualidad = actualidad.map(n => ({ t: n.titulo, u: n.enlace, f: n.fuente, d: n.fecha }));
      d.actualidad_fecha = new Date().toISOString();
      conBloqueo_(() => actualizar_('paises', { datos: JSON.stringify(d) }, [['eq', 'id', fila.id]]));
    }
  });
  if (nuevas.length) conBloqueo_(() => nuevas.forEach(f => insertar_('noticias', f)));
  // 3) Aviso a la Coordinación cuando hay posibles cambios de Gobierno o noticias de relevancia alta
  const altas = nuevas.filter(f => f.categoria === 'cplp' && f.relevancia === 'alta');
  if (alertasNuevas.length || altas.length) {
    const coord = leerTabla_(TABLA_PERSONAS).filter(p => p.correo && esCoordinacion_(p.codigo_acceso)).map(p => p.correo);
    if (coord.length) {
      const nombre = cod => { const f = filasPaises.find(x => x.codigo === cod); return f ? f.nombre : cod; };
      enviarCorreo_(coord.join(','), 'CN-CPLP: ' + (alertasNuevas.length ? alertasNuevas.length + ' posible(s) cambio(s) de Gobierno' : '') + (alertasNuevas.length && altas.length ? ' y ' : '') + (altas.length ? altas.length + ' noticia(s) relevante(s) de la CPLP' : ''),
        plantillaCorreo_('Novedades detectadas automáticamente',
          (alertasNuevas.length ? '<p><b>Posibles cambios en los Gobiernos de los Estados miembros</b> (revise y actualice la ficha del país en la plataforma):</p><ul>' + alertasNuevas.map(a => '<li><b>' + escaparHtmlServidor_(nombre(a.cod)) + ':</b> <a href="' + a.n.enlace + '">' + escaparHtmlServidor_(a.n.titulo) + '</a> <i>(' + escaparHtmlServidor_(a.n.fuente) + ')</i></li>').join('') + '</ul>' : '') +
          (altas.length ? '<p><b>Noticias de relevancia alta sobre la CPLP</b> (puede pasarlas a la Bandeja para preparar una Ayuda Memoria):</p><ul>' + altas.map(n => '<li><a href="' + n.enlace + '">' + escaparHtmlServidor_(n.titulo) + '</a> <i>(' + escaparHtmlServidor_(n.fuente) + ')</i></li>').join('') + '</ul>' : '')));
    }
  }
  // Limpieza: se guardan las noticias de los últimos 120 días
  const limite = new Date(Date.now() - 120 * 864e5).toISOString();
  const viejas = leerColumnas_('noticias', ['id', 'fecha', 'created_at']).filter(f => (f.fecha || f.created_at) < limite).map(f => f.id);
  if (viejas.length) conBloqueo_(() => borrar_('noticias', [['in', 'id', viejas]]));
  return { nuevas: nuevas.length, gobierno: alertasNuevas.length };
}

function noticiaABandeja_(id, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la Coordinación');
  const n = leerTabla_('noticias').find(f => String(f.id) === String(id));
  if (!n) throw new Error('Noticia no encontrada');
  const ya = leerColumnas_('bandeja', ['id', 'gmail_id']).find(f => f.gmail_id === 'noticia-' + n.id);
  if (ya) return { id: ya.id };
  const fila = conBloqueo_(() => insertar_('bandeja', {
    gmail_id: 'noticia-' + n.id, fecha: n.fecha || new Date().toISOString(), remitente: (n.fuente || 'Prensa internacional') + ' (noticia)', origen: 'noticia', enlace: n.enlace,
    asunto: n.titulo, cuerpo: (n.resumen ? n.resumen + '\n\n' : '') + 'Fuente: ' + (n.fuente || '') + (n.fecha ? ' · ' + fechaCorta_(n.fecha) : '') + '\nNoticia completa: ' + n.enlace,
    adjuntos: '[]', estado: 'sin_repartir'
  }))[0];
  conBloqueo_(() => actualizar_('noticias', { revisada: 'bandeja' }, [['eq', 'id', n.id]]));
  return { id: fila.id };
}
function revisarAlertasPais_(codigo, sesion) {
  if (!esCoordinacion_(sesion.codigo_acceso)) throw new Error('Solo la Coordinación');
  const ids = leerColumnas_('noticias', ['id', 'tema', 'categoria', 'revisada']).filter(f => f.tema === codigo && f.categoria === 'gobierno' && !f.revisada).map(f => f.id);
  if (ids.length) conBloqueo_(() => actualizar_('noticias', { revisada: 'si' }, [['in', 'id', ids]]));
  return { revisadas: ids.length };
}
function instalarNoticias() {
  soloEditor_();
  hoja_('noticias');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'actualizarNoticias').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('actualizarNoticias').timeBased().everyHours(6).create();
  const r = actualizarNoticias();
  Logger.log('✅ NOTICIAS ACTIVADAS (cada 6 horas). Nuevas: ' + r.nuevas + ' · posibles cambios de Gobierno: ' + r.gobierno);
}

/** Limpia el HTML de un correo para mostrarlo con seguridad (sin scripts ni formularios). */
function sanearHtmlCorreo_(html) {
  let h = String(html || '');
  h = h.replace(/<(script|iframe|object|embed|form|noscript)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<\/?(script|iframe|object|embed|form|meta|link|base|noscript)\b[^>]*>/gi, '');
  h = h.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return h.length > 45000 ? '' : h;
}
/** En los correos reenviados (p. ej. desde la cuenta de Hotmail) busca quién lo envió originalmente. */
function remitenteOriginal_(texto) {
  const l = String(texto || '').replace(/\r/g, '').split('\n').slice(0, 80);
  const i = l.findIndex(x => /(forwarded message|mensagem encaminhada|mensaje reenviado|mensaje original|original message|^\s*_{5,})/i.test(x));
  const desde = l.slice(i >= 0 ? i : 0).find(x => /^\s*\*?(de|from)\s*:\s*\*?/i.test(x));
  return desde ? desde.replace(/^\s*\*?(de|from)\s*:\s*\*?/i, '').replace(/[*\[\]]/g, '').trim().slice(0, 200) : '';
}
