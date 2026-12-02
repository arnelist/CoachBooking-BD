import { useTheme } from "../context/ThemeContext";
import { useEffect, useRef, useState, useMemo } from "react";
import { View, Text, Pressable, ActivityIndicator, Alert, Linking, StyleSheet } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { checkIn } from "../services/reservations";
import { authErrorMessage } from "../utils/authErrors";
import * as Location from "expo-location";

export default function ClientCheckInScreen({ route, navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { reservationId } = route.params;
    const [permission, requestPermission] = useCameraPermissions();
    const [reservation, setReservation] = useState(undefined); // undefined - loading, null - not found
    const [busy, setBusy] = useState(false);
    //Camera reports the same code many times per second, only the first one counts
    const busyRef = useRef(false);

    useEffect(() => {
        return onSnapshot(
            doc(db, "reservations", reservationId),
            (snap) => setReservation(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            () => setReservation(null)
        );
    }, [reservationId]);

    async function handleScan({ data }) {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== "granted") {
                throw new Error("Location permission not granted");
            }
            const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
            await checkIn(reservationId, data, { 
                latitude: coords.latitude, 
                longitude: coords.longitude,
                accuracy: coords.accuracy ?? 9999,
            });
        } catch (e) {
            Alert.alert("Check-in failed", e.code ? authErrorMessage(e) : e.message, [
                {
                    text: "Try again",
                    onPress: () => {
                        busyRef.current = false;
                        setBusy(false);
                    },
                },
            ]);
        }
    }

    if (reservation === undefined || !permission) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    if (reservation?.status === "checkedIn") {
        return (
            <View style={styles.center}>
                <Text style={styles.doneTitle}>You're checked in</Text>
                <Text style={styles.muted}>
                    {reservation.trainerName} · {reservation.startTime}–{reservation.endTime}
                </Text>
                <Pressable style={[styles.button, styles.fullWidth]} onPress={() => navigation.goBack()}>
                    <Text style={styles.buttonText}>Done</Text>
                </Pressable>
            </View>
        );
    }

    if (reservation === null || reservation.status !== "confirmed") {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>This reservation can't be checked in.</Text>
            </View>
        );
    }

    if (!permission.granted) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>Camera access is needed to scan the trainer's QR code.</Text>
                <Pressable
                    style={[styles.button, styles.fullWidth]}
                    onPress={permission.canAskAgain ? requestPermission : () => Linking.openSettings()}
                >
                    <Text style={styles.buttonText}>
                        {permission.canAskAgain ? "Allow camera" : "Open settings"}
                    </Text>
                </Pressable>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <Text style={styles.muted}>Point the camera at the trainer's QR code</Text>

            <View style={styles.cameraBox}>
                <CameraView
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                    onBarcodeScanned={busy ? undefined : handleScan}
                />
                {busy && (
                    <View style={styles.overlay}>
                        <ActivityIndicator color={colors.onPrimary} />
                        <Text style={styles.overlayText}>Checking in...</Text>
                    </View>
                )}
            </View>

            <View style={styles.card}>
                <Text style={styles.cardTitle}>Today's reservation</Text>
                <Text style={styles.muted}>
                    {reservation.startTime}–{reservation.endTime} · {reservation.trainerName}
                </Text>
            </View>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
    container: { flex: 1, padding: 16, gap: 12 },
    muted: { color: c.textMuted, textAlign: "center" },
    cameraBox: {
        width: "100%",
        aspectRatio: 1,
        borderRadius: 10,
        overflow: "hidden",
        backgroundColor: "#000",
    },
    overlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.5)",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
    },
    overlayText: { color: "#fff", fontWeight: "600" },
    card: {
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
        gap: 4,
    },
    cardTitle: { fontSize: 16, fontWeight: "700", color: c.text },
    doneTitle: { fontSize: 22, fontWeight: "700", color: c.text },
    button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center" },
    fullWidth: { alignSelf: "stretch", marginTop: 8 },
    buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
});