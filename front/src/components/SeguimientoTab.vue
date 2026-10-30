<template>
  <div class="row q-col-gutter-md">
    <!-- Indicadores Principales -->
    <template v-if="!localManualStateFilter">
      <div v-for="indicator in seguimientoIndicators" :key="indicator.label" class="col-12 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="row items-center no-wrap">
              <div class="col">
                <div class="text-subtitle2 text-grey-8">{{ indicator.label }}</div>
                <div class="text-h5 text-weight-bold">
                  {{ indicator.value }}
                  <q-icon :name="indicator.icon" :color="indicator.color" size="sm" />
                </div>
              </div>
            </div>
          </q-card-section>
        </q-card>
      </div>
    </template>

    <!-- Tabla de Indicadores por Estado -->
    <div class="col-12">
      <q-card flat bordered class="seg-state-indicators-card">
        <q-card-section>
          <q-inner-loading :showing="isStateIndicatorsLoading">
            <q-spinner-dots size="40px" color="deep-purple" />
          </q-inner-loading>
          <DataVisualizer
            v-show="!isStateIndicatorsLoading"
            title="Indicadores por Estado"
            type="table"
            :data="filteredStateIndicators"
            row-key="estado_id"
            :column-map="stateIndicatorColumnMap"
            :height="stateIndicatorsHeight"
            class="seg-state-indicators-table"
            @update:height="val => stateIndicatorsHeight = val"
          />
        </q-card-section>
      </q-card>
    </div>

    <!-- Par: Certificaciones Diarias (Gráfico) -->
    <div class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="CERTIFICACIONES DIARIAS"
          :data="dailyCertifications"
          type="line"
          row-key="fecha"
          :column-map="{ label: 'fecha', value: 'certificaciones' }"
          :height="dailyCertificationsHeight"
        />
      </q-card>
    </div>

    <!-- Par: Certificaciones Diarias (Tabla) -->
    <div class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="Certificaciones Diarias"
          :data="dailyCertifications"
          type="table"
          row-key="fecha"
          :column-map="{ label: 'fecha', labelHeader: 'Fecha', value: 'certificaciones' }"
          :pagination="{ rowsPerPage: 13 }"
        />
      </q-card>
    </div>

    <!-- Gráfica Donut: Círculos (cuando hay filtro de estado) -->
    <div v-if="showDonutCharts" class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="CÍRCULOS - Certificados vs Faltante"
          :data="[
            { label: 'Certificados', value: circlesDonutData[0] },
            { label: 'Faltante', value: circlesDonutData[1] }
          ]"
          type="donut"
          row-key="label"
          :column-map="{ label: 'label', value: 'value' }"
        />
      </q-card>
    </div>

    <!-- Gráfico Barras: Círculos Cumplimiento vs Meta -->
    <div v-if="!showDonutCharts" class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="CÍRCULOS CUMPLIMIENTO vs META"
          :data="circlesByState"
          type="bar"
          row-key="estado"
          :column-map="{
            label: 'estado',
            value: [
              { name: 'Círculos Certificados', key: 'circulos_certificados' },
              { name: 'Meta de Círculos', key: 'meta_circulos' }
            ]
          }"
          stacked
        />
      </q-card>
    </div>

    <!-- Gráfica Donut: Participantes (cuando hay filtro de estado) -->
    <div v-if="showDonutCharts" class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="PARTICIPANTES - Certificados vs Faltante"
          :data="[
            { label: 'Certificados', value: participantsDonutData[0] },
            { label: 'Faltante', value: participantsDonutData[1] }
          ]"
          type="donut"
          row-key="label"
          :column-map="{ label: 'label', value: 'value' }"
        />
      </q-card>
    </div>

    <!-- Gráfico Barras: Participantes Cumplimiento vs Meta -->
    <div v-if="!showDonutCharts" class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="PARTICIPANTES CUMPLIMIENTO vs META"
          :data="circlesByState"
          type="bar"
          row-key="estado"
          :column-map="{
            label: 'estado',
            value: [
              { name: 'Participantes Certificados', key: 'participantes_certificados' },
              { name: 'Meta de Participantes', key: 'meta_participantes' }
            ]
          }"
          stacked
        />
      </q-card>
    </div>

    <!-- Tabla: Participantes por Estado -->
    <div class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="Participantes por Estado"
          :data="circlesByState"
          type="table"
          row-key="estado"
          :column-map="{
            label: 'estado',
            labelHeader: 'Estado',
            value: [
              { name: 'Participantes Certificados', key: 'participantes_certificados' },
              { name: 'Meta de Participantes', key: 'meta_participantes' }
            ]
          }"
        />
      </q-card>
    </div>

    <!-- Tabla: Círculos por Estado -->
    <div class="col-12 col-md-6">
      <q-card flat bordered style="min-height: 425px;">
        <q-inner-loading :showing="isLoading">
          <q-spinner-dots size="50px" color="deep-purple" />
        </q-inner-loading>
        <DataVisualizer
          v-show="!isLoading"
          title="Círculos por Estado"
          :data="circlesByState"
          type="table"
          row-key="estado"
          :column-map="{
            label: 'estado',
            labelHeader: 'Estado',
            value: [
              { name: 'Círculos Certificados', key: 'circulos_certificados' },
              { name: 'Meta de Círculos', key: 'meta_circulos' }
            ]
          }"
        />
      </q-card>
    </div>

    <!-- Tabla: Círculos por Estado / Municipio -->
    <div class="col-12">
      <q-card flat bordered style="min-height: 250px;">
        <q-card-section class="row items-center q-col-gutter-md">
          <div class="col">
            <div class="text-h6">CÍRCULOS POR ESTADO Y MUNICIPIO</div>
            <div class="text-subtitle2">Fecha: {{ currentDate }}</div>
          </div>
          <div class="col-12 col-md-3">
            <q-select
              v-model="estadoFilter"
              clearable
              outlined
              dense
              label="Estado"
              :options="estadoOptions"
            />
          </div>
          <div class="col-12 col-md-4">
            <q-select
              v-model="municipioFilter"
              v-model:input-value="municipioInput"
              multiple
              clearable
              outlined
              dense
              use-input
              input-debounce="300"
              label="Municipio (autocompletar)"
              :options="municipioOptions"
              :disable="!estadoFilter"
              map-options
              emit-value
            />
          </div>
          <div class="col-auto">
            <q-btn color="grey-7" round flat icon="more_vert">
              <q-menu cover auto-close>
                <q-list style="min-width: 150px">
                  <q-item clickable @click="exportMunicipios('xlsx')">
                    <q-item-section avatar><q-icon name="description" /></q-item-section>
                    <q-item-section>Exportar a XLSX</q-item-section>
                  </q-item>
                  <q-item clickable @click="exportMunicipios('csv')">
                    <q-item-section avatar><q-icon name="toc" /></q-item-section>
                    <q-item-section>Exportar a CSV</q-item-section>
                  </q-item>
                  <q-item clickable @click="exportMunicipios('json')">
                    <q-item-section avatar><q-icon name="code" /></q-item-section>
                    <q-item-section>Exportar a JSON</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-btn>
          </div>
        </q-card-section>

        <q-separator />

        <q-card-section>
          <q-inner-loading :showing="isLoading">
            <q-spinner-dots size="30px" color="deep-purple" />
          </q-inner-loading>
          <q-table
            v-model:pagination="municipioPagination"
            :rows="municipioTableRows"
            :columns="municipioTableColumns"
            :row-key="row => `seg_${row.estado}__${row.municipio}`"
            flat
            dense
          />
        </q-card-section>
      </q-card>
    </div>

    <!-- Tabla: Círculos por Estado / Municipio / Parroquia -->
    <div class="col-12">
      <SeguimientoParroquiaTable title="CÍRCULOS POR ESTADO, MUNICIPIO Y PARROQUIA" />
    </div>

    <!-- Tabla: Círculos por Estado / Municipio / Parroquia / Comuna -->
    <div class="col-12">
      <SeguimientoComunaParroquiaTable title="CÍRCULOS POR ESTADO, MUNICIPIO, PARROQUIA Y COMUNA" />
    </div>
  </div>
</template>

<script setup>
import { onMounted, computed, ref, watch } from 'vue';
import { useDashboardStore } from 'stores/dashboard-store';
import { useAuthStore } from 'stores/auth-store';
import { storeToRefs } from 'pinia';
import DataVisualizer from 'components/DataVisualizer.vue';
import SeguimientoParroquiaTable from 'components/SeguimientoParroquiaTable.vue';
import SeguimientoComunaParroquiaTable from 'components/SeguimientoComunaParroquiaTable.vue';
import { utils, writeFile } from 'xlsx';
import { exportFile } from 'quasar';

// ─── Props ─────────────────────────────────────────────────────────────────────
// El filtro del mapa se pasa desde IndexPage para mantener independencia
const props = defineProps({
  manualStateFilter: {
    type: [Number, String],
    default: null,
  },
});

// ─── Stores ────────────────────────────────────────────────────────────────────
const dashboardStore = useDashboardStore();
const authStore = useAuthStore();

const {
  indicators: rawIndicators,
  circlesByState,
  circlesByMunicipio,
  stateIndicators,
  dailyCertifications,
  isLoading,
  isStateIndicatorsLoading,
} = storeToRefs(dashboardStore);

// ─── Estado local ──────────────────────────────────────────────────────────────
const currentDate = ref(new Date().toLocaleDateString('es-ES'));
const stateIndicatorsHeight = ref(425);
const dailyCertificationsHeight = ref(425);
const estadoFilter = ref(null);
const municipioInput = ref('');
const municipioFilter = ref([]);
const municipioPagination = ref({ rowsPerPage: 15 });

// El filtro del mapa de este tab es independiente del de Círculos
const localManualStateFilter = computed(() => props.manualStateFilter ?? null);

const isAdmin = computed(() => authStore.user?.role === 'Administrador');
const allowedStateIds = computed(() => authStore.allowedStates);

// ─── Helpers ───────────────────────────────────────────────────────────────────
const getTimestamp = () => new Date().toISOString().replace(/[:.]/g, '-');

const formatNumber = (value) => {
  const num = Number(value);
  if (Number.isNaN(num)) return value ?? '0';
  return new Intl.NumberFormat('de-DE').format(Math.round(num));
};

const fmtVal = (val) => {
  if (val === null || val === undefined || val === '') return '0';
  let s = String(val).trim().replace(/\s+/g, '');
  if (s.includes('.') && s.includes(',')) {
    s = s.indexOf('.') < s.indexOf(',') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes('.')) {
    const dotCount = (s.match(/\./g) || []).length;
    if (dotCount > 1 || (s.split('.')[1] || '').length === 3) s = s.replace(/\./g, '');
  } else if (s.includes(',')) {
    const commaCount = (s.match(/,/g) || []).length;
    if (commaCount > 1 || (s.split(',')[1] || '').length === 3) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }
  const num = Number(s);
  if (Number.isNaN(num)) return String(val);
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const [intPart, decPart] = String(abs).split('.');
  const intWithDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return sign + intWithDots + (decPart ? ',' + decPart : '');
};

// ─── Computed: indicadores ─────────────────────────────────────────────────────
const seguimientoIndicators = computed(() => {
  const data = rawIndicators.value || {};
  return [
    { label: 'Meta', value: fmtVal(data.meta), icon: 'flag', color: 'blue-grey-8' },
    { label: 'Acumulado', value: fmtVal(data.acumulado), icon: 'leaderboard', color: 'green-7' },
    { label: 'Diferencia', value: fmtVal(data.diferencia), icon: 'trending_down', color: 'red-7' },
    { label: 'Días Faltantes', value: data.dias_faltantes || 0, icon: 'calendar_today', color: 'orange-8' },
    { label: 'Promedio Diario', value: fmtVal(data.promedio_diario), icon: 'bar_chart', color: 'teal-7' },
    { label: 'Total de Participantes', value: fmtVal(data.participantes), icon: 'groups', color: 'orange' },
    { label: 'Promedio Integrantes/Círculo', value: fmtVal(data.promedio), icon: 'people_alt', color: 'teal' },
  ];
});

// ─── Computed: donuts ──────────────────────────────────────────────────────────
const showDonutCharts = computed(() => {
  if (localManualStateFilter.value) return true;
  if (!isAdmin.value && allowedStateIds.value?.length === 1) return true;
  return false;
});

const circlesDonutData = computed(() => {
  const data = circlesByState.value[0] || {};
  const certificados = Number(data.circulos_certificados || 0);
  const meta = Number(data.meta_circulos || 0);
  return [certificados, Math.max(0, meta - certificados)];
});

const participantsDonutData = computed(() => {
  const data = circlesByState.value[0] || {};
  const certificados = Number(data.participantes_certificados || 0);
  const meta = Number(data.meta_participantes || 0);
  return [certificados, Math.max(0, meta - certificados)];
});

// ─── Computed: state indicators ────────────────────────────────────────────────
const filteredStateIndicators = computed(() => {
  if (!localManualStateFilter.value) return stateIndicators.value;
  return stateIndicators.value.filter(
    row => Number(row.estado_id) === Number(localManualStateFilter.value)
  );
});

const stateIndicatorColumnMap = computed(() => ({
  label: 'estado_nombre',
  labelHeader: 'Estado',
  value: [
    { name: 'Meta', key: 'meta' },
    { name: 'Acumulado', key: 'acumulado' },
    { name: 'Diferencia', key: 'diferencia' },
    { name: 'Promedio Necesario', key: 'promedio_necesario' },
    { name: 'Promedio Diario', key: 'promedio_diario' },
    { name: 'Participantes', key: 'participantes' },
    { name: 'Promedio Integrantes/Círculo', key: 'promedio' },
  ],
}));

// ─── Computed: municipio table ─────────────────────────────────────────────────
const estadoOptions = computed(() => {
  const set = new Set();
  (circlesByState.value || []).forEach(r => {
    if (!r?.estado) return;
    if (isAdmin.value) { set.add(r.estado); return; }
    const allowed = allowedStateIds.value || [];
    if (!allowed.length) return;
    const stateId = r.estado_id ?? r.estadoId ?? null;
    if (stateId && allowed.includes(stateId)) set.add(r.estado);
  });
  return Array.from(set).sort();
});

watch(estadoFilter, (val) => {
  if (val) {
    dashboardStore.fetchCirclesByMunicipios({ estado: val });
  } else {
    dashboardStore.fetchCirclesByMunicipios();
    municipioInput.value = '';
    municipioFilter.value = [];
  }
});

const municipioOptions = computed(() => {
  if (!estadoFilter.value) return [];
  const key = String(estadoFilter.value).toUpperCase();
  const set = new Set();
  (circlesByMunicipio.value || [])
    .filter(r => r?.estado && String(r.estado).toUpperCase() === key)
    .forEach(r => { if (r?.municipio) set.add(r.municipio); });
  return Array.from(set).sort();
});

const municipioTableRows = computed(() => {
  let rows = (circlesByMunicipio.value || []).slice();
  if (estadoFilter.value) {
    const key = String(estadoFilter.value).toUpperCase();
    rows = rows.filter(r => r?.estado && String(r.estado).toUpperCase() === key);
  }
  if (Array.isArray(municipioFilter.value) && municipioFilter.value.length > 0) {
    const sel = municipioFilter.value.map(v => String(v).toUpperCase());
    rows = rows.filter(r => sel.includes((r.municipio || '').toUpperCase()));
  } else if (municipioInput.value?.length > 0) {
    const q = String(municipioInput.value).toUpperCase();
    rows = rows.filter(r => (r.municipio || '').toUpperCase().includes(q));
  }
  return rows;
});

const municipioTableColumns = computed(() => [
  { name: 'estado', label: 'Estado', field: 'estado', align: 'left' },
  { name: 'municipio', label: 'Municipio', field: 'municipio', align: 'left' },
  { name: 'avance', label: 'Avance', field: 'avance', align: 'right', format: v => formatNumber(v) },
]);

// ─── Exportar municipios ───────────────────────────────────────────────────────
const exportMunicipios = (format) => {
  const filename = `seguimiento_municipios_${getTimestamp()}`;
  const data = municipioTableRows.value.map(r => ({
    Estado: r.estado,
    Municipio: r.municipio,
    Avance: r.avance,
  }));
  if (!data.length) return;
  if (format === 'xlsx') {
    const ws = utils.json_to_sheet(data);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, 'Datos');
    writeFile(wb, `${filename}.xlsx`);
  } else if (format === 'csv') {
    const csv = [Object.keys(data[0]).join(',')]
      .concat(data.map(row => Object.values(row).join(','))).join('\r\n');
    exportFile(`${filename}.csv`, csv, 'text/csv');
  } else if (format === 'json') {
    exportFile(`${filename}.json`, JSON.stringify(data, null, 2), 'application/json');
  }
};

// ─── Lifecycle ─────────────────────────────────────────────────────────────────
onMounted(() => {
  // Reutiliza datos ya cargados en el store; solo dispara si el store está vacío.
  if (!circlesByState.value.length) dashboardStore.fetchCirclesByState();
  if (!stateIndicators.value.length) dashboardStore.fetchStateIndicators();
  if (!dailyCertifications.value.length) dashboardStore.fetchDailyCertifications();
  if (!circlesByMunicipio.value.length) dashboardStore.fetchCirclesByMunicipios();
  if (!rawIndicators.value || !Object.keys(rawIndicators.value).length) {
    dashboardStore.fetchIndicators();
  }
});
</script>

<style scoped>
.seg-state-indicators-card {
  background: #ffffff;
}

.seg-state-indicators-table :deep(tbody tr) {
  transition: background-color 0.4s ease, box-shadow 0.4s ease;
}

.seg-state-indicators-table :deep(tbody tr.row-highlight) {
  background-color: rgba(103, 58, 183, 0.12);
  box-shadow: inset 0 0 0 2px rgba(103, 58, 183, 0.35);
}
</style>
