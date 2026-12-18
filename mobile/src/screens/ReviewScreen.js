import { useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useMyReviews } from "../hooks/useMyReviews";
import { saveReview, deleteReview } from "../services/reviews";
import { authErrorMessage } from "../utils/authErrors";
import Stars from "../components/Stars";
import { commonStyles } from "../theme/commonStyles";
import KeyboardScroll from "../components/KeyboardScroll";

const MAX_COMMENT = 500;

//Write, edit or delete the review of one finished session
export default function ReviewScreen({ route, navigation }) {
    const { user } = useAuth();
    const reviews = useMyReviews(user.uid);
    if (reviews === undefined) return <ActivityIndicator style={{ marginTop: 24 }} />;
    return <ReviewForm route={route} navigation={navigation} review={reviews[route.params.reservationId]} />;
}

function ReviewForm({ route, navigation, review }) {
    const { reservationId, trainerName } = route.params;
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const [rating, setRating] = useState(review?.rating ?? 0);
    const [comment, setComment] = useState(review?.comment ?? "");
    const [busy, setBusy] = useState(false);

    async function handleSave() {
        if (!rating) {
            Alert.alert("Choose a rating", "Tap the stars to rate the session.");
            return;
        }
        setBusy(true);
        try {
            await saveReview(reservationId, rating, comment);
            navigation.goBack();
        } catch (e) {
            Alert.alert("Could not save", authErrorMessage(e));
            setBusy(false);
        }
    }

    function confirmDelete() {
        Alert.alert("Delete review?", "Your rating and comment will be removed.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: handleDelete },
        ]);
    }

    async function handleDelete() {
        setBusy(true);
        try {
            await deleteReview(reservationId);
            navigation.goBack();
        } catch (e) {
            Alert.alert("Could not delete", authErrorMessage(e));
            setBusy(false);
        }
    }

    return (
        <KeyboardScroll contentContainerStyle={styles.container} >
            <Text style={styles.title}>How was your session with {trainerName}?</Text>

            {review?.hidden ? (
                <>
                    <Stars value={review.rating} size={28} />
                    <Text style={styles.muted}>This review was hidden by an administrator and cannot be changed. You can still delete it.</Text>
                    {!!review.comment && <Text style={styles.text}>{review.comment}</Text>}
                </>
            ) : (
                <>
                    <Stars value={rating} onChange={setRating} size={36} />
                    <TextInput
                        style={styles.input}
                        placeholder="Comment (optional)"
                        placeholderTextColor={colors.textFaint}
                        value={comment}
                        onChangeText={setComment}
                        maxLength={MAX_COMMENT}
                        multiline
                    />
                    <Text style={styles.muted}>{comment.length}/{MAX_COMMENT}. Other users see your first name and the first letter of your last name.</Text>
                    <Pressable style={[styles.primary, busy && styles.disabled]} onPress={handleSave} disabled={busy}>
                        {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{review ? "Save changes" : "Post review"}</Text>}
                    </Pressable>
                </>
            )}

            {!!review?.reply && (
                <View style={styles.reply}>
                    <Text style={styles.replyTitle}>Reply from {trainerName}</Text>
                    <Text style={styles.text}>{review.reply.text}</Text>
                </View>
            )}

            {!!review && (
                <Pressable style={[styles.outline, busy && styles.disabled]} onPress={confirmDelete} disabled={busy}>
                    <Text style={styles.dangerText}>Delete review</Text>
                </Pressable>
            )}
        </KeyboardScroll>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { padding: 16, gap: 12 },
    title: { fontSize: 18, fontWeight: "700", color: c.text },
    text: { color: c.text },
    muted: { color: c.textMuted, fontSize: 13 },
    input: {
        minHeight: 110, textAlignVertical: "top",
        borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8,
        padding: 12, color: c.text, backgroundColor: c.surface,
    },
    primary: { backgroundColor: c.primary, borderRadius: 8, padding: 14, alignItems: "center" },
    primaryText: { color: c.onPrimary, fontWeight: "600" },
    outline: { borderWidth: 1, borderColor: c.danger, borderRadius: 8, padding: 14, alignItems: "center" },
    dangerText: { color: c.danger, fontWeight: "600" },
    reply: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 8, padding: 12, gap: 4 },
    replyTitle: { fontWeight: "700", color: c.text },
});
