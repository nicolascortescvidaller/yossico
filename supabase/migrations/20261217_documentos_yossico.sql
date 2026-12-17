-- ══════════════════════════════════════════════════════════════════════════
-- YOSSICO — Migración de Documentos Legales: Autorizaciones de Uso de Imagen
-- Cumplimiento: Constitución Art. 15-16, Ley 23/1982, Ley 1581/2012, Ley 527/1999
-- ══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.autorizaciones_imagen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_acta text NOT NULL UNIQUE,
  modelo_nombre text NOT NULL,
  tipo_documento text NOT NULL DEFAULT 'C.C.',
  numero_documento text NOT NULL,
  fecha_nacimiento date,
  es_menor boolean NOT NULL DEFAULT false,
  representante_nombre text,
  representante_documento text,
  correo text NOT NULL,
  telefono text NOT NULL,
  ciudad text DEFAULT 'Bogotá D.C.',
  instagram text,
  campana text DEFAULT 'Sesión Editorial YOSSICO',
  alcance_nivel text NOT NULL DEFAULT 'estandar', -- 'minimo' | 'estandar' | 'maximo'
  plazo text NOT NULL DEFAULT 'indefinido',       -- '1_ano' | '2_anos' | '5_anos' | 'indefinido'
  contraprestacion_tipo text NOT NULL DEFAULT 'remunerada', -- 'remunerada' | 'canje' | 'gratuita'
  contraprestacion_detalle text,
  firma_data_url text NOT NULL,
  hash_integridad text NOT NULL,
  version_documento text NOT NULL DEFAULT '1.0',
  acepto_uso_imagen boolean NOT NULL DEFAULT false,
  acepto_datos boolean NOT NULL DEFAULT false,
  acepto_equivalencia boolean NOT NULL DEFAULT false,
  meta_legal jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado text NOT NULL DEFAULT 'firmado',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_autorizaciones_imagen_created
  ON public.autorizaciones_imagen (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_autorizaciones_imagen_documento
  ON public.autorizaciones_imagen (numero_documento);

ALTER TABLE public.autorizaciones_imagen ENABLE ROW LEVEL SECURITY;

-- Bloquear acceso directo a anon/authenticated (todo pasa por RPCs SECURITY DEFINER)
REVOKE ALL ON public.autorizaciones_imagen FROM PUBLIC;
REVOKE ALL ON public.autorizaciones_imagen FROM anon, authenticated;

-- 1. RPC Público: Guardar autorización firmada por la modelo
CREATE OR REPLACE FUNCTION public.guardar_autorizacion_imagen(
  p_codigo_acta text,
  p_modelo_nombre text,
  p_tipo_documento text,
  p_numero_documento text,
  p_fecha_nacimiento date DEFAULT NULL,
  p_es_menor boolean DEFAULT false,
  p_representante_nombre text DEFAULT NULL,
  p_representante_documento text DEFAULT NULL,
  p_correo text DEFAULT '',
  p_telefono text DEFAULT '',
  p_ciudad text DEFAULT 'Bogotá D.C.',
  p_instagram text DEFAULT NULL,
  p_campana text DEFAULT 'Sesión Editorial YOSSICO',
  p_alcance_nivel text DEFAULT 'estandar',
  p_plazo text DEFAULT 'indefinido',
  p_contraprestacion_tipo text DEFAULT 'remunerada',
  p_contraprestacion_detalle text DEFAULT NULL,
  p_firma_data_url text DEFAULT '',
  p_hash_integridad text DEFAULT '',
  p_acepto_uso_imagen boolean DEFAULT false,
  p_acepto_datos boolean DEFAULT false,
  p_acepto_equivalencia boolean DEFAULT false,
  p_meta_legal jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF coalesce(trim(p_modelo_nombre), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'El nombre completo es requerido.');
  END IF;
  IF coalesce(trim(p_numero_documento), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'El número de documento es requerido.');
  END IF;
  IF coalesce(trim(p_firma_data_url), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'La firma digital es obligatoria.');
  END IF;
  IF NOT (p_acepto_uso_imagen AND p_acepto_datos AND p_acepto_equivalencia) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Debes aceptar todas las autorizaciones obligatorias.');
  END IF;

  INSERT INTO public.autorizaciones_imagen (
    codigo_acta, modelo_nombre, tipo_documento, numero_documento,
    fecha_nacimiento, es_menor, representante_nombre, representante_documento,
    correo, telefono, ciudad, instagram, campana,
    alcance_nivel, plazo, contraprestacion_tipo, contraprestacion_detalle,
    firma_data_url, hash_integridad,
    acepto_uso_imagen, acepto_datos, acepto_equivalencia, meta_legal
  )
  VALUES (
    trim(p_codigo_acta), trim(p_modelo_nombre), coalesce(nullif(trim(p_tipo_documento), ''), 'C.C.'), trim(p_numero_documento),
    p_fecha_nacimiento, coalesce(p_es_menor, false), nullif(trim(p_representante_nombre), ''), nullif(trim(p_representante_documento), ''),
    trim(p_correo), trim(p_telefono), coalesce(nullif(trim(p_ciudad), ''), 'Bogotá D.C.'), nullif(trim(p_instagram), ''),
    coalesce(nullif(trim(p_campana), ''), 'Sesión Editorial YOSSICO'),
    coalesce(nullif(trim(p_alcance_nivel), ''), 'estandar'),
    coalesce(nullif(trim(p_plazo), ''), 'indefinido'),
    coalesce(nullif(trim(p_contraprestacion_tipo), ''), 'remunerada'),
    nullif(trim(p_contraprestacion_detalle), ''),
    p_firma_data_url, trim(p_hash_integridad),
    p_acepto_uso_imagen, p_acepto_datos, p_acepto_equivalencia,
    coalesce(p_meta_legal, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'codigo_acta', trim(p_codigo_acta));
END;
$$;

GRANT EXECUTE ON FUNCTION public.guardar_autorizacion_imagen(
  text, text, text, text, date, boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, boolean, boolean, jsonb
) TO anon, authenticated;

-- 2. RPC Admin: Listar todas las autorizaciones de imagen firmadas
CREATE OR REPLACE FUNCTION public.admin_get_autorizaciones_imagen(pin text)
RETURNS SETOF public.autorizaciones_imagen
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.admin_verificar_pin(pin) THEN
    RAISE EXCEPTION 'Acceso denegado';
  END IF;
  RETURN QUERY
  SELECT * FROM public.autorizaciones_imagen
  ORDER BY created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_autorizaciones_imagen(text) TO anon, authenticated;

-- 3. RPC Admin: Eliminar autorización (por ejemplo pruebas)
CREATE OR REPLACE FUNCTION public.admin_eliminar_autorizacion_imagen(p_id uuid, pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.admin_verificar_pin(pin) THEN
    RAISE EXCEPTION 'Acceso denegado';
  END IF;
  DELETE FROM public.autorizaciones_imagen WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_eliminar_autorizacion_imagen(uuid, text) TO anon, authenticated;
