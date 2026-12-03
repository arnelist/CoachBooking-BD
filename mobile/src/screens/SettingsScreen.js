import { useMemo, useState } from "react";
import { View, Text, Pressable, ActivityIndicator, ScrollView, Alert, Switch, StyleSheet } from "react-native";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { authErrorMessage } from "../utils/authErrors";
import ThemeSelector from "../components/ThemeSelector";
import { setPushPref, setEmailPref } from "../services/notifications";

//Settings of both roles: appearance, notifications and security (account deletion and data export come with B6)
const PUSH_KINDS = [
    { kind: "message", label: "Messages" },
    { kind: "reservation", label: "Reservation updates" },
    { kind: "reminder", label: "Training reminders" },
];

export default function SettingsScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const [sending, setSending] = useState(false);
    const [message, setMessage] = useState("");

    function confirmPasswordChange() {
        Alert.alert("Change password", `We will send a password reset link to ${profile.email}.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Send link", onPress: sendLink },
        ]);
    }

    async function sendLink() {
        setSending(true);
        setMessage("");
        try {
            await sendPasswordResetEmail(auth, profile.email);
            setMessage("Link sent. Check your email.");
        } catch (e) {
            setMessage(authErrorMessage(e));
        } finally {
            setSending(false);
        }
    }

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <View style={styles.card}>
                <Text style={styles.sectionTitle}>Appearance</Text>
                <ThemeSelector />
            </View>

            <View style={styles.card}>
                <Text style={styles.sectionTitle}>Notifications</Text>
                <Text style={styles.muted}>Switched off notifications are still saved in your Notifications list. Emails are sent to your verified address (booking confirmation with a calendar file, cancellations, changes and the 24 h reminder).</Text>
                {PUSH_KINDS.map(({ kind, label }) => (
                    <View key={kind} style={styles.row}>
                        <Text style={styles.rowLabel}>{label}</Text>
                        <Switch
                            value={profile.pushPrefs?.[kind] !== false}
                            onValueChange={(on) =>
                                setPushPref(user.uid, kind, on).catch(() => Alert.alert("Error", "Could not save the setting."))}
                        />
                    </View>
                ))}
                <View style={styles.row}>
                    <Text style={styles.rowLabel}>Email notifications</Text>
                    <Switch
                        value={profile.emailNotifications !== false}
                        onValueChange={(on) =>
                            setEmailPref(user.uid, on).catch(() => Alert.alert("Error", "Could not save the setting."))}
                    />
                </View>
            </View>

            <View style={styles.card}>
                <Text style={styles.sectionTitle}>Security</Text>
                <Pressable style={styles.button} onPress={confirmPasswordChange} disabled={sending}>
                    {sending
                        ? <ActivityIndicator color={colors.text} />
                        : <Text style={styles.buttonText}>Change password</Text>}
                </Pressable>
                {!!message && <Text style={styles.muted}>{message}</Text>}
            </View>
        </ScrollView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { padding: 16, gap: 12 },
    card: {
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 10,
        padding: 14,
        gap: 8,
    },
    sectionTitle: { fontSize: 16, fontWeight: "700", color: c.text },
    muted: { color: c.textMuted },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    rowLabel: { color: c.text, fontSize: 16 },
    button: {
        padding: 14,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.primary,
        alignItems: "center",
    },
    buttonText: { color: c.text, fontWeight: "600", fontSize: 16 },
});
