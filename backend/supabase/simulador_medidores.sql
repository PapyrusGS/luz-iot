-- ==============================================================================
-- SIMULADOR DE MEDIDORES ESPECIALES EN BASE DE DATOS (ELE-0982-LP y ELE-1103-LP)
-- Ejecutar en: Supabase Dashboard → SQL Editor
-- ==============================================================================

-- 1. FUNCIÓN QUE SIMULA LECTURAS Y GENERA FACTURA MENSUAL CADA VEZ QUE SE LLAMA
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

        -- Generar valores eléctricos plausibles
        v_voltaje := ROUND((219.0 + (random() * 6.5))::numeric, 1);
        v_corriente := ROUND((1.5 + (random() * 4.0))::numeric, 2);
        v_potencia := ROUND((v_voltaje * v_corriente * 0.92)::numeric, 1);

        -- Obtener último kWh acumulado
        SELECT COALESCE(energia_kwh_acumulada, 120.0)
        INTO v_ult_kwh
        FROM lecturas
        WHERE medidor_id = v_med_id
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_ult_kwh IS NULL THEN
            v_ult_kwh := 100.0;
        END IF;

        -- Consumo del mes simulado
        IF v_idx = 1 THEN
            v_consumo_mes := ROUND((85.0 + (random() * 45.0))::numeric, 2);
        ELSE
            v_consumo_mes := ROUND((180.0 + (random() * 70.0))::numeric, 2);
        END IF;

        v_nuevo_kwh := v_ult_kwh + v_consumo_mes;

        -- 1. Insertar Lectura en DB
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

        -- 2. Calcular Factura
        -- Tarifa Bs. 0.85/kWh + 15 fijo + 5 alumbrado
        v_total_bs := ROUND(((v_consumo_mes * 0.85) + 15.00 + 5.00)::numeric, 2);
        v_nro_factura := 'FAC-SIM-' || SUBSTRING(v_med_id FROM 5 FOR 4) || '-' || FLOOR(100000 + random() * 900000)::text;

        -- 3. Insertar Factura correspondiente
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
        'facturas_generadas', v_facturas_creadas,
        'mensaje', 'Simulación de 1 mes ejecutada con éxito para ELE-0982-LP y ELE-1103-LP'
    );
END;
$$;

-- 2. PROGRAMAR EJECUCIÓN CADA 3 MINUTOS VÍA pg_cron EN SUPABASE (OPCIONAL EN BACKEND)
-- Expresión Cron: '*/3 * * * *' (cada 3 minutos)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('simular_cada_3_min');
        PERFORM cron.schedule(
            'simular_cada_3_min',
            '*/3 * * * *',
            'SELECT simular_ciclo_medidores_especiales();'
        );
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

