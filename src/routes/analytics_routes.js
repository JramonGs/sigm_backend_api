// --- Analytics Routes ---
// Rutas para los endpoints de análisis de datos con Machine Learning

const express = require('express');
const router = express.Router();

// Importar funciones del controlador
const {
    prediccion_tendencia_ventas,
    auditoria_precios,
    predecir_precio,
    top_clientes,
    alerta_stock,
    dashboard_analytics
} = require('../controllers/analytics_controller');

/**
 * Función helper para inyectar el pool a los controladores
 * Esto evita importar el pool directamente en el controlador
 */
const create_analytics_routes = (pool, verificar_token) => {
    
    // --- RUTA PRINCIPAL: Dashboard General ---
    /**
     * GET /api/analytics/dashboard
     * Obtiene un resumen general de todos los analytics disponibles
     */
    router.get('/dashboard', verificar_token, (req, res) => {
        dashboard_analytics(req, res, pool);
    });

    // --- MODELO A: PREDICCIÓN DE TENDENCIA ---
    /**
     * GET /api/analytics/prediccion-tendencia
     * Predice las ventas del día siguiente usando regresión lineal simple
     * Responde con: pendiente, intercepto, predicción, datos históricos
     */
    router.get('/prediccion-tendencia', verificar_token, (req, res) => {
        prediccion_tendencia_ventas(req, res, pool);
    });

    // --- MODELO B: AUDITORÍA DE PRECIOS ---
    /**
     * GET /api/analytics/auditoria-precios
     * Analiza todas las ventas y detecta anomalías en precios
     * Usa regresión lineal multivariada con [items, productos_únicos] -> [precio]
     */
    router.get('/auditoria-precios', verificar_token, (req, res) => {
        auditoria_precios(req, res, pool);
    });

    /**
     * POST /api/analytics/predecir-precio
     * Predice el precio esperado dado un número de items y productos únicos
     * Body: { items: number, unicos: number }
     * Responde con: precio_estimado
     */
    router.post('/predecir-precio', verificar_token, (req, res) => {
        predecir_precio(req, res, pool);
    });

    // --- INSIGHTS DE NEGOCIO (SQL PURO) ---
    /**
     * GET /api/analytics/top-clientes
     * Obtiene los clientes que más han gastado
     * Query param opcional: ?limite=10 (default: 10)
     */
    router.get('/top-clientes', verificar_token, (req, res) => {
        top_clientes(req, res, pool);
    });

    /**
     * GET /api/analytics/alerta-stock
     * Obtiene productos con inventario bajo
     * Query param opcional: ?umbral=10 (default: 10)
     */
    router.get('/alerta-stock', verificar_token, (req, res) => {
        alerta_stock(req, res, pool);
    });

    return router;
};

module.exports = create_analytics_routes;
