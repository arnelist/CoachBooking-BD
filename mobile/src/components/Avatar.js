import { usePhotoUrl } from "../hooks/usePhotoUrl";
import { useState } from "react";
import { View, Text, Image, Modal, Pressable } from "react-native";

//Same person, same colour
function colorFor(uid) {
    let hash = 0;
    for (const ch of uid) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${hash}, 45%, 42%)`;
}

const initials = (name) => (name ?? "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

//Profile photo, or the initials on a coloured circle when there is none
export default function Avatar({ uid, name, size = 44, zoomable = false }) {
    const url = usePhotoUrl(uid);
    const [open, setOpen] = useState(false);
    const circle = { width: size, height: size, borderRadius: size / 2 };

    if (!url) {
        return (
            <View style={[circle, { backgroundColor: colorFor(uid), alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: size * 0.38 }}>{initials(name)}</Text>
            </View>
        );
    }

    const image = <Image source={{ uri: url }} style={circle} />;
    if (!zoomable) return image;

    return (
        <>
            <Pressable onPress={() => setOpen(true)}>{image}</Pressable>
            <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
                <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.9)", justifyContent: "center" }} onPress={() => setOpen(false)}>
                    <Image source={{ uri: url }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
                </Pressable>
            </Modal>
        </>
    );
}