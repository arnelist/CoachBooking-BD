import ListItem from "../components/ListItem";
import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, Switch, Alert } from "react-native";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { formatPrice } from "../utils/price";
import { logOut } from "../services/auth";
import { useNotifications } from "../hooks/useNotifications";
import { setPackagesEnabled } from "../services/packages";
import { authErrorMessage } from "../utils/authErrors";
import Avatar from "../components/Avatar";
import { ratingText } from "../utils/reviews";
import { commonStyles } from "../theme/commonStyles";

export default function TrainerProfileScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, trainer, profile } = useAuth();
    const { unreadCount } = useNotifications(user.uid);
    const [locationName, setLocationName] = useState("...");
    const [savingPackages, setSavingPackages] = useState(false);

    async function togglePackages(on) {
        setSavingPackages(true);
        try {
            await setPackagesEnabled(on);
        } catch (e) {
            Alert.alert("Could not save", authErrorMessage(e));
        } finally {
            setSavingPackages(false);
        }
    }

    useEffect(() => {
        getDoc(doc(db, "locations", trainer.locationId))
            .then((snap) => setLocationName(snap.exists() ? snap.data().name : "-"))
            .catch(() => setLocationName("-"));
    }, [trainer.locationId]);

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <View style={styles.header}>
                <Avatar uid={user.uid} name={`${trainer.firstName} ${trainer.lastName}`} size={72} zoomable />
                <View style={styles.headerText}>
                    <Text style={styles.name}>{trainer.firstName} {trainer.lastName}</Text>
                    <Text style={styles.muted}>{profile.email}</Text>
                </View>
            </View>

            <View style={styles.card}>
                <Row label="Specialization" value={trainer.specialization} />
                <Row label="Hourly Rate" value={formatPrice(trainer.hourlyRateCents) + " / hour"} />
                <Row label="Location" value={locationName} />
                <Row label="Education" value={trainer.education} />
                {!!trainer.description && <Row label="About" value={trainer.description} />}
            </View>

            <Text style={styles.muted}>Your name and location can only be updated by the administrator.</Text>

            <View style={styles.card}>
                <View style={styles.switchRow}>
                    <Text style={styles.label}>Sell session packages</Text>
                    <Switch value={trainer.packagesEnabled === true} onValueChange={togglePackages} disabled={savingPackages} />
                </View>
                <Text style={styles.muted}>
                    Clients can buy prepaid sessions with a discount. Packages already bought stay valid when you switch this off.
                </Text>
            </View>

            <ListItem icon="notifications-outline" title="Notifications" subtitle="Reservations, messages and reminders" meta={unreadCount > 0 ? String(unreadCount) : undefined} onPress={() => navigation.navigate("Notifications")} />
            <ListItem icon="create-outline" title="Edit profile" subtitle="Specialization, education, about, hourly rate" onPress={() => navigation.navigate("EditProfile")} />
            <ListItem icon="star-outline" title="My reviews" subtitle={ratingText(trainer)} onPress={() => navigation.navigate("MyReviews")} />
            <ListItem icon="settings-outline" title="Settings" subtitle="Appearance and password" onPress={() => navigation.navigate("Settings")} />
            <ListItem icon="help-circle-outline" title="Help" subtitle="Contact support or report a problem" onPress={() => navigation.navigate("Help")} />

            <Pressable style={styles.button} onPress={() => logOut()}>
                <Text style={styles.buttonText}>Log out</Text>
            </Pressable>
        </ScrollView>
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
    container: { padding: 16, gap: 12 },
    name: { color: c.text, fontSize: 24, fontWeight: "700" },
    card: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
        gap: 14,
    },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 2 },
    label: { fontSize: 13, color: c.textMuted, fontWeight: "600" },
    value: { fontSize: 16, color: c.text },
    button: {
        marginTop: 8,
        padding: 14,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.primary,
        alignItems: "center",
    },
    buttonText: { color: c.text, fontWeight: "600", fontSize: 16 },
    header: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 8 },
    headerText: { flex: 1 },
    switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});