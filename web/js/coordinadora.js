/* ═══════════════════════════════════════════════════════════════════════════
   YOSSICO — Motor Compartido de Tarifas Coordinadora (Web Pública + Admin)
   Fuente única de verdad: Zonas L / R / N / Z / O / E × Peso 1..5 kg (COP)
   Regla YOSSICO: Compras >= $300.000 COP → Envío GRATIS (obsequio YOSSICO)
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const ENVIO_GRATIS_DESDE = 300000;

  const ZONAS = {
    L: { codigo: 'L', nombre: 'Local',               color: '#a682b8', textColor: '#ffffff' },
    R: { codigo: 'R', nombre: 'Regional',            color: '#8eb343', textColor: '#ffffff' },
    N: { codigo: 'N', nombre: 'Nacional',            color: '#0058b0', textColor: '#ffffff' },
    Z: { codigo: 'Z', nombre: 'Zonal',               color: '#5dbce6', textColor: '#ffffff' },
    O: { codigo: 'O', nombre: 'Otras',               color: '#aba08e', textColor: '#ffffff' },
    E: { codigo: 'E', nombre: 'Destinos Especiales', color: '#ecc806', textColor: '#111111' }
  };

  // Tarifario oficial Coordinadora (Peso Kg/unidad × Zona) — Valores exactos en COP
  const TARIFAS = {
    1: { L: 7785,  R: 9410,  N: 17190, Z: 21785, O: 25650, E: 40880 },
    2: { L: 10415, R: 12710, N: 21170, Z: 27830, O: 33600, E: 51295 },
    3: { L: 12825, R: 16070, N: 25425, Z: 33600, O: 40880, E: 61430 },
    4: { L: 16070, R: 19095, N: 29510, Z: 40265, O: 49730, E: 71735 },
    5: { L: 18760, R: 22010, N: 32425, Z: 46200, O: 56950, E: 81870 }
  };

  const CIUDADES_MAP = {
    L: ['bogota', 'chia', 'cajica', 'soacha', 'funza', 'mosquera', 'madrid', 'cota', 'la calera', 'calera', 'zipaquira', 'tabio', 'tenjo', 'tocancipa', 'sopo', 'facatativa', 'sibate', 'gachancipa'],
    R: ['tunja', 'duitama', 'sogamoso', 'villavicencio', 'ibague', 'girardot', 'fusagasuga', 'melgar', 'espinal', 'neiva', 'acacias', 'chiquinquira', 'paipa', 'villeta', 'honda', 'flandes', 'ubate'],
    N: ['medellin', 'envigado', 'sabaneta', 'itagui', 'bello', 'rionegro', 'cali', 'palmira', 'jamundi', 'yumbo', 'barranquilla', 'soledad', 'cartagena', 'bucaramanga', 'floridablanca', 'piedecuesta', 'giron', 'pereira', 'dosquebradas', 'manizales', 'armenia', 'cucuta', 'santa marta', 'monteria', 'sincelejo', 'valledupar', 'pasto', 'popayan'],
    Z: ['barrancabermeja', 'tulua', 'buga', 'cartago', 'yopal', 'florencia', 'riohacha', 'apartado', 'turbo', 'ocana', 'magangue', 'lorica', 'pitalito', 'ipiales', 'tumaco', 'quibdo', 'buenaventura', 'aguachica', 'cerete', 'caucasia', 'maicao', 'san gil', 'socorro', 'garzon', 'la dorada', 'puerto berrio', 'arauca'],
    E: ['san andres', 'providencia', 'leticia', 'puerto carreno', 'inirida', 'mitu', 'san jose del guaviare', 'guaviare', 'mocoa', 'puerto asis', 'amazonas', 'vaupes', 'vichada', 'guainia']
  };

  function normalizar(txt) {
    return String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function detectarZona(ciudad) {
    const c = normalizar(ciudad);
    if (!c) return 'L';
    for (const z of ['L', 'E', 'R', 'N', 'Z']) {
      if (CIUDADES_MAP[z].some(k => c.includes(k))) return z;
    }
    return 'O';
  }

  function calcularEnvio(opts) {
    const o = opts || {};
    const ciudad = String(o.ciudad || '').trim();
    const unidades = Math.max(1, parseInt(o.unidades || 1, 10) || 1);
    const subtotal = Math.max(0, Number(o.subtotal || 0) || 0);
    const pesoKg = o.pesoOverride
      ? Math.max(1, Math.min(5, parseInt(o.pesoOverride, 10) || 1))
      : Math.max(1, Math.min(5, Math.ceil(unidades * 0.55)));
    const zona = (o.zonaOverride && ZONAS[o.zonaOverride])
      ? o.zonaOverride
      : detectarZona(ciudad || 'Bogotá');
    const costoReal = (TARIFAS[pesoKg] && TARIFAS[pesoKg][zona]) || TARIFAS[1].N;
    const gratisPorMonto = subtotal >= ENVIO_GRATIS_DESDE;
    const gratisPorCupon = !!o.envioGratisPorCupon;
    const esGratis = gratisPorMonto || gratisPorCupon;
    const costoCliente = esGratis ? 0 : costoReal;
    const faltaParaGratis = Math.max(0, ENVIO_GRATIS_DESDE - subtotal);

    return {
      transportadora: 'Coordinadora',
      ciudad: ciudad || 'Bogotá',
      zona,
      zonaInfo: ZONAS[zona],
      pesoKg,
      unidades,
      costoReal,
      costoCliente,
      esGratis,
      gratisPorMonto,
      gratisPorCupon,
      faltaParaGratis,
      motivoGratis: gratisPorMonto
        ? 'Obsequio YOSSICO (compra ≥ $300.000 COP)'
        : (gratisPorCupon ? 'Código de envío gratis aplicado' : '')
    };
  }

  function serializarTraza(envio) {
    if (!envio) return '';
    return `[COORD|zona=${envio.zona}|peso=${envio.pesoKg}|flete_real=${envio.costoReal}|flete_cobrado=${envio.costoCliente}|gratis=${envio.esGratis ? 1 : 0}]`;
  }

  function parsearTrazaPedido(p) {
    if (!p) return calcularEnvio({ ciudad: 'Bogotá', unidades: 1, subtotal: 0 });
    const unidades = (p.items || []).reduce((s, i) => s + (parseInt(i.qty || 1, 10) || 1), 0) || 1;
    const subtotalItems = (p.items || []).reduce((s, i) => s + (parseFloat(i.price || 0) * (parseInt(i.qty || 1, 10) || 1)), 0);
    const totalNum = parseFloat(p.total || 0) || subtotalItems;

    // 1. Metadata estructurada en items[0].coordinadora_envio (trazabilidad directa desde Checkout Web)
    const metaItem = Array.isArray(p.items) && p.items[0] && p.items[0].coordinadora_envio;
    if (metaItem && metaItem.zona && ZONAS[metaItem.zona]) {
      return {
        transportadora: 'Coordinadora',
        ciudad: p.cliente_ciudad || metaItem.ciudad || 'Bogotá',
        zona: metaItem.zona,
        zonaInfo: ZONAS[metaItem.zona],
        pesoKg: parseInt(metaItem.pesoKg || 1, 10) || 1,
        unidades,
        costoReal: Number(metaItem.costoReal || 0),
        costoCliente: Number(metaItem.costoCliente || 0),
        esGratis: !!metaItem.esGratis,
        trazabilidadWeb: true
      };
    }

    // 2. Traza en nota_interna [COORD|...]
    const nota = String(p.nota_interna || '');
    const m = nota.match(/\[COORD\|zona=([LRNZOE])\|peso=(\d+)\|flete_real=(\d+)\|flete_cobrado=(\d+)\|gratis=([01])\]/);
    if (m) {
      return {
        transportadora: 'Coordinadora',
        ciudad: p.cliente_ciudad || 'Bogotá',
        zona: m[1],
        zonaInfo: ZONAS[m[1]],
        pesoKg: parseInt(m[2], 10),
        unidades,
        costoReal: parseInt(m[3], 10),
        costoCliente: parseInt(m[4], 10),
        esGratis: m[5] === '1',
        trazabilidadWeb: true
      };
    }

    // 3. Fallback calculado automáticamente con el tarifario oficial
    const calc = calcularEnvio({
      ciudad: p.cliente_ciudad || 'Bogotá',
      unidades,
      subtotal: subtotalItems > 0 ? subtotalItems : totalNum
    });
    calc.trazabilidadWeb = false;
    return calc;
  }

  global.YOSSICO_COORDINADORA = {
    ENVIO_GRATIS_DESDE,
    ZONAS,
    TARIFAS,
    CIUDADES_MAP,
    detectarZona,
    calcularEnvio,
    serializarTraza,
    parsearTrazaPedido
  };
})(typeof window !== 'undefined' ? window : globalThis);
