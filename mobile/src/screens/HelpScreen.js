import { useMemo } from "react";
import { View, Text, ScrollView, ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useTickets } from "../hooks/useTickets";
import { STATUS_LABELS, categoryLabel } from "../utils/support";
import ListItem from "../components/ListItem";

export default function HelpScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user } = useAuth();
    const tickets = useTickets(user.uid);

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <Pressable style={styles.button} onPress={() => navigation.navigate("NewTicket")}>
                <Text style={styles.buttonText}>Contact support or report a problem</Text>
            </Pressable>

            <Text style={styles.title}>Your tickets</Text>
            {tickets === undefined ? (
                <ActivityIndicator />
            ) : tickets.length === 0 ? (
                <Text style={styles.muted}>You have not contacted support yet.</Text>
            ) : (
                tickets.map((t) => (
                    <ListItem
                        key={t.id}
                        title={`#${t.number} ${t.subject}`}
                        subtitle={`${categoryLabel(t.category)} · ${STATUS_LABELS[t.status]}`}
                        onPress={() => navigation.navigate("Ticket", { ticketId: t.id })}
                    />
                ))
            )}
        </ScrollView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { padding: 16, gap: 8 },
    title: { color: c.text, fontSize: 16, fontWeight: "700", marginTop: 12 },
    muted: { color: c.textMuted },
    button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center" },
    buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
});