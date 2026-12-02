import { useMemo, useState } from "react";
import { Text, TextInput, Pressable, ActivityIndicator, ScrollView, Alert, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { updateTrainerProfile } from "../services/trainers";
import { parsePriceToCents } from "../utils/price";
import { authErrorMessage } from "../utils/authErrors";

export default function TrainerEditProfileScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { trainer } = useAuth();
    const [specialization, setSpecialization] = useState(trainer.specialization ?? "");
    const [education, setEducation] = useState(trainer.education ?? "");
    const [description, setDescription] = useState(trainer.description ?? "");
    const [rate, setRate] = useState((trainer.hourlyRateCents / 100).toFixed(2));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    async function handleSave() {
        setError("");
        const hourlyRateCents = parsePriceToCents(rate);
        if (!specialization.trim() || !education.trim()) {
            setError("Please fill in specialization and education.");
            return;
        }
        if (hourlyRateCents === null) {
            setError("Hourly rate must be between 1 and 1000 EUR.");
            return;
        }

        setSaving(true);
        try {
            await updateTrainerProfile({
                specialization: specialization.trim(),
                education: education.trim(),
                description: description.trim(),
                hourlyRateCents,
            });
            Alert.alert("Saved", "Your profile has been updated. A new rate applies to new sessions only.");
            navigation.goBack();
        } catch (e) {
            setError(authErrorMessage(e));
        } finally {
            setSaving(false);
        }
    }

    return (
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Specialization</Text>
            <TextInput style={styles.input} value={specialization} onChangeText={setSpecialization}
                maxLength={80} placeholderTextColor={colors.textFaint} />

            <Text style={styles.label}>Education & qualifications</Text>
            <TextInput style={[styles.input, styles.multiline]} value={education} onChangeText={setEducation}
                maxLength={500} multiline placeholderTextColor={colors.textFaint} />

            <Text style={styles.label}>About (optional)</Text>
            <TextInput style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription}
                maxLength={1000} multiline placeholderTextColor={colors.textFaint} />

            <Text style={styles.label}>Hourly rate (EUR)</Text>
            <TextInput style={styles.input} value={rate} onChangeText={setRate}
                keyboardType="decimal-pad" placeholderTextColor={colors.textFaint} />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.button} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Save</Text>}
            </Pressable>
        </ScrollView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { padding: 16, gap: 8 },
    label: { fontSize: 13, fontWeight: "600", color: c.textMuted, marginTop: 4 },
    input: {
        color: c.text,
        borderWidth: 1,
        borderColor: c.borderStrong,
        borderRadius: 8,
        padding: 12,
        fontSize: 16,
        backgroundColor: c.surface,
    },
    multiline: { minHeight: 90, textAlignVertical: "top" },
    error: { color: c.danger },
    button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center", marginTop: 12 },
    buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
});