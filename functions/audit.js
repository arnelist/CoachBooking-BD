const { onDocumentUpdatedWithAuthContext, onDocumentWrittenWithAuthContext } = require("firebase-functions/v2/firestore");
const { audit } = require("./lib/audit");

//Changes made straight from the admin panel (the rules allow them only to administrators).
//A signed-in person has authType "unknown" and authId = the user ID; our own functions run as a "service_account" and are audited where they run
exports.auditTrainerChange = onDocumentUpdatedWithAuthContext("trainers/{id}", async (event) => {
    if (event.authType !== "unknown" || !event.authId) return;
    const before = event.data.before.data();
    const after = event.data.after.data();
    //Names of all changed fields; for status and active the old and new value too (they are not personal data)
    const changed = Object.keys(after).filter((k) => k !== "updatedAt" && JSON.stringify(after[k]) !== JSON.stringify(before[k]));
    if (changed.length === 0) return;
    const details = { changed };
    for (const key of ["status", "active"]) {
        if (before[key] !== after[key]) details[key] = { from: before[key], to: after[key] };
    }
    await audit({
        id: event.id, actorId: event.authId, action: "trainer.update",
        targetType: "trainer", targetId: event.params.id, details,
    });
});

exports.auditLocationChange = onDocumentWrittenWithAuthContext("locations/{id}", async (event) => {
    if (event.authType !== "unknown" || !event.authId) return;
    const before = event.data.before.data();
    const after = event.data.after.data();
    const action = !before ? "location.create" : !after ? "location.delete" : "location.update";
    //Only the names of the changed fields, the values are not copied
    const changed = after
        ? Object.keys(after).filter((k) => k !== "updatedAt" && JSON.stringify(after[k]) !== JSON.stringify(before?.[k]))
        : [];
    await audit({
        id: event.id, actorId: event.authId, action,
        targetType: "location", targetId: event.params.id, details: { changed },
    });
});