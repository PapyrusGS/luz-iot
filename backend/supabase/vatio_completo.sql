-- ==============================================================================
-- SISTEMA VATIO IoT - BASE DE DATOS COMPLETA (UNIFICADA)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. MATAR TODA LA BASE DE DATOS ACTUAL (ESQUEMA PUBLIC COMPLETO)
-- ------------------------------------------------------------------------------
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. CREACIÓN DE TABLAS Y RELACIONES
-- ------------------------------------------------------------------------------

CREATE TABLE roles (
    codigo VARCHAR(20) PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    descripcion TEXT,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE usuarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_codigo VARCHAR(20) NOT NULL REFERENCES roles(codigo) ON DELETE RESTRICT,
    ci VARCHAR(20) UNIQUE,
    nombres VARCHAR(80) NOT NULL,
    apellidos VARCHAR(80) NOT NULL,
    telefono VARCHAR(20),
    email VARCHAR(120) UNIQUE,
    username VARCHAR(40) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE viviendas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    zona VARCHAR(80),
    barrio VARCHAR(80),
    calle VARCHAR(120),
    numero_puerta VARCHAR(20),
    referencia TEXT,
    lat NUMERIC(10,7),
    lng NUMERIC(10,7),
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE suministros (
    codigo VARCHAR(25) PRIMARY KEY,
    vivienda_id BIGINT NOT NULL REFERENCES viviendas(id) ON DELETE RESTRICT,
    estado VARCHAR(15) NOT NULL DEFAULT 'ACTIVO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE medidores (
    id VARCHAR(25) PRIMARY KEY,
    suministro_codigo VARCHAR(25) UNIQUE NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    nro_serie VARCHAR(40) UNIQUE,
    marca VARCHAR(40),
    modelo VARCHAR(40),
    estado VARCHAR(15) NOT NULL DEFAULT 'OPERATIVO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE tarifas (
    codigo VARCHAR(15) PRIMARY KEY,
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

CREATE TABLE lecturas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    medidor_id VARCHAR(25) NOT NULL REFERENCES medidores(id) ON DELETE RESTRICT,
    suministro_codigo VARCHAR(25) NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    lectura_anterior_kwh NUMERIC(12,4),
    lectura_actual_kwh NUMERIC(12,4) NOT NULL,
    consumo_kwh NUMERIC(12,4) NOT NULL CHECK (consumo_kwh >= 0),
    voltaje NUMERIC(6,2),
    corriente NUMERIC(6,2),
    potencia NUMERIC(8,2),
    energia_kwh_acumulada NUMERIC(12,4),
    estado VARCHAR(15) NOT NULL DEFAULT 'REGISTRADO',
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

CREATE TABLE facturas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero_factura VARCHAR(30) UNIQUE NOT NULL,
    suministro_codigo VARCHAR(25) NOT NULL REFERENCES suministros(codigo) ON DELETE RESTRICT,
    tarifa_codigo VARCHAR(15) NOT NULL REFERENCES tarifas(codigo) ON DELETE RESTRICT,
    periodo_inicio DATE NOT NULL,
    periodo_fin DATE NOT NULL,
    consumo_kwh NUMERIC(12,4) NOT NULL,
    total_a_pagar_bs NUMERIC(10,4) NOT NULL,
    estado VARCHAR(15) NOT NULL DEFAULT 'PENDIENTE',
    fecha_emision TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    fecha_vencimiento DATE,
    usuario_a BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW()),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('America/La_Paz', NOW())
);

-- ------------------------------------------------------------------------------
-- 3. PERMISOS COMPLETOS Y REALTIME (SIN BLOQUEOS RLS)
-- ------------------------------------------------------------------------------
ALTER TABLE roles       DISABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios    DISABLE ROW LEVEL SECURITY;
ALTER TABLE viviendas   DISABLE ROW LEVEL SECURITY;
ALTER TABLE suministros DISABLE ROW LEVEL SECURITY;
ALTER TABLE medidores   DISABLE ROW LEVEL SECURITY;
ALTER TABLE tarifas     DISABLE ROW LEVEL SECURITY;
ALTER TABLE lecturas    DISABLE ROW LEVEL SECURITY;
ALTER TABLE facturas    DISABLE ROW LEVEL SECURITY;

GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- Habilitar Realtime para lecturas y facturas en el dashboard en vivo
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE lecturas, facturas;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 4. DATOS INICIALES BASE
-- ------------------------------------------------------------------------------

-- Roles
INSERT INTO roles (codigo, nombre, descripcion, estado) VALUES
('ADMIN', 'Administrador', 'Control total, gestión de medidores y facturación', 'ACTIVO'),
('CLIENTE', 'Cliente', 'Acceso exclusivo al portal y monitoreo de su suministro', 'ACTIVO');

-- Tarifa Residencial
INSERT INTO tarifas (codigo, nombre, precio_kwh, cargo_fijo_bs, alumbrado_publico_bs, iva_porcentaje, estado)
VALUES ('RES-01', 'Tarifa Residencial Estándar', 0.850000, 15.0000, 5.0000, 13.00, 'ACTIVO');

-- Usuario Administrador
INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
VALUES ('ADMIN', '0000000', 'Administrador', 'Sistema Vatio', '70000000', 'admin@vatio.bo', 'admin', 'admin123', 'ACTIVO');

-- Cliente 1: Juan M. Flores A. (Medidor ESP32 físico ELE-0417-LP / Suministro 7734021)
WITH admin_user AS (SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1),
cli1 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000001', 'Juan M.', 'Flores A.', '71234567', 'juan.flores@vatio.bo', 'juan.flores', 'cliente123', 'ACTIVO')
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
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-0417-LP', '7734021', 'SN-0417', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user);

-- Cliente 2: María T. Quispe R. (Medidor ELE-0982-LP / Suministro 7745188)
WITH admin_user AS (SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1),
cli2 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000002', 'María T.', 'Quispe R.', '72345678', 'maria.quispe@vatio.bo', 'maria.quispe', 'cliente123', 'ACTIVO')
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
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-0982-LP', '7745188', 'SN-0982', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user);

-- Cliente 3: Carlos E. Mamani S. (Medidor ELE-1103-LP / Suministro 7756304)
WITH admin_user AS (SELECT id FROM usuarios WHERE username = 'admin' LIMIT 1),
cli3 AS (
    INSERT INTO usuarios (rol_codigo, ci, nombres, apellidos, telefono, email, username, password_hash, estado)
    VALUES ('CLIENTE', '1000003', 'Carlos E.', 'Mamani S.', '73456789', 'carlos.mamani@vatio.bo', 'carlos.mamani', 'cliente123', 'ACTIVO')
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
    RETURNING codigo
)
INSERT INTO medidores (id, suministro_codigo, nro_serie, marca, modelo, estado, usuario_a)
SELECT 'ELE-1103-LP', '7756304', 'SN-1103', 'VATIO', 'IOT-V1', 'OPERATIVO', (SELECT id FROM admin_user);

-- ------------------------------------------------------------------------------
-- 5. FUNCIONES RPC DE FACTURACIÓN Y TELEMETRÍA
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION generar_facturas_mensuales()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    sumin RECORD;
    v_tarifa RECORD;
    v_lectura_actual RECORD;
    v_lectura_anterior RECORD;
    v_consumo NUMERIC(12,4);
    v_subtotal NUMERIC(10,4);
    v_total NUMERIC(10,4);
    v_periodo_inicio DATE;
    v_periodo_fin DATE;
    v_fecha_venc DATE;
    v_nro_factura VARCHAR(30);
    v_creadas INT := 0;
    v_omitidas INT := 0;
BEGIN
    v_periodo_inicio := (DATE_TRUNC('month', (TIMEZONE('America/La_Paz', NOW()))::DATE) - INTERVAL '1 month')::DATE;
    v_periodo_fin    := (DATE_TRUNC('month', (TIMEZONE('America/La_Paz', NOW()))::DATE) - INTERVAL '1 day')::DATE;
    v_fecha_venc     := (TIMEZONE('America/La_Paz', NOW()))::DATE + INTERVAL '15 days';

    SELECT * INTO v_tarifa FROM tarifas WHERE estado = 'ACTIVO' LIMIT 1;
    IF v_tarifa IS NULL THEN
        RAISE EXCEPTION 'No hay una tarifa activa configurada en la tabla tarifas';
    END IF;

    FOR sumin IN SELECT codigo FROM suministros WHERE estado = 'ACTIVO' LOOP
        IF EXISTS (
            SELECT 1 FROM facturas
            WHERE suministro_codigo = sumin.codigo
              AND periodo_inicio = v_periodo_inicio
              AND periodo_fin = v_periodo_fin
        ) THEN
            v_omitidas := v_omitidas + 1;
            CONTINUE;
        END IF;

        SELECT * INTO v_lectura_actual
        FROM lecturas
        WHERE suministro_codigo = sumin.codigo
        ORDER BY created_at DESC
        LIMIT 1;

        SELECT * INTO v_lectura_anterior
        FROM lecturas
        WHERE suministro_codigo = sumin.codigo
          AND created_at < v_periodo_inicio
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_lectura_actual IS NOT NULL THEN
            IF v_lectura_anterior IS NOT NULL THEN
                v_consumo := GREATEST(0, (COALESCE(v_lectura_actual.energia_kwh_acumulada, 0) - COALESCE(v_lectura_anterior.energia_kwh_acumulada, 0)));
            ELSE
                v_consumo := COALESCE(v_lectura_actual.energia_kwh_acumulada, 0);
            END IF;
        ELSE
            v_consumo := 0;
        END IF;

        v_subtotal := v_consumo * v_tarifa.precio_kwh;
        v_total    := v_subtotal + COALESCE(v_tarifa.cargo_fijo_bs, 15.00) + COALESCE(v_tarifa.alumbrado_publico_bs, 5.00);
        v_nro_factura := 'FAC-' || TO_CHAR(v_periodo_fin, 'YYYYMM') || '-' || sumin.codigo;

        INSERT INTO facturas (
            numero_factura,
            suministro_codigo,
            tarifa_codigo,
            periodo_inicio,
            periodo_fin,
            consumo_kwh,
            total_a_pagar_bs,
            estado,
            fecha_emision,
            fecha_vencimiento
        ) VALUES (
            v_nro_factura,
            sumin.codigo,
            v_tarifa.codigo,
            v_periodo_inicio,
            v_periodo_fin,
            ROUND(v_consumo, 2),
            ROUND(v_total, 2),
            'PENDIENTE',
            TIMEZONE('America/La_Paz', NOW()),
            v_fecha_venc
        )
        ON CONFLICT (numero_factura) DO NOTHING;

        v_creadas := v_creadas + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'success',
        'facturas_creadas', v_creadas,
        'facturas_omitidas_ya_existian', v_omitidas,
        'periodo_inicio', v_periodo_inicio,
        'periodo_fin', v_periodo_fin
    );
END;
$$;

CREATE OR REPLACE FUNCTION simular_ciclo_medidores_especiales()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_medidores VARCHAR[] := ARRAY['ELE-0982-LP', 'ELE-1103-LP'];
    v_suministros VARCHAR[] := ARRAY['7745188', '7756304'];
    v_med_id VARCHAR;
    v_sum_cod VARCHAR;
    v_idx INT;
    v_voltaje NUMERIC(6,2);
    v_corriente NUMERIC(6,2);
    v_potencia NUMERIC(8,2);
    v_consumo_mes NUMERIC(10,2);
    v_total_bs NUMERIC(10,2);
    v_ult_kwh NUMERIC(12,4);
    v_nuevo_kwh NUMERIC(12,4);
    v_nro_factura VARCHAR(30);
    v_facturas_creadas INT := 0;
BEGIN
    FOR v_idx IN 1..2 LOOP
        v_med_id := v_medidores[v_idx];
        v_sum_cod := v_suministros[v_idx];

        v_voltaje := ROUND((219.0 + (random() * 6.5))::numeric, 1);
        v_corriente := ROUND((1.5 + (random() * 4.0))::numeric, 2);
        v_potencia := ROUND((v_voltaje * v_corriente * 0.92)::numeric, 1);

        SELECT COALESCE(energia_kwh_acumulada, 120.0)
        INTO v_ult_kwh
        FROM lecturas
        WHERE medidor_id = v_med_id
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_ult_kwh IS NULL THEN
            v_ult_kwh := 100.0;
        END IF;

        IF v_idx = 1 THEN
            v_consumo_mes := ROUND((85.0 + (random() * 45.0))::numeric, 2);
        ELSE
            v_consumo_mes := ROUND((180.0 + (random() * 70.0))::numeric, 2);
        END IF;

        v_nuevo_kwh := v_ult_kwh + v_consumo_mes;

        INSERT INTO lecturas (
            medidor_id,
            suministro_codigo,
            lectura_anterior_kwh,
            lectura_actual_kwh,
            consumo_kwh,
            voltaje,
            corriente,
            potencia,
            energia_kwh_acumulada,
            estado
        ) VALUES (
            v_med_id,
            v_sum_cod,
            v_ult_kwh,
            v_nuevo_kwh,
            v_consumo_mes,
            v_voltaje,
            v_corriente,
            v_potencia,
            v_nuevo_kwh,
            'REGISTRADO'
        );

        v_total_bs := ROUND(((v_consumo_mes * 0.85) + 15.00 + 5.00)::numeric, 2);
        v_nro_factura := 'FAC-SIM-' || SUBSTRING(v_med_id FROM 5 FOR 4) || '-' || FLOOR(100000 + random() * 900000)::text;

        INSERT INTO facturas (
            numero_factura,
            suministro_codigo,
            tarifa_codigo,
            periodo_inicio,
            periodo_fin,
            consumo_kwh,
            total_a_pagar_bs,
            estado,
            fecha_emision,
            fecha_vencimiento
        ) VALUES (
            v_nro_factura,
            v_sum_cod,
            'RES-01',
            ((TIMEZONE('America/La_Paz', NOW()))::DATE - INTERVAL '30 days')::DATE,
            (TIMEZONE('America/La_Paz', NOW()))::DATE,
            v_consumo_mes,
            v_total_bs,
            'PENDIENTE',
            TIMEZONE('America/La_Paz', NOW()),
            ((TIMEZONE('America/La_Paz', NOW()))::DATE + INTERVAL '15 days')::DATE
        );

        v_facturas_creadas := v_facturas_creadas + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'success',
        'facturas_generadas', v_facturas_creadas
    );
END;
$$;
