-- Requisito 12: precios según fecha y hora del pedido.

-- Conservar por separado el inicio del pedido y la facturación.
ALTER TABLE ventas
ADD COLUMN fecha_inicio_pedido DATETIME NULL
AFTER fecha_venta;

-- Los registros anteriores conservan su fecha conocida.
UPDATE ventas
SET fecha_inicio_pedido = fecha_venta
WHERE fecha_inicio_pedido IS NULL;

-- Calendario de festivos que utiliza el sistema.
CREATE TABLE IF NOT EXISTS festivos (
    fecha DATE PRIMARY KEY,
    descripcion VARCHAR(150) NOT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
