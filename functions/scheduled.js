const { onSchedule } = require("firebase-functions/v2/scheduler");
const { db, STRIPE_SECRET_KEY, REMINDERS, REMINDER_WINDOW_MINUTES, EXPO_RECEIPTS_URL, RECEIPT_DELAY_MINUTES, GMAIL_USER, GMAIL_APP_PASSWORD } = require("./lib/config");
const { Timestamp } = require("firebase-admin/firestore");
const { todayInVilnius, deleteDocs } = require("./lib/helpers");
const { refundReservation } = require("./lib/payments");
const { releaseHold } = require("./lib/holds");
const { notify } = require("./lib/notify");
const { sessionDetails } = require("./lib/email");

//Every 5 min, free up timeslots where reservation timed out
exports.releaseExpiredHolds = onSchedule(
    { schedule: "every 5 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const snap = await db
            .collection("reservations")
            .where("status", "==", "pending")
            .where("holdExpiresAt", "<=", Timestamp.now())
            .get();
        //One failing document must not stop the others
        for (const d of snap.docs) {
            await releaseHold(d.id, "timeout").catch((e) => console.error("Release failed", d.id, e));
        }
    }
);

//Delete past days' free timeslots
exports.deletePastFreeSlots = onSchedule(
    { schedule: "every day 03:00", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db
            .collection("timeslots")
            .where("status", "==", "free")
            .where("date", "<", todayInVilnius())
            .get();
        await deleteDocs(snap.docs);
    }
);

exports.retryRefunds = onSchedule(
    { schedule: "every 30 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const snap = await db
            .collection("reservations")
            .where("status", "==", "cancelled")
            .where("paymentStatus", "==", "paid")
            .get();
        for (const d of snap.docs) {
            await refundReservation(d.id).catch((e) => console.error("Refund retry failed", d.id, e));
        }
    }
);

//Every 15 min, remind both sides about trainings that start in about 24 h and 2 h
exports.sendReminders = onSchedule(
    { schedule: "every 15 minutes", timeZone: "Europe/Vilnius", secrets: [GMAIL_USER, GMAIL_APP_PASSWORD] },
    async () => {
        const now = Date.now();
        for (const { hours, text, email } of REMINDERS) {
            const to = now + hours * 3600 * 1000;
            const from = to - REMINDER_WINDOW_MINUTES * 60 * 1000;
            const snap = await db
                .collection("reservations")
                .where("status", "==", "confirmed")
                .where("startAt", ">", Timestamp.fromMillis(from))
                .where("startAt", "<=", Timestamp.fromMillis(to))
                .get();

            for (const d of snap.docs) {
                const r = d.data();
                const id = `reminder_${hours}_${d.id}_${r.startAt.toMillis()}`;
                const data = { type: "reservation", reservationId: d.id };
                //One failing notification must not stop the others
                await Promise.all([
                    notify(r.clientId, { id, kind: "reminder", title: "Training reminder",
                        body: `${r.trainerName}, ${text} (${r.date} ${r.startTime})`, data,
                        email: email ? { subject: "Training reminder", text: `Your training is ${text}.\n\n${sessionDetails(r)}` } : undefined }),
                    notify(r.trainerId, { id, kind: "reminder", title: "Training reminder",
                        body: `${r.clientName}, ${text} (${r.date} ${r.startTime})`, data }),
                ]).catch((e) => console.error("Reminder failed", d.id, e));
            }
        }
    }
);

//Every 30 min, ask Expo what happened to the pushes sent earlier. Removes devices that no longer exist
exports.checkPushReceipts = onSchedule(
    { schedule: "every 30 minutes", timeZone: "Europe/Vilnius" },
    async () => {
        const cutoff = Timestamp.fromMillis(Date.now() - RECEIPT_DELAY_MINUTES * 60 * 1000);
        const pending = await db.collection("pushReceipts").where("createdAt", "<=", cutoff).limit(1000).get();
        if (pending.empty) return;

        const response = await fetch(EXPO_RECEIPTS_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ ids: pending.docs.map((d) => d.id) }),
        });
        if (!response.ok) throw new Error(`Expo receipts answered ${response.status}`);
        const { data: receipts } = await response.json(); //keyed by ticket ID

        for (const d of pending.docs) {
            const receipt = receipts[d.id];
            if (!receipt) continue; //not ready yet, asked again next time
            if (receipt.status === "error") {
                console.warn("Push receipt error", d.data().uid, receipt.message, receipt.details);
                if (receipt.details?.error === "DeviceNotRegistered") {
                    await db.doc(`users/${d.data().uid}/devices/${d.data().deviceId}`).delete();
                }
            }
            await d.ref.delete();
        }
    }
);
