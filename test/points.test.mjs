import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createPointsStore,
    initializePointsDisplay,
    POINTS_STORAGE_KEY,
} from '../javascript/points.mjs';

class MemoryStorage {
    constructor(initialValues = {}) {
        this.values = new Map(Object.entries(initialValues));
    }

    getItem(key) {
        return this.values.has(key) ? this.values.get(key) : null;
    }

    setItem(key, value) {
        this.values.set(key, value);
    }
}

test('een nieuw puntensaldo begint op nul', () => {
    const points = createPointsStore({ storage: new MemoryStorage() });
    assert.equal(points.getBalance(), 0);
});

test('punten worden opgeteld en opnieuw uit opslag geladen', () => {
    const storage = new MemoryStorage();
    const points = createPointsStore({ storage });

    assert.equal(points.addPoints(10), 10);
    assert.equal(points.addPoints(10), 20);
    assert.equal(storage.getItem(POINTS_STORAGE_KEY), '20');
    assert.equal(createPointsStore({ storage }).getBalance(), 20);
});

test('ongeldige opgeslagen waarden worden veilig als nul behandeld', () => {
    for (const invalidValue of ['', '-10', '4.5', 'geen-getal', 'Infinity']) {
        const storage = new MemoryStorage({ [POINTS_STORAGE_KEY]: invalidValue });
        assert.equal(createPointsStore({ storage }).getBalance(), 0);
    }
});

test('het saldo kan nooit negatief worden', () => {
    const points = createPointsStore({ storage: new MemoryStorage() });
    points.addPoints(10);

    assert.equal(points.spendPoints(11), false);
    assert.equal(points.getBalance(), 10);
    assert.equal(points.spendPoints(10), true);
    assert.equal(points.getBalance(), 0);
});

test('ongeldige puntbewerkingen veranderen het saldo niet', () => {
    const points = createPointsStore({ storage: new MemoryStorage() });

    for (const amount of [-1, 0, 1.5, Number.NaN]) {
        assert.equal(points.addPoints(amount), 0);
        assert.equal(points.spendPoints(amount), false);
    }
});

test('de zichtbare puntenweergave wordt onmiddellijk bijgewerkt', () => {
    const balanceElement = { textContent: '' };
    const root = {
        querySelector(selector) {
            return selector === '#points-balance' ? balanceElement : null;
        },
    };
    const points = createPointsStore({ storage: new MemoryStorage() });

    const unsubscribe = initializePointsDisplay(points, root);
    assert.equal(balanceElement.textContent, '0');
    points.addPoints(10);
    assert.equal(balanceElement.textContent, '10');
    unsubscribe();
});
