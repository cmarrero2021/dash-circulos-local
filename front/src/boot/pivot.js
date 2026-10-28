// src/boot/pivot.js
// Configura el paquete dash-pivot con la instancia de axios del proyecto.
// Debe ejecutarse ANTES de que cualquier componente del paquete use el store.
import { boot } from 'quasar/wrappers';
import { configurePivotApi } from 'dash-pivot/frontend';
import { api } from 'boot/axios';

export default boot(() => {
  configurePivotApi(api, { basePath: '/pivot' });
});
