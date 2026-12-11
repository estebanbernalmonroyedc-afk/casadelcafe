-- Crear tabla de clientes
CREATE TABLE IF NOT EXISTS clientes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE ventas
ADD COLUMN cliente_id INT NULL AFTER id;

ALTER TABLE ventas
ADD CONSTRAINT fk_ventas_cliente
FOREIGN KEY (cliente_id)
REFERENCES clientes(id)
ON DELETE SET NULL;

ALTER TABLE productos
ADD COLUMN es_cafe TINYINT(1) NOT NULL DEFAULT 0;

UPDATE productos
SET es_cafe = 1
WHERE id = 1;
