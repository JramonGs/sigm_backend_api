const jwt = require('jsonwebtoken');

function verificar_token(req, res, next) {
    // 1. Obtener el token del encabezado 'Authorization'
    const encabezado = req.headers['authorization'];
    
    if (!encabezado) {
        return res.status(403).json({ error: 'Se requiere un token para la autenticación.' });
    }

    // El token viene en formato "Bearer <token>"
    const token = encabezado.split(' ')[1];

    if (!token) {
        return res.status(403).json({ error: 'El formato del token es inválido.' });
    }

    try {
        // 2. Verificar el token usando el secreto
        const decodificado = jwt.verify(token, process.env.JWT_SECRET);
        
        // 3. Si es válido, adjuntamos el payload (info del usuario)
        // a la petición (req) para usarlo en las siguientes rutas.
        req.usuario_actual = decodificado;
        
        // 4. Continuar a la siguiente función (el endpoint)
        next();
        
    } catch (error) {
        return res.status(401).json({ error: 'Token inválido o expirado.' });
    }
}

module.exports = verificar_token;