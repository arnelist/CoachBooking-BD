import { minutesToTime } from "./dates";

//Same limits as the timeslot rules on the server (SLOT_FIRST_START, SLOT_LAST_START, SLOT_STEP_MINUTES, SLOT_DURATIONS)
const FIRST_START = 6 * 60;
const LAST_START = 23 * 60;
const STEP = 30;

export const START_OPTIONS = [];
for (let m = FIRST_START; m <= LAST_START; m += STEP) {
    START_OPTIONS.push({ value: minutesToTime(m), label: minutesToTime(m) });
}

export const DURATION_OPTIONS = [30, 45, 60, 90, 120].map((min) => ({ value: min, label: `${min} min` }));
