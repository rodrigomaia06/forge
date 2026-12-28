import type { Translate } from '../../i18n/translate';
import type { IconName } from '../../types';

/**
 * Readable name of a pickable measurement or attribute icon, for accessibility labels. Every icon a picker
 * offers needs a `common.icon_<id>` message.
 */
export function iconName(t: Translate, icon: IconName): string {
  return t(`common.icon_${icon}` as 'common.icon_mood');
}
