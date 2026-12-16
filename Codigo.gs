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
  'documentos': ['id', 'created_at', 'nombre_archivo', 'subcomite', 'subido_por', 'version', 'confidencialidad', 'url_archivo', 'importante', 'tipo_documento', 'referencia', 'asunto', 'origen', 'destinatario', 'fecha_documento', 'idioma', 'palabras_clave', 'descripcion', 'plazo', 'estado_doc', 'metadatos'],
  'metadatos_def': ['id', 'created_at', 'nombre', 'tipo', 'opciones', 'orden', 'creado_por'],
  'mensajes': ['id', 'created_at', 'grupo', 'remitente_nombre', 'remitente_rol', 'remitente_codigo', 'contenido', 'archivo_nombre', 'archivo_url'],
  'reuniones': ['id', 'created_at', 'titulo', 'fecha', 'hora', 'hora_fin', 'subcomite', 'descripcion', 'videollamada', 'invitar', 'meet_link', 'evento_id'],
  'muro': ['id', 'created_at', 'autor_codigo', 'autor_nombre', 'autor_rol', 'autor_subcomite', 'autor_foto_url', 'texto', 'archivo_nombre', 'archivo_url'],
  'muro_comentarios': ['id', 'created_at', 'post_id', 'autor_codigo', 'autor_nombre', 'texto'],
  'muro_likes': ['id', 'created_at', 'post_id', 'autor_codigo'],
  '_archivos': ['ruta', 'file_id', 'url', 'url_antigua', 'created_at'],
  'proyectos': ['id', 'created_at', 'updated_at', 'titulo', 'tipo', 'tipologia', 'subcomite', 'estado', 'equipo', 'creado_por', 'creado_por_nombre', 'puntuacion', 'datos'],
  'bandeja': ['id', 'created_at', 'gmail_id', 'fecha', 'remitente', 'asunto', 'cuerpo', 'adjuntos', 'estado', 'asignado_a', 'plazo', 'notas', 'repartido_por', 'repartido_el', 'importante', 'ayuda_memoria', 'ayuda_url'],
  'paises': ['id', 'codigo', 'orden', 'nombre', 'nombre_pt', 'bandera', 'capital', 'datos', 'actualizado'],
  '_sesiones': ['token', 'codigo', 'correo', 'creado', 'expira'],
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
  if ((p.tabla === 'Subcomites' || p.tabla === 'paises' || p.tabla === 'metadatos_def') && p.op !== 'select' && !esCoordinacion_(yo)) throw new Error('Solo la coordinación puede modificar esto');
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

/** Lo que cada persona puede ver de las tablas con acceso restringido. */
function filtrarVisibles_(tabla, filas, sesion) {
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  if (tabla === 'mensajes') { const ok = gruposChatPermitidos_(sesion); return filas.filter(f => ok[String(f.grupo || '')]); }
  if (tabla === 'grupos_chat') return filas.filter(g => String(g.miembros || '').toUpperCase().split(',').indexOf(yo) !== -1);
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
  if (sesion && /^(bandeja|proyectos|mensajes|grupos_chat)$/.test(p.tabla)) filas = filtrarVisibles_(p.tabla, filas, sesion);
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
      if (/calendar-notification|mailer-daemon|no-reply@accounts\.google|noreply-apps-scripts/i.test(de)) return;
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
        cuerpo: (m.getPlainBody() || '').substring(0, 30000), adjuntos: JSON.stringify(adjuntos), estado: 'sin_repartir'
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
// Los textos que la coordinación ya haya editado (política, historia...) se conservan.
function ampliarDatosPais_(codigo, datos) {
  const a = PAISES_AMPLIACION[codigo]; if (!a) return datos;
  const d = Object.assign({}, datos);
  const ficha = Object.assign({}, d.ficha || {});
  Object.keys(a.ficha || {}).forEach(k => { if (!ficha[k]) ficha[k] = a.ficha[k]; });
  d.ficha = ficha;
  ['geografia', 'relaciones', 'instituciones', 'gobierno', 'bbox', 'fuentes'].forEach(k => { d[k] = a[k]; });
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

const PAISES_AMPLIACION = {"AO": {"bbox": [11.6, -18.1, 24.1, -4.3], "ficha": {"Capital": "Luanda", "Organización territorial": "21 provincias (reforma de 2024)", "Fiesta nacional": "11 de noviembre (Día de la Independencia)", "Huso horario": "UTC+1", "Prefijo telefónico": "+244", "Dominio de internet": ".ao", "Organizaciones": "ONU, UA, SADC, CEEAC, OPEP (hasta 2024), CPLP, ZOPACAS"}, "geografia": "País del África austral occidental con 1 650 km de costa atlántica. Limita con la República del Congo y la RD del Congo al norte (incluido el enclave de Cabinda, separado del resto del territorio), Zambia al este y Namibia al sur. Combina una franja costera árida, una gran meseta central de 1 000 a 1 800 m de altitud y ríos de primer orden como el Kwanza, el Cunene y el Zambeze en su cabecera. Clima tropical con estación de lluvias de octubre a abril; el desierto de Namibe ocupa el suroeste.", "relaciones": "Socio cercano de Guinea Ecuatorial dentro de la CPLP y en el Golfo de Guinea: ambos son productores de petróleo, comparten espacio en la CEEAC y la Comisión del Golfo de Guinea, y cooperan en seguridad marítima y en el sector de hidrocarburos. Angola apoyó la adhesión de Guinea Ecuatorial a la CPLP en 2014 y la actual Secretaria Ejecutiva de la Comunidad es angoleña, lo que la convierte en un interlocutor clave en Lisboa.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 220 diputados. Presidente: Adão de Almeida (desde noviembre de 2025)."], ["Tribunal Constitucional", "Garante de la Constitución de 2010 y juez de los procesos electorales."], ["Tribunal Supremo", "Máxima instancia de la jurisdicción común."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco Nacional de Angola (BNA)", "Banco central; emite el kwanza."], ["Comisión Nacional Electoral (CNE)", "Organiza las elecciones generales (próximas: 2027)."], ["Consejo de la República", "Órgano consultivo del Presidente."], ["Sonangol", "Empresa nacional de hidrocarburos."], ["Agencia Nacional de Petróleo, Gas y Biocombustibles (ANPG)", "Regulador y concesionario del sector petrolero."]], "fuentes": "Decretos presidenciales publicados en el Diário da República (lex.ao), Presidencia de la República de Angola, CIA World Leaders (mayo de 2026), prensa (Ver Angola, ANGOP).", "gobierno": {"nota": "Gobierno de João Lourenço — composición a abril de 2026 (últimos cambios: Casa Civil y Administración del Territorio en nov. 2025; Educación en feb. 2026; Casa Militar y Defensa en abr. 2026).", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "João Manuel Gonçalves Lourenço"], ["Vicepresidenta de la República", "Esperança Maria Eduardo Francisco da Costa"], ["Ministro de Estado para la Coordinación Económica", "José de Lima Massano"], ["Ministro de Estado y Jefe de la Casa Civil del Presidente", "Dionísio Manuel da Fonseca"], ["Ministra de Estado para el Área Social", "Maria do Rosário Teixeira de Alva Sequeira Bragança"], ["Ministro de Estado y Jefe de la Casa Militar del Presidente", "João Ernesto dos Santos «Liberdade»"], ["Ministro de Defensa Nacional, Antiguos Combatientes y Veteranos de la Patria", "Lúcio Gonçalves Amaral"], ["Ministro del Interior", "Manuel Gomes da Conceição Homem"], ["Ministro de Relaciones Exteriores", "Téte António"], ["Ministro de la Administración del Territorio", "Daniel Félix Neto"], ["Ministro de Justicia y Derechos Humanos", "Marcy Cláudio Lopes"], ["Ministra de Finanzas", "Vera Esperança dos Santos Daves de Sousa"], ["Ministro de Economía y Planificación", "Victor Hugo Guilherme"], ["Ministra de Administración Pública, Trabajo y Seguridad Social", "Teresa Rodrigues Dias"], ["Ministro de Agricultura y Bosques", "Isaac Francisco Maria dos Anjos"], ["Ministra de Pesca y Recursos Marinos", "Carmen do Sacramento Neto"], ["Ministro de Industria y Comercio", "Rui Miguêns de Oliveira"], ["Ministro de Recursos Minerales, Petróleo y Gas", "Diamantino Pedro Azevedo"], ["Ministro de Energía y Aguas", "João Baptista Borges"], ["Ministro de Transportes", "Ricardo Daniel Sandão Queirós Viegas de Abreu"], ["Ministro de Obras Públicas, Urbanismo y Vivienda", "Carlos Alberto Gregório dos Santos"], ["Ministro de Telecomunicaciones, Tecnologías de la Información y Comunicación Social", "Mário Augusto da Silva Oliveira"], ["Ministro de Enseñanza Superior, Ciencia, Tecnología e Innovación", "Albano Vicente Lopes Ferreira"], ["Ministra de Educación", "Erika Linete Batalha de Carvalho Aires"], ["Ministra de Salud", "Sílvia Paula Valentim Lutucuta"], ["Ministra de Acción Social, Familia y Promoción de la Mujer", "Ana Paula da Silva do Sacramento Neto"], ["Ministra de Ambiente", "Ana Paula Chantre Luna de Carvalho Pereira"], ["Ministro de Cultura", "Filipe Silvino de Pina Zau"], ["Ministro de Turismo", "Márcio de Jesus Lopes Daniel"], ["Ministro de Juventud y Deportes", "Rui Luís Falcão Pinto de Andrade"]]}}, "BR": {"bbox": [-74.0, -33.8, -34.7, 5.3], "ficha": {"Capital": "Brasilia", "Organización territorial": "26 estados y el Distrito Federal", "Fiesta nacional": "7 de septiembre (Día de la Independencia)", "Husos horarios": "UTC−2 a UTC−5 (Brasilia: UTC−3)", "Prefijo telefónico": "+55", "Dominio de internet": ".br", "Organizaciones": "ONU, G20, BRICS, Mercosur, OEA, CPLP, ZOPACAS"}, "geografia": "Quinto país más extenso del mundo: ocupa casi la mitad de América del Sur y limita con todos los países sudamericanos salvo Chile y Ecuador. Alberga la mayor parte de la selva amazónica y de la cuenca del Amazonas, además del Pantanal, el Cerrado y la Mata Atlántica. Tiene 7 400 km de costa atlántica y una gran diversidad climática, de ecuatorial a subtropical.", "relaciones": "Brasil es el país más poblado de la CPLP y un socio con creciente presencia en África. Comparte con Guinea Ecuatorial la orilla atlántica sur y la pertenencia a la ZOPACAS. La cooperación bilateral abarca formación, agricultura, salud y el sector energético; la Agência Brasileira de Cooperação (ABC) es la puerta de entrada para proyectos técnicos. Brasil aspira a la presidencia de turno de la CPLP para 2027-2029.", "instituciones": [["Congreso Nacional", "Parlamento bicameral: Cámara de los Diputados (513 escaños; presidente Hugo Motta desde febrero de 2025) y Senado Federal (81 escaños; presidente Davi Alcolumbre desde febrero de 2025)."], ["Supremo Tribunal Federal (STF)", "Corte constitucional y suprema, de 11 magistrados."], ["Tribunal Superior Electoral (TSE)", "Organiza y supervisa las elecciones."], ["Banco Central do Brasil", "Banco central autónomo. Presidente: Gabriel Galípolo (desde enero de 2025)."], ["Ministério das Relações Exteriores (Itamaraty)", "Diplomacia brasileña."], ["Agência Brasileira de Cooperação (ABC)", "Coordina la cooperación técnica Sur-Sur, incluida la dirigida a los PALOP."], ["Petrobras", "Empresa estatal de petróleo."], ["BNDES", "Banco Nacional de Desarrollo Económico y Social."]], "fuentes": "Planalto y portales ministeriales (gov.br), CIA World Leaders (mayo de 2026), prensa. El nuevo mandato de Lula comienza el 1 de enero de 2027 y puede traer cambios de gabinete.", "gobierno": {"nota": "Gobierno de Lula da Silva — composición a mayo de 2026, tras la salida de los ministros que se presentaron a las elecciones de octubre. Puede cambiar con el nuevo mandato que empieza el 1 de enero de 2027.", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "Luiz Inácio Lula da Silva"], ["Vicepresidente de la República", "Geraldo Alckmin"], ["Ministra Jefa de la Casa Civil", "Miriam Belchior"], ["Ministro Secretario General de la Presidencia", "Guilherme Boulos"], ["Ministro del Gabinete de Seguridad Institucional", "Marcos Antonio Amaro dos Santos"], ["Ministro de Relaciones Exteriores", "Mauro Vieira"], ["Ministro de Hacienda", "Dario Durigan"], ["Ministro de Planificación y Presupuesto", "Bruno Moretti"], ["Ministra de Gestión e Innovación en los Servicios Públicos", "Esther Dweck"], ["Ministro de Defensa", "José Múcio Monteiro"], ["Ministro de Justicia y Seguridad Pública", "Wellington César Lima e Silva"], ["Ministro de Desarrollo, Industria, Comercio y Servicios", "Márcio Elias Rosa"], ["Ministro de Agricultura y Ganadería", "André de Paula"], ["Ministra de Desarrollo Agrario y Agricultura Familiar", "Fernanda Machiaveli"], ["Ministro de Minas y Energía", "Alexandre Silveira"], ["Ministro de Medio Ambiente y Cambio Climático", "João Paulo Capobianco"], ["Ministro de Educación", "Leonardo Barchini"], ["Ministro de Salud", "Alexandre Padilha"], ["Ministra de Ciencia, Tecnología e Innovación", "Luciana Santos"], ["Ministro de Desarrollo y Asistencia Social, Familia y Combate al Hambre", "Wellington Dias"], ["Ministro de Trabajo y Empleo", "Luiz Marinho"], ["Ministro de Previsión Social", "Wolney Queiroz"], ["Ministro de Integración y Desarrollo Regional", "Waldez Góes"], ["Ministro de las Ciudades", "Vladimir Lima"], ["Ministro de Transportes", "George Santoro"], ["Ministro de Puertos y Aeropuertos", "Tomé Barros Monteiro da Franca"], ["Ministro de Comunicaciones", "Frederico Siqueira"], ["Ministra de Cultura", "Margareth Menezes"], ["Ministro de Turismo", "Gustavo Feliciano"], ["Ministro del Deporte", "Paulo Henrique Cordeiro Perna"], ["Ministra de Derechos Humanos y Ciudadanía", "Janine Mello dos Santos"], ["Ministra de Igualdad Racial", "Raquel Barros"], ["Ministra de las Mujeres", "Márcia Lopes"], ["Ministro de los Pueblos Indígenas", "Eloy Terena"], ["Ministro de la Contraloría General de la Unión", "Vinícius Marques de Carvalho"], ["Abogado General de la Unión", "Jorge Messias"]]}}, "CV": {"bbox": [-25.5, 14.7, -22.5, 17.3], "ficha": {"Capital": "Praia (isla de Santiago)", "Organización territorial": "22 municipios en 10 islas (9 habitadas)", "Fiesta nacional": "5 de julio (Día de la Independencia)", "Huso horario": "UTC−1", "Prefijo telefónico": "+238", "Dominio de internet": ".cv", "Organizaciones": "ONU, UA, CEDEAO, CPLP, ZOPACAS"}, "geografia": "Archipiélago volcánico del Atlántico, a unos 570 km de la costa de Senegal, formado por las islas de Barlavento (Santo Antão, São Vicente, Santa Luzia, São Nicolau, Sal, Boa Vista) y Sotavento (Maio, Santiago, Fogo, Brava). Clima saheliano, seco y con lluvias escasas e irregulares; el volcán de Fogo (2 829 m) es su punto más alto.", "relaciones": "Cabo Verde es una referencia de buena gobernanza en la CPLP y un socio con experiencia en turismo, economía azul y transición energética, áreas de interés para la diversificación de Guinea Ecuatorial. Ambos países forman parte de la ZOPACAS y cooperan en los foros lusófonos. El nuevo Gobierno del PAICV (2026) ha reforzado su agenda africana.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 72 diputados; mayoría absoluta del PAICV (37) desde las elecciones de mayo de 2026."], ["Tribunal Constitucional", "Control de constitucionalidad y contencioso electoral."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial."], ["Banco de Cabo Verde", "Banco central; mantiene la paridad fija del escudo con el euro."], ["Comisión Nacional de Elecciones (CNE)", "Supervisa los procesos electorales."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Defensor del Pueblo (Provedor de Justiça)", "Defensa de los derechos de los ciudadanos."]], "fuentes": "Gobierno de Cabo Verde (governo.cv), toma de posesión del 19 de junio de 2026, prensa (Inforpress, RTC). El Presidente fue reelegido en noviembre de 2026.", "gobierno": {"nota": "Gobierno de la XI Legislatura (PAICV), en funciones desde el 19 de junio de 2026: 15 ministros y 3 secretarios de Estado.", "miembros": [["Presidente de la República", "José Maria Pereira Neves"], ["Primer Ministro y Ministro de Finanzas", "Francisco Avelino Vieira de Carvalho"], ["Ministro de Justicia, Presidencia del Consejo de Ministros, Asuntos Parlamentarios y Comunicación Social", "Clóvis Isildo Barbosa da Lomba da Silva"], ["Ministro de Administración Interna", "Carlos Sena Teixeira"], ["Ministro de Negocios Extranjeros, Comunidades y Defensa Nacional", "Manuel Augusto Lima Amante da Rosa"], ["Ministro de Infraestructuras, Vivienda y Ordenamiento del Territorio", "Carlos Alberto dos Santos Tavares"], ["Ministro de Transportes y del Mar", "João do Carmo Brito Soares"], ["Ministra de Familia, Inclusión, Desarrollo Social y Trabajo", "Adelsia de Jesus Mendes Almeida"], ["Ministro de Economía, Comercio, Industria y Transición Digital", "António Manuel da Graça Baptista"], ["Ministro de Salud", "Lúcio Miranda Fernandes"], ["Ministro de Educación, Formación Profesional, Enseñanza Superior, Ciencia e Innovación", "Arnaldo Jorge Mendes de Brito"], ["Ministra de Agricultura, Desarrollo Rural y Pesca", "Eveline Nair Monteiro Ramos"], ["Ministro de Cultura, Industrias Creativas, Juventud y Deportes", "António Augusto Sequeira Duarte"], ["Ministro de Reforma del Estado, Poder Local y Descentralización", "José Casemiro Barbosa Gomes de Pina"], ["Ministro de Ambiente, Acción Climática y Energía", "Carlos Alberto Ramos Varela"], ["Ministro de Coordinación de Proyectos Especiales y Acceso a Fondos", "José Carlos Moniz Varela"], ["Secretaria de Estado de Finanzas", "Maria José Pereira Lopes"], ["Secretario de Estado de Salud", "Artur Jorge da Conceição Tavares da Veiga"], ["Secretario de Estado de Turismo", "José Manuel Gomes Pimenta Lima"]]}}, "GW": {"bbox": [-16.8, 10.8, -13.6, 12.7], "ficha": {"Capital": "Bisáu", "Organización territorial": "8 regiones y el Sector Autónomo de Bisáu", "Fiesta nacional": "24 de septiembre (Día de la Independencia)", "Huso horario": "UTC+0", "Prefijo telefónico": "+245", "Dominio de internet": ".gw", "Organizaciones": "ONU, UA (suspendida), CEDEAO (suspendida), UEMOA, CPLP, ZOPACAS"}, "geografia": "Pequeño país de África occidental entre Senegal y Guinea, con una costa muy recortada de estuarios, manglares y rías, y el archipiélago de los Bijagós (88 islas). Terreno llano y bajo, con clima tropical húmedo y estación de lluvias de junio a octubre.", "relaciones": "Miembro fundador de la CPLP. Tras la interrupción del orden constitucional en noviembre de 2025, la presidencia de turno de la Comunidad pasó a Timor Oriental. Guinea Ecuatorial mantiene relaciones con Bisáu dentro de los foros lusófonos y africanos, y la situación de la transición es un tema recurrente en las reuniones de la CPLP.", "instituciones": [["Consejo Nacional de Transición / Alto Mando Militar", "Órganos que dirigen la transición iniciada en noviembre de 2025."], ["Asamblea Nacional Popular", "Parlamento unicameral de 102 diputados; su funcionamiento quedó afectado por la transición."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial y juez constitucional."], ["Comisión Nacional de Elecciones (CNE)", "Organiza los procesos electorales (elecciones generales aplazadas a 2028)."], ["BCEAO — Agencia Nacional", "Banco central común de la UEMOA (franco CFA)."], ["Procuraduría General de la República", "Fiscalía del Estado."]], "fuentes": "CIA World Leaders (junio de 2026), comunicados de la Presidencia de Transición, prensa (Lusa, RFI). La composición del Gobierno cambia con frecuencia.", "gobierno": {"nota": "Gobierno de transición tras el golpe militar de noviembre de 2025 — composición a octubre de 2026 (reajuste de mayo de 2026; cambios en Interior y Pesca el 6 de octubre de 2026). La Unión Africana y la CEDEAO mantienen suspendido al país.", "miembros": [["Presidente de Transición y Jefe del Alto Mando Militar", "General Horta Inta-A Na Man"], ["Primer Ministro", "Ilídio Vieira Té"], ["Ministro de la Presidencia del Consejo de Ministros y de Asuntos Parlamentarios", "Usna António Quadé"], ["Ministra de Negocios Extranjeros, Cooperación Internacional y Comunidades", "Fatumata Jau"], ["Ministro del Interior y Orden Público", "António Suca Ntchama"], ["Ministro de Defensa Nacional", "Stive Lassana Manssaly"], ["Ministro de Justicia y Derechos Humanos", "João Bernardo Vieira"], ["Ministro de Economía, Planificación e Integración Regional", "Mamadu Mudjetaba Djaló"], ["Ministro de Salud Pública", "Comodoro Quinhin Nantote"], ["Ministro de Educación Nacional, Enseñanza Superior e Investigación Científica", "Barros Bacar Banjai"], ["Ministro de Obras Públicas, Vivienda y Urbanismo", "José Carlos Esteves"], ["Ministro de Recursos Naturales", "Celedónio Plácido Vieira"], ["Ministro de Energía", "Mário Muzante da Silva Loureiro"], ["Ministro de Transportes, Telecomunicaciones y Economía Digital", "Florentino Mendes Pereira"], ["Ministro de Comercio e Industria", "Jaimentino Có"], ["Ministro de Agricultura y Desarrollo Rural", "Amadu Uri Guissé"], ["Ministro de Pesca y Economía Marítima", "Fidelis Forbs"], ["Ministro de Ambiente y Acción Climática", "Carlos Pinto Pereira"], ["Ministra de Administración Pública, Trabajo y Seguridad Social", "Assucénia Nesbi Emília Seide Donate de Barros"], ["Ministro de Administración Territorial y Poder Local", "Carlos Nelson Sano"], ["Ministro de Comunicación Social", "Abduramane Turé"], ["Ministra de la Mujer, Familia y Solidaridad Social", "Khady Florence Dabo Correia"], ["Ministra de Turismo y Artesanía", "Catarina Raquel Mendonça Taborda"], ["Ministra de Cultura, Juventud y Deportes", "Juelma Cubala"]]}}, "GQ": {"bbox": [5.4, -1.6, 11.4, 3.9], "ficha": {"Capital": "Malabo (en traslado a Ciudad de la Paz)", "Organización territorial": "8 provincias: Annobón, Bioko Norte, Bioko Sur, Centro Sur, Djibloho, Kié-Ntem, Litoral y Wele-Nzas", "Fiesta nacional": "12 de octubre (Día de la Independencia)", "Huso horario": "UTC+1", "Prefijo telefónico": "+240", "Dominio de internet": ".gq", "Organizaciones": "ONU, UA, CEMAC, CEEAC, OPEP, Foro de Países Exportadores de Gas, CPLP, ZOPACAS, OIF"}, "geografia": "Formado por la Región Continental (Río Muni), entre Camerún y Gabón, y la Región Insular: Bioko, en el Golfo de Guinea, con el pico Basilé (3 011 m); Annobón, al sur de Santo Tomé; y los islotes de Corisco y Elobey. Clima ecuatorial húmedo, con selva tropical densa en el continente y una amplia zona económica exclusiva marítima.", "relaciones": "Miembro de pleno derecho de la CPLP desde la Cumbre de Dili de 2014. La Oficina de la Lusofonía del MAECID y la Comisión Nacional de la CPLP coordinan la participación del país, la enseñanza del portugués y la cooperación con los Estados miembros, en el marco de la Agenda Guinea Ecuatorial 2035.", "instituciones": [["Presidencia de la República", "Jefatura del Estado: Obiang Nguema Mbasogo."], ["Vicepresidencia de la República", "Encargada de la Defensa Nacional y la Seguridad del Estado."], ["Parlamento", "Bicameral: Cámara de los Diputados (100 escaños) y Senado."], ["Tribunal Constitucional", "Control de constitucionalidad."], ["Corte Suprema de Justicia", "Máxima instancia judicial."], ["Tribunal de Cuentas", "Control externo de las cuentas públicas."], ["Consejo de la República", "Órgano consultivo del Jefe de Estado."], ["Defensor del Pueblo", "Defensa de los derechos de los ciudadanos."], ["Junta Electoral Nacional", "Organiza los procesos electorales."], ["BEAC — Dirección Nacional", "Banco central común de la CEMAC (franco CFA)."], ["GEPetrol y Sonagas", "Empresas nacionales de petróleo y gas."]], "fuentes": "Decreto n.º 60/2026, de 23 de junio, publicado en guineaecuatorialpress.com (portal oficial del Gobierno).", "gobierno": {"nota": "Gobierno nombrado por el Decreto n.º 60/2026, de 23 de junio de 2026 (58 miembros: Viceprimer Ministro, 10 Ministros de Estado, 12 Ministros, 15 Ministros Delegados y 20 Viceministros).", "miembros": [["Presidente de la República, Jefe de Estado", "Obiang Nguema Mbasogo"], ["Vicepresidente de la República", "Teodoro Nguema Obiang Mangue"], ["Primer Ministro del Gobierno, encargado de la Coordinación Administrativa", "Manuel Osa Nsue Nsua"], ["Viceprimer Ministro, encargado de la Función Pública, Reforma Administrativa y Seguridad Social", "Cándido Muatetema Baita"], ["Ministro de Estado de la Presidencia del Gobierno, encargado de Relaciones con el Parlamento y Asuntos Jurídicos", "Sergio Esono Abeso Tomo"], ["Ministro de Estado de Seguridad Nacional", "Nicolás Obama Nchama"], ["Ministro de Estado de Asuntos Exteriores, Cooperación Internacional y Diáspora", "Simeón Oyono Esono Angue"], ["Ministro de Estado de Defensa Nacional", "Victoriano Nsue Okomo"], ["Ministro de Estado de Educación, Ciencia, Juventud y Deportes", "Clemente Engonga Nguema Onguene"], ["Ministro de Estado de Obras Públicas, Ordenación del Territorio y Vivienda", "Clemente Ferreiro Villarino"], ["Ministro de Estado de Hacienda, Presupuestos y Planificación Nacional", "Iván Bacale Ebe Molina"], ["Ministro de Estado de Hidrocarburos, Minas y Electricidad", "Antonio Oburu Ondo"], ["Ministro de Estado de Transportes, Telecomunicaciones y Aviación Civil", "Honorato Evita Oma"], ["Ministro de Estado de Trabajo y Formación Ocupacional", "Alfredo Mitogo Mitogo Ada"], ["Ministro de la Presidencia de la República, encargado del Gabinete Civil", "Ramón Nka Elá Nchama"], ["Ministro de la Presidencia de la República, encargado de la Seguridad Exterior", "Juan Antonio Bibang Nchuchuma"], ["Ministro Secretario General de la Presidencia del Gobierno", "Job Obiang Esono Mba Nguane"], ["Ministra de Integración Regional", "Rosario Mbasogo Kung"], ["Ministro del Interior y Administración Territorial", "Victoriano Engonga Ondo Nkea"], ["Ministro de Justicia, Culto y Derechos Humanos", "Simón Ngomo Mibuy"], ["Ministro de Información, Prensa, Cultura y Turismo", "Juan José Ekuna Esono Mangue"], ["Ministro de Economía, Comercio, Industria y Promoción de Inversiones", "Jerónimo Carlos Osa Osa Nzang"], ["Ministro de Agricultura, Ganadería y Bosques", "Benjamín Bielo Mitogo"], ["Ministro de Medio Ambiente y Economía Azul", "Fidel Esono Mba Eyono"], ["Ministro de Sanidad e Infraestructuras Sanitarias", "Mitoha Ondo Ayecaba"], ["Ministra de Igualdad de Género y Asuntos Sociales", "Consuelo Nguema Oyana"], ["Ministro Delegado de la Presidencia, encargado de Protocolo y Traducciones", "Armando Dougan Champion"], ["Ministro Delegado de Seguridad Nacional", "Heriberto Meko Mbengono"], ["Ministro Delegado de Asuntos Exteriores, Cooperación Internacional y Diáspora", "Marcos Mba Ondó"], ["Ministro Delegado del Interior y Administración Territorial", "Fidel Nsue Michá"], ["Ministro Delegado de Defensa Nacional", "Cándido Nkogo Nguema Nchama"], ["Ministra Delegada de Hacienda, Presupuestos y Planificación Nacional", "Milagrosa Obono Angüe"], ["Ministro Delegado de Hidrocarburos, Minas y Electricidad, encargado del Contenido Nacional", "Domingo Mba Esono"], ["Ministro Delegado de Agricultura, Ganadería y Bosques", "Diosdado Obiang Mbomio"], ["Ministro Delegado de Obras Públicas, Ordenación del Territorio y Vivienda", "Justino Nchama Ondo"], ["Ministro Delegado de Transportes, Telecomunicaciones y Aviación Civil", "Norberto Bartolomé Monsuy Mañe Andeme"], ["Ministro Delegado de Educación, encargado de Infraestructuras Educativas y Deportivas", "Constantino Obiang Esono Nguanduan"], ["Ministro Delegado de Educación, encargado de Juventud y Deportes", "Andrés Ikuga Fernández"], ["Ministro Delegado de Sanidad e Infraestructuras Sanitarias", "Antonio Martín Elo Elo"], ["Ministro Delegado de Trabajo y Formación Ocupacional", "Manuel Cristóbal Morgades Ichaka"], ["Ministro Delegado de Función Pública, Reforma Administrativa y Seguridad Social", "Lucas Nguema Mbulito"], ["Viceministra de la Presidencia, encargada de Misiones", "María Jesús Evuna Andeme"], ["Viceministro del Gabinete Civil", "Salvador Ndong Nsue"], ["Viceministro de la Presidencia, encargado de Auditorías", "Juan Abaha Elo"], ["Viceministro de Seguridad Exterior", "Carmelo Ovono Obiang"], ["Viceministra de Asuntos Exteriores, encargada de Asuntos Económicos y Patrimonio de las Misiones Diplomáticas", "María Ángeles Miaga Bibang"], ["Viceministro de Defensa Nacional, encargado de Planificación y Desarrollo Militar", "Alfredo Abeso Ngomo Onguene"], ["Viceministra de Justicia, Culto y Derechos Humanos", "Rimme Bosio Riocalo"], ["Viceministro de Información, Prensa y Cultura", "Leoncio Brigol Piño"], ["Viceministro de Hacienda, encargado de Administración Territorial", "José Domingo Bacale Ayetebe"], ["Viceministra encargada del Tesoro y Patrimonio del Estado", "Pilar Abogo Nguema"], ["Viceministro de Economía, encargado de Industria y Desarrollo Empresarial", "Avelino Mocache Mehenga"], ["Viceministro encargado de Electricidad", "César Augusto Hinestrosa Gómez"], ["Viceministro encargado de Obras Públicas y Vivienda", "Tomás Esono Ndong Ayang"], ["Viceministro de Medio Ambiente, Economía Azul y Recursos Hídricos", "Juan Nko Mbula"], ["Viceministro de Transportes, Telecomunicaciones y Aviación Civil", "Alberto Nguema Obiang Lima"], ["Viceministro de Educación, Ciencia y Enseñanza Profesional", "Vicente Nsue Nguema"], ["Viceministro de Sanidad, encargado de Atención Integral y Bienestar Social", "Eduardo Oroby Lajay"], ["Viceministro de Trabajo, encargado de Inserción Laboral y Emprendimiento", "Antonio Nguema Mba Eyang"], ["Viceministra de Igualdad de Género y Asuntos Sociales", "María del Pilar Madja Nvono Nsa"], ["Viceministro de Función Pública, Reforma Administrativa y Seguridad Social", "Pedro Nguema Ndong"]]}}, "MZ": {"bbox": [30.2, -26.9, 40.9, -10.4], "ficha": {"Capital": "Maputo", "Organización territorial": "10 provincias y la ciudad de Maputo", "Fiesta nacional": "25 de junio (Día de la Independencia)", "Huso horario": "UTC+2", "Prefijo telefónico": "+258", "Dominio de internet": ".mz", "Organizaciones": "ONU, UA, SADC, Commonwealth, CPLP, ZOPACAS"}, "geografia": "País del sudeste de África con casi 2 500 km de costa en el océano Índico, frente a Madagascar. Limita con Tanzania, Malaui, Zambia, Zimbabue, Sudáfrica y Esuatini. Lo atraviesan grandes ríos como el Zambeze y el Limpopo; el lago de Cahora Bassa alimenta una de las mayores presas de África. Clima tropical, expuesto a ciclones.", "relaciones": "Socio de Guinea Ecuatorial como gran productor emergente de gas natural (cuenca del Rovuma), con experiencias útiles en gestión de recursos y contenido local. Ambos coinciden en la CPLP, la ZOPACAS y la Unión Africana.", "instituciones": [["Asamblea de la República", "Parlamento unicameral de 250 diputados, con mayoría del FRELIMO."], ["Consejo Constitucional", "Control de constitucionalidad y validación de las elecciones."], ["Tribunal Supremo", "Máxima instancia judicial."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco de Moçambique", "Banco central; gobernador Felisberto Navalha (desde septiembre de 2026)."], ["Comisión Nacional de Elecciones (CNE) y STAE", "Organización de los procesos electorales."], ["Instituto Nacional de Petróleo (INP) y ENH", "Regulador y empresa nacional de hidrocarburos."]], "fuentes": "Portal del Gobierno de Mozambique, Presidencia de la República, CIA World Leaders, prensa (AIM, Club of Mozambique).", "gobierno": {"nota": "Gobierno de Daniel Chapo — composición a octubre de 2026 (cambio en Educación y Cultura el 14 de octubre de 2026).", "miembros": [["Presidente de la República (Jefe de Estado y de Gobierno)", "Daniel Francisco Chapo"], ["Primera Ministra", "Maria Benvinda Delfina Levi"], ["Ministro en la Presidencia para los Asuntos de la Casa Civil", "Ricardo Sengo"], ["Ministra de Negocios Extranjeros y Cooperación", "Maria Manuela dos Santos Lucas"], ["Ministro de Defensa Nacional", "Cristóvão Artur Chume"], ["Ministro del Interior", "Paulo Chachine"], ["Ministra de Finanzas", "Carla Alexandra Louveira"], ["Ministro de Economía", "Basílio Zefanias Muhate"], ["Ministro de Planificación y Desarrollo", "Salim Valá"], ["Ministro de Administración Estatal y Función Pública", "Inocêncio Impissa"], ["Ministro de Justicia y Asuntos Constitucionales y Religiosos", "Mateus da Cecília Finiasse Saize"], ["Ministro de Agricultura, Ambiente y Pesca", "Roberto Mito Albino"], ["Ministro de Recursos Minerales y Energía", "Estêvão Rafael Pale"], ["Ministro de Obras Públicas, Vivienda y Recursos Hídricos", "Fernando Rafael"], ["Ministro de Transportes y Logística", "João Jorge Matlombe"], ["Ministro de Comunicaciones y Transformación Digital", "Américo Muchanga"], ["Ministro de Salud", "Ussene Hilário Isse"], ["Ministro de Educación y Cultura", "Édson da Graça Francisco Macuácua"], ["Ministra de Trabajo, Género y Acción Social", "Ivete Ferrão Alane"], ["Ministra de los Combatientes", "Nyeleti Brooke Mondlane"], ["Ministro de Juventud y Deportes", "Caifadine Paulo Manasse"]]}}, "PT": {"bbox": [-9.6, 36.9, -6.1, 42.2], "ficha": {"Capital": "Lisboa", "Organización territorial": "18 distritos en el continente y las regiones autónomas de Azores y Madeira", "Huso horario": "UTC+0 (Azores: UTC−1)", "Prefijo telefónico": "+351", "Dominio de internet": ".pt", "Organizaciones": "ONU, UE, OTAN, OCDE, Consejo de Europa, CPLP"}, "geografia": "Extremo occidental de la península ibérica, con 1 800 km de costa atlántica y frontera terrestre solo con España. Montañoso al norte del Tajo y de llanuras al sur (Alentejo, Algarve). Incluye los archipiélagos atlánticos de Azores y Madeira. Clima mediterráneo con influencia atlántica.", "relaciones": "Sede del Secretariado Ejecutivo de la CPLP en Lisboa y país anfitrión de la Misión de Guinea Ecuatorial ante la Comunidad. Portugal es un socio destacado en la enseñanza del portugués (Instituto Camões), la formación de cuadros y la cooperación técnica, y es la puerta de entrada de la CPLP hacia la Unión Europea.", "instituciones": [["Asamblea de la República", "Parlamento unicameral de 230 diputados. Presidente: José Pedro Aguiar-Branco."], ["Tribunal Constitucional", "Control de constitucionalidad."], ["Supremo Tribunal de Justicia", "Máxima instancia de la jurisdicción común."], ["Banco de Portugal", "Banco central, integrado en el Eurosistema."], ["Camões — Instituto da Cooperação e da Língua", "Promoción de la lengua portuguesa y cooperación al desarrollo."], ["Comisión Nacional de Elecciones (CNE)", "Supervisión electoral."], ["Consejo de Estado", "Órgano consultivo del Presidente de la República."]], "fuentes": "Portal del Gobierno de Portugal (portugal.gov.pt), Presidencia de la República, prensa (Lusa, RTP).", "gobierno": {"nota": "XXV Gobierno Constitucional (PSD/CDS-PP), en funciones desde el 5 de junio de 2025; único cambio: Administración Interna en febrero de 2026.", "miembros": [["Presidente de la República", "António José Seguro (desde el 9 de marzo de 2026)"], ["Primer Ministro", "Luís Montenegro"], ["Ministro de Estado y de Negocios Extranjeros", "Paulo Rangel"], ["Ministro de Estado y de Finanzas", "Joaquim Miranda Sarmento"], ["Ministro de la Presidencia", "António Leitão Amaro"], ["Ministro de Economía y Cohesión Territorial", "Manuel Castro Almeida"], ["Ministro Adjunto y de la Reforma del Estado", "Gonçalo Saraiva Matias"], ["Ministro de Asuntos Parlamentarios", "Carlos Abreu Amorim"], ["Ministro de Defensa Nacional", "Nuno Melo"], ["Ministro de Infraestructuras y Vivienda", "Miguel Pinto Luz"], ["Ministra de Justicia", "Rita Alarcão Júdice"], ["Ministro de Administración Interna", "Luís Neves (desde el 23 de febrero de 2026)"], ["Ministro de Educación, Ciencia e Innovación", "Fernando Alexandre"], ["Ministra de Salud", "Ana Paula Martins"], ["Ministra de Trabajo, Solidaridad y Seguridad Social", "Maria do Rosário Palma Ramalho"], ["Ministra de Ambiente y Energía", "Maria da Graça Carvalho"], ["Ministra de Cultura, Juventud y Deporte", "Margarida Balseiro Lopes"], ["Ministro de Agricultura y Mar", "José Manuel Fernandes"]]}}, "ST": {"bbox": [6.4, -0.1, 7.5, 1.75], "ficha": {"Capital": "Santo Tomé", "Organización territorial": "6 distritos y la Región Autónoma de Príncipe", "Fiesta nacional": "12 de julio (Día de la Independencia)", "Huso horario": "UTC+0", "Prefijo telefónico": "+239", "Dominio de internet": ".st", "Organizaciones": "ONU, UA, CEEAC, CPLP, ZOPACAS, OIF"}, "geografia": "Segundo país más pequeño de África: dos islas volcánicas en el Golfo de Guinea, sobre la línea del ecuador, al sur de Bioko y al norte de Annobón. Relieve montañoso y boscoso (pico de Santo Tomé, 2 024 m) y clima ecuatorial húmedo.", "relaciones": "Vecino marítimo directo de Guinea Ecuatorial, con fronteras marítimas delimitadas entre ambos. Comparten espacio en el Golfo de Guinea, la CEEAC y la CPLP, y tienen vínculos históricos y humanos estrechos, en especial con Annobón. Cooperan en transporte, seguridad marítima y energía.", "instituciones": [["Asamblea Nacional", "Parlamento unicameral de 55 diputados. Tras las elecciones de septiembre de 2026: MLSTP-PSD 24 escaños y ADI 23, sin mayoría absoluta."], ["Tribunal Constitucional", "Control de constitucionalidad y contencioso electoral."], ["Supremo Tribunal de Justicia", "Máxima instancia judicial."], ["Banco Central de Santo Tomé y Príncipe", "Emite la dobra, ligada al euro."], ["Comisión Electoral Nacional (CEN)", "Organiza los procesos electorales."], ["Gobierno Regional de Príncipe", "Autonomía regional de la isla de Príncipe."], ["Agencia Nacional del Petróleo (ANP-STP)", "Regulador del sector petrolero."]], "fuentes": "CIA World Leaders (noviembre de 2026), Presidencia de la República, prensa (Téla Nón, STP-Press). El nuevo Gobierno podía estar todavía completándose.", "gobierno": {"nota": "Gobierno de Américo Ramos tras las legislativas de septiembre de 2026 — composición a noviembre de 2026.", "miembros": [["Presidente de la República", "Carlos Manuel Vila Nova"], ["Primer Ministro", "Américo Ramos"], ["Ministra de Negocios Extranjeros, Cooperación y Comunidades", "Ilza Maria dos Santos Amado Vaz"], ["Ministra de Diplomacia, Cooperación y Diáspora", "Esterline Gonçalves Género"], ["Ministro de Defensa y Seguridad Nacional", "General de Brigada Olinto Amado de Ceita Paquete"], ["Ministro de Finanzas, Estrategia y Administración Pública", "Hélio Silva Vaz de Almeida"], ["Ministro de Economía, Energía y Transformación Digital", "Orlando Borges da Mata"], ["Ministro de Justicia, Asuntos Parlamentarios y Descentralización", "Wilfred Viegas Moniz"], ["Ministro de Agricultura, Pesca y Desarrollo Rural", "Nilton Garrido de Sousa Pontes"], ["Ministro de Infraestructuras, Obras Públicas, Transportes y Recursos Naturales", "Nelson Mário de Carvalho Rosa Cardoso"], ["Ministro de Ambiente y Turismo Sostenible", "Adilson Real Nunes Monteiro"], ["Ministra de Educación, Cultura y Ciencia", "Isabel Maria Correia Viegas de Abreu"], ["Ministro de Salud", "Eliezer Pereira Ferreira Nunes"], ["Ministra de Trabajo, Igualdad y Asuntos Sociales", "Jailça da Silva Managem Lima"], ["Secretario de Estado de Juventud, Deportes y Comunicación Social", "Adnilson de Sousa Pereira Rosa"]]}}, "TL": {"bbox": [124.0, -9.55, 127.4, -8.1], "ficha": {"Capital": "Dili", "Organización territorial": "13 municipios, incluida la Región Administrativa Especial de Oecusse-Ambeno", "Fiesta nacional": "28 de noviembre y 20 de mayo (Restauración de la Independencia)", "Huso horario": "UTC+9", "Prefijo telefónico": "+670", "Dominio de internet": ".tl", "Organizaciones": "ONU, ASEAN (desde 2025), g7+, CPLP"}, "geografia": "Ocupa la mitad oriental de la isla de Timor, en el sudeste asiático, junto con el enclave de Oecusse en la parte occidental y las islas de Ataúro y Jaco. Limita por tierra con Indonesia y por mar con Australia, separada por el mar de Timor. Relieve montañoso (Tatamailau, 2 963 m) y clima tropical monzónico.", "relaciones": "Timor Oriental ejerce la presidencia de turno de la CPLP, por lo que es el principal interlocutor en la agenda actual de la Comunidad. Guinea Ecuatorial ingresó en la CPLP en la Cumbre de Dili de 2014, celebrada bajo presidencia timorense. Ambos comparten la experiencia de economías basadas en hidrocarburos y fondos soberanos.", "instituciones": [["Parlamento Nacional", "Parlamento unicameral de 65 diputados; mayoría del CNRT con el PD."], ["Tribunal de Recurso", "Máxima instancia judicial y juez constitucional mientras no exista el Supremo Tribunal."], ["Procuraduría General de la República", "Fiscalía del Estado."], ["Banco Central de Timor-Leste", "Supervisa el sistema financiero (moneda: dólar estadounidense) y gestiona el Fondo Petrolífero."], ["Comisión Nacional de Elecciones (CNE) y STAE", "Supervisión y administración electoral."], ["Autoridad Nacional del Petróleo y Minerales (ANPM) y TIMOR GAP", "Regulador y empresa nacional del sector."]], "fuentes": "Portal del Gobierno de Timor-Leste (timor-leste.gov.tl), Jornal da República, prensa (Tatoli, Lusa).", "gobierno": {"nota": "IX Gobierno Constitucional (desde el 1 de julio de 2023) — composición a octubre de 2026 (el ministro de Enseñanza Superior falleció en abril de 2026; la cartera la asume interinamente un Viceprimer Ministro).", "miembros": [["Presidente de la República", "José Ramos-Horta"], ["Primer Ministro", "Kay Rala Xanana Gusmão"], ["Viceprimer Ministro, Coordinador de Asuntos Económicos y Ministro de Turismo y Ambiente", "Francisco Kalbuadi Lay"], ["Viceprimer Ministro, Coordinador de Desarrollo Rural (y Enseñanza Superior, interino)", "Mariano Assanami Sabino"], ["Ministro de la Presidencia del Consejo de Ministros", "Agio Pereira"], ["Ministro de Negocios Extranjeros y Cooperación", "Bendito dos Santos Freitas"], ["Ministra de Finanzas", "Santina José Rodrigues F. Viegas Cardoso"], ["Ministro de Justicia", "Sérgio de Jesus Fernandes da Costa Hornai"], ["Ministro de Administración Estatal", "Tomás do Rosário Cabral"], ["Ministro de Defensa", "Donaciano do Rosário Gomes «Pedro Klamar Fuik»"], ["Ministro del Interior", "Francisco da Costa Guterres"], ["Ministra de Salud", "Élia A. A. dos Reis Amaral"], ["Ministra de Educación", "Dulce de Jesus Soares"], ["Ministro de Petróleo y Recursos Minerales", "Francisco da Costa Monteiro"], ["Ministro de Planificación e Inversión Estratégica", "Gastão Francisco de Sousa"], ["Ministro de Obras Públicas", "Samuel Marçal"], ["Ministro de Transportes y Comunicaciones", "Miguel Marques Gonçalves Manetelu"], ["Ministro de Comercio e Industria", "Filipus Nino Pereira"], ["Ministro de Agricultura, Ganadería, Pesca y Bosques", "Marcos da Cruz"], ["Ministra de Solidaridad Social e Inclusión", "Verónica das Dores"], ["Ministro de Asuntos de los Combatientes de la Liberación Nacional", "Gil da Costa Monteiro «Oan Soru»"], ["Ministro de Juventud, Deporte, Arte y Cultura", "Nélio Isaac Sarmento"]]}}};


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
    if (!copiados[m.getId()] && !/calendar-notification|mailer-daemon|no-reply@accounts\.google|noreply-apps-scripts/i.test(m.getFrom())) return false;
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
