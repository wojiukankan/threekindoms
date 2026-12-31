export const growthHpGain = war => war <= 50 ? 3 : war <= 70 ? 2 : war < 90 ? 1 : 0;
export const growthVirtueGain = virtue => virtue < 40 ? 7 : virtue < 55 ? 6 : virtue < 65 ? 4 : virtue < 75 ? 2 : 0;
