/**
 * @zakkster/lite-hotkey — test suite
 *
 * Strategy: hand-roll minimal `KeyboardEvent`-shaped objects (we only need
 * `code`, the modifier flags, and `preventDefault`). This avoids pulling in
 * jsdom while still exercising every code path.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { HotkeyRouter } from './HotKey.js';

function ev(code, opts = {}) {
    let prevented = 0;
    const e = {
        code,
        shiftKey: !!opts.shift,
        ctrlKey:  !!opts.ctrl,
        altKey:   !!opts.alt,
        metaKey:  !!opts.meta,
        preventDefault() { prevented++; },
        get _prevented() { return prevented; },
    };
    return e;
}

// ── Construction & basic binding ─────────────────────────────────────────

describe('basic binding', () => {
    let router;
    beforeEach(() => { router = new HotkeyRouter(); });

    it('fires a single-key combo', () => {
        let n = 0;
        router.bind('Escape', () => { n++; });
        router.handleEvent(ev('Escape'));
        expect(n).toBe(1);
    });

    it('fires combos with all four modifiers', () => {
        let n = 0;
        router.bind('Shift+Ctrl+Alt+Meta+KeyA', () => { n++; });
        router.handleEvent(ev('KeyA', { shift: true, ctrl: true, alt: true, meta: true }));
        expect(n).toBe(1);
    });

    it('does NOT fire when modifier mask differs', () => {
        let n = 0;
        router.bind('Ctrl+KeyZ', () => { n++; });
        router.handleEvent(ev('KeyZ'));                          // no ctrl
        router.handleEvent(ev('KeyZ', { shift: true }));         // shift only
        router.handleEvent(ev('KeyZ', { ctrl: true, alt: true }));// extra modifier
        expect(n).toBe(0);
    });

    it('treats Shift+Ctrl+X and Ctrl+Shift+X as the same combo', () => {
        let n = 0;
        router.bind('Shift+Ctrl+KeyX', () => { n++; });
        router.handleEvent(ev('KeyX', { shift: true, ctrl: true }));
        expect(n).toBe(1);
    });

    it('aliases CTRL/CONTROL and META/CMD', () => {
        let a = 0, b = 0;
        router.bind('Control+KeyA', () => { a++; });
        router.bind('Cmd+KeyB',     () => { b++; });
        router.handleEvent(ev('KeyA', { ctrl: true }));
        router.handleEvent(ev('KeyB', { meta: true }));
        expect(a).toBe(1);
        expect(b).toBe(1);
    });

    it('is case-insensitive for modifier names', () => {
        let n = 0;
        router.bind('ctrl+SHIFT+KeyG', () => { n++; });
        router.handleEvent(ev('KeyG', { ctrl: true, shift: true }));
        expect(n).toBe(1);
    });

    it('rebinding replaces the previous callback', () => {
        let a = 0, b = 0;
        router.bind('Escape', () => { a++; });
        router.bind('Escape', () => { b++; });
        router.handleEvent(ev('Escape'));
        expect(a).toBe(0);
        expect(b).toBe(1);
    });
});

// ── Validation ───────────────────────────────────────────────────────────

describe('validation', () => {
    let router;
    beforeEach(() => { router = new HotkeyRouter(); });

    it('throws on non-function callback', () => {
        expect(() => router.bind('KeyA', null)).toThrow(TypeError);
        expect(() => router.bind('KeyA', 'not a fn')).toThrow(TypeError);
    });

    it('throws on empty combo', () => {
        expect(() => router.bind('', () => {})).toThrow(TypeError);
        expect(() => router.bind(null, () => {})).toThrow(TypeError);
    });

    it('throws on combo with only modifiers (no key code)', () => {
        expect(() => router.bind('Ctrl+Shift', () => {})).toThrow(/no key code/);
    });
});

// ── unbind / clear ───────────────────────────────────────────────────────

describe('unbind + clear', () => {
    let router;
    beforeEach(() => { router = new HotkeyRouter(); });

    it('unbind removes a single binding', () => {
        let n = 0;
        router.bind('KeyA', () => { n++; });
        router.unbind('KeyA');
        router.handleEvent(ev('KeyA'));
        expect(n).toBe(0);
    });

    it('unbind on a non-existent combo is a no-op', () => {
        expect(() => router.unbind('Ctrl+KeyB')).not.toThrow();
    });

    it('clear removes all bindings', () => {
        let n = 0;
        router.bind('KeyA', () => { n++; });
        router.bind('KeyB', () => { n++; });
        router.clear();
        router.handleEvent(ev('KeyA'));
        router.handleEvent(ev('KeyB'));
        expect(n).toBe(0);
    });
});

// ── preventDefault contract ──────────────────────────────────────────────

describe('preventDefault contract', () => {
    let router;
    beforeEach(() => { router = new HotkeyRouter(); });

    it('calls preventDefault by default', () => {
        router.bind('Escape', () => { /* void */ });
        const e = ev('Escape');
        router.handleEvent(e);
        expect(e._prevented).toBe(1);
    });

    it('calls preventDefault on truthy return', () => {
        router.bind('Escape', () => true);
        const e = ev('Escape');
        router.handleEvent(e);
        expect(e._prevented).toBe(1);
    });

    it('SKIPS preventDefault when callback returns strictly false', () => {
        router.bind('Escape', () => false);
        const e = ev('Escape');
        router.handleEvent(e);
        expect(e._prevented).toBe(0);
    });

    it('treats `0` and `null` as truthy w.r.t. preventDefault (only literal false skips)', () => {
        router.bind('KeyA', () => 0);
        router.bind('KeyB', () => null);
        const a = ev('KeyA');
        const b = ev('KeyB');
        router.handleEvent(a);
        router.handleEvent(b);
        expect(a._prevented).toBe(1);
        expect(b._prevented).toBe(1);
    });

    it('does not call preventDefault when no binding matches', () => {
        const e = ev('KeyZ');                                    // nothing bound
        router.handleEvent(e);
        expect(e._prevented).toBe(0);
    });
});

// ── e.code requirement ───────────────────────────────────────────────────

describe('e.code requirement (the gotcha)', () => {
    let router;
    beforeEach(() => { router = new HotkeyRouter(); });

    it('does NOT fire when bound to a layout-specific key letter', () => {
        let n = 0;
        // This is the WRONG way to bind — kept here to lock down the contract.
        router.bind('Ctrl+Z', () => { n++; });

        // Real KeyboardEvents have e.code === 'KeyZ' (NOT 'Z').
        router.handleEvent(ev('KeyZ', { ctrl: true }));
        expect(n).toBe(0);
    });

    it('fires when bound to the e.code value', () => {
        let n = 0;
        router.bind('Ctrl+KeyZ', () => { n++; });
        router.handleEvent(ev('KeyZ', { ctrl: true }));
        expect(n).toBe(1);
    });
});

// ── Multiple instances ───────────────────────────────────────────────────

describe('multiple router instances', () => {
    it('do not share bindings', () => {
        const a = new HotkeyRouter();
        const b = new HotkeyRouter();
        let na = 0, nb = 0;
        a.bind('KeyA', () => { na++; });
        b.bind('KeyB', () => { nb++; });

        a.handleEvent(ev('KeyA'));
        a.handleEvent(ev('KeyB'));
        b.handleEvent(ev('KeyA'));
        b.handleEvent(ev('KeyB'));

        expect(na).toBe(1);
        expect(nb).toBe(1);
    });
});

// ── destroy ──────────────────────────────────────────────────────────────

describe('destroy', () => {
    it('drops all bindings, is idempotent', () => {
        const router = new HotkeyRouter();
        let n = 0;
        router.bind('KeyA', () => { n++; });
        router.destroy();
        router.handleEvent(ev('KeyA'));
        expect(n).toBe(0);
        expect(() => router.destroy()).not.toThrow();
    });
});

// ── Hot-path zero-GC smoke ───────────────────────────────────────────────

describe('hot-path zero-GC smoke (best-effort)', () => {
    it.skipIf(typeof global.gc !== 'function')(
        'allocates near-zero across 100k events', () => {
            const router = new HotkeyRouter();
            router.bind('Ctrl+KeyZ',       () => {});
            router.bind('Shift+Ctrl+KeyZ', () => {});
            router.bind('KeyA',            () => {});
            router.bind('Escape',          () => {});

            // Pre-allocate a single reusable event-shaped object.
            const e = ev('KeyA');

            // Warmup
            for (let i = 0; i < 1000; i++) router.handleEvent(e);

            global.gc();
            const before = process.memoryUsage().heapUsed;
            for (let i = 0; i < 100_000; i++) router.handleEvent(e);
            global.gc();
            const after = process.memoryUsage().heapUsed;

            // < 1MB delta is a comfortable margin
            expect(after - before).toBeLessThan(1 * 1024 * 1024);
        },
    );
});
