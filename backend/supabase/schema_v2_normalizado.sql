-- ==============================================================================
-- SISTEMA VATIO - ESQUEMA SIMPLIFICADO CON AUDITORÍA COMPLETA
-- ==============================================================================

-- 1. CATÁLOGOS BASE Y ROLES
CREATE TABLE IF NOT EXISTS roles (
    codigo VARCHAR(20) PRIMARY KEY,      -- 'ADMIN', 'CLIENTE'
    nombre VARCHAR(50) NOT NULL,
    descripcion TEXT,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO', -- 'ACTIVO' | 'INACTIVO'
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE IF NOT EXISTS usuarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_codigo VARCHAR(20) NOT NULL REFERENCES roles(codigo) ON DELETE RESTRICT,
    ci VARCHAR(20) UNIQUE,
    nombres VARCHAR(80) NOT NULL,
    apellidos VARCHAR(80) NOT NULL,
    telefono VARCHAR(20),
    email VARCHAR(120) UNIQUE,
    username VARCHAR(40) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO', -- 'ACTIVO' | 'INACTIVO' | 'BLOQUEADO'
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

-- 2. UBICACIÓN Y SUMINISTROS
CREATE TABLE IF NOT EXISTS viviendas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT REFERENCES usuarios(id) ON DELETE SET NULL, -- Cliente dueño/residente
    zona VARCHAR(80),
    barrio VARCHAR(80),
    calle VARCHAR(120),
    numero_puerta VARCHAR(20),
    referencia TEXT,
    lat NUMERIC(10,7),
    lng NUMERIC(10,7),
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL, -- Creador del registro
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE IF NOT EXISTS suministros (
    codigo VARCHAR(25) PRIMARY KEY,      -- Nro. de Suministro único (Ej: '7734021')
    vivienda_id BIGINT NOT NULL REFERENCES viviendas(id) ON DELETE RESTRICT,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO', -- 'ACTIVO' | 'SUSPENDIDO' | 'BAJA'
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE IF NOT EXISTS medidores (
    id VARCHAR(25) PRIMARY KEY,                     -- Ej: 'ELE-0417-LP'
    suministro_codigo VARCHAR(25) UNIQUE NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    nro_serie VARCHAR(40) UNIQUE,
    marca VARCHAR(40),
    modelo VARCHAR(40),
    estado VARCHAR(15) NOT NULL DEFAULT 'OPERATIVO', -- 'OPERATIVO' | 'FALLA' | 'RETIRADO'
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

-- 3. TARIFAS
CREATE TABLE IF NOT EXISTS tarifas (
    codigo VARCHAR(15) PRIMARY KEY,                -- Ej: 'RES-01'
    nombre VARCHAR(60) NOT NULL,
    precio_kwh NUMERIC(10,6) NOT NULL CHECK (precio_kwh >= 0),
    cargo_fijo_bs NUMERIC(10,4) NOT NULL DEFAULT 0,
    alumbrado_publico_bs NUMERIC(10,4) NOT NULL DEFAULT 0,
    iva_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 13.00,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

-- 4. OPERACIÓN (LECTURAS Y FACTURAS)
CREATE TABLE IF NOT EXISTS lecturas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    medidor_id VARCHAR(25) NOT NULL REFERENCES medidores(id) ON DELETE RESTRICT,
    suministro_codigo VARCHAR(25) NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    lectura_anterior_kwh NUMERIC(12,4),
    lectura_actual_kwh NUMERIC(12,4) NOT NULL,
    consumo_kwh NUMERIC(12,4) NOT NULL CHECK (consumo_kwh >= 0),
    voltaje NUMERIC(6,2),
    corriente NUMERIC(6,2),
    potencia NUMERIC(8,2),
    energia_kwh_acumulada NUMERIC(12,4),            -- Dato directo enviado por el ESP32
    estado VARCHAR(15) NOT NULL DEFAULT 'REGISTRADO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL, -- Quién la registró (o NULL si fue automático por ESP32)
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE IF NOT EXISTS facturas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero_factura VARCHAR(30) UNIQUE NOT NULL,
    suministro_codigo VARCHAR(25) NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    tarifa_codigo VARCHAR(15) NOT NULL REFERENCES tarifas(codigo) ON DELETE RESTRICT,
    periodo_inicio DATE NOT NULL,
    periodo_fin DATE NOT NULL,
    consumo_kwh NUMERIC(12,4) NOT NULL,
    total_a_pagar_bs NUMERIC(10,4) NOT NULL,
    estado VARCHAR(15) NOT NULL DEFAULT 'PENDIENTE', -- 'PENDIENTE' | 'PAGADA' | 'ANULADA'
    fecha_emision TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    fecha_vencimiento DATE,
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL, -- Admin que generó la factura
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

-- ==============================================================================
-- SCRIPT DE DATOS INICIALES (SEEDS) - SISTEMA VATIO
-- ==============================================================================

-- 1. ASEGURAR ROLES Y TARIFA BASE
INSERT INTO roles (codigo, nombre, descripcion, estado) VALUES
('ADMIN', 'Administrador', 'Control total, gestión de medidores y facturación', 'ACTIVO'),
('CLIENTE', 'Cliente', 'Acceso exclusivo a la vista general de su suministro y consumos', 'ACTIVO')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO tarifas (codigo, nombre, precio_kwh, cargo_fijo_bs, alumbrado_publico_bs, estado) 
VALUES ('RES-01', 'Tarifa Residencial Estándar', 0.850000, 15.0000, 5.0000, 'ACTIVO')
ON CONFLICT (codigo) DO NOTHING;

-- 2. CREAR USUARIO ADMINISTRADOR
INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
VALUES (
    'ADMIN',
    '0000000',
    'Administrador',
    'Sistema Vatio',
    '70000000',
    'admin@vatio.bo',
    'admin',
    'admin123', -- En producción recuerda aplicar hash (ej. bcrypt)
    'ACTIVO'
)
ON CONFLICT (username) DO NOTHING;

-- 3. CREAR USUARIOS CLIENTES Y SUS RESPECTIVAS VIVIENDAS, SUMINISTROS Y MEDIDORES

-- --- CLIENTE 1: Juan M. Flores A. (ELE-0417-LP / Suministro 7734021) ---
WITH admin_user AS (
    SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1
),
cli1 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000001', 'Juan M.', 'Flores A.', '71234567', 'juan.flores@vatio.bo', 'juan.flores', 'cliente123', 'ACTIVO')
    ON CONFLICT (username) DO UPDATE SET nombres = EXCLUDED.nombres
    RETURNING id
),
viv1 AS (
    INSERT INTO viviendas (usuario_id, zona, calle, numero_puerta, estado, usuario_a)
    SELECT id, '16 de Julio', 'Av. Juan Pablo II', '1245', 'ACTIVO', (SELECT id FROM admin_user) FROM cli1
    RETURNING id
),
sum1 AS (
    INSERT INTO suministros (codigo, vivienda_id, estado, usuario_a)
    SELECT '7734021', id, 'ACTIVO', (SELECT id FROM admin_user) FROM viv1
    ON CONFLICT (codigo) DO NOTHING
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-0417-LP', '7734021', 'SN-0417', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user)
ON CONFLICT (id) DO NOTHING;

-- --- CLIENTE 2: María T. Quispe R. (ELE-0982-LP / Suministro 7745188) ---
WITH admin_user AS (
    SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1
),
cli2 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000002', 'María T.', 'Quispe R.', '72345678', 'maria.quispe@vatio.bo', 'maria.quispe', 'cliente123', 'ACTIVO')
    ON CONFLICT (username) DO UPDATE SET nombres = EXCLUDED.nombres
    RETURNING id
),
viv2 AS (
    INSERT INTO viviendas (usuario_id, zona, calle, numero_puerta, estado, usuario_a)
    SELECT id, 'Villa Adela', 'Calle Landaeta', '782', 'ACTIVO', (SELECT id FROM admin_user) FROM cli2
    RETURNING id
),
sum2 AS (
    INSERT INTO suministros (codigo, vivienda_id, estado, usuario_a)
    SELECT '7745188', id, 'ACTIVO', (SELECT id FROM admin_user) FROM viv2
    ON CONFLICT (codigo) DO NOTHING
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-0982-LP', '7745188', 'SN-0982', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user)
ON CONFLICT (id) DO NOTHING;

-- --- CLIENTE 3: Carlos E. Mamani S. (ELE-1103-LP / Suministro 7756304) ---
WITH admin_user AS (
    SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1
),
cli3 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000003', 'Carlos E.', 'Mamani S.', '73456789', 'carlos.mamani@vatio.bo', 'carlos.mamani', 'cliente123', 'ACTIVO')
    ON CONFLICT (username) DO UPDATE SET nombres = EXCLUDED.nombres
    RETURNING id
),
viv3 AS (
    INSERT INTO viviendas (usuario_id, zona, calle, numero_puerta, estado, usuario_a)
    SELECT id, 'Ciudad Satélite', 'Av. 6 de Marzo', '305', 'ACTIVO', (SELECT id FROM admin_user) FROM cli3
    RETURNING id
),
sum3 AS (
    INSERT INTO suministros (codigo, vivienda_id, estado, usuario_a)
    SELECT '7756304', id, 'ACTIVO', (SELECT id FROM admin_user) FROM viv3
    ON CONFLICT (codigo) DO NOTHING
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-1103-LP', '7756304', 'SN-1103', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user)
ON CONFLICT (id) DO NOTHING;