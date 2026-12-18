import { useTheme } from "../context/ThemeContext";
import { useEffect, useRef, useState, useMemo } from "react";
import { useHeaderHeight } from "@react-navigation/elements";
import {
    View,
    Text,
    TextInput,
    Pressable,
    FlatList,
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    StyleSheet,
} from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import {
    MAX_MESSAGE_LENGTH,
    markConversationRead,
    newMessageId,
    roleFields,
    sendMessage,
    uploadChatImage,
} from "../services/chat";
import ChatImage from "../components/ChatImage";
import { authErrorMessage } from "../utils/authErrors";
import { formatMessageTime } from "../utils/dates";
import { isOnline, OFFLINE_MESSAGE } from "../utils/network";
import { markChatNotificationsRead } from "../services/notificationsInbox";
import Avatar from "../components/Avatar";
import { commonStyles } from "../theme/commonStyles";

const PAGE_SIZE = 50;
const OPEN_STATUSES = ["confirmed", "checkedIn"];
const PHOTO_QUALITY = 0.5;

//The conversation ID is the reservation ID
export default function ChatScreen({ route, navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { conversationId } = route.params;
    const { user, profile } = useAuth();
    const { unreadField, otherName, otherIdField } = roleFields(profile.role);
    const focused = useIsFocused();
    const headerHeight = useHeaderHeight();

    const [conversation, setConversation] = useState(undefined); // undefined - loading, null - not found
    const [reservation, setReservation] = useState(null);
    const [now, setNow] = useState(Date.now());
    const [messages, setMessages] = useState([]);
    const [count, setCount] = useState(PAGE_SIZE);
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    //ID of a message that failed to send. A repeated send of the same text reuses it, so the server saves it once
    const pendingText = useRef(null);

    useEffect(() => {
        return onSnapshot(
            doc(db, "conversations", conversationId),
            (snap) => setConversation(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            () => setConversation(null)
        );
    }, [conversationId]);

    //Messages can be sent only while the reservation is active, the server checks it too
    useEffect(() => {
        return onSnapshot(
            doc(db, "reservations", conversationId),
            (snap) => setReservation(snap.exists() ? snap.data() : null),
            () => setReservation(null)
        );
    }, [conversationId]);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
        return () => clearInterval(timer);
    }, []);

    //Newest first, the list is shown upside down so it starts at the bottom
    useEffect(() => {
        const q = query(
            collection(db, "conversations", conversationId, "messages"),
            orderBy("createdAt", "desc"),
            limit(count)
        );
        return onSnapshot(
            q,
            (snap) => {
                //"estimate": a new message has no server time for a moment, device time is used meanwhile
                setMessages(
                    snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))
                );
            },
            (e) => setError(authErrorMessage(e))
        );
    }, [conversationId, count]);

    useEffect(() => {
        if (!conversation) return;
        navigation.setOptions({ 
            title: conversation[otherName],
            headerTitle: () => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Avatar 
                        uid={conversation[otherIdField]}
                        name={conversation[otherName]} 
                        size={32} 
                    />
                    <Text style={{ 
                        color: colors.text, 
                        fontSize: 17, 
                        fontWeight: "600" }}
                    >
                        {conversation[otherName]}
                    </Text>
                </View>
            ),
        });
    }, [conversation, navigation, otherName, otherIdField, colors]);

    //Messages are read while the chat is open and visible
    const unread = conversation?.[unreadField] ?? 0;
    useEffect(() => {
        if (!focused) return;
        markChatNotificationsRead(user.uid, conversationId).catch(() => {});
        if (unread > 0) markConversationRead(conversationId, unreadField).catch(() => {});
    }, [focused, unread, conversationId, unreadField, user.uid]);

    const isOpen =
        !!reservation && OPEN_STATUSES.includes(reservation.status) && reservation.endAt.toMillis() > now;

    //Shared by text and photos: connection check, busy state and error message
    async function run(action) {
        if (!(await isOnline())) {
            setError(OFFLINE_MESSAGE);
            return false;
        }
        setError("");
        setSending(true);
        try {
            await action();
            return true;
        } catch (e) {
            setError(authErrorMessage(e));
            return false;
        } finally {
            setSending(false);
        }
    }

    async function handleSend() {
        const body = text.trim();
        if (!body || sending) return;

        const id = pendingText.current?.body === body ? pendingText.current.id : newMessageId(conversationId);
        pendingText.current = { body, id };
        setText("");

        const ok = await run(() => sendMessage(conversationId, id, { text: body }));
        if (ok) pendingText.current = null;
        //Message is returned to the input, so it is not lost
        else setText(body);
    }

    async function sendPhoto(uri) {
        const id = newMessageId(conversationId);
        await run(async () => {
            const imagePath = await uploadChatImage(conversationId, id, uri);
            await sendMessage(conversationId, id, { imagePath });
        });
    }

    async function takePhoto() {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
            Alert.alert("Camera access needed", "Allow camera access in the phone settings to take photos.");
            return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: PHOTO_QUALITY });
        if (!result.canceled) sendPhoto(result.assets[0].uri);
    }

    async function choosePhoto() {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: PHOTO_QUALITY });
        if (!result.canceled) sendPhoto(result.assets[0].uri);
    }

    function handleAttach() {
        Alert.alert("Send a photo", undefined, [
            { text: "Take photo", onPress: takePhoto },
            { text: "Choose from library", onPress: choosePhoto },
            { text: "Cancel", style: "cancel" },
        ]);
    }

    if (conversation === undefined) {
        return (
            <View style={styles.center}>
                <ActivityIndicator />
            </View>
        );
    }

    if (conversation === null) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>This conversation is no longer available.</Text>
            </View>
        );
    }

    return (
        
        <KeyboardAvoidingView
            style={styles.screen}
            behavior= "padding"
            keyboardVerticalOffset={headerHeight}
        >
            <FlatList
                inverted
                data={messages}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                keyboardShouldPersistTaps="handled"
                onEndReached={() => {
                    //A full page means there may be older messages
                    if (messages.length >= count) setCount((c) => c + PAGE_SIZE);
                }}
                renderItem={({ item }) => {
                    const mine = item.senderId === user.uid;
                    return (
                        <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                            {!!item.imagePath && <ChatImage path={item.imagePath} />}
                            {!!item.text && <Text style={mine ? styles.mineText : styles.theirsText}>{item.text}</Text>}
                            <Text style={[styles.time, mine && styles.mineTime]}>
                                {item.createdAt ? formatMessageTime(item.createdAt.toDate()) : ""}
                            </Text>
                        </View>
                    );
                }}
            />
            {/* Shown above the list instead of ListEmptyComponent, which is flipped differently on iOS and Android */}
            {messages.length === 0 && <Text style={[styles.muted, styles.empty]}>No messages yet. Say hello!</Text>}

            {!!error && <Text style={styles.error}>{error}</Text>}

            {isOpen ? (
                <View style={styles.inputRow}>
                    <Pressable style={styles.attach} onPress={handleAttach} disabled={sending}>
                        <Ionicons name="camera-outline" size={26} color={sending ? colors.textFaint : colors.text} />
                    </Pressable>
                    <TextInput
                        placeholderTextColor={colors.textFaint}
                        style={styles.input}
                        placeholder="Message..."
                        value={text}
                        onChangeText={setText}
                        maxLength={MAX_MESSAGE_LENGTH}
                        multiline
                    />
                    <Pressable
                        style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}
                        onPress={handleSend}
                        disabled={!text.trim() || sending}
                    >
                        {sending ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name="send" size={18} color={colors.onPrimary} />}
                    </Pressable>
                </View>
            ) : (
                <Text style={styles.readOnly}>
                    This conversation is read-only, because the reservation is over or cancelled.
                </Text>
            )}
        </KeyboardAvoidingView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    muted: { color: c.textMuted, textAlign: "center" },
    empty: { position: "absolute", top: 24, left: 0, right: 0 },
    list: { padding: 12, gap: 6 },
    bubble: { maxWidth: "80%", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
    mine: { alignSelf: "flex-end", backgroundColor: c.primary },
    theirs: { alignSelf: "flex-start", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
    mineText: { color: c.onPrimary, fontSize: 15 },
    theirsText: { color: c.text, fontSize: 15 },
    time: { fontSize: 11, color: c.textFaint, alignSelf: "flex-end" },
    mineTime: { color: c.onPrimary, opacity: 0.7 },
    error: { color: c.danger, textAlign: "center", paddingHorizontal: 12, paddingTop: 6 },
    readOnly: {
        color: c.textMuted,
        textAlign: "center",
        padding: 14,
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
    },
    inputRow: {
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 8,
        padding: 10,
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
    },
    attach: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
    input: {
        color: c.text,
        flex: 1,
        maxHeight: 110,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 18,
        paddingHorizontal: 14,
        paddingVertical: 8,
        fontSize: 15,
    },
    send: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: c.primary,
        alignItems: "center",
        justifyContent: "center",
    },
    sendDisabled: { opacity: 0.4 },
});
