// --- Analytics Routes ---
// Rutas para los endpoints de análisis de datos simplificados con SQL puro

const express = require('express');
const router = express.Router();

const {
    top_clientes,
    alerta_stock,
    dashboard_analytics,
    stats_empleado
} = require('../controllers/analytics_controller');

/**
 * Función helper para inyectar el pool a los controladores
 */
const create_analytics_routes = (pool, verificar_token) => {
    
    // --- Dashboard General ---
    router.get('/dashboard', verificar_token, (req, res) => {
        dashboard_analytics(req, res, pool);
    });

    // --- Top Clientes ---
    router.get('/top-clientes', verificar_token, (req, res) => {
        top_clientes(req, res, pool);
    });

    // --- Alerta de Stock Bajo ---
    router.get('/alerta-stock', verificar_token, (req, res) => {
        alerta_stock(req, res, pool);
    });

    // --- Stats de Empleado ---
    router.get('/empleado', verificar_token, (req, res) => {
        stats_empleado(req, res, pool);
    });

    return router;
};

module.exports = create_analytics_routes;
