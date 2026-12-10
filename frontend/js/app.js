
/* ==========================================
   CASA DEL CAFE - FRONTEND
========================================== */

// Rutas del backend
const API_PRODUCTOS = '/api/productos';
const API_VENTAS = '/api/ventas';

// Variables de la aplicación
let productos = [];
let categoriaActual = 'todos';
let carrito = [];
let ventaEnProceso = false;

// Formato de precios colombianos
const formatoPrecio = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
});

// Elementos del HTML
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

// ==========================================
// INICIAR APLICACION
// ==========================================

document.addEventListener('DOMContentLoaded', iniciarAplicacion);

function iniciarAplicacion() {

    // Verificar que existan los elementos necesarios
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
            'Faltan elementos del HTML. Revisa la sección del catálogo y el carrito.'
        );
        return;
    }

    configurarFiltros();
    configurarCarrito();
    configurarRegistroVenta();

    cargarProductos();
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

        // Crear tarjeta
        const tarjeta = document.createElement('article');
        tarjeta.classList.add('producto-card');

        // Iconos por categoría
        const iconos = {
            bebidas: '☕',
            postres: '🍰',
            galletas: '🍪'
        };

        const categoriaProducto =
            String(producto.categoria || '').toLowerCase();

        const imagen = document.createElement('div');
        imagen.classList.add('producto-icono');
        imagen.textContent =
            iconos[categoriaProducto] || '🥐';

        // Nombre
        const nombre = document.createElement('h3');
        nombre.classList.add('producto-nombre');
        nombre.textContent = producto.nombre;

        // Categoría
        const categoria = document.createElement('span');
        categoria.classList.add('producto-categoria');
        categoria.textContent = producto.categoria;

        // Descripción
        const descripcion = document.createElement('p');
        descripcion.classList.add('producto-descripcion');
        descripcion.textContent =
            producto.descripcion ||
            'Un producto preparado para disfrutar.';

        // Precio
        const precio = document.createElement('p');
        precio.classList.add('producto-precio');

        precio.textContent =
            formatoPrecio.format(Number(producto.precio));

        // Botón agregar
        const botonAgregar = document.createElement('button');

        botonAgregar.type = 'button';
        botonAgregar.className =
            'boton boton-principal boton-agregar';

        botonAgregar.dataset.productoId = producto.id;
        botonAgregar.textContent = 'Agregar al carrito';

        // Construir tarjeta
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

            botonFiltro.setAttribute(
                'aria-pressed',
                String(activo)
            );
        });

        mostrarProductos();
    });
}

// ==========================================
// CONFIGURAR EL CARRITO
// ==========================================

function configurarCarrito() {

    // Escuchar los botones de agregar productos
    listaProductos.addEventListener('click', evento => {

        const boton = evento.target.closest(
            'button[data-producto-id]'
        );

        if (!boton) return;

        const productoId = Number(boton.dataset.productoId);

        agregarAlCarrito(productoId);
    });

    // Escuchar los botones de cantidades del carrito
    listaCarrito.addEventListener('click', evento => {

        const boton = evento.target.closest(
            'button[data-accion]'
        );

        if (!boton) return;

        const productoId = Number(boton.dataset.productoId);
        const accion = boton.dataset.accion;

        modificarCantidad(productoId, accion);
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
            producto: producto,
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

    actualizarCarrito();
}

// ==========================================
// CALCULAR SUBTOTAL Y DESCUENTO
// ==========================================

function calcularTotales() {

    let subtotalCentavos = 0;

    let incluyeGalleta = false;
    let incluyeOtroProducto = false;

    carrito.forEach(item => {

        const precioCentavos = Math.round(
            Number(item.producto.precio) * 100
        );

        subtotalCentavos +=
            precioCentavos * item.cantidad;

        const categoria =
            String(item.producto.categoria || '').toLowerCase();

        if (categoria === 'galletas') {

            incluyeGalleta = true;

        } else {

            incluyeOtroProducto = true;
        }
    });

    // Aplicar promoción de la galleta
    const aplicaDescuento =
        subtotalCentavos > 3000000 &&
        incluyeGalleta &&
        incluyeOtroProducto;

    const descuentoCentavos = aplicaDescuento
        ? Math.round(subtotalCentavos * 0.15)
        : 0;

    const totalCentavos =
        subtotalCentavos - descuentoCentavos;

    return {
        subtotalCentavos,
        descuentoCentavos,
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

        // Información del producto
        const informacion = document.createElement('div');
        informacion.className = 'carrito-item-info';

        const nombre = document.createElement('strong');
        nombre.textContent = item.producto.nombre;

        const precio = document.createElement('span');

        precio.textContent =
            formatoPrecio.format(Number(item.producto.precio)) +
            ' por unidad';

        informacion.append(nombre, precio);

        // Controles de cantidad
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

    // Actualizar resumen
    const totales = calcularTotales();

    subtotalCarrito.textContent =
        formatoPrecio.format(totales.subtotalCentavos / 100);

    descuentoCarrito.textContent =
        formatoPrecio.format(totales.descuentoCentavos / 100);

    totalCarrito.textContent =
        formatoPrecio.format(totales.totalCentavos / 100);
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

    botonRegistrar.addEventListener(
        'click',
        registrarVenta
    );
}

async function registrarVenta() {

    if (carrito.length === 0 || ventaEnProceso) {
        return;
    }

    ventaEnProceso = true;

    botonRegistrar.disabled = true;
    botonRegistrar.textContent = 'Registrando venta...';

    mostrarEstadoVenta('Guardando la venta...');

    // Preparar los productos para enviar al backend
    const items = carrito.map(item => ({

        producto_id: Number(item.producto.id),
        cantidad: item.cantidad

    }));

    try {

        const respuesta = await fetch(API_VENTAS, {

            method: 'POST',

            headers: {
                'Content-Type': 'application/json'
            },

            body: JSON.stringify({ items })
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {

            throw new Error(
                resultado.error ||
                'No se pudo registrar la venta'
            );
        }

        // Confirmar registro exitoso
        mostrarEstadoVenta(
            `¡Venta #${resultado.venta.id} registrada correctamente! ` +
            `Total: ${formatoPrecio.format(resultado.venta.total)}`
        );

        // Vaciar carrito después de guardar
        carrito = [];

        actualizarCarrito();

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
// MOSTRAR MENSAJES
// ==========================================

function mostrarEstadoVenta(mensaje) {

    estadoVenta.textContent = mensaje;
}

// ==========================================
// ACTUALIZAR ANIO DEL PIE DE PAGINA
// ==========================================

function actualizarAnio() {

    const elementoAnio =
        document.getElementById('anio-actual');

    if (elementoAnio) {

        elementoAnio.textContent =
            new Date().getFullYear();
    }
}
