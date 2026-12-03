/**
 * Bezpieczny dostęp do localStorage.
 * Gdy przeglądarka blokuje pamięć (tryb prywatny, blokada danych witryn),
 * wartości trzymane są tymczasowo w pamięci, a skrypty się nie wywracają.
 * Ładować PRZED pozostałymi skryptami.
 */
(function () {
    'use strict';

    const memory = {};

    window.store = {
        get(key, fallback = null) {
            try {
                const value = window.localStorage.getItem(key);
                return value === null ? fallback : value;
            } catch (e) {
                return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : fallback;
            }
        },
        set(key, value) {
            try {
                window.localStorage.setItem(key, String(value));
            } catch (e) {
                memory[key] = String(value);
            }
        },
        remove(key) {
            try {
                window.localStorage.removeItem(key);
            } catch (e) {
                delete memory[key];
            }
        },
        // Odczyt obiektu/tablicy zapisanych jako JSON (toleruje podwójnie zakodowany JSON).
        // Przy braku wartości lub błędzie zwraca fallback.
        getJSON(key, fallback) {
            try {
                let v = window.store.get(key);
                if (v === null || v === undefined || v === '') return fallback;
                if (typeof v === 'string') v = JSON.parse(v);
                if (typeof v === 'string') v = JSON.parse(v);
                return (v && typeof v === 'object') ? v : fallback;
            } catch (e) {
                return fallback;
            }
        },
        setJSON(key, value) {
            window.store.set(key, JSON.stringify(value));
        }
    };
})();