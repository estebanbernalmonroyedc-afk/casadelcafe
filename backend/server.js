
require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// ==========================================
// CONEXION CON MYSQL
// ==========================================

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

// ==========================================
// RUTA PRINCIPAL
// ==========================================

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ==========================================
// COMPROBAR CONEXION CON MYSQL
// ==========================================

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

// ==========================================
// CONSULTAR PRODUCTOS
// ==========================================

app.get('/api/productos', async (req, res) => {

    try {

        const [productos] = await db.query(`
            SELECT
                p.id,
                p.nombre,
                p.descripcion,
                p.precio,
                p.disponible,
                p.es_cafe,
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

// ==========================================
// CONSULTAR CLIENTES
// ==========================================

app.get('/api/clientes', async (req, res) => {

    try {

        const [clientes] = await db.query(`
            SELECT
                id,
                nombre,
                fecha_registro
            FROM clientes
            ORDER BY nombre
        `);

        res.json(clientes);

    } catch (error) {

        console.error('Error consultando clientes:', error.message);

        res.status(500).json({
            error: 'No fue posible consultar los clientes'
        });
    }
});

// ==========================================
// REGISTRAR CLIENTES
// ==========================================

app.post('/api/clientes', async (req, res) => {

    const nombre = typeof req.body?.nombre === 'string'
        ? req.body.nombre.trim()
        : '';

    if (!nombre) {

        return res.status(400).json({
            error: 'Debes introducir el nombre del cliente'
        });
    }

    if (nombre.length > 150) {

        return res.status(400).json({
            error: 'El nombre no puede superar los 150 caracteres'
        });
    }

    try {

        const [resultado] = await db.execute(`
            INSERT INTO clientes (nombre)
            VALUES (?)
        `, [nombre]);

        res.status(201).json({

            mensaje: 'Cliente registrado correctamente',

            cliente: {
                id: resultado.insertId,
                nombre: nombre
            }
        });

    } catch (error) {

        console.error('Error registrando cliente:', error.message);

        res.status(500).json({
            error: 'No fue posible registrar el cliente'
        });
    }
});

// ==========================================
// CALCULAR EL DIA ANTERIOR DE ATENCION
// LOS DOMINGOS NO CUENTAN
// ==========================================

function obtenerDiaAnteriorDeAtencion(fechaISO) {

    const fecha = new Date(`${fechaISO}T00:00:00.000Z`);

    do {
        fecha.setUTCDate(fecha.getUTCDate() - 1);
    } while (fecha.getUTCDay() === 0);

    return fecha.toISOString().slice(0, 10);
}

// ==========================================
// REGISTRAR VENTA Y APLICAR PROMOCIONES
// ==========================================

app.post('/api/ventas', async (req, res) => {

    const items = req.body?.items;
    const clienteIdRecibido = req.body?.cliente_id;

    // ======================================
    // VALIDAR CLIENTE
    // ======================================

    let clienteId = null;

    if (
        clienteIdRecibido !== undefined &&
        clienteIdRecibido !== null &&
        clienteIdRecibido !== ''
    ) {

        clienteId = Number(clienteIdRecibido);

        if (!Number.isSafeInteger(clienteId) || clienteId <= 0) {

            return res.status(400).json({
                error: 'El cliente seleccionado no es válido'
            });
        }
    }

    // ======================================
    // VALIDAR PRODUCTOS
    // ======================================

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

    const cantidades = new Map();

    for (const item of items) {

        if (!item || typeof item !== 'object') {

            return res.status(400).json({
                error: 'Los productos enviados no son válidos'
            });
        }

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

        await connection.beginTransaction();

        // ======================================
        // CONSULTAR FECHA ACTUAL
        // ======================================

        const [[datosFecha]] = await connection.query(`
            SELECT
                DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS fecha_actual,
                DAYOFWEEK(CURDATE()) AS dia_semana
        `);

        // La cafetería cierra los domingos
        if (Number(datosFecha.dia_semana) === 1) {

            await connection.rollback();

            return res.status(400).json({
                error: 'La cafetería permanece cerrada los domingos'
            });
        }

        // ======================================
        // COMPROBAR QUE EL CLIENTE EXISTA
        // ======================================

        if (clienteId !== null) {

            const [clientesEncontrados] =
                await connection.execute(`
                    SELECT id
                    FROM clientes
                    WHERE id = ?
                    FOR UPDATE
                `, [clienteId]);

            if (clientesEncontrados.length === 0) {

                await connection.rollback();

                return res.status(404).json({
                    error: 'El cliente seleccionado no existe'
                });
            }
        }

        // ======================================
        // CONSULTAR PRODUCTOS Y PRECIOS
        // ======================================

        const [productosVenta] = await connection.query(`
            SELECT
                p.id,
                p.nombre,
                p.precio,
                p.es_cafe,
                c.nombre AS categoria
            FROM productos p
            INNER JOIN categorias c
                ON p.categoria_id = c.id
            WHERE p.id IN (?)
                AND p.disponible = 1
            FOR UPDATE
        `, [ids]);

        if (productosVenta.length !== ids.length) {

            await connection.rollback();

            return res.status(400).json({
                error: 'Uno o más productos no existen o no están disponibles'
            });
        }

        // ======================================
        // CALCULAR SUBTOTAL
        // ======================================

        let subtotalCentavos = 0;

        let incluyeGalleta = false;
        let incluyeOtroProducto = false;

        const detalles = [];

        for (const producto of productosVenta) {

            const cantidad = cantidades.get(producto.id);

            const precioCentavos = Math.round(
                Number(producto.precio) * 100
            );

            const subtotalLinea =
                precioCentavos * cantidad;

            subtotalCentavos += subtotalLinea;

            const categoria = producto.categoria
                .trim()
                .toLowerCase();

            if (categoria === 'galletas') {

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

        // ======================================
        // PROMOCION DE LA GALLETA: 15 %
        // ======================================

        const aplicaDescuentoGalleta =
            subtotalCentavos > 3000000 &&
            incluyeGalleta &&
            incluyeOtroProducto;

        const descuentoGalletaCentavos =
            aplicaDescuentoGalleta
                ? Math.round(subtotalCentavos * 0.15)
                : 0;

        // ======================================
        // PROMOCION DE FIDELIZACION
        // ======================================

        let descuentoFidelizacionCentavos = 0;

        let cafeBeneficiado = null;

        let rachaAnterior = 0;

        if (clienteId !== null) {

            // Comprobar si el cliente ya utilizó
            // la promoción de fidelización hoy.

            const [[beneficioHoy]] =
                await connection.execute(`
                    SELECT COUNT(*) AS cantidad
                    FROM ventas
                    WHERE cliente_id = ?
                        AND DATE(fecha_venta) = ?
                        AND descuento_fidelizacion > 0
                `, [
                    clienteId,
                    datosFecha.fecha_actual
                ]);

            const beneficioYaUtilizado =
                Number(beneficioHoy.cantidad) > 0;

            if (!beneficioYaUtilizado) {

                // Consultar días anteriores de visita.
                // Las compras del mismo día cuentan como una visita.

                
const [visitasPrevias] =
    await connection.execute(`
        SELECT
            DATE_FORMAT(
                DATE(fecha_venta),
                '%Y-%m-%d'
            ) AS fecha
        FROM ventas
        WHERE cliente_id = ?
            AND DATE(fecha_venta) < ?
            AND DAYOFWEEK(fecha_venta) <> 1
        GROUP BY DATE_FORMAT(
            DATE(fecha_venta),
            '%Y-%m-%d'
        )
        ORDER BY fecha DESC
    `, [
        clienteId,
        datosFecha.fecha_actual
    ]);


                // Contar visitas consecutivas de atención

                let fechaEsperada =
                    obtenerDiaAnteriorDeAtencion(
                        datosFecha.fecha_actual
                    );

                for (const visita of visitasPrevias) {

                    if (visita.fecha !== fechaEsperada) {
                        break;
                    }

                    rachaAnterior++;

                    fechaEsperada =
                        obtenerDiaAnteriorDeAtencion(visita.fecha);
                }

                const numeroVisitaActual = rachaAnterior + 1;

                // Aplicar beneficio en la cuarta,
                // octava, duodécima visita, etc.

                if (numeroVisitaActual % 4 === 0) {

                    const cafesEnVenta =
                        productosVenta.filter(producto => {

                            return (
                                Number(producto.es_cafe) === 1 &&
                                cantidades.get(producto.id) > 0
                            );
                        });

                    if (cafesEnVenta.length > 0) {

                        // Elegir el café de mayor precio
                        // para dar el mayor beneficio al cliente.

                        const cafeElegido = [...cafesEnVenta].sort(
                            (a, b) =>
                                Number(b.precio) - Number(a.precio)
                        )[0];

                        const precioCafeCentavos = Math.round(
                            Number(cafeElegido.precio) * 100
                        );

                        // Descuento del 50 % sobre una unidad.

                        descuentoFidelizacionCentavos =
                            Math.round(precioCafeCentavos * 0.50);

                        cafeBeneficiado = cafeElegido.nombre;
                    }
                }
            }
        }

        // ======================================
        // SUMAR DESCUENTOS
        // ======================================

        const descuentoTotalCentavos =
            descuentoGalletaCentavos +
            descuentoFidelizacionCentavos;

        const totalCentavos =
            subtotalCentavos - descuentoTotalCentavos;

        const dinero = centavos =>
            (centavos / 100).toFixed(2);

        const porcentajeDescuento =
            aplicaDescuentoGalleta ? 15 : 0;

        // ======================================
        // GUARDAR VENTA
        // ======================================

        const [resultadoVenta] =
            await connection.execute(`
                INSERT INTO ventas (
                    cliente_id,
                    subtotal,
                    descuento,
                    porcentaje_descuento,
                    total,
                    descuento_galleta,
                    descuento_fidelizacion
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [

                clienteId,
                dinero(subtotalCentavos),
                dinero(descuentoTotalCentavos),
                porcentajeDescuento,
                dinero(totalCentavos),
                dinero(descuentoGalletaCentavos),
                dinero(descuentoFidelizacionCentavos)
            ]);

        const ventaId = resultadoVenta.insertId;

        // ======================================
        // GUARDAR DETALLES DE LA VENTA
        // ======================================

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

        // Confirmar la transacción

        await connection.commit();

        // ======================================
        // RESPUESTA AL FRONTEND
        // ======================================

        res.status(201).json({

            mensaje: 'Venta registrada correctamente',

            venta: {

                id: ventaId,

                cliente_id: clienteId,

                subtotal: Number(
                    dinero(subtotalCentavos)
                ),

                descuento: Number(
                    dinero(descuentoTotalCentavos)
                ),

                descuento_galleta: Number(
                    dinero(descuentoGalletaCentavos)
                ),

                descuento_fidelizacion: Number(
                    dinero(descuentoFidelizacionCentavos)
                ),

                porcentaje_descuento: porcentajeDescuento,

                total: Number(
                    dinero(totalCentavos)
                ),

                cafe_beneficiado: cafeBeneficiado,

                visitas_consecutivas_previas: rachaAnterior
            },

            detalles: detalles.map(detalle => ({

                producto_id: detalle.producto_id,

                nombre_producto: detalle.nombre_producto,

                cantidad: detalle.cantidad,

                precio_unitario: Number(
                    dinero(detalle.precio_unitario)
                ),

                subtotal: Number(
                    dinero(detalle.subtotal)
                )
            }))
        });

    } catch (error) {

        if (connection) {

            try {
                await connection.rollback();

            } catch (errorRollback) {

                console.error(
                    'Error al cancelar la transacción:',
                    errorRollback.message
                );
            }
        }

        console.error(
            'Error registrando venta:',
            error.message
        );

        if (!res.headersSent) {

            res.status(500).json({
                error: 'No fue posible registrar la venta'
            });
        }

    } finally {

        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// INICIAR SERVIDOR
// ==========================================

const PORT = Number(process.env.PORT || 3000);

async function iniciarServidor() {

    try {

        await db.query('SELECT 1');

        app.listen(PORT, () => {

            console.log(
                `Servidor activo en http://localhost:${PORT}`
            );

            console.log('Conexion con MySQL establecida');
        });

    } catch (error) {

        console.error(
            'No se pudo conectar con MySQL:',
            error.message
        );

        process.exitCode = 1;
    }
}

iniciarServidor();