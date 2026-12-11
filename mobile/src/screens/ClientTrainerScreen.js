import { useTheme } from "../context/ThemeContext";
import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import DayPicker from "../components/DayPicker";
import { getNextDays } from "../utils/dates";
import { formatPrice, sessionPriceCents } from "../utils/price";
import { createReservation } from "../services/reservations";
import { joinWaitlist, leaveWaitlist } from "../services/waitlist";
import { useWaitlist } from "../hooks/useWaitlist";
import { authErrorMessage } from "../utils/authErrors";
import { useAuth } from "../context/AuthContext";
import { useCreditPackages } from "../hooks/useCreditPackages";
import { countCredits } from "../utils/packages";
import Avatar from "../components/Avatar";
import { Ionicons } from "@expo/vector-icons";
import TrainerReviews from "../components/TrainerReviews";
import { ratingText } from "../utils/reviews";
import { commonStyles } from "../theme/commonStyles";

export default function ClientTrainerScreen ({ route, navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { trainerId, locationName, date, slotId } = route.params;
    const days = useMemo(() => getNextDays(7), []);
    const [trainer, setTrainer] = useState(undefined); // undefined - loading, null - unavailable
    const [selectedDay, setSelectedDay] = useState(days.some((d) => d.key === date) ? date : days[0].key);
    const [slots, setSlots] = useState([]);
    const [slotsLoading, setSlotsLoading] = useState(true);
    const [selectedSlotId, setSelectedSlotId] = useState(slotId ?? null);
    const [booking, setBooking] = useState(false);
    const { user } = useAuth();
    const packages = useCreditPackages(user.uid);
    const waitlist = useWaitlist(user.uid);

    //Real-time profile
    useEffect(() => {
        return onSnapshot(
            doc(db, "trainers", trainerId),
            (snap) => setTrainer(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            () => setTrainer(null)
        );
    }, [trainerId]);

    //All timeslots of the day: free ones can be booked, taken ones can be waited for
    useEffect(() => {
        setSlotsLoading(true);
        const q = query(
            collection(db, "timeslots"),
            where("trainerId", "==", trainerId),
            where("date", "==", selectedDay)
        );
        return onSnapshot(
            q,
            (snap) => {
                const now = new Date();
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .filter((s) => s.startAt.toDate() > now)
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));
                setSlots(list);
                setSlotsLoading(false);
            },
            () => {
                setSlots([]);
                setSlotsLoading(false);
            }
        );
    }, [trainerId, selectedDay]);

    //If timeslot gone, selection is inactive
    const selectedSlot = slots.find((s) => s.id === selectedSlotId) ?? null;
    //Free, or offered to this client from the waitlist. Everything else is taken
    const offerOf = (s) => waitlist.find((e) => e.timeslotId === s.id && e.status === "offered");
    const isBookable = (s) => s.status === "free" || (s.status === "offered" && !!offerOf(s));
    const taken = !!selectedSlot && !isBookable(selectedSlot);
    const onWaitlist = !!selectedSlot && waitlist.some((e) => e.timeslotId === selectedSlot.id);

    //Credits of this trainer that fit the length of the chosen slot
    const slotMinutes = selectedSlot
        ? Math.round((selectedSlot.endAt.toMillis() - selectedSlot.startAt.toMillis()) / 60000)
        : 0;
    const creditsForSlot = packages
        .filter((p) => p.trainerId === trainerId)
        .reduce((sum, p) => sum + (p.credits?.[slotMinutes] ?? 0), 0);
    const creditsTotal = packages
        .filter((p) => p.trainerId === trainerId)
        .reduce((sum, p) => sum + countCredits(p.credits), 0);

    function selectDay(key) {
        setSelectedDay(key);
        setSelectedSlotId(null);
    }

    async function handleBook(useCredit = false) {
        setBooking(true);
        try {
            //Paid with a credit: no clientSecret, the screen shows "Booking confirmed" at once
            const { reservationId, clientSecret } = await createReservation(selectedSlotId, useCredit, sessionPriceCents(trainer.hourlyRateCents, slotMinutes));
            setSelectedSlotId(null);
            navigation.navigate("Checkout", { reservationId, clientSecret });
        } catch(e) {
            Alert.alert("Booking failed", authErrorMessage(e));
        } finally {
            setBooking(false);
        }
    }

    async function handleWaitlist() {
        setBooking(true);
        try {
            if (onWaitlist) await leaveWaitlist(selectedSlot.id);
            else await joinWaitlist(selectedSlot.id);
        } catch (e) {
            Alert.alert("Waitlist", authErrorMessage(e));
        } finally {
            setBooking(false);
        }
    }

    if (trainer === undefined) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    if (trainer === null) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>This trainer is no longer available.</Text>
            </View>
        );
    }

    return (
        <View style={styles.screen}>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.header}>
                    <Avatar uid={trainerId} name={`${trainer.firstName} ${trainer.lastName}`} size={72} zoomable />
                    <View style={styles.headerText}>
                        <Text style={styles.name}>{trainer.firstName} {trainer.lastName}</Text>
                        <Text style={styles.specialization}>{trainer.specialization}</Text>
                        <View style={styles.ratingRow}>
                            <Ionicons name="star" size={13} color="#f5a623" />
                            <Text style={styles.muted}>{ratingText(trainer).replace("★ ", "")}</Text>
                        </View>
                    </View>
                </View>

                <View style={[styles.rowBetween, styles.divided]}>
                    <Text style={styles.muted}>
                        <Text style={styles.price}>{formatPrice(trainer.hourlyRateCents)}</Text> / hour
                    </Text>
                    <Text style={styles.small}>{locationName}</Text>
                </View>

                {!!trainer.description && <Text style={styles.body}>{trainer.description}</Text>}
                <View style={styles.section}>
                    <Text style={styles.label}>Education</Text>
                    <Text style={styles.body}>{trainer.education}</Text>
                </View>

                {trainer.packagesEnabled === true && (
                    <Pressable style={[styles.rowBetween, styles.divided]} onPress={() => navigation.navigate("Packages", { trainerId })}>
                        <Text style={styles.sectionTitle}>Session packages</Text>
                        <Text style={styles.link}>Save up to 20% →</Text>
                    </Pressable>
                )}

                <View style={styles.divided}>
                    <TrainerReviews trainerId={trainerId} trainer={trainer} />
                </View>

                <View style={[styles.divided, styles.times]}>
                    <Text style={styles.sectionTitle}>Available times</Text>
                    <Text style={styles.small}>Select a date and available session.</Text>
                    <DayPicker days={days} value={selectedDay} onChange={selectDay} />

                    {slotsLoading ? (
                        <ActivityIndicator />
                    ) : slots.length === 0 ? (
                        <Text style={styles.muted}>No times on this day.</Text>
                    ) : (
                        <View style={styles.slots}>
                            {slots.map((slot) => {
                                const active = slot.id === selectedSlotId;
                                const busy = !isBookable(slot);
                                return (
                                    <Pressable
                                        key={slot.id}
                                        onPress={() => setSelectedSlotId(slot.id)}
                                        style={[styles.slot, busy && styles.slotTaken, active && styles.slotActive]}
                                    >
                                        <Text style={[styles.slotText, busy && styles.slotTextTaken, active && styles.textOnDark]}>
                                            {slot.startTime}–{slot.endTime}
                                        </Text>
                                        {busy && (
                                            <Text style={[styles.slotNote, active && styles.textOnDark]}>
                                                {waitlist.some((e) => e.timeslotId === slot.id) ? "On waitlist" : "Taken"}
                                            </Text>
                                        )}
                                    </Pressable>
                                );
                            })}
                        </View>
                    )}
                    {creditsTotal > 0 && (
                        <Text style={styles.small}>{creditsTotal} prepaid sessions available</Text>
                    )}
                </View>
            </ScrollView>

            <View style={styles.footer}>
                {taken ? (
                    <Pressable
                        style={[styles.button, booking && styles.buttonDisabled]}
                        onPress={handleWaitlist}
                        disabled={booking}
                    >
                        {booking ? (
                            <ActivityIndicator color={colors.onPrimary} />
                        ) : (
                            <Text style={styles.buttonText}>{onWaitlist ? "Leave the waitlist" : "Join the waitlist"}</Text>
                        )}
                    </Pressable>
                ) : (<>
                {selectedSlot?.status === "offered" && (
                    <Text style={styles.small}>
                        Offered to you, book before {offerOf(selectedSlot).offerExpiresAt.toDate().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                    </Text>
                )}
                {creditsForSlot > 0 && (
                    <Pressable
                        style={[styles.button, booking && styles.buttonDisabled]}
                        onPress={() => handleBook(true)}
                        disabled={booking}
                    >
                        <Text style={styles.buttonText}>
                            Use 1 credit ({creditsForSlot} x {slotMinutes} min left)
                        </Text>
                    </Pressable>
                )}
                <Pressable
                    style={creditsForSlot > 0 ? styles.secondary : [styles.button, (!selectedSlot || booking) && styles.buttonDisabled]}
                    onPress={() => handleBook(false)}
                    disabled={!selectedSlot || booking}
                >
                    {booking ? (
                        <ActivityIndicator color={creditsForSlot > 0 ? colors.text : colors.onPrimary} />
                    ) : (
                        <Text style={creditsForSlot > 0 ? styles.secondaryText : styles.buttonText}>
                            {creditsForSlot > 0
                                ? "Pay by card instead"
                                : selectedSlot ? `Book ${selectedSlot.startTime}-${selectedSlot.endTime} · ${formatPrice(sessionPriceCents(trainer.hourlyRateCents, slotMinutes))}` : "Choose a time"}
                        </Text>
                    )}
                </Pressable>
                </>)}
            </View>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    divided: { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12 },
    times: { gap: 10 },
    small: { fontSize: 12, color: c.textMuted },
    link: { color: c.accent, fontSize: 13 },
    ratingRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    container: { padding: 16, gap: 14 },
    name: { fontSize: 22, fontWeight: "700", color: c.text },
    specialization: { fontSize: 16, color: c.textSecondary },
    price: { fontWeight: "700", color: c.text },
    body: { fontSize: 15, color: c.textSecondary, lineHeight: 21 },
    section: { gap: 2, marginTop: 4 },
    label: { fontSize: 13, fontWeight: "600", color: c.textMuted },
    sectionTitle: { color: c.text, fontSize: 16, fontWeight: "700", marginTop: 4 },
    slots: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    slot: {
        width: "48.5%",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 52,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.borderStrong,
        backgroundColor: c.surface,
    },
    slotActive: { backgroundColor: c.primary, borderColor: c.primary },
    slotTaken: { backgroundColor: c.surfaceAlt, borderStyle: "dashed" },
    slotTextTaken: { color: c.textMuted },
    slotNote: { fontSize: 11, color: c.textMuted },
    slotText: { fontSize: 15, fontWeight: "600", color: c.text },
    footer: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 8,
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
    },
    secondary: { padding: 12, alignItems: "center" },
    secondaryText: { color: c.text, fontWeight: "600", fontSize: 16 },
    header: { flexDirection: "row", alignItems: "center", gap: 16 },
    headerText: { flex: 1, gap: 2 }
});