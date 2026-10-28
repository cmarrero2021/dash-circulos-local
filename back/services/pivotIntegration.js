// back/services/pivotIntegration.js
// Envuelve createPivotBackend del paquete dash-pivot y conecta su hook
// de permisos con las funciones de permisos geograficos existentes.
// El resto del servidor (routes, resolvers, servicios) sigue igual.
const { createPivotBackend } = require('dash-pivot');
const {
  buildPriorizadosPermissionClause,
  buildRegistrosPermissionClause,
} = require('./dashboardService');

// Adapta el formato del host ({ permClause, permParams, nextParamIndex })
// al contrato del hook del paquete ({ clause, params, nextParamIndex }).
function toHook(perm) {
  return {
    clause: perm.permClause || '',
    params: perm.permParams || [],
    nextParamIndex: perm.nextParamIndex || 1,
  };
}

module.exports = function initPivotIntegration({ pool }) {
  const pivot = createPivotBackend({ pool });

  // Mapear source_key -> funcion de permiso del host.
  // Cualquier fuente no registrada devuelve WHERE 1=0 (acceso denegado).
  pivot.setPermissionHook(async ({ userId, source }) => {
    if (source === 'priorizados') {
      return toHook(await buildPriorizadosPermissionClause(userId));
    }
    if (source === 'registros') {
      return toHook(await buildRegistrosPermissionClause(userId));
    }
    // Fuente desconocida: denegar todo
    return { clause: 'WHERE 1 = 0', params: [], nextParamIndex: 1 };
  });

  return pivot;
};
