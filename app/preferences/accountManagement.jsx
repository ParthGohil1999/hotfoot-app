import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Modal,
    Alert,
    ActivityIndicator,
    ScrollView,
    Platform
} from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from "expo-router";
import { useAuth, useClerk } from "@clerk/clerk-expo";
import {
    getFirestore,
    doc,
    deleteDoc,
    collection,
    query,
    where,
    getDocs,
    getDoc,
    enableNetwork,
} from "firebase/firestore";
import useUserStore from "../store/userZustandStore";
import { Trash2, ArrowLeft, AlertTriangle, Database, Shield, User, MessageCircle } from "lucide-react-native";
import LottieView from "lottie-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withSpring,
    withDelay,
    interpolate,
} from 'react-native-reanimated';

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;
const VERIFICATION_DELAY_MS = 500;

const AccountManagement = () => {
    const router = useRouter();
    const { signOut, userId } = useAuth();
    const { user } = useClerk();
    const [modalVisible, setModalVisible] = useState(false);
    const [loadingModalVisible, setLoadingModalVisible] = useState(false);
    const db = getFirestore();

    // Animation values
    const headerOpacity = useSharedValue(0);
    const contentOpacity = useSharedValue(0);
    const buttonOpacity = useSharedValue(0);

    React.useEffect(() => {
        // Entrance animations
        headerOpacity.value = withDelay(200, withSpring(1, { damping: 15 }));
        contentOpacity.value = withDelay(400, withSpring(1, { damping: 15 }));
        buttonOpacity.value = withDelay(600, withSpring(1, { damping: 15 }));
    }, []);

    const withRetry = async (operation, maxRetries = MAX_RETRIES) => {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                await enableNetwork(db);
                return await operation();
            } catch (error) {
                if (attempt === maxRetries) throw error;
                console.warn(
                    `Attempt ${attempt} failed, retrying in ${RETRY_DELAY_MS}ms...`
                );
                await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
            }
        }
    };

    const handleDeleteAccount = async () => {
        setLoadingModalVisible(true);
        try {
            console.log("Starting account deletion for user:", userId);
            if (!userId) throw new Error("No user ID provided");

            // Delete AI chat history and conversations
            console.log("Deleting AI conversations...");
            const conversationsQuery = query(
                collection(db, "conversations"),
                where("userId", "==", userId)
            );
            const conversationSnapshot = await withRetry(() =>
                getDocs(conversationsQuery)
            );
            console.log(
                `Found ${conversationSnapshot.docs.length} conversations to delete.`
            );

            const deleteConversationPromises = conversationSnapshot.docs.map(
                (docSnapshot) =>
                    withRetry(() => deleteDoc(doc(db, "conversations", docSnapshot.id)))
            );
            await Promise.all(deleteConversationPromises);
            console.log("AI conversations deleted successfully.");

            // Delete user preferences and settings
            console.log("Deleting user settings...");
            const settingsRef = doc(db, "userSettings", userId);
            await withRetry(() => deleteDoc(settingsRef));
            console.log("User settings deleted successfully.");

            console.log("Deleting user document...");
            const userRef = doc(db, "users", userId);
            await withRetry(() => deleteDoc(userRef));
            console.log("User document deletion attempted.");

            console.log("Verifying user document deletion...");
            await new Promise((resolve) =>
                setTimeout(resolve, VERIFICATION_DELAY_MS)
            );
            let verificationAttempts = 0;
            let userDoc;
            do {
                userDoc = await withRetry(() => getDoc(userRef));
                if (!userDoc.exists()) break;
                verificationAttempts++;
                console.warn(
                    `Verification attempt ${verificationAttempts}: Document still exists.`
                );
                await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
            } while (verificationAttempts < MAX_RETRIES);

            if (userDoc.exists()) {
                console.error(
                    "User document data after failed deletion:",
                    userDoc.data()
                );
                throw new Error("User document still exists after deletion attempts");
            }
            console.log("User document confirmed deleted.");

            // Delete the Clerk user account properly
            if (user) {
                console.log("Deleting Clerk user...");
                try {
                    await withRetry(() => user.delete());
                    console.log("Clerk user deleted successfully.");
                } catch (clerkError) {
                    console.error("Error deleting Clerk user:", clerkError);
                }
            } else {
                console.warn("No Clerk user object found to delete");
            }

            console.log("Clearing local user data...");
            useUserStore.getState().clearUserData();
            console.log("Local user data cleared.");

            console.log("Signing out...");
            await signOut();
            console.log("Sign-out complete.");

            setLoadingModalVisible(false);
            Alert.alert(
                "Account Deleted",
                "Your account and all associated data have been permanently deleted."
            );

            setTimeout(() => {
                console.log("Navigating to /auth...");
                router.replace("/auth");
            }, 0);
        } catch (error) {
            console.error("Error deleting account:", error);
            setLoadingModalVisible(false);
            if (error.message.includes("navigate before mounting")) {
                console.log("Ignoring navigation error, deletion succeeded.");
                return;
            }
            let errorMessage = "Failed to delete account. Please try again.";
            if (error.code === "permission-denied") {
                errorMessage = "Permission denied. Please contact support.";
            } else if (error.code === "unavailable") {
                errorMessage =
                    "Network error. Please check your connection and try again.";
            } else if (error.message.includes("still exists")) {
                errorMessage =
                    "Failed to fully delete account data. Please try again or contact support.";
            }
            Alert.alert("Error", errorMessage);
        }
    };

    const headerAnimatedStyle = useAnimatedStyle(() => {
        return {
            opacity: headerOpacity.value,
            transform: [{ translateY: interpolate(headerOpacity.value, [0, 1], [-30, 0]) }],
        };
    });

    const contentAnimatedStyle = useAnimatedStyle(() => {
        return {
            opacity: contentOpacity.value,
            transform: [{ translateY: interpolate(contentOpacity.value, [0, 1], [50, 0]) }],
        };
    });

    const buttonAnimatedStyle = useAnimatedStyle(() => {
        return {
            opacity: buttonOpacity.value,
            transform: [{ translateY: interpolate(buttonOpacity.value, [0, 1], [30, 0]) }],
        };
    });

    return (
        <LinearGradient colors={["#0A0A0A", "#1A1A1A", "#0A0A0A"]} style={styles.container}>
            <SafeAreaView style={styles.safeArea}>
                {/* Header */}
                <Animated.View style={[styles.header, headerAnimatedStyle]}>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => router.back()}
                    >
                        <ArrowLeft size={24} color="#FFFFFF" strokeWidth={2} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Account Management</Text>
                    <View style={styles.headerSpacer} />
                </Animated.View>

                <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
                    {/* Content */}
                    <Animated.View style={[styles.content, contentAnimatedStyle]}>
                        {/* Warning Card */}
                        <View style={[styles.card, styles.warningCard]}>
                            <View style={styles.cardHeader}>
                                <AlertTriangle size={24} color="#F59E0B" strokeWidth={2} />
                                <Text style={styles.cardTitle}>Permanent Account Deletion</Text>
                            </View>
                            <Text style={styles.warningText}>
                                Deleting your account is permanent and cannot be undone. Please review what will be deleted below.
                            </Text>
                        </View>

                        {/* Data Deletion Info */}
                        <View style={styles.card}>
                            <View style={styles.cardHeader}>
                                <Database size={24} color="#60A5FA" strokeWidth={2} />
                                <Text style={styles.cardTitle}>What Gets Deleted</Text>
                            </View>
                            
                            <View style={styles.deletionList}>
                                <View style={styles.deletionItem}>
                                    <MessageCircle size={20} color="#CCCCCC" />
                                    <Text style={styles.deletionItemText}>
                                        All AI conversations and chat history
                                    </Text>
                                </View>
                                <View style={styles.deletionItem}>
                                    <User size={20} color="#CCCCCC" />
                                    <Text style={styles.deletionItemText}>
                                        Your personal profile and account information
                                    </Text>
                                </View>
                                <View style={styles.deletionItem}>
                                    <Shield size={20} color="#CCCCCC" />
                                    <Text style={styles.deletionItemText}>
                                        Saved preferences and app settings
                                    </Text>
                                </View>
                                <View style={styles.deletionItem}>
                                    <Database size={20} color="#CCCCCC" />
                                    <Text style={styles.deletionItemText}>
                                        All stored data and model configurations
                                    </Text>
                                </View>
                                
                            </View>
                        </View>

                        {/* Privacy Notice */}
                        <View style={styles.card}>
                            <View style={styles.cardHeader}>
                                <Shield size={24} color="#4ADE80" strokeWidth={2} />
                                <Text style={styles.cardTitle}>Privacy & Data</Text>
                            </View>
                            <Text style={styles.privacyText}>
                                In accordance with our Privacy Policy, we may retain certain anonymized analytics data for legal and regulatory compliance. All personal and identifiable data will be immediately and permanently deleted from our systems.
                            </Text>
                        </View>

                        {/* Local Data Notice */}
                        <View style={styles.card}>
                            <Text style={styles.localDataTitle}>Local AI Models</Text>
                            <Text style={styles.localDataText}>
                                Downloaded AI models stored locally on your device will remain until you manually delete the app. These models contain no personal data and are safe to keep.
                            </Text>
                        </View>
                    </Animated.View>
                </ScrollView>

                {/* Delete Button */}
                <Animated.View style={[styles.buttonContainer, buttonAnimatedStyle]}>
                    <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={() => setModalVisible(true)}
                    >
                        <LinearGradient
                            colors={['#FF4444', '#CC0000']}
                            style={styles.deleteButtonGradient}
                        >
                            <Trash2 size={22} color="#FFFFFF" strokeWidth={2} />
                            <Text style={styles.deleteButtonText}>
                                Delete My Account Permanently
                            </Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>

                {/* Confirmation Modal */}
                <Modal
                    animationType="fade"
                    transparent={true}
                    visible={modalVisible}
                    onRequestClose={() => setModalVisible(false)}
                >
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContainer}>
                            <View style={styles.modalIconContainer}>
                                <AlertTriangle size={48} color="#F59E0B" strokeWidth={2} />
                            </View>
                            <Text style={styles.modalTitle}>Final Warning</Text>
                            <Text style={styles.modalMessage}>
                                You are about to permanently delete your account and all associated data. This includes all your AI conversations, settings, and personal information.
                                {'\n\n'}
                                This action cannot be undone. Are you absolutely sure?
                            </Text>
                            <View style={styles.modalButtons}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={() => setModalVisible(false)}
                                >
                                    <Text style={styles.cancelModalButtonText}>Cancel</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.confirmModalButton}
                                    onPress={() => {
                                        setModalVisible(false);
                                        handleDeleteAccount();
                                    }}
                                >
                                    <LinearGradient
                                        colors={['#FF4444', '#CC0000']}
                                        style={styles.confirmModalButtonGradient}
                                    >
                                        <Text style={styles.confirmModalButtonText}>Delete Forever</Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                {/* Loading Modal */}
                <Modal
                    animationType="fade"
                    transparent={true}
                    visible={loadingModalVisible}
                    onRequestClose={() => { }}
                >
                    <View style={styles.modalOverlay}>
                        <View style={styles.loadingModalContainer}>
                            <LottieView
                                source={require("../../constants/deleting-animation.json")}
                                autoPlay
                                loop
                                color="#4ADE80"
                                style={styles.animation}
                            />
                            <Text style={styles.loadingTitle}>Deleting Account</Text>
                            <Text style={styles.loadingMessage}>
                                Please wait while we permanently delete your account and all associated data...
                            </Text>
                            <ActivityIndicator size="large" color="#4ADE80" style={styles.loadingSpinner} />
                        </View>
                    </View>
                </Modal>
            </SafeAreaView>
        </LinearGradient>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    safeArea: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingTop: Platform.OS === 'ios' ? 20 : 40,
        paddingBottom: 20,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: '600',
        color: '#FFFFFF',
        textAlign: 'center',
        flex: 1,
        fontFamily: 'Inter-SemiBold',
    },
    headerSpacer: {
        width: 44,
    },
    scrollView: {
        flex: 1,
    },
    content: {
        paddingHorizontal: 24,
        paddingBottom: 120,
    },
    card: {
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
        borderRadius: 16,
        padding: 20,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
    },
    warningCard: {
        borderColor: 'rgba(245, 158, 11, 0.3)',
        backgroundColor: 'rgba(245, 158, 11, 0.05)',
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
    },
    cardTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: '#FFFFFF',
        marginLeft: 12,
        fontFamily: 'Inter-SemiBold',
    },
    warningText: {
        fontSize: 16,
        color: '#F59E0B',
        lineHeight: 22,
        fontFamily: 'Inter-Regular',
        paddingLeft: 36,
    },
    deletionList: {
        paddingLeft: 36,
    },
    deletionItem: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 16,
    },
    deletionItemText: {
        fontSize: 15,
        color: '#CCCCCC',
        marginLeft: 12,
        flex: 1,
        lineHeight: 22,
        fontFamily: 'Inter-Regular',
    },
    privacyText: {
        fontSize: 14,
        color: '#AAAAAA',
        lineHeight: 20,
        paddingLeft: 36,
        fontFamily: 'Inter-Regular',
    },
    localDataTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#FFFFFF',
        marginBottom: 8,
        fontFamily: 'Inter-SemiBold',
    },
    localDataText: {
        fontSize: 14,
        color: '#AAAAAA',
        lineHeight: 20,
        fontFamily: 'Inter-Regular',
    },
    buttonContainer: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        paddingHorizontal: 24,
        paddingVertical: 20,
        paddingBottom: Platform.OS === 'ios' ? 34 : 20,
        backgroundColor: 'rgba(0, 0, 0, 0.9)',
        borderTopWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.06)',
    },
    deleteButton: {
        borderRadius: 12,
        overflow: 'hidden',
    },
    deleteButtonGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 16,
        paddingHorizontal: 24,
    },
    deleteButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
        marginLeft: 8,
        fontFamily: 'Inter-SemiBold',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },
    modalContainer: {
        width: '100%',
        maxWidth: 400,
        padding: 24,
        borderRadius: 20,
        backgroundColor: 'rgba(26, 26, 26, 0.98)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
        alignItems: 'center',
    },
    modalIconContainer: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: 'rgba(245, 158, 11, 0.1)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
    },
    modalTitle: {
        fontSize: 24,
        fontWeight: '600',
        color: '#FFFFFF',
        marginBottom: 16,
        textAlign: 'center',
        fontFamily: 'Inter-SemiBold',
    },
    modalMessage: {
        fontSize: 16,
        color: '#CCCCCC',
        textAlign: 'center',
        marginBottom: 24,
        lineHeight: 24,
        fontFamily: 'Inter-Regular',
    },
    modalButtons: {
        flexDirection: 'row',
        width: '100%',
        gap: 12,
    },
    cancelModalButton: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: 12,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        alignItems: 'center',
    },
    cancelModalButtonText: {
        fontSize: 16,
        color: '#CCCCCC',
        fontWeight: '500',
        fontFamily: 'Inter-Medium',
    },
    confirmModalButton: {
        flex: 1,
        borderRadius: 12,
        overflow: 'hidden',
    },
    confirmModalButtonGradient: {
        paddingVertical: 14,
        alignItems: 'center',
    },
    confirmModalButtonText: {
        fontSize: 16,
        color: '#FFFFFF',
        fontWeight: '600',
        fontFamily: 'Inter-SemiBold',
    },
    loadingModalContainer: {
        width: '100%',
        maxWidth: 350,
        padding: 32,
        borderRadius: 20,
        backgroundColor: 'rgba(26, 26, 26, 0.98)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
        alignItems: 'center',
    },
    animation: {
        width: 120,
        height: 120,
        marginBottom: 20,
        color: '#4ADE80',
    },
    loadingTitle: {
        fontSize: 20,
        fontWeight: '600',
        color: '#FFFFFF',
        textAlign: 'center',
        marginBottom: 8,
        fontFamily: 'Inter-SemiBold',
    },
    loadingMessage: {
        fontSize: 14,
        color: '#AAAAAA',
        textAlign: 'center',
        marginBottom: 24,
        lineHeight: 20,
        fontFamily: 'Inter-Regular',
    },
    loadingSpinner: {
        marginTop: 8,
    },
});

export default AccountManagement;