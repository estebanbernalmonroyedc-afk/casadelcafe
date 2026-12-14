
/* ==========================================
   CASA DEL CAFE - FRONTEND
========================================== */

// Rutas del backend
const API_PRODUCTOS = '/api/productos';
const API_VENTAS = '/api/ventas';
const API_CLIENTES = '/api/clientes';
const API_CAJA = '/api/caja';

// Variables de la aplicación
let productos = [];
let categoriaActual = 'todos';
let carrito = [];
let ventaEnProceso = false;
let clientes = [];
let promocionMartesActiva = false;
let fechaInicioPedido = null;

// Formato de precios colombianos
const formatoPrecio = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
});

// Precio del combo en centavos: $12.000
const PRECIO_COMBO_CENTAVOS = 1200000;

// ==========================================
// ELEMENTOS DEL HTML
// ==========================================

const listaProductos = document.getElementById('lista-productos');
const estadoCatalogo = document.getElementById('estado-catalogo');
const filtrosCategorias = document.getElementById('filtros-categorias');

const listaCarrito = document.getElementById('lista-carrito');
const carritoVacio = document.getElementById('carrito-vacio');
const subtotalCarrito = document.getElementById('carrito-subtotal');
const descuentoCarrito = document.getElementById('carrito-descuento');
const totalCarrito = document.getElementById('carrito-total');

const botonRegistrar = document.getElementById('btn-registrar-venta');
const estadoVenta = document.getElementById('estado-venta');

const clienteSelect = document.getElementById('cliente-select');
const formularioCliente = document.getElementById('form-cliente');
const nombreCliente = document.getElementById('nombre-cliente');
const estadoCliente = document.getElementById('estado-cliente');

// ==========================================
// PAGO EN EFECTIVO
// ==========================================

const denominacionesPago = document.getElementById('denominaciones-pago');
const efectivoEntregado = document.getElementById('efectivo-entregado');
const cambioEstimado = document.getElementById('cambio-estimado');
const estadoPago = document.getElementById('estado-pago');

let denominacionesCaja = [];
let cantidadesPago = {};

// ==========================================
// DIVISIÓN DE LA CUENTA
// ==========================================

const numeroPersonas = document.getElementById('numero-personas');
const resultadoDivision = document.getElementById('resultado-division');

const formatoDivision = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
});

// ==========================================
// REQUISITO 12: FECHA LOCAL DEL PEDIDO
// ==========================================

// Genera una fecha compatible con MySQL DATETIME.
// No usa ISO con Z porque eso convierte la hora a UTC.
function obtenerFechaHoraLocal() {
    const ahora = new Date();

    const pad = valor => String(valor).padStart(2, '0');

    return (
        `${ahora.getFullYear()}-` +
        `${pad(ahora.getMonth() + 1)}-` +
        `${pad(ahora.getDate())} ` +
        `${pad(ahora.getHours())}:` +
        `${pad(ahora.getMinutes())}:` +
        `${pad(ahora.getSeconds())}`
    );
}

// ==========================================
// REQUISITO 12: PRECIO SEGUN FECHA DEL PEDIDO
// ==========================================

function obtenerPrecioSegunFechaPedido(producto) {
    const fechaTexto = fechaInicioPedido || obtenerFechaHoraLocal();
    const partes = fechaTexto.split(' ');
    const [anio, mes, dia] = partes[0].split('-').map(Number);
    const [hora, minuto, segundo] = partes[1].split(':').map(Number);

    const fecha = new Date(anio, mes - 1, dia);
    const diaSemana = fecha.getDay();
    const horaEnSegundos = hora * 3600 + minuto * 60 + segundo;

    let precioCentavos = Math.round(Number(producto.precio) * 100);

    // Diciembre: aumento del 5 %.
    if (mes === 12) {
        precioCentavos = Math.round(precioCentavos * 1.05);
    }

    // Lunes a viernes, de 6:00 a. m. a antes de las 12:00 p. m.
    const esMananaEntreSemana =
        diaSemana >= 1 &&
        diaSemana <= 5 &&
        horaEnSegundos >= 21600 &&
        horaEnSegundos < 43200;

    if (esMananaEntreSemana) {
        precioCentavos = Math.round(precioCentavos * 0.90);
    }

    return precioCentavos / 100;
}

// ==========================================
// INICIAR APLICACION
// ==========================================

document.addEventListener('DOMContentLoaded', iniciarAplicacion);

function iniciarAplicacion() {
    const elementosNecesarios = [
        listaProductos,
        estadoCatalogo,
        filtrosCategorias,
        listaCarrito,
        carritoVacio,
        subtotalCarrito,
        descuentoCarrito,
        totalCarrito,
        botonRegistrar,
        estadoVenta
    ];

    if (elementosNecesarios.some(elemento => !elemento)) {
        console.error(
            'Faltan elementos del HTML. Revisa el catálogo y el carrito.'
        );
        return;
    }

    configurarFiltros();
    configurarCarrito();
    configurarRegistroVenta();
    configurarDivisionCuenta();

    const elementosClientes = [
        clienteSelect,
        formularioCliente,
        nombreCliente,
        estadoCliente
    ];

    if (elementosClientes.every(elemento => elemento !== null)) {
        configurarClientes();
        cargarClientes();
    } else {
        console.warn(
            'El formulario de clientes no está completo en el HTML.'
        );
    }

    cargarProductos();
    cargarCaja();
    cargarEstadoPromociones();
    actualizarAnio();
    actualizarCarrito();
}

// ==========================================
// CONSULTAR PRODUCTOS EN MYSQL
// ==========================================

async function cargarProductos() {
    estadoCatalogo.textContent = 'Cargando productos...';

    try {
        const respuesta = await fetch(API_PRODUCTOS);

        if (!respuesta.ok) {
            throw new Error('Error al consultar los productos');
        }

        const datos = await respuesta.json();

        if (!Array.isArray(datos)) {
            throw new Error('La respuesta del servidor no es válida');
        }

        productos = datos;
        mostrarProductos();
    } catch (error) {
        console.error('Error cargando productos:', error);

        estadoCatalogo.textContent =
            'No fue posible cargar los productos. Comprueba la conexión con el servidor.';
    }
}

// ==========================================
// CONSULTAR Y MOSTRAR DENOMINACIONES DE CAJA
// ==========================================

async function cargarCaja() {
    if (!denominacionesPago) return;

    try {
        const respuesta = await fetch(API_CAJA);
        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'No fue posible consultar la caja');
        }

        denominacionesCaja = datos.denominaciones || [];
        cantidadesPago = {};

        mostrarDenominacionesPago();
        actualizarResumenPago();
    } catch (error) {
        console.error('Error cargando caja:', error);

        denominacionesPago.textContent =
            'No fue posible cargar las denominaciones de caja.';
    }
}

function mostrarDenominacionesPago() {
    if (!denominacionesPago) return;

    denominacionesPago.replaceChildren();

    denominacionesCaja.forEach(denominacion => {
        const id = Number(denominacion.id);
        const valor = Number(denominacion.valor);

        const fila = document.createElement('div');
        fila.className = 'carrito-resumen-linea';

        const etiqueta = document.createElement('label');
        etiqueta.htmlFor = `pago-denominacion-${id}`;
        etiqueta.textContent =
            `${denominacion.tipo === 'billete' ? 'Billete' : 'Moneda'} de ` +
            formatoPrecio.format(valor);

        const cantidad = document.createElement('input');
        cantidad.type = 'number';
        cantidad.id = `pago-denominacion-${id}`;
        cantidad.min = '0';
        cantidad.max = '1000';
        cantidad.step = '1';
        cantidad.value = '0';
        cantidad.inputMode = 'numeric';

        cantidad.addEventListener('input', () => {
            const numero = Number(cantidad.value);

            if (
                cantidad.value === '' ||
                !Number.isSafeInteger(numero) ||
                numero < 0 ||
                numero > 1000
            ) {
                cantidad.setCustomValidity(
                    'Introduce un número entero entre 0 y 1000.'
                );

                if (estadoPago) {
                    estadoPago.textContent =
                        'Revisa las cantidades de billetes y monedas.';
                }

                return;
            }

            cantidad.setCustomValidity('');
            cantidadesPago[id] = numero;
            actualizarResumenPago();
        });

        cantidadesPago[id] = 0;

        fila.append(etiqueta, cantidad);
        denominacionesPago.appendChild(fila);
    });
}

function actualizarResumenPago() {
    const totalEntregado = denominacionesCaja.reduce(
        (total, denominacion) => {
            const cantidad = Number(
                cantidadesPago[denominacion.id] || 0
            );

            return total + Number(denominacion.valor) * cantidad;
        },
        0
    );

    const totalTexto = totalCarrito?.textContent || '$0';

    const totalCompra = Number(
        totalTexto
            .replace(/[^\d,-]/g, '')
            .replace(/\./g, '')
            .replace(',', '.')
    ) || 0;

    const cambio = totalEntregado - totalCompra;

    if (efectivoEntregado) {
        efectivoEntregado.textContent =
            formatoPrecio.format(totalEntregado);
    }

    if (cambioEstimado) {
        cambioEstimado.textContent =
            formatoPrecio.format(Math.max(0, cambio));
    }

    if (estadoPago) {
        if (totalCompra <= 0) {
            estadoPago.textContent =
                'Agrega productos para iniciar el pago.';
        } else if (cambio < 0) {
            estadoPago.textContent =
                'El efectivo entregado no cubre el total de la compra.';
        } else {
            estadoPago.textContent =
                'Pago suficiente en valor. El servidor comprobará el cambio disponible.';
        }
    }
}

// ==========================================
// MOSTRAR PRODUCTOS
// ==========================================

function mostrarProductos() {
    const productosFiltrados = productos.filter(producto => {
        const disponible =
            producto.disponible === undefined ||
            producto.disponible === true ||
            Number(producto.disponible) === 1;

        const categoriaProducto =
            String(producto.categoria || '').toLowerCase();

        const coincideCategoria =
            categoriaActual === 'todos' ||
            categoriaProducto === categoriaActual.toLowerCase();

        return disponible && coincideCategoria;
    });

    listaProductos.replaceChildren();

    if (productosFiltrados.length === 0) {
        estadoCatalogo.textContent =
            'No hay productos disponibles en esta categoría.';
        return;
    }

    estadoCatalogo.textContent =
        `${productosFiltrados.length} productos disponibles`;

    productosFiltrados.forEach(producto => {
        const tarjeta = document.createElement('article');
        tarjeta.classList.add('producto-card');

        const iconos = {
            bebidas: '☕',
            postres: '🍰',
            galletas: '🍪'
        };

        const categoriaProducto =
            String(producto.categoria || '').toLowerCase();

        const imagen = document.createElement('div');
        imagen.classList.add('producto-icono');
        imagen.textContent = iconos[categoriaProducto] || '🥐';

        const nombre = document.createElement('h3');
        nombre.classList.add('producto-nombre');
        nombre.textContent = producto.nombre;

        const categoria = document.createElement('span');
        categoria.classList.add('producto-categoria');
        categoria.textContent = producto.categoria || '';

        const descripcion = document.createElement('p');
        descripcion.classList.add('producto-descripcion');
        descripcion.textContent =
            producto.descripcion ||
            'Un producto preparado para disfrutar.';

        const precio = document.createElement('p');
        precio.classList.add('producto-precio');
        precio.textContent =
            formatoPrecio.format(obtenerPrecioSegunFechaPedido(producto));

        const botonAgregar = document.createElement('button');
        botonAgregar.type = 'button';
        botonAgregar.className =
            'boton boton-principal boton-agregar';
        botonAgregar.dataset.productoId = producto.id;
        botonAgregar.textContent = 'Agregar al carrito';

        tarjeta.append(
            imagen,
            categoria,
            nombre,
            descripcion,
            precio,
            botonAgregar
        );

        listaProductos.appendChild(tarjeta);
    });
}

// ==========================================
// FILTRAR POR CATEGORIA
// ==========================================

function configurarFiltros() {
    filtrosCategorias.addEventListener('click', evento => {
        const boton = evento.target.closest(
            'button[data-categoria]'
        );

        if (!boton) return;

        categoriaActual = boton.dataset.categoria;

        const botones = filtrosCategorias.querySelectorAll(
            'button[data-categoria]'
        );

        botones.forEach(botonFiltro => {
            const activo =
                botonFiltro.dataset.categoria === categoriaActual;

            botonFiltro.classList.toggle('activo', activo);
            botonFiltro.setAttribute('aria-pressed', String(activo));
        });

        mostrarProductos();
    });
}

// ==========================================
// CONFIGURAR EL CARRITO
// ==========================================

function configurarCarrito() {
    listaProductos.addEventListener('click', evento => {
        const boton = evento.target.closest(
            'button[data-producto-id]'
        );

        if (!boton) return;

        agregarAlCarrito(Number(boton.dataset.productoId));
    });

    listaCarrito.addEventListener('click', evento => {
        const boton = evento.target.closest(
            'button[data-accion]'
        );

        if (!boton) return;

        modificarCantidad(
            Number(boton.dataset.productoId),
            boton.dataset.accion
        );
    });
}

// ==========================================
// AGREGAR PRODUCTOS AL CARRITO
// ==========================================

function agregarAlCarrito(productoId) {
    const producto = productos.find(
        item => Number(item.id) === productoId
    );

    if (!producto || ventaEnProceso) return;

    // Guardar la hora al agregar el primer producto.
    // El backend usará esta fecha para calcular el precio.
    if (carrito.length === 0) {
        fechaInicioPedido = obtenerFechaHoraLocal();
    }

    const elemento = carrito.find(
        item => Number(item.producto.id) === productoId
    );

    if (elemento) {
        if (elemento.cantidad >= 1000) {
            mostrarEstadoVenta('Cantidad máxima alcanzada.');
            return;
        }

        elemento.cantidad++;
    } else {
        carrito.push({
            producto,
            cantidad: 1
        });
    }

    estadoVenta.textContent = '';
    actualizarCarrito();
}

// ==========================================
// MODIFICAR CANTIDADES
// ==========================================

function modificarCantidad(productoId, accion) {
    if (ventaEnProceso) return;

    const elemento = carrito.find(
        item => Number(item.producto.id) === productoId
    );

    if (!elemento) return;

    if (accion === 'sumar') {
        if (elemento.cantidad < 1000) {
            elemento.cantidad++;
        }
    }

    if (accion === 'restar') {
        elemento.cantidad--;

        if (elemento.cantidad <= 0) {
            carrito = carrito.filter(
                item => Number(item.producto.id) !== productoId
            );
        }
    }

    if (accion === 'eliminar') {
        carrito = carrito.filter(
            item => Number(item.producto.id) !== productoId
        );
    }

    if (carrito.length === 0) {
        fechaInicioPedido = null;
    }

    actualizarCarrito();
}

// ==========================================
// ESTADO DE PROMOCIONES
// ==========================================

async function cargarEstadoPromociones() {
    try {
        const respuesta = await fetch('/api/promociones/estado');

        if (!respuesta.ok) {
            throw new Error('No se pudo consultar la promoción');
        }

        const estado = await respuesta.json();

        promocionMartesActiva =
            estado.promocion_martes_activa === true;

        actualizarCarrito();
    } catch (error) {
        console.error('Error al consultar promociones:', error);
        promocionMartesActiva = false;
        actualizarCarrito();
    }
}

// ==========================================
// CALCULAR DESCUENTO DE COMBOS
// ==========================================

function calcularDescuentoCombo() {
    const bebidas = [];
    const postres = [];

    carrito.forEach(item => {
        const categoria = String(
            item.producto.categoria || ''
        ).trim().toLowerCase();

        const precioCentavos = Math.round(
            obtenerPrecioSegunFechaPedido(item.producto) * 100
        );

        for (let i = 0; i < item.cantidad; i++) {
            if (categoria === 'bebidas') {
                bebidas.push(precioCentavos);
            }

            if (categoria === 'postres') {
                postres.push(precioCentavos);
            }
        }
    });

    // Emparejar las bebidas y los postres más costosos.
    bebidas.sort((a, b) => b - a);
    postres.sort((a, b) => b - a);

    const cantidadCombos = Math.min(
        bebidas.length,
        postres.length
    );

    let descuentoCentavos = 0;

    for (let i = 0; i < cantidadCombos; i++) {
        const precioNormalCombo = bebidas[i] + postres[i];

        if (precioNormalCombo > PRECIO_COMBO_CENTAVOS) {
            descuentoCentavos +=
                precioNormalCombo - PRECIO_COMBO_CENTAVOS;
        }
    }

    return descuentoCentavos;
}

// ==========================================
// CALCULAR SUBTOTAL Y DESCUENTOS
// ==========================================

function calcularTotales() {
    let subtotalCentavos = 0;
    let incluyeGalleta = false;
    let incluyeOtroProducto = false;
    const bebidas = [];

    carrito.forEach(item => {
        const precioCentavos = Math.round(
            obtenerPrecioSegunFechaPedido(item.producto) * 100
        );

        subtotalCentavos += precioCentavos * item.cantidad;

        const categoria = String(
            item.producto.categoria || ''
        ).trim().toLowerCase();

        if (categoria === 'galletas') {
            incluyeGalleta = true;
        } else {
            incluyeOtroProducto = true;
        }

        if (categoria === 'bebidas') {
            for (let i = 0; i < item.cantidad; i++) {
                bebidas.push(precioCentavos);
            }
        }
    });

    const descuentoComboCentavos = calcularDescuentoCombo();

    const aplicaDescuentoGalleta =
        subtotalCentavos > 3000000 &&
        incluyeGalleta &&
        incluyeOtroProducto;

    const baseGalletaCentavos = Math.max(
        0,
        subtotalCentavos - descuentoComboCentavos
    );

    const descuentoGalletaCentavos = aplicaDescuentoGalleta
        ? Math.round(baseGalletaCentavos * 0.15)
        : 0;

    // Mostrar una estimación de la promoción del martes.
    // El backend debe volver a calcularla al registrar la venta.
    let descuentoMartesCentavos = 0;

    if (promocionMartesActiva) {
        bebidas.sort((a, b) => a - b);

        for (let i = 1; i < bebidas.length; i += 2) {
            descuentoMartesCentavos += Math.round(
                bebidas[i] * 0.50
            );
        }
    }

    const descuentoTotalCentavos =
        descuentoComboCentavos +
        descuentoGalletaCentavos +
        descuentoMartesCentavos;

    const totalCentavos = Math.max(
        0,
        subtotalCentavos - descuentoTotalCentavos
    );

    return {
        subtotalCentavos,
        descuentoComboCentavos,
        descuentoGalletaCentavos,
        descuentoMartesCentavos,
        descuentoTotalCentavos,
        totalCentavos
    };
}

// ==========================================
// MOSTRAR EL CARRITO
// ==========================================

function actualizarCarrito() {
    listaCarrito.replaceChildren();

    const carritoEstaVacio = carrito.length === 0;
    carritoVacio.hidden = !carritoEstaVacio;

    botonRegistrar.disabled =
        carritoEstaVacio || ventaEnProceso;

    carrito.forEach(item => {
        const fila = document.createElement('div');
        fila.className = 'carrito-item';

        const informacion = document.createElement('div');
        informacion.className = 'carrito-item-info';

        const nombre = document.createElement('strong');
        nombre.textContent = item.producto.nombre;

        const precio = document.createElement('span');
        precio.textContent =
            `${formatoPrecio.format(obtenerPrecioSegunFechaPedido(item.producto))} por unidad`;

        informacion.append(nombre, precio);

        const controles = document.createElement('div');
        controles.className = 'carrito-controles';

        const botonRestar = crearBotonCantidad(
            '−',
            'restar',
            item.producto.id
        );

        const cantidad = document.createElement('span');
        cantidad.className = 'carrito-cantidad';
        cantidad.textContent = item.cantidad;

        const botonSumar = crearBotonCantidad(
            '+',
            'sumar',
            item.producto.id
        );

        const botonEliminar = crearBotonCantidad(
            'Eliminar',
            'eliminar',
            item.producto.id
        );

        controles.append(
            botonRestar,
            cantidad,
            botonSumar,
            botonEliminar
        );

        fila.append(informacion, controles);
        listaCarrito.appendChild(fila);
    });

    const totales = calcularTotales();

    subtotalCarrito.textContent =
        formatoPrecio.format(totales.subtotalCentavos / 100);

    const descuentosTexto = [
        `Combo: ${formatoPrecio.format(
            totales.descuentoComboCentavos / 100
        )}`,
        `Promoción de galletas (15%): ${formatoPrecio.format(
            totales.descuentoGalletaCentavos / 100
        )}`,
        `Martes (50% segunda bebida): ${formatoPrecio.format(
            totales.descuentoMartesCentavos / 100
        )}`
    ].join(' | ');

    descuentoCarrito.textContent =
        `${formatoPrecio.format(
            totales.descuentoTotalCentavos / 100
        )} (${descuentosTexto})`;

    totalCarrito.textContent =
        formatoPrecio.format(totales.totalCentavos / 100);

    actualizarDivisionCuenta();
    actualizarResumenPago();
}

// ==========================================
// CREAR BOTONES DEL CARRITO
// ==========================================

function crearBotonCantidad(texto, accion, productoId) {
    const boton = document.createElement('button');

    boton.type = 'button';
    boton.className = 'carrito-accion';
    boton.textContent = texto;
    boton.dataset.accion = accion;
    boton.dataset.productoId = productoId;

    boton.setAttribute(
        'aria-label',
        `${accion} producto ${productoId}`
    );

    return boton;
}

// ==========================================
// REGISTRAR VENTA EN MYSQL
// ==========================================

function configurarRegistroVenta() {
    botonRegistrar.addEventListener('click', registrarVenta);
}

async function registrarVenta() {
    if (carrito.length === 0 || ventaEnProceso) return;

    if (!fechaInicioPedido) {
        fechaInicioPedido = obtenerFechaHoraLocal();
    }

    ventaEnProceso = true;

    botonRegistrar.disabled = true;
    botonRegistrar.textContent = 'Registrando venta...';

    mostrarEstadoVenta('Guardando la venta...');

    const items = carrito.map(item => ({
        producto_id: Number(item.producto.id),
        cantidad: item.cantidad
    }));

    const clienteId = clienteSelect && clienteSelect.value
        ? Number(clienteSelect.value)
        : null;

    try {
        const respuesta = await fetch(API_VENTAS, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                items,
                cliente_id: clienteId,
                fecha_inicio_pedido: fechaInicioPedido
            })
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(
                resultado.error || 'No se pudo registrar la venta'
            );
        }

        if (!resultado.venta) {
            throw new Error(
                'El servidor no devolvió los datos de la venta.'
            );
        }

        const venta = resultado.venta;

        const descuentoCombo =
            Number(venta.descuento_combo || 0);

        const descuentoGalleta =
            Number(venta.descuento_galleta || 0);

        const descuentoFidelizacion =
            Number(venta.descuento_fidelizacion || 0);

        let mensaje =
            `¡Venta #${venta.id} registrada correctamente! ` +
            `Descuento combo: ${formatoPrecio.format(descuentoCombo)}. ` +
            `Descuento galleta: ${formatoPrecio.format(descuentoGalleta)}. ` +
            `Descuento fidelización: ${formatoPrecio.format(descuentoFidelizacion)}. `;

        if (venta.cafe_beneficiado) {
            mensaje +=
                `Café beneficiado: ${venta.cafe_beneficiado}. `;
        }

        mensaje +=
            `Total: ${formatoPrecio.format(Number(venta.total))}`;

        mostrarEstadoVenta(mensaje);

        carrito = [];
        fechaInicioPedido = null;

        actualizarCarrito();
        cargarProductos();
        cargarCaja();

    } catch (error) {
        console.error('Error registrando la venta:', error);
        mostrarEstadoVenta(error.message);

    } finally {
        ventaEnProceso = false;
        botonRegistrar.textContent = 'Registrar venta';
        botonRegistrar.disabled = carrito.length === 0;
    }
}

// ==========================================
// MOSTRAR MENSAJES DE VENTA
// ==========================================

function mostrarEstadoVenta(mensaje) {
    if (estadoVenta) {
        estadoVenta.textContent = mensaje;
    }
}

// ==========================================
// ACTUALIZAR ANIO DEL PIE DE PAGINA
// ==========================================

function actualizarAnio() {
    const elementoAnio = document.getElementById('anio-actual');

    if (elementoAnio) {
        elementoAnio.textContent = new Date().getFullYear();
    }
}

// ==========================================
// CONSULTAR CLIENTES
// ==========================================

async function cargarClientes() {
    if (!clienteSelect) return;

    try {
        const respuesta = await fetch(API_CLIENTES);

        if (!respuesta.ok) {
            throw new Error('No fue posible consultar los clientes');
        }

        const datos = await respuesta.json();

        if (!Array.isArray(datos)) {
            throw new Error('La respuesta de clientes no es válida');
        }

        clientes = datos;
        actualizarSelectorClientes();

    } catch (error) {
        console.error('Error consultando clientes:', error);
        mostrarEstadoCliente('No fue posible cargar los clientes.');
    }
}

// ==========================================
// ACTUALIZAR SELECTOR DE CLIENTES
// ==========================================

function actualizarSelectorClientes(clienteSeleccionado = '') {
    if (!clienteSelect) return;

    clienteSelect.replaceChildren();

    const opcionInicial = document.createElement('option');
    opcionInicial.value = '';
    opcionInicial.textContent = 'Cliente sin registrar';

    clienteSelect.appendChild(opcionInicial);

    clientes.forEach(cliente => {
        const opcion = document.createElement('option');

        opcion.value = cliente.id;
        opcion.textContent = cliente.nombre;

        clienteSelect.appendChild(opcion);
    });

    clienteSelect.value = String(clienteSeleccionado);
}

// ==========================================
// CONFIGURAR FORMULARIO DE CLIENTES
// ==========================================

function configurarClientes() {
    if (!formularioCliente || !nombreCliente || !clienteSelect) {
        console.error('Faltan elementos del formulario de clientes.');
        return;
    }

    formularioCliente.addEventListener('submit', registrarCliente);
}

// ==========================================
// REGISTRAR CLIENTE
// ==========================================

async function registrarCliente(evento) {
    evento.preventDefault();

    const nombre = nombreCliente.value.trim();

    const campoFechaNacimiento =
        document.getElementById('fecha-nacimiento');

    const campoEsEmpleado =
        document.getElementById('es-empleado');

    const fechaNacimiento = campoFechaNacimiento?.value || null;
    const esEmpleado = campoEsEmpleado?.checked || false;

    if (!nombre || nombre.length > 150) {
        mostrarEstadoCliente(
            'Introduce un nombre válido de máximo 150 caracteres.'
        );
        return;
    }

    if (
        fechaNacimiento &&
        fechaNacimiento > obtenerFechaHoraLocal().slice(0, 10)
    ) {
        mostrarEstadoCliente(
            'La fecha de nacimiento no puede ser futura.'
        );
        return;
    }

    const boton = formularioCliente.querySelector(
        'button[type="submit"]'
    );

    if (!boton) return;

    boton.disabled = true;
    boton.textContent = 'Registrando...';

    mostrarEstadoCliente('Registrando cliente...');

    try {
        const respuesta = await fetch(API_CLIENTES, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                nombre,
                fecha_nacimiento: fechaNacimiento,
                es_empleado: esEmpleado
            })
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(
                resultado.error || 'No fue posible registrar el cliente'
            );
        }

        clientes.push(resultado.cliente);

        actualizarSelectorClientes(resultado.cliente.id);

        formularioCliente.reset();

        mostrarEstadoCliente(
            `Cliente ${resultado.cliente.nombre} registrado correctamente.`
        );

    } catch (error) {
        console.error('Error registrando cliente:', error);
        mostrarEstadoCliente(error.message);

    } finally {
        boton.disabled = false;
        boton.textContent = 'Registrar cliente';
    }
}

// ==========================================
// MENSAJES DE CLIENTES
// ==========================================

function mostrarEstadoCliente(mensaje) {
    if (estadoCliente) {
        estadoCliente.textContent = mensaje;
    }
}

// ==========================================
// DIVIDIR LA CUENTA
// ==========================================

function configurarDivisionCuenta() {
    if (!numeroPersonas || !resultadoDivision) {
        console.warn(
            'No se encontró el módulo para dividir la cuenta.'
        );
        return;
    }

    numeroPersonas.addEventListener(
        'input',
        actualizarDivisionCuenta
    );
}

function actualizarDivisionCuenta() {
    if (!numeroPersonas || !resultadoDivision) return;

    const personas = Number(numeroPersonas.value);

    if (
        !Number.isSafeInteger(personas) ||
        personas < 1 ||
        personas > 100
    ) {
        resultadoDivision.textContent =
            'Introduce un número de personas entre 1 y 100.';
        return;
    }

    const totales = calcularTotales();

    const totalPesos = Math.round(
        totales.totalCentavos / 100
    );

    const valorBase = Math.floor(totalPesos / personas);
    const sobrante = totalPesos % personas;

    resultadoDivision.replaceChildren();

    const resumen = document.createElement('p');

    resumen.textContent =
        `Total por dividir: ${formatoPrecio.format(totalPesos)}`;

    const lista = document.createElement('ul');

    let totalRepartido = 0;

    for (let i = 0; i < personas; i++) {
        const valorPersona =
            valorBase + (i < sobrante ? 1 : 0);

        totalRepartido += valorPersona;

        const elemento = document.createElement('li');

        elemento.textContent =
            `Persona ${i + 1}: ${formatoPrecio.format(valorPersona)}`;

        lista.appendChild(elemento);
    }

    const comprobacion = document.createElement('p');

    comprobacion.textContent =
        `Total repartido: ${formatoPrecio.format(totalRepartido)}`;

    resultadoDivision.append(
        resumen,
        lista,
        comprobacion
    );
}

// ==========================================

// ==========================================
// REQUISITO 13: RANKING SEMANAL
// ==========================================
async function cargarRankingSemanal() {
    const boton = document.getElementById('btn-cargar-ranking');
    const estado = document.getElementById('estado-ranking');
    const cuerpo = document.getElementById('cuerpo-ranking');

    if (!boton || !estado || !cuerpo) return;

    boton.disabled = true;
    estado.textContent = 'Calculando los ingresos de la semana anterior...';

    try {
        const respuesta = await fetch('/api/ranking-semanal');

        if (!respuesta.ok) {
            throw new Error('No se pudo consultar el ranking semanal.');
        }

        const datos = await respuesta.json();
        const productos = datos.productos || [];

        cuerpo.replaceChildren();

        if (productos.length === 0) {
            const fila = document.createElement('tr');
            const celda = document.createElement('td');
            celda.colSpan = 3;
            celda.textContent =
                'No hay ventas vigentes registradas en esa semana.';
            fila.appendChild(celda);
            cuerpo.appendChild(fila);
        } else {
            for (const producto of productos) {
                const fila = document.createElement('tr');

                const puesto = document.createElement('td');
                puesto.textContent = String(producto.puesto);

                const nombre = document.createElement('td');
                nombre.textContent = String(producto.nombre_producto);

                const dinero = document.createElement('td');
                dinero.textContent = formatoPrecio.format(
                    Number(producto.dinero_generado || 0)
                );

                fila.append(puesto, nombre, dinero);
                cuerpo.appendChild(fila);
            }
        }

        estado.textContent =
            `Semana consultada: ${datos.desde} al ${datos.hasta}. ` +
            `Productos mostrados: ${productos.length}.`;
    } catch (error) {
        estado.textContent =
            error.message || 'Ocurrió un error al consultar el ranking.';
    } finally {
        boton.disabled = false;
    }
}

document
    .getElementById('btn-cargar-ranking')
    ?.addEventListener('click', cargarRankingSemanal);

// AUDITORÍA DE FACTURAS ANULADAS
// ==========================================

async function cargarAuditoriaAnulaciones() {
    const boton = document.getElementById('btn-cargar-auditoria');
    const estado = document.getElementById('estado-auditoria');
    const cuerpo = document.getElementById('cuerpo-auditoria');

    if (!boton || !estado || !cuerpo) return;

    boton.disabled = true;
    estado.textContent = 'Consultando auditoría...';

    try {
        const respuesta = await fetch('/api/alertas/anulaciones');

        if (!respuesta.ok) {
            throw new Error('No se pudo consultar la auditoría.');
        }

        const registros = await respuesta.json();
        cuerpo.replaceChildren();

        if (registros.length === 0) {
            const fila = document.createElement('tr');
            const celda = document.createElement('td');

            celda.colSpan = 6;
            celda.textContent = 'No hay anulaciones registradas.';

            fila.appendChild(celda);
            cuerpo.appendChild(fila);
        } else {
            for (const registro of registros) {
                const fila = document.createElement('tr');

                const alertas = String(registro.alerta_tipo || '');
                let descripcionAlerta = 'Sin alerta';

                if (alertas.includes('multiples_anulaciones')) {
                    descripcionAlerta =
                        'Múltiples anulaciones en una hora';
                }

                if (alertas.includes('factura_pagada_en_efectivo')) {
                    descripcionAlerta =
                        descripcionAlerta === 'Sin alerta'
                            ? 'Factura pagada en efectivo'
                            : `${descripcionAlerta}; pago en efectivo`;
                }

                const valores = [
                    registro.venta_id,
                    registro.empleado_referencia,
                    new Date(registro.fecha_anulacion).toLocaleString('es-CO'),
                    registro.motivo,
                    `$ ${Number(registro.pago_efectivo || 0).toLocaleString('es-CO')}`,
                    descripcionAlerta
                ];

                for (const valor of valores) {
                    const celda = document.createElement('td');
                    celda.textContent = String(valor);
                    fila.appendChild(celda);
                }

                cuerpo.appendChild(fila);
            }
        }

        estado.textContent =
            `Consulta completada. Registros encontrados: ${registros.length}.`;

    } catch (error) {
        estado.textContent =
            error.message || 'Ocurrió un error al consultar la auditoría.';
    } finally {
        boton.disabled = false;
    }
}

document
    .getElementById('btn-cargar-auditoria')
    ?.addEventListener('click', cargarAuditoriaAnulaciones);

// ==========================================
// REQUISITO 11: INTERFAZ DE MESAS
// ==========================================

async function cargarMesas() {
    const contenedor = document.getElementById('lista-mesas');

    if (!contenedor) return;

    contenedor.textContent = 'Consultando disponibilidad...';

    try {
        const respuesta = await fetch('/api/mesas');
        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(
                datos.mensaje || 'No se pudieron consultar las mesas.'
            );
        }

        contenedor.replaceChildren();

        datos.mesas.forEach(mesa => {
            const tarjeta = document.createElement('article');
            tarjeta.className = `tarjeta-mesa mesa-${mesa.estado}`;

            const titulo = document.createElement('h3');
            titulo.textContent = mesa.nombre;

            const capacidad = document.createElement('p');
            capacidad.textContent =
                `Capacidad: ${mesa.capacidad} personas`;

            const estado = document.createElement('p');
            estado.textContent =
                mesa.estado === 'libre' ? 'Disponible' : 'Ocupada';

            tarjeta.append(titulo, capacidad, estado);
            contenedor.appendChild(tarjeta);
        });
    } catch (error) {
        contenedor.textContent = error.message;
    }
}

async function recomendarMesas() {
    const entrada = document.getElementById('personas-mesas');
    const resultado = document.getElementById('resultado-mesas');

    if (!entrada || !resultado) return;

    const personas = Number(entrada.value);

    if (!Number.isInteger(personas) || personas < 1 || personas > 100) {
        resultado.textContent = 'Ingresa entre 1 y 100 personas.';
        return;
    }

    resultado.textContent = 'Buscando la mejor distribución...';

    try {
        const respuesta = await fetch('/api/mesas/recomendar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ personas })
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(
                datos.mensaje || 'No se pudo recomendar una mesa.'
            );
        }

        resultado.replaceChildren();

        const mensaje = document.createElement('p');
        mensaje.textContent = datos.mensaje;
        resultado.appendChild(mensaje);

        if (datos.disponible && datos.recomendacion) {
            const detalle = document.createElement('p');

            detalle.textContent =
                `Mesas: ${datos.recomendacion.mesas.join(' + ')}. ` +
                `Capacidad: ${datos.recomendacion.capacidad} personas. ` +
                `Puestos sobrantes: ${datos.recomendacion.puestos_sobrantes}.`;

            resultado.appendChild(detalle);

            if (datos.alternativas?.length) {
                const titulo = document.createElement('h4');
                titulo.textContent = 'Otras opciones';
                resultado.appendChild(titulo);

                datos.alternativas.forEach(opcion => {
                    const alternativa = document.createElement('p');

                    alternativa.textContent =
                        `${opcion.mesas.join(' + ')}: ` +
                        `${opcion.capacidad} puestos disponibles.`;

                    resultado.appendChild(alternativa);
                });
            }
        }
    } catch (error) {
        resultado.textContent = error.message;
    }
}

document
    .getElementById('btn-consultar-mesas')
    ?.addEventListener('click', cargarMesas);

document
    .getElementById('btn-recomendar-mesa')
    ?.addEventListener('click', recomendarMesas);