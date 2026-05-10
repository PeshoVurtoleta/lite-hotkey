/**
 * @zakkster/lite-hotkey
 *
 * Zero-GC keyboard router with bitmasked modifier matching.
 *
 * Lookup is a single Map.get() on a 32-bit hash combining a per-physical-key
 * id and a 4-bit modifier mask. No string compares in the hot path, no array
 * allocation, no per-event object churn.
 *
 * ── IMPORTANT: combos use `e.code` values, NOT `e.key` values. ──
 *
 *   Bind `'Ctrl+KeyZ'`, NOT `'Ctrl+Z'`.
 *   Bind `'Shift+Digit1'`, NOT `'Shift+1'` (which would never fire — the `e.key`
 *     in that case is `'!'` anyway, which is also not what you want).
 *   Bind `'Alt+ArrowLeft'`, NOT `'Alt+Left'`.
 *
 * Why: `e.code` is the *physical* key on the keyboard, independent of
 * keyboard layout. A combo bound to `'KeyZ'` fires on the same physical key
 * regardless of whether the user has QWERTY, AZERTY, Dvorak, or Cyrillic
 * layout active. `e.key` produces different strings per layout (and
 * different strings per modifier state), which makes layout-independent
 * shortcuts a nightmare to bind.
 *
 *   See: https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_code_values
 *
 * Modifier names are case-insensitive (`Ctrl`, `CTRL`, `ctrl` all work).
 * Recognised modifiers: `Shift`, `Ctrl` (alias `Control`), `Alt`, `Meta` (alias `Cmd`).
 * Order doesn't matter: `'Ctrl+Shift+KeyZ'` === `'Shift+Ctrl+KeyZ'`.
 *
 * Limitation: combos that include the literal `+` key are not supported by
 * this parser (it splits on `+`). Bind `'Equal'` if you want the physical
 * `+/=` key on a US layout.
 */

/** @type {Map<string, number>} */
const KEY_CODES = new Map();
let nextKeyCode = 1;

/**
 * Intern a physical-key code string ('KeyA', 'Digit1', 'ArrowLeft', ...) to a
 * compact integer id. Module-scoped, shared across all router instances —
 * which is fine: there are ~200 distinct code values on the planet.
 *
 * @param {string} code  the `e.code` string (case-sensitive)
 * @returns {number} stable integer id in [1, 255]
 */
function getKeyCodeId(code) {
    let id = KEY_CODES.get(code);
    if (id === undefined) {
        if (nextKeyCode > 255) throw new Error('lite-hotkey: code dictionary exhausted (>255 distinct keys)');
        id = nextKeyCode++;
        KEY_CODES.set(code, id);
    }
    return id;
}

const MOD_SHIFT = 1;
const MOD_CTRL = 2;
const MOD_ALT = 4;
const MOD_META = 8;

export class HotkeyRouter {
    constructor() {
        /** @type {Map<number, (e: KeyboardEvent) => boolean | void>} */
        this.bindings = new Map();
    }

    /**
     * Compute the lookup hash for a combo string.
     * Format: `[Modifier+]*Code`, where Code is an `e.code` value.
     *
     * @param {string} combo
     * @returns {number} 32-bit hash: (codeId << 4) | modifierMask
     * @private
     */
    _computeHash(combo) {
        if (typeof combo !== 'string' || combo.length === 0) {
            throw new TypeError(`lite-hotkey: combo must be a non-empty string (got ${combo})`);
        }
        const parts = combo.split('+');
        let mods = 0;
        let code = '';

        for (let i = 0; i < parts.length; i++) {
            const raw = parts[i].trim();
            const upper = raw.toUpperCase();
            if (upper === 'SHIFT') mods |= MOD_SHIFT;
            else if (upper === 'CTRL' || upper === 'CONTROL') mods |= MOD_CTRL;
            else if (upper === 'ALT') mods |= MOD_ALT;
            else if (upper === 'META' || upper === 'CMD') mods |= MOD_META;
            else {
                if (code !== '') {
                    throw new Error(`lite-hotkey: multiple key codes in combo "${combo}" are not supported. Single-key combos only.`);
                }
                code = raw;
            }
        }

        if (code === '') {
            throw new TypeError(
                `lite-hotkey: combo "${combo}" has no key code. ` +
                `Use e.code values like 'KeyA', 'Digit1', 'ArrowLeft'.`
            );
        }

        const codeId = getKeyCodeId(code);
        return (codeId << 4) | mods;
    }

    /**
     * Bind a callback to a combo. Replaces any existing binding for the same combo.
     *
     * @param {string} combo  e.g. `'Ctrl+KeyZ'`, `'Shift+Ctrl+KeyZ'`, `'F1'`
     * @param {(e: KeyboardEvent) => boolean | void} callback
     *   Return strictly `false` to bypass `preventDefault()`. Any other return
     *   value (including `undefined`) calls `preventDefault()`.
     */
    bind(combo, callback) {
        if (typeof callback !== 'function') {
            throw new TypeError('lite-hotkey: callback must be a function');
        }
        this.bindings.set(this._computeHash(combo), callback);
    }

    /**
     * Remove a previously bound combo. No-op if not bound.
     * @param {string} combo
     */
    unbind(combo) {
        this.bindings.delete(this._computeHash(combo));
    }

    /** Remove all bindings. Does not affect other router instances. */
    clear() {
        this.bindings.clear();
    }

    /**
     * Hot path: matches an event against bindings.
     *
     * Wire it up directly:
     *   `window.addEventListener('keydown', router.handleEvent.bind(router))`
     *
     * Or pre-bind once at construction time and store the bound reference if
     * you intend to add+remove the listener; calling `.bind(this)` on every
     * registration would allocate.
     *
     * @param {KeyboardEvent} e
     */
    handleEvent(e) {
        let mods = 0;
        if (e.shiftKey) mods |= MOD_SHIFT;
        if (e.ctrlKey) mods |= MOD_CTRL;
        if (e.altKey) mods |= MOD_ALT;
        if (e.metaKey) mods |= MOD_META;

        const codeId = KEY_CODES.get(e.code);
        if (codeId === undefined) return; // no binding could possibly match this physical key

        const callback = this.bindings.get((codeId << 4) | mods);
        if (callback) {
            // Strict !== false: any return value other than the literal `false`
            // (including `undefined` from a void function) calls preventDefault.
            if (callback(e) !== false) e.preventDefault();
        }
    }

    /** Drop all bindings. Idempotent. */
    destroy() {
        this.bindings.clear();
    }
}
