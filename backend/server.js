require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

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

app.post('/api/ventas', async (req, res) => {

    const items = req.body.items;

    // Comprobar que se hayan enviado productos
    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
            error: 'Debes seleccionar al menos un producto'
        });
    }

    if (items.length > 50) {
        return res.status(400).json({
            error: 'La venta no puede contener más de 50 productos diferentes'
        });
    }

    // Validar y organizar los productos recibidos
    const cantidades = new Map();

    for (const item of items) {
        const productoId = Number(item.producto_id);
        const cantidad = Number(item.cantidad);

        if (
            !Number.isSafeInteger(productoId) ||
            productoId <= 0 ||
            !Number.isSafeInteger(cantidad) ||
            cantidad <= 0
        ) {
            return res.status(400).json({
                error: 'Los productos o las cantidades no son válidos'
            });
        }

        const nuevaCantidad =
            (cantidades.get(productoId) || 0) + cantidad;

        if (nuevaCantidad > 1000) {
            return res.status(400).json({
                error: 'La cantidad máxima por producto es 1000'
            });
        }

        cantidades.set(productoId, nuevaCantidad);
    }

    const ids = [...cantidades.keys()];

    let connection;

    try {
        connection = await db.getConnection();

        // Iniciar transacción
        await connection.beginTransaction();

        // Consultar precios y categorías directamente en MySQL
        const [productos] = await connection.query(`
            SELECT
                p.id,
                p.nombre,
                p.precio,
                c.nombre AS categoria
            FROM productos p
            INNER JOIN categorias c
                ON p.categoria_id = c.id
            WHERE p.id IN (?)
                AND p.disponible = 1
            FOR UPDATE
        `, [ids]);

        // Comprobar que todos los productos existan y estén disponibles
        if (productos.length !== ids.length) {
            await connection.rollback();

            return res.status(400).json({
                error: 'Uno o más productos no existen o no están disponibles'
            });
        }

        let subtotalCentavos = 0;
        let incluyeGalleta = false;
        let incluyeOtroProducto = false;

        const detalles = [];

        // Calcular el valor de los productos
        for (const producto of productos) {

            const cantidad = cantidades.get(producto.id);
            const precioCentavos = Math.round(
                Number(producto.precio) * 100
            );

            const subtotalLinea = precioCentavos * cantidad;

            subtotalCentavos += subtotalLinea;

            // Identificar si la compra incluye galletas
            if (
                producto.categoria.trim().toLowerCase() === 'galletas'
            ) {
                incluyeGalleta = true;
            } else {
                incluyeOtroProducto = true;
            }

            detalles.push({
                producto_id: producto.id,
                nombre_producto: producto.nombre,
                precio_unitario: precioCentavos,
                cantidad: cantidad,
                subtotal: subtotalLinea
            });
        }

        // Aplicar la promoción de las galletas
        const aplicaDescuento =
            subtotalCentavos > 3000000 &&
            incluyeGalleta &&
            incluyeOtroProducto;

        const porcentajeDescuento = aplicaDescuento ? 15 : 0;

        const descuentoCentavos = aplicaDescuento
            ? Math.round(subtotalCentavos * 0.15)
            : 0;

        const totalCentavos =
            subtotalCentavos - descuentoCentavos;

        // Convertir centavos a formato decimal para MySQL
        const dinero = (centavos) =>
            (centavos / 100).toFixed(2);

        // Guardar la venta
        const [resultadoVenta] = await connection.execute(`
            INSERT INTO ventas (
                subtotal,
                descuento,
                porcentaje_descuento,
                total
            )
            VALUES (?, ?, ?, ?)
        `, [
            dinero(subtotalCentavos),
            dinero(descuentoCentavos),
            porcentajeDescuento,
            dinero(totalCentavos)
        ]);

        const ventaId = resultadoVenta.insertId;

        // Guardar los productos de esa venta
        for (const detalle of detalles) {

            await connection.execute(`
                INSERT INTO detalle_ventas (
                    venta_id,
                    producto_id,
                    nombre_producto,
                    precio_unitario,
                    cantidad,
                    subtotal
                )
                VALUES (?, ?, ?, ?, ?, ?)
            `, [
                ventaId,
                detalle.producto_id,
                detalle.nombre_producto,
                dinero(detalle.precio_unitario),
                detalle.cantidad,
                dinero(detalle.subtotal)
            ]);
        }

        // Confirmar todos los cambios
        await connection.commit();

        res.status(201).json({
            mensaje: 'Venta registrada correctamente',

            venta: {
                id: ventaId,
                subtotal: Number(dinero(subtotalCentavos)),
                descuento: Number(dinero(descuentoCentavos)),
                porcentaje_descuento: porcentajeDescuento,
                total: Number(dinero(totalCentavos))
            },

            detalles: detalles.map(detalle => ({
                producto_id: detalle.producto_id,
                nombre_producto: detalle.nombre_producto,
                cantidad: detalle.cantidad,
                precio_unitario: Number(
                    dinero(detalle.precio_unitario)
                ),
                subtotal: Number(dinero(detalle.subtotal))
            }))
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error('Error registrando venta:', error.message);

        res.status(500).json({
            error: 'No fue posible registrar la venta'
        });

    } finally {

        if (connection) {
            connection.release();
        }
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