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
  'documentos': ['id', 'created_at', 'nombre_archivo', 'subcomite', 'subido_por', 'version', 'confidencialidad', 'url_archivo'],
  'mensajes': ['id', 'created_at', 'grupo', 'remitente_nombre', 'remitente_rol', 'remitente_codigo', 'contenido', 'archivo_nombre', 'archivo_url'],
  'reuniones': ['id', 'created_at', 'titulo', 'fecha', 'hora', 'hora_fin', 'subcomite', 'descripcion', 'videollamada', 'invitar', 'meet_link', 'evento_id'],
  'muro': ['id', 'created_at', 'autor_codigo', 'autor_nombre', 'autor_rol', 'autor_subcomite', 'autor_foto_url', 'texto', 'archivo_nombre', 'archivo_url'],
  'muro_comentarios': ['id', 'created_at', 'post_id', 'autor_codigo', 'autor_nombre', 'texto'],
  'muro_likes': ['id', 'created_at', 'post_id', 'autor_codigo'],
  '_archivos': ['ruta', 'file_id', 'url', 'url_antigua', 'created_at'],
  'proyectos': ['id', 'created_at', 'updated_at', 'titulo', 'tipo', 'tipologia', 'subcomite', 'estado', 'equipo', 'creado_por', 'creado_por_nombre', 'puntuacion', 'datos'],
  'bandeja': ['id', 'created_at', 'gmail_id', 'fecha', 'remitente', 'asunto', 'cuerpo', 'adjuntos', 'estado', 'asignado_a', 'plazo', 'notas', 'repartido_por', 'repartido_el'],
  'paises': ['id', 'codigo', 'orden', 'nombre', 'nombre_pt', 'bandera', 'capital', 'datos', 'actualizado'],
  '_sesiones': ['token', 'codigo', 'correo', 'creado', 'expira']
};

// Grupos de permisos por el prefijo del código interno de cada cargo.
function esCoordinacion(codigo) { const c = String(codigo || '').toUpperCase(); return c.indexOf('CN-') === 0 || c.indexOf('PFN-') === 0; }
function veTodo(codigo) { const c = String(codigo || '').toUpperCase(); return esCoordinacion(c) || c.indexOf('EA-') === 0; }
const DIAS_SESION = 60;

// Columnas que contienen números (el resto se guarda como texto).
const COLUMNAS_NUMERICAS = { id: true, post_id: true };
// Columnas que apuntan a archivos de Drive (al borrar la fila se borra también el archivo).
const COLUMNAS_ARCHIVO = ['url_archivo', 'archivo_url'];
const LIMITE_CELDA = 45000;

// ============================================================================
//  ENTRADA WEB
// ============================================================================

function doGet(e) {
  if (e && e.parameter && e.parameter.estado) {
    return salidaJson({ ok: true, plataforma: 'CN-CPLP', hora: new Date().toISOString() });
  }
  const html = HtmlService.createHtmlOutput(obtenerPaginaHtml())
    .setTitle(CONFIG.TITULO_PAGINA)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return html;
}

function doPost(e) {
  const texto = (e && e.postData && e.postData.contents) || '{}';
  return ContentService.createTextOutput(api(texto)).setMimeType(ContentService.MimeType.JSON);
}

function salidaJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** La página: si existe un archivo "Index" en este proyecto se usa ese; si no, la de GitHub. */
function obtenerPaginaHtml() {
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
    const resultado = ejecutarPeticion(peticion);
    return JSON.stringify({ data: resultado === undefined ? null : resultado, error: null });
  } catch (err) {
    console.error(err && err.stack || err);
    return JSON.stringify({ data: null, error: { message: String(err && err.message || err) } });
  }
}

function ejecutarPeticion(p) {
  const op = p.op;
  const sesion = obtenerSesion(p.sesion);

  if (op === 'traducirUrls') return traducirUrls(p.urls || []);
  if (op === 'pedirClave') return pedirClave(p.correo);
  if (op === 'verificarClave') return verificarClave(p.correo, p.clave);
  if (op === 'cerrarSesion') return cerrarSesionServidor(p.sesion);

  // ---- Operaciones sobre tablas ----
  if (op === 'select' || op === 'insert' || op === 'update' || op === 'delete') {
    if (!ESQUEMAS[p.tabla] || p.tabla === '_archivos') throw new Error('Tabla desconocida: ' + p.tabla);
    autorizarTabla(p, sesion);
    if (op === 'select') return consultar(p, sesion);
    return conBloqueo(() => {
      if (op === 'insert') return resultadoUnico(insertar(p.tabla, p.valores, sesion), p.unico);
      if (op === 'update') {
        const r = actualizar(p.tabla, p.valores, p.filtros || [], sesion);
        if (p.tabla === TABLA_PERSONAS) r.forEach(f => CacheService.getScriptCache().remove('ses_' + String(f.codigo_acceso || '').toUpperCase()));
        return resultadoUnico(r, p.unico);
      }
      return borrar(p.tabla, p.filtros || []);
    });
  }

  // ---- Archivos ----
  if (!sesion) throw new Error('Sesión no válida. Vuelva a entrar con su código.');
  if (op === 'subir') return conBloqueo(() => subirArchivo(p.ruta, p.nombre, p.tipo, p.base64));
  if (op === 'borrarArchivos') return conBloqueo(() => borrarArchivosPorRuta(p.rutas || []));
  if (op === 'videollamada') return crearVideollamadaInstantanea(p.titulo, sesion);
  if (op === 'yo') return leerTabla(TABLA_PERSONAS).find(f => String(f.codigo_acceso) === String(sesion.codigo_acceso)) || null;
  if (op === 'invitar') return invitarPersona(p.codigo, sesion);
  if (op === 'bandejaRepartir') return conBloqueo(() => bandejaRepartir(p.id, p.asignado_a, p.plazo, p.notas, sesion));
  if (op === 'bandejaEstado') return conBloqueo(() => bandejaEstado(p.id, p.estado, p.notas, sesion));
  if (op === 'bandejaImportar') { if (!veTodo(sesion.codigo_acceso)) throw new Error('Solo la coordinación'); return importarCorreoCPLP(); }
  if (op === 'avisarEquipoProyecto') return avisarEquipoProyecto(p.id, p.nuevos || [], sesion);

  throw new Error('Operación desconocida: ' + op);
}

// ---------- Sesión y permisos ----------

function obtenerSesion(token) {
  if (!token) return null;
  const codigo = codigoDeToken(token);
  if (!codigo) return null;
  const cache = CacheService.getScriptCache();
  const claveCache = 'ses_' + String(codigo).toUpperCase();
  const enCache = cache.get(claveCache);
  if (enCache) return JSON.parse(enCache);
  const filas = leerColumnas(TABLA_PERSONAS, ['codigo_acceso', 'nombre_completo', 'subcomite', 'correo']);
  const persona = filas.find(f => String(f.codigo_acceso || '').toUpperCase() === String(codigo).toUpperCase());
  if (!persona) return null;
  cache.put(claveCache, JSON.stringify(persona), 600);
  return persona;
}

/** Lee solo algunas columnas (más rápido que leer la tabla entera con las fotos). */
function leerColumnas(tabla, columnas) {
  const h = hoja(tabla);
  const n = h.getLastRow();
  const cab = cabeceras(h);
  if (n < 2) return [];
  const datos = {};
  columnas.forEach(c => {
    const j = cab.indexOf(c);
    datos[c] = j === -1 ? null : h.getRange(2, j + 1, n - 1, 1).getValues();
  });
  const filas = [];
  for (let i = 0; i < n - 1; i++) {
    const o = {};
    columnas.forEach(c => { o[c] = datos[c] ? desdeCelda(c, datos[c][i][0]) : null; });
    filas.push(o);
  }
  return filas;
}

function autorizarTabla(p, sesion) {
  if (!sesion) throw new Error('Sesión no válida. Vuelva a entrar con su correo.');
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  const filtros = p.filtros || [];
  const porCodigo = filtros.length === 1 && filtros[0][0] === 'eq' && filtros[0][1] === 'codigo_acceso';

  if (p.tabla === TABLA_PERSONAS) {
    if (p.op === 'select') return;
    if (p.op === 'update') {
      if (!porCodigo) throw new Error('Operación no permitida');
      const codigo = String(filtros[0][2] || '').toUpperCase();
      if (codigo !== yo && !esCoordinacion(yo)) throw new Error('Solo puede modificar su propio perfil');
      if (!esCoordinacion(yo)) ['codigo_acceso', 'rol', 'subcomite', 'id'].forEach(c => { if (p.valores) delete p.valores[c]; });
      if (p.valores && p.valores.correo) p.valores.correo = String(p.valores.correo).trim().toLowerCase();
      return;
    }
    if (!esCoordinacion(yo)) throw new Error('Solo la coordinación puede gestionar usuarios');
    if (p.op === 'insert') {
      const lista = Array.isArray(p.valores) ? p.valores : [p.valores];
      const existentes = leerColumnas(TABLA_PERSONAS, ['codigo_acceso']).map(f => String(f.codigo_acceso).toUpperCase());
      lista.forEach(v => {
        v.codigo_acceso = String(v.codigo_acceso || '').toUpperCase().trim();
        if (!v.codigo_acceso || existentes.indexOf(v.codigo_acceso) !== -1) throw new Error('Código interno vacío o repetido: ' + v.codigo_acceso);
        if (v.correo) v.correo = String(v.correo).trim().toLowerCase();
      });
    }
    if (p.op === 'delete' && porCodigo && String(filtros[0][2]).toUpperCase() === yo) throw new Error('No puede borrarse a sí mismo');
    return;
  }
  if ((p.tabla === 'Subcomites' || p.tabla === 'paises') && p.op !== 'select' && !esCoordinacion(yo)) throw new Error('Solo la coordinación puede modificar esto');
  if (p.tabla === 'bandeja' && p.op !== 'select' && !esCoordinacion(yo)) throw new Error('Solo la coordinación puede modificar la bandeja');
  if (p.tabla === 'proyectos') {
    if (p.op === 'insert') {
      const v = p.valores || {};
      v.creado_por = yo;
      v.creado_por_nombre = sesion.nombre_completo || yo;
      return;
    }
    if (p.op === 'update' || p.op === 'delete') {
      const proy = leerTabla('proyectos').filter(f => cumpleFiltros(f, filtros));
      proy.forEach(pr => {
        const equipo = String(pr.equipo || '').toUpperCase().split(',');
        const puede = esCoordinacion(yo) || String(pr.creado_por).toUpperCase() === yo || (p.op === 'update' && equipo.indexOf(yo) !== -1);
        if (!puede) throw new Error('No forma parte del equipo de este proyecto');
      });
      if (p.valores) { delete p.valores.creado_por; p.valores.updated_at = new Date().toISOString(); }
    }
  }
}

/** Lo que cada persona puede ver de las tablas con acceso restringido. */
function filtrarVisibles(tabla, filas, sesion) {
  const yo = String(sesion.codigo_acceso || '').toUpperCase();
  if (veTodo(yo)) return filas;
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

function conBloqueo(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ============================================================================
//  BASE DE DATOS (Hoja de cálculo)
// ============================================================================

function libro() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ID_HOJA');
  if (!id) throw new Error('La plataforma no está instalada. Ejecute instalar() en el editor de Apps Script.');
  return SpreadsheetApp.openById(id);
}

function hoja(tabla) {
  const ss = libro();
  let h = ss.getSheetByName(tabla);
  if (!h) {
    h = ss.insertSheet(tabla);
    const cab = ESQUEMAS[tabla] || ['id', 'created_at'];
    h.getRange(1, 1, 1, cab.length).setNumberFormat('@').setValues([cab]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

function cabeceras(h) {
  const n = h.getLastColumn();
  if (n === 0) return [];
  return h.getRange(1, 1, 1, n).getValues()[0].map(String);
}

function asegurarColumnas(h, cab, claves) {
  const nuevas = claves.filter(k => cab.indexOf(k) === -1);
  if (nuevas.length === 0) return cab;
  h.getRange(1, cab.length + 1, 1, nuevas.length).setNumberFormat('@').setValues([nuevas]).setFontWeight('bold');
  return cab.concat(nuevas);
}

function leerTabla(tabla) {
  const h = hoja(tabla);
  const filas = h.getLastRow();
  const cab = cabeceras(h);
  if (filas < 2 || cab.length === 0) return [];
  const valores = h.getRange(2, 1, filas - 1, cab.length).getValues();
  return valores.map((fila, i) => {
    const obj = {};
    cab.forEach((c, j) => { obj[c] = desdeCelda(c, fila[j]); });
    Object.defineProperty(obj, '__fila', { value: i + 2, enumerable: false });
    return obj;
  });
}

function desdeCelda(col, v) {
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

function aCelda(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function compararValores(a, b) {
  if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : -1;
  if (b === null || b === undefined) return 1;
  const na = Number(a), nb = Number(b);
  if (typeof a === 'number' || typeof b === 'number') {
    if (!isNaN(na) && !isNaN(nb)) return na < nb ? -1 : na > nb ? 1 : 0;
  }
  const sa = String(a), sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function cumpleFiltros(fila, filtros) {
  return filtros.every(f => {
    const tipo = f[0], col = f[1], valor = f[2];
    const actual = fila[col];
    if (tipo === 'eq') {
      if (valor === null || valor === undefined) return actual === null || actual === undefined;
      return actual !== null && actual !== undefined && String(actual) === String(valor);
    }
    if (tipo === 'neq') return String(actual) !== String(valor);
    if (tipo === 'gte') return actual !== null && compararValores(actual, valor) >= 0;
    if (tipo === 'gt') return actual !== null && compararValores(actual, valor) > 0;
    if (tipo === 'lte') return actual !== null && compararValores(actual, valor) <= 0;
    if (tipo === 'lt') return actual !== null && compararValores(actual, valor) < 0;
    if (tipo === 'in') return (valor || []).map(String).indexOf(String(actual)) !== -1;
    if (tipo === 'ilike' || tipo === 'like') {
      const patron = String(valor).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
      return new RegExp('^' + patron + '$', tipo === 'ilike' ? 'i' : '').test(String(actual || ''));
    }
    return true;
  });
}

function recortarColumnas(filas, columnas) {
  if (!columnas || columnas === '*') return filas;
  const lista = String(columnas).split(',').map(s => s.trim()).filter(Boolean);
  return filas.map(f => {
    const o = {};
    lista.forEach(c => { o[c] = f[c] === undefined ? null : f[c]; });
    return o;
  });
}

function consultar(p, sesion) {
  let filas = leerTabla(p.tabla).filter(f => cumpleFiltros(f, p.filtros || []));
  if (sesion && (p.tabla === 'bandeja' || p.tabla === 'proyectos')) filas = filtrarVisibles(p.tabla, filas, sesion);
  if (p.tabla === TABLA_PERSONAS) filas = filas.map(f => Object.assign({}, f));
  const ordenes = p.orden || [];
  if (ordenes.length) {
    filas.sort((a, b) => {
      for (let i = 0; i < ordenes.length; i++) {
        const o = ordenes[i];
        const va = a[o.columna], vb = b[o.columna];
        const nulaA = va === null || va === undefined, nulaB = vb === null || vb === undefined;
        if (nulaA !== nulaB) return nulaA ? (o.ascendente === false ? -1 : 1) : (o.ascendente === false ? 1 : -1);
        const c = compararValores(va, vb);
        if (c !== 0) return o.ascendente === false ? -c : c;
      }
      return 0;
    });
  }
  if (p.limite) filas = filas.slice(0, p.limite);
  filas = recortarColumnas(filas, p.columnas);
  return resultadoUnico(filas, p.unico);
}

function resultadoUnico(filas, unico) {
  if (unico === 'maybe') return filas[0] || null;
  if (unico === 'single') {
    if (filas.length !== 1) throw new Error('Se esperaba una sola fila');
    return filas[0];
  }
  return filas;
}

function siguienteId(tabla, h, cab) {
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
function limpiarValores(obj) {
  const limpio = {};
  Object.keys(obj || {}).forEach(k => {
    if (k.indexOf('_') === 0 && k !== '_') return;
    let v = obj[k];
    if (k === 'datos' && v && typeof v === 'object') v = JSON.stringify(v);
    if (typeof v === 'string' && v.length > LIMITE_CELDA) {
      if (k === 'datos') {
        v = 'drive:' + guardarTextoGrandeEnDrive(v);
      } else if (v.indexOf('data:') === 0) {
        v = guardarDataUriEnDrive(v, 'imagenes');
      } else {
        v = v.substring(0, LIMITE_CELDA);
      }
    }
    limpio[k] = v;
  });
  return limpio;
}

function insertar(tabla, valores, sesion) {
  const lista = Array.isArray(valores) ? valores : [valores];
  const h = hoja(tabla);
  let cab = cabeceras(h);
  const insertadas = [];
  lista.forEach(v => {
    const extra = (tabla === 'reuniones') ? v : null;
    const fila = limpiarValores(v);
    if (cab.indexOf('id') !== -1 && (fila.id === undefined || fila.id === null)) fila.id = siguienteId(tabla, h, cab);
    if (cab.indexOf('created_at') !== -1 && !fila.created_at) fila.created_at = new Date().toISOString();
    if (tabla === 'reuniones') aplicarVideollamadaReunion(fila, null, extra);
    cab = asegurarColumnas(h, cab, Object.keys(fila));
    const nueva = cab.map(c => aCelda(fila[c]));
    const r = h.getLastRow() + 1;
    h.getRange(r, 1, 1, cab.length).setNumberFormat('@').setValues([nueva]);
    const devuelta = {};
    cab.forEach(c => { devuelta[c] = desdeCelda(c, aCelda(fila[c])); });
    insertadas.push(devuelta);
  });
  return insertadas;
}

function actualizar(tabla, valores, filtros, sesion) {
  const h = hoja(tabla);
  let cab = cabeceras(h);
  const cambios = limpiarValores(valores);
  delete cambios.id;
  cab = asegurarColumnas(h, cab, Object.keys(cambios));
  const filas = leerTabla(tabla).filter(f => cumpleFiltros(f, filtros));
  const resultado = [];
  filas.forEach(f => {
    const anterior = Object.assign({}, f);
    const nueva = Object.assign({}, f, cambios);
    if (tabla === 'reuniones') aplicarVideollamadaReunion(nueva, anterior, valores);
    // Las columnas que no cambian se reescriben tal cual estaban (p. ej. «datos» guardados en Drive).
    const crudo = h.getRange(f.__fila, 1, 1, cab.length).getValues()[0];
    const celdas = cab.map((c, j) => (Object.prototype.hasOwnProperty.call(cambios, c) || nueva[c] !== f[c]) ? aCelda(nueva[c]) : aCelda(crudo[j] instanceof Date ? crudo[j].toISOString() : crudo[j]));
    h.getRange(f.__fila, 1, 1, cab.length).setNumberFormat('@').setValues([celdas]);
    const devuelta = {};
    cab.forEach((c, j) => { devuelta[c] = desdeCelda(c, celdas[j]); });
    resultado.push(devuelta);
  });
  return resultado;
}

function borrar(tabla, filtros) {
  if (!filtros || filtros.length === 0) throw new Error('Borrado sin filtro no permitido');
  const h = hoja(tabla);
  const filas = leerTabla(tabla).filter(f => cumpleFiltros(f, filtros));
  filas.sort((a, b) => b.__fila - a.__fila).forEach(f => {
    COLUMNAS_ARCHIVO.forEach(c => { if (f[c]) borrarArchivoPorUrl(f[c]); });
    if (tabla === 'reuniones' && f.evento_id) borrarEventoCalendario(f.evento_id);
    h.deleteRow(f.__fila);
  });
  return filas.map(f => Object.assign({}, f));
}

// ============================================================================
//  ARCHIVOS (Google Drive)
// ============================================================================

function carpetaRaiz() {
  const id = PropertiesService.getScriptProperties().getProperty('ID_CARPETA');
  if (!id) throw new Error('La plataforma no está instalada. Ejecute instalar().');
  return DriveApp.getFolderById(id);
}

function carpetaPara(ruta) {
  const partes = String(ruta || '').split('/').filter(Boolean);
  partes.pop(); // el último trozo es el nombre del archivo
  let carpeta = carpetaRaiz();
  partes.forEach(nombre => {
    const it = carpeta.getFoldersByName(nombre);
    carpeta = it.hasNext() ? it.next() : carpeta.createFolder(nombre);
  });
  return carpeta;
}

function urlPublicaDrive(archivo) {
  const id = archivo.getId();
  const tipo = String(archivo.getMimeType() || '');
  if (tipo.indexOf('image/') === 0) return 'https://lh3.googleusercontent.com/d/' + id;
  return 'https://drive.google.com/uc?export=download&id=' + id;
}

function crearArchivoPublico(ruta, blob) {
  const archivo = carpetaPara(ruta).createFile(blob);
  try {
    archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    console.error('No se pudo compartir el archivo: ' + err);
  }
  return archivo;
}

function registrarArchivo(ruta, archivo, url, urlAntigua) {
  const h = hoja('_archivos');
  const cab = cabeceras(h);
  const fila = { ruta: ruta, file_id: archivo.getId(), url: url, url_antigua: urlAntigua || '', created_at: new Date().toISOString() };
  h.getRange(h.getLastRow() + 1, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(c => aCelda(fila[c]))]);
}

function subirArchivo(ruta, nombre, tipo, base64) {
  if (!ruta || !base64) throw new Error('Falta el archivo');
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.MAX_MB * 1024 * 1024) throw new Error('El archivo supera ' + CONFIG.MAX_MB + ' MB');
  const nombreArchivo = String(ruta).split('/').pop() || nombre || 'archivo';
  const blob = Utilities.newBlob(bytes, tipo || 'application/octet-stream', nombreArchivo);
  const archivo = crearArchivoPublico(ruta, blob);
  const url = urlPublicaDrive(archivo);
  registrarArchivo(ruta, archivo, url, '');
  return { path: ruta, publicUrl: url, id: archivo.getId() };
}

function guardarDataUriEnDrive(dataUri, carpeta) {
  const m = String(dataUri).match(/^data:([^;,]+)?(;base64)?,(.*)$/);
  if (!m) return '';
  const tipo = m[1] || 'application/octet-stream';
  const ext = (tipo.split('/')[1] || 'bin').replace('jpeg', 'jpg');
  const ruta = carpeta + '/' + Date.now() + '_' + Utilities.getUuid().slice(0, 8) + '.' + ext;
  const bytes = m[2] ? Utilities.base64Decode(m[3]) : Utilities.newBlob(decodeURIComponent(m[3])).getBytes();
  const archivo = crearArchivoPublico(ruta, Utilities.newBlob(bytes, tipo, ruta.split('/').pop()));
  const url = urlPublicaDrive(archivo);
  registrarArchivo(ruta, archivo, url, '');
  return url;
}

function idDesdeUrlDrive(url) {
  const m = String(url || '').match(/(?:[?&]id=|\/d\/)([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : null;
}

function borrarArchivoPorUrl(url) {
  const id = idDesdeUrlDrive(url);
  if (!id) return;
  try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { console.error('No se pudo borrar ' + id + ': ' + err); }
}

function borrarArchivosPorRuta(rutas) {
  const registro = leerTabla('_archivos');
  rutas.forEach(r => {
    const f = registro.find(x => x.ruta === r);
    if (f && f.file_id) {
      try { DriveApp.getFileById(f.file_id).setTrashed(true); } catch (err) { /* ya no existe */ }
    }
  });
  return rutas;
}

/** Enlaces antiguos de Supabase escritos en la página → su nueva dirección en Drive. */
function traducirUrls(urls) {
  const registro = leerTabla('_archivos');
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

function correosDeInvitados(subcomite) {
  const personas = leerTabla(TABLA_PERSONAS).filter(p => p.nombre_completo && p.correo);
  const correos = personas.filter(p => {
    if (!subcomite) return true; // reunión general: toda la red
    const cod = String(p.codigo_acceso || '').toUpperCase();
    // Coordinación nacional siempre invitada; y los miembros del subcomité.
    return cod.indexOf('CN-') === 0 || cod.indexOf('PFN-') === 0 || String(p.subcomite || '') === String(subcomite);
  }).map(p => String(p.correo).trim()).filter(c => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
  return correos.filter((c, i) => correos.indexOf(c) === i);
}

function sumarUnaHora(hora) {
  const partes = String(hora || '10:00').split(':').map(Number);
  const total = (partes[0] || 0) * 60 + (partes[1] || 0) + 60;
  const h = Math.min(23, Math.floor(total / 60)), m = (h === 23 && total >= 24 * 60) ? 59 : total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function cuerpoEvento(fila) {
  const hora = fila.hora || '10:00';
  const horaFin = fila.hora_fin || sumarUnaHora(hora);
  return {
    summary: fila.titulo || 'Reunión CN-CPLP',
    description: (fila.descripcion ? fila.descripcion + '\n\n' : '') + 'Reunión convocada desde la Plataforma de la Comisión Nacional de la CPLP — Guinea Ecuatorial.',
    start: { dateTime: fila.fecha + 'T' + hora + ':00', timeZone: CONFIG.ZONA_HORARIA },
    end: { dateTime: fila.fecha + 'T' + horaFin + ':00', timeZone: CONFIG.ZONA_HORARIA }
  };
}

function servicioCalendario() {
  if (typeof Calendar === 'undefined') {
    throw new Error('Falta activar el servicio «Google Calendar API» en el editor de Apps Script (Servicios ＋).');
  }
  return Calendar;
}

/** Crea, cambia o quita la videollamada de una reunión al guardarla. */
function aplicarVideollamadaReunion(fila, anterior, originales) {
  const quiere = String(fila.videollamada || '') === 'si';
  const invitar = String(fila.invitar || '') === 'si';
  if (!fila.fecha) return;

  if (!quiere) {
    if (anterior && anterior.evento_id) borrarEventoCalendario(anterior.evento_id);
    fila.meet_link = null;
    fila.evento_id = null;
    return;
  }

  const cal = servicioCalendario();
  const ev = cuerpoEvento(fila);
  if (invitar) ev.attendees = correosDeInvitados(fila.subcomite).map(c => ({ email: c }));

  if (anterior && anterior.evento_id) {
    try {
      const actualizado = cal.Events.patch(ev, 'primary', anterior.evento_id, { sendUpdates: invitar ? 'all' : 'none' });
      fila.meet_link = actualizado.hangoutLink || anterior.meet_link;
      fila.evento_id = actualizado.id;
      return;
    } catch (err) {
      console.error('No se pudo actualizar el evento, se crea uno nuevo: ' + err);
    }
  }
  ev.conferenceData = { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  const creado = cal.Events.insert(ev, 'primary', { conferenceDataVersion: 1, sendUpdates: invitar ? 'all' : 'none' });
  fila.meet_link = creado.hangoutLink || '';
  fila.evento_id = creado.id;
}

function borrarEventoCalendario(eventoId) {
  try {
    servicioCalendario().Events.remove('primary', eventoId, { sendUpdates: 'all' });
  } catch (err) {
    console.error('No se pudo borrar el evento ' + eventoId + ': ' + err);
  }
}

/** Videollamada inmediata desde un grupo de Mensajería. */
function crearVideollamadaInstantanea(titulo, sesion) {
  const cal = servicioCalendario();
  const inicio = new Date();
  const fin = new Date(inicio.getTime() + 60 * 60 * 1000);
  const ev = {
    summary: titulo || 'Videollamada CN-CPLP',
    description: 'Videollamada iniciada por ' + (sesion.nombre_completo || sesion.codigo_acceso) + ' desde la Plataforma CN-CPLP.',
    start: { dateTime: inicio.toISOString() },
    end: { dateTime: fin.toISOString() },
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
  };
  const creado = cal.Events.insert(ev, 'primary', { conferenceDataVersion: 1, sendUpdates: 'none' });
  if (!creado.hangoutLink) throw new Error('Google no devolvió enlace de Meet');
  return { meet_link: creado.hangoutLink, evento_id: creado.id };
}

// ============================================================================
//  INSTALACIÓN
// ============================================================================

function instalar() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  if (props.getProperty('ID_HOJA')) {
    ss = SpreadsheetApp.openById(props.getProperty('ID_HOJA'));
  } else {
    ss = SpreadsheetApp.create(CONFIG.NOMBRE_HOJA);
    props.setProperty('ID_HOJA', ss.getId());
  }
  ss.setSpreadsheetTimeZone(CONFIG.ZONA_HORARIA);
  Object.keys(ESQUEMAS).forEach(t => hoja(t));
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
  const inicio = Date.now();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ID_HOJA')) instalar();

  // ---- Fase 1: datos ----
  if (props.getProperty('MIGRACION_DATOS') !== 'ok') {
    TABLAS_MIGRAR.forEach(t => {
      const filas = descargarTablaSupabase(t);
      escribirTablaCompleta(t, filas);
      Logger.log('Tabla «' + t + '»: ' + filas.length + ' filas copiadas.');
    });
    props.setProperty('MIGRACION_DATOS', 'ok');
  } else {
    Logger.log('Los datos ya estaban copiados; se continúa con los archivos.');
  }

  // ---- Fase 2: archivos ----
  const pendientes = urlsSupabasePendientes();
  Logger.log('Archivos por copiar: ' + pendientes.length);
  let copiados = 0, fallidos = 0;
  for (let i = 0; i < pendientes.length; i++) {
    if (Date.now() - inicio > 4.5 * 60 * 1000) {
      Logger.log('⏸ Pausa para no superar el tiempo máximo. Copiados ahora: ' + copiados +
        '. VUELVA A EJECUTAR migrarDesdeSupabase() para continuar.');
      return;
    }
    if (copiarArchivoSupabase(pendientes[i])) copiados++; else fallidos++;
  }

  // ---- Fase 3: sustituir enlaces antiguos por los nuevos ----
  sustituirEnlacesAntiguos();
  props.setProperty('MIGRACION_ARCHIVOS', 'ok');
  Logger.log('✅ MIGRACIÓN COMPLETADA. Archivos copiados en esta ejecución: ' + copiados +
    (fallidos ? ' — no se pudieron copiar: ' + fallidos + ' (vea los avisos de arriba)' : ''));
}

/** Por si hiciera falta empezar la migración desde cero (borra lo copiado de las tablas). */
function reiniciarMigracion() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty('MIGRACION_DATOS');
  props.deleteProperty('MIGRACION_ARCHIVOS');
  Logger.log('Listo. Ejecute de nuevo migrarDesdeSupabase().');
}

function descargarTablaSupabase(tabla) {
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

function escribirTablaCompleta(tabla, filas) {
  const h = hoja(tabla);
  let cab = ESQUEMAS[tabla].slice();
  filas.forEach(f => Object.keys(f).forEach(k => { if (cab.indexOf(k) === -1) cab.push(k); }));
  h.clear();
  h.getRange(1, 1, 1, cab.length).setNumberFormat('@').setValues([cab]).setFontWeight('bold');
  h.setFrozenRows(1);
  if (filas.length) {
    const matriz = filas.map(f => {
      const limpio = limpiarValores(f);
      return cab.map(c => aCelda(limpio[c]));
    });
    h.getRange(2, 1, matriz.length, cab.length).setNumberFormat('@').setValues(matriz);
  }
  // El contador de identificadores continúa desde el mayor id copiado.
  const maxId = filas.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
  PropertiesService.getScriptProperties().setProperty('SEQ_' + tabla, String(maxId));
}

function esUrlSupabase(v) {
  return typeof v === 'string' && v.indexOf(CONFIG.SUPABASE_URL + '/storage/') === 0;
}

function urlsSupabasePendientes() {
  const ya = {};
  leerTabla('_archivos').forEach(f => { if (f.url_antigua) ya[f.url_antigua] = true; });
  const todas = {};
  TABLAS_MIGRAR.forEach(t => {
    leerTabla(t).forEach(f => Object.keys(f).forEach(k => { if (esUrlSupabase(f[k])) todas[f[k]] = true; }));
  });
  URLS_EXTRA_MIGRAR.forEach(u => { todas[u] = true; });
  return Object.keys(todas).filter(u => !ya[u]);
}

function copiarArchivoSupabase(urlAntigua) {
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
    const archivo = crearArchivoPublico(ruta, blob);
    registrarArchivo(ruta, archivo, urlPublicaDrive(archivo), urlAntigua);
    return true;
  } catch (err) {
    Logger.log('⚠ Error con ' + ruta + ': ' + err);
    return false;
  }
}

function sustituirEnlacesAntiguos() {
  const mapa = {};
  leerTabla('_archivos').forEach(f => { if (f.url_antigua) mapa[f.url_antigua] = f.url; });
  TABLAS_MIGRAR.forEach(t => {
    const h = hoja(t);
    const n = h.getLastRow();
    const cab = cabeceras(h);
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
  const r = crearVideollamadaInstantanea('Prueba de videollamada CN-CPLP', { nombre_completo: 'Prueba' });
  Logger.log('✅ Google Meet funciona. Enlace de prueba: ' + r.meet_link);
  borrarEventoCalendario(r.evento_id);
}


// ============================================================================
//  VERSIÓN 2 — ENTRADA CON CORREO, ADMINISTRACIÓN, BANDEJA CPLP, PROYECTOS, PAÍSES
// ============================================================================

function guardarTextoGrandeEnDrive(texto) {
  const archivo = carpetaPara('proyectos-datos/x').createFile(Utilities.newBlob(texto, 'application/json', 'proyecto_' + Date.now() + '.json'));
  return archivo.getId();
}

function normalizarCorreo(c) { return String(c || '').trim().toLowerCase(); }

function personasPorCorreo(correo) {
  const c = normalizarCorreo(correo);
  if (!c) return [];
  return leerColumnas(TABLA_PERSONAS, ['codigo_acceso', 'nombre_completo', 'correo', 'correo_institucional', 'rol', 'subcomite'])
    .filter(f => normalizarCorreo(f.correo) === c || normalizarCorreo(f.correo_institucional) === c);
}

function pedirClave(correo) {
  const c = normalizarCorreo(correo);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) throw new Error('Escriba un correo electrónico válido.');
  const personas = personasPorCorreo(c);
  if (personas.length === 0) throw new Error('Este correo no está dado de alta en la plataforma. Pida a la Coordinación de la CN-CPLP que lo registre.');
  const cache = CacheService.getScriptCache();
  const envios = Number(cache.get('otp_env_' + c) || 0);
  if (envios >= 5) throw new Error('Ha pedido demasiadas claves. Espere unos minutos y vuelva a intentarlo.');
  const clave = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('otp_' + c, JSON.stringify({ clave: clave, intentos: 0 }), 600);
  cache.put('otp_env_' + c, String(envios + 1), 900);
  const p = personas[0];
  enviarCorreo(c, 'Su clave de acceso: ' + clave + ' — Plataforma CN-CPLP',
    plantillaCorreo('Clave de acceso',
      '<p>' + (p.nombre_completo ? 'Estimado/a ' + escaparHtmlServidor(p.nombre_completo) + ':' : 'Bienvenido/a:') + '</p>' +
      '<p>Su clave para entrar en la Plataforma de la Comisión Nacional de la CPLP es:</p>' +
      '<p style="font-size:30px;font-weight:700;letter-spacing:6px;color:#0A2540;margin:18px 0">' + clave + '</p>' +
      '<p style="color:#5B6B7F">Es válida durante 10 minutos. Si no la ha pedido usted, ignore este correo.</p>'), true);
  return { enviado: true, correo: c.replace(/(^.).*(@.*$)/, '$1•••$2') };
}

function verificarClave(correo, clave) {
  const c = normalizarCorreo(correo);
  const cache = CacheService.getScriptCache();
  const guardado = cache.get('otp_' + c);
  if (!guardado) throw new Error('La clave ha caducado. Pida una nueva.');
  const dato = JSON.parse(guardado);
  if (dato.intentos >= 5) { cache.remove('otp_' + c); throw new Error('Demasiados intentos. Pida una nueva clave.'); }
  if (String(clave || '').trim() !== dato.clave) {
    dato.intentos++; cache.put('otp_' + c, JSON.stringify(dato), 600);
    throw new Error('Clave incorrecta. Revise el correo e inténtelo de nuevo.');
  }
  cache.remove('otp_' + c);
  const persona = personasPorCorreo(c)[0];
  if (!persona) throw new Error('Este correo ya no está dado de alta.');
  const token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  const expira = new Date(Date.now() + DIAS_SESION * 86400000).toISOString();
  conBloqueo(() => {
    const h = hoja('_sesiones');
    const cab = cabeceras(h);
    const fila = { token: token, codigo: persona.codigo_acceso, correo: c, creado: new Date().toISOString(), expira: expira };
    h.getRange(h.getLastRow() + 1, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(k => aCelda(fila[k]))]);
  });
  cache.put('tok_' + token, persona.codigo_acceso, 21600);
  const completa = leerTabla(TABLA_PERSONAS).find(f => String(f.codigo_acceso) === String(persona.codigo_acceso));
  return { token: token, persona: Object.assign({}, completa) };
}

function codigoDeToken(token) {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('tok_' + token);
  if (enCache) return enCache;
  const fila = leerTabla('_sesiones').find(f => f.token === token);
  if (!fila || (fila.expira && fila.expira < new Date().toISOString())) return null;
  cache.put('tok_' + token, fila.codigo, 21600);
  return fila.codigo;
}

function cerrarSesionServidor(token) {
  if (!token) return true;
  CacheService.getScriptCache().remove('tok_' + token);
  conBloqueo(() => {
    const h = hoja('_sesiones');
    leerTabla('_sesiones').filter(f => f.token === token).sort((a, b) => b.__fila - a.__fila).forEach(f => h.deleteRow(f.__fila));
  });
  return true;
}

// ---------- Correos ----------

function escaparHtmlServidor(t) {
  return String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function urlPlataforma() {
  try { return ScriptApp.getService().getUrl() || 'https://tinyurl.com/CNCPLP-GE'; } catch (e) { return 'https://tinyurl.com/CNCPLP-GE'; }
}

function plantillaCorreo(titulo, cuerpoHtml) {
  return '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #E3E8EF;border-radius:10px;overflow:hidden">' +
    '<div style="background:#0A2540;color:#fff;padding:18px 22px"><div style="font-size:12px;opacity:.75">Comisión Nacional de la CPLP · Guinea Ecuatorial</div>' +
    '<div style="font-size:19px;font-weight:700;margin-top:4px">' + escaparHtmlServidor(titulo) + '</div></div>' +
    '<div style="height:4px;background:linear-gradient(90deg,#1E8A4C 33%,#fff 33%,#fff 66%,#C8312B 66%)"></div>' +
    '<div style="padding:20px 22px;font-size:14px;line-height:1.55;color:#0f1c2d">' + cuerpoHtml +
    '<p style="margin-top:22px"><a href="https://tinyurl.com/CNCPLP-GE" style="background:#0A2540;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Abrir la plataforma</a></p></div>' +
    '<div style="background:#F4F6FA;padding:12px 22px;font-size:11px;color:#5B6B7F">Oficina de la Lusofonía — Ministerio de Asuntos Exteriores, Cooperación Internacional y Diáspora</div></div>';
}

/** Envía un correo si queda cuota diaria (Gmail gratuito: unos 100 al día). */
function enviarCorreo(para, asunto, html, obligatorio) {
  try {
    const restante = MailApp.getRemainingDailyQuota();
    if (restante < (obligatorio ? 1 : 15)) { console.warn('Sin cuota de correo para: ' + asunto); if (obligatorio) throw new Error('Se ha agotado el cupo diario de correos de Google. Inténtelo mañana.'); return false; }
    MailApp.sendEmail({ to: para, subject: asunto, htmlBody: html, name: 'Plataforma CN-CPLP' });
    return true;
  } catch (err) {
    if (obligatorio) throw err;
    console.error(err); return false;
  }
}

function correosDeGrupos(grupos) {
  const personas = leerTabla(TABLA_PERSONAS).filter(p => p.correo);
  const lista = personas.filter(p => {
    const c = String(p.codigo_acceso || '').toUpperCase();
    return grupos.some(g => g === String(p.subcomite || '') || (g === 'ML' && c.indexOf('ML-') === 0) || (g === 'CS' && c.indexOf('CS-') === 0));
  }).map(p => normalizarCorreo(p.correo));
  return lista.filter((c, i) => c && lista.indexOf(c) === i);
}

function invitarPersona(codigo, sesion) {
  if (!esCoordinacion(sesion.codigo_acceso)) throw new Error('Solo la coordinación');
  const p = leerTabla(TABLA_PERSONAS).find(f => String(f.codigo_acceso).toUpperCase() === String(codigo).toUpperCase());
  if (!p || !p.correo) throw new Error('Esta persona no tiene correo registrado');
  enviarCorreo(p.correo, 'Invitación a la Plataforma de la Comisión Nacional de la CPLP',
    plantillaCorreo('Invitación a la plataforma',
      '<p>' + (p.nombre_completo ? 'Estimado/a ' + escaparHtmlServidor(p.nombre_completo) : 'Estimado/a') + ':</p>' +
      '<p>La Coordinación de la Comisión Nacional de la CPLP le ha dado de alta en la plataforma de coordinación como <b>' + escaparHtmlServidor(p.rol || '') + '</b>.</p>' +
      '<p>Para entrar, abra el enlace, escriba este correo (<b>' + escaparHtmlServidor(p.correo) + '</b>) y le enviaremos una clave de 6 cifras. No necesita contraseña.</p>' +
      '<p>Enlace: <b>tinyurl.com/CNCPLP-GE</b></p>'), true);
  return true;
}

// ---------- Bandeja CPLP (correo entrante) ----------

function importarCorreoCPLP() {
  const etiqueta = GmailApp.getUserLabelByName('Plataforma-importado') || GmailApp.createLabel('Plataforma-importado');
  const hilos = GmailApp.search('in:inbox -label:Plataforma-importado newer_than:60d', 0, 25);
  let nuevos = 0;
  const yaIds = {};
  leerColumnas('bandeja', ['gmail_id']).forEach(f => { yaIds[f.gmail_id] = true; });
  hilos.forEach(hilo => {
    hilo.getMessages().forEach(m => {
      const de = m.getFrom();
      if (/calendar-notification|mailer-daemon|no-reply@accounts\.google|noreply-apps-scripts/i.test(de)) return;
      if (yaIds[m.getId()]) return;
      const adjuntos = [];
      m.getAttachments({ includeInlineImages: false }).forEach(a => {
        if (a.getSize() > 25 * 1024 * 1024) return;
        const ruta = 'bandeja/' + m.getId() + '/' + a.getName().replace(/[\\/]/g, '_');
        const archivo = crearArchivoPublico(ruta, a.copyBlob());
        adjuntos.push({ nombre: a.getName(), url: urlPublicaDrive(archivo) });
      });
      conBloqueo(() => insertar('bandeja', {
        gmail_id: m.getId(), fecha: m.getDate().toISOString(), remitente: de, asunto: m.getSubject() || '(sin asunto)',
        cuerpo: (m.getPlainBody() || '').substring(0, 30000), adjuntos: JSON.stringify(adjuntos), estado: 'sin_repartir'
      }));
      nuevos++;
    });
    hilo.addLabel(etiqueta);
  });
  if (nuevos > 0) {
    const coord = leerTabla(TABLA_PERSONAS).filter(p => p.correo && veTodo(p.codigo_acceso)).map(p => p.correo);
    if (coord.length) enviarCorreo(coord.join(','), 'Bandeja CPLP: ' + nuevos + ' correo(s) nuevo(s) por repartir',
      plantillaCorreo('Nuevos correos en la Bandeja CPLP', '<p>Han llegado <b>' + nuevos + '</b> correo(s) nuevo(s) del Secretariado Ejecutivo y otros remitentes de la CPLP. Entre en la plataforma para repartirlos a los subcomités.</p>'));
  }
  return { nuevos: nuevos };
}

function bandejaRepartir(id, asignado, plazo, notas, sesion) {
  if (!esCoordinacion(sesion.codigo_acceso)) throw new Error('Solo la coordinación puede repartir');
  const grupos = (Array.isArray(asignado) ? asignado : String(asignado || '').split(',')).filter(Boolean);
  const r = actualizar('bandeja', { asignado_a: grupos.join(','), plazo: plazo || '', notas: notas || '', estado: 'repartido',
    repartido_por: sesion.nombre_completo || sesion.codigo_acceso, repartido_el: new Date().toISOString() }, [['eq', 'id', id]], sesion)[0];
  const destinos = correosDeGrupos(grupos);
  if (destinos.length && r) {
    enviarCorreo(destinos.join(','), 'CPLP — asunto asignado a su subcomité: ' + r.asunto,
      plantillaCorreo('Nuevo asunto de la CPLP para su subcomité',
        '<p>La Coordinación le ha asignado el siguiente asunto:</p><p style="font-size:15px"><b>' + escaparHtmlServidor(r.asunto) + '</b></p>' +
        (plazo ? '<p>Plazo de respuesta: <b>' + escaparHtmlServidor(plazo) + '</b></p>' : '') +
        (notas ? '<p>Indicaciones: ' + escaparHtmlServidor(notas) + '</p>' : '') +
        '<p>Consulte el correo completo y sus adjuntos en la Bandeja CPLP de la plataforma.</p>'));
  }
  return r;
}

function bandejaEstado(id, estado, notas, sesion) {
  const fila = leerTabla('bandeja').find(f => String(f.id) === String(id));
  if (!fila) throw new Error('No encontrado');
  if (filtrarVisibles('bandeja', [fila], sesion).length === 0) throw new Error('No tiene acceso a este asunto');
  const cambios = { estado: estado };
  if (notas) cambios.notas = (fila.notas ? fila.notas + '\n' : '') + '[' + (sesion.nombre_completo || sesion.codigo_acceso) + '] ' + notas;
  return actualizar('bandeja', cambios, [['eq', 'id', id]], sesion)[0];
}

function avisarEquipoProyecto(id, nuevos, sesion) {
  const pr = leerTabla('proyectos').find(f => String(f.id) === String(id));
  if (!pr) return false;
  const personas = leerTabla(TABLA_PERSONAS).filter(p => p.correo && nuevos.map(String).indexOf(String(p.codigo_acceso)) !== -1);
  if (!personas.length) return false;
  enviarCorreo(personas.map(p => p.correo).join(','), 'Le han incluido en el equipo de redacción: ' + pr.titulo,
    plantillaCorreo('Equipo de redacción de un proyecto CPLP',
      '<p>' + escaparHtmlServidor(sesion.nombre_completo || '') + ' le ha incluido en el equipo que redacta:</p><p style="font-size:15px"><b>' + escaparHtmlServidor(pr.titulo || '') + '</b></p>' +
      '<p>Entre en la pestaña «Proyectos y actividades» de la plataforma para trabajar en la propuesta, sus documentos y su grupo de mensajes.</p>'));
  return true;
}

// ---------- Instalación de la versión 2 ----------

function instalarVersion2() {
  instalar();
  Object.keys(ESQUEMAS).forEach(t => hoja(t));
  // Cargos: Embajador Adjunto y los dos Coordinadores (antes Puntos Focales Nacionales).
  const personas = leerTabla(TABLA_PERSONAS);
  const h = hoja(TABLA_PERSONAS);
  const cab = cabeceras(h);
  personas.forEach(p => {
    const c = String(p.codigo_acceso || '').toUpperCase();
    if (c.indexOf('PFN-') === 0 && /punto focal nacional/i.test(String(p.rol || ''))) {
      h.getRange(p.__fila, cab.indexOf('rol') + 1).setNumberFormat('@').setValue('Coordinador/a de la Comisión Nacional');
    }
    if (p.correo) h.getRange(p.__fila, cab.indexOf('correo') + 1).setNumberFormat('@').setValue(normalizarCorreo(p.correo));
  });
  if (!personas.some(p => String(p.codigo_acceso).toUpperCase() === 'EA-001')) {
    insertar(TABLA_PERSONAS, { codigo_acceso: 'EA-001', rol: 'Embajador Adjunto', subcomite: 'GENERAL' });
  }
  if (leerTabla('paises').length === 0) sembrarPaises();
  // Revisión automática del correo cada 15 minutos.
  const yaHay = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'importarCorreoCPLP');
  if (!yaHay) ScriptApp.newTrigger('importarCorreoCPLP').timeBased().everyMinutes(15).create();
  Logger.log('✅ VERSIÓN 2 INSTALADA. Correos que quedan hoy: ' + MailApp.getRemainingDailyQuota());
  const sinCorreo = leerTabla(TABLA_PERSONAS).filter(p => !p.correo).length;
  Logger.log('Cargos sin correo asignado todavía: ' + sinCorreo + ' (asígnelos en la pestaña Administración).');
}

function sembrarPaises() {
  PAISES_CPLP.forEach((p, i) => insertar('paises', {
    codigo: p.codigo, orden: i + 1, nombre: p.nombre, nombre_pt: p.nombre_pt, bandera: p.bandera, capital: p.capital,
    datos: JSON.stringify(p.datos), actualizado: '2026-12-16'
  }));
}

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
