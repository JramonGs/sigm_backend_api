-- ====================================================================
-- MIGRACIÓN DE MULTI-TENANT A SINGLE-TENANT - PROYECTO SIGM
-- ====================================================================

-- 1. Eliminar la columna empresa_id de todas las tablas dependientes (con CASCADE para eliminar las FKey constraints)
ALTER TABLE usuarios DROP COLUMN IF EXISTS empresa_id CASCADE;
ALTER TABLE productos DROP COLUMN IF EXISTS empresa_id CASCADE;
ALTER TABLE clientes DROP COLUMN IF EXISTS empresa_id CASCADE;
ALTER TABLE proveedores DROP COLUMN IF EXISTS empresa_id CASCADE;
ALTER TABLE ventas DROP COLUMN IF EXISTS empresa_id CASCADE;
ALTER TABLE compras DROP COLUMN IF EXISTS empresa_id CASCADE;

-- 2. Eliminar la tabla micro_empresas
DROP TABLE IF EXISTS micro_empresas CASCADE;

-- 3. Modificar la tabla usuarios para agregar nombre_completo y fecha_registro
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nombre_completo VARCHAR(255);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fecha_registro TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

-- 4. Modificar la tabla ventas para rastrear qué empleado realizó cada venta
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;
