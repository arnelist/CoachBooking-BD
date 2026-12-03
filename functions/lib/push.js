const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, EXPO_PUSH_URL, EXPO_PUSH_BATCH } = require("./config");

//Sends a push to every device of the user. Never throws: a failed push must not break the action that caused it
async function sendPush(uid, kind, { title, body, data = {} }) {
    try {
        const user = (await db.doc(`users/${uid}`).get()).data();
        if (user?.pushPrefs?.[kind] === false) return; //user switched this kind off

        const devices = await db.collection(`users/${uid}/devices`).get();
        const messages = devices.docs.map((d) => ({
            to: d.data().token, title, body, data, sound: "default", channelId: "default",
        }));

        for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH) {
            const response = await fetch(EXPO_PUSH_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(messages.slice(i, i + EXPO_PUSH_BATCH)),
            });
            if (!response.ok) throw new Error(`Expo push service answered ${response.status}`);

            //Tickets come back in order of messages, so dead token can be removed
            const { data: tickets } = await response.json();
            await Promise.all(tickets.map((ticket, k) => {
                if (ticket.status !== "error") return null;
                console.warn("Push ticket error", uid, kind, ticket.message, ticket.details);
                return ticket.details?.error === "DeviceNotRegistered" ? devices.docs[i + k].ref.delete() : null;
            }));

            //Accepted pushes are checked again later, see checkPushReceipts
            await Promise.all(tickets.map((ticket, k) => ticket.status === "ok"
                ? db.doc(`pushReceipts/${ticket.id}`).set({
                    uid,
                    deviceId: devices.docs[i + k].id,
                    createdAt: FieldValue.serverTimestamp(),
                    deleteAt: Timestamp.fromMillis(Date.now() + 2 * 24 * 3600 * 1000), //Expo keeps receipts for a day
                })
                : null));
        }
    } catch (e) {
        console.error("Push failed", uid, kind, e);
    }
}

module.exports = { sendPush };