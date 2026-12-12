
-- ==========================================
-- CASA DEL CAFE - PROMOCION DE COMBOS
-- ==========================================

-- Registrar el ahorro generado por los combos
ALTER TABLE ventas
ADD COLUMN descuento_combo DECIMAL(10,2) NOT NULL DEFAULT 0.00;
