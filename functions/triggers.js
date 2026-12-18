const { onDocumentUpdated, onDocumentCreated } = require("firebase-functions/v2/firestore");
const { db, GMAIL_USER, GMAIL_APP_PASSWORD } = require("./lib/config");
const { notify } = require("./lib/notify");
const { sessionDetails, sessionCalendar } = require("./lib/email");
const { FieldValue } = require("firebase-admin/firestore");
const { offerNext } = require("./lib/waitlist");

//Functions that send emails need the mail account
const EMAIL_SECRETS = [GMAIL_USER, GMAIL_APP_PASSWORD];

//A booking was paid: the trainer learns about it, the client gets the confirmation with a calendar file
async function notifyBooked(reservationId, r) {
    await db.doc(`photoAccess/${r.clientId}_${r.trainerId}`).set({
        clientId: r.clientId, trainerId: r.trainerId, createdAt: FieldValue.serverTimestamp(),
    });
    const when = `${r.date} ${r.startTime}`;
    const data = { type: "reservation", reservationId };
    await notify(r.trainerId, {
        id: `booked_${reservationId}`, kind: "reservation",
        title: "New booking", body: `${r.clientName}, ${when}`, data,
    });
    await notify(r.clientId, {
        id: `confirmed_${reservationId}`, kind: "reservation",
        title: "Booking confirmed", body: `${r.trainerName}, ${when}`, data,
        email: {
            subject: "Your booking is confirmed",
            text: `Your training is booked.\n\n${sessionDetails(r)}`,
            ics: sessionCalendar(reservationId, r),
        },
    });
}

//Reservation events notify the other side. event.id makes retried events harmless
//Emails go to the client only: confirmation (with a calendar file), cancellation by the trainer, new time
exports.onReservationChange = onDocumentUpdated({ document: "reservations/{id}", secrets: EMAIL_SECRETS }, async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const reservationId = event.params.id;
    const when = `${after.date} ${after.startTime}`;
    const data = { type: "reservation", reservationId };

    if (before.status === "pending" && after.status === "confirmed") {
        await notifyBooked(reservationId, after);
    }
    //The trainer sees the client's photo only while they have a booking together
    if (["cancelled", "trainerNoShow"].includes(after.status) && before.status !== after.status) {
        const active = await db.collection("reservations").where("clientId", "==", after.clientId)
            .where("trainerId", "==", after.trainerId).where("status", "in", ["confirmed", "checkedIn", "completed", "noShow"]).limit(1).get();
        if (active.empty) await db.doc(`photoAccess/${after.clientId}_${after.trainerId}`).delete();
    }
    if (before.status === "confirmed" && after.status === "cancelled") {
        const byTrainer = !!after.cancelReason;
        const by = after.cancelledBy === "admin" ? "The administrator" : after.trainerName;
        await notify(byTrainer ? after.clientId : after.trainerId, {
            id: `cancelled_${reservationId}`, kind: "reservation",
            title: "Reservation cancelled",
            body: byTrainer ? `${by}: ${after.cancelReason}` : `${after.clientName} cancelled ${when}`,
            data,
            email: byTrainer ? {
                subject: "Your training was cancelled",
                text: `${by} cancelled this session.\nReason: ${after.cancelReason}\n${after.packageId ? "Your credit will be returned." : "Your payment will be refunded."}\n\n${sessionDetails(after)}`,
            } : undefined,
        });
    }
    if (before.status === "confirmed" && after.status === "noShow") {
        await notify(after.clientId, { id: `noshow_${reservationId}`, kind: "reservation",
            title: "Marked as no-show", body: `${after.trainerName}, ${when}`, data });
    }
    if (before.status === "confirmed" && after.status === "trainerNoShow") {
        await notify(after.trainerId, { id: `trainernoshow_${reservationId}`, kind: "reservation",
            title: "No-show reported", body: `${after.clientName} reported that you did not come (${when}). ${after.packageId ? "The credit was returned" : "The payment was refunded"}`, data });
    }
    if (after.status === "confirmed" && (before.date !== after.date || before.startTime !== after.startTime)) {
        await notify(after.clientId, {
            id: `moved_${event.id}`, kind: "reservation",
            title: "New time confirmed", body: `${after.trainerName}: ${when}`, data,
            email: {
                subject: "Your training was moved",
                text: `You accepted the new time. Your session now takes place:\n\n${sessionDetails(after)}`,
                ics: sessionCalendar(reservationId, after),
            },
        });
    }
});

//The admin's decision about a trainer's application
exports.onTrainerReviewed = onDocumentUpdated("trainers/{uid}", async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (before.status === after.status) return;

    const decisions = {
        approved: { title: "Application approved", body: "You can now add timeslots and receive bookings." },
        rejected: { title: "Application rejected", body: after.rejectionReason || "Please contact the administrator." },
    };
    const decision = decisions[after.status];
    if (!decision) return;

    //Account notices have no preference switch, so they are always pushed
    await notify(event.params.uid, {
        id: `application_${event.id}`, kind: "account", ...decision, data: { type: "account" },
    });
});

//Money is back with the client
exports.onPaymentRefunded = onDocumentUpdated("payments/{id}", async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (before.status === "refunded" || after.status !== "refunded") return;

    const reservation = (await db.doc(`reservations/${after.reservationId}`).get()).data();
    if (!reservation) return;
    await notify(reservation.clientId, {
        id: `refund_${event.params.id}`, kind: "reservation",
        title: "Refund issued",
        body: `${(after.amount / 100).toFixed(2)} EUR for ${reservation.date} ${reservation.startTime}`,
        data: { type: "reservation", reservationId: after.reservationId },
    });
});

//Paid with a credit: the reservation is created already confirmed
exports.onReservationCreated = onDocumentCreated({ document: "reservations/{id}", secrets: EMAIL_SECRETS }, async (event) => {
    const r = event.data.data();
    if (r.status === "confirmed") await notifyBooked(event.params.id, r);
});

//A taken time became free again (cancellation, expired hold, rescheduling): the waitlist gets it first
exports.onTimeslotFreed = onDocumentUpdated("timeslots/{id}", async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (["held", "booked", "proposed"].includes(before.status) && after.status === "free") await offerNext(event.params.id);
});

//The admin changed the trainer's name: active records show the new one
exports.onTrainerRenamed = onDocumentUpdated("trainers/{uid}", async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const name = `${after.firstName} ${after.lastName}`;
    if (name === `${before.firstName} ${before.lastName}`) return;

    const now = Date.now();
    const keep = {
        creditPackages: (d) => d.status === "active",
        reservations: (d) => d.endAt.toMillis() > now,
        waitlist: () => true,
        conversations: () => true,
    };
    const writer = db.bulkWriter();
    for (const [collection, isActive] of Object.entries(keep)) {
        const snap = await db.collection(collection).where("trainerId", "==", event.params.uid).get();
        snap.docs.filter((d) => isActive(d.data())).forEach((d) => writer.update(d.ref, { trainerName: name }));
    }
    await writer.close();
});