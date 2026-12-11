import { useMemo } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useNotifications } from "../hooks/useNotifications";
import { deleteAllNotifications, deleteNotification, markAllAsRead, markAsRead } from "../services/notificationsInbox";
import { formatMessageTime } from "../utils/dates";
import { openNotification } from "../services/notifications";
import { commonStyles } from "../theme/commonStyles";

//In-app notification inbox: tap marks as read, long press deletes
export default function NotificationsScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user } = useAuth();
    const { items, loading, unreadCount } = useNotifications(user.uid);

    const markAll = () =>
        markAllAsRead(user.uid).catch(() => Alert.alert("Error", "Could not update notifications."));

    function confirmDeleteAll() {
        Alert.alert("Delete all notifications?", "This cannot be undone.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete all",
                style: "destructive",
                onPress: () => deleteAllNotifications(user.uid).catch(() => Alert.alert("Error", "Could not delete the notifications.")),
            },
        ]);
    }

    function confirmDelete(item) {
        Alert.alert("Delete notification?", item.title, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => deleteNotification(user.uid, item.id).catch(() => Alert.alert("Error", "Could not delete the notification.")),
            },
        ]);
    }

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={colors.primary} />
            </View>
        );
    }

    return (
        <FlatList
            data={items}
            keyExtractor={(n) => n.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
                items.length > 0 ? (
                    <View style={styles.actions}>
                        <Pressable disabled={unreadCount === 0} onPress={markAll}>
                            <Text style={[styles.action, unreadCount === 0 && styles.actionOff]}>Mark all as read</Text>
                        </Pressable>
                        <Pressable onPress={confirmDeleteAll}>
                            <Text style={styles.actionDanger}>Delete all</Text>
                        </Pressable>
                    </View>
                ) : null
            }
            ListEmptyComponent={<Text style={styles.muted}>No notifications yet.</Text>}
            renderItem={({ item }) => (
                <Pressable
                    style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                    onPress={() => {
                        if (!item.readAt) markAsRead(user.uid, item.id).catch(() => {});
                        openNotification(item.data);
                    }}
                    onLongPress={() => confirmDelete(item)}
                >
                    <View style={[styles.dot, !item.readAt && styles.dotUnread]} />
                    <View style={styles.text}>
                        <Text style={[styles.title, !item.readAt && styles.titleUnread]}>{item.title}</Text>
                        <Text style={styles.body}>{item.body}</Text>
                    </View>
                    <View style={styles.meta}>
                        <Text style={styles.time}>{item.createdAt ? formatMessageTime(item.createdAt.toDate()) : ""}</Text>
                        <Pressable hitSlop={10} onPress={() => confirmDelete(item)}>
                            <Ionicons name="trash-outline" size={18} color={colors.textFaint} />
                        </Pressable>
                    </View>
                </Pressable>
            )}
        />
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    list: { padding: 16, gap: 10 },
    muted: { color: c.textMuted, textAlign: "center", marginTop: 24 },
    actions: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4, paddingBottom: 4 },
    action: { color: c.accent, fontWeight: "600" },
    actionOff: { color: c.textFaint },
    actionDanger: { color: c.danger, fontWeight: "600" },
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
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "transparent" },
    dotUnread: { backgroundColor: c.accent },
    text: { flex: 1, gap: 2 },
    title: { fontSize: 16, color: c.text },
    titleUnread: { fontWeight: "700" },
    body: { color: c.textMuted },
    meta: { alignItems: "flex-end", gap: 10 },
    time: { fontSize: 12, color: c.textFaint },
});
