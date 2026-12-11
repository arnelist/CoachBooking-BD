const { db, CURRENCY, SLOT_DURATIONS, PACKAGE_SIZES, PACKAGE_DISCOUNT_PERCENT, BUNDLE_SETS, BUNDLE_DISCOUNT_PERCENT, PACKAGE_VALID_DAYS, PACKAGE_RETURN_DAYS, CUSTOM_BUNDLE_MAX_SESSIONS, CUSTOM_BUNDLE_DISCOUNTS, DAY_MS } = require("./config");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { stripe } = require("./helpers");

//Price of one session of the given length. The same formula is used for card bookings and for packages
const sessionPriceCents = (hourlyRateCents, minutes) => Math.floor((hourlyRateCents * minutes + 30) / 60);

//credits is { "60": 10 }: how many sessions of each duration the package holds
function makeOffer(key, credits, hourlyRateCents, discountPercent) {
    const fullPriceCents = Object.entries(credits)
        .reduce((sum, [minutes, count]) => 
            sum + sessionPriceCents(hourlyRateCents, parseInt(minutes)) * count, 0);
    const priceCents = Math.round(fullPriceCents * (100 - discountPercent) / 100);
    return { key, credits, fullPriceCents, priceCents, discountPercent };
}

//Every package a trainer can sell at the current hourly rate. The server calculates it, the app never sends a price
function packageOffers(hourlyRateCents) {
    const offers = [];
    for (const minutes of SLOT_DURATIONS) {
        for (const size of PACKAGE_SIZES) {
            offers.push(makeOffer(`single_${minutes}_${size}`, { [minutes]: size }, hourlyRateCents, PACKAGE_DISCOUNT_PERCENT));
        }
    }
    for (const sets of BUNDLE_SETS) {
        const credits = Object.fromEntries(SLOT_DURATIONS.map((minutes) => [minutes, sets]));
        offers.push(makeOffer(`bundle_${sets}`, credits, hourlyRateCents, BUNDLE_DISCOUNT_PERCENT));
    }
    return offers;
}

const findOffer = (hourlyRateCents, key) => packageOffers(hourlyRateCents).find((o) => o.key === key);

//The client's own bundle: cart is { "30": 2, "60": 6 }. Returns null when the cart is not valid.
//The discount depends on the total number of sessions (the biggest matching step of the table)
function customOffer(hourlyRateCents, cart) {
    if (!cart || typeof cart !== "object" || Array.isArray(cart)) return null;
    const credits = {};
    let total = 0;
    for (const [minutes, count] of Object.entries(cart)) {
        if (String(Number(minutes)) !== minutes || !SLOT_DURATIONS.includes(Number(minutes)) || !Number.isInteger(count) || count < 0) return null;
        if (count > 0) credits[minutes] = count;
        total += count;
    }
    if (total < 1 || total > CUSTOM_BUNDLE_MAX_SESSIONS) return null;
    const discount = CUSTOM_BUNDLE_DISCOUNTS.find((d) => total >= d.min)?.percent ?? 0;
    return makeOffer("custom", credits, hourlyRateCents, discount);
}

//Payment succeeded: credits become usable. Safe to call again (Stripe retries webhooks)
async function activatePackage(packageId, intent) {
    const ref = db.doc(`creditPackages/${packageId}`);
    const ledger = db.collection("creditLedger").doc(`grant_${packageId}`);
    //Money that cannot become credits (no such package, a wrong amount, a package that was cancelled meanwhile) is returned.
    //A package that was granted before is a repeated webhook and changes nothing
    const refundIt = await db.runTransaction(async (tx) => {
        const pkg = (await tx.get(ref)).data();
        if ((await tx.get(ledger)).exists) return false;
        if (!pkg || pkg.status !== "pending") return true;
        if (intent.amount !== pkg.priceCents || intent.currency !== CURRENCY) return true;
        tx.update(ref, {
            status: "active",
            paidAt: FieldValue.serverTimestamp(),
            expiresAt: Timestamp.fromMillis(Date.now() + PACKAGE_VALID_DAYS * DAY_MS),
            updatedAt: FieldValue.serverTimestamp(),
        });
        //The ledger is never edited. Fixed ID makes a second grant impossible
        tx.create(ledger, {
            packageId, clientId: pkg.clientId, trainerId: pkg.trainerId,
            type: "granted", credits: pkg.credits, createdAt: FieldValue.serverTimestamp(),
        });
        return false;
    });
    if (refundIt) await stripe().refunds.create({ payment_intent: intent.id }, { idempotencyKey: `refund-${intent.id}` });
}

//A cancelled session gives its credit back. Safe to call twice: the ledger entry has a fixed ID
async function returnCredit(reservationId) {
    const reservationRef = db.doc(`reservations/${reservationId}`);
    await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation || reservation.paymentStatus !== "credit") return; //already returned or not a credit
        const packageRef = db.doc(`creditPackages/${reservation.packageId}`);
        const pkg = (await tx.get(packageRef)).data();
        if (!pkg) return;

        //Credit of an expired package would be lost, so the package lives a bit longer
        const minExpiry = Date.now() + PACKAGE_RETURN_DAYS * DAY_MS;
        tx.update(packageRef, {
            [`credits.${reservation.durationMinutes}`]: FieldValue.increment(1),
            status: "active",
            expiresAt: Timestamp.fromMillis(Math.max(pkg.expiresAt.toMillis(), minExpiry)),
            updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.doc(`creditLedger/returned_${reservationId}`), {
            packageId: reservation.packageId, clientId: reservation.clientId, trainerId: reservation.trainerId,
            reservationId, type: "returned", minutes: reservation.durationMinutes,
            createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(reservationRef, { paymentStatus: "creditReturned", updatedAt: FieldValue.serverTimestamp() });
    });
}

//Unused credits go back as money, in proportion to the minutes left. Used when the client is not at fault
//(the trainer is removed). Returns the refunded amount in cents; a retry is safe (same Stripe idempotency key)
async function refundPackage(packageId) {
    const ref = db.doc(`creditPackages/${packageId}`);
    const pkg = (await ref.get()).data();
    if (!pkg || pkg.status !== "active") return 0; //pending, expired, or already settled

    const minutes = (credits) => Object.entries(credits).reduce((sum, [m, n]) => sum + Number(m) * n, 0);
    const amountCents = Math.floor(pkg.priceCents * minutes(pkg.credits) / minutes(pkg.initialCredits));
    if (amountCents > 0) {
        await stripe().refunds.create(
            { payment_intent: pkg.paymentIntentId, amount: amountCents },
            { idempotencyKey: `package-refund-${packageId}` }
        );
    }

    const batch = db.batch();
    batch.update(ref, {
        status: amountCents > 0 ? "refunded" : "closed",
        refundedCents: amountCents,
        updatedAt: FieldValue.serverTimestamp(),
    });
    batch.create(db.doc(`creditLedger/refunded_${packageId}`), {
        packageId, clientId: pkg.clientId, trainerId: pkg.trainerId,
        type: "refunded", amountCents, credits: pkg.credits, createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return amountCents;
}

module.exports = { sessionPriceCents, packageOffers, findOffer, customOffer, activatePackage, returnCredit, refundPackage };
