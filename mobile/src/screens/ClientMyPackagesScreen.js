import { useMemo } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useCreditPackages } from "../hooks/useCreditPackages";
import { describeCredits } from "../utils/packages";
import { commonStyles } from "../theme/commonStyles";

export default function ClientMyPackagesScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user } = useAuth();
    const packages = useCreditPackages(user.uid);

    return (
        <ScrollView contentContainerStyle={styles.container}>
            {packages.length === 0 ? (
                <Text style={styles.muted}>
                    You have no active packages. Open a trainer's page to buy one.
                </Text>
            ) : (
                packages.map((p) => (
                    <View key={p.id} style={styles.card}>
                        <Text style={styles.name}>{p.trainerName}</Text>
                        <Text style={styles.credits}>{describeCredits(p.credits) || "All sessions used"}</Text>
                        <Text style={styles.muted}>Valid until {p.expiresAt.toDate().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</Text>
                    </View>
                ))
            )}
        </ScrollView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { padding: 16, gap: 12 },
    card: { backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 16, gap: 4 },
    name: { fontSize: 18, fontWeight: "700", color: c.text },
    credits: { fontSize: 16, color: c.text },
});