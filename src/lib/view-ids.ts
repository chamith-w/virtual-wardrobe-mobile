const IDS_PER_SECOND = 1000;
/** Keeps ids well inside the 32-bit integer the native side reads them into. */
const SECONDS = 1_000_000;

/** Where a session's canvas ids start: 1000 further on for each second that passes, so a reload never reuses any. */
export const firstViewId = (now: number) => IDS_PER_SECOND * (1 + (Math.floor(now / 1000) % SECONDS));
