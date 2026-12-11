import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { httpsCallable } from "firebase/functions";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, functions } from "./firebase";
import { navigationRef } from "../navigation/navigationRef";

const registerFn = httpsCallable(functions, "registerPushToken");
const unregisterFn = httpsCallable(functions, "unregisterPushToken");

//Show notifications while the app is open (sound must stay on, otherwise Android hides the banner)
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
    }),
});

let currentToken = null;

export async function registerForPush() {
    if (Platform.OS === "android") {
        //Channel must exist before permission is requested (Android 13+)
        await Notifications.setNotificationChannelAsync("default", {
            name: "General",
            importance: Notifications.AndroidImportance.MAX,
        });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return null; //app works without push

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await registerFn({ token, platform: Platform.OS });
    currentToken = token;
    return token;
}

export async function unregisterFromPush() {
    if (!currentToken) return;
    await unregisterFn({ token: currentToken });
    currentToken = null;
}

//Opens the screen a notification is about
export function openNotification(data) {
    if (data?.type === "message" && navigationRef.isReady()) {
        //initial: false keeps the conversation list under the chat, so there is a screen to go back to
        navigationRef.navigate("Messages", {
            screen: "Chat",
            params: { conversationId: data.conversationId },
            initial: false,
        });
    }
    if (data?.type === "ticket" && navigationRef.isReady()) {
        navigationRef.navigate("Profile", { screen: "Ticket", params: { ticketId: data.ticketId }, initial: false });
    }
    if (data?.type === "reservation" && navigationRef.isReady()) navigationRef.navigate("Reservations");
}

//Switches one kind of push on or off. The notification still appears in the inbox, only the push is skipped
export const setPushPref = (uid, kind, enabled) =>
    updateDoc(doc(db, "users", uid), { [`pushPrefs.${kind}`]: enabled, updatedAt: serverTimestamp() });

//Switches the email notifications on or off (the choice covers all kinds of email)
export const setEmailPref = (uid, enabled) =>
    updateDoc(doc(db, "users", uid), { emailNotifications: enabled, updatedAt: serverTimestamp() });
