import { createNativeStackNavigator } from "@react-navigation/native-stack";
import ConversationsScreen from "../screens/ConversationsScreen";
import ChatScreen from "../screens/ChatScreen";

const Stack = createNativeStackNavigator();

//Messages tab of both roles: conversations -> chat
export default function MessagesStack() {
    return (
        <Stack.Navigator>
            <Stack.Screen
                name="Conversations"
                component={ConversationsScreen}
                options={{ title: "Messages" }}
            />
            <Stack.Screen name="Chat" component={ChatScreen} options={{ title: "Chat" }} />
        </Stack.Navigator>
    );
}
