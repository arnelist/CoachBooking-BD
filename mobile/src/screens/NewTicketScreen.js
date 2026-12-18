import { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { createTicket } from "../services/support";
import { categoriesFor } from "../utils/support";
import { authErrorMessage } from "../utils/authErrors";
import { commonStyles } from "../theme/commonStyles";
import KeyboardScroll from "../components/KeyboardScroll";
import { formatDay } from "../utils/dates";

const RECENT_RESERVATIONS = 10;
//For these topics the user may point to a reservation
const WITH_RESERVATION = ["reservation", "payment"];

export default function NewTicketScreen({ navigation, route }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const [category, setCategory] = useState(route.params?.category ?? null); //a dispute opens the form filled in
    const [subject, setSubject] = useState(route.params?.subject ?? "");
    const [message, setMessage] = useState("");
    const [reservations, setReservations] = useState([]);
    const [reservationId, setReservationId] = useState(route.params?.reservationId ?? null);
    const [sending, setSending] = useState(false);

    //The user's own reservations (as a client or as a trainer), the latest ones first
    useEffect(() => {
        const field = profile.role === "trainer" ? "trainerId" : "clientId";
        const q = query(collection(db, "reservations"), where(field, "==", user.uid));
        return onSnapshot(
            q,
            (snap) => setReservations(
                snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .sort((a, b) => b.startAt.toMillis() - a.startAt.toMillis())
                    .slice(0, RECENT_RESERVATIONS)
            ),
            () => setReservations([])
        );
    }, [user.uid, profile.role]);

    const canSend = !!category && subject.trim() !== "" && message.trim() !== "" && !sending;
    const showReservations = WITH_RESERVATION.includes(category) && reservations.length > 0;

    async function handleSend() {
        setSending(true);
        try {
            const { ticketId } = await createTicket({
                category,
                subject: subject.trim(),
                message: message.trim(),
                reservationId: WITH_RESERVATION.includes(category) ? reservationId : null,
                screen: "Help",
            });
            navigation.replace("Ticket", { ticketId });
        } catch (e) {
            Alert.alert("Could not send", authErrorMessage(e));
        } finally {
            setSending(false);
        }
    }

    return (
        <KeyboardScroll contentContainerStyle={styles.container} >
            <Text style={styles.label}>What is it about?</Text>
            <View style={styles.chips}>
                {categoriesFor(profile.role).map((c) => (
                    <Pressable
                        key={c.key}
                        style={[styles.chip, category === c.key && styles.chipActive]}
                        onPress={() => setCategory(c.key)}
                    >
                        <Text style={[styles.chipText, category === c.key && styles.chipTextActive]}>{c.label}</Text>
                    </Pressable>
                ))}
            </View>

            {showReservations && (
                <>
                    <Text style={styles.label}>Which reservation? (optional)</Text>
                    <View style={styles.chips}>
                        {reservations.map((r) => (
                            <Pressable
                                key={r.id}
                                style={[styles.chip, reservationId === r.id && styles.chipActive]}
                                onPress={() => setReservationId(reservationId === r.id ? null : r.id)}
                            >
                                <Text style={[styles.chipText, reservationId === r.id && styles.chipTextActive]}>
                                    {formatDay(r.date)} · {r.startTime}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                </>
            )}

            <Text style={styles.label}>Subject</Text>
            <TextInput
                style={styles.input}
                placeholderTextColor={colors.textFaint}
                placeholder="Short summary"
                value={subject}
                onChangeText={setSubject}
                maxLength={100}
            />

            <Text style={styles.label}>Message</Text>
            <TextInput
                style={[styles.input, styles.multiline]}
                placeholderTextColor={colors.textFaint}
                placeholder="Describe the problem or your request"
                value={message}
                onChangeText={setMessage}
                maxLength={2000}
                multiline
            />

            <Pressable style={[styles.button, !canSend && styles.buttonDisabled]} onPress={handleSend} disabled={!canSend}>
                {sending ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Send</Text>}
            </Pressable>
        </KeyboardScroll>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { padding: 16, gap: 8 },
    label: { color: c.text, fontWeight: "700", marginTop: 8 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text },
    chipTextActive: { color: c.onPrimary, fontWeight: "600" },
    input: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, color: c.text, backgroundColor: c.surface },
    multiline: { minHeight: 120, textAlignVertical: "top" },
    button: { marginTop: 12, backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center" },
});