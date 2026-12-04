(() => {
    const measurementEnabled = Object.hasOwn(document.currentScript.dataset, 'measure');
    const storageKey = 'cookie_consent_v2';
    const measurementId = 'G-YB0XWB4P99';
    const disableKey = 'ga-disable-' + measurementId;
    const preferenceHash = '#preferencias-de-cookies';
    let analyticsScript;
    let banner;
    let returnFocus;
    let localChoice = null;
    window[disableKey] = true;

    function readChoice() {
        try {
            return localStorage.getItem(storageKey) ?? localChoice;
        } catch {
            return localChoice;
        }
    }

    function withoutQuery(url) {
        if (!url) return '';
        const clean = new URL(url);
        return clean.origin + clean.pathname;
    }

    function startMeasurement() {
        if (!measurementEnabled || analyticsScript) return;
        window[disableKey] = false;
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('consent', 'default', {
            analytics_storage: 'granted',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied'
        });
        window.gtag('js', new Date());
        window.gtag('config', measurementId, {
            send_page_view: false,
            page_location: withoutQuery(location.href),
            page_referrer: withoutQuery(document.referrer)
        });
        window.gtag('event', 'page_view');
        analyticsScript = document.createElement('script');
        analyticsScript.async = true;
        analyticsScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
        document.head.appendChild(analyticsScript);
    }

    function clearMeasurementCookies() {
        const scopes = ['', '; domain=' + location.hostname];
        const siteDomain = 'pizzarialabellapetropolis.com.br';
        if (location.hostname.endsWith('.' + siteDomain)) scopes.push('; domain=' + siteDomain);
        for (const cookie of document.cookie.split(/;\s*/)) {
            const name = cookie.split('=', 1)[0];
            if (!/^_ga(?:_[A-Z0-9]+)?$/i.test(name)) continue;
            for (const scope of scopes) document.cookie = name + '=; Max-Age=0; path=/' + scope;
        }
    }

    function applyChoice(choice) {
        if (choice === 'accepted') {
            startMeasurement();
            return;
        }

        window[disableKey] = true;
        if (choice === 'rejected' || analyticsScript) clearMeasurementCookies();
        if (analyticsScript) {
            analyticsScript.remove();
            window.location.reload();
        }
    }

    function closeBanner() {
        const dismissed = banner;
        banner = null;
        dismissed.inert = true;
        dismissed.classList.remove('show');
        setTimeout(() => dismissed.remove(), 400);
        returnFocus?.focus();
        returnFocus = null;
    }

    function showBanner(trigger) {
        if (trigger) returnFocus = trigger;
        if (!banner) {
            banner = document.createElement('div');
            banner.className = 'cookie-banner-wrapper';
            banner.setAttribute('role', 'dialog');
            banner.setAttribute('aria-label', 'Preferências de cookies');
            banner.innerHTML = `
                <div class="cookie-banner-content">
                    <p class="cookie-banner-text">
                        O Google Analytics mede visitas na página inicial e na página de links. Você pode aceitar
                        ou recusar a medição e mudar de ideia nas preferências de cookies.
                        <a href="/privacidade">Política de Privacidade</a>.
                    </p>
                    <div class="cookie-banner-actions">
                        <button type="button" class="cookie-btn cookie-btn-reject" data-choice="rejected">Recusar</button>
                        <button type="button" class="cookie-btn cookie-btn-accept" data-choice="accepted">Aceitar</button>
                    </div>
                </div>
            `;
            banner.addEventListener('keydown', event => {
                if (event.key === 'Escape') closeBanner();
            });
            for (const button of banner.querySelectorAll('[data-choice]')) {
                button.addEventListener('click', () => {
                    if (!banner || banner.inert) return;
                    const choice = button.dataset.choice;
                    try {
                        localStorage.setItem(storageKey, choice);
                    } catch {
                        localChoice = choice;
                    }
                    closeBanner();
                    applyChoice(choice);
                });
            }
            document.body.appendChild(banner);
            requestAnimationFrame(() => banner?.classList.add('show'));
        }
        if (trigger) banner.querySelector('[data-choice="rejected"]').focus({preventScroll: true});
    }

    const preferenceLink = document.querySelector('[data-cookie-preferences]');
    preferenceLink?.addEventListener('click', event => {
        event.preventDefault();
        showBanner(preferenceLink);
    });
    if (location.hash === preferenceHash) {
        history.replaceState(history.state, '', location.pathname + location.search);
        showBanner(preferenceLink);
    }

    const choice = readChoice();
    applyChoice(choice);
    if (!choice) {
        setTimeout(() => {
            if (!readChoice()) showBanner();
        }, 1500);
    }

    window.addEventListener('storage', event => {
        if (event.key === storageKey || event.key === null) {
            const saved = readChoice();
            if (banner && saved) closeBanner();
            applyChoice(saved);
        }
    });
    window.addEventListener('pagehide', () => {
        if (analyticsScript) window[disableKey] = true;
    });
    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        const saved = readChoice();
        if (analyticsScript && saved === 'accepted') window[disableKey] = false;
        else applyChoice(saved);
    });
})();
