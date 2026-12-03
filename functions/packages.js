const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { db, STRIPE_SECRET_KEY, CURRENCY, MIN_PAYMENT_CENTS } = require("./lib/config");
const { stripe, requireRole, requireVerifiedEmail, requireText } = require("./lib/helpers");
const { packageOffers, findOffer, customOffer } = require("./lib/packages");
const { enforceRateLimit } = require("./lib/rateLimit");

async function approvedTrainer(trainerId) {
    const trainer = (await db.doc(`trainers/${trainerId}`).get()).data();
    if (!trainer || trainer.status !== "approved" || !trainer.active || !trainer.packagesEnabled) {
        throw new HttpsError("failed-precondition", "This trainer does not sell packages.");
    }
    return trainer;
}

//The app shows prices that the server calculated
exports.getPackageOffers = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    const trainerId = requireText(request.data?.trainerId, "Trainer", 128);
    const trainer = await approvedTrainer(trainerId);
    //With a cart the app also gets the price of the client's own bundle
    const custom = request.data?.cart === undefined ? null : customOffer(trainer.hourlyRateCents, request.data.cart);
    if (request.data?.cart !== undefined && !custom) throw new HttpsError("invalid-argument", "This bundle is not valid.");
    return { offers: packageOffers(trainer.hourlyRateCents), custom };
});

exports.createPackagePurchase = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    const uid = requireRole(request, "client", "Only clients can buy packages.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "createPackagePurchase");
    const trainerId = requireText(request.data?.trainerId, "Trainer", 128);
    const cart = request.data?.cart;

    const trainer = await approvedTrainer(trainerId);
    //Either a ready offer or the client's own cart. The price is always calculated here
    const offer = cart !== undefined
        ? customOffer(trainer.hourlyRateCents, cart)
        : findOffer(trainer.hourlyRateCents, requireText(request.data?.offerKey, "Package", 40));
    if (!offer || offer.priceCents < MIN_PAYMENT_CENTS) {
        throw new HttpsError("invalid-argument", "This package is not available.");
    }

    const packageRef = db.collection("creditPackages").doc();
    try {
        const intent = await stripe().paymentIntents.create(
            {
                amount: offer.priceCents,
                currency: CURRENCY,
                automatic_payment_methods: { enabled: true },
                metadata: { packageId: packageRef.id },
            },
            { idempotencyKey: `package-${packageRef.id}` }
        );
        await packageRef.set({
            clientId: uid, trainerId, trainerName: `${trainer.firstName} ${trainer.lastName}`,
            offerKey: offer.key, credits: offer.credits, initialCredits: offer.credits,
            priceCents: offer.priceCents, fullPriceCents: offer.fullPriceCents,
            status: "pending", paymentIntentId: intent.id,
            createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
        });
        return { packageId: packageRef.id, clientSecret: intent.client_secret };
    } catch (e) {
        console.error("Could not create package payment", e);
        throw new HttpsError("unavailable", "Payment service is unavailable. Please try again later.");
    }
});

//The trainer switches package sales on or off. Packages that are already bought stay valid
exports.setPackagesEnabled = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can change this.");
    if (typeof request.data?.enabled !== "boolean") {
        throw new HttpsError("invalid-argument", "Enabled must be true or false.");
    }
    const trainerRef = db.doc(`trainers/${uid}`);
    const trainer = (await trainerRef.get()).data();
    if (!trainer || trainer.status !== "approved") {
        throw new HttpsError("failed-precondition", "Only approved trainers can sell packages.");
    }
    await trainerRef.update({ packagesEnabled: request.data.enabled, updatedAt: FieldValue.serverTimestamp() });
    return { ok: true };
});
