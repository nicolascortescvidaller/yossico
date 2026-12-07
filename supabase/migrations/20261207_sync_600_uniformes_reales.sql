-- ═══════════════════════════════════════════════════════════════════════════
-- YOSSICO — Sincronización Oficial de 600 Uniformes Reales (Drop 01)
-- Sede Norte (381) + Sede Sur (219) = 600 uniformes (12 referencias × 3 tallas)
-- Ejecutar en: Supabase → SQL Editor → New Query → Run
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Poner en 0 cualquier SKU antiguo que no pertenezca a las 12 referencias reales del Drop 01
UPDATE productos
SET stock = 0, updated_at = NOW();

-- 2. Insertar / Actualizar las 36 variantes exactas (25 S / 20 M / 5 L por referencia)
INSERT INTO productos (nombre, color, talla, stock, updated_at)
VALUES
  -- OSLO (3 colores × 50 = 150)
  ('OSLO',   'Negro',          'S', 25, NOW()),
  ('OSLO',   'Negro',          'M', 20, NOW()),
  ('OSLO',   'Negro',          'L',  5, NOW()),
  ('OSLO',   'Azul Marino',    'S', 25, NOW()),
  ('OSLO',   'Azul Marino',    'M', 20, NOW()),
  ('OSLO',   'Azul Marino',    'L',  5, NOW()),
  ('OSLO',   'Vinotinto',      'S', 25, NOW()),
  ('OSLO',   'Vinotinto',      'M', 20, NOW()),
  ('OSLO',   'Vinotinto',      'L',  5, NOW()),

  -- BOGOTÁ (1 color × 50 = 50)
  ('BOGOTÁ', 'Azul Marino',    'S', 25, NOW()),
  ('BOGOTÁ', 'Azul Marino',    'M', 20, NOW()),
  ('BOGOTÁ', 'Azul Marino',    'L',  5, NOW()),

  -- MANTA (3 colores × 50 = 150)
  ('MANTA',  'Vinotinto',      'S', 25, NOW()),
  ('MANTA',  'Vinotinto',      'M', 20, NOW()),
  ('MANTA',  'Vinotinto',      'L',  5, NOW()),
  ('MANTA',  'Azul Marino',    'S', 25, NOW()),
  ('MANTA',  'Azul Marino',    'M', 20, NOW()),
  ('MANTA',  'Azul Marino',    'L',  5, NOW()),
  ('MANTA',  'Negro',          'S', 25, NOW()),
  ('MANTA',  'Negro',          'M', 20, NOW()),
  ('MANTA',  'Negro',          'L',  5, NOW()),

  -- KYOTO (1 color × 50 = 50)
  ('KYOTO',  'Azul Marino',    'S', 25, NOW()),
  ('KYOTO',  'Azul Marino',    'M', 20, NOW()),
  ('KYOTO',  'Azul Marino',    'L',  5, NOW()),

  -- MILAN (1 color × 50 = 50)
  ('MILAN',  'Negro',          'S', 25, NOW()),
  ('MILAN',  'Negro',          'M', 20, NOW()),
  ('MILAN',  'Negro',          'L',  5, NOW()),

  -- LIMA (3 colores × 50 = 150)
  ('LIMA',   'Negro',          'S', 25, NOW()),
  ('LIMA',   'Negro',          'M', 20, NOW()),
  ('LIMA',   'Negro',          'L',  5, NOW()),
  ('LIMA',   'Azul Pacífico',  'S', 25, NOW()),
  ('LIMA',   'Azul Pacífico',  'M', 20, NOW()),
  ('LIMA',   'Azul Pacífico',  'L',  5, NOW()),
  ('LIMA',   'Verde Oliva',    'S', 25, NOW()),
  ('LIMA',   'Verde Oliva',    'M', 20, NOW()),
  ('LIMA',   'Verde Oliva',    'L',  5, NOW())
ON CONFLICT (nombre, color, talla)
DO UPDATE SET
  stock = EXCLUDED.stock,
  updated_at = NOW();

-- 3. Mejorar decrementar_stock para reconocer tanto "OSLO" + color "Azul Marino"
--    como "OSLO (Azul Marino)" que envía el carrito web
CREATE OR REPLACE FUNCTION decrementar_stock(items JSONB)
RETURNS TABLE(nombre TEXT, color TEXT, talla TEXT, nuevo_stock INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item       JSONB;
  qty        INTEGER;
  raw_nom    TEXT;
  clean_nom  TEXT;
  raw_col    TEXT;
  clean_tal  TEXT;
BEGIN
  FOR item IN SELECT * FROM jsonb_array_elements(items)
  LOOP
    qty       := GREATEST(1, COALESCE((item->>'qty')::INTEGER, 1));
    raw_nom   := TRIM(COALESCE(item->>'nombre', ''));
    clean_nom := UPPER(TRIM(split_part(raw_nom, '(', 1)));
    raw_col   := TRIM(COALESCE(NULLIF(item->>'color', ''), substring(raw_nom FROM '\(([^)]+)')));
    clean_tal := UPPER(TRIM(COALESCE(item->>'talla', '')));

    UPDATE productos p
    SET stock = GREATEST(p.stock - qty, 0),
        updated_at = NOW()
    WHERE UPPER(TRIM(p.nombre)) = clean_nom
      AND LOWER(TRIM(p.color)) = LOWER(raw_col)
      AND UPPER(TRIM(p.talla)) = clean_tal;
  END LOOP;

  RETURN QUERY
    SELECT p.nombre, p.color, p.talla, p.stock
    FROM productos p
    WHERE p.stock > 0
    ORDER BY p.nombre, p.color, p.talla;
END;
$$;

GRANT EXECUTE ON FUNCTION decrementar_stock(JSONB) TO anon;

COMMIT;

-- Verificación rápida (debe devolver 36 filas y suma total = 600):
SELECT COUNT(*) AS variantes_activas, SUM(stock) AS total_uniformes
FROM productos
WHERE stock > 0;
