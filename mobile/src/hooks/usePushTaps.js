import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { openNotification } from "../services/notifications";

//Tapping a push (app in background) or starting the app from a push opens the right screen
export function usePushTaps(enabled) {
    useEffect(() => {
        if (!enabled) return;
        const open = (response) => response && openNotification(response.notification.request.content.data);
        const sub = Notifications.addNotificationResponseReceivedListener(open);
        Notifications.getLastNotificationResponseAsync().then(open);
        return () => sub.remove();
    }, [enabled]);
}
