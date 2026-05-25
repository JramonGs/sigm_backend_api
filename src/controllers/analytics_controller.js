// --- Analytics Controller (SQL Puro - Single Tenant) ---
// Este controlador implementa los reportes analíticos e insights del negocio usando consultas SQL puras.

/**
 * INSIGHTS DE NEGOCIO: Top Clientes
 * Obtiene los clientes que más han comprado en la micro-empresa
 */
const top_clientes = async (req, res, pool) => {
    try {
        const limite = parseInt(req.query.limite) || 10; // Default: top 10

        const query = `
            SELECT 
                c.id,
                c.nombre,
                c.telefono,
                COUNT(v.id) as total_compras,
                SUM(v.total) as total_gastado,
                AVG(v.total) as promedio_por_compra,
                MAX(v.fecha) as ultima_compra
            FROM clientes c
            INNER JOIN ventas v ON c.id = v.cliente_id
            GROUP BY c.id, c.nombre, c.telefono
            ORDER BY SUM(v.total) DESC
            LIMIT $1
        `;

        const resultado = await pool.query(query, [limite]); 

        const clientes_formateados = resultado.rows.map((cliente, index) => ({
            ranking: index + 1,
            id: cliente.id,
            nombre: cliente.nombre,
            telefono: cliente.telefono,
            estadisticas: {
                total_compras: parseInt(cliente.total_compras),
                total_gastado: parseFloat(cliente.total_gastado).toFixed(2),
                promedio_por_compra: parseFloat(cliente.promedio_por_compra).toFixed(2),
                ultima_compra: cliente.ultima_compra
            }
        }));

        res.json({
            insight: 'Top Clientes',
            total_clientes: clientes_formateados.length,
            clientes: clientes_formateados
        });

    } catch (error) {
        console.error('Error en top clientes:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

/**
 * INSIGHTS DE NEGOCIO: Alerta de Stock
 * Obtiene productos con inventario menor a un umbral
 */
const alerta_stock = async (req, res, pool) => {
    try {
        const umbral = parseInt(req.query.umbral) || 10; // Default: menos de 10 unidades

        const query = `
            SELECT 
                id,
                nombre,
                inventario,
                precio,
                CASE 
                    WHEN inventario = 0 THEN 'CRÍTICO - SIN STOCK'
                    WHEN inventario < 5 THEN 'URGENTE'
                    ELSE 'ADVERTENCIA'
                END as nivel_alerta
            FROM productos
            WHERE inventario < $1
            ORDER BY inventario ASC, nombre ASC
        `;

        const resultado = await pool.query(query, [umbral]); 

        const productos_formateados = resultado.rows.map(producto => ({
            id: producto.id,
            nombre: producto.nombre,
            inventario: producto.inventario,
            precio: parseFloat(producto.precio).toFixed(2),
            nivel_alerta: producto.nivel_alerta,
            accion_sugerida: producto.inventario === 0
                ? 'Reponer inmediatamente'
                : 'Planificar reposición pronto'
        }));

        // Agrupar por nivel de alerta
        const por_nivel = {
            critico: productos_formateados.filter(p => p.nivel_alerta.includes('CRÍTICO')).length,
            urgente: productos_formateados.filter(p => p.nivel_alerta === 'URGENTE').length,
            advertencia: productos_formateados.filter(p => p.nivel_alerta === 'ADVERTENCIA').length
        };

        res.json({
            insight: 'Alerta de Stock Bajo',
            umbral: umbral,
            total_productos_afectados: productos_formateados.length,
            resumen: por_nivel,
            productos: productos_formateados
        });

    } catch (error) {
        console.error('Error en alerta de stock:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

/**
 * Dashboard General de Analytics
 * Combina los principales KPIs e insights en un solo endpoint
 */
const dashboard_analytics = async (req, res, pool) => {
    try {
        // Ejecutar múltiples queries en paralelo
        const [ventasData, clientesData, stockData, recientesData] = await Promise.all([
            // Resumen de ventas generales
            pool.query(`
                SELECT 
                    COUNT(*) as total_ventas,
                    SUM(total) as total_ingresos,
                    AVG(total) as promedio_venta,
                    DATE(MAX(fecha)) as ultima_venta
                FROM ventas
            `),

            // Top 5 clientes
            pool.query(`
                SELECT 
                    c.nombre,
                    SUM(v.total) as total_gastado
                FROM clientes c
                INNER JOIN ventas v ON c.id = v.cliente_id
                GROUP BY c.id, c.nombre
                ORDER BY SUM(v.total) DESC
                LIMIT 5
            `),

            // Productos con stock crítico (bajo 10 unidades)
            pool.query(`
                SELECT COUNT(*) as productos_criticos
                FROM productos
                WHERE inventario < 10
            `),

            // Todas las ventas con todos sus detalles agregados
            pool.query(`
                SELECT 
                    v.id, 
                    v.fecha, 
                    v.total, 
                    c.nombre AS nombre_cliente, 
                    u.nombre_completo AS nombre_usuario,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'producto_id', dv.producto_id,
                                'nombre_producto', p.nombre,
                                'cantidad', dv.cantidad,
                                'precio_unitario', dv.precio_unitario
                            )
                        ) FILTER (WHERE dv.id IS NOT NULL), 
                        '[]'
                    ) AS productos
                FROM ventas v
                LEFT JOIN clientes c ON v.cliente_id = c.id
                LEFT JOIN usuarios u ON v.usuario_id = u.id
                LEFT JOIN detalle_ventas dv ON v.id = dv.venta_id
                LEFT JOIN productos p ON dv.producto_id = p.id
                GROUP BY v.id, c.nombre, u.nombre_completo
                ORDER BY v.fecha DESC
            `)
        ]);

        res.json({
            dashboard: 'Analytics General',
            ventas: {
                total_ventas: parseInt(ventasData.rows[0].total_ventas) || 0,
                total_ingresos: parseFloat(ventasData.rows[0].total_ingresos || 0).toFixed(2),
                promedio_venta: parseFloat(ventasData.rows[0].promedio_venta || 0).toFixed(2),
                ultima_venta: ventasData.rows[0].ultima_venta
            },
            top_clientes: clientesData.rows.map(c => ({
                nombre: c.nombre,
                total_gastado: parseFloat(c.total_gastado).toFixed(2)
            })),
            alertas: {
                productos_stock_bajo: parseInt(stockData.rows[0].productos_criticos)
            },
            ventas_recientes: recientesData.rows.map(v => ({
                id: v.id,
                fecha: new Date(v.fecha).toLocaleString('es-MX'),
                total: parseFloat(v.total).toFixed(2),
                cliente: v.nombre_cliente || 'Venta General',
                vendedor: v.nombre_usuario || 'Desconocido',
                productos: v.productos
            })),
            endpoints_disponibles: {
                top_clientes: 'GET /api/analytics/top-clientes',
                alerta_stock: 'GET /api/analytics/alerta-stock'
            }
        });

    } catch (error) {
        console.error('Error en dashboard analytics:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

/**
 * Estadísticas individuales para el Empleado
 * Obtiene: nombre completo, fecha de registro, total de ventas y total de ingresos del mes actual
 */
const stats_empleado = async (req, res, pool) => {
    try {
        const usuario_id = req.usuario_actual.id; // Obtenido del JWT decodificado

        const query = `
            SELECT 
                (SELECT nombre_completo FROM usuarios WHERE id = $1) as nombre_completo,
                (SELECT fecha_registro FROM usuarios WHERE id = $1) as fecha_registro,
                (SELECT COUNT(*)::int FROM ventas WHERE usuario_id = $1) as total_ventas,
                (SELECT COALESCE(SUM(total), 0)::float FROM ventas WHERE usuario_id = $1 AND fecha >= DATE_TRUNC('month', CURRENT_DATE)) as ingresos_mes_actual
        `;

        const resultado = await pool.query(query, [usuario_id]); 

        if (resultado.rowCount === 0) {
            return res.status(404).json({ error: 'Empleado no encontrado.' });
        }

        res.json(resultado.rows[0]);

    } catch (error) {
        console.error('Error en stats_empleado:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

module.exports = {
    top_clientes,
    alerta_stock,
    dashboard_analytics,
    stats_empleado
};
