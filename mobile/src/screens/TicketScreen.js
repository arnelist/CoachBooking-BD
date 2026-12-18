import { useEffect, useMemo, useRef, useState } from "react";
import { useHeaderHeight } from "@react-navigation/elements";
import {
    View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, Alert,
    KeyboardAvoidingView, StyleSheet,
} from "react-native";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../services/firebase";
import { useTheme } from "../context/ThemeContext";
import { replyTicket } from "../services/support";
import { STATUS_LABELS, categoryLabel } from "../utils/support";
import { authErrorMessage } from "../utils/authErrors";
import { commonStyles } from "../theme/commonStyles";

export default function TicketScreen({ route, navigation }) {
    const { ticketId } = route.params;
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const [ticket, setTicket] = useState(undefined); //undefined - loading, null - not found
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const scrollRef = useRef(null);
    const headerHeight = useHeaderHeight();

    useEffect(() => {
        return onSnapshot(
            doc(db, "tickets", ticketId),
            (snap) => setTicket(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            () => setTicket(null)
        );
    }, [ticketId]);

    useEffect(() => {
        const q = query(collection(db, "tickets", ticketId, "ticketMessages"), orderBy("createdAt", "asc"));
        return onSnapshot(q, (snap) => setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {});
    }, [ticketId]);

    useEffect(() => {
        if (ticket) navigation.setOptions({ title: `Ticket #${ticket.number}` });
    }, [ticket?.number]);

    async function handleSend() {
        setSending(true);
        try {
            await replyTicket(ticketId, text.trim());
            setText("");
        } catch (e) {
            Alert.alert("Could not send", authErrorMessage(e));
        } finally {
            setSending(false);
        }
    }

    if (ticket === undefined) {
        return <View style={styles.center}><ActivityIndicator /></View>;
    }
    if (ticket === null) {
        return <View style={styles.center}><Text style={styles.muted}>This ticket is not available.</Text></View>;
    }

    const closed = ticket.status === "closed";

    return (
        <KeyboardAvoidingView 
            style={styles.screen} 
            behavior="padding"
            keyboardVerticalOffset={headerHeight}
        >
            <ScrollView
                ref={scrollRef}
                contentContainerStyle={styles.container}
                //The newest message stays in view
                onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            >
                <Text style={styles.subject}>{ticket.subject}</Text>
                <Text style={styles.muted}>{categoryLabel(ticket.category)} · {STATUS_LABELS[ticket.status]}</Text>

                {messages.map((m) => (
                    <View key={m.id} style={[styles.bubble, m.from === "admin" ? styles.fromSupport : styles.fromMe]}>
                        <Text style={styles.who}>{m.from === "admin" ? "Support" : "You"}</Text>
                        <Text style={styles.body}>{m.text}</Text>
                        <Text style={styles.time}>{m.createdAt?.toDate().toLocaleString("lt-LT") ?? ""}</Text>
                    </View>
                ))}
            </ScrollView>

            {closed ? (
                <View style={styles.footer}>
                    <Text style={styles.muted}>This ticket is closed. Open a new one if you still need help.</Text>
                </View>
            ) : (
                <View style={styles.footer}>
                    <TextInput
                        style={styles.input}
                        placeholderTextColor={colors.textFaint}
                        placeholder="Write a message"
                        value={text}
                        onChangeText={setText}
                        maxLength={2000}
                        multiline
                    />
                    <Pressable
                        style={[styles.button, (!text.trim() || sending) && styles.buttonDisabled]}
                        onPress={handleSend}
                        disabled={!text.trim() || sending}
                    >
                        {sending ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Send</Text>}
                    </Pressable>
                </View>
            )}
        </KeyboardAvoidingView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    container: { padding: 16, gap: 10 },
    subject: { color: c.text, fontSize: 20, fontWeight: "700" },
    bubble: { borderRadius: 10, borderWidth: 1, padding: 12, gap: 4, maxWidth: "90%" },
    fromMe: { alignSelf: "flex-end", backgroundColor: c.surface, borderColor: c.border },
    fromSupport: { alignSelf: "flex-start", backgroundColor: c.surface, borderColor: c.primary },
    who: { color: c.textMuted, fontSize: 12, fontWeight: "700" },
    body: { color: c.text, fontSize: 15 },
    time: { color: c.textFaint, fontSize: 11 },
    footer: { padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
    input: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, color: c.text, backgroundColor: c.surface, maxHeight: 120 },
    button: { backgroundColor: c.primary, padding: 12, borderRadius: 8, alignItems: "center" },
});