import { utcToWallClockInZone, wallClockInZoneToUTC } from "@/lib/timezones";

// The calendar runs on Eastern time for everyone, wherever their computer is.
//
// It used to read each event in the viewer's own zone while the Clubhouse
// read Eastern, so one call showed at 11:00 on one screen and 10:00 on the
// other. Worse, the event editor filled its boxes from the viewer's clock and
// saved them as Eastern, so opening an event from another zone and pressing
// Save moved the meeting (2026-12-30).

const ZONE = "America/New_York";
const pad = (n: number) => String(n).padStart(2, "0");

// "YYYY-MM-DD" and "HH:mm" for an instant as an Eastern clock reads it.
export function easternDateInput(instant: Date): string {
  return utcToWallClockInZone(instant, ZONE).slice(0, 10);
}
export function easternTimeInput(instant: Date): string {
  return utcToWallClockInZone(instant, ZONE).slice(11, 16);
}

// The reverse: a date and time typed as Eastern, to the real instant.
export function easternInputToInstant(date: string, time: string): Date {
  return wallClockInZoneToUTC(`${date}T${time}`, ZONE);
}

// "YYYY-MM-DD" for a grid day (a column or cell), which is already a plain
// calendar date held at local midnight.
export function gridDateInput(day: Date): string {
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

// A Date whose LOCAL fields (getHours, getDate, ...) read as the Eastern
// clock. The grids do all their maths on local fields, so handing them these
// puts every tile on Eastern without touching the layout code.
//
// FOR DRAWING ONLY. It is not the real moment unless the viewer is in
// Eastern, so never save one or send one to the server.
export function toEasternWall(instant: Date): Date {
  const [date, time] = utcToWallClockInZone(instant, ZONE).split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi, instant.getUTCSeconds());
}

// All-day events are stamped at noon UTC of the day they cover, so they are
// read by their UTC date, never by a clock.
export function allDayToWall(stamp: Date): Date {
  return new Date(
    stamp.getUTCFullYear(),
    stamp.getUTCMonth(),
    stamp.getUTCDate(),
    12,
  );
}
