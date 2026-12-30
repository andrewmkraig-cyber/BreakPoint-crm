// The calendar reads and saves Eastern time whatever zone the computer is in.
//
//   npx tsx tests/unit/calendar-eastern.test.ts
import assert from "node:assert/strict";

import {
  allDayToWall,
  easternDateInput,
  easternInputToInstant,
  easternTimeInput,
  gridDateInput,
  toEasternWall,
} from "../../src/lib/calendar/eastern";
import { decimalHour } from "../../src/lib/calendar/week";

const homeZone = process.env.TZ;
for (const viewer of [
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/Rome",
  "UTC",
]) {
  process.env.TZ = viewer;

  // 11:00 AM Eastern on December 30 (winter) and on July 1 (summer).
  for (const iso of ["2026-12-30T16:00:00.000Z", "2026-07-01T15:00:00.000Z"]) {
    const call = new Date(iso);
    assert.equal(decimalHour(toEasternWall(call)), 11, `${viewer}: tile hour`);
    assert.equal(easternTimeInput(call), "11:00", `${viewer}: editor time`);
    // Open an event and save it untouched: the meeting must not move.
    const saved = easternInputToInstant(easternDateInput(call), easternTimeInput(call));
    assert.equal(saved.toISOString(), iso, `${viewer}: untouched save`);
  }

  // 9 PM Eastern is already tomorrow in Rome and UTC. It stays on its day.
  const late = new Date("2026-12-31T02:00:00.000Z");
  assert.equal(gridDateInput(toEasternWall(late)), "2026-12-30", `${viewer}: late event day`);

  // All-day events are stamped at noon UTC and never shift.
  const allDay = new Date("2027-01-01T12:00:00.000Z");
  assert.equal(gridDateInput(allDayToWall(allDay)), "2027-01-01", `${viewer}: all-day`);
}
if (homeZone === undefined) delete process.env.TZ;
else process.env.TZ = homeZone;

console.log("calendar-eastern: all assertions passed");
