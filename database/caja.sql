CREATE TABLE IF NOT EXISTS caja_denominaciones (
    id INT NOT NULL AUTO_INCREMENT,
    valor INT NOT NULL,
    tipo ENUM('billete', 'moneda') NOT NULL,
    cantidad INT NOT NULL DEFAULT 0,
    actualizado_en TIMESTAMP NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_caja_denominacion (valor, tipo),
    CONSTRAINT chk_caja_valor CHECK (valor > 0),
    CONSTRAINT chk_caja_cantidad CHECK (cantidad >= 0)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

INSERT INTO caja_denominaciones (valor, tipo, cantidad)
VALUES
    (100000, 'billete', 0),
    (50000, 'billete', 0),
    (20000, 'billete', 0),
    (10000, 'billete', 0),
    (5000, 'billete', 0),
    (2000, 'billete', 0),
    (1000, 'billete', 0),
    (1000, 'moneda', 0),
    (500, 'moneda', 0),
    (200, 'moneda', 0),
    (100, 'moneda', 0),
    (50, 'moneda', 0)
ON DUPLICATE KEY UPDATE valor = VALUES(valor);
