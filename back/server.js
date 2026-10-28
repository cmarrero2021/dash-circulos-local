const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { WebSocketServer } = require('ws');
const path = require('path');
const dotenv = require('dotenv');

const envFile = process.env.NODE_ENV === 'production' ? '.env.production' : '.env.development';
dotenv.config({ path: path.join(__dirname, envFile) });

console.log(`[INFO] Loading environment: ${envFile}`);
console.log(`[INFO] NODE_ENV: ${process.env.NODE_ENV}`);

const { initCache } = require('./services/cacheService');
const { startListening } = require('./services/notificationListener');
const websocketService = require('./services/websocketService');
const { startMaterializedViewScheduler } = require('./services/materializedViewScheduler');

// --- Importar rutas ---
const authRoutes = require('./routes/auth');
const permissionRoutes = require('./routes/permissions');
const roleRoutes = require('./routes/roles');
const utilityRoutes = require('./routes/utility');
const userRoutes = require('./routes/users');
const geoPermissionRoutes = require('./routes/geoPermissions');
const locationRoutes = require('./routes/locations');
const dashboardRoutes = require('./routes/dashboard');
const comunaRoutes = require('./routes/comunas');
const adminRoutes = require('./routes/admin');
const emailRoutes = require('./routes/emailRoutes');

// --- Configuración de Express ---
const app = express();

//////////EOLO EN DESARROLLO, ELIMINAR ANTES DEL DEPLOY///////////
app.disable('etag');
//////////EOLO EN DESARROLLO, ELIMINAR ANTES DEL DEPLOY///////////

app.use(cors({
  origin: [
    'https://certificacion.minaamp.gob.ve',
    'http://localhost:9100',
    'http://192.168.0.247:9100'
    // 'http://localhost:8080',
    // 'http://192.168.0.32:6080',
    // 'http://localhost:3100'
  ],
  credentials: true
}));
// Middleware manual para manejar solicitudes OPTIONS (preflight)
app.options('*', (req, res) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.sendStatus(200);
});
app.use(helmet()); // Añade cabeceras de seguridad
app.use(express.json()); // Permite al servidor entender JSON en las peticiones

// Ruta de prueba para verificar que el servidor funciona
app.get('/', (req, res) => {
  res.send('API del Dashboard de Registros está en funcionamiento.');
});

// --- Usar las rutas ---
// Todas las rutas definidas en auth.js estarán prefijadas con /api/auth
app.use('/api/auth', authRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/geo-permissions', geoPermissionRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/comunas', comunaRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/email', emailRoutes);
// Solo habilitar esta ruta en entorno de desarrollo
if (process.env.NODE_ENV !== 'production') {
  app.use('/api/utility', utilityRoutes); // <-- Añadir
}

// --- GraphQL Dynamic Queries Endpoint (dash-pivot) ---
// El paquete dash-pivot reemplaza el schema/resolvers GraphQL originales y
// agrega REST de consultas guardadas (/api/pivot) + admin (/api/pivot/admin).
const pool = require('./config/db');
const authMiddleware = require('./middleware/authMiddleware');
const initPivotIntegration = require('./services/pivotIntegration');
const pivot = initPivotIntegration({ pool });

app.use('/api/pivot', authMiddleware, pivot.savedQueriesRouter);
app.use('/api/pivot/admin', authMiddleware, pivot.adminRouter);

pivot.graphql.mountGraphQL(app, { path: '/graphql', requireAuth: authMiddleware });
pivot.graphql.mountGraphQL(app, { path: '/api/graphql', requireAuth: authMiddleware });

// --- Configuración del Servidor HTTP y WebSocket ---
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Inicializar el servicio de WebSocket
websocketService.initialize(wss);


wss.on('connection', (ws) => {
  // Client connected to WebSocket

  ws.on('close', () => {
    // Client disconnected
  });

  ws.on('error', console.error);
});

// --- Inicialización del Servidor ---
const PORT = process.env.PORT || 3000;

// Inicializar caché (Redis o node-cache fallback) antes de arrancar el servidor
initCache().then(() => {
  server.listen(PORT, () => {
    // Server started
    startListening();
    startMaterializedViewScheduler();
  });
});