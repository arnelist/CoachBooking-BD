import { useTheme } from "../context/ThemeContext";
import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, FlatList, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import * as Location from "expo-location";
import { cancelReservation, reportTrainerNoShow } from "../services/reservations";
import { openConversation } from "../services/chat";
import { useConversations } from "../hooks/useConversations";
import ReservationBadges from "../components/ReservationBadges";
import { formatPrice } from "../utils/price";
import { authErrorMessage } from "../utils/authErrors";
import { toDateKey } from "../utils/dates";
import Avatar from "../components/Avatar";
import { useMyReviews } from "../hooks/useMyReviews";
import Stars from "../components/Stars";

const CANCEL_HOURS = 24;
//Same as TRAINER_NO_SHOW_AFTER_MINUTES on the server
const TRAINER_NO_SHOW_MINUTES = 15;
//pending and expired are unfinished bookings, not shown to the client
const VISIBLE = ["confirmed", "checkedIn", "noShow", "cancelled", "trainerNoShow", "completed"];

//New messages can be sent only for an active paid reservation (the server checks it too)
const isChatActive = (r, now) => ["confirmed", "checkedIn"].includes(r.status) && r.endAt.toMillis() > now;

//What the client gets back: a credit-paid session returns the credit, a card-paid one the money
const refundText = (r) =>
    r.packageId ? "Your credit will be returned." : `${formatPrice(r.priceCents)} will be refunded to your card.`;

export default function ClientReservationsScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const { conversations } = useConversations(user.uid, profile.role);
    const reviews = useMyReviews(user.uid) ?? {};

    //Reservations that already have a chat with messages
    const chatIds = useMemo(() => new Set(conversations.map((c) => c.id)), [conversations]);
    const [reservations, setReservations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [tab, setTab] = useState("upcoming");
    const [now, setNow] = useState(Date.now());
    const [cancellingId, setCancellingId] = useState(null);
    const [openingChatId, setOpeningChatId] = useState(null);
    const [reportingId, setReportingId] = useState(null);

    //Real-time, status changes from the server appear instantly
    useEffect(() => {
        const q = query(collection(db, "reservations"), where("clientId", "==", user.uid));
        return onSnapshot(
            q,
            (snap) => {
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .filter((r) => VISIBLE.includes(r.status));
                setReservations(list);
                setLoading(false);
            },
            (e) => {
                setError(authErrorMessage(e));
                setLoading(false);
            }
        );
    }, [user.uid]);

    //once per minute: finished trainings move to Past, Cancel hides after 24hrs
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60 * 1000);
        return () => clearInterval(timer);
    }, []);

    const list = useMemo(() => {
        const upcoming = tab === "upcoming";
        return reservations
            .filter((r) => r.endAt.toMillis() > now === upcoming)
            .sort((a, b) => 
                upcoming
                    ? a.startAt.toMillis() - b.startAt.toMillis()
                    : b.startAt.toMillis() - a.startAt.toMillis()
            );
    }, [reservations, tab, now]);

    function canCancel(r) {
        return r.status === "confirmed" && r.startAt.toMillis() - now >= CANCEL_HOURS * 3600 * 1000;
    }

    const today = toDateKey(new Date(now));

    function canReportNoShow(r) {
        return r.status === "confirmed" && now >= r.startAt.toMillis() + TRAINER_NO_SHOW_MINUTES * 60 * 1000;
    }

    function confirmNoShow(r) {
        Alert.alert(
            "Trainer did not come?",
            `${r.date}, ${r.startTime} with ${r.trainerName}.\nYou must be at the gym. ${refundText(r)}`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Report no-show", style: "destructive", onPress: () => handleNoShow(r.id) },
            ]
        );
    }

    async function handleNoShow(id) {
        setReportingId(id);
        try {
            //The server accepts the report only when the phone is at the gym
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== "granted") throw new Error("Location permission not granted");
            const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
            await reportTrainerNoShow(id, {
                latitude: coords.latitude,
                longitude: coords.longitude,
                accuracy: coords.accuracy ?? 9999,
            });
        } catch (e) {
            Alert.alert("Could not report", e.code ? authErrorMessage(e) : e.message);
        } finally {
            setReportingId(null);
        }
    }

    function confirmCancel(r) {
        Alert.alert(
            "Cancel reservation?",
            `${r.date}, ${r.startTime}-${r.endTime} with ${r.trainerName}.\n${refundText(r)}`,
            [
                { text: "Keep", style: "cancel" },
                { text: "Cancel reservation", style: "destructive", onPress: () => handleCancel(r.id) },
            ]
        );
    }

    async function handleCancel(id) {
        setCancellingId(id);
        try {
            await cancelReservation(id);
        } catch (e) {
            Alert.alert("Cancellation failed", authErrorMessage(e));
        } finally {
            setCancellingId(null);
        }
    }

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

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    return (
        <View style={styles.screen}>
            <View style={styles.tabs}>
                <TabButton label="Upcoming" active={tab === "upcoming"} onPress={() => setTab("upcoming")} />
                <TabButton label="Past" active={tab === "past"} onPress={() => setTab("past")} />
            </View>

            <FlatList
                data={list}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                ListEmptyComponent={
                    <Text style={styles.muted}>
                        {error || (tab === "upcoming" ? "No upcoming reservations." : "No past reservations.")}
                    </Text>
                }
                renderItem={({ item }) => (
                    <View style={styles.card}>
                        <View style={styles.person}>
                            <Avatar uid={item.trainerId} name={item.trainerName} size={36} />
                            <View style={styles.personText}>
                                <Text style={styles.title}>{item.date}, {item.startTime}–{item.endTime}</Text>
                                <Text style={styles.subtitle}>{item.trainerName} · {item.locationName}</Text>
                            </View>
                        </View>
                        <ReservationBadges reservation={item} />
                        {!!item.cancelReason && (
                            <Text style={styles.subtitle}>Reason: {item.cancelReason}</Text>
                        )}

                        {item.status === "confirmed" && item.date === today ? (
                            <Pressable
                                style={styles.outline}
                                onPress={() => navigation.navigate("CheckIn", { reservationId: item.id })}
                            >
                                <Text style={styles.outlineText}>Check in</Text>
                            </Pressable>
                        ) : canCancel(item) ? (
                            <Pressable
                                style={[styles.outline, cancellingId !== null && styles.disabled]}
                                onPress={() => confirmCancel(item)}
                                disabled={cancellingId !== null}
                            >
                                {cancellingId === item.id ? (
                                    <ActivityIndicator />
                                ) : (
                                    <Text style={styles.outlineText}>Cancel reservation</Text>
                                )}
                            </Pressable>
                        ) : item.status === "confirmed" && tab === "upcoming" ? (
                            <Text style={styles.hint}>
                                Can't be cancelled less than {CANCEL_HOURS} h before the start.
                            </Text>
                        ) : null}

                        {canReportNoShow(item) && (
                            <Pressable
                                style={[styles.outline, reportingId !== null && styles.disabled]}
                                onPress={() => confirmNoShow(item)}
                                disabled={reportingId !== null}
                            >
                                {reportingId === item.id ? (
                                    <ActivityIndicator />
                                ) : (
                                    <Text style={styles.outlineText}>Trainer did not come</Text>
                                )}
                            </Pressable>
                        )}

                        {item.status === "completed" && (
                            <Pressable
                                style={styles.outline}
                                onPress={() => navigation.navigate("Review", { reservationId: item.id, trainerName: item.trainerName })}
                            >
                                {reviews[item.id] ? (
                                    <View style={styles.reviewRow}>
                                        <Stars value={reviews[item.id].rating} size={16} />
                                        <Text style={styles.outlineText}>Your review</Text>
                                    </View>
                                ) : (
                                    <Text style={styles.outlineText}>Rate this session</Text>
                                )}
                            </Pressable>
                        )}

                        {/* Write to an active reservation, or read the history of a finished or cancelled one */}
                        {(isChatActive(item, now) || chatIds.has(item.id)) && (
                            <Pressable
                                style={[styles.outline, openingChatId !== null && styles.disabled]}
                                onPress={() => handleMessage(item.id)}
                                disabled={openingChatId !== null}
                            >
                                {openingChatId === item.id ? (
                                    <ActivityIndicator />
                                ) : (
                                    <Text style={styles.outlineText}>
                                        {isChatActive(item, now) ? "Message trainer" : "View messages"}
                                    </Text>
                                )}
                            </Pressable>
                        )}
                    </View>
                )}
            />
        </View>

    );
}

function TabButton({ label, active, onPress }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
            <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
        </Pressable>
    );
}

const makeStyles = (c) => StyleSheet.create({
    screen: { flex: 1 },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },

    tabs: {
        flexDirection: "row",
        backgroundColor: c.surface,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
    },
    tab: {
        flex: 1,
        alignItems: "center",
        paddingVertical: 12,
        borderBottomWidth: 2,
        borderBottomColor: "transparent",
    },
    tabActive: { borderBottomColor: c.primary },
    tabText: { fontSize: 15, fontWeight: "600", color: c.textFaint },
    tabTextActive: { color: c.text },

    list: { padding: 16, gap: 10 },
    card: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
        gap: 8,
    },
    title: { fontSize: 16, fontWeight: "700", color: c.text },
    subtitle: { color: c.textMuted },
    hint: { fontSize: 13, color: c.textFaint },
    muted: { color: c.textMuted, textAlign: "center", marginTop: 24 },

    outline: {
        borderWidth: 1,
        borderColor: c.primary,
        borderRadius: 8,
        padding: 12,
        alignItems: "center",
        marginTop: 4,
    },
    outlineText: { fontWeight: "600", color: c.text },
    disabled: { opacity: 0.4 },
    person: { flexDirection: "row", alignItems: "center", gap: 12 }, 
    personText: { flex: 1 },
    reviewRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});