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
 * Propósito: Ruta pública para registrar una nueva empresa y su primer usuario (Gerente).
 * Requiere: Transacción SQL para asegurar la atomicidad (o todo o nada).
 */
app.post('/api/registro', async (req, res) => { // Define la ruta y el método HTTP (Hypertext Transfer Protocol) POST.
    
    // 1. Obtener datos del cuerpo (body) de la petición HTTP.
    // 'req.body' es el objeto JSON que envía el frontend.
    const { email, contrasena, nombre_empresa } = req.body; // Desestructuración de objeto.

    // 2. Validación de entrada (Input Validation).
    if (!email || !contrasena || !nombre_empresa) { 
        // Si faltan campos, devuelve un error 400 (Bad Request).
        return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    // 3. Hashear la contraseña
    // Genera un "salt" (una cadena aleatoria) para añadir a la contraseña antes de hashear.
    // Esto previene ataques de "tabla arcoíris" (rainbow table). 10 rondas es un buen balance de seguridad/velocidad.
    const salt = await bcrypt.genSalt(10); 
    // Hashea la contraseña del usuario combinada con el salt.
    const contrasena_hash = await bcrypt.hash(contrasena, salt); 

    // 4. Adquirir un Cliente del Pool para una Transacción.
    // Una transacción SQL (Structured Query Language) agrupa múltiples operaciones. 
    // Si una falla, todas se revierten (ROLLBACK).
    const cliente = await pool.connect(); // Obtiene una conexión (cliente) del pool.

    try {
        // --- INICIO DE LA TRANSACCIÓN ---
        // Envía el comando SQL 'BEGIN' para iniciar la transacción.
        await cliente.query('BEGIN');

        // 5. Operación 1: Insertar la nueva micro_empresa
        const query_empresa = `
            INSERT INTO micro_empresas (nombre) 
            VALUES ($1) 
            RETURNING id
        `; // $1 es un "placeholder" para prevenir Inyección SQL.
           // "RETURNING id" devuelve el ID recién generado por la BD.
        
        // Ejecuta la consulta (query) pasando los valores de forma segura.
        const resultado_empresa = await cliente.query(query_empresa, [nombre_empresa]); 
        // Captura el ID de la empresa recién creada.
        const nueva_empresa_id = resultado_empresa.rows[0].id; 

        // 6. Operación 2: Insertar el nuevo usuario (Gerente)
        const query_usuario = `
            INSERT INTO usuarios (email, contrasena_hash, empresa_id, rol) 
            VALUES ($1, $2, $3, $4)
        `; // $1, $2... son los placeholders.
        
        // Ejecuta la segunda consulta, usando el ID de la empresa creada (nueva_empresa_id).
        await cliente.query(query_usuario, [email, contrasena_hash, nueva_empresa_id, 'Gerente']); 

        // 7. Si ambas operaciones tuvieron éxito, confirma la transacción.
        await cliente.query('COMMIT'); // Envía el comando SQL 'COMMIT'.
        
        // --- FIN DE LA TRANSACCIÓN ---
        
        // Responde al cliente con un estado HTTP 201 (Created).
        res.status(201).json({ mensaje: 'Empresa y usuario registrados con éxito.' }); 

    } catch (error) {
        // 8. Si cualquier 'await' dentro del 'try' falla, se ejecuta el 'catch'.
        // Deshace todos los cambios hechos en esta transacción.
        await cliente.query('ROLLBACK'); // Envía el comando SQL 'ROLLBACK'.

        // Manejo de error específico: Violación de restricción 'UNIQUE'.
        if (error.code === '23505') { // '23505' es el código de error de PG para 'unique_violation'.
            return res.status(400).json({ error: 'El correo electrónico ya está en uso.' }); 
        }
        
        console.error(error); // Muestra el error en la consola del servidor (para debugging).
        // Responde con un error genérico 500 (Internal Server Error).
        res.status(500).json({ error: 'Error interno del servidor.' }); 

    } finally {
        // 9. Siempre (ya sea éxito o error) libera el cliente.
        // Esto devuelve la conexión al pool para que otro usuario la pueda usar.
        cliente.release(); 
    }
});

/*
 * Endpoint: POST /api/login
 * Propósito: Ruta pública para autenticar un usuario y devolver un JWT.
 */
app.post('/api/login', async (req, res) => { // Ruta pública.
    
    // 1. Obtener credenciales del body.
    const { email, contrasena } = req.body; // (obtener datos).

    // 2. Validación de entrada.
    if (!email || !contrasena) {
        return res.status(400).json({ error: 'Email y contraseña son obligatorios.' }); // (validación).
    }

    try {
        // 3. Buscar al usuario en la BD por su email.
        const query_usuario = 'SELECT * FROM usuarios WHERE email = $1'; // (query SQL).
        const resultado = await pool.query(query_usuario, [email]); // (ejecutar query).

        // 4. Verificar si el usuario existe.
        if (resultado.rowCount === 0) { // rowCount es la cantidad de filas devueltas.
            // Devuelve un error 401 (Unauthorized). Usamos un mensaje genérico
            // para no darle pistas a un atacante (ej. "el usuario no existe").
            return res.status(401).json({ error: 'Credenciales inválidas.' }); 
        }

        // 5. El usuario existe, obtener sus datos.
        const usuario = resultado.rows[0]; // (obtener fila).

        // 6. Comparar la contraseña enviada con el hash guardado en la BD.
        // bcrypt.compare hace el proceso de hashear la 'contrasena' enviada y compararla con el 'usuario.contrasena_hash'.
        const es_contrasena_valida = await bcrypt.compare(contrasena, usuario.contrasena_hash); 

        if (!es_contrasena_valida) { // Si la comparación falla.
            return res.status(401).json({ error: 'Credenciales inválidas.' }); // (error 401).
        }

        // 7. Si la contraseña es válida, crear el Token JWT.
        // El "payload" (carga útil) es la información que guardamos DENTRO del token.
        // NO incluir datos sensibles aquí, ya que el payload es visible (aunque no modificable).
        const payload = {
            id: usuario.id,
            rol: usuario.rol,
            empresa_id: usuario.empresa_id
        }; 

        // 8. Firmar el token.
        const token = jwt.sign(
            payload, // La información a guardar.
            process.env.JWT_SECRET, // El "secreto" (del .env) usado para la firma criptográfica.
            { expiresIn: '1h' } // Opciones: el token expira en 1 hora.
        ); 

        // 9. Enviar el token JWT al cliente (frontend).
        res.json({ token: token }); // (enviar respuesta).

    } catch (error) { 
        console.error(error); // (log de error).
        res.status(500).json({ error: 'Error interno del servidor.' }); // (error 500).
    }
});

/*
 * Endpoint: GET /api/productos
 * Propósito: Ruta protegida para obtener TODOS los productos de la empresa del usuario.
 */
// Esta ruta usa el middleware 'verificar_token'. Si el token no es válido,
// la petición ni siquiera llegará al 'async (req, res)'.
app.get('/api/productos', verificar_token, async (req, res) => { 
    try {
        // 1. Obtener 'empresa_id' del token.
        // 'req.usuario_actual' fue inyectado por el middleware 'verificar_token'.
        const { empresa_id } = req.usuario_actual; 
        
        // 2. Definir la consulta SQL.
        // Se usa un LEFT JOIN (un tipo de unión de tablas) para traer también el
        // nombre del proveedor, aunque el producto no tenga uno asignado (mostraría NULL).
        const query_productos = `
            SELECT
                prod.*,
                prov.nombre AS nombre_proveedor
            FROM productos prod
            LEFT JOIN proveedores prov ON prod.proveedor_id = prov.id
            WHERE prod.empresa_id = $1
            ORDER BY prod.nombre ASC
        `; // "prod" y "prov" son alias de tabla. "ASC" es orden ascendente.

        // 3. Ejecutar la consulta filtrando por la empresa del token.
        const resultado = await pool.query(query_productos, [empresa_id]); 

        // 4. Devolver la lista (array) de productos.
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
        // 1. Verificar el ROL (Autorización o AuthZ).
        const { rol, empresa_id } = req.usuario_actual; // (obtener datos del token).
        
        if (rol !== 'Gerente') { // Si no es gerente.
            // Devuelve un error 403 (Forbidden). El usuario está autenticado (401)
            // pero no tiene permisos (403).
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        // 2. Obtener datos del producto del body.
        const { nombre, inventario, precio , proveedor_id} = req.body; 
        if (!nombre || inventario === undefined || !precio) { // (validación).
            return res.status(400).json({ error: 'Faltan campos obligatorios (nombre, inventario, precio).' }); 
        }

        // 3. Insertar en la BD.
        const query_insertar = `
            INSERT INTO productos (empresa_id, nombre, inventario, precio, proveedor_id)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING * `; // RETURNING * devuelve el objeto completo recién insertado.

        // Usamos 'proveedor_id || null' para asegurar que se inserte NULL si viene undefined o vacío.
        const valores = [empresa_id, nombre, inventario, precio, proveedor_id || null]; 
        const resultado = await pool.query(query_insertar, valores); 

        // 4. Devolver el nuevo producto con estado 201.
        res.status(201).json(resultado.rows[0]); 

    } catch (error) { 
        // 5. Manejar error de FK (Foreign Key o Llave Foránea).
        // Esto ocurre si se envía un 'proveedor_id' que no existe en la tabla 'proveedores'.
        if (error.code === '23503') { // '23503' es 'foreign_key_violation'.
            return res.status(400).json({ error: 'El proveedor seleccionado no existe.'});
        }
        console.error("Error al crear producto.",error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

/*
 * Endpoint: PUT /api/productos/:id
 * Propósito: Ruta protegida (solo Gerente) para actualizar un producto existente.
 */
app.put('/api/productos/:id', verificar_token, async (req, res) => { 
    try {
        // 1. Verificar Rol y obtener datos.
        const { rol, empresa_id } = req.usuario_actual; // (datos del token).
        // Obtiene el ID del producto de los parámetros de la URL (ej. /api/productos/15).
        const producto_id = req.params.id; 
        const { nombre, inventario, precio, proveedor_id } = req.body; // (datos del body).

        if (rol !== 'Gerente') { // (chequeo de rol Gerente).
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        if (!nombre || inventario === undefined || !precio) { // (validación).
            return res.status(400).json({ error: 'Faltan campos obligatorios (nombre, inventario, precio).' }); 
        }

        // 2. Construir y ejecutar la consulta UPDATE.
        const query_actualizar = `
            UPDATE productos
            SET nombre = $1, inventario = $2, precio = $3, proveedor_id = $4
            WHERE id = $5 AND empresa_id = $6
            RETURNING * `; // Es VITAL filtrar por 'empresa_id' además de 'id', para que un Gerente
           // no pueda actualizar (accidental o maliciosamente) productos de OTRA empresa.

        // 3. Parsear los tipos de datos. req.body siempre envía strings.
        const valores = [nombre, parseInt(inventario, 10), parseFloat(precio), proveedor_id || null, producto_id, empresa_id]; 
        const resultado = await pool.query(query_actualizar, valores); 

        // 4. Verificar si se actualizó algo.
        if (resultado.rowCount === 0) { // (rowCount check).
            // Si rowCount es 0, es porque el ID no existe O no pertenece a esa empresa_id.
            return res.status(404).json({ error: 'Producto no encontrado o no pertenece a esta empresa.' }); // Error 404 (Not Found).
        }

        // 5. Devolver el producto actualizado.
        res.json(resultado.rows[0]); // (respuesta exitosa).

    } catch (error) { 
        if (error.code === '23503') { // (error de FK).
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
        // 1. Verificar Rol y obtener datos.
        const { rol, empresa_id } = req.usuario_actual; // (datos del token).
        const producto_id = req.params.id; // (datos de params).

        if (rol !== 'Gerente') { // (chequeo de rol Gerente).
            return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de Gerente.' }); 
        }

        // 2. Construir y ejecutar la consulta DELETE.
        const query_eliminar = `
            DELETE FROM productos
            WHERE id = $1 AND empresa_id = $2
            RETURNING id 
        `; // También filtramos por empresa_id por seguridad.
        
        const resultado = await pool.query(query_eliminar, [producto_id, empresa_id]); 

        // 3. Verificar si se eliminó algo.
        if (resultado.rowCount === 0) { // (rowCount check).
            return res.status(404).json({ error: 'Producto no encontrado o no pertenece a esta empresa.' }); 
        }

        // 4. Devolver confirmación.
        res.status(200).json({ mensaje: `Producto con ID ${producto_id} eliminado con éxito.` }); // HTTP 200 (OK).

    } catch (error) { 
        // 5. Manejar error de FK (Foreign Key).
        // Esto ocurre si el producto está siendo referenciado en la tabla 'detalle_ventas'.
        if (error.code === '23503') { // (error de FK).
            return res.status(400).json({ error: 'No se puede eliminar el producto porque está asociado a ventas existentes.' }); 
        }
        console.error(error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// --- CRUD (Create, Read, Update, Delete) de Clientes ---
// Estos endpoints siguen el mismo patrón de 'productos' pero son más simples
// y (en este caso) no requieren rol de 'Gerente'.

// GET /api/clientes (Leer todos)
app.get('/api/clientes', verificar_token, async (req, res) => { 
    try {
        const { empresa_id } = req.usuario_actual; // (filtrar por empresa).
        const query_clientes = 'SELECT * FROM clientes WHERE empresa_id = $1 ORDER BY nombre ASC'; 
        const resultado = await pool.query(query_clientes, [empresa_id]); 
        res.json(resultado.rows); 
    } catch (error) { 
        console.error("Error al obtener clientes:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// POST /api/clientes (Crear uno)
app.post('/api/clientes', verificar_token, async (req, res) => { 
    try {
        const { empresa_id } = req.usuario_actual; // (asociar a empresa).
        const { nombre, telefono } = req.body; 

        if (!nombre) { // (validación).
            return res.status(400).json({ error: 'El nombre del cliente es obligatorio.' }); 
        }

        const query_insertar = `
            INSERT INTO clientes (empresa_id, nombre, telefono)
            VALUES ($1, $2, $3)
            RETURNING * `; 
        const valores = [empresa_id, nombre, telefono || null]; // (usar null).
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const cliente_id = req.params.id; 
        const { nombre, telefono } = req.body; 

        if (!nombre) { // (validación).
            return res.status(400).json({ error: 'El nombre del cliente es obligatorio.' }); 
        }

        const query_actualizar = `
            UPDATE clientes
            SET nombre = $1, telefono = $2
            WHERE id = $3 AND empresa_id = $4
            RETURNING * `; // (filtro de seguridad).
        const valores = [nombre, telefono || null, cliente_id, empresa_id]; 
        const resultado = await pool.query(query_actualizar, valores); 

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Cliente no encontrado o no pertenece a esta empresa.' }); 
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const cliente_id = req.params.id; 

        const query_eliminar = `
            DELETE FROM clientes
            WHERE id = $1 AND empresa_id = $2
            RETURNING id 
        `; // (filtro de seguridad).
        const resultado = await pool.query(query_eliminar, [cliente_id, empresa_id]); 

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Cliente no encontrado o no pertenece a esta empresa.' }); 
        }
        res.status(200).json({ mensaje: `Cliente con ID ${cliente_id} eliminado con éxito.` }); 

    } catch (error) { 
        if (error.code === '23503') { // (error de FK en 'ventas').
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const umbral_inventario = 5; // Umbral "quemado" (hardcoded).

        const query = `
            SELECT id, nombre, inventario 
            FROM productos 
            WHERE empresa_id = $1 AND inventario < $2 
            ORDER BY inventario ASC
        `; // (query de filtro).
        
        const resultado = await pool.query(query, [empresa_id, umbral_inventario]); 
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const limite_ventas = 5; // Límite "quemado".

        const query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente 
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            WHERE v.empresa_id = $1 
            ORDER BY v.fecha DESC 
            LIMIT $2
        `; // (JOIN, ORDER BY DESC y LIMIT).
        
        const resultado = await pool.query(query, [empresa_id, limite_ventas]); 
        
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        // Los filtros de fecha vienen por "Query Parameters" (parámetros de consulta).
        // ej. /api/reportes/ventas_filtradas?fecha_inicio=2025-01-01&fecha_fin=2025-01-31
        const { fecha_inicio, fecha_fin } = req.query; 

        if (!fecha_inicio || !fecha_fin) { // (validación de params).
            return res.status(400).json({ error: 'Se requieren parámetros fecha_inicio y fecha_fin (YYYY-MM-DD).' });
        }

        const query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente 
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            WHERE v.empresa_id = $1 
            AND v.fecha >= $2 
            AND v.fecha < ($3::date + '1 day'::interval)
            ORDER BY v.fecha DESC
        `;
        // Nota: Se usa "< ($3::date + '1 day'::interval)" para incluir
        // correctamente todo el día de 'fecha_fin' (hasta las 23:59:59).

        const resultado = await pool.query(query, [empresa_id, fecha_inicio, fecha_fin]);
        
        // (Formateo de datos para el frontend).
        const ventas_formateadas = resultado.rows.map(venta => ({
            id: venta.id,
            fecha: new Date(venta.fecha).toLocaleString('es-MX', { /*...opciones...*/ }),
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
    // Esta ruta es casi idéntica a 'ventas_filtradas', solo cambian las tablas.
    try {
        const { empresa_id } = req.usuario_actual;
        const { fecha_inicio, fecha_fin } = req.query; // (query params).

        if (!fecha_inicio || !fecha_fin) {
            return res.status(400).json({ error: 'Se requieren parámetros fecha_inicio y fecha_fin (YYYY-MM-DD).' });
        }

        const query = `
            SELECT 
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor 
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id 
            WHERE c.empresa_id = $1 
            AND c.fecha >= $2 
            AND c.fecha < ($3::date + '1 day'::interval)
            ORDER BY c.fecha DESC
        `;
        
        const resultado = await pool.query(query, [empresa_id, fecha_inicio, fecha_fin]);
        
        // (Formateo de datos).
        const compras_formateadas = resultado.rows.map(compra => ({
            id: compra.id,
            fecha: new Date(compra.fecha).toLocaleString('es-MX', { /*...opciones...*/ }),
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
    
    // 1. Verificar rol 'Gerente' de QUIEN HACE LA PETICIÓN.
    const { rol: rol_gerente, empresa_id: empresa_id_gerente } = req.usuario_actual; 

    if (rol_gerente !== 'Gerente') { // (chequeo de rol Gerente).
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden crear usuarios.' }); 
    }

    // 2. Obtener datos del NUEVO usuario del body.
    const { email, contrasena, rol: rol_nuevo } = req.body; 

    // 3. Validación de datos.
    if (!email || !contrasena || !rol_nuevo) { 
        return res.status(400).json({ error: 'Faltan campos obligatorios (email, contrasena, rol).' }); 
    }
    if (rol_nuevo !== 'Gerente' && rol_nuevo !== 'Empleado') { 
        return res.status(400).json({ error: 'El rol debe ser "Gerente" o "Empleado".' }); 
    }

    // 4. Hashear la contraseña del nuevo usuario.
    const salt = await bcrypt.genSalt(10); // (salt).
    const contrasena_hash = await bcrypt.hash(contrasena, salt); // (hash).

    // 5. Insertar en la BD.
    try {
        const query_insertar = `
            INSERT INTO usuarios (email, contrasena_hash, empresa_id, rol)
            VALUES ($1, $2, $3, $4)
            RETURNING id, email, rol, empresa_id
        `; // (query INSERT).
        
        // El nuevo usuario se crea bajo la misma empresa_id del Gerente que lo crea.
        const valores = [email, contrasena_hash, empresa_id_gerente, rol_nuevo]; 
        
        const resultado = await pool.query(query_insertar, valores); 

        // Devuelve el nuevo usuario (sin la contraseña).
        res.status(201).json(resultado.rows[0]); 

    } catch (error) { 
        if (error.code === '23505') { // (error de email duplicado).
            return res.status(400).json({ error: 'El correo electrónico ya está en uso.' }); 
        }
        console.error("Error al crear usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// GET /api/usuarios (Leer todos)
app.get('/api/usuarios', verificar_token, async (req, res) => { 
    // 1. Verificar rol 'Gerente'.
    const { rol: rol_gerente, empresa_id: empresa_id_gerente } = req.usuario_actual; 

    if (rol_gerente !== 'Gerente') { // (chequeo de rol Gerente).
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden listar usuarios.' }); 
    }

    // 2. Consultar la BD.
    try {
        const query_listar = `
            SELECT id, email, rol 
            FROM usuarios
            WHERE empresa_id = $1
            ORDER BY email ASC
        `; // ¡IMPORTANTE: Nunca seleccionar la columna contrasena_hash!
        
        const resultado = await pool.query(query_listar, [empresa_id_gerente]); 

        res.json(resultado.rows); // (devolver lista).

    } catch (error) { 
        console.error("Error al listar usuarios:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// PUT /api/usuarios/:id (Actualizar uno)
app.put('/api/usuarios/:id', verificar_token, async (req, res) => { 
    // 1. Verificar Rol Gerente y obtener IDs.
    const { rol: rol_gerente, empresa_id: empresa_id_gerente, id: id_gerente_actual } = req.usuario_actual; 
    const usuario_id_a_modificar = req.params.id; 
    const { rol: nuevo_rol } = req.body; // Solo permitimos cambiar el rol.

    if (rol_gerente !== 'Gerente') { // (chequeo de rol Gerente).
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden modificar usuarios.' }); 
    }

    // 2. Validación del nuevo rol.
    if (!nuevo_rol || (nuevo_rol !== 'Gerente' && nuevo_rol !== 'Empleado')) { 
        return res.status(400).json({ error: 'El rol proporcionado es inválido. Debe ser "Gerente" o "Empleado".' }); 
    }

    // 3. (OPCIONAL) Validación de seguridad (actualmente comentada).
    // Esta lógica impide que un Gerente se quite el rol a sí mismo,
    // lo cual lo bloquearía fuera del módulo de usuarios.
    // if (parseInt(usuario_id_a_modificar, 10) === id_gerente_actual) {
    //     return res.status(400).json({ error: 'Un Gerente no puede modificar su propio rol.' });
    // }

    // 4. Ejecutar UPDATE.
    try {
        const query_actualizar = `
            UPDATE usuarios
            SET rol = $1
            WHERE id = $2 AND empresa_id = $3
            RETURNING id, email, rol
        `; // (filtro de seguridad).
        
        const valores = [nuevo_rol, usuario_id_a_modificar, empresa_id_gerente]; 
        const resultado = await pool.query(query_actualizar, valores); 

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Usuario no encontrado o no pertenece a esta empresa.' }); 
        }

        res.json(resultado.rows[0]); // (devolver usuario actualizado).

    } catch (error) { 
        console.error("Error al actualizar usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});

// DELETE /api/usuarios/:id (Eliminar uno)
app.delete('/api/usuarios/:id', verificar_token, async (req, res) => { 
    // 1. Verificar Rol Gerente y obtener IDs.
    const { rol: rol_gerente, empresa_id: empresa_id_gerente, id: id_gerente_actual } = req.usuario_actual; 
    const usuario_id_a_eliminar = parseInt(req.params.id, 10); // (parsear ID).

    if (rol_gerente !== 'Gerente') { // (chequeo de rol Gerente).
        return res.status(403).json({ error: 'Acceso denegado. Solo los Gerentes pueden eliminar usuarios.' }); 
    }

    // 2. (IMPORTANTE) Validación de Seguridad: Impedir auto-eliminación.
    if (usuario_id_a_eliminar === id_gerente_actual) { 
        return res.status(400).json({ error: 'Un Gerente no puede eliminarse a sí mismo.' }); 
    }

    // 3. Ejecutar DELETE.
    try {
        const query_eliminar = `
            DELETE FROM usuarios
            WHERE id = $1 AND empresa_id = $2
            RETURNING id
        `; // (filtro de seguridad).
        
        const resultado = await pool.query(query_eliminar, [usuario_id_a_eliminar, empresa_id_gerente]); 

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Usuario no encontrado o no pertenece a esta empresa.' }); 
        }

        res.status(200).json({ mensaje: `Usuario con ID ${usuario_id_a_eliminar} eliminado con éxito.` }); 

    } catch (error) { 
        console.error("Error al eliminar usuario:", error); 
        res.status(500).json({ error: 'Error interno del servidor.' }); 
    }
});


// --- CRUD de Proveedores ---
// Siguen el mismo patrón que el CRUD de Clientes.

// GET /api/proveedores (Leer todos)
app.get('/api/proveedores', verificar_token, async (req, res) => {
    const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
    try {
        const query_listar = `
            SELECT id, nombre, telefono, email, direccion
            FROM proveedores
            WHERE empresa_id = $1
            ORDER BY nombre ASC
        `;
        const resultado = await pool.query(query_listar, [empresa_id]);
        res.json(resultado.rows);
    } catch (error) {
        console.error("Error al listar proveedores:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// POST /api/proveedores (Crear uno)
app.post('/api/proveedores', verificar_token, async (req, res) => {
    const { empresa_id } = req.usuario_actual; // (asociar a empresa).
    const { nombre, telefono, email, direccion } = req.body;

    if (!nombre) { // (validación).
        return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
    }
    try {
        const query_insertar = `
            INSERT INTO proveedores (empresa_id, nombre, telefono, email, direccion)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
        `;
        const valores = [ empresa_id, nombre, telefono || null, email || null, direccion || null ];
        const resultado = await pool.query(query_insertar, valores);
        res.status(201).json(resultado.rows[0]);
    } catch (error) {
        if (error.code === '23505') { // (error de nombre duplicado).
            return res.status(400).json({ error: `El proveedor con el nombre "${nombre}" ya existe para esta empresa.` });
        }
        console.error("Error al crear proveedor:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// PUT /api/proveedores/:id (Actualizar uno)
app.put('/api/proveedores/:id', verificar_token, async (req, res) => {
    try {
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const proveedor_id = req.params.id; 
        const { nombre, telefono, email, direccion } = req.body;

        if (!nombre) { // (validación).
            return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
        }

        const query_actualizar = `
            UPDATE proveedores
            SET nombre = $1, telefono = $2, email = $3, direccion = $4
            WHERE id = $5 AND empresa_id = $6
            RETURNING * `; // (filtro de seguridad).
        const valores = [ nombre, telefono || null, email || null, direccion || null, proveedor_id, empresa_id ];
        const resultado = await pool.query(query_actualizar, valores);

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Proveedor no encontrado o no pertenece a esta empresa.' });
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const proveedor_id = req.params.id; 
        const query_eliminar = `
            DELETE FROM proveedores
            WHERE id = $1 AND empresa_id = $2
            RETURNING id 
        `;
        const resultado = await pool.query(query_eliminar, [proveedor_id, empresa_id]);

        if (resultado.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Proveedor no encontrado o no pertenece a esta empresa.' });
        }
        res.status(200).json({ mensaje: `Proveedor con ID ${proveedor_id} eliminado con éxito.` });
    } catch (error) {
        if (error.code === '23503') { // (error de FK en 'productos').
            return res.status(400).json({ error: 'No se puede eliminar el proveedor porque está asociado a otros registros (ej. productos).' });
        }
        console.error("Error al eliminar proveedor:", error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// --- Endpoints de Compras (Gestión de Inventario Entrante) ---

// Endpoint: GET /api/compras (Con filtros dinámicos)
app.get('/api/compras', verificar_token, async (req, res) => {
    try {
        const { empresa_id } = req.usuario_actual;
        const { fecha_inicio, fecha_fin, proveedor_id, compra_id } = req.query;

        let query = `
            SELECT
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id
            WHERE c.empresa_id = $1
        `;

        const valores = [empresa_id];
        let contador = 2;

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

        query += ` ORDER BY c.fecha DESC`;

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
    // 1. Obtener datos.
    const { empresa_id } = req.usuario_actual; // (datos del token).
    // 'productos' es un array: [{ producto_id, cantidad, costo_unitario }, ...]
    const { proveedor_id, productos } = req.body; 

    // 2. Validación (Nivel de array y nivel de item).
    if (!productos || productos.length === 0) {
        return res.status(400).json({ error: 'La lista de productos no puede estar vacía.' });
    }
    for (const prod of productos) {
        if (!prod.producto_id || !prod.cantidad || prod.cantidad <= 0 || prod.costo_unitario === undefined || prod.costo_unitario < 0) {
            return res.status(400).json({ error: 'Cada producto debe tener producto_id, cantidad positiva y costo_unitario no negativo.' });
        }
    }

    // 3. Adquirir Cliente para Transacción.
    const cliente = await pool.connect(); // (obtener cliente).

    try {
        // --- INICIO DE LA TRANSACCIÓN ---
        await cliente.query('BEGIN'); // (BEGIN).

        // 4. Calcular el total (server-side).
        // Es más seguro calcular el total en el backend que confiar en el frontend.
        let total_compra = 0;
        for (const prod of productos) {
            total_compra += prod.cantidad * prod.costo_unitario;
        }
        total_compra = parseFloat(total_compra.toFixed(2)); // (asegurar decimales).

        // 5. Operación 1: Insertar la cabecera 'compras'.
        const query_compra = `
            INSERT INTO compras (empresa_id, proveedor_id, total)
            VALUES ($1, $2, $3)
            RETURNING id
        `; // (query INSERT).
        const resultado_compra = await cliente.query(query_compra, [empresa_id, proveedor_id || null, total_compra]);
        const nueva_compra_id = resultado_compra.rows[0].id; // (obtener ID).

        // 6. Operaciones 2...N: Bucle para detalles y actualización de stock.
        const query_detalle_base = `
            INSERT INTO detalle_compras (compra_id, producto_id, cantidad, costo_unitario)
            VALUES ($1, $2, $3, $4)
        `;
        // Esta es la consulta clave para la Tarea #7 (Aumentar stock).
        const query_update_stock = `
            UPDATE productos 
            SET inventario = inventario + $1 
            WHERE id = $2 AND empresa_id = $3
        `;

        for (const prod of productos) {
            // 6a. Insertar en 'detalle_compras'.
            await cliente.query(query_detalle_base, [
                nueva_compra_id,
                prod.producto_id,
                prod.cantidad,
                prod.costo_unitario
            ]);

            // 6b. Actualizar (AUMENTAR) el stock en 'productos'.
            await cliente.query(query_update_stock, [
                prod.cantidad, 
                prod.producto_id, 
                empresa_id // (filtro de seguridad).
            ]);
        }

        // --- FIN DE LA TRANSACCIÓN (Confirmar) ---
        await cliente.query('COMMIT'); // (COMMIT).

        // Mensaje de éxito actualizado para reflejar la actualización de inventario.
        res.status(201).json({ mensaje: 'Compra registrada con éxito (inventario actualizado).', compra_id: nueva_compra_id, total: total_compra });

    } catch (error) {
        // --- ERROR (Deshacer todo) ---
        await cliente.query('ROLLBACK'); // (ROLLBACK).

         if (error.code === '23503') { // (error de FK).
            return res.status(400).json({ error: 'Error de referencia: El proveedor o uno de los productos no existe.' });
        }

        console.error("Error al registrar compra:", error);
        // Devuelve el mensaje de error si existe (ej. de un 'throw new Error').
        res.status(400).json({ error: error.message || 'Error interno del servidor al registrar la compra.' });

    } finally {
        cliente.release(); // (liberar cliente).
    }
});

/*
 * Endpoint: POST /api/ventas
 * Propósito: Ruta protegida para registrar una venta y DESCONTAR el stock.
 * Requiere: Transacción SQL con bloqueo de filas (SELECT FOR UPDATE).
 */
app.post('/api/ventas', verificar_token, async (req, res) => { 

    // 1. Obtener datos.
    const { empresa_id } = req.usuario_actual; // (datos del token).
    // 'productos_vendidos' es un array: [{ producto_id, cantidad }, ...]
    const { cliente_id, productos_vendidos } = req.body; 

    if (!productos_vendidos || productos_vendidos.length === 0) { // (validación).
        return res.status(400).json({ error: 'La lista de productos no puede estar vacía.' }); 
    }

    // 2. Adquirir Cliente para Transacción.
    const cliente = await pool.connect(); // (obtener cliente).

    try {
        // --- INICIO DE LA TRANSACCIÓN ---
        await cliente.query('BEGIN'); // (BEGIN).

        // 3. (LÓGICA AVANZADA) Obtener productos y BLOQUEAR las filas.
        const ids_productos = productos_vendidos.map(p => p.producto_id); // (obtener IDs).
        
        // "SELECT ... FOR UPDATE" aplica un Bloqueo de Fila (Row-Level Lock).
        // Esto previene la "condición de carrera" (race condition) donde dos ventas
        // podrían intentar vender el último item del stock al mismo tiempo.
        // La segunda transacción esperará a que la primera termine (COMMIT o ROLLBACK).
        const query_productos = `
            SELECT id, inventario, precio 
            FROM productos 
            WHERE empresa_id = $1 AND id = ANY($2::int[])
            FOR UPDATE
        `; 
        const resultado_productos = await cliente.query(query_productos, [empresa_id, ids_productos]); 

        // 4. Validar inventario y calcular el total (Server-Side).
        let total_venta = 0; 
        // Convertimos las filas en un Map para acceso rápido (O(1)).
        const mapa_productos = new Map(resultado_productos.rows.map(p => [p.id, p])); 

        for (const producto_solicitado of productos_vendidos) { 
            const producto_db = mapa_productos.get(producto_solicitado.producto_id); 

            if (!producto_db) { // (verificar existencia).
                // Lanzamos un error que será capturado por el 'catch' y ejecutará un ROLLBACK.
                throw new Error(`El producto con ID ${producto_solicitado.producto_id} no existe o no pertenece a esta empresa.`); 
            }

            // (VALIDACIÓN CRÍTICA DE STOCK)
            if (producto_db.inventario < producto_solicitado.cantidad) { 
                // Lanza error si no hay stock, detiene la ejecución y hace ROLLBACK.
                throw new Error(`Inventario insuficiente para el producto: ${producto_db.nombre}`); 
            }

            // Calcula el total usando el precio de la BD (más seguro).
            total_venta += producto_db.precio * producto_solicitado.cantidad; 
        }

        // 5. Operación 1: Insertar la cabecera 'ventas'.
        const query_venta = `
            INSERT INTO ventas (empresa_id, cliente_id, total)
            VALUES ($1, $2, $3)
            RETURNING id
        `; 
        const resultado_venta = await cliente.query(query_venta, [empresa_id, cliente_id, total_venta]); 
        const nueva_venta_id = resultado_venta.rows[0].id; // (obtener ID).

        // 6. Operaciones 2...N: Bucle para detalles y descuento de stock.
        for (const producto_solicitado of productos_vendidos) { 
            const producto_db = mapa_productos.get(producto_solicitado.producto_id); 

            // 6a. Insertar en 'detalle_ventas'.
            const query_detalle = `
                INSERT INTO detalle_ventas (venta_id, producto_id, cantidad, precio_unitario)
                VALUES ($1, $2, $3, $4)
            `; 
            await cliente.query(query_detalle, [
                nueva_venta_id,
                producto_solicitado.producto_id,
                producto_solicitado.cantidad,
                producto_db.precio // (usar precio de BD).
            ]);

            // 6b. Actualizar (DESCONTAR) el stock en 'productos'.
            const query_update_stock = `
                UPDATE productos
                SET inventario = inventario - $1
                WHERE id = $2
            `; 
            await cliente.query(query_update_stock, [producto_solicitado.cantidad, producto_solicitado.producto_id]); 
        }

        // --- FIN DE LA TRANSACCIÓN (Confirmar) ---
        await cliente.query('COMMIT'); // (COMMIT).
        
        res.status(201).json({ mensaje: 'Venta registrada con éxito.', venta_id: nueva_venta_id, total: total_venta }); 

    } catch (error) { 
        // --- ERROR (Deshacer todo) ---
        await cliente.query('ROLLBACK'); // (ROLLBACK).

        console.error(error); 
        // (Buena práctica) Devuelve el mensaje específico del 'throw new Error'.
        res.status(400).json({ error: error.message }); 

    } finally { 
        cliente.release(); // (liberar cliente).
    }
});

// Endpoint: GET /api/ventas (Con filtros dinámicos)
app.get('/api/ventas', verificar_token, async (req, res) => { 
    try {
        const { empresa_id } = req.usuario_actual;
        // Obtenemos los filtros de la URL (query params)
        const { fecha_inicio, fecha_fin, cliente_id, venta_id } = req.query;

        // 1. Consulta Base (Siempre filtramos por empresa)
        let query = `
            SELECT 
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente 
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id 
            WHERE v.empresa_id = $1
        `;
        
        // 2. Array de valores dinámicos (empezamos con empresa_id)
        const valores = [empresa_id];
        let contador = 2; // El siguiente placeholder será $2

        // 3. Agregamos filtros si existen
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
            // Sumamos 1 día o casteamos para incluir todo el día final
            query += ` AND v.fecha < ($${contador}::date + '1 day'::interval)`;
            valores.push(fecha_fin);
            contador++;
        }

        // 4. Orden final
        query += ` ORDER BY v.fecha DESC`;

        const resultado = await pool.query(query, valores); 

        // 5. Formatear
        const historial_formateado = resultado.rows.map(venta => ({ 
            id: venta.id,
            fecha: new Date(venta.fecha).toLocaleString('es-MX'), 
            total: parseFloat(venta.total).toFixed(2),
            cliente: venta.nombre_cliente || 'Venta General'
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
        const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
        const venta_id = req.params.id; // (datos de params).

        // 1. Obtener la cabecera de la venta.
        const query_venta = `
            SELECT
                v.id, v.fecha, v.total, c.nombre AS nombre_cliente
            FROM ventas v
            LEFT JOIN clientes c ON v.cliente_id = c.id
            WHERE v.id = $1 AND v.empresa_id = $2
        `; // (filtro de seguridad).

        const resultado_venta = await pool.query(query_venta, [venta_id, empresa_id]); 

        if (resultado_venta.rowCount === 0) { // (rowCount check 404).
            return res.status(404).json({ error: 'Venta no encontrada o no pertenece a esta empresa.' }); 
        }
        const venta_cabecera = resultado_venta.rows[0]; 

        // 2. Obtener los detalles (productos) de esa venta.
        const query_detalles = `
            SELECT
                dv.cantidad, dv.precio_unitario, p.nombre AS nombre_producto, p.id AS producto_id
            FROM detalle_ventas dv
            JOIN productos p ON dv.producto_id = p.id
            WHERE dv.venta_id = $1
        `; // No requiere filtro de empresa_id aquí, ya que filtramos por venta_id (que sí estaba filtrado).

        const resultado_detalles = await pool.query(query_detalles, [venta_id]); 

        // 3. Formatear y combinar la respuesta.
        const respuesta_formateada = { 
            id: venta_cabecera.id,
            fecha: new Date(venta_cabecera.fecha).toLocaleString('es-MX', { /*...opciones...*/ }),
            total: parseFloat(venta_cabecera.total).toFixed(2),
            cliente: venta_cabecera.nombre_cliente || 'Venta General',
            // Anida los productos vendidos dentro de la respuesta.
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
      const { empresa_id } = req.usuario_actual; // (filtro de seguridad).
      const compra_id = req.params.id; // (datos de params).

    // 1. Obtener la cabecera de la compra.
    const query_compra = `
            SELECT
                c.id, c.fecha, c.total, p.nombre AS nombre_proveedor
            FROM compras c
            LEFT JOIN proveedores p ON c.proveedor_id = p.id
            WHERE c.id = $1 AND c.empresa_id = $2
        `; // (filtro de seguridad).

    const resultado_compra = await pool.query(query_compra, [
        compra_id,
        empresa_id,
    ]);

    if (resultado_compra.rowCount === 0) {
      // (rowCount check 404).
        return res
            .status(404)
            .json({ error: "Compra no encontrada o no pertenece a esta empresa." });
    }
    const compra_cabecera = resultado_compra.rows[0];

    // 2. Obtener los detalles (productos) de esa compra.
    const query_detalles = `
            SELECT
                dc.cantidad, dc.costo_unitario, p.nombre AS nombre_producto, p.id AS producto_id
            FROM detalle_compras dc
            JOIN productos p ON dc.producto_id = p.id
            WHERE dc.compra_id = $1
        `; // No requiere filtro de empresa_id aquí, ya que filtramos por compra_id (que sí estaba filtrado).

    const resultado_detalles = await pool.query(query_detalles, [compra_id]);

    // 3. Formatear y combinar la respuesta.
    const respuesta_formateada = {
        id: compra_cabecera.id,
        fecha: new Date(compra_cabecera.fecha).toLocaleString("es-MX", {
        /*...opciones...*/
        }),
        total: parseFloat(compra_cabecera.total).toFixed(2),
        proveedor: compra_cabecera.nombre_proveedor || "Compra General",
      // Anida los productos comprados dentro de la respuesta.
        detalles: resultado_detalles.rows.map((detalle) => ({
        producto_id: detalle.producto_id,
        nombre_producto: detalle.nombre_producto,
        cantidad: detalle.cantidad,
        costo_unitario: parseFloat(detalle.costo_unitario).toFixed(2),
        subtotal: (
          detalle.cantidad * parseFloat(detalle.costo_unitario)
        ).toFixed(2),
    })),
    };

    res.json(respuesta_formateada);
        } catch (error) {
    console.error("Error al obtener detalles de la compra:", error);
    res.status(500).json({ error: "Error interno del servidor." });
}
});


// --- 4.5. Integración de Rutas de Analytics (Machine Learning) ---

/*
 * Importar y montar las rutas de Analytics.
 * Estas rutas implementan modelos de Machine Learning para análisis de datos:
 * - Predicción de tendencia de ventas (Regresión Lineal Simple)
 * - Auditoría de precios (Regresión Lineal Multivariada)
 * - Insights de negocio (Top clientes, Alerta de stock)
 */
const create_analytics_routes = require('./src/routes/analytics_routes');
const analytics_router = create_analytics_routes(pool, verificar_token);
app.use('/api/analytics', analytics_router);

// --- 5. Iniciar el Servidor ---

// Pone a la aplicación 'app' a escuchar peticiones HTTP en el puerto definido.
app.listen(PUERTO, () => {
    console.log(` Servidor corriendo en el puerto ${PUERTO}`);
    console.log(` Ambiente: ${process.env.NODE_ENV || "development"}`);
    console.log(` Health check disponible en: /health`);
    console.log(` Analytics disponibles en: /api/analytics/dashboard`);
});
