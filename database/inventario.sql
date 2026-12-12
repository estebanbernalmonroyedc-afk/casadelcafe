
-- ==========================================
-- INVENTARIO DE INGREDIENTES
-- Casa del Café
-- ==========================================

CREATE TABLE IF NOT EXISTS ingredientes (
    id INT NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(100) NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    cantidad_disponible DECIMAL(12,3) NOT NULL DEFAULT 0,
    stock_minimo DECIMAL(12,3) NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ingrediente_nombre (nombre),
    CONSTRAINT chk_ingrediente_cantidad
        CHECK (cantidad_disponible >= 0),
    CONSTRAINT chk_ingrediente_stock_minimo
        CHECK (stock_minimo >= 0)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recetas_ingredientes (
    producto_id INT NOT NULL,
    ingrediente_id INT NOT NULL,
    cantidad_por_producto DECIMAL(12,3) NOT NULL,
    PRIMARY KEY (producto_id, ingrediente_id),
    CONSTRAINT fk_receta_producto
        FOREIGN KEY (producto_id)
        REFERENCES productos(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT fk_receta_ingrediente
        FOREIGN KEY (ingrediente_id)
        REFERENCES ingredientes(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_receta_cantidad
        CHECK (cantidad_por_producto > 0)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


-- ==========================================
-- DATOS INICIALES DE PRUEBA
-- Las existencias se expresan en gramos o ml.
-- ==========================================

INSERT INTO ingredientes (
    nombre,
    unidad,
    cantidad_disponible,
    stock_minimo
)
VALUES
    ('Grano de cafe', 'g', 5000, 500),
    ('Leche', 'ml', 5000, 500),
    ('Jarabe', 'ml', 1000, 100)
ON DUPLICATE KEY UPDATE
    nombre = VALUES(nombre);

-- El Cafe americano consume 18 g de grano por unidad.
INSERT INTO recetas_ingredientes (
    producto_id,
    ingrediente_id,
    cantidad_por_producto
)
SELECT
    1,
    id,
    18
FROM ingredientes
WHERE nombre = 'Grano de cafe'
ON DUPLICATE KEY UPDATE
    cantidad_por_producto = VALUES(cantidad_por_producto);