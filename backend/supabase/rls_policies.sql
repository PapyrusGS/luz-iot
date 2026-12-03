-- ==============================================================================
-- POLÍTICAS RLS Y PERMISOS PARA SISTEMA VATIO IoT
-- Ejecutar en: Supabase Dashboard → SQL Editor → New Query → Run
-- ==============================================================================

-- 1. Habilitar permisos completos de lectura y escritura para el rol anon en el panel web
DROP POLICY IF EXISTS "anon_all_usuarios" ON usuarios;
CREATE POLICY "anon_all_usuarios" ON usuarios FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_viviendas" ON viviendas;
CREATE POLICY "anon_all_viviendas" ON viviendas FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_suministros" ON suministros;
CREATE POLICY "anon_all_suministros" ON suministros FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_medidores" ON medidores;
CREATE POLICY "anon_all_medidores" ON medidores FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_lecturas" ON lecturas;
CREATE POLICY "anon_all_lecturas" ON lecturas FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_facturas" ON facturas;
CREATE POLICY "anon_all_facturas" ON facturas FOR ALL TO anon USING (true) WITH CHECK (true);

-- Alternativamente, si prefieres simplificar por completo sin restricciones RLS en desarrollo:
-- ALTER TABLE usuarios DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE viviendas DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE suministros DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE medidores DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE lecturas DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE facturas DISABLE ROW LEVEL SECURITY;
