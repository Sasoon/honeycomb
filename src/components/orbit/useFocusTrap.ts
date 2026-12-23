import { useEffect, type RefObject } from 'react';

// Keeps Tab inside the dialog and hands focus back to the opener on close
export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
    useEffect(() => {
        const prev = document.activeElement as HTMLElement | null;
        const onKey = (e: KeyboardEvent) => {
            const panel = ref.current;
            if (e.key !== 'Tab' || !panel) return;
            const items = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')]
                .filter(el => el.getClientRects().length);
            const first = items[0];
            const last = items[items.length - 1];
            const active = document.activeElement;
            const inside = panel !== active && panel.contains(active);
            if (e.shiftKey && (active === first || !inside)) { e.preventDefault(); last?.focus(); }
            else if (!e.shiftKey && (active === last || !panel.contains(active))) { e.preventDefault(); first?.focus(); }
        };
        window.addEventListener('keydown', onKey, true);
        return () => {
            window.removeEventListener('keydown', onKey, true);
            prev?.focus?.();
        };
    }, [ref]);
}
