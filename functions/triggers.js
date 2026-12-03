const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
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