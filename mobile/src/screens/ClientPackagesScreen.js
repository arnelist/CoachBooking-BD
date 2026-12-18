import { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { doc, onSnapshot } from "firebase/firestore";
import { useStripe } from "@stripe/stripe-react-native";
import { db } from "../services/firebase";
import { useTheme } from "../context/ThemeContext";
import { getPackageOffers, createPackagePurchase } from "../services/packages";
import { paymentSheetParams } from "../utils/stripe";
import { formatPrice } from "../utils/price";
import { authErrorMessage } from "../utils/authErrors";
import { describeCredits } from "../utils/packages";
import { commonStyles } from "../theme/commonStyles";
import { Ionicons } from "@expo/vector-icons";

const MAX_SESSIONS = 40; //the server enforces the same limit
const DURATIONS = [30, 45, 60, 90, 120]; //same as SLOT_DURATIONS on the server, the server checks it again

export default function ClientPackagesScreen({ route, navigation }) {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { trainerId } = route.params;
    const { initPaymentSheet, presentPaymentSheet } = useStripe();
    const [offers, setOffers] = useState(undefined); // undefined - loading
    const [selected, setSelected] = useState(null);  // { offerKey } or { cart }
    const [cart, setCart] = useState({});
    const [custom, setCustom] = useState(null);      // price of the cart, from the server
    const [paying, setPaying] = useState(false);
    const [packageId, setPackageId] = useState(null);
    const [paid, setPaid] = useState(false);
    const [activated, setActivated] = useState(false);
    const [length, setLength] = useState(60);          // which session length's offers are shown
    const [showCustom, setShowCustom] = useState(false); // "Build your own" expanded
    const [showEveryLength, setShowEveryLength] = useState(false);
    const [showSingle, setShowSingle] = useState(true);

    useEffect(() => {
        getPackageOffers(trainerId)
            .then((data) => setOffers(data.offers))
            .catch((e) => {
                Alert.alert("Packages unavailable", authErrorMessage(e));
                navigation.goBack();
            });
    }, [trainerId, navigation]);

    //The price of the client's own bundle is always calculated by the server
    const total = Object.values(cart).reduce((sum, n) => sum + n, 0);
    useEffect(() => {
        if (total === 0) return setCustom(null);
        let current = true;
        getPackageOffers(trainerId, cart)
            .then((data) => current && setCustom(data.custom))
            .catch(() => current && setCustom(null));
        return () => { current = false; };
    }, [trainerId, cart, total]);

    //The server activates the package after the verified payment
    useEffect(() => {
        if (!packageId) return;
        return onSnapshot(doc(db, "creditPackages", packageId), (snap) => {
            if (snap.data()?.status === "active") setActivated(true);
        });
    }, [packageId]);

    //Sets the count of one length. The total never goes over MAX_SESSIONS
    function setCount(minutes, value) {
        setSelected({ cart: true });
        setCart((c) => {
            const others = Object.entries(c).reduce((sum, [m, n]) => sum + (Number(m) === minutes ? 0 : n), 0);
            const count = Math.min(Math.max(0, value), MAX_SESSIONS - others);
            return { ...c, [minutes]: count };
        });
    }

    const chosen = selected?.offerKey
        ? offers.find((o) => o.key === selected.offerKey)
        : custom;

    async function handleBuy() {
        setPaying(true);
        try {
            const { packageId: id, clientSecret } = await createPackagePurchase(
                trainerId,
                selected.offerKey ? { offerKey: selected.offerKey } : { cart }
            );
            setPackageId(id);
            const init = await initPaymentSheet(paymentSheetParams(clientSecret, colors, isDark));
            if (init.error) throw new Error(init.error.message);
            const { error } = await presentPaymentSheet();
            if (!error) setPaid(true);
            else if (error.code !== "Canceled") Alert.alert("Payment failed", error.message);
        } catch (e) {
            Alert.alert("Purchase failed", authErrorMessage(e));
        } finally {
            setPaying(false);
        }
    }

    if (offers === undefined) {
        return <View style={styles.center}><ActivityIndicator /></View>;
    }

    if (activated) {
        return (
            <View style={styles.center}>
                <Text style={styles.title}>Package purchased</Text>
                <Text style={styles.muted}>Your credits are ready. You can use them when booking this trainer.</Text>
                <Pressable style={styles.button} onPress={() => navigation.goBack()}>
                    <Text style={styles.buttonText}>Done</Text>
                </Pressable>
            </View>
        );
    }

    //Paid, the server is still activating the package
    if (paid) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
                <Text style={styles.muted}>Confirming payment...</Text>
            </View>
        );
    }

    //Single-duration packages grouped by length, bundles at the end
    const singles = offers.filter((o) => o.key.startsWith(`single_${length}_`));
    const bundles = offers.filter((o) => o.key.startsWith("bundle_"));

    function chooseLength(minutes) {
        setLength(minutes);
        if (selected?.offerKey?.startsWith("single_")) setSelected(null);
    }

    function toggleSection(open, setOpen, prefix) {
        if (open && selected?.offerKey?.startsWith(prefix)) setSelected(null);
        setOpen(!open);
    }

    function toggleCustom() {
        if (showCustom) {
            setCart({});
            if (selected?.cart) setSelected(null);
        }
        setShowCustom(!showCustom);
    }

    return (
        <View style={styles.screen}>
            <ScrollView contentContainerStyle={styles.container}>
                <Pressable style={styles.toggleRow} onPress={() => toggleSection(showSingle, setShowSingle, "single_")}>
                    <Text style={styles.sectionTitle}>One session length</Text>
                    <Ionicons name={showSingle ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
                </Pressable>
                {showSingle && (
                    <>
                        <View style={styles.chips}>
                            {DURATIONS.map((m) => (
                                <Pressable key={m} style={[styles.chip, length === m && styles.chipActive]} onPress={() => chooseLength(m)}>
                                    <Text style={[styles.chipText, length === m && styles.chipTextActive]}>{m} min</Text>
                                </Pressable>
                            ))}
                        </View>
                        {singles.map((o) => <OfferRow key={o.key} offer={o} selected={selected?.offerKey === o.key} onPress={() => setSelected({ offerKey: o.key })} />)}
                    </>
                )}

                <Pressable style={styles.toggleRow} onPress={() => toggleSection(showEveryLength, setShowEveryLength, "bundle_")}>
                    <Text style={styles.sectionTitle}>Bundles with every length</Text>
                    <Ionicons name={showEveryLength ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
                </Pressable>
                {showEveryLength && (
                    <>
                        {bundles.map((o) => <OfferRow key={o.key} offer={o} selected={selected?.offerKey === o.key} onPress={() => setSelected({ offerKey: o.key })} />)}
                    </>
                )}

                <Pressable style={styles.toggleRow} onPress={toggleCustom}>
                    <Text style={styles.sectionTitle}>Build your own</Text>
                    <Ionicons name={showCustom ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
                </Pressable>
                {showCustom && (
                    <>
                    <Text style={styles.muted}>The more sessions, the bigger the discount: 5+ sessions 10 %, 10+ 15 %, 20+ 20 %.</Text>
                    <Text style={styles.muted}>{total} / {MAX_SESSIONS} sessions in one purchase</Text>
                    {DURATIONS.map((minutes) => (
                        <View key={minutes} style={styles.stepRow}>
                            <Text style={styles.stepLabel}>{minutes} min</Text>
                            <Pressable style={styles.stepButton} onPress={() => setCount(minutes, (cart[minutes] ?? 0) - 1)}><Text style={styles.stepText}>-</Text></Pressable>
                            <TextInput
                                style={styles.stepInput}
                                value={String(cart[minutes] ?? 0)}
                                onChangeText={(text) => setCount(minutes, parseInt(text.replace(/\D/g, ""), 10) || 0)}
                                keyboardType="number-pad"
                                maxLength={2}
                                selectTextOnFocus
                            />
                            <Pressable
                                style={[styles.stepButton, total >= MAX_SESSIONS && styles.buttonDisabled]}
                                onPress={() => setCount(minutes, (cart[minutes] ?? 0) + 1)}
                                disabled={total >= MAX_SESSIONS}
                            ><Text style={styles.stepText}>+</Text></Pressable>
                        </View>
                    ))}
                    </>
                )}
            </ScrollView>

            <View style={styles.footer}>
                {chosen && (
                    <Text style={styles.muted}>
                        {describeCredits(chosen.credits)}
                        {chosen.discountPercent > 0 && `  ·  -${chosen.discountPercent} %`}
                    </Text>
                )}
                <Pressable
                    style={[styles.button, (!chosen || paying) && styles.buttonDisabled]}
                    onPress={handleBuy}
                    disabled={!chosen || paying}
                >
                    {paying ? <ActivityIndicator color={colors.onPrimary} /> : (
                        <Text style={styles.buttonText}>{chosen ? `Buy for ${formatPrice(chosen.priceCents)}` : "Choose a package"}</Text>
                    )}
                </Pressable>
            </View>
        </View>
    );
}

function OfferRow({ offer, selected, onPress }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <Pressable style={[styles.offer, selected && styles.offerActive]} onPress={onPress}>
            <Text style={[styles.offerTitle, selected && styles.textOnDark]}>{describeCredits(offer.credits)}</Text>
            <Text style={[styles.muted, selected && styles.textOnDark]}>
                {formatPrice(offer.priceCents)}  (saves {formatPrice(offer.fullPriceCents - offer.priceCents)})
            </Text>
        </Pressable>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
    container: { padding: 16, gap: 10 },
    title: { fontSize: 22, fontWeight: "700", color: c.text },
    sectionTitle: { color: c.text, fontSize: 16, fontWeight: "700", marginTop: 8 },
    muted: { color: c.textMuted, textAlign: "center" },
    offer: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 14,
        gap: 4,
    },
    offerActive: { backgroundColor: c.primary, borderColor: c.primary },
    offerTitle: { fontSize: 16, fontWeight: "600", color: c.text },
    stepRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    stepLabel: { flex: 1, fontSize: 16, color: c.text },
    stepButton: {
        width: 40,
        height: 40,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.borderStrong,
        backgroundColor: c.surface,
        alignItems: "center",
        justifyContent: "center",
    },
    stepText: { fontSize: 20, fontWeight: "600", color: c.text },
    stepInput: {
        width: 52,
        height: 40,
        textAlign: "center",
        fontSize: 16,
        fontWeight: "600",
        color: c.text,
        borderWidth: 1,
        borderColor: c.borderStrong,
        borderRadius: 8,
        backgroundColor: c.surface,
    },
    footer: {
        padding: 16,
        gap: 8,
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
    },
    button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center", alignSelf: "stretch" },
    chips: { flexDirection: "row", gap: 8 },
    chip: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text },
    chipTextActive: { color: c.onPrimary },
    toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
});
