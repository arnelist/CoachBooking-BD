import { useMemo, useState } from "react";
import { View, Text, Pressable, ActivityIndicator, ScrollView, Alert, Switch, StyleSheet } from "react-native";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { authErrorMessage } from "../utils/authErrors";
import ThemeSelector from "../components/ThemeSelector";
import { setPushPref, setEmailPref } from "../services/notifications";
import * as ImagePicker from "expo-image-picker";
import Avatar from "../components/Avatar";
import { usePhotoUrl } from "../hooks/usePhotoUrl";
import { uploadProfilePhoto, deleteProfilePhoto } from "../services/profilePhoto";
import { Ionicons } from "@expo/vector-icons";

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
    const photoUrl = usePhotoUrl(user.uid);
    const [photoBusy, setPhotoBusy] = useState(false);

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

    async function savePhoto(result) {
        if (result.canceled) return;
        setPhotoBusy(true);
        try {
            await uploadProfilePhoto(user.uid, result.assets[0].uri);
        } catch {
            Alert.alert("Could not upload", "The photo must be under 2 MB. Please try again.");
        } finally {
            setPhotoBusy(false);
        }
    }

    async function takePhoto() {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
            Alert.alert("Camera access needed", "Allow camera access in the phone settings to take a photo.");
            return;
        }
        savePhoto(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.5 }));
    }

    async function choosePhoto() {
        savePhoto(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.5 }));
    }

    function handlePhoto() {
        const options = [
            { text: "Take photo", onPress: takePhoto },
            { text: "Choose from library", onPress: choosePhoto },
            ...(photoUrl ? [{ text: "Remove photo", style: "destructive", onPress: removePhoto }] : []),
            { text: "Cancel", style: "cancel" },
        ];
        Alert.alert("Profile photo", undefined, options);
    }

    function removePhoto() {
        Alert.alert("Remove photo", "Your profile photo will be deleted.", [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => deleteProfilePhoto(user.uid).catch(() => Alert.alert("Error", "Could not remove the photo.")) },
        ]);
    }
    
    return (
        <ScrollView contentContainerStyle={styles.container}>
            <View style={styles.card}>
                <View style={styles.photoRow}>
                    <Pressable onPress={handlePhoto} disabled={photoBusy}>
                        <Avatar uid={user.uid} name={`${profile.firstName} ${profile.lastName}`} size={72} />
                        <View style={styles.cameraBadge}>
                            {photoBusy
                                ? <ActivityIndicator size="small" color={colors.onPrimary} />
                                : <Ionicons name="camera" size={14} color={colors.onPrimary} />}
                        </View>
                    </Pressable>
                    <View style={styles.photoText}>
                        <Text style={styles.sectionTitle}>Profile photo</Text>
                        <Text style={styles.muted}>Tap the photo to change it.</Text>
                    </View>
                </View>
            </View>
            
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
    photoRow: { flexDirection: "row", alignItems: "center", gap: 16 },
    photoText: { flex: 1, gap: 2 },
    cameraBadge: {
        position: "absolute", right: -2, bottom: -2,
        width: 26, height: 26, borderRadius: 13,
        backgroundColor: c.primary, alignItems: "center", justifyContent: "center",
        borderWidth: 2, borderColor: c.surface,
    },
});
