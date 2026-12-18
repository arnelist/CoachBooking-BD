import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, FlatList, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { useConversations } from "../hooks/useConversations";
import { roleFields } from "../services/chat";
import { authErrorMessage } from "../utils/authErrors";
import { formatDay, formatMessageTime } from "../utils/dates";
import Avatar from "../components/Avatar";
import { commonStyles } from "../theme/commonStyles";

//Same screen for clients and trainers, the other person is picked by the user's role
export default function ConversationsScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const { conversations, loading, error } = useConversations(user.uid, profile.role);
    const { unreadField, otherName, otherIdField } = roleFields(profile.role);

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    return (
        <FlatList
            data={conversations}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
                <Text style={styles.muted}>
                    {error
                        ? authErrorMessage(error)
                        : "No messages yet. Open an upcoming reservation and tap Message to start a conversation."}
                </Text>
            }
            renderItem={({ item }) => {
                const unread = item[unreadField] ?? 0;
                const mine = item.lastSenderId === user.uid;
                return (
                    <Pressable
                        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                        onPress={() => navigation.navigate("Chat", { conversationId: item.id })}
                    >
                        <Avatar uid={item[otherIdField]} name={item[otherName]} size={44} />
                        <View style={styles.text}>
                            <Text style={styles.name}>{item[otherName]}</Text>
                            <Text style={styles.session}>
                                {formatDay(item.date)} · {item.startTime}–{item.endTime}
                            </Text>
                            <Text style={[styles.preview, unread > 0 && styles.previewUnread]} numberOfLines={1}>
                                {mine ? "You: " : ""}
                                {item.lastMessage}
                            </Text>
                        </View>
                        <View style={styles.meta}>
                            <Text style={styles.time}>{formatMessageTime(item.lastMessageAt.toDate())}</Text>
                            {unread > 0 && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
                                </View>
                            )}
                        </View>
                    </Pressable>
                );
            }}
        />
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    list: { padding: 16, gap: 10 },
    muted: { color: c.textMuted, textAlign: "center", marginTop: 24 },
    card: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
    },
    text: { flex: 1, gap: 2 },
    name: { fontSize: 16, fontWeight: "700", color: c.text },
    session: { fontSize: 13, color: c.textFaint },
    preview: { color: c.textMuted },
    previewUnread: { color: c.text, fontWeight: "600" },
    meta: { alignItems: "flex-end", gap: 6 },
    time: { fontSize: 12, color: c.textFaint },
    badge: {
        minWidth: 20,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor: c.primary,
        alignItems: "center",
    },
    badgeText: { color: c.onPrimary, fontSize: 12, fontWeight: "700" },
});
