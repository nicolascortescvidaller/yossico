/**
 * YOSSICO Rewards — Motor Compartido de Consulta, Registro y Redención
 * Conecta web pública (rewards.html, index.html, perfil.html, checkout.html, gracias.html)
 * con Supabase (config_yossico, rastrear_pedido, guardar_chat_lead) y Panel Admin.
 * Exposes: window.YOSSICO_REWARDS
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://mgzevtcipwfpqgolmpwm.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_1bxubqO9tCMdrCTuWj9CKA_irvrSa19';

  const BONO_POR_SELLO = 46000;
  const META_SELLOS = 5;
  const PRECIO_CORE = 229900;
  const PRECIO_ESSENTIALS = 275900;
  const PRECIO_SIGNATURE = 339900;
  const MIRROR_CLAVE = 'yossico_loyalty_mirror_v1';
  const LOCAL_MIRROR_KEY = 'yossico_loyalty_ledger_v1_mirror';

  function getClient() {
    if (window.YOSSICO_AUTH && typeof window.YOSSICO_AUTH.getSb === 'function') {
      return window.YOSSICO_AUTH.getSb();
    }
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      if (!window.__yossicoRewardsSb) {
        window.__yossicoRewardsSb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      }
      return window.__yossicoRewardsSb;
    }
    return null;
  }

  function cleanDigits(val) {
    const d = String(val || '').replace(/\D/g, '');
    return d.length > 10 ? d.slice(-10) : d;
  }

  function cleanEmail(val) {
    return String(val || '').trim().toLowerCase();
  }

  function esPedidoPagado(estado) {
    const s = String(estado || '').toLowerCase();
    return s.includes('pagad') || s.includes('enviad') || s.includes('entregad') || s.includes('complet') || s.includes('despach');
  }

  function generarCodigoFallback(seed, nombre) {
    const clean = String(nombre || 'YOSS').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'YOSS';
    const tail = String(seed || '').replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase().padStart(4, '7');
    return 'YOSS46K-' + clean + tail;
  }

  function calcularDesglose(sellos, bonoUnit) {
    const bono = Number(bonoUnit) || BONO_POR_SELLO;
    const count = Math.max(0, Number(sellos) || 0);
    const saldo = count * bono;
    return {
      sellos: count,
      bonoPorSello: bono,
      meta: META_SELLOS,
      saldo,
      desbloqueaCoreGratis: saldo >= PRECIO_CORE || count >= META_SELLOS,
      faltanParaCore: Math.max(0, META_SELLOS - count),
      restanteCore: Math.max(0, PRECIO_CORE - saldo),
      restanteEssentials: Math.max(0, PRECIO_ESSENTIALS - saldo),
      restanteSignature: Math.max(0, PRECIO_SIGNATURE - saldo)
    };
  }

  async function leerEspejoRemoto() {
    let remote = {};
    try {
      const sb = getClient();
      if (sb) {
        const { data, error } = await sb.rpc('get_config', { p_clave: MIRROR_CLAVE });
        if (!error && data) {
          remote = typeof data === 'string' ? JSON.parse(data) : data;
        }
      }
    } catch (_) {}

    let local = {};
    try {
      const raw = localStorage.getItem(LOCAL_MIRROR_KEY) || localStorage.getItem('yossico_loyalty_ledger_v1') || '{}';
      local = JSON.parse(raw) || {};
    } catch (_) {}

    return Object.assign({}, local, remote || {});
  }

  function buscarEnEspejo(mirror, queryRaw, extraEmail, extraTel) {
    if (!mirror || typeof mirror !== 'object') return null;
    const candidates = [];
    if (queryRaw) candidates.push(String(queryRaw).trim().toLowerCase());
    if (extraEmail) candidates.push(cleanEmail(extraEmail));
    if (extraTel) candidates.push(cleanDigits(extraTel));

    const qDigits = cleanDigits(queryRaw);
    if (qDigits.length >= 7) candidates.push(qDigits);

    const keys = Object.keys(mirror);
    for (const c of candidates) {
      if (!c) continue;
      if (mirror[c]) return mirror[c];
      const hitKey = keys.find(k => {
        const kl = String(k).toLowerCase();
        if (kl === c) return true;
        if (c.length >= 7 && /^\d+$/.test(c) && kl.replace(/\D/g, '').endsWith(c)) return true;
        return false;
      });
      if (hitKey && mirror[hitKey]) return mirror[hitKey];
    }
    return null;
  }

  /**
   * Consulta en vivo el saldo y sellos de una clienta por WhatsApp, correo o ambos.
   * Revisa 1) Espejo publicado desde Admin en Supabase (incluye pedidos + manuales + redenciones),
   * 2) RPC rastrear_pedido en Supabase (pedidos pagados reales) como respaldo en tiempo real.
   */
  async function consultarSaldo({ query = '', email = '', telefono = '' } = {}) {
    const qClean = String(query || '').trim();
    const em = cleanEmail(email || (qClean.includes('@') ? qClean : ''));
    const digits = cleanDigits(telefono || (!qClean.includes('@') ? qClean : ''));

    // 1. Revisar espejo oficial (Supabase config_yossico + respaldo local)
    const mirror = await leerEspejoRemoto();
    const hit = buscarEnEspejo(mirror, qClean, em, digits);

    let sellos = 0;
    let codigo = '';
    let nombre = '';
    let fuente = 'nuevo';
    let pedidosEncontrados = 0;

    if (hit) {
      sellos = Math.max(0, Number(hit.sellos ?? hit.sellosActivos ?? 0));
      codigo = hit.codigo || '';
      nombre = hit.nombre || '';
      fuente = 'supabase_mirror';
    }

    // 2. Respaldo directo en Supabase pedidos vía RPC rastrear_pedido si hay teléfono (>= 7 dígitos)
    if (digits.length >= 7) {
      try {
        const sb = getClient();
        if (sb) {
          const { data: pedidos, error } = await sb.rpc('rastrear_pedido', { busqueda: digits });
          if (!error && Array.isArray(pedidos) && pedidos.length > 0) {
            pedidosEncontrados = pedidos.length;
            let sellosPagados = 0;
            pedidos.forEach(p => {
              if (!nombre && p.cliente_nombre) nombre = p.cliente_nombre;
              if (esPedidoPagado(p.estado)) {
                const items = Array.isArray(p.items) ? p.items : [];
                const uds = items.reduce((acc, it) => acc + (parseInt(it.qty || it.cantidad || 1, 10) || 1), 0) || 1;
                sellosPagados += uds;
              }
            });
            if (!hit && sellosPagados > 0) {
              sellos = sellosPagados;
              codigo = generarCodigoFallback(digits, nombre || 'YOSS');
              fuente = 'supabase_pedidos';
            }
          }
        }
      } catch (_) {}
    }

    if (!codigo && (digits || em)) {
      codigo = generarCodigoFallback(digits || em, nombre || 'YOSS');
    }

    return Object.assign(calcularDesglose(sellos), {
      encontrado: Boolean(hit || pedidosEncontrados > 0),
      nombre: nombre || '',
      email: em,
      telefono: digits,
      codigo,
      fuente,
      pedidosEncontrados
    });
  }

  /**
   * Valida un código YOSSICO Rewards (YOSS46K-...) directamente contra el espejo en Supabase
   * como respaldo al RPC validar_descuento en Checkout.
   */
  async function validarCodigoRewards(codeRaw) {
    const code = String(codeRaw || '').trim().toUpperCase();
    if (!code.startsWith('YOSS46K-')) return null;
    try {
      const mirror = await leerEspejoRemoto();
      const entry = Object.values(mirror).find(v => v && String(v.codigo || '').toUpperCase() === code);
      if (entry && Number(entry.sellos || 0) > 0) {
        const monto = Number(entry.saldo) || (Number(entry.sellos) * BONO_POR_SELLO);
        return {
          valido: true,
          usado: false,
          tipo: 'monto',
          valor: monto,
          sellos: Number(entry.sellos)
        };
      }
    } catch (_) {}
    return null;
  }

  /**
   * Registra la inscripción / activación de una clienta en YOSSICO Rewards en Supabase
   * usando el RPC SECURITY DEFINER `guardar_chat_lead` (llega de inmediato al Panel Admin).
   */
  async function registrarMiembroRewards({ nombre, email, telefono, origen = 'web_rewards', userId = '' } = {}) {
    const cleanNom = String(nombre || '').trim() || (email ? email.split('@')[0] : 'Clienta YOSSICO');
    const cleanTel = String(telefono || '').trim();
    const cleanEm = cleanEmail(email);
    const contacto = cleanTel || cleanEm;
    if (!contacto) return { ok: false, error: 'Falta contacto' };

    const meta = {
      nombre: cleanNom,
      correo: cleanEm,
      telefono: cleanTel,
      user_id: userId || null,
      origen,
      fecha_utc: new Date().toISOString()
    };

    try {
      const sb = getClient();
      if (sb) {
        const { data, error } = await sb.rpc('guardar_chat_lead', {
          p_nombre: cleanNom,
          p_contacto: contacto,
          p_origen: 'REWARDS|' + JSON.stringify(meta)
        });
        if (!error) return { ok: true, data };
      }
    } catch (_) {}
    return { ok: false };
  }

  function enmascararCodigo(code) {
    const c = String(code || 'YOSS46K-XXXX');
    const parts = c.split('-');
    if (parts.length === 2) return parts[0] + '-••••••';
    return c.slice(0, 5) + '••••';
  }

  function buildRegistroUrl({ next = 'rewards.html', nombre = '', email = '', tel = '' } = {}) {
    const params = new URLSearchParams();
    if (next) params.set('next', next);
    if (nombre) params.set('nombre', nombre);
    if (email) params.set('email', email);
    if (tel) params.set('tel', tel);
    return 'registro.html?' + params.toString();
  }

  function buildLoginUrl({ next = 'rewards.html', email = '' } = {}) {
    const params = new URLSearchParams();
    if (next) params.set('next', next);
    if (email) params.set('email', email);
    return 'login.html?' + params.toString();
  }

  window.YOSSICO_REWARDS = {
    BONO_POR_SELLO,
    META_SELLOS,
    PRECIO_CORE,
    PRECIO_ESSENTIALS,
    PRECIO_SIGNATURE,
    cleanDigits,
    cleanEmail,
    calcularDesglose,
    consultarSaldo,
    validarCodigoRewards,
    registrarMiembroRewards,
    enmascararCodigo,
    buildRegistroUrl,
    buildLoginUrl
  };
})();
