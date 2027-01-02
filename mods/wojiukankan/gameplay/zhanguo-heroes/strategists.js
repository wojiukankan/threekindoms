// Original level tables. Grants use keys so the roster can differ between eras.
const tiers = {
  master: [
    'zg_sun_bin',
  ],
  expert: [
    'zg_wu_qi',
    'zg_fan_ju',
    'zg_zhang_liang',
    'zg_tian_dan',
  ],
  scholar: [
    'zg_shang_yang',
    'zg_zhang_yi',
    'zg_su_qin',
    'zg_li_si',
    'zg_han_fei',
    'zg_li_mu',
    'zg_lin_xiang_ru',
    'zg_zhao_she',
    'zg_wei_liao',
    'zg_fan_zeng',
  ],
  advisor: [
    'zg_bai_qi',
    'zg_wang_jian',
    'zg_yue_yi',
    'zg_shen_bu_hai',
    'zg_meng_chang_jun',
    'zg_xin_ling_jun',
    'zg_chun_shen_jun',
    'zg_ping_yuan_jun',
    'zg_gong_sun_yan',
    'zg_qu_yuan',
    'zg_lv_bu_wei',
    'zg_li_kui',
    'zg_xun_zi',
    'zg_zou_yan',
    'zg_yu_qing',
  ],
};

export function strategists(mod) {
  for (const [tier, people] of Object.entries(tiers))
    for (const person of people) mod.skills.assign(person, 'vanilla/' + tier);
}
