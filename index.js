// --- 1. Importaciones de Módulos (Dependencias) ---

// Carga las variables de entorno desde un archivo .env a process.env
require('dotenv').config(); 
// Importa Express, el micro-framework para crear el servidor y la API REST.
const express = require('express'); 
// Importa el middleware de CORS (Cross-Origin Resource Sharing).
// El CORS es un mecanismo de seguridad del navegador que previene que un frontend 
// en un dominio (ej. localhost:3000) haga peticiones a una API en otro dominio (ej. localhost:3001).
const cors = require('cors'); 
// Importa el constructor 'Pool' del driver de PostgreSQL (PG).
// Un Pool maneja un "conjunto" de conexiones a la BD, reutilizándolas eficientemente.
// const { Pool } = require('pg'); 
// Importa el cliente de Supabase para conectar con la base de datos de Supabase.
const { createClient } = require('@supabase/supabase-js'); 
// Importa bcrypt.js, una librería para el "hashing" criptográfico de contraseñas.
// Nunca se deben guardar contraseñas en texto plano.
const bcrypt = require('bcryptjs'); 
// Importa jsonwebtoken, librería para crear y verificar Tokens JWT (JSON Web Token).
// Los JWT son el estándar usado para la autenticación (AuthN) y autorización (AuthZ) en APIs REST.
const jwt = require('jsonwebtoken'); 
// Importa nuestro middleware local de autenticación.
// Un "middleware" es una función que se ejecuta ANTES del controlador del endpoint.
const verificar_token = require('./middleware/auth_verificacion'); 

// --- 2. Inicialización y Configuración de Middleware Global ---

// Crea la instancia principal de la aplicación Express.
const app = express(); 
// Define el puerto. Lee la variable de entorno 'PORT' (ideal para despliegue) o usa 3001 como default.
const PUERTO = process.env.PORT || 3001; 

// Habilita el middleware de CORS para TODAS las rutas.
// Esto le dice al navegador que permita peticiones desde cualquier origen (frontend).
app.use(cors()); 
// Habilita el middleware nativo de Express para parsear (interpretar) el body de las peticiones
// que vengan en formato JSON. Lo convierte en un objeto JavaScript accesible en `req.body`.
app.use(express.json()); 

// --- 3. Configuración de la Conexión a la Base de Datos ---

// Instancia el Pool de conexiones de PG.
// const pool = new Pool({
//     // Lee las credenciales de la base de datos (BD) desde las variables de entorno (process.env).
//     // Esto es una buena práctica de seguridad para no "quemar" (hardcodear) datos sensibles en el código.
//     user: process.env.DB_USER,
//     host: process.env.DB_HOST,
//     database: process.env.DB_NAME,
//     password: process.env.DB_PASSWORD,
//     port: process.env.DB_PORT,
//     /** 
//     ssl: {
//         rejectUnauthorized: false // Permite certificados autofirmados (necesario para Supabase/Render)
//     }
//     */
// });

// Configuración de Supabase
// Crea el cliente de Supabase usando las credenciales del archivo .env
const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

// IMPORTANTE: Supabase también proporciona acceso directo a PostgreSQL
// Para mantener compatibilidad con el código existente que usa pool.query(),
// necesitamos las credenciales de conexión directa de PostgreSQL de Supabase.
// Estas se pueden obtener desde: Supabase Dashboard > Project Settings > Database
// 
// Por ahora, creamos el pool usando las credenciales de Supabase si están disponibles,
// o mantenemos la configuración anterior comentada arriba.
// 
// NOTA: Para obtener las credenciales completas de PostgreSQL de Supabase:
// 1. Ve a tu proyecto en Supabase Dashboard
// 2. Settings > Database
// 3. Copia la cadena de conexión (Connection string) o los datos individuales:
//    - Host: db.aynscxbvrzpzvgdxyfvr.supabase.co
//    - Database: postgres
//    - Port: 5432
//    - User: postgres
//    - Password: [tu password de la base de datos]

// Configuración del Pool de PostgreSQL usando Supabase
// Descomenta y configura estas variables en tu .env:
// SUPABASE_DB_HOST=db.aynscxbvrzpzvgdxyfvr.supabase.co
// SUPABASE_DB_NAME=postgres
// SUPABASE_DB_USER=postgres
// SUPABASE_DB_PASSWORD=[tu_password]
// SUPABASE_DB_PORT=5432

const { Pool } = require('pg');
const host = process.env.SUPABASE_DB_HOST || process.env.DB_HOST;
const pool = new Pool({
    user: process.env.SUPABASE_DB_USER || process.env.DB_USER,
    host: host,
    database: process.env.SUPABASE_DB_NAME || process.env.DB_NAME,
    password: process.env.SUPABASE_DB_PASSWORD || process.env.DB_PASSWORD,
    port: process.env.SUPABASE_DB_PORT || process.env.DB_PORT || 5432,
    ssl: host === 'localhost' || host === '127.0.0.1' ? false : {
        rejectUnauthorized: false // Necesario para Supabase
    },
    // Aumentar timeout para conexiones con Supabase Pooler
    connectionTimeoutMillis: 30000,
    // Timeout para consultas individuales
    idleTimeoutMillis: 30000,
    // Opciones adicionales para PostgreSQL
    options: '-c client_encoding=UTF8'
});

// --- 4. Definición de Rutas (Endpoints) de la API ---

/*
 * Endpoint: GET /health
 * Propósito: Ruta pública para verificar que el servidor está funcionando.
 * Usado por Render y otros servicios de monitoreo para health checks.
 */
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'OK', message: 'API is running' });
});

/*
 * Endpoint: POST /api/registro
 * Propósito: Ruta pública para registrar un nuevo usuario (Gerente) en la plataforma local.
 */
app.post('/api/registro', async (req, res) => {
    
    // 1. Obtener datos del cuerpo (body) de la petición HTTP.
    const { email, contrasena, nombre_completo } = req.body; 

    // 2. Validación de entrada (Input Validation).
    if (!email || !contrasena || !nombre_completo) { 
        return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    try {
        // 3. Hashear la contraseña
        const salt = await bcrypt.genSalt(10); 
        const contrasena_hash = await bcrypt.hash(contrasena, salt); 

        // 4. Insertar el nuevo usuario (Gerente)
        const query_usuario = `
            INSERT INTO usuarios (email, contrasena_hash, nombre_completo, rol) 
            VALUES ($1, $2, $3, $4)
            RETURNING id, email, nombre_completo, rol
        `;
        
        const resultado = await pool.query(query_usuario, [email, contrasena_hash, nombre_completo, 'Gerente']); 
        
        res.status(201).json({ 
            mensaje: 'Usuario gerente registrado con éxito.',
            usuario: resultado.rows[0]
        }); 

    } catch (error) {
        // Manejo de error específico: Violación de restricción 'UNIQUE'.
        if (error.code === '23505') {
            return res.status(400).json({ error: 'El correo electrónico ya está en uso.' }); 
        }
        
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: POST /api/login
 * Propósito: Ruta pública para autenticar un usuario y devolver un JWT.
 */
app.post('/api/login', async (req, res) => {
    
    // 1. Obtener credenciales del body.
    const { email, contrasena } = req.body; 

    // 2. Validación de entrada.
    if (!email || !contrasena) {
        return res.status(400).json({ error: 'Email y contraseña son obligatorios.' });
    }

    try {
        // 3. Buscar al usuario en la BD por su email.
        const query_usuario = 'SELECT * FROM usuarios WHERE email = $1';
        const resultado = await pool.query(query_usuario, [email]);

        // 4. Verificar si el usuario existe.
        if (resultado.rowCount === 0) {
            return res.status(401).json({ error: 'Credenciales inválidas.' }); 
        }

        // 5. El usuario existe, obtener sus datos.
        const usuario = resultado.rows[0];

        // 6. Comparar la contraseña enviada con el hash guardado en la BD.
        const es_contrasena_valida = await bcrypt.compare(contrasena, usuario.contrasena_hash); 

        if (!es_contrasena_valida) {
            return res.status(401).json({ error: 'Credenciales inválidas.' });
        }

        // 7. Si la contraseña es válida, crear el Token JWT.
        const payload = {
            id: usuario.id,
            rol: usuario.rol,
            nombre_completo: usuario.nombre_completo
        }; 

        // 8. Firmar el token.
        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        ); 

        // 9. Enviar el token JWT al cliente (frontend).
        res.json({ token: token });

    } catch (error) { 
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

/*
 * Endpoint: GET /api/productos
 * Propósito: Ruta protegida para obtener TODOS los productos.
 * Acepta parámetros de consulta (req.query) para ordenamiento dinámico.
 */
app.get('/api/productos', verificar_token, async (req, res) => { 
    try {
        const { ordenar_por, orden } = req.query;
        let col_orden = 'prod.nombre';
        let dir_orden = 'ASC';

        if (ordenar_por === 'id') {
            col_orden = 'prod.id';
        } else if (ordenar_por === 'nombre') {
            col_orden = 'prod.nombre';
        } else if (ordenar_por === 'stock' || ordenar_por === 'inventario') {
            col_orden = 'prod.inventario';
        } else if (ordenar_por === 'precio') {
            col_orden = 'prod.precio';
        }

        if (orden === 'desc' || orden === 'DESC') {
            dir_orden = 'DESC';
        } else if (orden === 'asc' || orden === 'ASC') {
            dir_orden = 'ASC';
        }
        
        const query_productos = `
            SELECT
                prod.*,
                prov.nombre AS nombre_proveedor
            FROM productos prod
            LEFT JOIN proveedores prov ON prod.proveedor_id = prov.id
            ORDER BY ${col_orden} ${dir_orden}
        `; 

        const resultado = await pool.query(query_productos); 

        res.json(resultado.rows); 

    } catch (error) { 
        console.error(error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: POST /api/productos
 * Propósito: Ruta protegida (solo Gerente) para crear un nuevo producto.
 */
app.post('/api/productos', verificar_token, async (req, res) => { 
    try {
        const { rol } = req.usuario_actual; 
        
        if (rol !== 'Gerente') { 
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        const { nombre, inventario, precio, proveedor_id } = req.body; 
        if (!nombre || inventario === undefined || !precio) { 
            return res.status(400).json({ error: 'Faltan campos obligatorios (nombre, inventario, precio).' }); 
        }

        const query_insertar = `
            INSERT INTO productos (nombre, inventario, precio, proveedor_id)
            VALUES ($1, $2, $3, $4)
            RETURNING * `;

        const valores = [nombre, inventario, precio, proveedor_id || null]; 
        const resultado = await pool.query(query_insertar, valores); 

        res.status(201).json(resultado.rows[0]); 

    } catch (error) { 
        if (error.code === '23503') { 
            return res.status(400).json({ error: 'El proveedor seleccionado no existe.'});
        }
        console.error("Error al crear producto.", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: PUT /api/productos/:id
 * Propósito: Ruta protegida (solo Gerente) para actualizar un producto existente.
 */
app.put('/api/productos/:id', verificar_token, async (req, res) => { 
    try {
        const { rol } = req.usuario_actual; 
        const producto_id = req.params.id; 
        const { nombre, inventario, precio, proveedor_id } = req.body; 

        if (rol !== 'Gerente') { 
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        if (!nombre || inventario === undefined || !precio) { 
            return res.status(400).json({ error: 'Faltan campos obligatorios (nombre, inventario, precio).' }); 
        }

        const query_actualizar = `
            UPDATE productos
            SET nombre = $1, inventario = $2, precio = $3, proveedor_id = $4
            WHERE id = $5
            RETURNING * `; 

        const valores = [nombre, parseInt(inventario, 10), parseFloat(precio), proveedor_id || null, producto_id]; 
        const resultado = await pool.query(query_actualizar, valores); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Producto no encontrado.' }); 
        }

        res.json(resultado.rows[0]); 

    } catch (error) { 
        if (error.code === '23503') { 
            return res.status(400).json({ error: 'El proveedor seleccionado no existe.'});
        }
        console.error(error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: DELETE /api/productos/:id
 * Propósito: Ruta protegida (solo Gerente) para eliminar un producto.
 */
app.delete('/api/productos/:id', verificar_token, async (req, res) => { 
    try {
        const { rol } = req.usuario_actual; 
        const producto_id = req.params.id; 

        if (rol !== 'Gerente') { 
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        const query_eliminar = `
            DELETE FROM productos
            WHERE id = $1
            RETURNING id 
        `; 
        
        const resultado = await pool.query(query_eliminar, [producto_id]); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Producto no encontrado.' }); 
        }

        res.status(200).json({ mensaje: `Producto con ID ${producto_id} eliminado con éxito.` }); 

    } catch (error) { 
        if (error.code === '23503') { 
            return res.status(400).json({ error: 'No se puede eliminar el producto porque está asociado a ventas existentes.' }); 
        }
        console.error(error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// --- CRUD (Create, Read, Update, Delete) de Clientes ---
// Estos endpoints siguen el mismo patrón de 'productos' pero son más simples
// y (en este caso) no requieren rol de 'Gerente'.

// GET /api/clientes (Leer todos con ordenamiento opcional)
app.get('/api/clientes', verificar_token, async (req, res) => { 
    try {
        const { ordenar_por, orden } = req.query;
        let col_orden = 'nombre';
        let dir_orden = 'ASC';

        if (ordenar_por === 'id') {
            col_orden = 'id';
        } else if (ordenar_por === 'nombre') {
            col_orden = 'nombre';
        }

        if (orden === 'desc' || orden === 'DESC') {
            dir_orden = 'DESC';
        } else if (orden === 'asc' || orden === 'ASC') {
            dir_orden = 'ASC';
        }

        const query_clientes = `SELECT * FROM clientes ORDER BY ${col_orden} ${dir_orden}`; 
        const resultado = await pool.query(query_clientes); 
        res.json(resultado.rows); 
    } catch (error) { 
        console.error("Error al obtener clientes:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// POST /api/clientes (Crear uno)
app.post('/api/clientes', verificar_token, async (req, res) => { 
    try {
        const { nombre, telefono } = req.body; 

        if (!nombre) { 
            return res.status(400).json({ error: 'El nombre del cliente es obligatorio.' }); 
        }

        const query_insertar = `
            INSERT INTO clientes (nombre, telefono)
            VALUES ($1, $2)
            RETURNING * `; 
        const valores = [nombre, telefono || null]; 
        const resultado = await pool.query(query_insertar, valores); 
        res.status(201).json(resultado.rows[0]); 
    } catch (error) { 
        console.error("Error al crear cliente:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// PUT /api/clientes/:id (Actualizar uno)
app.put('/api/clientes/:id', verificar_token, async (req, res) => { 
    try {
        const cliente_id = req.params.id; 
        const { nombre, telefono } = req.body; 

        if (!nombre) { 
            return res.status(400).json({ error: 'El nombre del cliente es obligatorio.' }); 
        }

        const query_actualizar = `
            UPDATE clientes
            SET nombre = $1, telefono = $2
            WHERE id = $3
            RETURNING * `; 
        const valores = [nombre, telefono || null, cliente_id]; 
        const resultado = await pool.query(query_actualizar, valores); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Cliente no encontrado.' }); 
        }
        res.json(resultado.rows[0]); 
    } catch (error) { 
        console.error("Error al actualizar cliente:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// DELETE /api/clientes/:id (Eliminar uno)
app.delete('/api/clientes/:id', verificar_token, async (req, res) => { 
    try {
        const cliente_id = req.params.id; 

        const query_eliminar = `
            DELETE FROM clientes
            WHERE id = $1
            RETURNING id 
        `; 
        const resultado = await pool.query(query_eliminar, [cliente_id]); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Cliente no encontrado.' }); 
        }
        res.status(200).json({ mensaje: `Cliente con ID ${cliente_id} eliminado con éxito.` }); 

    } catch (error) { 
        if (error.code === '23503') { 
            return res.status(400).json({ error: 'No se puede eliminar el cliente porque está asociado a ventas existentes.' }); 
        }
        console.error("Error al eliminar cliente:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// --- Endpoints de Reportes (Dashboard y Página de Reportes) ---

/*
 * Endpoint: GET /api/reportes/inventario_bajo
 * Propósito: Ruta protegida para el dashboard. Obtiene productos con stock bajo.
 */
app.get('/api/reportes/inventario_bajo', verificar_token, async (req, res) => { 
    try {
        const umbral_inventario = 5; 

        const query = `
            SELECT id, nombre, inventario 
            FROM productos 
            WHERE inventario < $1 
            ORDER BY inventario ASC
        `; 
        
        const resultado = await pool.query(query, [umbral_inventario]); 
        res.json(resultado.rows); 

    } catch (error) { 
        console.error("Error al obtener reporte de inventario bajo:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: GET /api/reportes/ventas_recientes
 * Propósito: Ruta protegida para el dashboard. Obtiene las 5 ventas más recientes.
 */
app.get('/api/reportes/ventas_recientes', verificar_token, async (req, res) => { 
    try {
        const limite_ventas = 5; 

        const query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente 
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            ORDER BY v.fecha DESC 
            LIMIT $1
        `; 
        
        const resultado = await pool.query(query, [limite_ventas]); 
        
        // Formatear datos (Transformación).
        // Esto es una buena práctica para que el frontend reciba los datos listos para mostrar.
        const ventas_formateadas = resultado.rows.map(venta => ({ 
            id: venta.id, 
            fecha: new Date(venta.fecha).toLocaleDateString('es-MX'), // Formato DD/MM/AAAA
            total: parseFloat(venta.total).toFixed(2), // Asegura 2 decimales.
            cliente: venta.nombre_cliente || 'Venta General' // Fallback por si no hay cliente.
        }));

        res.json(ventas_formateadas); 

    } catch (error) { 
        console.error("Error al obtener reporte de ventas recientes:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: GET /api/reportes/ventas_filtradas
 * Propósito: Ruta protegida para la pág. de reportes. Obtiene ventas en un rango de fechas.
 */
app.get('/api/reportes/ventas_filtradas', verificar_token, async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin } = req.query; 

        if (!fecha_inicio || !fecha_fin) { 
            return res.status(400).json({ error: 'Se requieren parámetros fecha_inicio y fecha_fin (YYYY-MM-DD).' });
        }

        const query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente 
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            WHERE v.fecha >= $1 
            AND v.fecha < ($2::date + '1 day'::interval)
            ORDER BY v.fecha DESC
        `;

        const resultado = await pool.query(query, [fecha_inicio, fecha_fin]);
        
        const ventas_formateadas = resultado.rows.map(venta => ({
            id: venta.id,
            fecha: new Date(venta.fecha).toLocaleString('es-MX'),
            total: parseFloat(venta.total).toFixed(2),
            cliente: venta.nombre_cliente || 'Venta General'
        }));

        res.json(ventas_formateadas);

    } catch (error) {
        console.error("Error al generar reporte de ventas filtradas:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

/*
 * Endpoint: GET /api/reportes/compras_filtradas
 * Propósito: Ruta protegida para la pág. de reportes. Obtiene compras en un rango de fechas.
 */
app.get('/api/reportes/compras_filtradas', verificar_token, async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin } = req.query; 

        if (!fecha_inicio || !fecha_fin) {
            return res.status(400).json({ error: 'Se requieren parámetros fecha_inicio y fecha_fin (YYYY-MM-DD).' });
        }

        const query = `
            SELECT 
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor 
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id 
            WHERE c.fecha >= $1 
            AND c.fecha < ($2::date + '1 day'::interval)
            ORDER BY c.fecha DESC
        `;
        
        const resultado = await pool.query(query, [fecha_inicio, fecha_fin]);
        
        const compras_formateadas = resultado.rows.map(compra => ({
            id: compra.id,
            fecha: new Date(compra.fecha).toLocaleString('es-MX'),
            total: parseFloat(compra.total).toFixed(2),
            proveedor: compra.nombre_proveedor || 'Compra General'
        }));

        res.json(compras_formateadas);

    } catch (error) {
        console.error("Error al generar reporte de compras filtradas:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// --- CRUD de Usuarios (Gestión de Empleados/Gerentes) ---

// POST /api/usuarios (Crear uno)
app.post('/api/usuarios', verificar_token, async (req, res) => { 
    
    const { rol: rol_gerente } = req.usuario_actual; 

    if (rol_gerente !== 'Gerente') { 
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden crear usuarios.' }); 
    }

    const { email, contrasena, rol: rol_nuevo, nombre_completo } = req.body; 

    if (!email || !contrasena || !rol_nuevo || !nombre_completo) { 
        return res.status(400).json({ error: 'Faltan campos obligatorios (email, contrasena, nombre_completo, rol).' }); 
    }
    if (rol_nuevo !== 'Gerente' && rol_nuevo !== 'Empleado') { 
        return res.status(400).json({ error: 'El rol debe ser "Gerente" o "Empleado".' }); 
    }

    const salt = await bcrypt.genSalt(10); 
    const contrasena_hash = await bcrypt.hash(contrasena, salt); 

    try {
        const query_insertar = `
            INSERT INTO usuarios (email, contrasena_hash, nombre_completo, rol)
            VALUES ($1, $2, $3, $4)
            RETURNING id, email, nombre_completo, rol, fecha_registro
        `; 
        
        const valores = [email, contrasena_hash, nombre_completo, rol_nuevo]; 
        const resultado = await pool.query(query_insertar, valores); 

        res.status(201).json(resultado.rows[0]); 

    } catch (error) { 
        if (error.code === '23505') { 
            return res.status(400).json({ error: 'El correo electrónico ya está en uso.' }); 
        }
        console.error("Error al crear usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// GET /api/usuarios (Leer todos)
app.get('/api/usuarios', verificar_token, async (req, res) => { 
    const { rol: rol_gerente } = req.usuario_actual; 

    if (rol_gerente !== 'Gerente') { 
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden listar usuarios.' }); 
    }

    try {
        const query_listar = `
            SELECT id, email, nombre_completo, rol, fecha_registro
            FROM usuarios
            ORDER BY email ASC
        `; 
        
        const resultado = await pool.query(query_listar); 
        res.json(resultado.rows); 

    } catch (error) { 
        console.error("Error al listar usuarios:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// PUT /api/usuarios/:id (Actualizar uno)
app.put('/api/usuarios/:id', verificar_token, async (req, res) => { 
    const { rol: rol_gerente } = req.usuario_actual; 
    const usuario_id_a_modificar = req.params.id; 
    const { rol: nuevo_rol } = req.body; 

    if (rol_gerente !== 'Gerente') { 
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden modificar usuarios.' }); 
    }

    if (!nuevo_rol || (nuevo_rol !== 'Gerente' && nuevo_rol !== 'Empleado')) { 
        return res.status(400).json({ error: 'El rol proporcionado es inválido. Debe ser "Gerente" o "Empleado".' }); 
    }

    try {
        const query_actualizar = `
            UPDATE usuarios
            SET rol = $1
            WHERE id = $2
            RETURNING id, email, rol
        `; 
        
        const valores = [nuevo_rol, usuario_id_a_modificar]; 
        const resultado = await pool.query(query_actualizar, valores); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Usuario no encontrado.' }); 
        }

        res.json(resultado.rows[0]); 

    } catch (error) { 
        console.error("Error al actualizar usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// DELETE /api/usuarios/:id (Eliminar uno)
app.delete('/api/usuarios/:id', verificar_token, async (req, res) => { 
    const { rol: rol_gerente, id: id_gerente_actual } = req.usuario_actual; 
    const usuario_id_a_eliminar = parseInt(req.params.id, 10); 

    if (rol_gerente !== 'Gerente') { 
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden eliminar usuarios.' }); 
    }

    if (usuario_id_a_eliminar === id_gerente_actual) { 
        return res.status(400).json({ error: 'Un Gerente no puede eliminarse a sí mismo.' }); 
    }

    try {
        const query_eliminar = `
            DELETE FROM usuarios
            WHERE id = $1
            RETURNING id
        `; 
        
        const resultado = await pool.query(query_eliminar, [usuario_id_a_eliminar]); 

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Usuario no encontrado.' }); 
        }

        res.status(200).json({ mensaje: `Usuario con ID ${usuario_id_a_eliminar} eliminado con éxito.` }); 

    } catch (error) { 
        console.error("Error al eliminar usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});


// --- CRUD de Proveedores ---

// GET /api/proveedores (Leer todos con ordenamiento opcional)
app.get('/api/proveedores', verificar_token, async (req, res) => {
    try {
        const { ordenar_por, orden } = req.query;
        let col_orden = 'nombre';
        let dir_orden = 'ASC';

        if (ordenar_por === 'id') {
            col_orden = 'id';
        } else if (ordenar_por === 'nombre') {
            col_orden = 'nombre';
        }

        if (orden === 'desc' || orden === 'DESC') {
            dir_orden = 'DESC';
        } else if (orden === 'asc' || orden === 'ASC') {
            dir_orden = 'ASC';
        }

        const query_listar = `
            SELECT id, nombre, telefono, email, direccion
            FROM proveedores
            ORDER BY ${col_orden} ${dir_orden}
        `;
        const resultado = await pool.query(query_listar);
        res.json(resultado.rows);
    } catch (error) {
        console.error("Error al listar proveedores:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// POST /api/proveedores (Crear uno)
app.post('/api/proveedores', verificar_token, async (req, res) => {
    const { nombre, telefono, email, direccion } = req.body;

    if (!nombre) { 
        return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
    }
    try {
        const query_insertar = `
            INSERT INTO proveedores (nombre, telefono, email, direccion)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `;
        const valores = [ nombre, telefono || null, email || null, direccion || null ];
        const resultado = await pool.query(query_insertar, valores);
        res.status(201).json(resultado.rows[0]);
    } catch (error) {
        if (error.code === '23505') { 
            return res.status(400).json({ error: `El proveedor con el nombre "${nombre}" ya existe.` });
        }
        console.error("Error al crear proveedor:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// PUT /api/proveedores/:id (Actualizar uno)
app.put('/api/proveedores/:id', verificar_token, async (req, res) => {
    try {
        const proveedor_id = req.params.id; 
        const { nombre, telefono, email, direccion } = req.body;

        if (!nombre) { 
            return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
        }

        const query_actualizar = `
            UPDATE proveedores
            SET nombre = $1, telefono = $2, email = $3, direccion = $4
            WHERE id = $5
            RETURNING * `; 
        const valores = [ nombre, telefono || null, email || null, direccion || null, proveedor_id ];
        const resultado = await pool.query(query_actualizar, valores);

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Proveedor no encontrado.' });
        }
        res.json(resultado.rows[0]);
    } catch (error) {
        console.error("Error al actualizar proveedor:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// DELETE /api/proveedores/:id (Eliminar uno)
app.delete('/api/proveedores/:id', verificar_token, async (req, res) => {
    try {
        const proveedor_id = req.params.id; 
        const query_eliminar = `
            DELETE FROM proveedores
            WHERE id = $1
            RETURNING id 
        `;
        const resultado = await pool.query(query_eliminar, [proveedor_id]);

        if (resultado.rowCount === 0) { 
            return res.status(404).json({ error: 'Proveedor no encontrado.' });
        }
        res.status(200).json({ mensaje: `Proveedor con ID ${proveedor_id} eliminado con éxito.` });
    } catch (error) {
        if (error.code === '23503') { 
            return res.status(400).json({ error: 'No se puede eliminar el proveedor porque está asociado a otros registros (ej. productos).' });
        }
        console.error("Error al eliminar proveedor:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// --- Endpoints de Compras (Gestión de Inventario Entrante) ---

// Endpoint: GET /api/compras (Con filtros dinámicos y ordenamiento)
app.get('/api/compras', verificar_token, async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin, proveedor_id, compra_id, ordenar_por, orden } = req.query;

        let query = `
            SELECT
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id
            WHERE 1=1
        `;

        const valores = [];
        let contador = 1;

        if (compra_id) {
            query += ` AND c.id = $${contador}`;
            valores.push(compra_id);
            contador++;
        }

        if (proveedor_id) {
            query += ` AND c.proveedor_id = $${contador}`;
            valores.push(proveedor_id);
            contador++;
        }

        if (fecha_inicio) {
            query += ` AND c.fecha >= $${contador}`;
            valores.push(fecha_inicio);
            contador++;
        }

        if (fecha_fin) {
            query += ` AND c.fecha < ($${contador}::date + '1 day'::interval)`;
            valores.push(fecha_fin);
            contador++;
        }

        let col_orden = 'c.fecha';
        let dir_orden = 'DESC';

        if (ordenar_por === 'id') {
            col_orden = 'c.id';
        } else if (ordenar_por === 'fecha') {
            col_orden = 'c.fecha';
        } else if (ordenar_por === 'total') {
            col_orden = 'c.total';
        }

        if (orden === 'desc' || orden === 'DESC') {
            dir_orden = 'DESC';
        } else if (orden === 'asc' || orden === 'ASC') {
            dir_orden = 'ASC';
        }

        query += ` ORDER BY ${col_orden} ${dir_orden}`;

        const resultado = await pool.query(query, valores);

        const historial_formateado = resultado.rows.map(compra => ({
            id: compra.id,
            fecha: new Date(compra.fecha).toLocaleString('es-MX'),
            total: parseFloat(compra.total).toFixed(2),
            proveedor: compra.nombre_proveedor || 'Proveedor Desconocido'
        }));

        res.json(historial_formateado);

    } catch (error) {
        console.error("Error al filtrar compras:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

/*
 * Endpoint: POST /api/compras
 * Propósito: Ruta protegida para registrar una compra y AUMENTAR el stock.
 * Requiere: Transacción SQL.
 */
app.post('/api/compras', verificar_token, async (req, res) => {
    const { proveedor_id, productos } = req.body; 

    if (!productos || productos.length === 0) {
        return res.status(400).json({ error: 'La lista de productos no puede estar vacía.' });
    }
    for (const prod of productos) {
        if (!prod.producto_id || !prod.cantidad || prod.cantidad <= 0 || prod.costo_unitario === undefined || prod.costo_unitario < 0) {
            return res.status(400).json({ error: 'Cada producto debe tener producto_id, cantidad positiva y costo_unitario no negativo.' });
        }
    }

    const cliente = await pool.connect(); 

    try {
        await cliente.query('BEGIN'); 

        let total_compra = 0;
        for (const prod of productos) {
            total_compra += prod.cantidad * prod.costo_unitario;
        }
        total_compra = parseFloat(total_compra.toFixed(2)); 

        const query_compra = `
            INSERT INTO compras (proveedor_id, total)
            VALUES ($1, $2)
            RETURNING id
        `; 
        const resultado_compra = await cliente.query(query_compra, [proveedor_id || null, total_compra]);
        const nueva_compra_id = resultado_compra.rows[0].id; 

        const query_detalle_base = `
            INSERT INTO detalle_compras (compra_id, producto_id, cantidad, costo_unitario)
            VALUES ($1, $2, $3, $4)
        `;
        const query_update_stock = `
            UPDATE productos 
            SET inventario = inventario + $1 
            WHERE id = $2
        `;

        for (const prod of productos) {
            await cliente.query(query_detalle_base, [
                nueva_compra_id,
                prod.producto_id,
                prod.cantidad,
                prod.costo_unitario
            ]);

            await cliente.query(query_update_stock, [
                prod.cantidad, 
                prod.producto_id
            ]);
        }

        await cliente.query('COMMIT'); 

        res.status(201).json({ mensaje: 'Compra registrada con éxito (inventario actualizado).', compra_id: nueva_compra_id, total: total_compra });

    } catch (error) {
        await cliente.query('ROLLBACK'); 

        if (error.code === '23503') { 
            return res.status(400).json({ error: 'Error de referencia: El proveedor o uno de los productos no existe.' });
        }

        console.error("Error al registrar compra:", error);
        res.status(400).json({ error: error.message || 'Error interno del servidor al registrar la compra.' });

    } finally {
        cliente.release(); 
    }
});

/*
 * Endpoint: POST /api/ventas
 * Propósito: Ruta protegida para registrar una venta y DESCONTAR el stock, rastreando el usuario que la realiza.
 * Requiere: Transacción SQL con bloqueo de filas (SELECT FOR UPDATE).
 */
app.post('/api/ventas', verificar_token, async (req, res) => { 
    const { id: usuario_id } = req.usuario_actual; 
    const { cliente_id, productos_vendidos } = req.body; 

    if (!productos_vendidos || productos_vendidos.length === 0) { 
        return res.status(400).json({ error: 'La lista de productos no puede estar vacía.' }); 
    }

    const cliente = await pool.connect(); 

    try {
        await cliente.query('BEGIN'); 

        const ids_productos = productos_vendidos.map(p => p.producto_id); 
        
        const query_productos = `
            SELECT id, inventario, precio 
            FROM productos 
            WHERE id = ANY($1::int[])
            FOR UPDATE
        `; 
        const resultado_productos = await cliente.query(query_productos, [ids_productos]); 

        let total_venta = 0; 
        const mapa_productos = new Map(resultado_productos.rows.map(p => [p.id, p])); 

        for (const producto_solicitado of productos_vendidos) { 
            const producto_db = mapa_productos.get(producto_solicitado.producto_id); 

            if (!producto_db) { 
                throw new Error(`El producto con ID ${producto_solicitado.producto_id} no existe.`); 
            }

            if (producto_db.inventario < producto_solicitado.cantidad) { 
                throw new Error(`Inventario insuficiente para el producto con ID: ${producto_solicitado.id || producto_solicitado.producto_id}`); 
            }

            total_venta += producto_db.precio * producto_solicitado.cantidad; 
        }

        const query_venta = `
            INSERT INTO ventas (cliente_id, total, usuario_id)
            VALUES ($1, $2, $3)
            RETURNING id
        `; 
        const resultado_venta = await cliente.query(query_venta, [cliente_id || null, total_venta, usuario_id]); 
        const nueva_venta_id = resultado_venta.rows[0].id; 

        for (const producto_solicitado of productos_vendidos) { 
            const producto_db = mapa_productos.get(producto_solicitado.producto_id); 

            const query_detalle = `
                INSERT INTO detalle_ventas (venta_id, producto_id, cantidad, precio_unitario)
                VALUES ($1, $2, $3, $4)
            `; 
            await cliente.query(query_detalle, [
                nueva_venta_id,
                producto_solicitado.producto_id,
                producto_solicitado.cantidad,
                producto_db.precio 
            ]);

            const query_update_stock = `
                UPDATE productos
                SET inventario = inventario - $1
                WHERE id = $2
            `; 
            await cliente.query(query_update_stock, [producto_solicitado.cantidad, producto_solicitado.producto_id]); 
        }

        await cliente.query('COMMIT'); 
        
        res.status(201).json({ mensaje: 'Venta registrada con éxito.', venta_id: nueva_venta_id, total: total_venta }); 

    } catch (error) { 
        await cliente.query('ROLLBACK'); 
        console.error(error); 
        res.status(400).json({ error: error.message }); 

    } finally { 
        cliente.release(); 
    }
});

// Endpoint: GET /api/ventas (Con filtros dinámicos y ordenamiento)
app.get('/api/ventas', verificar_token, async (req, res) => { 
    try {
        const { fecha_inicio, fecha_fin, cliente_id, venta_id, ordenar_por, orden } = req.query;

        let query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente, u.nombre_completo AS nombre_usuario
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            LEFT JOIN usuarios u ON v.usuario_id = u.id
            WHERE 1=1
        `;
        
        const valores = [];
        let contador = 1; 

        // Si el usuario es Empleado, solo puede ver sus propias ventas
        if (req.usuario_actual.rol === 'Empleado') {
            query += ` AND v.usuario_id = $${contador}`;
            valores.push(req.usuario_actual.id);
            contador++;
        } 

        if (venta_id) {
            query += ` AND v.id = $${contador}`;
            valores.push(venta_id);
            contador++;
        }

        if (cliente_id) {
            query += ` AND v.cliente_id = $${contador}`;
            valores.push(cliente_id);
            contador++;
        }

        if (fecha_inicio) {
            query += ` AND v.fecha >= $${contador}`;
            valores.push(fecha_inicio);
            contador++;
        }

        if (fecha_fin) {
            query += ` AND v.fecha < ($${contador}::date + '1 day'::interval)`;
            valores.push(fecha_fin);
            contador++;
        }

        let col_orden = 'v.fecha';
        let dir_orden = 'DESC';

        if (ordenar_por === 'id') {
            col_orden = 'v.id';
        } else if (ordenar_por === 'fecha') {
            col_orden = 'v.fecha';
        } else if (ordenar_por === 'total') {
            col_orden = 'v.total';
        }

        if (orden === 'desc' || orden === 'DESC') {
            dir_orden = 'DESC';
        } else if (orden === 'asc' || orden === 'ASC') {
            dir_orden = 'ASC';
        }

        query += ` ORDER BY ${col_orden} ${dir_orden}`;

        const resultado = await pool.query(query, valores); 

        const historial_formateado = resultado.rows.map(venta => ({ 
            id: venta.id,
            fecha: new Date(venta.fecha).toLocaleString('es-MX'), 
            total: parseFloat(venta.total).toFixed(2),
            cliente: venta.nombre_cliente || 'Venta General',
            usuario: venta.nombre_usuario || 'Sistema'
        }));

        res.json(historial_formateado); 

    } catch (error) { 
        console.error("Error al filtrar ventas:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: GET /api/ventas/:id
 * Propósito: Ruta protegida para obtener los detalles de UNA venta específica.
 */
app.get('/api/ventas/:id', verificar_token, async (req, res) => { 
    try {
        const venta_id = req.params.id; 

        const query_venta = `
            SELECT
                v.id, v.fecha, v.total, v.usuario_id, c.nombre AS nombre_cliente, u.nombre_completo AS nombre_usuario
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id
            LEFT JOIN usuarios u ON v.usuario_id = u.id
            WHERE v.id = $1
        `; 

        const resultado_venta = await pool.query(query_venta, [venta_id]); 

        if (resultado_venta.rowCount === 0) { 
            return res.status(404).json({ error: 'Venta no encontrada.' }); 
        }
        const venta_cabecera = resultado_venta.rows[0]; 

        // Si el usuario es Empleado, no puede ver ventas de otros usuarios
        if (req.usuario_actual.rol === 'Empleado' && venta_cabecera.usuario_id !== req.usuario_actual.id) {
            return res.status(403).json({ error: 'Acceso denegado. No tienes permisos para ver esta venta.' });
        } 

        const query_detalles = `
            SELECT
                dv.cantidad, dv.precio_unitario, p.nombre AS nombre_producto, p.id AS producto_id
            FROM detalle_ventas dv
            JOIN productos p ON dv.producto_id = p.id
            WHERE dv.venta_id = $1
        `; 

        const resultado_detalles = await pool.query(query_detalles, [venta_id]); 

        const respuesta_formateada = { 
            id: venta_cabecera.id,
            fecha: new Date(venta_cabecera.fecha).toLocaleString('es-MX'),
            total: parseFloat(venta_cabecera.total).toFixed(2),
            cliente: venta_cabecera.nombre_cliente || 'Venta General',
            vendedor: venta_cabecera.nombre_usuario || 'Desconocido',
            detalles: resultado_detalles.rows.map(detalle => ({
                producto_id: detalle.producto_id,
                nombre_producto: detalle.nombre_producto,
                cantidad: detalle.cantidad,
                precio_unitario: parseFloat(detalle.precio_unitario).toFixed(2),
                subtotal: (detalle.cantidad * parseFloat(detalle.precio_unitario)).toFixed(2)
            }))
        };

        res.json(respuesta_formateada); 

    } catch (error) { 
        console.error("Error al obtener detalles de la venta:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: GET /api/compras/:id
 * Propósito: Ruta protegida para obtener los detalles de UNA compra específica.
 */
app.get("/api/compras/:id", verificar_token, async (req, res) => {
    try {
        const compra_id = req.params.id; 

        const query_compra = `
            SELECT
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id
            WHERE c.id = $1
        `; 

        const resultado_compra = await pool.query(query_compra, [compra_id]);

        if (resultado_compra.rowCount === 0) {
            return res.status(404).json({ error: "Compra no encontrada." });
        }
        const compra_cabecera = resultado_compra.rows[0];

        const query_detalles = `
            SELECT
                dc.cantidad, dc.costo_unitario, p.nombre AS nombre_producto, p.id AS producto_id
            FROM detalle_compras dc
            JOIN productos p ON dc.producto_id = p.id
            WHERE dc.compra_id = $1
        `; 

        const resultado_detalles = await pool.query(query_detalles, [compra_id]);

        const respuesta_formateada = {
            id: compra_cabecera.id,
            fecha: new Date(compra_cabecera.fecha).toLocaleString("es-MX"),
            total: parseFloat(compra_cabecera.total).toFixed(2),
            proveedor: compra_cabecera.nombre_proveedor || "Compra General",
            detalles: resultado_detalles.rows.map((node) => ({
                producto_id: node.producto_id,
                nombre_producto: node.nombre_producto,
                cantidad: node.cantidad,
                costo_unitario: parseFloat(node.costo_unitario).toFixed(2),
                subtotal: (node.cantidad * parseFloat(node.costo_unitario)).toFixed(2),
            })),
        };

        res.json(respuesta_formateada);
    } catch (error) {
        console.error("Error al obtener detalles de la compra:", error);
        res.status(500).json({ error: "Error interno del servidor." });
    }
});

// --- 4.5. Integración de Rutas de Analytics (SQL Simplificado) ---

/*
 * Importar y montar las rutas de Analytics.
 * Estas rutas han sido simplificadas a consultas SQL puras y se eliminó ml-regression.
 */
const create_analytics_routes = require('./src/routes/analytics_routes');
const analytics_router = create_analytics_routes(pool, verificar_token);
app.use('/api/analytics', analytics_router);

// --- 5. Iniciar el Servidor ---

app.listen(PUERTO, () => {
    console.log(` Servidor corriendo en el puerto ${PUERTO}`);
    console.log(` Ambiente: ${process.env.NODE_ENV || "development"}`);
    console.log(` Health check disponible en: /health`);
    console.log(` Analytics disponibles en: /api/analytics/dashboard`);
});
