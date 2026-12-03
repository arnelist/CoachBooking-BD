const { onRequest } = require("firebase-functions/v2/https");
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = require("./lib/config");
const { stripe } = require("./lib/helpers");
const { confirmReservation } = require("./lib/payments");
const { activatePackage } = require("./lib/packages");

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
        const reservationId = intent.metadata?.reservationId;
        const packageId = intent.metadata?.packageId;

        try {
            if (reservationId && event.type === "payment_intent.succeeded") {
                await confirmReservation(intent, reservationId);
            }
            if (packageId && event.type === "payment_intent.succeeded") {
                await activatePackage(packageId, intent);
            }
            res.json({ received: true });
        } catch (e) {
            //Status 500 makes Stripe retry payment
            console.error("Webhook handling failed", event.type, e);
            res.status(500).send("Error");
        }
    }
);
