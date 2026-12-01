/**
 * YOSSICO — Authentication Module
 * Requires: @supabase/supabase-js@2 loaded via CDN before this script
 * Exposes: window.YOSSICO_AUTH
 */
(function () {
    'use strict';

    const SUPABASE_URL = 'https://mgzevtcipwfpqgolmpwm.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_1bxubqO9tCMdrCTuWj9CKA_irvrSa19';

    /* ── Supabase Client ─────────────────────────────────────── */
    let _sb = null;
    function getSb() {
        if (!_sb) {
            _sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
                auth: { persistSession: true, storageKey: 'yossico-auth' }
            });
        }
        return _sb;
    }

    /* ── Auth API ────────────────────────────────────────────── */
    async function getUser() {
        const { data: { user } } = await getSb().auth.getUser();
        return user;
    }

    async function signIn(email, password) {
        return getSb().auth.signInWithPassword({ email, password });
    }

    // perfil: { nombre, apellido, full_name } se guarda en los datos de la cuenta (user_metadata)
    async function signUp(email, password, captchaToken, perfil = {}) {
        return getSb().auth.signUp({ 
            email, 
            password,
            options: {
                captchaToken: captchaToken,
                data: perfil
            }
        });
    }

    async function signOut() {
        await getSb().auth.signOut();
        window.location.href = 'login.html';
    }

    async function resetPassword(email) {
        return getSb().auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/login.html`
        });
    }

    /* ── Profile API ─────────────────────────────────────────── */
    async function getProfile(userId) {
        return getSb()
            .from('user_profiles')
            .select('*')
            .eq('user_id', userId)
            .maybeSingle();
    }

    async function upsertProfile(userId, data) {
        return getSb()
            .from('user_profiles')
            .upsert({ user_id: userId, updated_at: new Date().toISOString(), ...data })
            .eq('user_id', userId);
    }

    async function getDiscounts(email) {
        return getSb()
            .from('subscribers')
            .select('discount_code, used, created_at')
            .eq('email', email.toLowerCase())
            .order('created_at', { ascending: false });
    }

    /* ── Nav Injection ───────────────────────────────────────── */
    function injectUserNav() {
        const navEl = document.querySelector('.nav');
        if (!navEl) return;

        // Inject directly into .nav (not inside .nav__links which is hidden on mobile)
        // Position it just before the hamburger button if it exists, otherwise append
        const wrapper = document.createElement('div');
        wrapper.className = 'nav__user';
        wrapper.id = 'nav-user-item';
        wrapper.innerHTML = `
      <button class="nav__user-btn" id="nav-user-btn" aria-label="Mi cuenta" aria-expanded="false">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 22v-2.5a4.5 4.5 0 0 0-4.5-4.5h-7A4.5 4.5 0 0 0 4 19.5V22"/>
          <circle cx="12" cy="6.5" r="4.5"/>
        </svg>
      </button>
      <div class="nav__user-dropdown" id="nav-user-dropdown" aria-hidden="true">
        <div id="nav-user-menu"></div>
      </div>
    `;

        const hamburger = navEl.querySelector('.nav__hamburger');
        const mobileUserSlot = navEl.querySelector('.nav__mobile-user');

        if (mobileUserSlot) {
            mobileUserSlot.remove();
        }

        // Insert into .nav__actions
        const actionsEl = navEl.querySelector('.nav__actions');
        if (actionsEl) {
            actionsEl.appendChild(wrapper);
        } else {
            if (hamburger) {
                navEl.insertBefore(wrapper, hamburger);
            } else {
                navEl.appendChild(wrapper);
            }
        }

        const btn = document.getElementById('nav-user-btn');
        const dropdown = document.getElementById('nav-user-dropdown');

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = dropdown.classList.toggle('open');
            btn.setAttribute('aria-expanded', String(open));
            dropdown.setAttribute('aria-hidden', String(!open));
        });

        document.addEventListener('click', () => {
            dropdown.classList.remove('open');
            btn.setAttribute('aria-expanded', 'false');
            dropdown.setAttribute('aria-hidden', 'true');
        });
    }

    function updateNavState(user) {
        const menu = document.getElementById('nav-user-menu');
        if (!menu) return;

        if (user) {
            const emailShort = user.email.length > 22
                ? user.email.slice(0, 20) + '…'
                : user.email;
            menu.innerHTML = `
        <div class="nav__user-email">${emailShort}</div>
        <a href="perfil.html" class="nav__user-link">Mi Perfil</a>
        <a href="perfil.html#rewards" class="nav__user-link">YOSSICO Rewards</a>
        <button class="nav__user-link nav__user-logout" id="nav-logout-btn">Cerrar sesión</button>
      `;
            document.getElementById('nav-logout-btn')
                ?.addEventListener('click', signOut);
        } else {
            menu.innerHTML = `
        <a href="login.html"    class="nav__user-link">Iniciar sesión</a>
        <a href="registro.html" class="nav__user-link nav__user-link--cta">Registrarse</a>
      `;
        }
    }

    function getSafeNextUrl(fallback = 'perfil.html') {
        try {
            const next = new URLSearchParams(window.location.search).get('next');
            if (next && /^[a-zA-Z0-9_\-./#?=&]+$/.test(next) && !next.startsWith('//') && !next.toLowerCase().startsWith('http')) {
                return next;
            }
        } catch (_) {}
        return fallback;
    }

    /* ── Page Guards ─────────────────────────────────────────── */
    /** Redirect to login.html if not authenticated */
    async function requireAuth() {
        const user = await getUser();
        if (!user) { window.location.replace('login.html'); return null; }
        return user;
    }

    /** Redirect to next or perfil.html if already authenticated */
    async function requireGuest() {
        const user = await getUser();
        if (user) { window.location.replace(getSafeNextUrl('perfil.html')); }
    }

    /* ── Init ────────────────────────────────────────────────── */
    document.addEventListener('DOMContentLoaded', async () => {

        // ── Email confirmation / password-reset callback ───────
        // Supabase redirects here with #access_token=...&type=signup (or recovery)
        // The JS client processes the token automatically at init time,
        // so we just need to wait one tick and read the session.
        const hash = window.location.hash;
        if (hash.includes('access_token')) {
            const isRecovery = hash.includes('type=recovery');
            // Small delay to let the client finish storing the session
            await new Promise(r => setTimeout(r, 400));
            const user = await getUser();
            // Clean the ugly hash from the URL bar
            history.replaceState(null, '', window.location.pathname);
            if (isRecovery) {
                // Password reset: land on login so they can set a new password
                window.location.href = 'login.html';
            } else if (user) {
                // Email confirmed & logged in → go straight to profile
                window.location.href = 'perfil.html';
            } else {
                // Something went wrong — let them log in manually
                window.location.href = 'login.html';
            }
            return; // Stop here, no need to inject nav
        }

        injectUserNav();
        const user = await getUser();
        updateNavState(user);
    });


    /* ── Public API ──────────────────────────────────────────── */
    window.YOSSICO_AUTH = {
        getSb,
        getUser,
        signIn,
        signUp,
        signOut,
        resetPassword,
        getProfile,
        upsertProfile,
        getDiscounts,
        updateNavState,
        getSafeNextUrl,
        requireAuth,
        requireGuest,
    };
})();
