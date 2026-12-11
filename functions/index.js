//Config runs first (initializeApp, region), then each module registers its Cloud Functions
require("./lib/config");

module.exports = {
    ...require("./reservations"),
    ...require("./reschedule"),
    ...require("./payments"),
    ...require("./scheduled"),
    ...require("./checkin"),
    ...require("./chat"),
    ...require("./admin"),
    ...require("./auth"),
    ...require("./timeslots"),
    ...require("./trainers"),
    ...require("./notifications"),
    ...require("./triggers"),
    ...require("./packages"),
    ...require("./audit"),
    ...require("./support"),
    ...require("./account"),
    ...require("./reviews"),
    ...require("./stats"),
    ...require("./waitlist"),
    ...require("./schedule"),
};
