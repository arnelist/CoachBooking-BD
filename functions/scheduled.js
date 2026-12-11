const { onSchedule } = require("firebase-functions/v2/scheduler");
const { db, STRIPE_SECRET_KEY, REMINDERS, REMINDER_WINDOW_MINUTES, EXPO_RECEIPTS_URL, RECEIPT_DELAY_MINUTES, GMAIL_USER, GMAIL_APP_PASSWORD, COMPLETE_AFTER_HOURS, PACKAGE_PENDING_MINUTES } = require("./lib/config");
const { Timestamp, FieldValue } = require("firebase-admin/firestore");
const { todayInVilnius, deleteDocs, stripe } = require("./lib/helpers");
const { refundReservation } = require("./lib/payments");
const { releaseHold } = require("./lib/holds");
const { closeOffer, offerNext } = require("./lib/waitlist");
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

//Every minute, an offer that was not taken goes to the next client in the queue
exports.expireWaitlistOffers = onSchedule(
    { schedule: "every 1 minutes", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db.collection("waitlist").where("status", "==", "offered")
            .where("offerExpiresAt", "<=", Timestamp.now()).get();
        for (const d of snap.docs) {
            const { timeslotId, clientId } = d.data();
            await closeOffer(timeslotId, clientId, { expiredOnly: true }).catch((e) => console.error("Offer expiry failed", d.id, e));
        }
    }
);

//Every 5 minutes, a time that is free although people are waiting (the trigger failed) is offered now
exports.retryWaitlistOffers = onSchedule(
    { schedule: "every 5 minutes", timeZone: "Europe/Vilnius" },
    async () => {
        const waiting = await db.collection("waitlist").where("status", "==", "waiting").limit(500).get();
        const ids = [...new Set(waiting.docs.map((d) => d.data().timeslotId))];
        if (ids.length === 0) return;
        const slots = await db.getAll(...ids.map((id) => db.doc(`timeslots/${id}`)));
        for (const slot of slots.filter((s) => s.data()?.status === "free")) {
            await offerNext(slot.id).catch((e) => console.error("Waitlist retry failed", slot.id, e));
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
            .where("status", "in", ["cancelled", "trainerNoShow"])
            .where("paymentStatus", "in", ["paid", "credit"]) //a credit that was not returned is retried too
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

//Every hour, close sessions that are over: attended ones (checked in) and ones nobody marked (the trainer forgot). The money stays with the trainer
exports.completeFinishedReservations = onSchedule(
    { schedule: "every 60 minutes", timeZone: "Europe/Vilnius" },
    async () => {
        const cutoff = Timestamp.fromMillis(Date.now() - COMPLETE_AFTER_HOURS * 3600 * 1000);
        const snap = await db.collection("reservations")
            .where("status", "in", ["confirmed", "checkedIn"]).where("endAt", "<=", cutoff).get();
        for (const d of snap.docs) {
            //Re-read inside a transaction: the trainer may have marked it a second ago
            await db.runTransaction(async (tx) => {
                if (!["confirmed", "checkedIn"].includes((await tx.get(d.ref)).data()?.status)) return;
                tx.update(d.ref, { status: "completed", updatedAt: FieldValue.serverTimestamp() });
            }).catch((e) => console.error("Complete failed", d.id, e));
        }
    }
);

//Every night, packages whose time is up are marked as expired. Credits do not roll over
exports.expireCreditPackages = onSchedule(
    { schedule: "every day 03:30", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db
            .collection("creditPackages")
            .where("status", "==", "active")
            .where("expiresAt", "<=", Timestamp.now())
            .get();
        for (const d of snap.docs) {
            await d.ref.update({ status: "expired", updatedAt: FieldValue.serverTimestamp() });
        }
    }
);

//Every 15 min, unpaid packages are cancelled. The payment is cancelled first, so a late payment can't hit a dead package
exports.cancelUnpaidPackages = onSchedule(
    { schedule: "every 15 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const cutoff = Timestamp.fromMillis(Date.now() - PACKAGE_PENDING_MINUTES * 60 * 1000);
        const snap = await db
            .collection("creditPackages")
            .where("status", "==", "pending")
            .where("createdAt", "<=", cutoff)
            .get();
        for (const d of snap.docs) {
            try {
                //A package without a payment was never completed
                if (d.data().paymentIntentId) await stripe().paymentIntents.cancel(d.data().paymentIntentId);
            } catch (e) {
                //Already paid or processing: the webhook activates the package
                console.warn("Could not cancel package payment", d.id, e.message);
                continue;
            }
            await d.ref.update({ status: "expired", updatedAt: FieldValue.serverTimestamp() });
        }
    }
);
