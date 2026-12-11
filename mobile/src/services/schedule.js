import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const saveScheduleTemplateFn = httpsCallable(functions, "saveScheduleTemplate");

//Saves the weekly template; the server creates the slots of the next days from it and returns how many
export async function saveScheduleTemplate({ enabled, rules, daysOff }) {
    const { data } = await saveScheduleTemplateFn({ enabled, rules, daysOff });
    return data.created;
}
