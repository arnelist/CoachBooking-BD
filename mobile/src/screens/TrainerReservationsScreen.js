import { useTheme } from "../context/ThemeContext";
import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, FlatList, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import DayPicker from "../components/DayPicker";
import Select from "../components/Select";
import ReservationBadges from "../components/ReservationBadges";
import { formatDay, getNextDays } from "../utils/dates";
import { authErrorMessage } from "../utils/authErrors";
import { openConversation } from "../services/chat";
import { useConversations } from "../hooks/useConversations";
import Avatar from "../components/Avatar";
import { commonStyles } from "../theme/commonStyles";

//pending and expired are unfinished bookings, the Schedule tab shows them as "Payment pending"
const VISIBLE = ["confirmed", "checkedIn", "noShow", "cancelled", "trainerNoShow", "completed"];

const STATUS_OPTIONS = [
    { value: "all", label: "Status: all" },
    { value: "confirmed", label: "Confirmed" },
    { value: "checkedIn", label: "Attended" },
    { value: "noShow", label: "No-show" },
    { value: "cancelled", label: "Cancelled" },
    { value: "trainerNoShow", label: "Trainer no-show" },
    { value: "completed", label: "Completed" },
];

//New messages can be sent only for an active paid reservation (the server checks it too)
const isChatActive = (r, now) => ["confirmed", "checkedIn"].includes(r.status) && r.endAt.toMillis() > now;

export default function TrainerReservationsScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const { conversations } = useConversations(user.uid, profile.role);
    //Reservations that already have a chat with messages
    const chatIds = useMemo(() => new Set(conversations.map((c) => c.id)), [conversations]);
    const days = useMemo(() => getNextDays(7), []);
    const [selectedDay, setSelectedDay] = useState(days[0].key);
    const [status, setStatus] = useState("all");
    const [reservations, setReservations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [openingChatId, setOpeningChatId] = useState(null);

    //Real-time, client cancellations appear immediately
    useEffect(() => {
        setLoading(true);
        setError("");
        const q = query(
            collection(db, "reservations"),
            where("trainerId", "==", user.uid),
            where("date", "==", selectedDay)
        );
        return onSnapshot(
            q,
            (snap) => {
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .filter((r) => VISIBLE.includes(r.status))
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));
                setReservations(list);
                setLoading(false);
            },
            (e) => {
                setError(authErrorMessage(e));
                setLoading(false);
            }
        );
    }, [user.uid, selectedDay]);

    //Server creates the conversation if needed, then the Messages tab opens it
    async function handleMessage(id) {
        setOpeningChatId(id);
        try {
            const conversationId = await openConversation(id);
            navigation.navigate("Messages", { screen: "Chat", params: { conversationId }, initial: false });
        } catch (e) {
            Alert.alert("Could not open chat", authErrorMessage(e));
        } finally {
            setOpeningChatId(null);
        }
    }

    const list = status === "all" ? reservations : reservations.filter((r) => r.status === status);
    const now = Date.now();

    return (
        <FlatList
            data={loading ? [] : list}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
                <View style={styles.header}>
                    <DayPicker days={days} value={selectedDay} onChange={setSelectedDay} />
                    <Select options={STATUS_OPTIONS} value={status} onChange={setStatus} />
                </View>
            }
            ListEmptyComponent={
                loading ? (
                    <ActivityIndicator />
                ) : (
                    <Text style={styles.muted}>{error || "No reservations on this day."}</Text>
                )
            }
            renderItem={({ item }) => {
                const canEdit = item.status === "confirmed" && item.startAt.toMillis() > now;
                const canCheckIn = item.status === "confirmed" && item.date === days[0].key;
                return (
                    <View style={styles.card}>
                        <View style={styles.person}>
                            <Avatar uid={item.clientId} name={item.clientName} size={36} />
                            <Text style={[styles.title, styles.personText]}>
                                {item.startTime}–{item.endTime} · {item.clientName}
                            </Text>
                        </View>
                        <ReservationBadges reservation={item} showPayment={false} />
                        {!!item.cancelReason && (
                            <Text style={styles.subtitle}>Reason: {item.cancelReason}</Text>
                        )}
                        {!!item.proposal && item.status === "confirmed" && (
                            <Text style={styles.subtitle}>
                                Waiting for the client: {formatDay(item.proposal.date)} · {item.proposal.startTime}–{item.proposal.endTime}
                            </Text>
                        )}

                        {(canEdit || canCheckIn) && (
                            <View style={styles.actions}>
                                {canEdit && (
                                    <>
                                        {!item.proposal && (
                                            <Pressable
                                                style={styles.outline}
                                                onPress={() => navigation.navigate("Reschedule", { reservationId: item.id })}
                                            >
                                                <Text style={styles.outlineText}>Propose a new time</Text>
                                            </Pressable>
                                        )}
                                        <Pressable
                                            style={styles.outline}
                                            onPress={() => navigation.navigate("CancelReservation", { reservationId: item.id })}
                                        >
                                            <Text style={styles.outlineText}>Cancel</Text>
                                        </Pressable>
                                    </>
                                )}
                                {canCheckIn && (
                                    <Pressable
                                        style={[styles.outline, styles.dark]}
                                        onPress={() => navigation.navigate("CheckIn", { reservationId: item.id })}
                                    >
                                        <Text style={[styles.outlineText, styles.darkText]}>Check in</Text>
                                    </Pressable>
                                )}
                            </View>
                        )}

                        {/* Write to an active reservation, or read the history of a finished or cancelled one */}
                        {(isChatActive(item, now) || chatIds.has(item.id)) && (
                            <Pressable
                                style={[styles.messageButton, openingChatId !== null && styles.disabled]}
                                onPress={() => handleMessage(item.id)}
                                disabled={openingChatId !== null}
                            >
                                {openingChatId === item.id ? (
                                    <ActivityIndicator />
                                ) : (
                                    <Text style={styles.outlineText}>
                                        {isChatActive(item, now) ? "Message client" : "View messages"}
                                    </Text>
                                )}
                            </Pressable>
                        )}
                    </View>
                );
            }}
        />
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    list: { padding: 16, gap: 10 },
    header: { gap: 10, marginBottom: 2 },
    muted: { color: c.textMuted, textAlign: "center", marginTop: 24 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    outline: {
        flexGrow: 1,
        minWidth: 100,
        borderWidth: 1,
        borderColor: c.primary,
        borderRadius: 8,
        padding: 12,
        alignItems: "center",
    },
    outlineText: { fontWeight: "600", color: c.text },
    messageButton: {
        borderWidth: 1,
        borderColor: c.primary,
        borderRadius: 8,
        padding: 12,
        alignItems: "center",
        marginTop: 4,
    },
    dark: { backgroundColor: c.primary },
    darkText: { color: c.onPrimary },
    person: { flexDirection: "row", alignItems: "center", gap: 12 }, 
    personText: { flex: 1 }
});