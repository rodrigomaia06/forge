import { forgeMotion } from '../../theme/motion';
import { animateNextLayout } from '../../theme/layoutMotion';

export {
  errorHaptic,
  lightHaptic,
  mediumHaptic,
  selectionHaptic,
  successHaptic,
} from '../../components/ui/haptics';

export function animateLayout(reducedMotion = false): void {
  animateNextLayout(reducedMotion, forgeMotion.feedback);
}

/** Rows inside a sheet of fixed height. A sheet eases its own height (ADR 0005). */
export function animateSheetContent(reducedMotion = false): void {
  animateNextLayout(reducedMotion, forgeMotion.transition);
}

export function animateSetRemoval(reducedMotion = false): void {
  animateNextLayout(reducedMotion, forgeMotion.feedback);
}
