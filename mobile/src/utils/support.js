import { Platform } from "react-native";
import Constants from "expo-constants";

//Must match TICKET_CATEGORIES on the server. Timeslots are a trainer topic
const CATEGORIES = [
    { key: "bug", label: "Bug or app problem" },
    { key: "account", label: "My account" },
    { key: "reservation", label: "A reservation" },
    { key: "payment", label: "Payment, refund or packages" },
    { key: "timeslot", label: "Timeslots", trainerOnly: true },
    { key: "suggestion", label: "Suggestion" },
    { key: "other", label: "Something else" },
];

export const STATUS_LABELS = { open: "Waiting for support", answered: "Answered", closed: "Closed" };

export function categoriesFor(role) {
    return CATEGORIES.filter((c) => !c.trainerOnly || role === "trainer");
}

export const categoryLabel = (key) => CATEGORIES.find((c) => c.key === key)?.label ?? key;

//Added to every ticket so the administrator knows what the user was using
export function ticketContext(screen) {
    return { platform: Platform.OS, appVersion: Constants.expoConfig?.version ?? "", screen: screen ?? "" };
}