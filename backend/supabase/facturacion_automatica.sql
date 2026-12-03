-- ==============================================================================
-- FACTURACIÓN AUTOMÁTICA MENSUAL - SISTEMA VATIO IoT
-- Ejecutar en: Supabase Dashboard → SQL Editor
-- ==============================================================================

-- 1. FUNCIÓN QUE GENERA FACTURAS AUTOMÁTICAMENTE PARA TODOS LOS SUMINISTROS ACTIVOS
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
    -- Periodo de facturación: el mes completo anterior en hora boliviana
    -- Si corre el 1 de Noviembre, factura del 1 al 31 de Octubre
    v_periodo_inicio := (DATE_TRUNC('month', (TIMEZONE('America/La_Paz', NOW()))::DATE) - INTERVAL '1 month')::DATE;
    v_periodo_fin    := (DATE_TRUNC('month', (TIMEZONE('America/La_Paz', NOW()))::DATE) - INTERVAL '1 day')::DATE;
    v_fecha_venc     := (TIMEZONE('America/La_Paz', NOW()))::DATE + INTERVAL '15 days';

    -- Obtener tarifa residencial activa (RES-01 por defecto)
    SELECT * INTO v_tarifa FROM tarifas WHERE estado = 'ACTIVO' LIMIT 1;
    IF v_tarifa IS NULL THEN
        RAISE EXCEPTION 'No hay una tarifa activa configurada en la tabla tarifas';
    END IF;

    -- Iterar por cada suministro activo
    FOR sumin IN SELECT codigo FROM suministros WHERE estado = 'ACTIVO' LOOP

        -- Verificar si ya existe factura para este suministro en este periodo exacto
        IF EXISTS (
            SELECT 1 FROM facturas 
            WHERE suministro_codigo = sumin.codigo 
              AND periodo_inicio = v_periodo_inicio 
              AND periodo_fin = v_periodo_fin
        ) THEN
            v_omitidas := v_omitidas + 1;
            CONTINUE;
        END IF;

        -- Obtener la última lectura registrada (enviada por ESP32)
        SELECT * INTO v_lectura_actual
        FROM lecturas
        WHERE suministro_codigo = sumin.codigo
        ORDER BY created_at DESC
        LIMIT 1;

        -- Obtener la lectura anterior más cercana al inicio del periodo
        SELECT * INTO v_lectura_anterior
        FROM lecturas
        WHERE suministro_codigo = sumin.codigo
          AND created_at < v_periodo_inicio
        ORDER BY created_at DESC
        LIMIT 1;

        -- Calcular consumo en kWh
        IF v_lectura_actual IS NOT NULL THEN
            IF v_lectura_anterior IS NOT NULL THEN
                v_consumo := GREATEST(0, (COALESCE(v_lectura_actual.energia_kwh_acumulada, 0) - COALESCE(v_lectura_anterior.energia_kwh_acumulada, 0)));
            ELSE
                v_consumo := COALESCE(v_lectura_actual.energia_kwh_acumulada, 0);
            END IF;
        ELSE
            -- Consumo mínimo estimado o 0 si el medidor aún no reportó
            v_consumo := 0;
        END IF;

        -- Calcular total a pagar con cargos fijos
        v_subtotal := v_consumo * v_tarifa.precio_kwh;
        v_total    := v_subtotal + COALESCE(v_tarifa.cargo_fijo_bs, 15.00) + COALESCE(v_tarifa.alumbrado_publico_bs, 5.00);

        -- Generar número único de factura: FAC-YYYYMM-SUMINISTRO
        v_nro_factura := 'FAC-' || TO_CHAR(v_periodo_fin, 'YYYYMM') || '-' || sumin.codigo;

        -- Insertar la factura automática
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

-- 2. PROGRAMAR JOB AUTOMÁTICO CADA PRIMERO DE MES A LAS 00:05 AM (Vía extensión pg_cron en Supabase)
-- Nota: En Supabase Free tier o Pro se activa pg_cron en Database -> Extensions -> pg_cron
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        -- Desprogramar si ya existía para evitar duplicados
        PERFORM cron.unschedule('generar_facturas_primer_dia');
        -- Programar: minuto 5, hora 0, día 1 de cada mes (5 0 1 * *)
        PERFORM cron.schedule(
            'generar_facturas_primer_dia',
            '5 0 1 * *',
            'SELECT generar_facturas_mensuales();'
        );
    END IF;
EXCEPTION WHEN OTHERS THEN
    -- Si pg_cron no está activado aún, la función queda lista para invocarse manualmente o por webhook
    NULL;
END $$;

