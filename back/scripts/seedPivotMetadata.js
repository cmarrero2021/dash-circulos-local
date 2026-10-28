// back/scripts/seedPivotMetadata.js
// Puebla las tablas de metadatos de dash-pivot (pivot_datasources /
// pivot_fields) con las dos fuentes de datos del proyecto, y migra las
// consultas guardadas existentes de public.saved_queries.
//
// USO:
//   1. Aplicar antes la migracion de tablas del paquete:
//      psql -f ../dash-pivot/src/database/migrations/0001_init.sql
//   2. node scripts/seedPivotMetadata.js
//
// Este script es idempotente (ON CONFLICT DO UPDATE).

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('dotenv').config({ path: `.env.${process.env.NODE_ENV}` });
const pool = require('../config/db');


// ─── Catalogo de campos (mismo contenido que el FIELD_MAP original) ──────────
// [key, column, label, category, type, multiValue]
const PRIORIZADOS_FIELDS = [
  ['estado', 'estado', 'Estado', 'Ubicación', 'text', false],
  ['municipio', 'municipio', 'Municipio', 'Ubicación', 'text', false],
  ['parroquia', 'parroquia', 'Parroquia', 'Ubicación', 'text', false],
  ['comunidad', 'comunidad', 'Comunidad', 'Ubicación', 'text', false],
  ['nombre', 'nombre', 'Nombre Completo', 'Datos Personales', 'text', false],
  ['cedula', 'cedula', 'Cédula', 'Datos Personales', 'numeric', false],
  ['nac', 'nac', 'Nacionalidad (V/E)', 'Datos Personales', 'text', false],
  ['sexo', 'sexo', 'Sexo (M/F)', 'Datos Personales', 'text', false],
  ['fecha_nac', 'fecha_nac', 'Fecha de Nacimiento', 'Datos Personales', 'date', false],
  ['telefono', 'telefono', 'Teléfono', 'Datos Personales', 'text', false],
  ['patria', 'patria', 'Carnet de la Patria', 'Atributos', 'text', false],
  ['validado', 'validado', 'Validado', 'Atributos', 'text', false],
  ['mayor60', 'mayor60', 'Adulto Mayor (+60)', 'Atributos', 'text', false],
  ['registro', 'registro', 'Registrado en el Sistema', 'Atributos', 'text', false],
  ['circulo', 'circulo', 'Pertenece a Círculo', 'Atributos', 'text', false],
  ['nuevos', 'nuevos', 'Nuevo Registro', 'Atributos', 'text', false],
  ['fallecido', 'fallecido', 'Fallecido', 'Atributos', 'text', false],
  ['excepcional', 'excepcional', 'Excepcional', 'Atributos', 'text', false],
];

const REGISTROS_FIELDS = [
  // Ubicacion
  ['estado', 'estado', 'Estado', 'Ubicación', 'text', false],
  ['cod_estado', 'cod_estado', 'Código de Estado', 'Ubicación', 'text', false],
  ['municipio', 'municipio', 'Municipio', 'Ubicación', 'text', false],
  ['parroquia', 'parroquia', 'Parroquia', 'Ubicación', 'text', false],
  ['calle', 'calle', 'Calle', 'Ubicación', 'text', false],
  ['calle2', 'calle2', 'Calle 2', 'Ubicación', 'text', false],
  ['num_casa', 'num_casa', 'Número de Casa', 'Ubicación', 'text', false],
  ['punto_referencia', 'punto_referencia', 'Punto de Referencia', 'Ubicación', 'text', false],
  // Datos Personales
  ['nombre_completo', 'nombre_completo', 'Nombre Completo', 'Datos Personales', 'text', false],
  ['cedula', 'cedula', 'Cédula', 'Datos Personales', 'text', false],
  ['email', 'email', 'Correo Electrónico', 'Datos Personales', 'text', false],
  ['phone', 'phone', 'Teléfono', 'Datos Personales', 'text', false],
  ['celular', 'celular', 'Celular', 'Datos Personales', 'text', false],
  ['nacionalidad', 'nacionalidad', 'Nacionalidad (V/E)', 'Datos Personales', 'text', false],
  ['genero', 'genero', 'Género (M/F)', 'Datos Personales', 'text', false],
  ['fecha_nacimiento', 'fecha_nacimiento', 'Fecha de Nacimiento', 'Datos Personales', 'date', false],
  ['estado_civil', 'estado_civil', 'Estado Civil', 'Datos Personales', 'text', false],
  // Vivienda
  ['tipo_vivienda', 'tipo_vivienda', 'Tipo de Vivienda', 'Vivienda', 'text', false],
  ['condicion_casa', 'condicion_casa', 'Condición de la Casa', 'Vivienda', 'text', false],
  ['tipo_casa', 'tipo_casa', 'Tipo de Casa', 'Vivienda', 'text', false],
  ['vive_con', 'vive_con', 'Vive con', 'Vivienda', 'text', true],
  // Alimentacion
  ['acceso_comida', 'acceso_comida', 'Acceso a Comida', 'Alimentación', 'text', false],
  ['beneficio_clap', 'beneficio_clap', 'Beneficio CLAP', 'Alimentación', 'text', false],
  ['frecuencia_clap', 'frecuencia_clap', 'Frecuencia CLAP', 'Alimentación', 'text', false],
  // Salud y Social
  ['estatus_tratamiento', 'estatus_tratamiento', 'Estatus de Tratamiento', 'Salud y Social', 'text', false],
  ['discapacidades', 'discapacidades', 'Discapacidades', 'Salud y Social', 'text', true],
  ['enfermedades', 'enfermedades', 'Enfermedades', 'Salud y Social', 'text', true],
  ['centros_salud', 'centros_salud', 'Centros de Salud', 'Salud y Social', 'text', true],
  ['organizacion_social', 'organizacion_social', 'Organización Social', 'Salud y Social', 'text', true],
  // Educacion
  ['nivel_educativo', 'nivel_educativo', 'Nivel Educativo', 'Educación', 'text', false],
  ['habilidades', 'habilidades', 'Habilidades', 'Educación', 'text', true],
  // Socioeconomico
  ['fuente_ingresos', 'fuente_ingresos', 'Fuente de Ingresos', 'Socioeconómico', 'text', true],
  ['fuente_gastos', 'fuente_gastos', 'Fuente de Gastos', 'Socioeconómico', 'text', true],
  ['etnicidad', 'etnicidad', 'Etnicidad', 'Socioeconómico', 'text', false],
  ['misiones_sociales', 'misiones_sociales', 'Misiones Sociales', 'Socioeconómico', 'text', true],
  // Registro
  ['create_date', 'create_date', 'Fecha de Registro', 'Registro', 'date', false],
  ['tipo_actividades', 'tipo_actividades', 'Tipo de Actividades', 'Registro', 'text', true],
];

const SOURCES = [
  { source_key: 'priorizados', display_name: 'Personas Priorizadas', schema_name: 'public', table_name: 'vpriorizados', table_type: 'view', fields: PRIORIZADOS_FIELDS },
  { source_key: 'registros', display_name: 'Registros', schema_name: 'public', table_name: 'rm_data_registros', table_type: 'foreign', fields: REGISTROS_FIELDS },
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const ds of SOURCES) {
      const { rows } = await client.query(
        `INSERT INTO pivot_datasources (source_key, display_name, schema_name, table_name, table_type)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (source_key) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           schema_name = EXCLUDED.schema_name,
           table_name = EXCLUDED.table_name,
           table_type = EXCLUDED.table_type,
           is_active = TRUE
         RETURNING id`,
        [ds.source_key, ds.display_name, ds.schema_name, ds.table_name, ds.table_type]
      );
      const dsId = rows[0].id;

      for (const [fieldKey, column, label, category, type, multi] of ds.fields) {
        await client.query(
          `INSERT INTO pivot_fields (datasource_id, field_key, column_name, display_label, category, field_type, is_multivalue, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           ON CONFLICT (datasource_id, field_key) DO UPDATE SET
             column_name = EXCLUDED.column_name,
             display_label = EXCLUDED.display_label,
             category = EXCLUDED.category,
             field_type = EXCLUDED.field_type,
             is_multivalue = EXCLUDED.is_multivalue,
             is_active = TRUE`,
          [dsId, fieldKey, column, label, category, type, multi]
        );
      }
      console.log(`[OK] Fuente "${ds.source_key}" sembrada con ${ds.fields.length} campos`);
    }

    // Migrar consultas guardadas existentes (formato antiguo -> nuevo).
    // Idempotente: se copian solo las que no existen (por nombre + creador).
    await client.query(`
      INSERT INTO pivot_saved_queries
        (name, description, source_key, pivot_config, chart_config, visibility, pin_table, pin_chart, created_by, created_at, updated_at)
      SELECT sq.name, sq.description,
             sq.pivot_config->>'source',
             sq.pivot_config, sq.chart_config, sq.visibility, sq.pin_table, sq.pin_chart,
             sq.created_by, sq.created_at, sq.updated_at
      FROM public.saved_queries sq
      WHERE sq.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM pivot_saved_queries psq
          WHERE psq.name = sq.name AND psq.created_by = sq.created_by
        )`);
    console.log('[OK] saved_queries migradas (las que no existian)');

    await client.query('COMMIT');
    console.log('Seed completado.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error en seed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch(console.error);
