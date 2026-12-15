(() => {
    const storageKey = 'studentbuddy-theme';
// Defines the available themes for the application.
    const themes = ['light', 'dark'];
// Reads the stored theme from localStorage, returning 'light' if no valid theme is found or if an error occurs.
//check wich one the student chose
    function readStoredTheme() {
        try {
            const storedTheme = window.localStorage.getItem(storageKey);

            return themes.includes(storedTheme) ? storedTheme : 'light';

        } catch {
            return 'light';
        }
    }
// Stores the selected theme in localStorage, handling any potential errors silently.
    function storeTheme(theme) {
        try {
            window.localStorage.setItem(storageKey, theme);

        } catch {
        }
    }

// Applies the specified theme to the document, updates the theme toggle button's state and label, and optionally persists the theme selection.
    function applyTheme(theme, themeToggle, persist = false) {

        // Determines if the selected theme is 'dark'.
        const isDark = theme === 'dark';

        document.documentElement.dataset.theme = theme;
// Updates the theme toggle button's aria-pressed attribute, aria-label, icon, and label text based on the current theme.
        if (themeToggle) {

            themeToggle.setAttribute('aria-pressed', isDark.toString());
// Updates the aria-label to indicate the action of switching to the opposite theme.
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
// Immediately applies the stored theme when the script is loaded.
    applyTheme(readStoredTheme());

    document.addEventListener('DOMContentLoaded', () => {

        const themeToggle = document.querySelector('.theme-toggle');

        if (!themeToggle) {
            return;
        }
// Applies the stored theme to the document and updates the theme toggle button's state and label.
        applyTheme(document.documentElement.dataset.theme, themeToggle);

        themeToggle.hidden = false;

        //click event listener for the theme toggle button
        themeToggle.addEventListener('click', () => {
// Toggles between 'light' and 'dark' themes when the theme toggle button is clicked, applying the new theme and persisting the selection.
            const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';

            applyTheme(nextTheme, themeToggle, true);
        });
    });
})();
