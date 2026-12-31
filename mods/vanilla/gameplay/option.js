// Reuse the original display tables, including translated command names.
import { t } from '../../../engine/i18n/i18n.js';
import { actName } from '../../../engine/ui/components/acts.js';

export function option(mod, id, key, { row = key, refresh, change, category } = {}) {
  mod.secrets.register({
    id, category, refresh, change, default:false,
    name:t('setup.' + key), description:t('setup.' + key + '_tip'),
    record:t('records.flag_' + key),
    title:t('title.' + row + '_title', { search:actName('search'), study:actName('school') }),
    label:on => t('title.' + row + '_row', { mode:t(on ? 'title.' + row + '_on' : 'title.rule_original') }),
  });
}
