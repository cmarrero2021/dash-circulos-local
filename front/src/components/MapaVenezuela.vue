<template>
    <div class="mapa-venezuela-container">
        <div ref="mapContainer" class="map-container"></div>

        <!-- Botón para limpiar filtro (solo si hay estado seleccionado) -->
        <q-btn
v-if="selectedState" round class="clear-filter-btn" color="primary" icon="close" size="md"
            @click="clearStateFilter">
            <q-tooltip>Limpiar filtro y ver vista nacional</q-tooltip>
        </q-btn>

        <!-- Badge del estado seleccionado -->
        <div v-if="selectedState" class="selected-state-badge">
            <q-chip removable color="primary" text-color="white" icon="place" @remove="clearStateFilter">
                {{ selectedState.nombre }} -
                <template v-if="activeTab === 'priorizados'">
                    {{ selectedState.priorizados.toLocaleString('de-DE') }} priorizados
                </template>
                <template v-else>
                    {{ selectedState.porcentaje }}%
                </template>
            </q-chip>
        </div>

        <!-- Botones de herramientas (Recentrar, Exportar) -->
        <div class="export-buttons">
            <q-btn round color="primary" icon="my_location" size="sm" @click="recenterMap">
                <q-tooltip>Recentrar mapa</q-tooltip>
            </q-btn>
            <q-btn round color="secondary" icon="image" size="sm" @click="exportToPNG">
                <q-tooltip>Exportar a PNG</q-tooltip>
            </q-btn>
            <q-btn round color="accent" icon="picture_as_pdf" size="sm" @click="exportToPDF">
                <q-tooltip>Exportar a PDF</q-tooltip>
            </q-btn>
        </div>
    </div>
</template>

<script>
import { defineComponent, ref, onMounted, onBeforeUnmount, watch, computed } from 'vue';
import { useQuasar } from 'quasar';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useDashboardStore } from 'stores/dashboard-store';
import { useAuthStore } from 'stores/auth-store';
import { api } from 'boot/axios';
import domtoimage from 'dom-to-image-more';
import { jsPDF } from 'jspdf';

export default defineComponent({
    name: 'MapaVenezuela',
    props: {
        activeTab: {
            type: String,
            default: 'circulos'
        }
    },
    emits: ['filter-priorizados', 'clear-priorizados-filter'],
    setup(props, { emit }) {
        const dashboardStore = useDashboardStore();
        const authStore = useAuthStore();
        const $q = useQuasar();
        const mapContainer = ref(null);
        let map = null;
        let estadosLayer = null;
        let tileLayer = null;
        let participantesLayer = null;
        let priorizadosLayer = null;
        let certificacionesLayer = null;
        let baseOutlineLayer = null;
        const selectedState = ref(null);
        const estadosData = ref([]);
        const participantesData = ref([]);
        const priorizadosData = ref([]);

        // --- Helpers de acceso geográfico ---
        // Un usuario es "nacional" si es Administrador o no tiene estados explícitamente asignados
        const isNationalUser = () =>
            authStore.user?.role === 'Administrador' || !authStore.allowedStates?.length;

        // Verifica si el usuario tiene acceso a un estado concreto (por su state_id numérico)
        const isStateAllowed = (sid) => {
            if (isNationalUser()) return true;
            return (authStore.allowedStates || []).includes(Number(sid));
        };

        const findEstadoById = (sid) => estadosData.value.find(e => Number(e.estado_id) === Number(sid));
        const findParticipantesByStateId = (sid) => participantesData.value.find(p => Number(p.state_id) === Number(sid));
        const findPriorizadosByStateId = (sid) => priorizadosData.value.find(p => Number(p.state_id) === Number(sid));

        // Escala graduada de cumplimiento (usada por el tab Seguimiento)
        const getColor = (p) => {
            if (p == null || p === undefined || isNaN(p)) return '#808080';
            const num = Number(p);
            if (num >= 80) return '#2e7d32';
            if (num >= 60) return '#c0ca33';
            if (num >= 40) return '#ffeb3b';
            if (num >= 20) return '#ff9800';
            return '#d32f2f';
        };

        const stateStyle = (f) => {
            const sid = f.properties.state_id;
            // Si el usuario no tiene acceso a este estado: estilo gris claro discreto
            if (!isStateAllowed(Number(sid))) {
                return {
                    fillColor: '#c8c8c8',
                    weight: 1,
                    opacity: 0.6,
                    color: '#aaaaaa',
                    dashArray: '4',
                    fillOpacity: 0.25
                };
            }
            // Cumplimiento círculos: escala graduada de porcentaje siempre que
            // la capa esté visible (independientemente del tab activo).
            const est = findEstadoById(sid);
            return {
                fillColor: getColor(est ? parseFloat(est.porcentaje) : null),
                weight: 2,
                opacity: 1,
                color: 'white',
                dashArray: '3',
                fillOpacity: 0.7
            };
        };

        const highlightFeature = (e) => {
            const layer = e.target;
            layer.setStyle({
                weight: 3,
                color: '#666',
                dashArray: '',
                fillOpacity: 0.9
            });
            if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
                layer.bringToFront();
            }
        };

        const resetHighlight = (e) => {
            estadosLayer.resetStyle(e.target);
        };

        const clickState = (e) => {
            const sid = e.target.feature.properties.state_id;
            const est = findEstadoById(sid);
            const prioData = findPriorizadosByStateId(sid);
            const nom = est ? (est.estado || est.estado_nombre || (e.target.feature.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, '')) : (e.target.feature.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, '');

            selectedState.value = {
                id: sid,
                nombre: nom,
                porcentaje: est ? parseFloat(est.porcentaje).toFixed(2) : '0.00',
                priorizados: prioData ? Number(prioData.priorizados) : 0,
                estadoNombre: prioData ? prioData.estado : nom
            };

            if (props.activeTab === 'priorizados') {
                emit('filter-priorizados', {
                    stateId: Number(sid),
                    stateName: prioData ? prioData.estado : nom
                });
            } else if (props.activeTab === 'seguimiento') {
                // Seguimiento tiene su propio filtro gestionado por IndexPage
                emit('filter-priorizados', {
                    stateId: Number(sid),
                    stateName: prioData ? prioData.estado : nom
                });
            } else {
                dashboardStore.setManualStateFilter(Number(sid));
            }
            map.fitBounds(e.target.getBounds());
        };

        const clearStateFilter = () => {
            if (map) map.closePopup();
            selectedState.value = null;
            if (props.activeTab === 'priorizados' || props.activeTab === 'seguimiento') {
                emit('clear-priorizados-filter');
            } else {
                dashboardStore.clearManualStateFilter();
            }
            // Si es usuario restringido, volver al zoom de sus estados; si es nacional, zoom general
            if (!isNationalUser() && authStore.allowedStates?.length > 0 && estadosLayer) {
                const allowedLayers = [];
                estadosLayer.eachLayer(l => {
                    const sid = l.feature?.properties?.state_id;
                    if (sid && isStateAllowed(Number(sid))) allowedLayers.push(l);
                });
                if (allowedLayers.length > 0) {
                    map.fitBounds(L.featureGroup(allowedLayers).getBounds(), { padding: [40, 40] });
                    return;
                }
            }
            if (map) map.setView([8, -66], 6);
        };

        const recenterMap = () => {
            if (!map) return;
            if (!isNationalUser() && authStore.allowedStates?.length > 0 && estadosLayer) {
                const allowedLayers = [];
                estadosLayer.eachLayer(l => {
                    const sid = l.feature?.properties?.state_id;
                    if (sid && isStateAllowed(Number(sid))) allowedLayers.push(l);
                });
                if (allowedLayers.length > 0) {
                    map.fitBounds(L.featureGroup(allowedLayers).getBounds(), { padding: [40, 40] });
                    return;
                }
            }
            map.setView([8, -66], 6);
        };

        const onEachFeature = (f, layer) => {
            const sid = f.properties.state_id;
            const est = findEstadoById(sid);
            const nom = est
                ? (est.estado || est.estado_nombre || (f.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, ''))
                : (f.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, '');

            // Estado sin acceso: solo tooltip informativo, sin interacción de click
            if (!isStateAllowed(Number(sid))) {
                layer.bindTooltip(
                    `<div style="text-align:center;">
                        <span style="font-weight:bold;">${nom.toUpperCase()}</span><br>
                        <span style="color:#bbb; font-size:11px;">Sin acceso</span>
                    </div>`,
                    { permanent: false, direction: 'center', className: 'state-tooltip' }
                );
                return;
            }

            // Estado con acceso: comportamiento completo
            const meta = est ? (est.meta_circulo || 0) : 0;
            const circulos = est ? (est.circulos || 0) : 0;
            const pct = est ? parseFloat(est.porcentaje) : 0;

            let popupContent = '';
            let tooltipContent = '';

            if (props.activeTab === 'priorizados') {
                const prioData = findPriorizadosByStateId(sid);
                const count = prioData ? Number(prioData.priorizados) : 0;
                popupContent = `
                    <div style="text-align:center; padding: 5px;">
                        <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #d32f2f;">PRIORIZADOS</div>
                        <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                        <div style="margin: 3px 0;"><strong>PRIORIZADOS:</strong> ${count.toLocaleString('de-DE')}</div>
                    </div>
                `;
                tooltipContent = `<div style="text-align:center;"><span style="font-weight:bold;">${nom.toUpperCase()}</span><br>PRIORIZADOS: ${count.toLocaleString('de-DE')}</div>`;
            } else if (props.activeTab === 'registros') {
                const partData = findParticipantesByStateId(sid);
                const count = partData ? Number(partData.participantes) : 0;
                popupContent = `
                    <div style="text-align:center; padding: 5px;">
                        <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #9c27b0;">REGISTROS</div>
                        <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                        <div style="margin: 3px 0;"><strong>REGISTROS:</strong> ${count.toLocaleString('de-DE')}</div>
                    </div>
                `;
                tooltipContent = `<div style="text-align:center;"><span style="font-weight:bold;">${nom.toUpperCase()}</span><br>REGISTROS: ${count.toLocaleString('de-DE')}</div>`;
            } else {
                popupContent = `
                    <div style="text-align:center; padding: 5px;">
                        <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #1976d2;">CÍRCULOS</div>
                        <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                        <div style="margin: 3px 0;"><strong>META:</strong> ${meta.toLocaleString('de-DE')}</div>
                        <div style="margin: 3px 0;"><strong>CUMPLIMIENTO:</strong> ${circulos.toLocaleString('de-DE')}</div>
                        <div style="margin: 3px 0;"><strong>PORCENTAJE:</strong> ${pct.toFixed(2)}%</div>
                    </div>
                `;
                tooltipContent = `
                    <div style="text-align:center;">
                        <span style="font-weight:bold;">${nom.toUpperCase()}</span><br>
                        CÍRCULOS: ${circulos.toLocaleString('de-DE')}
                    </div>
                `;
            }

            layer.bindPopup(popupContent);

            layer.bindTooltip(tooltipContent, {
                permanent: false,
                direction: 'center',
                className: 'state-tooltip'
            });

            layer.on({
                mouseover: highlightFeature,
                mouseout: resetHighlight,
                click: clickState
            });
        };

        const loadMapaData = async () => {
            try {
                const response = await api.get('/dashboard/mapa-estados');
                estadosData.value = response.data;
                return true;
            } catch (error) {
                console.error('[Mapa] Error cargando círculos:', error.message);
                return false;
            }
        };

        const loadParticipantesData = async () => {
            try {
                const response = await api.get('/dashboard/mapa-participantes');
                participantesData.value = response.data;
                return true;
            } catch (error) {
                console.error('[Mapa] Error cargando participantes:', error.message);
                return false;
            }
        };

        const loadPriorizadosData = async () => {
            try {
                const response = await api.get('/dashboard/mapa-priorizados');
                priorizadosData.value = response.data;
                return true;
            } catch (error) {
                console.error('[Mapa] Error cargando priorizados:', error.message);
                return false;
            }
        };

        const getPointCount = (registros) => {
            if (!registros || registros <= 0) return 0;
            const points = Math.floor(registros / 1000);
            return Math.min(points, 200);
        };

        const isPointInPolygon = (point, polygon) => {
            const [x, y] = point;
            let inside = false;
            for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
                const [xi, yi] = polygon[i];
                const [xj, yj] = polygon[j];
                if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                    inside = !inside;
                }
            }
            return inside;
        };

        const generateRandomPointsInFeature = (feature, count) => {
            const points = [];
            if (count <= 0) return points;

            const bounds = L.geoJSON(feature).getBounds();
            const minLat = bounds.getSouth();
            const maxLat = bounds.getNorth();
            const minLng = bounds.getWest();
            const maxLng = bounds.getEast();

            const geometry = feature.geometry;
            let rings = [];
            if (geometry.type === 'Polygon') {
                rings = [geometry.coordinates[0]];
            } else if (geometry.type === 'MultiPolygon') {
                rings = geometry.coordinates.map(poly => poly[0]);
            }

            let attempts = 0;
            const maxAttempts = count * 20;

            while (points.length < count && attempts < maxAttempts) {
                attempts++;
                const lat = minLat + Math.random() * (maxLat - minLat);
                const lng = minLng + Math.random() * (maxLng - minLng);

                for (const ring of rings) {
                    const polygonCoords = ring.map(coord => [coord[0], coord[1]]);
                    if (isPointInPolygon([lng, lat], polygonCoords)) {
                        points.push([lat, lng]);
                        break;
                    }
                }
            }
            return points;
        };

        const createRegistrosLayer = (geojsonData) => {
            const markers = [];

            geojsonData.features.forEach(feature => {
                const sid = feature.properties.state_id;
                // Solo generar puntos para estados con acceso
                if (!isStateAllowed(Number(sid))) return;

                const partData = findParticipantesByStateId(sid);
                const registros = partData ? partData.participantes : 0;

                if (registros > 0) {
                    const pointCount = getPointCount(registros);
                    const randomPoints = generateRandomPointsInFeature(feature, pointCount);

                    randomPoints.forEach(([lat, lng]) => {
                        const dotMarker = L.circleMarker([lat, lng], {
                            radius: 3,
                            fillColor: '#9c27b0',
                            color: '#7b1fa2',
                            weight: 1,
                            opacity: 0.8,
                            fillOpacity: 0.6,
                            interactive: false
                        });
                        markers.push(dotMarker);
                    });
                }
            });

            return L.layerGroup(markers);
        };

        // --- Capa de Priorizados (triángulos rojos) ---
        const triangleIcon = L.divIcon({
            className: '',
            html: '<svg width="10" height="10" viewBox="0 0 10 10"><polygon points="5,0 10,10 0,10" fill="#d32f2f" stroke="#b71c1c" stroke-width="0.5" opacity="0.75"/></svg>',
            iconSize: [10, 10],
            iconAnchor: [5, 5],
        });

        const createPriorizadosLayer = (geojsonData) => {
            const markers = [];

            geojsonData.features.forEach(feature => {
                const sid = feature.properties.state_id;
                if (!isStateAllowed(Number(sid))) return;

                const prioData = findPriorizadosByStateId(sid);
                const priorizados = prioData ? Number(prioData.priorizados) : 0;

                if (priorizados > 0) {
                    // 1 punto por cada 1000 priorizados, max 200
                    const pointCount = Math.min(Math.floor(priorizados / 1000), 200);
                    const randomPoints = generateRandomPointsInFeature(feature, Math.max(pointCount, 1));

                    randomPoints.forEach(([lat, lng]) => {
                        const marker = L.marker([lat, lng], { icon: triangleIcon, interactive: false });
                        markers.push(marker);
                    });
                }
            });

            return L.layerGroup(markers);
        };

        // --- Capa de Certificaciones (rombos azules) — tab Círculos ---
        // Formato distinto a los ya usados: círculos morados (Registros) y
        // triángulos rojos (Priorizados). Aquí: rombos azules.
        const diamondIcon = L.divIcon({
            className: '',
            html: '<svg width="11" height="11" viewBox="0 0 10 10"><polygon points="5,0 10,5 5,10 0,5" fill="#1976d2" stroke="#0d47a1" stroke-width="0.6" opacity="0.85"/></svg>',
            iconSize: [11, 11],
            iconAnchor: [5.5, 5.5],
        });

        const createCertificacionesLayer = (geojsonData) => {
            const markers = [];

            geojsonData.features.forEach(feature => {
                const sid = feature.properties.state_id;
                if (!isStateAllowed(Number(sid))) return;

                const est = findEstadoById(sid);
                const certificaciones = est ? Number(est.circulos) : 0;

                if (certificaciones > 0) {
                    // 1 punto por cada 100 certificaciones (tope de seguridad por rendimiento)
                    const pointCount = Math.min(Math.max(Math.floor(certificaciones / 100), 1), 300);
                    const randomPoints = generateRandomPointsInFeature(feature, pointCount);

                    randomPoints.forEach(([lat, lng]) => {
                        const marker = L.marker([lat, lng], { icon: diamondIcon, interactive: false });
                        markers.push(marker);
                    });
                }
            });

            return L.layerGroup(markers);
        };

        // Leyenda dinámica: muestra la escala de cumplimiento sólo en Seguimiento
        let legendDiv = null;
        const visibleDataLayers = () => {
            const layers = [];
            if (estadosLayer && map.hasLayer(estadosLayer)) layers.push('Cumplimiento círculos');
            if (certificacionesLayer && map.hasLayer(certificacionesLayer)) layers.push('Certificaciones');
            if (participantesLayer && map.hasLayer(participantesLayer)) layers.push('Registros');
            if (priorizadosLayer && map.hasLayer(priorizadosLayer)) layers.push('Priorizados');
            return layers;
        };
        const updateLegend = () => {
            if (!legendDiv || !map) return;
            const visible = visibleDataLayers();
            // Si no hay ninguna capa de datos visible, ocultar el cuadro de leyenda por completo
            if (visible.length === 0) {
                legendDiv.style.display = 'none';
                legendDiv.innerHTML = '';
                return;
            }
            legendDiv.style.display = '';
            let html = '';
            visible.forEach((name) => {
                if (name === 'Cumplimiento círculos') {
                    html += '<strong>Cumplimiento (%)</strong><br>';
                    [[0, '#d32f2f'], [20, '#ff9800'], [40, '#ffeb3b'], [60, '#c0ca33'], [80, '#2e7d32']].forEach(([g, c]) => {
                        html += `<i style="background:${c}"></i> ${g}${g === 80 ? '+' : '&ndash;' + (g + 20)}<br>`;
                    });
                } else if (name === 'Certificaciones') {
                    html += '<strong>Certificaciones</strong><br>';
                    html += '<span style="display:inline-block; width:18px; height:18px; margin-right:8px; vertical-align:middle;"><svg width="11" height="11" viewBox="0 0 10 10"><polygon points="5,0 10,5 5,10 0,5" fill="#1976d2" stroke="#0d47a1" stroke-width="0.6"/></svg></span> 1 punto por cada 100 certificaciones<br>';
                } else if (name === 'Registros') {
                    html += '<strong>Registros</strong><br>';
                    html += '<i style="background:#9c27b0; border-radius:50%; width:10px; height:10px; margin-top:6px;"></i> 1 punto por cada 1.000 registros<br>';
                } else if (name === 'Priorizados') {
                    html += '<strong>Priorizados</strong><br>';
                    html += '<span style="display:inline-block; width:18px; height:18px; margin-right:8px; vertical-align:middle;"><svg width="12" height="12" viewBox="0 0 10 10"><polygon points="5,0 10,10 0,10" fill="#d32f2f" stroke="#b71c1c" stroke-width="0.5"/></svg></span> 1 punto por cada 1.000 priorizados<br>';
                }
            });
            legendDiv.innerHTML = html;
        };

        const addLegend = () => {
            const legend = L.control({ position: 'bottomleft' });
            legend.onAdd = function () {
                const div = L.DomUtil.create('div', 'info legend');
                legendDiv = div;
                updateLegend();
                return div;
            };
            legend.addTo(map);
        };

        const initMap = async () => {
            map = L.map(mapContainer.value, { center: [8, -66], zoom: 6, zoomControl: true });

            tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap',
                maxZoom: 10,
                minZoom: 5,
                zIndex: 1
            });
            tileLayer.addTo(map);
            tileLayer.bringToBack();

            const [, participantesLoaded, priorizadosLoaded] = await Promise.all([
                loadMapaData(),
                loadParticipantesData(),
                loadPriorizadosData()
            ]);

            try {
                const geojsonResponse = await fetch('/geojson/estados_final.geojson');
                const geojsonData = await geojsonResponse.json();

                // 1. Capa base permanente de contornos (siempre visible, se añade primero)
                baseOutlineLayer = L.geoJSON(geojsonData, {
                    style: {
                        fill: false,
                        color: '#444444',
                        weight: 1.5,
                        opacity: 0.8
                    },
                    interactive: false
                });
                baseOutlineLayer.addTo(map);

                // 2. Capa de Círculos (choropleth coloreado, encima de la base)
                // Se añade al mapa ahora; syncLayersToTab ajustará su visibilidad según el tab
                estadosLayer = L.geoJSON(geojsonData, { style: stateStyle, onEachFeature });
                estadosLayer.addTo(map);

                // Si el usuario no tiene acceso nacional, hacer auto-zoom a sus estados permitidos
                if (!isNationalUser()) {
                    const allowedLayers = [];
                    estadosLayer.eachLayer(l => {
                        const sid = l.feature?.properties?.state_id;
                        if (sid && isStateAllowed(Number(sid))) allowedLayers.push(l);
                    });
                    if (allowedLayers.length > 0) {
                        map.fitBounds(L.featureGroup(allowedLayers).getBounds(), { padding: [40, 40] });
                    }
                }

                if (participantesLoaded && participantesData.value.length > 0) {
                    participantesLayer = createRegistrosLayer(geojsonData);
                    // No se añade al mapa aquí: syncLayersToTab lo gestionará
                }

                if (priorizadosLoaded && priorizadosData.value.length > 0) {
                    priorizadosLayer = createPriorizadosLayer(geojsonData);
                    // No se añade al mapa aquí: syncLayersToTab lo gestionará
                }

                if (estadosData.value.length > 0) {
                    certificacionesLayer = createCertificacionesLayer(geojsonData);
                    // No se añade al mapa aquí: syncLayersToTab lo gestionará
                }

                // Aplicar visibilidad inicial según el tab activo al montar el mapa
                syncLayersToTab(props.activeTab);

                // El choropleth de estados (estadosLayer) es ahora una capa de
                // datos toggleable desde el control de capas, al igual que
                // Certificaciones / Registros / Priorizados. syncLayersToTab
                // solo fija la visibilidad inicial según el tab; el usuario
                // puede activar/desactivarla manualmente en cualquier momento.
                const overlayMaps = {};

                if (certificacionesLayer) {
                    overlayMaps['Certificaciones'] = certificacionesLayer;
                }

                if (participantesLayer) {
                    overlayMaps['Registros'] = participantesLayer;
                }

                if (priorizadosLayer) {
                    overlayMaps['Priorizados'] = priorizadosLayer;
                }

                if (estadosLayer) {
                    overlayMaps['Cumplimiento círculos'] = estadosLayer;
                }

                L.control.layers(null, overlayMaps, { position: 'topright', collapsed: false }).addTo(map);

                // Refrescar la leyenda cuando el usuario active/desactive capas
                // desde el control de capas (layeradd/layerremove)
                map.on('layeradd layerremove', updateLegend);
            } catch (e) {
                console.error('[Mapa] Error GeoJSON:', e);
            }

            addLegend();
        };

        const exportToPNG = async () => {
            if (!mapContainer.value || !map) return;
            $q.loading.show({ message: 'Exportando a PNG...' });
            try {
                if (tileLayer) map.removeLayer(tileLayer);
                map.setView([8, -66], 6);
                map.invalidateSize();
                await new Promise(resolve => setTimeout(resolve, 600));

                const dataUrl = await domtoimage.toPng(mapContainer.value, {
                    bgcolor: '#e8e8e8'
                });

                const img = new Image();
                await new Promise(resolve => { img.onload = resolve; img.src = dataUrl; });
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                canvas.getContext('2d').drawImage(img, 0, 0);

                const link = document.createElement('a');
                link.download = `mapa - venezuela - ${new Date().toISOString().slice(0, 10)}.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
            } catch (error) {
                console.error('[Mapa] Error exportando a PNG:', error);
            } finally {
                if (tileLayer) { tileLayer.addTo(map); tileLayer.bringToBack(); }
                $q.loading.hide();
            }
        };

        const exportToPDF = async () => {
            if (!mapContainer.value || !map) return;
            $q.loading.show({ message: 'Exportando a PDF...' });
            try {
                if (tileLayer) map.removeLayer(tileLayer);
                map.setView([8, -66], 6);
                map.invalidateSize();
                await new Promise(resolve => setTimeout(resolve, 600));

                const dataUrl = await domtoimage.toPng(mapContainer.value, {
                    bgcolor: '#e8e8e8'
                });

                const img = new Image();
                await new Promise(resolve => { img.onload = resolve; img.src = dataUrl; });
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                canvas.getContext('2d').drawImage(img, 0, 0);

                const imgData = canvas.toDataURL('image/png');
                const pdf = new jsPDF({
                    orientation: 'landscape',
                    unit: 'px',
                    format: [canvas.width, canvas.height]
                });
                pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
                pdf.save(`mapa- venezuela - ${new Date().toISOString().slice(0, 10)}.pdf`);
            } catch (error) {
                console.error('[Mapa] Error exportando a PDF:', error);
            } finally {
                if (tileLayer) { tileLayer.addTo(map); tileLayer.bringToBack(); }
                $q.loading.hide();
            }
        };

        const cleanupMap = () => {
            if (map) {
                map.remove();
                map = null;
            }
        };

        // --- Sincroniza visibilidad de capas según el tab activo ---
        // Al cambiar de tab, activa sólo la capa de datos correspondiente
        // (las demás se desactivan). estadosLayer (choropleth) también se
        // sincroniza aquí como visibilidad inicial, pero permanece toggleable
        // desde el control de capas, al igual que el resto.
        const syncLayersToTab = (tab) => {
            if (!map) return;

            // 'seguimiento' activa el choropleth de cumplimiento; 'circulos'
            // activa solo los rombos azules (Certificaciones). estadosLayer
            // permanece toggleable desde el control de capas en cualquier tab.
            const showCerts       = tab === 'circulos';
            const showRegistros   = tab === 'registros';
            const showPriorizados = tab === 'priorizados';
            const showCumplimiento= tab === 'seguimiento';

            if (estadosLayer) {
                if (showCumplimiento && !map.hasLayer(estadosLayer))       estadosLayer.addTo(map);
                else if (!showCumplimiento && map.hasLayer(estadosLayer))  map.removeLayer(estadosLayer);
            }

            if (certificacionesLayer) {
                if (showCerts && !map.hasLayer(certificacionesLayer))       certificacionesLayer.addTo(map);
                else if (!showCerts && map.hasLayer(certificacionesLayer))  map.removeLayer(certificacionesLayer);
            }

            if (participantesLayer) {
                if (showRegistros && !map.hasLayer(participantesLayer))       participantesLayer.addTo(map);
                else if (!showRegistros && map.hasLayer(participantesLayer))  map.removeLayer(participantesLayer);
            }

            if (priorizadosLayer) {
                if (showPriorizados && !map.hasLayer(priorizadosLayer))       priorizadosLayer.addTo(map);
                else if (!showPriorizados && map.hasLayer(priorizadosLayer))  map.removeLayer(priorizadosLayer);
            }
        };

        // --- Watch activeTab para actualizar tooltips, popups y visibilidad de capas ---
        const activeTabRef = computed(() => props.activeTab);
        watch(activeTabRef, (newTab) => {
            // 1. Sincronizar capas visibles
            syncLayersToTab(newTab);

            // 2. Re-aplicar estilos del choropleth (escala graduada de
            //    cumplimiento) sobre la capa de estados
            if (estadosLayer) {
                estadosLayer.eachLayer(layer => {
                    if (layer.feature) layer.setStyle(stateStyle(layer.feature));
                });
            }

            // 3. Actualizar leyenda según el tab
            updateLegend();

            // 4. Actualizar tooltips y popups de la capa de círculos
            if (!estadosLayer) return;
            estadosLayer.eachLayer(layer => {
                const feature = layer.feature;
                if (!feature) return;
                const sid = feature.properties.state_id;
                if (!sid || !isStateAllowed(Number(sid))) return;
                const est = findEstadoById(sid);
                const nom = est
                    ? (est.estado || est.estado_nombre || (feature.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, ''))
                    : (feature.properties.NAM || '').replace(/^ESTADO\s+(BOLIVARIANO\s+)?/i, '');

                let content;
                let popupContent;

                if (newTab === 'priorizados') {
                    const prioData = findPriorizadosByStateId(sid);
                    const count = prioData ? Number(prioData.priorizados) : 0;
                    content = `<div style="text-align:center;"><span style="font-weight:bold;">${nom.toUpperCase()}</span><br>PRIORIZADOS: ${count.toLocaleString('de-DE')}</div>`;
                    popupContent = `
                        <div style="text-align:center; padding: 5px;">
                            <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #d32f2f;">PRIORIZADOS</div>
                            <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                            <div style="margin: 3px 0;"><strong>PRIORIZADOS:</strong> ${count.toLocaleString('de-DE')}</div>
                        </div>
                    `;
                } else if (newTab === 'registros') {
                    const partData = findParticipantesByStateId(sid);
                    const count = partData ? Number(partData.participantes) : 0;
                    content = `<div style="text-align:center;"><span style="font-weight:bold;">${nom.toUpperCase()}</span><br>REGISTROS: ${count.toLocaleString('de-DE')}</div>`;
                    popupContent = `
                        <div style="text-align:center; padding: 5px;">
                            <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #9c27b0;">REGISTROS</div>
                            <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                            <div style="margin: 3px 0;"><strong>REGISTROS:</strong> ${count.toLocaleString('de-DE')}</div>
                        </div>
                    `;
                } else {
                    const meta = est ? (est.meta_circulo || 0) : 0;
                    const circulos = est ? (est.circulos || 0) : 0;
                    const pct = est ? parseFloat(est.porcentaje) : 0;
                    content = `<div style="text-align:center;"><span style="font-weight:bold;">${nom.toUpperCase()}</span><br>CÍRCULOS: ${circulos.toLocaleString('de-DE')}</div>`;
                    popupContent = `
                        <div style="text-align:center; padding: 5px;">
                            <div style="font-weight: bold; font-size: 14px; margin-bottom: 8px; color: #1976d2;">CÍRCULOS</div>
                            <div style="margin: 3px 0;"><strong>ESTADO:</strong> ${nom}</div>
                            <div style="margin: 3px 0;"><strong>META:</strong> ${meta.toLocaleString('de-DE')}</div>
                            <div style="margin: 3px 0;"><strong>CUMPLIMIENTO:</strong> ${circulos.toLocaleString('de-DE')}</div>
                            <div style="margin: 3px 0;"><strong>PORCENTAJE:</strong> ${pct.toFixed(2)}%</div>
                        </div>
                    `;
                }

                if (layer.getTooltip()) layer.setTooltipContent(content);
                if (layer.getPopup()) layer.setPopupContent(popupContent);
            });
        });

        onMounted(initMap);
        onBeforeUnmount(cleanupMap);

        return {
            mapContainer,
            selectedState,
            clearStateFilter,
            recenterMap,
            exportToPNG,
            exportToPDF
        };
    }
});
</script>

<style scoped>
.mapa-venezuela-container {
    position: relative;
    width: 100%;
    height: 500px;
}

.map-container {
    width: 100%;
    height: 100%;
    border-radius: 8px;
    overflow: hidden;
}

.clear-filter-btn {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 1000;
}

.selected-state-badge {
    position: absolute;
    top: 10px;
    left: 60px;
    z-index: 1000;
}

.export-buttons {
    position: absolute;
    bottom: 20px;
    right: 10px;
    z-index: 1000;
    display: flex;
    gap: 8px;
}

:deep(.legend) {
    padding: 10px;
    background: rgba(255, 255, 255, 0.9);
    box-shadow: 0 0 15px rgba(0, 0, 0, 0.2);
    border-radius: 5px;
    line-height: 24px;
    color: #555;
    font-size: 12px;
}

:deep(.legend i) {
    width: 18px;
    height: 18px;
    float: left;
    margin-right: 8px;
    opacity: 0.7;
}

:deep(.state-tooltip) {
    background: rgba(0, 0, 0, 0.8);
    border: none;
    border-radius: 4px;
    color: white;
    font-weight: bold;
    font-size: 13px;
    padding: 6px 10px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}

:deep(.state-tooltip::before) {
    border-top-color: rgba(0, 0, 0, 0.8);
}

:deep(.leaflet-bottom.leaflet-right) {
    display: none !important;
}

/* Estilos para control de capas (mejora exportación) */
:deep(.leaflet-control-layers) {
    font-family: Arial, sans-serif;
}

:deep(.leaflet-control-layers-overlays) {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

:deep(.leaflet-control-layers-overlays label) {
    display: flex !important;
    align-items: center;
    gap: 8px;
    margin: 2px 0;
    white-space: nowrap;
}

:deep(.leaflet-control-layers-overlays input[type="checkbox"]) {
    appearance: none;
    -webkit-appearance: none;
    width: 16px;
    height: 16px;
    border: 2px solid #666;
    border-radius: 3px;
    background: white;
    cursor: pointer;
    flex-shrink: 0;
}

:deep(.leaflet-control-layers-overlays input[type="checkbox"]:checked) {
    background: #2196f3;
    border-color: #2196f3;
}

:deep(.leaflet-control-layers-overlays input[type="checkbox"]:checked::after) {
    content: '✓';
    display: block;
    color: white;
    font-size: 12px;
    text-align: center;
    line-height: 12px;
}
</style>
