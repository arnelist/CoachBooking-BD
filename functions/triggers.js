const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { db } = require("./lib/config");
const { notify } = require("./lib/notify");

//Reservation events notify the other side. event.id makes retried events harmless
exports.onReservationChange = onDocumentUpdated("reservations/{id}", async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const reservationId = event.params.id;
    const when = `${after.date} ${after.startTime}`;
    const data = { type: "reservation", reservationId };

    if (before.status === "pending" && after.status === "confirmed") {
        await notify(after.trainerId, {
            id: `booked_${reservationId}`, kind: "reservation",
            title: "New booking", body: `${after.clientName}, ${when}`, data,
        });
    }
    if (before.status === "confirmed" && after.status === "cancelled") {
        const byTrainer = !!after.cancelReason;
        await notify(byTrainer ? after.clientId : after.trainerId, {
            id: `cancelled_${reservationId}`, kind: "reservation",
            title: "Reservation cancelled",
            body: byTrainer ? `${after.trainerName}: ${after.cancelReason}` : `${after.clientName} cancelled ${when}`,
            data,
        });
    }
    if (after.status === "confirmed" && (before.date !== after.date || before.startTime !== after.startTime)) {
        await notify(after.clientId, {
            id: `moved_${event.id}`, kind: "reservation",
            title: "Training moved", body: `${after.trainerName}: new time ${when}`, data,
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
