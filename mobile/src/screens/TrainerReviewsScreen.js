import { useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, ActivityIndicator, Alert, Modal, StyleSheet } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { replyReview } from "../services/reviews";
import { authErrorMessage } from "../utils/authErrors";
import TrainerReviews from "../components/TrainerReviews";
import { commonStyles } from "../theme/commonStyles";
import KeyboardScroll from "../components/KeyboardScroll";

const MAX_REPLY = 500;

//The trainer reads the reviews of their sessions and answers them publicly
export default function TrainerReviewsScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, trainer } = useAuth();
    const [editing, setEditing] = useState(null); //the review being answered
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);

    function openReply(review) {
        setEditing(review);
        setText(review.reply?.text ?? "");
    }

    async function save(value) {
        setBusy(true);
        try {
            await replyReview(editing.id, value);
            setEditing(null);
        } catch (e) {
            Alert.alert("Could not save", authErrorMessage(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <KeyboardScroll contentContainerStyle={styles.container} >
            <Text style={styles.muted}>Clients see your replies under their review. Reviews hidden by an administrator are not shown here.</Text>
            <TrainerReviews
                trainerId={user.uid}
                trainer={trainer}
                renderAction={(review) => (
                    <Pressable onPress={() => openReply(review)}>
                        <Text style={styles.link}>{review.reply ? "Edit reply" : "Reply"}</Text>
                    </Pressable>
                )}
            />

            <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
                <View style={styles.backdrop}>
                    <View style={styles.dialog}>
                        <Text style={styles.title}>Reply to {editing?.clientName}</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Your reply"
                            placeholderTextColor={colors.textFaint}
                            value={text}
                            onChangeText={setText}
                            maxLength={MAX_REPLY}
                            multiline
                            autoFocus
                        />
                        <Text style={styles.muted}>{text.length}/{MAX_REPLY}. The reply is public.</Text>
                        <Pressable style={[styles.primary, (busy || !text.trim()) && styles.disabled]} onPress={() => save(text)} disabled={busy || !text.trim()}>
                            {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Save reply</Text>}
                        </Pressable>
                        {!!editing?.reply && (
                            <Pressable style={[styles.outline, busy && styles.disabled]} onPress={() => save("")} disabled={busy}>
                                <Text style={styles.dangerText}>Remove reply</Text>
                            </Pressable>
                        )}
                        <Pressable style={styles.outline} onPress={() => setEditing(null)} disabled={busy}>
                            <Text style={styles.outlineText}>Cancel</Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </KeyboardScroll>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { padding: 16, gap: 12 },
    muted: { color: c.textMuted, fontSize: 13 },
    link: { color: c.accent, fontWeight: "600" },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 24 },
    dialog: { backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 16, gap: 10 },
    input: {
        minHeight: 100, textAlignVertical: "top", borderWidth: 1, borderColor: c.borderStrong,
        borderRadius: 8, padding: 12, color: c.text, backgroundColor: c.surface,
    },
    primary: { backgroundColor: c.primary, borderRadius: 8, padding: 14, alignItems: "center" },
    primaryText: { color: c.onPrimary, fontWeight: "600" },
    outline: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 14, alignItems: "center" },
    outlineText: { color: c.text, fontWeight: "600" },
    dangerText: { color: c.danger, fontWeight: "600" },
});
