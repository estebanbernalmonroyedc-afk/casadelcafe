
-- ==========================================
-- FILA DE PEDIDOS - CASA DEL CAFE
-- ==========================================

ALTER TABLE ventas
ADD COLUMN estado_pedido
ENUM('pendiente', 'en_preparacion', 'entregado')
NOT NULL DEFAULT 'pendiente';

CREATE INDEX idx_ventas_estado_fecha
ON ventas (estado_pedido, fecha_venta);
