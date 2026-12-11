
-- ==========================================
-- CASA DEL CAFE - DESCUENTOS Y FIDELIZACION
-- ==========================================

-- Guardar por separado cada tipo de descuento
ALTER TABLE ventas
ADD COLUMN descuento_galleta DECIMAL(10,2) NOT NULL DEFAULT 0.00,
ADD COLUMN descuento_fidelizacion DECIMAL(10,2) NOT NULL DEFAULT 0.00;