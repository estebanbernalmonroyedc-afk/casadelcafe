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
// UTILIDADES PARA MANEJAR DINERO
// ==========================================

function dinero(centavos) {
    return (Number(centavos) / 100).toFixed(2);
}

function calcularPorcentajeDescuento(
    subtotalCentavos,
    descuentoCentavos
) {
    if (subtotalCentavos <= 0) {
        return 0;
    }

    return Number(
        (
            (descuentoCentavos / subtotalCentavos) *
            100
        ).toFixed(2)
    );
}


function calcularCambioExacto(cambio, denominaciones) {
    if (!Number.isSafeInteger(cambio) || cambio < 0) {
        return null;
    }

    // No necesitamos devolver monedas si el cambio es cero.
    if (cambio === 0) {
        return [];
    }

    const disponibles = denominaciones
        .map(d => ({
            valor: Number(d.valor),
            tipo: d.tipo,
            cantidad: Number(d.cantidad)
        }))
        .filter(d =>
            Number.isSafeInteger(d.valor) &&
            d.valor > 0 &&
            Number.isSafeInteger(d.cantidad) &&
            d.cantidad >= 0
        )
        .sort((a, b) => b.valor - a.valor);

    // Programación dinámica: busca una combinación exacta
    // sin superar la cantidad de billetes o monedas disponibles.
    const mejor = new Array(cambio + 1).fill(null);
    mejor[0] = [];

    for (const denominacion of disponibles) {
        for (let repeticion = 0;
            repeticion < denominacion.cantidad;
            repeticion++
        ) {
            for (let suma = cambio;
                suma >= denominacion.valor;
                suma--
            ) {
                const anterior =
                    mejor[suma - denominacion.valor];

                if (anterior !== null && mejor[suma] === null) {
                    mejor[suma] = [
                        ...anterior,
                        {
                            valor: denominacion.valor,
                            tipo: denominacion.tipo
                        }
                    ];
                }
            }
        }
    }

    return mejor[cambio];
}

// ==========================================
// RUTA PRINCIPAL
// ==========================================

app.get('/', (req, res) => {
    res.sendFile(
        path.join(__dirname, '../frontend/index.html')
    );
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


/**
 * Consultar la fecha y el día oficiales del servidor.
 * MySQL: domingo = 1, lunes = 2, martes = 3.
 */
app.get('/api/promociones/estado', async (req, res) => {
    try {
        const [filas] = await db.query(`
            SELECT
                DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS fecha,
                DAYOFWEEK(CURDATE()) AS dia_semana
        `);

        res.json({
            fecha: filas[0].fecha,
            dia_semana: Number(filas[0].dia_semana),
            promocion_martes_activa:
                Number(filas[0].dia_semana) === 3
        });
    } catch (error) {
        console.error(
            'Error al consultar el estado de promociones:',
            error.message
        );

        res.status(500).json({
            error: 'No se pudo consultar el estado de las promociones'
        });
    }
});

 // ==========================================

// ==========================================
// REQUISITO 13: RANKING SEMANAL POR INGRESOS
// ==========================================
app.get('/api/ranking-semanal', async (req, res) => {
    try {
        // Semana anterior completa: lunes a domingo.
        const hoy = new Date();
        const lunesActual = new Date(
            hoy.getFullYear(),
            hoy.getMonth(),
            hoy.getDate()
        );

        const diasDesdeLunes = (lunesActual.getDay() + 6) % 7;
        lunesActual.setDate(lunesActual.getDate() - diasDesdeLunes);

        const lunesAnterior = new Date(lunesActual);
        lunesAnterior.setDate(lunesAnterior.getDate() - 7);

        const fechaSQL = fecha => {
            const anio = fecha.getFullYear();
            const mes = String(fecha.getMonth() + 1).padStart(2, '0');
            const dia = String(fecha.getDate()).padStart(2, '0');
            return `${anio}-${mes}-${dia} 00:00:00`;
        };

        const inicio = fechaSQL(lunesAnterior);
        const fin = fechaSQL(lunesActual);

        const [productos] = await db.execute(`
            WITH ingresos_producto AS (
                SELECT
                    dv.producto_id,
                    dv.nombre_producto,
                    SUM(dv.subtotal) AS dinero_generado
                FROM detalle_ventas dv
                INNER JOIN ventas v
                    ON v.id = dv.venta_id
                WHERE COALESCE(
                    v.fecha_inicio_pedido,
                    v.fecha_venta
                ) >= ?
                  AND COALESCE(
                    v.fecha_inicio_pedido,
                    v.fecha_venta
                ) < ?
                  AND v.estado_factura = 'vigente'
                GROUP BY
                    dv.producto_id,
                    dv.nombre_producto
            ),
            productos_con_puesto AS (
                SELECT
                    producto_id,
                    nombre_producto,
                    dinero_generado,
                    RANK() OVER (
                        ORDER BY dinero_generado DESC
                    ) AS puesto
                FROM ingresos_producto
            )
            SELECT
                producto_id,
                nombre_producto,
                dinero_generado,
                puesto
            FROM productos_con_puesto
            WHERE puesto <= 3
            ORDER BY puesto, nombre_producto
        `, [inicio, fin]);

        const domingoAnterior = new Date(lunesActual);
        domingoAnterior.setDate(domingoAnterior.getDate() - 1);

        const fechaCorta = fecha =>
            `${String(fecha.getDate()).padStart(2, '0')}/` +
            `${String(fecha.getMonth() + 1).padStart(2, '0')}/` +
            fecha.getFullYear();

        res.json({
            desde: fechaCorta(lunesAnterior),
            hasta: fechaCorta(domingoAnterior),
            productos
        });
    } catch (error) {
        console.error('Error consultando ranking semanal:', error.message);
        res.status(500).json({
            error: 'No se pudo consultar el ranking semanal.'
        });
    }
});

// CONSULTAR EFECTIVO DISPONIBLE EN CAJA
 // ==========================================
app.get('/api/caja', async (req, res) => {
    try {
        const [denominaciones] = await db.execute(`
            SELECT id, valor, tipo, cantidad
            FROM caja_denominaciones
            ORDER BY valor DESC, tipo
        `);

        const efectivoTotal = denominaciones.reduce(
            (total, d) =>
                total + Number(d.valor) * Number(d.cantidad),
            0
        );

        res.json({
            efectivo_disponible: efectivoTotal,
            denominaciones
        });
    } catch (error) {
        console.error('Error consultando caja:', error.message);
        res.status(500).json({
            error: 'No fue posible consultar la caja'
        });
    }
});

// ==========================================
// ACTUALIZAR DENOMINACIONES DE LA CAJA
// ==========================================
app.put('/api/caja/denominaciones', async (req, res) => {
    const cantidades = req.body?.cantidades;

    if (!Array.isArray(cantidades) || cantidades.length === 0) {
        return res.status(400).json({
            error: 'Debes enviar las cantidades de efectivo'
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [filas] = await connection.execute(`
            SELECT id, valor, tipo, cantidad
            FROM caja_denominaciones
            ORDER BY id
            FOR UPDATE
        `);

        const existentes = new Map(
            filas.map(fila => [Number(fila.id), fila])
        );
        const recibidas = new Map();

        for (const item of cantidades) {
            const id = Number(item?.id);
            const cantidad = Number(item?.cantidad);

            if (
                !Number.isSafeInteger(id) ||
                !Number.isSafeInteger(cantidad) ||
                cantidad < 0 ||
                !existentes.has(id) ||
                recibidas.has(id)
            ) {
                await connection.rollback();
                return res.status(400).json({
                    error: 'Hay denominaciones o cantidades inválidas'
                });
            }

            recibidas.set(id, cantidad);
        }

        if (recibidas.size !== existentes.size) {
            await connection.rollback();
            return res.status(400).json({
                error: 'Debes enviar todas las denominaciones de la caja'
            });
        }

        for (const [id, cantidad] of recibidas) {
            await connection.execute(`
                UPDATE caja_denominaciones
                SET cantidad = ?
                WHERE id = ?
            `, [cantidad, id]);
        }

        await connection.commit();

        const [actualizadas] = await connection.execute(`
            SELECT id, valor, tipo, cantidad
            FROM caja_denominaciones
            ORDER BY valor DESC, tipo
        `);

        const efectivoTotal = actualizadas.reduce(
            (total, d) =>
                total + Number(d.valor) * Number(d.cantidad),
            0
        );

        res.json({
            mensaje: 'Efectivo de caja actualizado',
            efectivo_disponible: efectivoTotal,
            denominaciones: actualizadas
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (errorRollback) {
                console.error('Error revirtiendo caja:', errorRollback.message);
            }
        }

        console.error('Error actualizando caja:', error.message);
        res.status(500).json({
            error: 'No fue posible actualizar el efectivo de caja'
        });
    } finally {
        if (connection) {
            connection.release();
        }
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
        console.error(
            'Error consultando productos:',
            error.message
        );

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
                fecha_registro,
                fecha_nacimiento,
                es_empleado
            FROM clientes
            ORDER BY nombre
        `);

        res.json(clientes);
    } catch (error) {
        console.error(
            'Error consultando clientes:',
            error.message
        );

        res.status(500).json({
            error: 'No fue posible consultar los clientes'
        });
    }
});

// ==========================================
// REGISTRAR CLIENTES
// ==========================================

app.post('/api/clientes', async (req, res) => {
    const nombre =
        typeof req.body?.nombre === 'string'
            ? req.body.nombre.trim()
            : '';

    const fechaNacimientoRecibida =
        req.body?.fecha_nacimiento;

    const fechaNacimiento =
        typeof fechaNacimientoRecibida === 'string' &&
        fechaNacimientoRecibida.trim() !== ''
            ? fechaNacimientoRecibida.trim()
            : null;

    const esEmpleado = req.body?.es_empleado === true;

    // Validar nombre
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

    // Validar fecha de nacimiento
    if (fechaNacimiento !== null) {
        const fechaValida =
            /^\d{4}-\d{2}-\d{2}$/.test(fechaNacimiento);

        const fecha = new Date(
            `${fechaNacimiento}T00:00:00.000Z`
        );

        const fechaActual = new Date();

        const hoy = new Date(Date.UTC(
            fechaActual.getUTCFullYear(),
            fechaActual.getUTCMonth(),
            fechaActual.getUTCDate()
        ));

        if (
            !fechaValida ||
            Number.isNaN(fecha.getTime()) ||
            fecha.toISOString().slice(0, 10) !== fechaNacimiento ||
            fecha > hoy
        ) {
            return res.status(400).json({
                error: 'La fecha de nacimiento no es válida'
            });
        }
    }

    try {
        const [resultado] = await db.execute(`
            INSERT INTO clientes (
                nombre,
                fecha_nacimiento,
                es_empleado
            )
            VALUES (?, ?, ?)
        `, [
            nombre,
            fechaNacimiento,
            esEmpleado ? 1 : 0
        ]);

        res.status(201).json({
            mensaje: 'Cliente registrado correctamente',
            cliente: {
                id: resultado.insertId,
                nombre,
                fecha_nacimiento: fechaNacimiento,
                es_empleado: esEmpleado
            }
        });
    } catch (error) {
        console.error(
            'Error registrando cliente:',
            error.message
        );

        res.status(500).json({
            error: 'No fue posible registrar el cliente'
        });
    }
});

// ==========================================
// CALCULAR DIA ANTERIOR DE ATENCION
// LOS DOMINGOS NO CUENTAN
// ==========================================

function obtenerDiaAnteriorDeAtencion(fechaISO) {
    const fecha = new Date(
        `${fechaISO}T00:00:00.000Z`
    );

    do {
        fecha.setUTCDate(fecha.getUTCDate() - 1);
    } while (fecha.getUTCDay() === 0);

    return fecha.toISOString().slice(0, 10);
}

// ==========================================
// CALCULAR AHORRO DE COMBOS
// BEBIDA + POSTRE POR $12.000
// ==========================================

function calcularDescuentoCombo(
    productosVenta,
    cantidades
) {
    const precioComboCentavos = 1200000;

    const preciosBebidas = [];
    const preciosPostres = [];

    for (const producto of productosVenta) {
        const categoria = String(producto.categoria || '')
            .trim()
            .toLowerCase();

        const cantidad = cantidades.get(producto.id) || 0;

        const precioCentavos = Math.round(
            Number(producto.precio) * 100
        );

        if (categoria === 'bebidas') {
            for (let i = 0; i < cantidad; i++) {
                preciosBebidas.push(precioCentavos);
            }
        } else if (categoria === 'postres') {
            for (let i = 0; i < cantidad; i++) {
                preciosPostres.push(precioCentavos);
            }
        }
    }

    // Ordenar las unidades de mayor a menor precio
    preciosBebidas.sort((a, b) => b - a);
    preciosPostres.sort((a, b) => b - a);

    const numeroCombos = Math.min(
        preciosBebidas.length,
        preciosPostres.length
    );

    let descuentoComboCentavos = 0;

    for (let i = 0; i < numeroCombos; i++) {
        const precioNormalPareja =
            preciosBebidas[i] + preciosPostres[i];

        // Si el precio normal es menor, no se utiliza el combo
        if (precioNormalPareja > precioComboCentavos) {
            descuentoComboCentavos +=
                precioNormalPareja - precioComboCentavos;
        }
    }

    return descuentoComboCentavos;
}

// ==========================================
// ELEGIR EL MEJOR DESCUENTO
// CUMPLEAÑOS, EMPLEADO Y HORA FELIZ
// ==========================================

function calcularMejorDescuento({
    subtotalCentavos,
    esCumpleanos,
    esEmpleado,
    esHoraFeliz
}) {
    const porcentajeCumpleanos = 25;
    const porcentajeEmpleado = 10;
    const porcentajeHoraFeliz = 15;
    const limiteEmpleadoHoraFeliz = 25;

    const opciones = [
        {
            nombre: 'ninguno',
            porcentaje: 0
        }
    ];

    // El cumpleaños es exclusivo
    if (esCumpleanos) {
        opciones.push({
            nombre: 'cumpleanos',
            porcentaje: porcentajeCumpleanos
        });
    }

    // Descuento individual para empleados
    if (esEmpleado) {
        opciones.push({
            nombre: 'empleado',
            porcentaje: porcentajeEmpleado
        });
    }

    // Hora feliz sin descuento de empleado
    if (esHoraFeliz) {
        opciones.push({
            nombre: 'hora_feliz',
            porcentaje: porcentajeHoraFeliz
        });
    }

    // Empleado y hora feliz pueden combinarse
    if (esEmpleado && esHoraFeliz) {
        opciones.push({
            nombre: 'empleado_hora_feliz',
            porcentaje: Math.min(
                porcentajeEmpleado + porcentajeHoraFeliz,
                limiteEmpleadoHoraFeliz
            )
        });
    }

    // Elegir el mayor porcentaje válido
    opciones.sort((a, b) => b.porcentaje - a.porcentaje);

    const mejorOpcion = opciones[0];

    return {
        tipo: mejorOpcion.nombre,
        porcentaje: mejorOpcion.porcentaje,
        descuentoCentavos: Math.round(
            subtotalCentavos *
            mejorOpcion.porcentaje / 100
        )
    };
}

// ==========================================
// REGISTRAR VENTA Y APLICAR PROMOCIONES
// ==========================================

app.post('/api/ventas', async (req, res) => {
    const items = req.body?.items;
    const clienteIdRecibido = req.body?.cliente_id;
    const pagoDenominaciones = req.body?.pago_denominaciones;
    const fechaPedidoRecibida = req.body?.fecha_inicio_pedido;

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

        if (
            !Number.isSafeInteger(clienteId) ||
            clienteId <= 0
        ) {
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
    let efectivoRecibidoCentavos = 0;
    let cambioCentavos = 0;
    let cambioDenominaciones = [];

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        // ======================================
        // FECHA Y HORA DE INICIO DEL PEDIDO
        // ======================================

        const [[datosFecha]] = await connection.execute(`
            SELECT
                DATE_FORMAT(f.fecha_pedido, '%Y-%m-%d') AS fecha_actual,
                DATE_FORMAT(f.fecha_pedido, '%m-%d') AS mes_dia_actual,
                DATE_FORMAT(f.fecha_pedido, '%Y-%m-%d %H:%i:%s') AS fecha_inicio_pedido,
                DAYOFWEEK(f.fecha_pedido) AS dia_semana,
                TIME(f.fecha_pedido) AS hora_actual
            FROM (
                SELECT COALESCE(
                    STR_TO_DATE(?, '%Y-%m-%d %H:%i:%s'),
                    NOW()
                ) AS fecha_pedido
            ) AS f
        `, [fechaPedidoRecibida || null]);

        const fechaActual = datosFecha.fecha_actual;
        const mesDiaActual = datosFecha.mes_dia_actual;
        const fechaInicioPedido = datosFecha.fecha_inicio_pedido;
        const diaSemana = Number(datosFecha.dia_semana);
        const horaActual = String(datosFecha.hora_actual);

        // ======================================
        // DOMINGOS Y FESTIVOS
        // ======================================

        if (diaSemana === 1) {
            await connection.rollback();

            return res.status(400).json({
                error: 'La cafetería permanece cerrada los domingos'
            });
        }

        const [[datoFestivo]] = await connection.execute(`
            SELECT COUNT(*) AS cantidad
            FROM festivos
            WHERE fecha = ?
        `, [fechaActual]);

        if (Number(datoFestivo.cantidad) > 0) {
            await connection.rollback();

            return res.status(400).json({
                error: 'La cafetería permanece cerrada los días festivos'
            });
        }

        // ======================================
        // COMPROBAR CLIENTE
        // ======================================

        let clienteSeleccionado = null;

        if (clienteId !== null) {
            const [clientesEncontrados] =
                await connection.execute(`
                    SELECT
                        id,
                        DATE_FORMAT(
                            fecha_nacimiento,
                            '%m-%d'
                        ) AS cumple_mes_dia,
                        es_empleado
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

            clienteSeleccionado = clientesEncontrados[0];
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
        // PRECIOS ESPECIALES POR FECHA Y HORA
        // ======================================

        const esDiciembre = fechaActual.slice(5, 7) === '12';

        // Mañana: desde las 6:00 a. m. hasta antes
        // de las 12:00 m., de lunes a viernes.
        const esMananaEntreSemana =
            diaSemana >= 2 &&
            diaSemana <= 6 &&
            horaActual >= '06:00:00' &&
            horaActual < '12:00:00';

        for (const producto of productosVenta) {
            let precioCentavos = Math.round(
                Number(producto.precio) * 100
            );

            // En diciembre, aumento del 5 %.
            if (esDiciembre) {
                precioCentavos = Math.round(
                    precioCentavos * 1.05
                );
            }

            // En las mañanas entre semana, descuento del 10 %.
            if (esMananaEntreSemana) {
                precioCentavos = Math.round(
                    precioCentavos * 0.90
                );
            }

            // Los demás cálculos de la venta usarán este precio.
            producto.precio = precioCentavos / 100;
        }

        // ==========================================
        // COMPROBAR CUMPLEAÑOS Y HORA FELIZ
        // ==========================================

        const esCumpleanos =
            clienteSeleccionado !== null &&
            clienteSeleccionado.cumple_mes_dia === mesDiaActual;

        // Hora feliz: lunes a viernes, de 3:00 p. m. a 5:00 p. m.
        const esHoraFeliz =
            diaSemana >= 2 &&
            diaSemana <= 6 &&
            horaActual >= '15:00:00' &&
            horaActual < '17:00:00';

        // Comprobar si el cliente es empleado
        const esEmpleado =
            clienteSeleccionado !== null &&
            Number(clienteSeleccionado.es_empleado) === 1;

        // ======================================
        // CALCULAR SUBTOTAL Y DETALLES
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

            const categoria = String(producto.categoria || '')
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
                cantidad,
                subtotal: subtotalLinea
            });
        }

        // ======================================
        // PROMOCION DE COMBOS
        // BEBIDA + POSTRE POR $12.000
        // ======================================

        // El descuento de cumpleaños no se combina
        // con la promoción de combos.
        const descuentoComboCentavos = esCumpleanos
            ? 0
            : calcularDescuentoCombo(
                productosVenta,
                cantidades
            );

        const subtotalDespuesComboCentavos =
            subtotalCentavos - descuentoComboCentavos;


        // ======================================
        // PROMOCION DE LOS MARTES: SEGUNDA
        // BEBIDA AL 50 % DE DESCUENTO
        // ======================================

        let descuentoMartesCentavos = 0;

        // MySQL: domingo = 1, lunes = 2, martes = 3.
        if (diaSemana === 3 && !esCumpleanos) {
            const bebidas = [];

            for (const producto of productosVenta) {
                const categoria = String(producto.categoria || '')
                    .trim()
                    .toLowerCase();

                if (categoria !== 'bebidas') {
                    continue;
                }

                const precioCentavos = Math.round(
                    Number(producto.precio) * 100
                );

                const cantidad = cantidades.get(producto.id) || 0;

                for (let i = 0; i < cantidad; i++) {
                    bebidas.push({
                        precioCentavos,
                        nombre: producto.nombre
                    });
                }
            }

            // Las bebidas más económicas se emparejan primero.
            bebidas.sort(
                (a, b) => a.precioCentavos - b.precioCentavos
            );

            // La segunda bebida de cada pareja recibe el 50 %.
            for (let i = 1; i < bebidas.length; i += 2) {
                descuentoMartesCentavos += Math.round(
                    bebidas[i].precioCentavos * 0.50
                );
            }
        }

        // ======================================
        // PROMOCION DE LA GALLETA: 15 %
        // ======================================

        const aplicaDescuentoGalleta =
            subtotalCentavos > 3000000 &&
            incluyeGalleta &&
            incluyeOtroProducto &&
            !esCumpleanos;

        let descuentoGalletaCentavos =
            aplicaDescuentoGalleta
                ? Math.round(
                    subtotalDespuesComboCentavos * 0.15
                )
                : 0;

        // ======================================
        // PROMOCION DE FIDELIZACION
        // ======================================

        let descuentoFidelizacionCentavos = 0;
        let cafeBeneficiado = null;
        let rachaAnterior = 0;

        if (clienteId !== null && !esCumpleanos) {
            // Comprobar si ya utilizó la promoción hoy
            const [[beneficioHoy]] =
                await connection.execute(`
                    SELECT COUNT(*) AS cantidad
                    FROM ventas
                    WHERE cliente_id = ?
                        AND DATE(COALESCE(fecha_inicio_pedido, fecha_venta)) = ?
                        AND descuento_fidelizacion > 0
                `, [
                    clienteId,
                    fechaActual
                ]);

            const beneficioYaUtilizado =
                Number(beneficioHoy.cantidad) > 0;

            if (!beneficioYaUtilizado) {
                // Obtener las visitas en días anteriores
                const [visitasPrevias] =
                    await connection.execute(`
                        SELECT
                            DATE_FORMAT(
                                DATE(fecha_venta),
                                '%Y-%m-%d'
                            ) AS fecha
                        FROM ventas
                        WHERE cliente_id = ?
                            AND DATE(COALESCE(fecha_inicio_pedido, fecha_venta)) < ?
                            AND DAYOFWEEK(COALESCE(fecha_inicio_pedido, fecha_venta)) <> 1
                        GROUP BY DATE(
                            COALESCE(fecha_inicio_pedido, fecha_venta)
                        )
                        ORDER BY fecha DESC
                    `, [
                        clienteId,
                        fechaActual
                    ]);

                // Contar visitas consecutivas de atención
                let fechaEsperada =
                    obtenerDiaAnteriorDeAtencion(fechaActual);

                for (const visita of visitasPrevias) {
                    if (visita.fecha !== fechaEsperada) {
                        break;
                    }

                    rachaAnterior++;

                    fechaEsperada =
                        obtenerDiaAnteriorDeAtencion(visita.fecha);
                }

                const numeroVisitaActual = rachaAnterior + 1;

                // Cuarta, octava, duodécima visita, etc.
                if (numeroVisitaActual % 4 === 0) {
                    const cafesEnVenta = productosVenta.filter(
                        producto =>
                            Number(producto.es_cafe) === 1 &&
                            cantidades.get(producto.id) > 0
                    );

                    if (cafesEnVenta.length > 0) {
                        // Elegir el café más costoso
                        const cafeElegido = [...cafesEnVenta].sort(
                            (a, b) =>
                                Number(b.precio) - Number(a.precio)
                        )[0];

                        const precioCafeCentavos = Math.round(
                            Number(cafeElegido.precio) * 100
                        );

                        // 50 % de descuento sobre una unidad
                        descuentoFidelizacionCentavos =
                            Math.round(
                                precioCafeCentavos * 0.50
                            );

                        cafeBeneficiado = cafeElegido.nombre;
                    }
                }
            }
        }

        // ==========================================
        // CALCULAR DESCUENTOS DE CLIENTE
        // ==========================================

        const mejorDescuento = calcularMejorDescuento({
            subtotalCentavos: subtotalDespuesComboCentavos,
            esCumpleanos,
            esEmpleado,
            esHoraFeliz
        });

        let descuentoCumpleanosCentavos = 0;
        let descuentoEmpleadoCentavos = 0;
        let descuentoHoraFelizCentavos = 0;

        if (mejorDescuento.tipo === 'cumpleanos') {
    descuentoCumpleanosCentavos =
        mejorDescuento.descuentoCentavos;

    descuentoMartesCentavos = 0;
} else if (mejorDescuento.tipo === 'empleado') {
    descuentoEmpleadoCentavos =
        mejorDescuento.descuentoCentavos;
} else if (mejorDescuento.tipo === 'hora_feliz') {
    descuentoHoraFelizCentavos =
        mejorDescuento.descuentoCentavos;
} else if (
    mejorDescuento.tipo === 'empleado_hora_feliz'
) {
    descuentoEmpleadoCentavos = Math.round(
        subtotalDespuesComboCentavos * 0.10
    );

    descuentoHoraFelizCentavos =
        mejorDescuento.descuentoCentavos -
        descuentoEmpleadoCentavos;
}

        // El cumpleaños no se combina con otros descuentos.
        if (mejorDescuento.tipo === 'cumpleanos') {
            descuentoComboCentavos = 0;
            descuentoGalletaCentavos = 0;
            descuentoFidelizacionCentavos = 0;
            cafeBeneficiado = null;
        }

        // ==========================================
        // CALCULAR TOTAL Y DESCUENTOS
        // ==========================================

        const descuentoTotalCalculadoCentavos =
            descuentoMartesCentavos +
            descuentoComboCentavos +
            descuentoGalletaCentavos +
            descuentoFidelizacionCentavos +
            descuentoCumpleanosCentavos +
            descuentoEmpleadoCentavos +
            descuentoHoraFelizCentavos;

        // Evitar que los descuentos superen el valor de la venta.
        const descuentoTotalCentavos = Math.min(
            subtotalCentavos,
            descuentoTotalCalculadoCentavos
        );

        const totalCentavos = Math.max(
            0,
            subtotalCentavos - descuentoTotalCentavos
        );

        const porcentajeDescuento =
            calcularPorcentajeDescuento(
                subtotalCentavos,
                descuentoTotalCentavos
            );


        // ==========================================
        // VALIDAR Y DESCONTAR INGREDIENTES
        // ==========================================

        // Consultar las recetas de los productos vendidos.
        const [recetas] = await connection.execute(`
            SELECT
                ri.producto_id,
                ri.ingrediente_id,
                ri.cantidad_por_producto,
                i.nombre AS ingrediente,
                i.unidad,
                i.cantidad_disponible
            FROM recetas_ingredientes ri
            INNER JOIN ingredientes i
                ON i.id = ri.ingrediente_id
            WHERE ri.producto_id IN (
                ${ids.map(() => '?').join(',')}
            )
            ORDER BY ri.ingrediente_id
        `, ids);

        // Sumar el consumo de cada ingrediente en toda la venta.
        const consumoIngredientes = new Map();

        for (const detalle of detalles) {
            const recetasProducto = recetas.filter(
                receta =>
                    Number(receta.producto_id) ===
                    Number(detalle.producto_id)
            );

            for (const receta of recetasProducto) {
                const ingredienteId = Number(
                    receta.ingrediente_id
                );

                const cantidadNecesaria =
                    Number(receta.cantidad_por_producto) *
                    Number(detalle.cantidad);

                const consumoActual =
                    consumoIngredientes.get(ingredienteId);

                if (consumoActual) {
                    consumoActual.cantidad += cantidadNecesaria;
                } else {
                    consumoIngredientes.set(ingredienteId, {
                        nombre: receta.ingrediente,
                        unidad: receta.unidad,
                        cantidad: cantidadNecesaria
                    });
                }
            }
        }

        // Bloquear las existencias durante la transacción.
        const ingredientesIds = [
            ...consumoIngredientes.keys()
        ].sort((a, b) => a - b);

        let existencias = [];

        if (ingredientesIds.length > 0) {
            const [filasExistencias] =
                await connection.execute(`
                    SELECT id, nombre, unidad, cantidad_disponible
                    FROM ingredientes
                    WHERE id IN (
                        ${ingredientesIds.map(() => '?').join(',')}
                    )
                    ORDER BY id
                    FOR UPDATE
                `, ingredientesIds);

            existencias = filasExistencias;
        }

        // Verificar que alcance el inventario para toda la venta.
        for (const ingredienteId of ingredientesIds) {
            const consumo =
                consumoIngredientes.get(ingredienteId);

            const existencia = existencias.find(
                fila => Number(fila.id) === ingredienteId
            );

            const disponible = existencia
                ? Number(existencia.cantidad_disponible)
                : 0;

            if (!existencia || disponible < consumo.cantidad) {
                await connection.rollback();

                return res.status(409).json({
                    error: 'Inventario insuficiente',
                    ingrediente: consumo.nombre,
                    unidad: consumo.unidad,
                    disponible,
                    necesario: consumo.cantidad
                });
            }
        }

        // Descontar los ingredientes requeridos.
        for (const ingredienteId of ingredientesIds) {
            const consumo =
                consumoIngredientes.get(ingredienteId);

            const [actualizacion] =
                await connection.execute(`
                    UPDATE ingredientes
                    SET cantidad_disponible =
                        cantidad_disponible - ?
                    WHERE id = ?
                      AND cantidad_disponible >= ?
                `, [
                    consumo.cantidad,
                    ingredienteId,
                    consumo.cantidad
                ]);

            if (actualizacion.affectedRows !== 1) {
                throw new Error(
                    `No se pudo actualizar el inventario: ${consumo.nombre}`
                );
            }
        }

        // ==========================================
        // GUARDAR LA VENTA
        // ==========================================

        const [resultadoVenta] = await connection.execute(`
            INSERT INTO ventas (
                cliente_id,
                fecha_inicio_pedido,
                subtotal,
                descuento,
                porcentaje_descuento,
                total,
                descuento_galleta,
                descuento_fidelizacion,
                descuento_combo,
                descuento_martes,
                descuento_cumpleanos,
                descuento_empleado,
                descuento_hora_feliz
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            clienteId,
            fechaInicioPedido,
            dinero(subtotalCentavos),
            dinero(descuentoTotalCentavos),
            porcentajeDescuento,
            dinero(totalCentavos),
            dinero(descuentoGalletaCentavos),
            dinero(descuentoFidelizacionCentavos),
            dinero(descuentoComboCentavos),
            dinero(descuentoMartesCentavos),
            dinero(descuentoCumpleanosCentavos),
            dinero(descuentoEmpleadoCentavos),
            dinero(descuentoHoraFelizCentavos)
        ]);

        const ventaId = resultadoVenta.insertId;

        // ======================================
        // GUARDAR LOS DETALLES DE LA VENTA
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

        // Confirmar todos los cambios
        await connection.commit();

        // ======================================
        // RESPUESTA AL FRONTEND
        // ======================================

        res.status(201).json({
            mensaje: 'Venta registrada correctamente',

            venta: {
                id: ventaId,
                cliente_id: clienteId,

                subtotal: Number(dinero(subtotalCentavos)),
                descuento: Number(dinero(descuentoTotalCentavos)),

                descuento_galleta: Number(
                    dinero(descuentoGalletaCentavos)
                ),

                descuento_fidelizacion: Number(
                    dinero(descuentoFidelizacionCentavos)
                ),

                descuento_combo: Number(
                    dinero(descuentoComboCentavos)
                ),

                descuento_martes: Number(
                    dinero(descuentoMartesCentavos)
                ),

                descuento_cumpleanos: Number(
                    dinero(descuentoCumpleanosCentavos)
                ),

                descuento_empleado: Number(
                    dinero(descuentoEmpleadoCentavos)
                ),

                descuento_hora_feliz: Number(
                    dinero(descuentoHoraFelizCentavos)
                ),

                tipo_descuento_cliente: mejorDescuento.tipo,
                porcentaje_descuento: porcentajeDescuento,

                total: Number(dinero(totalCentavos)),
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
                    'Error al deshacer la venta:',
                    errorRollback.message
                );
            }
        }

        console.error(
            'Error registrando la venta:',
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


/* ==========================================
   INFORME SEMANAL: TOP 3 POR INGRESOS
========================================== */

app.get('/api/reportes/top-semanal', async (req, res) => {
    let fechaReferencia;

    // Permite consultar una semana concreta para hacer pruebas.
    // Formato esperado: AAAA-MM-DD.
    if (req.query.fecha !== undefined) {
        const fechaTexto = req.query.fecha;

        if (
            typeof fechaTexto !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(fechaTexto)
        ) {
            return res.status(400).json({
                error: 'La fecha debe tener el formato AAAA-MM-DD.'
            });
        }

        fechaReferencia = new Date(`${fechaTexto}T12:00:00.000Z`);

        if (
            Number.isNaN(fechaReferencia.getTime()) ||
            fechaReferencia.toISOString().slice(0, 10) !== fechaTexto
        ) {
            return res.status(400).json({
                error: 'La fecha indicada no es válida.'
            });
        }
    } else {
        // Sin fecha, se consulta la última semana completa.
        fechaReferencia = new Date();
    }

    // Calcular el lunes de la semana de referencia.
    const diaSemana = fechaReferencia.getUTCDay();
    const diasDesdeLunes = (diaSemana + 6) % 7;

    const lunes = new Date(fechaReferencia);
    lunes.setUTCDate(lunes.getUTCDate() - diasDesdeLunes);
    lunes.setUTCHours(0, 0, 0, 0);

    let inicio;
    let fin;

    if (req.query.fecha === undefined) {
        // Por defecto: lunes anterior hasta el lunes actual.
        fin = new Date(lunes);
        inicio = new Date(lunes);
        inicio.setUTCDate(inicio.getUTCDate() - 7);
    } else {
        // Con fecha de prueba: semana que contiene esa fecha.
        inicio = new Date(lunes);
        fin = new Date(lunes);
        fin.setUTCDate(fin.getUTCDate() + 7);
    }

    const formatoFechaSQL = fecha =>
        fecha.toISOString().slice(0, 10);

    const fechaInicio = formatoFechaSQL(inicio);
    const fechaFin = formatoFechaSQL(fin);

    try {
        const [productos] = await db.execute(`
            WITH ingresos_productos AS (
                SELECT
                    dv.producto_id,
                    dv.nombre_producto,
                    SUM(dv.subtotal) AS ingresos
                FROM detalle_ventas dv
                INNER JOIN ventas v
                    ON v.id = dv.venta_id
                WHERE v.fecha_venta >= ?
                  AND v.fecha_venta < ?
                  AND v.estado_factura = 'vigente'
                GROUP BY
                    dv.producto_id,
                    dv.nombre_producto
            ),
            productos_clasificados AS (
                SELECT
                    producto_id,
                    nombre_producto,
                    ingresos,
                    DENSE_RANK() OVER (
                        ORDER BY ingresos DESC
                    ) AS puesto
                FROM ingresos_productos
            )
            SELECT
                producto_id,
                nombre_producto,
                ingresos,
                puesto
            FROM productos_clasificados
            WHERE puesto <= 3
            ORDER BY ingresos DESC, nombre_producto ASC
        `, [fechaInicio, fechaFin]);

        res.json({
            periodo: {
                desde: fechaInicio,
                hasta: fechaFin
            },
            criterio: 'Ingresos generados por producto',
            productos
        });

    } catch (error) {
        console.error(
            'Error generando el informe semanal:',
            error.message
        );

        res.status(500).json({
            error: 'No fue posible generar el informe semanal.'
        });
    }
});

// ==========================================
// CONSULTAR DISPONIBILIDAD DEL INVENTARIO
// ==========================================

app.get('/api/inventario/disponibilidad', async (req, res) => {
    try {
        const [productos] = await db.query(`
            SELECT
                p.id AS producto_id,
                p.nombre AS producto,
                CASE
                    WHEN COUNT(ri.ingrediente_id) = 0
                        THEN 'sin_receta'
                    ELSE 'controlado'
                END AS control_inventario,
                CASE
                    WHEN COUNT(ri.ingrediente_id) = 0
                        THEN NULL
                    ELSE MIN(
                        FLOOR(
                            i.cantidad_disponible /
                            ri.cantidad_por_producto
                        )
                    )
                END AS unidades_posibles
            FROM productos p
            LEFT JOIN recetas_ingredientes ri
                ON ri.producto_id = p.id
            LEFT JOIN ingredientes i
                ON i.id = ri.ingrediente_id
            WHERE p.disponible = 1
            GROUP BY p.id, p.nombre
            ORDER BY p.id
        `);

        const [ingredientes] = await db.query(`
            SELECT
                id,
                nombre,
                unidad,
                cantidad_disponible,
                stock_minimo,
                CASE
                    WHEN cantidad_disponible <= stock_minimo
                        THEN 1
                    ELSE 0
                END AS stock_bajo
            FROM ingredientes
            ORDER BY nombre
        `);

        res.json({
            productos,
            ingredientes
        });
    } catch (error) {
        console.error(
            'Error consultando inventario:',
            error.message
        );

        res.status(500).json({
            error: 'No se pudo consultar el inventario'
        });
    }
});


/* ==========================================
   ANULACIÓN DE FACTURAS Y ALERTAS
========================================== */

// Anular una factura sin eliminar su historial.
app.post('/api/ventas/:id/anular', async (req, res) => {
    let conexion;

    try {
        const ventaId = Number(req.params.id);
        const empleadoReferencia =
            String(req.body?.empleado_referencia || '').trim();
        const motivo = String(req.body?.motivo || '').trim();
        const empleadoIdRecibido = req.body?.empleado_id;

        if (!Number.isSafeInteger(ventaId) || ventaId <= 0) {
            return res.status(400).json({
                error: 'El número de factura no es válido.'
            });
        }

        if (!empleadoReferencia || empleadoReferencia.length > 100) {
            return res.status(400).json({
                error: 'Debes indicar el identificador del empleado.'
            });
        }

        if (!motivo || motivo.length > 255) {
            return res.status(400).json({
                error: 'El motivo es obligatorio y debe tener máximo 255 caracteres.'
            });
        }

        let empleadoId = null;

        if (
            empleadoIdRecibido !== undefined &&
            empleadoIdRecibido !== null &&
            empleadoIdRecibido !== ''
        ) {
            empleadoId = Number(empleadoIdRecibido);

            if (!Number.isSafeInteger(empleadoId) || empleadoId <= 0) {
                return res.status(400).json({
                    error: 'El identificador numérico del empleado no es válido.'
                });
            }
        }

        conexion = await db.getConnection();
        await conexion.beginTransaction();

        // Bloquear la factura mientras se procesa la anulación.
        const [ventas] = await conexion.query(
            `SELECT id, total, efectivo_recibido, estado_factura
             FROM ventas
             WHERE id = ?
             FOR UPDATE`,
            [ventaId]
        );

        if (ventas.length === 0) {
            await conexion.rollback();

            return res.status(404).json({
                error: 'La factura no existe.'
            });
        }

        const venta = ventas[0];

        if (venta.estado_factura === 'anulada') {
            await conexion.rollback();

            return res.status(409).json({
                error: 'Esta factura ya fue anulada.'
            });
        }

        // Se considera efectivo si el sistema registró dinero recibido.
        const pagoEfectivo = Number(venta.efectivo_recibido || 0);

        // Contar las anulaciones anteriores del mismo empleado
        // durante la última hora.
        const [conteo] = await conexion.query(
            `SELECT COUNT(*) AS cantidad
             FROM auditoria_anulaciones
             WHERE empleado_referencia = ?
               AND fecha_anulacion >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
               AND fecha_anulacion <= NOW()`,
            [empleadoReferencia]
        );

        // La anulación actual será la siguiente.
        const cantidadConActual = Number(conteo[0].cantidad) + 1;

        const alertas = [];

        if (cantidadConActual >= 4) {
            alertas.push('multiples_anulaciones');
        }

        if (pagoEfectivo > 0) {
            alertas.push('factura_pagada_en_efectivo');
        }

        const tipoAlerta = alertas.length > 0
            ? alertas.join(',')
            : null;

        // Conservar la factura y marcarla como anulada.
        await conexion.query(
            `UPDATE ventas
             SET estado_factura = 'anulada'
             WHERE id = ?`,
            [ventaId]
        );

        // Guardar evidencia de la anulación y sus alertas.
        await conexion.query(
            `INSERT INTO auditoria_anulaciones
             (
                 venta_id,
                 empleado_id,
                 empleado_referencia,
                 motivo,
                 pago_efectivo,
                 alerta_tipo,
                 alerta_generada
             )
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                ventaId,
                empleadoId,
                empleadoReferencia,
                motivo,
                pagoEfectivo,
                tipoAlerta,
                alertas.length > 0 ? 1 : 0
            ]
        );

        await conexion.commit();

        // Informar inmediatamente al usuario de las alertas.
        if (alertas.length > 0) {
            console.warn(
                '[ALERTA DE ANULACIÓN]',
                JSON.stringify({
                    factura: ventaId,
                    empleado: empleadoReferencia,
                    alertas
                })
            );
        }

        return res.json({
            mensaje: 'Factura anulada y registrada en la auditoría.',
            factura_id: ventaId,
            estado_factura: 'anulada',
            alertas,
            detalle_alertas: alertas.map(tipo => {
                if (tipo === 'multiples_anulaciones') {
                    return 'El empleado acumula al menos cuatro anulaciones en una hora.';
                }

                return 'La factura anulada registra dinero recibido en efectivo.';
            })
        });

    } catch (error) {
        if (conexion) {
            await conexion.rollback();
        }

        console.error('Error al anular factura:', error.message);

        return res.status(500).json({
            error: 'No se pudo procesar la anulación.'
        });

    } finally {
        if (conexion) {
            conexion.release();
        }
    }
});


// Consultar el historial de anulaciones y las alertas generadas.
app.get('/api/alertas/anulaciones', async (req, res) => {
    try {
        const [resultados] = await db.query(`
            SELECT
                id,
                venta_id,
                empleado_id,
                empleado_referencia,
                fecha_anulacion,
                motivo,
                pago_efectivo,
                alerta_tipo,
                alerta_generada
            FROM auditoria_anulaciones
            ORDER BY fecha_anulacion DESC
            LIMIT 200
        `);

        res.json(resultados);

    } catch (error) {
        console.error(
            'Error al consultar alertas de anulaciones:',
            error.message
        );

        res.status(500).json({
            error: 'No se pudo consultar el historial de anulaciones.'
        });
    }
});

 // ==========================================
// COLA DE PEDIDOS
// ==========================================

// Consultar pedidos pendientes y en preparación.
app.get('/api/pedidos', async (req, res) => {
    try {
        const [pedidos] = await db.query(`
            SELECT
                id,
                cliente_id,
                fecha_venta,
                estado_pedido,
                total
            FROM ventas
            WHERE estado_pedido IN (
                'pendiente',
                'en_preparacion'
            )
            ORDER BY fecha_venta ASC, id ASC
        `);

        if (pedidos.length === 0) {
            return res.json({ pedidos: [] });
        }

        const idsPedidos = pedidos.map(pedido => pedido.id);

        const [detalles] = await db.query(`
            SELECT
                venta_id,
                nombre_producto,
                cantidad
            FROM detalle_ventas
            WHERE venta_id IN (?)
            ORDER BY venta_id, id
        `, [idsPedidos]);

        const detallesPorPedido = {};

        for (const detalle of detalles) {
            if (!detallesPorPedido[detalle.venta_id]) {
                detallesPorPedido[detalle.venta_id] = [];
            }

            detallesPorPedido[detalle.venta_id].push({
                producto: detalle.nombre_producto,
                cantidad: detalle.cantidad
            });
        }

        const pedidosConDetalles = pedidos.map(pedido => ({
            ...pedido,
            productos: detallesPorPedido[pedido.id] || []
        }));

        res.json({ pedidos: pedidosConDetalles });
    } catch (error) {
        console.error(
            'Error consultando la cola de pedidos:',
            error.message
        );

        res.status(500).json({
            error: 'No fue posible consultar los pedidos.'
        });
    }
});

// Avanzar un pedido al siguiente estado.
app.patch('/api/pedidos/:id/estado', async (req, res) => {
    const pedidoId = Number(req.params.id);
    const { estado } = req.body;

    if (
        !Number.isSafeInteger(pedidoId) ||
        pedidoId <= 0
    ) {
        return res.status(400).json({
            error: 'El identificador del pedido no es válido.'
        });
    }

    const transicionesPermitidas = {
        pendiente: 'en_preparacion',
        en_preparacion: 'entregado'
    };

    if (
        !Object.values(transicionesPermitidas).includes(estado)
    ) {
        return res.status(400).json({
            error: 'El estado solicitado no es válido.'
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [pedidos] = await connection.execute(`
            SELECT estado_pedido
            FROM ventas
            WHERE id = ?
            FOR UPDATE
        `, [pedidoId]);

        if (pedidos.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                error: 'El pedido no existe.'
            });
        }

        const estadoActual = pedidos[0].estado_pedido;
        const siguienteEstado =
            transicionesPermitidas[estadoActual];

        if (siguienteEstado !== estado) {
            await connection.rollback();

            return res.status(409).json({
                error: `No se puede pasar de "${estadoActual}" a "${estado}".`
            });
        }

        await connection.execute(`
            UPDATE ventas
            SET estado_pedido = ?
            WHERE id = ?
        `, [estado, pedidoId]);

        await connection.commit();

        res.json({
            mensaje: 'Estado del pedido actualizado correctamente.',
            pedido: {
                id: pedidoId,
                estado_pedido: estado
            }
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (errorRollback) {
                console.error(
                    'Error revirtiendo la actualización:',
                    errorRollback.message
                );
            }
        }

        console.error(
            'Error actualizando el pedido:',
            error.message
        );

        if (!res.headersSent) {
            res.status(500).json({
                error: 'No fue posible actualizar el pedido.'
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

// ==========================================
// REQUISITO 11: CONSULTAR Y RECOMENDAR MESAS
// ==========================================

// Consultar las mesas y su disponibilidad
app.get('/api/mesas', async (req, res) => {
    try {
        const [mesas] = await db.query(`
            SELECT id, nombre, capacidad, estado
            FROM mesas
            ORDER BY capacidad ASC, id ASC
        `);

        res.json({ mesas });
    } catch (error) {
        console.error('Error al consultar mesas:', error);
        res.status(500).json({
            mensaje: 'Error al consultar las mesas.'
        });
    }
});

// Recomendar mesa o pareja de mesas para un grupo
app.post('/api/mesas/recomendar', async (req, res) => {
    try {
        const personas = Number(req.body?.personas);

        if (
            !Number.isInteger(personas) ||
            personas < 1 ||
            personas > 100
        ) {
            return res.status(400).json({
                mensaje: 'Ingresa un número válido de personas.'
            });
        }

        const [mesas] = await db.query(`
            SELECT id, nombre, capacidad, estado
            FROM mesas
            ORDER BY capacidad ASC, id ASC
        `);

        const [parejas] = await db.query(`
            SELECT
                m1.id AS mesa1_id,
                m1.nombre AS mesa1,
                m1.capacidad AS capacidad1,
                m2.id AS mesa2_id,
                m2.nombre AS mesa2,
                m2.capacidad AS capacidad2
            FROM adyacencia_mesas a
            INNER JOIN mesas m1 ON m1.id = a.mesa_id
            INNER JOIN mesas m2 ON m2.id = a.mesa_adyacente_id
            WHERE a.mesa_id < a.mesa_adyacente_id
              AND m1.estado = 'libre'
              AND m2.estado = 'libre'
        `);

        const opciones = [];

        // Buscar mesas individuales disponibles
        for (const mesa of mesas) {
            if (
                mesa.estado === 'libre' &&
                mesa.capacidad >= personas
            ) {
                opciones.push({
                    mesas: [mesa.nombre],
                    capacidad: mesa.capacidad,
                    puestos_sobrantes: mesa.capacidad - personas
                });
            }
        }

        // Buscar parejas de mesas adyacentes disponibles
        for (const pareja of parejas) {
            const capacidadTotal =
                pareja.capacidad1 + pareja.capacidad2;

            if (capacidadTotal >= personas) {
                opciones.push({
                    mesas: [pareja.mesa1, pareja.mesa2],
                    capacidad: capacidadTotal,
                    puestos_sobrantes: capacidadTotal - personas
                });
            }
        }

        // Priorizar la opción con menos puestos sobrantes
        opciones.sort((a, b) =>
            a.puestos_sobrantes - b.puestos_sobrantes ||
            a.mesas.length - b.mesas.length
        );

        if (opciones.length === 0) {
            return res.json({
                disponible: false,
                personas,
                mensaje:
                    `No hay mesas libres suficientes para ${personas} personas. ` +
                    'Las mesas ocupadas se mantienen sin cambios.'
            });
        }

        return res.json({
            disponible: true,
            personas,
            recomendacion: opciones[0],
            alternativas: opciones.slice(1),
            mensaje:
                `Puedes ubicar a ${personas} personas en ` +
                `${opciones[0].mesas.join(' + ')}.`
        });
    } catch (error) {
        console.error('Error al recomendar mesas:', error);
        res.status(500).json({
            mensaje: 'Error al buscar mesas disponibles.'
        });
    }
});

iniciarServidor();