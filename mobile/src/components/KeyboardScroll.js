import { KeyboardAvoidingView, ScrollView } from "react-native";
import { useHeaderHeight } from "@react-navigation/elements";

//Scrollable form that stays above the keyboard (Android runs edge-to-edge, so the window no longer resizes)
export default function KeyboardScroll({ contentContainerStyle, children }) {
    const headerHeight = useHeaderHeight();
    return (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
            <ScrollView contentContainerStyle={contentContainerStyle} keyboardShouldPersistTaps="handled">
                {children}
            </ScrollView>
        </KeyboardAvoidingView>
    );
}