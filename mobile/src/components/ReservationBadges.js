import { useTheme } from "../context/ThemeContext";
import { View, Text, StyleSheet } from "react-native";

const STATUS = {
    confirmed: { label: "Confirmed", tone: "info" },
    checkedIn: { label: "Attended", tone: "success" },
    noShow: { label: "No-show", tone: "danger" },
    cancelled: { label: "Cancelled", tone: "neutral" },
    trainerNoShow: { label: "Trainer no-show", tone: "danger" },
    completed: { label: "Completed", tone: "success" },
};

const PAYMENT = {
    paid: { label: "Paid", tone: "success" },
    refunded: { label: "Refunded", tone: "purple" },
};

const REFUND_PENDING = { label: "Refund pending", tone: "warning" };
const RESCHEDULED = { label: "Rescheduled", tone: "warning" };

function Badge({ label, tone }) {
    const { colors } = useTheme();
    return (
        <View style={[styles.badge, { backgroundColor: colors.badge[tone].bg }]}>
            <Text style={[styles.text, { color: colors.badge[tone].text }]}>{label}</Text>
        </View>
    );
}

export default function ReservationBadges({ reservation, showPayment = true }) {
    const status = STATUS[reservation.status];
    const payment = 
        reservation.status === "cancelled" && reservation.paymentStatus === "paid"
            ? REFUND_PENDING
            : PAYMENT[reservation.paymentStatus];

    return (
        <View style={styles.row}>
            {!!status && <Badge {...status} />}
            {showPayment && !!payment && <Badge {...payment} />}
            {!!reservation.rescheduled && <Badge {...RESCHEDULED} />}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
    text: { fontSize: 12, fontWeight: "600" },
});