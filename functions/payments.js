const { onRequest } = require("firebase-functions/v2/https");
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = require("./lib/config");
const { stripe } = require("./lib/helpers");
const { confirmReservation } = require("./lib/payments");
const { activatePackage } = require("./lib/packages");
const { audit } = require("./lib/audit");
const { db } = require("./lib/config");

//Stripe reports payment result
exports.stripeWebhook = onRequest(
    { secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET] },
    async (req, res) => {
        let event;
        try {
            event = stripe().webhooks.constructEvent(
                req.rawBody,
                req.headers["stripe-signature"],
                STRIPE_WEBHOOK_SECRET.value()
            );
        } catch (e) {
            console.warn("Invalid webhook signature", e.message);
            res.status(400).send("Invalid signature");
            return;
        }

        const intent = event.data.object;
        //A dispute is only recorded (IDs), the administrator handles it in the Stripe dashboard
        if (event.type === "charge.dispute.created") {
            await audit({ id: `stripe_${event.id}`, actorId: "stripe", action: "payment.dispute", targetType: "payment", targetId: String(intent.payment_intent) }).catch(() => {});
            res.json({ received: true });
            return;
        }
        const reservationId = intent.metadata?.reservationId;
        const packageId = intent.metadata?.packageId;

        try {
            if (reservationId && event.type === "payment_intent.succeeded") {
                await confirmReservation(intent, reservationId);
            }
            if (packageId && event.type === "payment_intent.succeeded") {
                await activatePackage(packageId, intent);
            }
            if (event.type === "payment_intent.payment_failed") {
                //Events can arrive out of order: only a payment that is still pending can fail
                const ref = db.doc(`payments/${intent.id}`);
                await db.runTransaction(async (tx) => {
                    if ((await tx.get(ref)).data()?.status === "pending") tx.update(ref, { status: "failed" });
                });
            }
            res.json({ received: true });
        } catch (e) {
            //Status 500 makes Stripe retry payment
            console.error("Webhook handling failed", event.type, e);
            res.status(500).send("Error");
        }
    }
);
