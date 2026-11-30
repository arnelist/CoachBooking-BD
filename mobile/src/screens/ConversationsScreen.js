import { View, Text, Pressable, FlatList, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { useConversations } from "../hooks/useConversations";
import { roleFields } from "../services/chat";
import { authErrorMessage } from "../utils/authErrors";
import { formatMessageTime } from "../utils/dates";

//Same screen for clients and trainers, the other person is picked by the user's role
export default function ConversationsScreen({ navigation }) {
    const { user, profile } = useAuth();
    const { conversations, loading, error } = useConversations(user.uid, profile.role);
    const { unreadField, otherName } = roleFields(profile.role);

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
                        <View style={styles.text}>
                            <Text style={styles.name}>{item[otherName]}</Text>
                            <Text style={styles.session}>
                                {item.date}, {item.startTime}–{item.endTime}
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

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    list: { padding: 16, gap: 10 },
    muted: { color: "#6b7280", textAlign: "center", marginTop: 24 },
    card: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: "#fff",
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        padding: 16,
    },
    pressed: { opacity: 0.6 },
    text: { flex: 1, gap: 2 },
    name: { fontSize: 16, fontWeight: "700", color: "#111827" },
    session: { fontSize: 13, color: "#9ca3af" },
    preview: { color: "#6b7280" },
    previewUnread: { color: "#111827", fontWeight: "600" },
    meta: { alignItems: "flex-end", gap: 6 },
    time: { fontSize: 12, color: "#9ca3af" },
    badge: {
        minWidth: 20,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor: "#111827",
        alignItems: "center",
    },
    badgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
