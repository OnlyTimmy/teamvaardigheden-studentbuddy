(() => {
    const storageKey = 'studentbuddy-theme';
    const themes = ['light', 'dark'];

    function readStoredTheme() {
        try {
            const storedTheme = window.localStorage.getItem(storageKey);
            return themes.includes(storedTheme) ? storedTheme : 'light';
        } catch {
            return 'light';
        }
    }

    function storeTheme(theme) {
        try {
            window.localStorage.setItem(storageKey, theme);
        } catch {
            // Het thema blijft actief wanneer browseropslag niet beschikbaar is.
        }
    }

    function applyTheme(theme, themeToggle, persist = false) {
        const isDark = theme === 'dark';
        document.documentElement.dataset.theme = theme;

        if (themeToggle) {
            themeToggle.setAttribute('aria-pressed', isDark.toString());
            themeToggle.setAttribute('aria-label', isDark
                ? 'Schakel naar lichte modus'
                : 'Schakel naar donkere modus');
            themeToggle.querySelector('.theme-icon').textContent = isDark ? '☀' : '☾';
            themeToggle.querySelector('.theme-label').textContent = isDark ? 'Lichte modus' : 'Donkere modus';
        }

        if (persist) {
            storeTheme(theme);
        }
    }

    applyTheme(readStoredTheme());

    document.addEventListener('DOMContentLoaded', () => {
        const themeToggle = document.querySelector('.theme-toggle');
        if (!themeToggle) {
            return;
        }

        applyTheme(document.documentElement.dataset.theme, themeToggle);
        themeToggle.hidden = false;
        themeToggle.addEventListener('click', () => {
            const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            applyTheme(nextTheme, themeToggle, true);
        });
    });
})();
