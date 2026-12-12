
/* ==========================================
   CASA DEL CAFE - FRONTEND
========================================== */

// Rutas del backend
const API_PRODUCTOS = '/api/productos';
const API_VENTAS = '/api/ventas';
const API_CLIENTES = '/api/clientes';

// Variables de la aplicación
let productos = [];
let categoriaActual = 'todos';
let carrito = [];
let ventaEnProceso = false;
let clientes = [];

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
            formatoPrecio.format(Number(producto.precio));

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

    actualizarCarrito();
}

// ==========================================
// CALCULAR DESCUENTO DE COMBOS
// ==========================================

function calcularDescuentoCombo() {
    const bebidas = [];
    const postres = [];

    // Expandir las cantidades para considerar cada unidad.
    carrito.forEach(item => {
        const categoria =
            String(item.producto.categoria || '').toLowerCase();

        const precioCentavos = Math.round(
            Number(item.producto.precio) * 100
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

    // Ordenar de mayor a menor para evaluar las parejas más caras.
    bebidas.sort((a, b) => b - a);
    postres.sort((a, b) => b - a);

    const cantidadCombos = Math.min(
        bebidas.length,
        postres.length
    );

    let descuentoCentavos = 0;

    for (let i = 0; i < cantidadCombos; i++) {
        const precioNormalCombo = bebidas[i] + postres[i];

        // Si el precio normal es menor o igual a $12.000,
        // no se aplica descuento a esa pareja.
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

    carrito.forEach(item => {
        const precioCentavos = Math.round(
            Number(item.producto.precio) * 100
        );

        subtotalCentavos += precioCentavos * item.cantidad;

        const categoria =
            String(item.producto.categoria || '').toLowerCase();

        if (categoria === 'galletas') {
            incluyeGalleta = true;
        } else {
            incluyeOtroProducto = true;
        }
    });

    // Primero se calcula el descuento de combos.
    const descuentoComboCentavos = calcularDescuentoCombo();

    // Promoción de galletas: el subtotal debe superar $30.000,
    // debe haber una galleta y también otro tipo de producto.
    const aplicaDescuentoGalleta =
        subtotalCentavos > 3000000 &&
        incluyeGalleta &&
        incluyeOtroProducto;

    // El descuento de galletas se calcula sobre el subtotal
    // después de descontar los combos.
    const baseGalletaCentavos = Math.max(
        0,
        subtotalCentavos - descuentoComboCentavos
    );

    const descuentoGalletaCentavos = aplicaDescuentoGalleta
        ? Math.round(baseGalletaCentavos * 0.15)
        : 0;

    const descuentoTotalCentavos =
        descuentoComboCentavos + descuentoGalletaCentavos;

    const totalCentavos = Math.max(
        0,
        subtotalCentavos - descuentoTotalCentavos
    );

    return {
        subtotalCentavos,
        descuentoComboCentavos,
        descuentoGalletaCentavos,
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
            `${formatoPrecio.format(Number(item.producto.precio))} por unidad`;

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

    // Mostrar todos los descuentos en una sola línea.
    // Así no necesitamos modificar el HTML.
    const descuentosTexto = [
        `Combo: ${formatoPrecio.format(totales.descuentoComboCentavos / 100)}`,
        `Promoción de galletas (15%): ${formatoPrecio.format(totales.descuentoGalletaCentavos / 100)}`
    ].join(' | ');

    descuentoCarrito.textContent =
        `${formatoPrecio.format(totales.descuentoTotalCentavos / 100)} (${descuentosTexto})`;

    totalCarrito.textContent =
        formatoPrecio.format(totales.totalCentavos / 100);

    actualizarDivisionCuenta();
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
                cliente_id: clienteId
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

        mensaje += `Total: ${formatoPrecio.format(Number(venta.total))}`;

        mostrarEstadoVenta(mensaje);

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

    const fechaNacimiento = campoFechaNacimiento.value || null;
    const esEmpleado = campoEsEmpleado.checked;

    if (!nombre || nombre.length > 150) {
        mostrarEstadoCliente(
            'Introduce un nombre válido de máximo 150 caracteres.'
        );
        return;
    }

    if (fechaNacimiento && fechaNacimiento >
        new Date().toISOString().slice(0, 10)) {
        mostrarEstadoCliente(
            'La fecha de nacimiento no puede ser futura.'
        );
        return;
    }

    const boton = formularioCliente.querySelector(
        'button[type="submit"]'
    );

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



/* ==========================================
   DIVIDIR LA CUENTA EN PESOS COLOMBIANOS
========================================== */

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

    // Convertir el total a pesos enteros.
    const totalPesos = Math.round(
        totales.totalCentavos / 100
    );

    // Calcular cuánto paga cada persona.
    const valorBase = Math.floor(totalPesos / personas);
    const sobrante = totalPesos % personas;

    resultadoDivision.replaceChildren();

    const resumen = document.createElement('p');

    resumen.textContent =
        `Total por dividir: ${formatoPrecio.format(totalPesos)}`;

    const lista = document.createElement('ul');

    let totalRepartido = 0;

    for (let i = 0; i < personas; i++) {
        // Distribuir los pesos sobrantes entre las primeras personas.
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
