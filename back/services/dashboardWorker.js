const pool = require('../config/db');
const { cache } = require('./cacheService');
const websocketService = require('./websocketService');

let isRefreshing = false; // Un semáforo para evitar refrescos concurrentes
let previousStateData = null; // Guardar estado anterior para detectar cambios

/**
 * La función principal que realiza el trabajo pesado.
 * Obtiene datos agregados de la BD (aprovechando el motor SQL en vez de traer
 * millones de filas a memoria de Node) y actualiza el caché con TTL para evitar
 * claves huérfanas permanentes.
 */
async function refreshDashboardCache() {
  if (isRefreshing) {
    // Refresh already in progress; skipping
    return;
  }
  // Starting dashboard cache refresh
  isRefreshing = true;

  // TTL para las claves del worker (evita claves permanentes sin expiración)
  const WORKER_TTL = 300; // 5 minutos

  try {
    // 1. Agregaciones en SQL (una sola consulta por dimensión, sin traer
    //    millones de filas a memoria de Node). Esto reduce drásticamente el uso
    //    de memoria y el tiempo de respuesta del refresco.
    const [stateResult, municipalityResult, totalResult] = await Promise.all([
      pool.query(`
        SELECT estado, COUNT(*)::integer AS total
        FROM rm_circulos_remoto
        GROUP BY estado
        ORDER BY estado
      `),
      pool.query(`
        SELECT estado, municipio, COUNT(*)::integer AS total
        FROM rm_circulos_remoto
        GROUP BY estado, municipio
        ORDER BY estado, municipio
      `),
      pool.query('SELECT COUNT(*)::integer AS total FROM rm_circulos_remoto'),
    ]);

    const circulosPorEstado = {};
    for (const row of stateResult.rows) {
      circulosPorEstado[row.estado] = Number(row.total);
    }

    const circulosPorMunicipio = {};
    for (const row of municipalityResult.rows) {
      const key = `${row.estado}|${row.municipio}`;
      circulosPorMunicipio[key] = Number(row.total);
    }

    const totalCirculos = Number(totalResult.rows[0]?.total || 0);

    // 2. Detectar cambios puntuales comparando con estado anterior
    if (previousStateData) {
      const changedStates = [];
      for (const estado in circulosPorEstado) {
        if (circulosPorEstado[estado] !== previousStateData[estado]) {
          changedStates.push({
            estado,
            newValue: circulosPorEstado[estado],
            oldValue: previousStateData[estado] || 0,
          });
        }
      }
      // Emitir eventos granulares para cada estado que cambió
      changedStates.forEach(change => {
        websocketService.broadcast({
          event: 'state_updated',
          payload: {
            estado: change.estado,
            circulos_certificados: change.newValue,
          },
        });
      });
    }

    // 3. Sobrescribir los datos en el caché con TTL (evita claves permanentes)
    await Promise.all([
      cache.set('dashboard:by-state', circulosPorEstado, WORKER_TTL),
      cache.set('dashboard:by-municipality', circulosPorMunicipio, WORKER_TTL),
      cache.set('dashboard:total', totalCirculos, WORKER_TTL),
    ]);

    previousStateData = { ...circulosPorEstado }; // Guardar para próxima comparación

    // 4. Notificar al frontend que los datos están listos
    websocketService.broadcast({ event: 'data_updated' });

  } catch (error) {
    console.error('[Worker] Error durante el refresco del caché:', error);
  } finally {
    isRefreshing = false; // Liberar el semáforo
  }
}

module.exports = {
  refreshDashboardCache,
};
