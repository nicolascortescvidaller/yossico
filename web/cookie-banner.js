/**
 * YOSSICO — Cookie Consent Banner
 * Cumplimiento de transparencia y consentimiento informado (SIC / Habeas Data)
 */
(function() {
  'use strict';

  var STORAGE_KEY = 'yossico_cookie_consent';

  // Si el usuario ya tomó una decisión, no mostrar el banner
  try {
    if (localStorage.getItem(STORAGE_KEY)) {
      return;
    }
  } catch(e) {
    return;
  }

  function renderBanner() {
    if (document.getElementById('yossico-cookie-banner')) return;

    var banner = document.createElement('div');
    banner.id = 'yossico-cookie-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Aviso de Cookies y Privacidad');
    
    var isMobile = window.innerWidth <= 600;

    // CSS inline para no depender de archivos externos
    banner.style.cssText = [
      'position: fixed',
      isMobile ? 'bottom: 0' : 'bottom: 16px',
      isMobile ? 'left: 0' : 'left: 16px',
      isMobile ? 'right: 0' : 'right: 16px',
      isMobile ? 'max-width: 100%' : 'max-width: 600px',
      'margin: 0 auto',
      'background: rgba(17,17,17,0.96)',
      'backdrop-filter: blur(10px)',
      '-webkit-backdrop-filter: blur(10px)',
      'color: #FFFFFF',
      isMobile ? 'padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px))' : 'padding: 16px 20px',
      isMobile ? 'border-radius: 0' : 'border-radius: 4px',
      'box-shadow: 0 -6px 24px rgba(0,0,0,0.28)',
      'z-index: 99998',
      'display: flex',
      'flex-direction: column',
      isMobile ? 'gap: 8px' : 'gap: 12px',
      'font-family: Montserrat, -apple-system, sans-serif',
      isMobile ? 'font-size: 10px' : 'font-size: 11px',
      isMobile ? 'line-height: 1.45' : 'line-height: 1.6',
      'letter-spacing: 0.25px',
      isMobile ? 'border-top: 1px solid rgba(255,255,255,0.16)' : 'border: 1px solid rgba(255,255,255,0.15)',
      'animation: yosSlideUp 0.3s ease-out'
    ].join(';');

    var content = isMobile ? [
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">',
      '  <p style="margin:0;color:#e5e5e5;font-size:10px;line-height:1.4;">Usamos cookies para tu carrito, pago seguro y analítica. <a href="cookies.html" style="color:#FFFFFF;text-decoration:underline;">Cookies</a> · <a href="privacidad.html" style="color:#FFFFFF;text-decoration:underline;">Privacidad</a></p>',
      '</div>',
      '<div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;">',
      '  <button id="yos-cookie-essential" style="background:transparent;border:1px solid rgba(255,255,255,0.35);color:#fff;padding:6px 12px;font-family:inherit;font-size:9.5px;letter-spacing:0.8px;text-transform:uppercase;cursor:pointer;border-radius:999px;min-height:32px;">Solo esenciales</button>',
      '  <button id="yos-cookie-all" style="background:#fff;border:1px solid #fff;color:#000;padding:6px 14px;font-family:inherit;font-size:9.5px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;cursor:pointer;border-radius:999px;min-height:32px;">Aceptar todas</button>',
      '</div>'
    ].join('') : [
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">',
      '  <div>',
      '    <span style="font-size:8px;letter-spacing:2px;text-transform:uppercase;color:#888;display:block;margin-bottom:4px;">Privacidad y Transparencia · SIC</span>',
      '    <p style="margin:0;color:#ddd;">Utilizamos cookies técnicas necesarias para tu carrito y pago seguro, y cookies de analítica para mejorar nuestra tienda. Puedes consultar nuestra <a href="cookies.html" style="color:#FFFFFF;text-decoration:underline;">Política de Cookies</a> y <a href="privacidad.html" style="color:#FFFFFF;text-decoration:underline;">Política de Privacidad</a>.</p>',
      '  </div>',
      '</div>',
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px;">',
      '  <button id="yos-cookie-essential" style="background:transparent;border:1px solid rgba(255,255,255,0.3);color:#fff;padding:6px 14px;font-family:inherit;font-size:10px;letter-spacing:1px;text-transform:uppercase;cursor:pointer;border-radius:999px;">Solo esenciales</button>',
      '  <button id="yos-cookie-all" style="background:#fff;border:1px solid #fff;color:#000;padding:6px 16px;font-family:inherit;font-size:10px;font-weight:600;letter-spacing:1px;text-transform:uppercase;cursor:pointer;border-radius:999px;font-weight:600;">Aceptar todas</button>',
      '</div>'
    ].join('');

    banner.innerHTML = content;
    document.body.appendChild(banner);
    document.body.classList.add('yos-cookie-open');

    // Event handlers
    var btnAll = document.getElementById('yos-cookie-all');
    var btnEssential = document.getElementById('yos-cookie-essential');

    function closeBanner(choice) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          choice: choice,
          timestamp: new Date().toISOString(),
          version: '1.0'
        }));
      } catch(e) {}
      document.body.classList.remove('yos-cookie-open');
      if (banner && banner.parentNode) {
        banner.style.opacity = '0';
        banner.style.transform = 'translateY(10px)';
        banner.style.transition = 'opacity 0.25s, transform 0.25s';
        setTimeout(function() {
          banner.parentNode.removeChild(banner);
        }, 250);
      }
    }

    if (btnAll) btnAll.addEventListener('click', function() { closeBanner('all'); });
    if (btnEssential) btnEssential.addEventListener('click', function() { closeBanner('essential'); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderBanner);
  } else {
    renderBanner();
  }
})();
