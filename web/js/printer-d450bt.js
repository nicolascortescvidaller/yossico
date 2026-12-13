/* ═══════════════════════════════════════════════════════════════════════════
   YOSSICO — Controlador de Impresora Térmica Omezizy D450BT (203 DPI · B/N)
   Soporta:
     1. Conexión directa USB (WebUSB -> TSPL 203 DPI) en Chrome / Edge
     2. Conexión directa Bluetooth (Web Bluetooth BLE -> TSPL 203 DPI)
     3. Modo Universal del Sistema (Driver Mac/Windows · @page exacto 4x6")
     4. Exportación PNG 203 DPI B/N para App Labelife (iPhone / Android)
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'yossico_printer_d450bt_cfg_v1';
  const DPI = 203;
  const DOTS_PER_MM = 8; // 203 DPI ≈ 8 dots/mm (100mm = 800 dots, 150mm = 1200 dots)

  const BLE_SERVICE_UUIDS = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '0000ae30-0000-1000-8000-00805f9b34fb'
  ];

  const DEFAULT_CFG = {
    modelo: 'Omezizy D450BT (203 DPI)',
    modo: 'sistema',       // 'sistema' | 'directo' | 'imagen'
    anchoMm: 100,          // 4 pulgadas
    altoMm: 150,           // 6 pulgadas
    densidad: 11,          // TSPL DENSITY (1..15)
    velocidad: 4,          // TSPL SPEED (2..5)
    altoContrasteBN: true
  };

  let usbDevice = null;
  let usbEndpointOut = null;
  let bleDevice = null;
  let bleCharWrite = null;
  let statusListeners = [];

  function getConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...DEFAULT_CFG, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_CFG };
  }

  function saveConfig(partial) {
    const next = { ...getConfig(), ...(partial || {}) };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (_) {}
    notifyStatus();
    return next;
  }

  function getConnectionState() {
    if (usbDevice && usbDevice.opened && usbEndpointOut !== null) {
      return { connected: true, type: 'USB', name: usbDevice.productName || 'Omezizy D450BT (USB)' };
    }
    if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected && bleCharWrite) {
      return { connected: true, type: 'Bluetooth', name: bleDevice.name || 'Omezizy D450BT (BT)' };
    }
    return { connected: false, type: null, name: null };
  }

  function onStatusChange(fn) {
    if (typeof fn === 'function') statusListeners.push(fn);
  }

  function notifyStatus() {
    const st = getConnectionState();
    const cfg = getConfig();
    statusListeners.forEach(fn => { try { fn(st, cfg); } catch (_) {} });
  }

  /* ── 1. Conexión directa USB (WebUSB) ──────────────────────────────────── */
  async function conectarUSB() {
    if (!navigator.usb) {
      throw new Error('Tu navegador no soporta WebUSB. Usa Google Chrome o Edge en Mac/Windows, o usa el Modo Sistema.');
    }
    // Primero intentamos filtrar clase Impresora (0x07), si el usuario no la ve permitimos cualquier USB
    let device = null;
    try {
      device = await navigator.usb.requestDevice({ filters: [{ classCode: 7 }] });
    } catch (e) {
      if (e && e.name === 'NotFoundError') {
        throw new Error('No se seleccionó ninguna impresora USB. Conecta la D450BT por cable y enciéndela.');
      }
      throw e;
    }
    await device.open();
    if (device.configuration === null) {
      await device.selectConfiguration(1);
    }
    let foundIface = null;
    let foundEp = null;
    for (const iface of device.configuration.interfaces) {
      for (const alt of iface.alternates) {
        const epOut = alt.endpoints.find(ep => ep.direction === 'out' && ep.type === 'bulk');
        if (epOut) {
          foundIface = iface.interfaceNumber;
          foundEp = epOut.endpointNumber;
          break;
        }
      }
      if (foundEp !== null) break;
    }
    if (foundEp === null) {
      throw new Error('No se encontró el canal de escritura USB de la impresora.');
    }
    try {
      await device.claimInterface(foundIface);
    } catch (err) {
      throw new Error('El sistema operativo tiene ocupada la interfaz USB (eso significa que ya funciona directo en Modo Sistema 4×6"). Para WebUSB directo, cierra otras apps de impresión.');
    }
    usbDevice = device;
    usbEndpointOut = foundEp;
    saveConfig({ modo: 'directo' });
    notifyStatus();
    return getConnectionState();
  }

  /* ── 2. Conexión directa Bluetooth (Web Bluetooth BLE) ─────────────────── */
  async function conectarBluetooth() {
    if (!navigator.bluetooth) {
      throw new Error('Tu navegador no soporta Web Bluetooth (Safari/iPhone lo bloquea). Usa Chrome en Mac/Android o el botón "Descargar PNG" para imprimir con la app Labelife.');
    }
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: BLE_SERVICE_UUIDS
    });
    const server = await device.gatt.connect();
    let writableChar = null;
    for (const svcUuid of BLE_SERVICE_UUIDS) {
      try {
        const svc = await server.getPrimaryService(svcUuid);
        const chars = await svc.getCharacteristics();
        const found = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
        if (found) { writableChar = found; break; }
      } catch (_) {}
    }
    if (!writableChar) {
      // Fallback: listar todos los servicios disponibles
      const allSvcs = await server.getPrimaryServices();
      for (const svc of allSvcs) {
        const chars = await svc.getCharacteristics();
        const found = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
        if (found) { writableChar = found; break; }
      }
    }
    if (!writableChar) {
      throw new Error('Se conectó por Bluetooth pero no se halló el canal de impresión BLE. En Mac/iPhone puedes usar la app Labelife con el botón Descargar PNG.');
    }
    device.addEventListener('gattserverdisconnected', () => {
      bleCharWrite = null;
      notifyStatus();
    });
    bleDevice = device;
    bleCharWrite = writableChar;
    saveConfig({ modo: 'directo' });
    notifyStatus();
    return getConnectionState();
  }

  async function desconectar() {
    try { if (usbDevice && usbDevice.opened) await usbDevice.close(); } catch (_) {}
    try { if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) bleDevice.gatt.disconnect(); } catch (_) {}
    usbDevice = null;
    usbEndpointOut = null;
    bleDevice = null;
    bleCharWrite = null;
    notifyStatus();
  }

  async function sendRawBytes(bytes) {
    const st = getConnectionState();
    if (!st.connected) throw new Error('La impresora D450BT no está conectada en modo directo.');

    if (st.type === 'USB') {
      const CHUNK = 4096;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        await usbDevice.transferOut(usbEndpointOut, bytes.slice(i, i + CHUNK));
      }
      return;
    }
    if (st.type === 'Bluetooth') {
      const CHUNK = 180;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        const slice = bytes.slice(i, i + CHUNK);
        if (bleCharWrite.properties.writeWithoutResponse) {
          await bleCharWrite.writeValueWithoutResponse(slice);
        } else {
          await bleCharWrite.writeValue(slice);
        }
        await new Promise(r => setTimeout(r, 12));
      }
    }
  }

  /* ── 3. Conversión Canvas -> TSPL BITMAP (203 DPI monocromático) ───────── */
  function canvasToTSPL(canvas, anchoMm, altoMm, copias) {
    const cfg = getConfig();
    const wMm = anchoMm || cfg.anchoMm || 100;
    const hMm = altoMm || cfg.altoMm || 150;
    const widthPx = Math.floor(canvas.width / 8) * 8;
    const widthBytes = widthPx / 8;
    const heightPx = canvas.height;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.getImageData(0, 0, widthPx, heightPx).data;

    // En TSPL BITMAP: bit 0 = punto negro térmico, bit 1 = blanco sin quemar
    const bitmap = new Uint8Array(widthBytes * heightPx);
    bitmap.fill(0xFF);
    for (let y = 0; y < heightPx; y++) {
      for (let x = 0; x < widthPx; x++) {
        const idx = (y * widthPx + x) * 4;
        const r = imgData[idx], g = imgData[idx + 1], b = imgData[idx + 2], a = imgData[idx + 3];
        const lum = a < 128 ? 255 : (0.299 * r + 0.587 * g + 0.114 * b);
        if (lum < 165) {
          // Negro -> poner bit en 0
          bitmap[y * widthBytes + (x >> 3)] &= ~(0x80 >> (x & 7));
        }
      }
    }

    const enc = new TextEncoder();
    const header = enc.encode(
      `SIZE ${wMm} mm,${hMm} mm\r\n` +
      `GAP 2 mm,0 mm\r\n` +
      `DIRECTION 1\r\n` +
      `DENSITY ${cfg.densidad || 11}\r\n` +
      `SPEED ${cfg.velocidad || 4}\r\n` +
      `CLS\r\n` +
      `BITMAP 0,0,${widthBytes},${heightPx},0,`
    );
    const footer = enc.encode(`\r\nPRINT ${Math.max(1, parseInt(copias || 1, 10))},1\r\n`);

    const full = new Uint8Array(header.length + bitmap.length + footer.length);
    full.set(header, 0);
    full.set(bitmap, header.length);
    full.set(footer, header.length + bitmap.length);
    return full;
  }

  /* ── 4. Renderizar HTML de etiqueta a Canvas 203 DPI (SVG foreignObject) ─ */
  function htmlToCanvas203DPI(htmlMarkup, anchoMm, altoMm) {
    return new Promise((resolve, reject) => {
      const wPx = Math.round((anchoMm || 100) * DOTS_PER_MM);
      const hPx = Math.round((altoMm || 150) * DOTS_PER_MM);
      // Escala 2x para nitidez y luego encajamos en 800×1200 px
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}">
          <foreignObject width="100%" height="100%">
            <div xmlns="http://www.w3.org/1999/xhtml" style="width:${wPx}px;height:${hPx}px;background:#ffffff;display:flex;align-items:flex-start;justify-content:center;padding:8px;box-sizing:border-box;font-family:'Helvetica Neue',Arial,sans-serif;filter:grayscale(100%) contrast(155%);">
              <div style="transform:scale(${(wPx - 16) / 378});transform-origin:top center;">
                ${htmlMarkup}
              </div>
            </div>
          </foreignObject>
        </svg>`;
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = wPx;
        canvas.height = hPx;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, wPx, hPx);
        ctx.drawImage(img, 0, 0, wPx, hPx);
        URL.revokeObjectURL(url);
        resolve(canvas);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(new Error('No se pudo rasterizar la etiqueta para 203 DPI. Usa el Modo Sistema.'));
      };
      img.src = url;
    });
  }

  /* ── 5. Etiqueta de Calibración / Prueba YOSSICO 4×6" (Canvas nativo) ──── */
  function crearCanvasPruebaYOSSICO(anchoMm = 100, altoMm = 150) {
    const w = anchoMm * DOTS_PER_MM;
    const h = altoMm * DOTS_PER_MM;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Marco exterior calibración
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // Cabecera negra
    ctx.fillStyle = '#000000';
    ctx.fillRect(20, 20, w - 40, 180);
    ctx.fillStyle = '#ffffff';
    ctx.font = '400 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Y O S S I C O', w / 2, 118);
    ctx.font = '600 22px Arial, sans-serif';
    ctx.fillText('PRUEBA DE CALIBRACION · OMEZIZY D450BT', w / 2, 168);

    // Cuerpo
    ctx.fillStyle = '#000000';
    ctx.font = '700 42px Arial, sans-serif';
    ctx.fillText('CONEXION EXITOSA', w / 2, 310);

    ctx.font = '400 28px Arial, sans-serif';
    ctx.fillText(`Formato: ${anchoMm} × ${altoMm} mm (4×6")`, w / 2, 380);
    ctx.fillText('Resolucion: 203 DPI · Termico B/N', w / 2, 425);
    ctx.fillText('Sin tinta · Impresion directa', w / 2, 470);

    // Línea divisoria
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(60, 520); ctx.lineTo(w - 60, 520); ctx.stroke();

    // Bloques de contraste
    ctx.font = '700 24px Arial, sans-serif';
    ctx.fillText('VERIFICACION DE NITIDEZ', w / 2, 580);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(90 + i * 105, 610, 80, 60);
    }

    ctx.fillStyle = '#000000';
    ctx.font = '400 24px monospace';
    ctx.fillText(new Date().toLocaleString('es-CO'), w / 2, h - 120);
    ctx.font = '700 26px Arial, sans-serif';
    ctx.fillText('yossico.com · Bogota, Colombia', w / 2, h - 68);
    return c;
  }

  async function imprimirPrueba() {
    const cfg = getConfig();
    const canvas = crearCanvasPruebaYOSSICO(cfg.anchoMm || 100, cfg.altoMm || 150);
    const st = getConnectionState();
    if (st.connected) {
      const tspl = canvasToTSPL(canvas, cfg.anchoMm, cfg.altoMm, 1);
      await sendRawBytes(tspl);
      return { via: st.type };
    }
    // Si no está conectada por WebUSB/BT, abrir diálogo de impresión 100×150mm exacto
    const dataUrl = canvas.toDataURL('image/png');
    const v = window.open('', '_blank', 'width=560,height=780');
    if (!v) throw new Error('Permite las ventanas emergentes para imprimir la etiqueta de prueba.');
    v.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Prueba Omezizy D450BT</title>
      <style>@page{size:${cfg.anchoMm}mm ${cfg.altoMm}mm;margin:0;}*{margin:0;padding:0;box-sizing:border-box;}body{display:flex;flex-direction:column;align-items:center;background:#e8e6e2;padding:16px;gap:12px;font-family:Arial,sans-serif;}img{width:${cfg.anchoMm}mm;height:${cfg.altoMm}mm;background:#fff;box-shadow:0 10px 28px rgba(0,0,0,0.2);}@media print{body{background:#fff;padding:0;}button{display:none;}img{box-shadow:none;}}</style>
      </head><body>
      <button onclick="window.print()" style="padding:9px 22px;background:#111;color:#fff;border:none;border-radius:99px;font-weight:700;cursor:pointer;">🖨️ IMPRIMIR EN OMEZIZY D450BT</button>
      <img src="${dataUrl}" alt="Prueba D450BT">
      </body></html>`);
    v.document.close();
    return { via: 'Sistema' };
  }

  async function imprimirHTMLDirecto(htmlMarkup, anchoMm, altoMm, copias) {
    const canvas = await htmlToCanvas203DPI(htmlMarkup, anchoMm, altoMm);
    const tspl = canvasToTSPL(canvas, anchoMm, altoMm, copias || 1);
    await sendRawBytes(tspl);
    return true;
  }

  async function descargarPNG(htmlMarkup, nombreArchivo, anchoMm, altoMm) {
    const canvas = await htmlToCanvas203DPI(htmlMarkup, anchoMm, altoMm);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = (nombreArchivo || 'etiqueta-yossico-4x6') + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  global.YOSSICO_PRINTER = {
    getConfig,
    saveConfig,
    getConnectionState,
    onStatusChange,
    conectarUSB,
    conectarBluetooth,
    desconectar,
    imprimirPrueba,
    imprimirHTMLDirecto,
    descargarPNG
  };
})(typeof window !== 'undefined' ? window : globalThis);
