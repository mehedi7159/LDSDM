/**
 * Circular-wipe tab switch (Dashboard first, 4 Dec 2026).
 * Uses the platform View Transition API — no new dependency, no
 * new library. Only a clip-path on ::view-transition-new(root)
 * moves (~250ms); no layout, colour, data or logic change. Falls
 * back to an instant switch when the API is missing (older
 * browsers) or the user asked for reduced motion.
 */
export interface ViewTransitionOrigin {
  x: number;
  y: number;
}

const WIPE_MS = 250;

export function switchTabWithTransition(update: () => void, origin?: ViewTransitionOrigin): void {
  // No API or reduced motion: switch at once, exactly as before.
  if (
    typeof document === 'undefined' ||
    !('startViewTransition' in document) ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    return;
  }
  // Default origin is the screen centre (programmatic switches).
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const transition = document.startViewTransition(update);
  // Reveal the new page with an expanding circle from the clicked
  // tab; the old page stays put underneath (index.html disables
  // the default cross-fade on ::view-transition-old/new(root)).
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: WIPE_MS,
          easing: 'ease-out',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => {
      /* Transition aborted — the tab already switched. */
    });
}
