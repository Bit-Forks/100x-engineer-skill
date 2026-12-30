export const UNREVIEWED_FINAL = 'UNREVIEWED (no completed final review recorded)';
export const UNREVIEWED_MOCKUP = 'UNREVIEWED (skipped by design)';

export const unreviewedLabel = (run) => (run.mode === 'mockup' ? UNREVIEWED_MOCKUP : UNREVIEWED_FINAL);
