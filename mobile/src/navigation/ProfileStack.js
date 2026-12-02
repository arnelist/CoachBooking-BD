import { createNativeStackNavigator } from "@react-navigation/native-stack";
import ClientProfileScreen from "../screens/ClientProfileScreen";
import TrainerProfileScreen from "../screens/TrainerProfileScreen";
import SettingsScreen from "../screens/SettingsScreen";
import TrainerEditProfileScreen from "../screens/TrainerEditProfileScreen";

const Stack = createNativeStackNavigator();

//Profile tab: profile -> settings
function createProfileStack(ProfileScreen, EditScreen) {
    return function ProfileStack() {
        return (
            <Stack.Navigator>
                <Stack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: "Profile" }} />
                <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
                {EditScreen && (
                    <Stack.Screen name="EditProfile" component={EditScreen} options={{ title: "Edit Profile" }} />
                )}
            </Stack.Navigator>
        );
    };
}

export const ClientProfileStack = createProfileStack(ClientProfileScreen);
export const TrainerProfileStack = createProfileStack(TrainerProfileScreen, TrainerEditProfileScreen);
