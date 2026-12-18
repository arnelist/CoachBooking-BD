//Ticket category names, the same as in the mobile app (mobile/src/utils/support.js)
const CATEGORY_LABELS = {
  bug: "Bug or app problem",
  account: "My account",
  reservation: "A reservation",
  payment: "Payment, refund or packages",
  timeslot: "Timeslots",
  suggestion: "Suggestion",
  other: "Something else",
};

export const categoryLabel = (key) => CATEGORY_LABELS[key] ?? key;
