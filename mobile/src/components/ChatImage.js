import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from "react";
import { View, Image, Modal, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { getDownloadURL, ref } from "firebase/storage";
import { storage } from "../services/firebase";

//Photo of a chat message. Tap to see it full screen
export default function ChatImage({ path }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const [url, setUrl] = useState(null);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getDownloadURL(ref(storage, path))
            .then((value) => {
                if (!cancelled) setUrl(value);
            })
            .catch(() => {
                if (!cancelled) setFailed(true);
            });
        return () => {
            cancelled = true;
        };
    }, [path]);

    if (failed || !url) {
        return (
            <View style={styles.placeholder}>
                {!failed && <ActivityIndicator />}
            </View>
        );
    }

    return (
        <>
            <Pressable onPress={() => setOpen(true)}>
                <Image source={{ uri: url }} style={styles.thumb} />
            </Pressable>
            <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
                <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
                    <Image source={{ uri: url }} style={styles.full} resizeMode="contain" />
                </Pressable>
            </Modal>
        </>
    );
}

const makeStyles = (c) => StyleSheet.create({
    thumb: { width: 220, height: 165, borderRadius: 10, backgroundColor: c.border },
    placeholder: {
        width: 220,
        height: 165,
        borderRadius: 10,
        backgroundColor: c.border,
        alignItems: "center",
        justifyContent: "center",
    },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.9)", justifyContent: "center" },
    full: { width: "100%", height: "100%" },
});
