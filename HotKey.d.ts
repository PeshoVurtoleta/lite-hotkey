/**
 * @zakkster/lite-hotkey
 * Zero-GC keyboard router with bitmasked modifier matching.
 */

/**
 * Hotkey callback. Receives the live `KeyboardEvent`.
 *
 * Return strictly `false` to *skip* `preventDefault()` on the event. Any
 * other return value (including `undefined` from a void function) results
 * in the router calling `e.preventDefault()` for you — which is the right
 * default for app-level shortcuts.
 */
export type HotkeyCallback = (e: KeyboardEvent) => boolean | void;

/**
 * Zero-GC keyboard router with bitmasked modifier matching.
 *
 * Lookup is a single `Map.get` on a 32-bit hash combining a per-physical-key
 * id and a 4-bit modifier mask. No string compares in the hot path, no
 * array allocation, no per-event object churn.
 *
 * ### IMPORTANT: combos use `KeyboardEvent.code`, NOT `KeyboardEvent.key`.
 *
 *  - `'Ctrl+KeyZ'`     ✅  fires on the physical Z key, any layout
 *  - `'Ctrl+Z'`        ❌  never fires
 *  - `'Shift+Digit1'`  ✅  fires on physical 1 + shift
 *  - `'Shift+1'`       ❌  never fires
 *  - `'Alt+ArrowLeft'` ✅  fires on the left-arrow key
 *  - `'Alt+Left'`      ❌  never fires
 *
 * `e.code` describes the *physical* key, independent of keyboard layout.
 * `e.key` produces different strings per layout and per modifier state,
 * which makes layout-independent shortcuts a nightmare. The full list of
 * `e.code` values lives at:
 * https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_code_values
 *
 * Modifier names are case-insensitive. Recognised: `Shift`, `Ctrl`/`Control`,
 * `Alt`, `Meta`/`Cmd`. Order doesn't matter.
 *
 * Limitation: combos containing the literal `+` key cannot be expressed
 * (parser splits on `+`). Bind `'Equal'` for the physical `+/=` key.
 *
 * @example
 * ```ts
 * const router = new HotkeyRouter();
 * router.bind('Ctrl+KeyZ',       () => undo());
 * router.bind('Shift+Ctrl+KeyZ', () => redo());
 * router.bind('Escape',          () => closeModal());
 * router.bind('Alt+ArrowLeft',   () => history.back());
 *
 * window.addEventListener('keydown', router.handleEvent.bind(router));
 * ```
 */
export class HotkeyRouter {
    /** Internal: hash → callback. Mutate via `bind` / `unbind` / `clear`. */
    bindings: Map<number, HotkeyCallback>;

    constructor();

    /**
     * Bind a callback to a combo. Replaces any existing binding for the
     * same combo.
     *
     * @param combo    e.g. `'Ctrl+KeyZ'`, `'Shift+Ctrl+KeyZ'`, `'F1'`.
     * @param callback Hotkey callback. See {@link HotkeyCallback}.
     * @throws {TypeError} if `combo` is not a non-empty string, has no key
     *   code component, or `callback` is not a function.
     */
    bind(combo: string, callback: HotkeyCallback): void;

    /** Remove a binding. No-op if not bound. */
    unbind(combo: string): void;

    /** Remove all bindings on this router instance. */
    clear(): void;

    /**
     * Hot path. Match `e` against bindings; on hit, invoke the callback and
     * (unless the callback returned `false`) call `e.preventDefault()`.
     *
     * Wire up:
     * ```ts
     * window.addEventListener('keydown', router.handleEvent.bind(router));
     * ```
     */
    handleEvent(e: KeyboardEvent): void;

    /** Drop all bindings. Idempotent. */
    destroy(): void;
}
