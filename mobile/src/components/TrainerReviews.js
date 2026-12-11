import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { useTheme } from "../context/ThemeContext";
import { ratingAverage } from "../utils/reviews";
import Stars from "./Stars";
import { commonStyles } from "../theme/commonStyles";

const SHOWN = 10;
const COLLAPSED = 3;

//The latest visible reviews of a trainer, with the big average on top and the trainer's reply.
//trainer gives the totals, renderAction adds a button under a review (trainer's own screen)
export default function TrainerReviews({ trainerId, trainer, renderAction }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const [reviews, setReviews] = useState(undefined);
    const [all, setAll] = useState(false);

    useEffect(() => {
        const q = query(
            collection(db, "reviews"),
            where("trainerId", "==", trainerId),
            where("hidden", "==", false),
            orderBy("createdAt", "desc"),
            limit(SHOWN)
        );
        return onSnapshot(
            q,
            (snap) => setReviews(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
            () => setReviews([])
        );
    }, [trainerId]);

    if (!reviews || reviews.length === 0) return null;
    const visible = all ? reviews : reviews.slice(0, COLLAPSED);
    const average = trainer ? ratingAverage(trainer) : null;

    return (
        <View style={styles.section}>
            <View style={styles.header}>
                <Text style={styles.title}>Reviews</Text>
                {reviews.length > COLLAPSED && (
                    <Pressable onPress={() => setAll((v) => !v)}>
                        <Text style={styles.link}>{all ? "Show less" : "See all"}</Text>
                    </Pressable>
                )}
            </View>

            {average !== null && (
                <View style={styles.summary}>
                    <Text style={styles.average}>{average.toFixed(1)}</Text>
                    <View style={styles.summaryText}>
                        <Stars value={average} size={14} />
                        <Text style={styles.meta}>Based on {trainer.ratingCount} {trainer.ratingCount === 1 ? "review" : "reviews"}</Text>
                    </View>
                </View>
            )}

            {visible.map((r) => (
                <View key={r.id} style={styles.review}>
                    <View style={styles.row}>
                        <Text style={styles.name}>{r.clientName}</Text>
                        <Text style={styles.meta}>{r.createdAt?.toDate().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) ?? ""}</Text>
                    </View>
                    <Stars value={r.rating} size={14} />
                    {!!r.comment && <Text style={styles.text}>{r.comment}</Text>}
                    {!!r.reply && (
                        <View style={styles.reply}>
                            <Text style={styles.replyTitle}>Trainer's reply</Text>
                            <Text style={styles.text}>{r.reply.text}</Text>
                        </View>
                    )}
                    {renderAction?.(r)}
                </View>
            ))}
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    section: { gap: 10 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    link: { color: c.accent, fontSize: 13 },
    summary: { flexDirection: "row", alignItems: "center", gap: 12 },
    average: { fontSize: 32, fontWeight: "700", color: c.text },
    summaryText: { gap: 2 },
    review: { gap: 4, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    name: { color: c.text, fontWeight: "600" },
    meta: { color: c.textMuted, fontSize: 12 },
    text: { color: c.text },
    reply: { marginTop: 4, marginLeft: 12, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: c.border, gap: 2 },
    replyTitle: { color: c.textMuted, fontSize: 13, fontWeight: "600" },
});
