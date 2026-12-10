export const POINTS_STORAGE_KEY = 'studentbuddy-points';

function getBrowserStorage() {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function loadBalance(storage, storageKey) {
    if (!storage) {
        return 0;
    }

    try {
        const storedValue = storage.getItem(storageKey);
        if (storedValue === null || storedValue.trim() === '') {
            return 0;
        }

        const parsedValue = Number(storedValue);
        return Number.isSafeInteger(parsedValue) && parsedValue >= 0 ? parsedValue : 0;
    } catch {
        return 0;
    }
}

export function createPointsStore({ storage = getBrowserStorage(), storageKey = POINTS_STORAGE_KEY } = {}) {
    let balance = loadBalance(storage, storageKey);
    const listeners = new Set();

    function saveBalance() {
        if (!storage) {
            return;
        }

        try {
            storage.setItem(storageKey, balance.toString());
        } catch {
            // Het saldo blijft voor deze pagina beschikbaar als opslag is geblokkeerd.
        }
    }

    function notifyListeners() {
        listeners.forEach((listener) => listener(balance));
    }

    return {
        getBalance() {
            return balance;
        },

        addPoints(amount) {
            if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(balance + amount)) {
                return balance;
            }

            balance += amount;
            saveBalance();
            notifyListeners();
            return balance;
        },

        spendPoints(amount) {
            if (!Number.isSafeInteger(amount) || amount <= 0 || amount > balance) {
                return false;
            }

            balance -= amount;
            saveBalance();
            notifyListeners();
            return true;
        },

        subscribe(listener) {
            listeners.add(listener);
            listener(balance);
            return () => listeners.delete(listener);
        },
    };
}

export function initializePointsDisplay(pointsStore, root = document) {
    const balanceElement = root.querySelector('#points-balance');
    if (!balanceElement) {
        return () => {};
    }

    return pointsStore.subscribe((balance) => {
        balanceElement.textContent = balance.toString();
    });
}
