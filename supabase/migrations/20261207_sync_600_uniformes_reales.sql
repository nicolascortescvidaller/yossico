-- ═══════════════════════════════════════════════════════════════════════════
-- YOSSICO — Sincronización Oficial de 600 Uniformes Reales (Drop 01)
-- Sede Norte (381) + Sede Sur (219) = 600 uniformes (12 referencias × 3 tallas)
-- Incluye columna NOT NULL `linea` y es compatible sin constraint UNIQUE
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Poner en 0 cualquier SKU antiguo que no pertenezca a las 12 referencias reales del Drop 01
UPDATE productos
SET stock = 0, updated_at = NOW();

-- 2. Sincronizar las 36 variantes exactas (UPDATE si existe, INSERT con `linea` si no existe)
WITH reales(nombre, linea, color, talla, stock) AS (
  VALUES
    -- OSLO (Essentials · 3 colores × 50 = 150)
    ('OSLO',   'Essentials', 'Negro',          'S', 25),
    ('OSLO',   'Essentials', 'Negro',          'M', 20),
    ('OSLO',   'Essentials', 'Negro',          'L',  5),
    ('OSLO',   'Essentials', 'Azul Marino',    'S', 25),
    ('OSLO',   'Essentials', 'Azul Marino',    'M', 20),
    ('OSLO',   'Essentials', 'Azul Marino',    'L',  5),
    ('OSLO',   'Essentials', 'Vinotinto',      'S', 25),
    ('OSLO',   'Essentials', 'Vinotinto',      'M', 20),
    ('OSLO',   'Essentials', 'Vinotinto',      'L',  5),

    -- BOGOTÁ (Core · 1 color × 50 = 50)
    ('BOGOTÁ', 'Core',       'Azul Marino',    'S', 25),
    ('BOGOTÁ', 'Core',       'Azul Marino',    'M', 20),
    ('BOGOTÁ', 'Core',       'Azul Marino',    'L',  5),

    -- MANTA (Core · 3 colores × 50 = 150)
    ('MANTA',  'Core',       'Vinotinto',      'S', 25),
    ('MANTA',  'Core',       'Vinotinto',      'M', 20),
    ('MANTA',  'Core',       'Vinotinto',      'L',  5),
    ('MANTA',  'Core',       'Azul Marino',    'S', 25),
    ('MANTA',  'Core',       'Azul Marino',    'M', 20),
    ('MANTA',  'Core',       'Azul Marino',    'L',  5),
    ('MANTA',  'Core',       'Negro',          'S', 25),
    ('MANTA',  'Core',       'Negro',          'M', 20),
    ('MANTA',  'Core',       'Negro',          'L',  5),

    -- KYOTO (Signature · 1 color × 50 = 50)
    ('KYOTO',  'Signature',  'Azul Marino',    'S', 25),
    ('KYOTO',  'Signature',  'Azul Marino',    'M', 20),
    ('KYOTO',  'Signature',  'Azul Marino',    'L',  5),

    -- MILAN (Signature · 1 color × 50 = 50)
    ('MILAN',  'Signature',  'Negro',          'S', 25),
    ('MILAN',  'Signature',  'Negro',          'M', 20),
    ('MILAN',  'Signature',  'Negro',          'L',  5),

    -- LIMA (Essentials · 3 colores × 50 = 150)
    ('LIMA',   'Essentials', 'Negro',          'S', 25),
    ('LIMA',   'Essentials', 'Negro',          'M', 20),
    ('LIMA',   'Essentials', 'Negro',          'L',  5),
    ('LIMA',   'Essentials', 'Azul Pacífico',  'S', 25),
    ('LIMA',   'Essentials', 'Azul Pacífico',  'M', 20),
    ('LIMA',   'Essentials', 'Azul Pacífico',  'L',  5),
    ('LIMA',   'Essentials', 'Verde Oliva',    'S', 25),
    ('LIMA',   'Essentials', 'Verde Oliva',    'M', 20),
    ('LIMA',   'Essentials', 'Verde Oliva',    'L',  5)
),
actualizados AS (
  UPDATE productos p
  SET stock = r.stock,
      linea = r.linea,
      updated_at = NOW()
  FROM reales r
  WHERE UPPER(TRIM(p.nombre)) = UPPER(r.nombre)
    AND LOWER(TRIM(p.color))  = LOWER(r.color)
    AND UPPER(TRIM(p.talla))  = UPPER(r.talla)
  RETURNING UPPER(TRIM(p.nombre)) AS nombre, LOWER(TRIM(p.color)) AS color, UPPER(TRIM(p.talla)) AS talla
)
INSERT INTO productos (nombre, linea, color, talla, stock, updated_at)
SELECT r.nombre, r.linea, r.color, r.talla, r.stock, NOW()
FROM reales r
WHERE NOT EXISTS (
  SELECT 1 FROM actualizados a
  WHERE a.nombre = UPPER(r.nombre)
    AND a.color  = LOWER(r.color)
    AND a.talla  = UPPER(r.talla)
);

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
