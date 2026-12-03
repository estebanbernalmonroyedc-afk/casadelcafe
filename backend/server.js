
require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');

const app = express();

app.use(express.json());

const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Ruta principal
app.get('/', (req, res) => {
    res.json({
        mensaje: 'Bienvenido a Casa del Cafe',
        estado: 'Servidor funcionando'
    });
});

// Comprobar conexion con MySQL
app.get('/api/salud', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.json({
            servidor: 'OK',
            baseDatos: 'Conectada'
        });
    } catch (error) {
        console.error('Error de MySQL:', error.message);

        res.status(500).json({
            servidor: 'OK',
            baseDatos: 'Error de conexion'
        });
    }
});

// Consultar los productos
app.get('/api/productos', async (req, res) => {
    try {
        const [productos] = await db.query(`
            SELECT
                p.id,
                p.nombre,
                p.descripcion,
                p.precio,
                p.disponible,
                c.nombre AS categoria
            FROM productos p
            INNER JOIN categorias c
                ON p.categoria_id = c.id
            ORDER BY p.nombre
        `);

        res.json(productos);
    } catch (error) {
        console.error('Error consultando productos:', error.message);

        res.status(500).json({
            error: 'No fue posible consultar los productos'
        });
    }
});

const PORT = Number(process.env.PORT || 3000);

async function iniciarServidor() {
    try {
        await db.query('SELECT 1');

        app.listen(PORT, () => {
            console.log(`Servidor activo en http://localhost:${PORT}`);
            console.log('Conexion con MySQL establecida');
        });
    } catch (error) {
        console.error('No se pudo conectar con MySQL:', error.message);
        process.exitCode = 1;
    }
}

iniciarServidor();