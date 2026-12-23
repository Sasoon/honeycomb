// Set once the player has closed the first-run lesson (or had seen the old rules)
export const LS_ONBOARDED = 'waxle-orbit-onboarded-v7';

export function isOnboarded(): boolean {
    try { return !!localStorage.getItem(LS_ONBOARDED); } catch { return false; }
}

export function markOnboarded() {
    try { localStorage.setItem(LS_ONBOARDED, '1'); } catch { /* storage blocked */ }
}
