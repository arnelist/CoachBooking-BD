import { createNativeStackNavigator } from "@react-navigation/native-stack";
import ClientProfileScreen from "../screens/ClientProfileScreen";
import TrainerProfileScreen from "../screens/TrainerProfileScreen";
import SettingsScreen from "../screens/SettingsScreen";

const Stack = createNativeStackNavigator();

//Profile tab: profile -> settings
function createProfileStack(ProfileScreen) {
    return function ProfileStack() {
        return (
            <Stack.Navigator>
                <Stack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: "Profile" }} />
                <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
            </Stack.Navigator>
        );
    };
}

export const ClientProfileStack = createProfileStack(ClientProfileScreen);
export const TrainerProfileStack = createProfileStack(TrainerProfileScreen);
