// The fixed clock of every role-mode test and every recording: screens build request bodies from `new Date()`, so the
// fixtures only stay valid if the page's clock never moves (P-93: FIXED_NOW is 2 days 19.5 hours after the seed anchor,
// 2026-12-12T09:00:00Z).
"use strict";

const FIXED_NOW = "2026-12-15T10:00:00+05:30";

// The recorder's sanitiser limit: FIXED_NOW plus one day. A response timestamp later than this can only be the
// server's own now(); one up to it may be a date the screen sent and the server echoed.
const RECORDER_LIMIT = "2026-12-16T04:30:00Z";

// Date.now() and `new Date()` return FIXED_NOW at all times; timers keep running. Call before the first navigation.
async function fixClock(page) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
}

module.exports = { FIXED_NOW, RECORDER_LIMIT, fixClock };
