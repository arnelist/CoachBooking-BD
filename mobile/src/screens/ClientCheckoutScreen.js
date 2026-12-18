import { useReservation } from "../hooks/useReservation";
import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from "react";
import { View, Text, Pressable, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { useStripe } from "@stripe/stripe-react-native";
import { paymentSheetParams } from "../utils/stripe";
import { cancelPendingReservation } from "../services/reservations";
import { formatPrice } from "../utils/price";
import { commonStyles } from "../theme/commonStyles";
import { formatDay } from "../utils/dates";

//ms -> m:ss
function formatCountdown(ms) {
    const seconds = Math.ceil(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ClientCheckoutScreen({ route, navigation }) {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { reservationId, clientSecret } = route.params;
    const { initPaymentSheet, presentPaymentSheet } = useStripe();
    const reservation = useReservation(reservationId);
    const [now, setNow] = useState(Date.now());
    const [sheetReady, setSheetReady] = useState(false);
    const [paying, setPaying] = useState(false);


    //Timer
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    //Stripe payment form, card data -> only to stripe
    useEffect(() => {
        if (!clientSecret) return; //paid with a credit, nothing to pay
        initPaymentSheet(paymentSheetParams(clientSecret, colors, isDark)).then(({ error }) => {
            if (error) Alert.alert("Payment unavailable", error.message);
            else setSheetReady(true);
        });
    }, [clientSecret, initPaymentSheet, isDark, colors]);

    const isPending = reservation?.status === "pending";
    const isConfirmed = reservation?.status === "confirmed";

    //Server confirmed or annulled - stop waiting
    useEffect(() => {
        if (!isPending) setPaying(false);
    }, [isPending]);

    //Leaving w/o paying, timeslot frees up
    useEffect(() => {
        if (!isPending) return;
        return navigation.addListener("beforeRemove", () => {
            cancelPendingReservation(reservationId).catch(() => {});
        });
    }, [navigation, isPending, reservationId]);

    //Stripe
    async function handlePay() {
        setPaying(true);
        const {error} = await presentPaymentSheet();
        if (error) {
            setPaying(false);
            if (error.code !== "Canceled") Alert.alert("Payment failed", error.message);
        }
    }
    
    if (reservation === undefined) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    if (reservation === null) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>Reservation not found.</Text>
            </View>
        );
    }

    if (isConfirmed) {
        return (
            <View style={styles.center}>
                <Text style={styles.successTitle}>Booking confirmed</Text>
                <Text style={styles.muted}>
                    {reservation.trainerName} · {formatDay(reservation.date)} · {reservation.startTime}–{reservation.endTime}
                </Text>
                <Pressable style={[styles.button, styles.fullWidth]} onPress={() => navigation.popToTop()}>
                    <Text style={styles.buttonText}>Done</Text>
                </Pressable>
            </View>
        );
    }

    if (reservation.status === "cancelled") {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>This reservation was cancelled.</Text>
                <Pressable style={[styles.button, styles.fullWidth]} onPress={() => navigation.popToTop()}>
                    <Text style={styles.buttonText}>Done</Text>
                </Pressable>
            </View>
        );
    }
    
    const remaining = isPending ? Math.max(0, reservation.holdExpiresAt.toMillis() - now) : 0;
    const canPay = isPending && remaining > 0 && sheetReady && !paying;

    return (
        <View style={styles.screen}>
            <View style={styles.container}>
                <View style={styles.card}>
                    <Row label="Trainer" value={reservation.trainerName} />
                    <Row label="Location" value={reservation.locationName} />
                    <Row label="Date" value={formatDay(reservation.date)} />
                    <Row label="Time" value={`${reservation.startTime}–${reservation.endTime}`} />
                    <Row label="Hourly Rate" value={formatPrice(reservation.hourlyRateCents) + " / hour"} />
                    <Row label="Length" value={reservation.durationMinutes + " min"} />
                </View>

                {paying ? (
                    <Text style={styles.muted}>Confirming payment...</Text>
                ) : isPending && remaining > 0 ? (
                    <Text style={styles.muted}>
                        This time is reserved for you for <Text style={styles.bold}>{formatCountdown(remaining)}</Text>.
                    </Text>
                ) : (
                    <Text style={styles.error}>Reservation time has expired. Please choose the time again.</Text>
                )}
            </View>

            <View style={styles.footer}>
                <Pressable
                    style={[styles.button, !canPay && styles.buttonDisabled]}
                    onPress={handlePay}
                    disabled={!canPay}
                >
                    {paying ? (
                        <ActivityIndicator color={colors.onPrimary}/>
                    ) : (
                        <Text style={styles.buttonText}>Pay {formatPrice(reservation.priceCents)}</Text>
                    )}
                </Pressable>
                <Pressable style={styles.secondary} onPress={() => navigation.goBack()} disabled={paying}>
                    <Text style={styles.secondaryText}>{isPending ? "Cancel" : "Back"}</Text>
                </Pressable>
            </View>
        </View>
    );
}

function Row({ label, value }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <View style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
    container: { flex: 1, padding: 16, gap: 12 },
    card: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
        gap: 12,
    },
    row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
    label: { color: c.textMuted },
    value: { fontWeight: "600", color: c.text, flexShrink: 1, textAlign: "right" },
    muted: { color: c.textMuted, textAlign: "center" },
    bold: { fontWeight: "700", color: c.text },
    successTitle: { fontSize: 22, fontWeight: "700", color: c.text },
    footer: {
        padding: 16,
        gap: 8,
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
    },
    fullWidth: { alignSelf: "stretch", marginTop: 8 },
    secondary: { padding: 12, alignItems: "center" },
    secondaryText: { color: c.text, fontWeight: "600", fontSize: 16 },
});