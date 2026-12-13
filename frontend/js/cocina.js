
const listaPedidos = document.getElementById('lista-pedidos');
const estadoPedidos = document.getElementById('estado-pedidos');
const botonActualizar = document.getElementById('btn-actualizar');

const formatoDinero = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
});

const nombresEstado = {
    pendiente: 'Pendiente',
    en_preparacion: 'En preparación'
};

function crearElemento(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    elemento.className = clase;
    elemento.textContent = texto;
    return elemento;
}

function mostrarPedidos(pedidos) {
    listaPedidos.replaceChildren();

    if (pedidos.length === 0) {
        listaPedidos.appendChild(
            crearElemento(
                'p',
                'pedido-vacio',
                'No hay pedidos pendientes ni en preparación.'
            )
        );
        return;
    }

    for (const pedido of pedidos) {
        const tarjeta = crearElemento('article', 'pedido-tarjeta', '');
        const cabecera = crearElemento('div', 'pedido-cabecera', '');
        const titulo = crearElemento('h3', '', `Pedido #${pedido.id}`);
        const estado = crearElemento(
            'span',
            'pedido-estado',
            nombresEstado[pedido.estado_pedido] || pedido.estado_pedido
        );

        cabecera.append(titulo, estado);
        tarjeta.appendChild(cabecera);

        const fecha = new Date(pedido.fecha_venta);
        const hora = Number.isNaN(fecha.getTime())
            ? 'Hora no disponible'
            : fecha.toLocaleString('es-CO');

        tarjeta.appendChild(
            crearElemento('p', 'pedido-hora', `Registrado: ${hora}`)
        );

        const productos = crearElemento('ul', 'pedido-productos', '');

        for (const producto of pedido.productos) {
            productos.appendChild(
                crearElemento(
                    'li',
                    '',
                    `${producto.cantidad} × ${producto.producto}`
                )
            );
        }

        tarjeta.appendChild(productos);

        tarjeta.appendChild(
            crearElemento(
                'p',
                'pedido-total',
                `Total: ${formatoDinero.format(Number(pedido.total))}`
            )
        );

        const acciones = crearElemento('div', 'pedido-acciones', '');
        const boton = crearElemento(
            'button',
            'boton boton-principal',
            pedido.estado_pedido === 'pendiente'
                ? 'Iniciar preparación'
                : 'Marcar entregado'
        );

        boton.type = 'button';
        boton.addEventListener('click', async () => {
            await cambiarEstado(
                pedido.id,
                pedido.estado_pedido === 'pendiente'
                    ? 'en_preparacion'
                    : 'entregado',
                boton
            );
        });

        acciones.appendChild(boton);
        tarjeta.appendChild(acciones);
        listaPedidos.appendChild(tarjeta);
    }
}

async function cargarPedidos() {
    botonActualizar.disabled = true;
    estadoPedidos.textContent = 'Consultando pedidos...';

    try {
        const respuesta = await fetch('/api/pedidos');
        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'No se pudieron cargar los pedidos.');
        }

        mostrarPedidos(datos.pedidos || []);
        estadoPedidos.textContent =
            `Pedidos activos: ${(datos.pedidos || []).length}`;
    } catch (error) {
        estadoPedidos.textContent = error.message;
    } finally {
        botonActualizar.disabled = false;
    }
}

async function cambiarEstado(pedidoId, estado, boton) {
    boton.disabled = true;

    try {
        const respuesta = await fetch(`/api/pedidos/${pedidoId}/estado`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ estado })
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'No se pudo actualizar el pedido.');
        }

        await cargarPedidos();
    } catch (error) {
        estadoPedidos.textContent = error.message;
        boton.disabled = false;
    }
}

botonActualizar.addEventListener('click', cargarPedidos);

cargarPedidos();