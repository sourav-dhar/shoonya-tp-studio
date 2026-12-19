// The fixed clock of every role-mode test and every recording: screens build request bodies from `new Date()`, so the
// fixtures only stay valid if the page's clock never moves (P-62: FIXED_NOW is three days after the seed anchor).
"use strict";

const FIXED_NOW = "2026-12-15T10:00:00+05:30";

// Date.now() and `new Date()` return FIXED_NOW at all times; timers keep running. Call before the first navigation.
async function fixClock(page) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
}

module.exports = { FIXED_NOW, fixClock };
