// Optional manual control for the tactical battle. The battle engine keeps its normal order and AI paths
// unless the HUD selects this mode for the human side.
export const MANUAL_CONTROL_MODE = 'manual';
export const isManualControl = (mode) => mode === MANUAL_CONTROL_MODE;
export const actionCount = (kind) => kind === 'cav' || kind === 'gen' ? 2 : 1;
