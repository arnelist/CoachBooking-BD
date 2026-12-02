import ListItem from "../components/ListItem";
import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { formatPrice } from "../utils/price";

export default function TrainerProfileScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { trainer, profile } = useAuth();
    const [locationName, setLocationName] = useState("...");

    useEffect(() => {
        getDoc(doc(db, "locations", trainer.locationId))
            .then((snap) => setLocationName(snap.exists() ? snap.data().name : "-"))
            .catch(() => setLocationName("-"));
    }, [trainer.locationId]);

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <Text style={styles.name}>
                {trainer.firstName} {trainer.lastName}
            </Text>
            <Text style={styles.muted}>{profile.email}</Text>

            <View style={styles.card}>
                <Row label="Specialization" value={trainer.specialization} />
                <Row label="Hourly Rate" value={formatPrice(trainer.hourlyRateCents) + " / hour"} />
                <Row label="Location" value={locationName} />
                <Row label="Education" value={trainer.education} />
                {!!trainer.description && <Row label="About" value={trainer.description} />}
            </View>

            <Text style={styles.muted}>Your name and location can only be updated by the administrator.</Text>

            <ListItem title="Edit profile" subtitle="Specialization, education, about, hourly rate" onPress={() => navigation.navigate("EditProfile")} />
            <ListItem title="Settings" subtitle="Appearance and password" onPress={() => navigation.navigate("Settings")} />

            <Pressable style={styles.button} onPress={() => signOut(auth)}>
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
    container: { padding: 16, gap: 12 },
    name: { color: c.text, fontSize: 24, fontWeight: "700" },
    muted: { color: c.textMuted },
    card: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
        gap: 14,
    },
    row: { gap: 2 },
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
});