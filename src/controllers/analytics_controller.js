// --- Analytics Controller ---
// Este controlador implementa los modelos de Machine Learning para análisis de datos
// Importar librerías.
const { SimpleLinearRegression, MultivariateLinearRegression } = require('ml-regression');

/**
 * MODELO A: PREDICCIÓN DE TENDENCIA (Linear Regression)
 * Predice ventas del día siguiente basándose en la tendencia histórica
 */
const prediccion_tendencia_ventas = async (req, res, pool) => { // Modelo A.
    try { // Try catch para manejar errores.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa actual.

        // SQL: Agrupar ventas por fecha y sumar el total
        const query = `
            SELECT 
                DATE(fecha) as fecha,
                SUM(total) as total_ventas
            FROM ventas
            WHERE empresa_id = $1
            GROUP BY DATE(fecha)
            ORDER BY DATE(fecha) ASC
        `;

        const resultado = await pool.query(query, [empresa_id]); // Obtiene el resultado de la consulta.

        // Validación de datos mínimos
        if (resultado.rows.length < 2) { // Si no hay al menos 2 días de datos de ventas.
            return res.status(400).json({ // Retorna un error.
                error: 'Se requieren al menos 2 días de datos de ventas para realizar predicciones.' 
            });
        }

        // Transformar las fechas a índice numérico (0, 1, 2, ...)
        const x = []; // Días (índice)
        const y = []; // Total de ventas
        const datos_historicos = []; // Datos históricos

        resultado.rows.forEach((row, index) => { // Recorre el resultado de la consulta.
            x.push(index); // Agrega el índice al array x.
            y.push(parseFloat(row.total_ventas)); // Agrega el total de ventas al array y.
            datos_historicos.push({ // Agrega el día, fecha y total de ventas al array datos_historicos.
                dia: index,
                fecha: row.fecha,
                total: parseFloat(row.total_ventas).toFixed(2)
            });
        });

        // Entrenar el modelo de regresión lineal simple
        const regression = new SimpleLinearRegression(x, y);

        // Predecir el siguiente día
        const siguiente_dia = x.length; // El próximo índice
        const prediccion_manana = regression.predict(siguiente_dia);

        // Calcular R² (coeficiente de determinación)
        const r2 = regression.score(x, y).r2;

        // Respuesta con todos los datos
        res.json({
            modelo: 'Regresión Lineal Simple', // Modelo A.
            objetivo: 'Predicción de ventas del día siguiente', // Objetivo del Modelo A.
            estadisticas: { // Estadísticas del Modelo A.
                pendiente: regression.slope, // Pendiente del Modelo A.
                intercepto: regression.intercept, // Intercepto del Modelo A.
                r2: r2.toFixed(4), // R² del Modelo A.
                dias_analizados: x.length // Número de días analizados del Modelo A.
            },
            prediccion: { // Predicción del Modelo A.
                dia_siguiente: siguiente_dia, // Día siguiente del Modelo A.
                total_estimado: prediccion_manana.toFixed(2), // Total estimado del Modelo A.
                interpretacion: regression.slope > 0 
                    ? 'Tendencia creciente en ventas' 
                    : 'Tendencia decreciente en ventas' // Interpretación del Modelo A.
            },
            datos_historicos: datos_historicos // Datos históricos del Modelo A.
        });

    } catch (error) { // Cacha los errores.
        console.error('Error en predicción de tendencia:', error); // Error en predicción de tendencia.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Error interno del servidor.
    }
};

/**
 * MODELO B: AUDITORÍA DE PRECIOS (Multivariate Regression)
 * Detecta anomalías en cobros comparando con el patrón histórico
 */
const auditoria_precios = async (req, res, pool) => {
    try { // Try catch para manejar errores.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa actual.

        // SQL: Obtener dataset de entrenamiento (ventas con items y productos únicos)
        const query = `
            SELECT 
                v.id as venta_id,
                v.total as total_pagado,
                COUNT(dv.id) as total_items,
                COUNT(DISTINCT dv.producto_id) as productos_unicos
            FROM ventas v
            INNER JOIN detalle_ventas dv ON v.id = dv.venta_id
            WHERE v.empresa_id = $1
            GROUP BY v.id, v.total
            HAVING COUNT(dv.id) > 0
        `;

        const resultado = await pool.query(query, [empresa_id]); // Obtiene el resultado de la consulta.

        // Validación de datos mínimos
        if (resultado.rows.length < 3) { // Si no hay al menos 3 ventas con detalles para entrenar el modelo de auditoría.
            return res.status(400).json({ // Retorna un error.
                error: 'Se requieren al menos 3 ventas con detalles para entrenar el modelo de auditoría.' 
            });
        }

        // Preparar datos para el modelo
        const X = []; // [items, productos_unicos]
        const Y = []; // [total_pagado]

        resultado.rows.forEach(row => { // Recorre el resultado de la consulta.
            X.push([ // Agrega el total de items y productos únicos al array X.
                parseInt(row.total_items),
                parseInt(row.productos_unicos)
            ]);
            Y.push([parseFloat(row.total_pagado)]); // Agrega el total pagado al array Y.
        });

        // Entrenar el modelo de regresión multivariada
        const regression = new MultivariateLinearRegression(X, Y);

        // Calcular R² para evaluar el modelo
        const predicciones = regression.predict(X); // Predecir los valores de Y.
        const yMean = Y.reduce((sum, val) => sum + val[0], 0) / Y.length; // Calcular la media de Y.
        const ssRes = Y.reduce((sum, val, i) => sum + Math.pow(val[0] - predicciones[i][0], 2), 0); // Calcular la suma de los residuos.
        const ssTot = Y.reduce((sum, val) => sum + Math.pow(val[0] - yMean, 2), 0); // Calcular la suma de los totales.
        const r2 = 1 - (ssRes / ssTot); // Calcular el R².

        // Función para detectar anomalías
        const dataset_entrenamiento = resultado.rows.map((row, index) => { // Recorre el resultado de la consulta.
            const predicho = predicciones[index][0]; // Obtiene el valor predicho.
            const real = parseFloat(row.total_pagado); // Obtiene el valor real.
            const diferencia = real - predicho; // Obtiene la diferencia.
            const porcentaje_diferencia = ((diferencia / predicho) * 100).toFixed(2); // Obtiene el porcentaje de diferencia.
            
            return { // Retorna un objeto con los datos de la venta.
                venta_id: row.venta_id, // Obtiene el id de la venta.
                total_items: parseInt(row.total_items), // Obtiene el total de items.
                productos_unicos: parseInt(row.productos_unicos), // Obtiene el total de productos únicos.
                total_real: real.toFixed(2), // Obtiene el total real.
                total_esperado: predicho.toFixed(2), // Obtiene el total esperado.
                diferencia: diferencia.toFixed(2), // Obtiene la diferencia.
                porcentaje_diferencia: porcentaje_diferencia, // Obtiene el porcentaje de diferencia.
                es_anomalia: Math.abs(porcentaje_diferencia) > 20 // Umbral del 20%
            };
        });

        // Contar anomalías detectadas
        const anomalias_detectadas = dataset_entrenamiento.filter(d => d.es_anomalia).length; // Contar anomalías detectadas.

        res.json({ // Retorna un objeto con los datos del modelo.
            modelo: 'Regresión Lineal Multivariada', // Obtiene el nombre del modelo.
            objetivo: 'Auditoría de precios y detección de anomalías', // Obtiene el objetivo del modelo.
            estadisticas: { // Obtiene las estadísticas del modelo.
                ventas_analizadas: resultado.rows.length, // Obtiene el número de ventas analizadas.
                r2: r2.toFixed(4), // Obtiene el R² del modelo.
                anomalias_detectadas: anomalias_detectadas, // Obtiene el número de anomalías detectadas.
                porcentaje_anomalias: ((anomalias_detectadas / resultado.rows.length) * 100).toFixed(2) // Obtiene el porcentaje de anomalías.
            },
            modelo_coeficientes: { // Obtiene los coeficientes del modelo.
                weights: regression.weights, // Obtiene los coeficientes del modelo.
                descripcion: 'Coeficientes [items, productos_unicos]' // Obtiene la descripción del modelo.
            },
            dataset: dataset_entrenamiento, // Obtiene el dataset de entrenamiento.
            uso: 'Use POST /api/analytics/predecir-precio con { items, unicos } para predecir un precio' // Obtiene el uso del modelo.
        });

    } catch (error) { // Captura el error.
        console.error('Error en auditoría de precios:', error); // Muestra el error.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Retorna un error.
    }
};

/**
 * MODELO B (Continuación): Predicción de Precio Individual
 * Permite predecir el precio esperado dado items y productos únicos
 */
const predecir_precio = async (req, res, pool) => {
    try { // Captura el error.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa.
        const { items, unicos } = req.body; // Obtiene el número de items y productos únicos.

        // Validación de entrada
        if (!items || !unicos) { // Valida que se hayan proporcionado los parámetros.
            return res.status(400).json({ // Retorna un error.
                error: 'Se requieren los parámetros: items (cantidad de items) y unicos (productos únicos).' 
            });
        }

        // Validar tipos de datos
        if (isNaN(items) || isNaN(unicos)) {
            return res.status(400).json({
                error: 'items y unicos deben ser valores numéricos válidos.'
            });
        }

        // Validar valores positivos
        if (parseInt(items) <= 0 || parseInt(unicos) <= 0) {
            return res.status(400).json({
                error: 'items y unicos deben ser números positivos mayores a cero.'
            });
        }

        // Obtener datos de entrenamiento
        const query = `
            SELECT 
                v.total as total_pagado,
                COUNT(dv.id) as total_items,
                COUNT(DISTINCT dv.producto_id) as productos_unicos
            FROM ventas v
            INNER JOIN detalle_ventas dv ON v.id = dv.venta_id
            WHERE v.empresa_id = $1
            GROUP BY v.id, v.total
            HAVING COUNT(dv.id) > 0
        `;

        const resultado = await pool.query(query, [empresa_id]); // Ejecuta la consulta.

        if (resultado.rows.length < 3) { // Valida que se hayan proporcionado al menos 3 ventas.
            return res.status(400).json({ // Retorna un error.
                error: 'Se requieren al menos 3 ventas con detalles para entrenar el modelo.' 
            });
        }

        // Preparar datos para el modelo
        const X = []; // Array de datos de entrada.
        const Y = []; // Array de datos de salida.

        resultado.rows.forEach(row => { // Recorre el resultado de la consulta.
            X.push([ // Agrega los datos de entrada.
                parseInt(row.total_items), // Obtiene el número de items.
                parseInt(row.productos_unicos) // Obtiene el número de productos únicos.
            ]);
            Y.push([parseFloat(row.total_pagado)]); // Agrega los datos de salida.
        });

        // Entrenar el modelo
        const regression = new MultivariateLinearRegression(X, Y);

        // Hacer la predicción
        const input = [[parseInt(items), parseInt(unicos)]]; // Obtiene el número de items y productos únicos.
        const prediccion = regression.predict(input); // Obtiene la predicción.

        res.json({ // Retorna un objeto con los datos del modelo.
            entrada: { // Obtiene los datos de entrada.
                items: parseInt(items), // Obtiene el número de items.
                productos_unicos: parseInt(unicos) // Obtiene el número de productos únicos.
            },
            prediccion: { // Obtiene la predicción.
                precio_estimado: prediccion[0][0].toFixed(2), // Obtiene el precio estimado.
                modelo: 'Regresión Lineal Multivariada' // Obtiene el nombre del modelo.
            },
            interpretacion: 'Este es el precio esperado basado en el historial de ventas de tu empresa.' // Obtiene la interpretación.
        });

    } catch (error) { // Captura el error.
        console.error('Error en predicción de precio:', error); // Muestra el error.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Retorna un error.
    }
};

/**
 * INSIGHTS DE NEGOCIO 3A: Top Clientes
 * Obtiene los clientes que más han comprado en la empresa
 */
const top_clientes = async (req, res, pool) => {
    try { // Captura el error.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa.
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
            WHERE c.empresa_id = $1
            GROUP BY c.id, c.nombre, c.telefono
            ORDER BY SUM(v.total) DESC
            LIMIT $2
        `;

        const resultado = await pool.query(query, [empresa_id, limite]); // Ejecuta la consulta.

        const clientes_formateados = resultado.rows.map((cliente, index) => ({ // Recorre el resultado de la consulta.
            ranking: index + 1, // Obtiene el ranking.
            id: cliente.id, // Obtiene el id del cliente.
            nombre: cliente.nombre, // Obtiene el nombre del cliente.
            telefono: cliente.telefono, // Obtiene el telefono del cliente.
            estadisticas: { // Obtiene las estadísticas del cliente.
                total_compras: parseInt(cliente.total_compras), // Obtiene el total de compras.
                total_gastado: parseFloat(cliente.total_gastado).toFixed(2), // Obtiene el total gastado.
                promedio_por_compra: parseFloat(cliente.promedio_por_compra).toFixed(2), // Obtiene el promedio por compra.
                ultima_compra: cliente.ultima_compra // Obtiene la ultima compra.
            }
        }));

        res.json({ // Retorna un objeto con los datos del modelo.
            insight: 'Top Clientes', // Obtiene el insight.
            total_clientes: clientes_formateados.length, // Obtiene el total de clientes.
            clientes: clientes_formateados // Obtiene los clientes.
        });

    } catch (error) { // Captura el error.
        console.error('Error en top clientes:', error); // Muestra el error.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Retorna un error.
    }
};

/**
 * INSIGHTS DE NEGOCIO 3B: Alerta de Stock
 * Obtiene productos con inventario menor a un umbral
 */
const alerta_stock = async (req, res, pool) => {
    try { // Captura el error.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa.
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
            WHERE empresa_id = $1 
            AND inventario < $2
            ORDER BY inventario ASC, nombre ASC
        `;

        const resultado = await pool.query(query, [empresa_id, umbral]); // Ejecuta la consulta.

        const productos_formateados = resultado.rows.map(producto => ({ // Recorre el resultado de la consulta.
            id: producto.id, // Obtiene el id del producto.
            nombre: producto.nombre, // Obtiene el nombre del producto.
            inventario: producto.inventario, // Obtiene el inventario del producto.
            precio: parseFloat(producto.precio).toFixed(2), // Obtiene el precio del producto.
            nivel_alerta: producto.nivel_alerta, // Obtiene el nivel de alerta del producto.
            accion_sugerida: producto.inventario === 0 // Obtiene la acción sugerida.
                ? 'Reponer inmediatamente' // Accion sugerida si el inventario es 0.
                : 'Planificar reposición pronto' // Accion sugerida si el inventario es mayor a 0.
        }));

        // Agrupar por nivel de alerta
        const por_nivel = {
            critico: productos_formateados.filter(p => p.nivel_alerta.includes('CRÍTICO')).length, // Obtiene el nivel de alerta critico.
            urgente: productos_formateados.filter(p => p.nivel_alerta === 'URGENTE').length, // Obtiene el nivel de alerta urgente.
            advertencia: productos_formateados.filter(p => p.nivel_alerta === 'ADVERTENCIA').length // Obtiene el nivel de alerta advertencia.
        };

        res.json({ // Retorna un objeto con los datos del modelo.
            insight: 'Alerta de Stock Bajo', // Obtiene el insight.
            umbral: umbral, // Obtiene el umbral.
            total_productos_afectados: productos_formateados.length, // Obtiene el total de productos afectados.
            resumen: por_nivel, // Obtiene el resumen.
            productos: productos_formateados // Obtiene los productos.
        });

    } catch (error) { // Captura el error.
        console.error('Error en alerta de stock:', error); // Muestra el error.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Retorna un error.
    }
};

/**
 * Dashboard General de Analytics
 * Combina todos los insights en un solo endpoint
 */
const dashboard_analytics = async (req, res, pool) => {
    try { // Captura el error.
        const { empresa_id } = req.usuario_actual; // Obtiene el id de la empresa.

        // Ejecutar múltiples queries en paralelo
        const [ventasData, clientesData, stockData] = await Promise.all([ // Ejecuta las consultas en paralelo.
            // Resumen de ventas
            pool.query(`
                SELECT 
                    COUNT(*) as total_ventas,
                    SUM(total) as total_ingresos,
                    AVG(total) as promedio_venta,
                    DATE(MAX(fecha)) as ultima_venta
                FROM ventas
                WHERE empresa_id = $1
            `, [empresa_id]),

            // Top 5 clientes
            pool.query(`
                SELECT 
                    c.nombre,
                    SUM(v.total) as total_gastado
                FROM clientes c
                INNER JOIN ventas v ON c.id = v.cliente_id
                WHERE c.empresa_id = $1
                GROUP BY c.id, c.nombre
                ORDER BY SUM(v.total) DESC
                LIMIT 5
            `, [empresa_id]),

            // Productos con stock crítico
            pool.query(`
                SELECT COUNT(*) as productos_criticos
                FROM productos
                WHERE empresa_id = $1 AND inventario < 10
            `, [empresa_id])
        ]);

        res.json({ // Retorna un objeto con los datos del modelo.
            dashboard: 'Analytics General', // Obtiene el dashboard.
            ventas: {
                total_ventas: parseInt(ventasData.rows[0].total_ventas) || 0, // Obtiene el total de ventas.
                total_ingresos: parseFloat(ventasData.rows[0].total_ingresos || 0).toFixed(2), // Obtiene el total de ingresos.
                promedio_venta: parseFloat(ventasData.rows[0].promedio_venta || 0).toFixed(2), // Obtiene el promedio de venta.
                ultima_venta: ventasData.rows[0].ultima_venta
            },
            top_clientes: clientesData.rows.map(c => ({ // Mapea los clientes.
                nombre: c.nombre, // Obtiene el nombre del cliente.
                total_gastado: parseFloat(c.total_gastado).toFixed(2) // Obtiene el total gastado.
            })),
            alertas: { // Obtiene las alertas.
                productos_stock_bajo: parseInt(stockData.rows[0].productos_criticos) // Obtiene el total de productos con stock bajo.
            },
            endpoints_disponibles: { // Obtiene los endpoints disponibles.
                prediccion_ventas: 'GET /api/analytics/prediccion-tendencia', // Obtiene la prediccion de ventas.
                auditoria_precios: 'GET /api/analytics/auditoria-precios', // Obtiene la auditoria de precios.
                predecir_precio: 'POST /api/analytics/predecir-precio', // Obtiene la predecion de precio.
                top_clientes: 'GET /api/analytics/top-clientes', // Obtiene el top de clientes.
                alerta_stock: 'GET /api/analytics/alerta-stock' // Obtiene la alerta de stock.
            }
        });

    } catch (error) { // Captura el error.
        console.error('Error en dashboard analytics:', error); // Muestra el error.
        res.status(500).json({ error: 'Error interno del servidor.' }); // Retorna un error.
    }
};

module.exports = { // Exporta las funciones.
    prediccion_tendencia_ventas,
    auditoria_precios,
    predecir_precio,
    top_clientes,
    alerta_stock,
    dashboard_analytics
};
