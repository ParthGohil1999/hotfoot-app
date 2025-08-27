import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from 'react-native';
import { User, Bot, Volume2, Mic, MessageCircle, Phone, Copy, Type, Flag, MoreHorizontal as MoreHorizontal, more } from 'lucide-react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withSpring,
  interpolate,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useUser } from '@clerk/clerk-expo';
import Clipboard from '@react-native-clipboard/clipboard';
import * as Haptics from 'expo-haptics';
import { FirebaseService } from '../../services/firebaseService';

export interface Message {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp?: number;
  type?: 'text' | 'voice' | 'user_transcript' | 'agent_response' | 'audio';
}

interface ChatMessageProps {
  message: Message;
  index: number;
  onActionsToggle?: (isOpen: boolean) => void; // Callback to notify parent component
}

export function ChatMessage({ message, index, onActionsToggle }: ChatMessageProps) {
  const isUser = message?.role === 'user';
  const isVoiceMessage = message.type === 'voice' || message.type === 'user_transcript' || message.type === 'agent_response' || message.type === 'audio';
  const { user } = useUser();
  const [showActions, setShowActions] = useState(false);
  const [reporting, setReporting] = useState(false);

  console.log("Rendering message id:", { messageId: message.id, messageContent: message.content, user: user?.primaryEmailAddress?.emailAddress });

  // Animation values
  const translateY = useSharedValue(30);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.95);
  const actionsOpacity = useSharedValue(0);
  const actionsHeight = useSharedValue(0);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    // Staggered entrance animation
    const delay = Math.min(index * 80, 300);

    translateY.value = withDelay(delay, withSpring(0, { damping: 15, stiffness: 120 }));
    opacity.value = withDelay(delay, withSpring(1, { damping: 15, stiffness: 120 }));
    scale.value = withDelay(delay, withSpring(1, { damping: 15, stiffness: 120 }));
  }, [index]);

  useEffect(() => {
    if (showActions) {
      actionsOpacity.value = withSpring(1, { damping: 15, stiffness: 120 });
      actionsHeight.value = withSpring(50, { damping: 15, stiffness: 120 });
      backdropOpacity.value = withTiming(1, { duration: 200 });
    } else {
      actionsOpacity.value = withSpring(0, { damping: 15, stiffness: 120 });
      actionsHeight.value = withSpring(0, { damping: 15, stiffness: 120 });
      backdropOpacity.value = withTiming(0, { duration: 200 });
    }
    
    // Notify parent component about actions toggle
    onActionsToggle?.(showActions);
  }, [showActions, onActionsToggle]);

  const containerAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateY: translateY.value },
        { scale: scale.value }
      ],
      opacity: opacity.value,
    };
  });

  const actionsAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: actionsOpacity.value,
      height: actionsHeight.value,
    };
  });

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: backdropOpacity.value,
    };
  });

  const handleCopyMessage = async () => {
    try {
      await Clipboard.setString(message.content);
      
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      
      Alert.alert('Copied', 'Message copied to clipboard');
      setShowActions(false);
    } catch (error) {
      console.error('Error copying message:', error);
      Alert.alert('Error', 'Failed to copy message');
    }
  };

  const handleSelectText = () => {
    // For now, we'll show an alert since text selection in React Native is limited
    // In a real implementation, you might want to navigate to a dedicated text selection screen
    Alert.alert(
      'Select Text',
      'Text selection feature would open a dedicated screen for precise text selection.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Copy All', onPress: handleCopyMessage }
      ]
    );
    setShowActions(false);
  };

  const handleReportMessage = async () => {
    if (!user?.primaryEmailAddress?.emailAddress) {
      Alert.alert('Error', 'User email not found');
      return;
    }

    if (!message.id) {
      Alert.alert('Error', 'Message ID not found');
      return;
    }

    Alert.alert(
      'Report Message',
      'Are you sure you want to report this message? Our team will review it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Report',
          style: 'destructive',
          onPress: async () => {
            setReporting(true);
            try {
              await FirebaseService.reportMessage(
                message.id!,
                message.content,
                user.primaryEmailAddress?.emailAddress || ''
              );

              if (Platform.OS !== 'web') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }

              Alert.alert('Success', 'Message reported successfully. Our team will review it.');
              setShowActions(false);
            } catch (error) {
              console.error('Error reporting message:', error);
              Alert.alert('Error', 'Failed to report message');
            } finally {
              setReporting(false);
            }
          }
        }
      ]
    );
  };

  const toggleActions = () => {
    setShowActions(!showActions);
    
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const closeActions = () => {
    setShowActions(false);
  };

  const getMessageIcon = () => {
    if (isUser) {
      return isVoiceMessage ? (
        <Mic size={14} color="#FFFFFF" strokeWidth={2} />
      ) : (
        <MessageCircle size={14} color="#FFFFFF" strokeWidth={2} />
      );
    } else {
      return isVoiceMessage ? (
        <Volume2 size={14} color="#FFFFFF" strokeWidth={2} />
      ) : (
        <Bot size={14} color="#FFFFFF" strokeWidth={2} />
      );
    }
  };

  const getMessageStyle = () => {
    if (isUser) {
      return isVoiceMessage ? styles.userVoiceMessage : styles.userMessage;
    } else {
      return isVoiceMessage ? styles.assistantVoiceMessage : styles.assistantMessage;
    }
  };

  const getContainerStyle = () => {
    return isUser ? styles.userContainer : styles.assistantContainer;
  };

  const getMessageTypeLabel = () => {
    if (!isVoiceMessage) return null;

    switch (message.type) {
      case 'user_transcript':
        return 'Voice';
      case 'agent_response':
        return 'Audio';
      case 'voice':
        return 'Voice';
      case 'audio':
        return 'Audio';
      default:
        return 'Voice';
    }
  };

  return (
    <>
      {/* Backdrop Blur Overlay */}
      {showActions && (
        <Animated.View style={[styles.backdrop, backdropAnimatedStyle]}>
          <TouchableOpacity 
            style={styles.backdropTouchable}
            onPress={closeActions}
            activeOpacity={1}
          >
            <BlurView intensity={20} style={styles.blurView} />
          </TouchableOpacity>
        </Animated.View>
      )}

      <Animated.View style={[styles.messageContainer, getContainerStyle(), containerAnimatedStyle, showActions && styles.elevatedMessage]}>
        <View style={styles.messageContent}>
          <TouchableOpacity
            style={[styles.messageBubble, getMessageStyle()]}
            onLongPress={toggleActions}
            activeOpacity={0.8}
          >
            <View style={styles.messageHeader}>
              <View style={styles.iconContainer}>
                {getMessageIcon()}
              </View>
              <Text style={styles.roleText}>
                {isUser ? 'You' : 'Assistant'}
              </Text>
              {isVoiceMessage && (
                <View style={styles.typeIndicator}>
                  <Text style={styles.typeLabel}>
                    {getMessageTypeLabel()}
                  </Text>
                </View>
              )}
            <TouchableOpacity
              style={styles.moreButton}
              onPress={toggleActions}
              activeOpacity={0.7}
            >
              <MoreHorizontal size={14} color="rgba(255, 255, 255, 0.6)" strokeWidth={2} />
            </TouchableOpacity>
            </View>

            <Text style={styles.messageText}>{message.content}</Text>

            {message.timestamp && (
              <Text style={styles.timestampText}>
                {new Date(message.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </Text>
            )}
          </TouchableOpacity>

          {/* Message Actions */}
          <Animated.View style={[styles.actionsContainer, actionsAnimatedStyle]}>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.actionButton}
                onPress={handleCopyMessage}
                activeOpacity={0.7}
              >
                <Copy size={16} color="#FFFFFF" strokeWidth={2} />
                <Text style={styles.actionText}>Copy</Text>
              </TouchableOpacity>

              {/* {!isUser && <TouchableOpacity
                style={styles.actionButton}
                onPress={handleSelectText}
                activeOpacity={0.7}
              >
                <Type size={16} color="#FFFFFF" strokeWidth={2} />
                <Text style={styles.actionText}>Select</Text>
              </TouchableOpacity>} */}

              {!isUser && <TouchableOpacity
                style={[styles.actionButton, styles.reportButton, reporting && styles.disabledButton]}
                onPress={handleReportMessage}
                disabled={reporting}
                activeOpacity={0.7}
              >
                {reporting ? (
                  <View style={styles.loadingContainer}>
                    <Text style={styles.actionText}>Reporting...</Text>
                  </View>
                ) : (
                  <>
                    <Flag size={16} color="#FF6B6B" strokeWidth={2} />
                    <Text style={[styles.actionText, styles.reportText]}>Report</Text>
                  </>
                )}
              </TouchableOpacity>}
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  messageContainer: {
    marginVertical: 6,
    paddingHorizontal: 20,
    position: 'relative',
  },
  userContainer: {
    alignItems: 'flex-end',
  },
  assistantContainer: {
    alignItems: 'flex-start',
  },
  elevatedMessage: {
    zIndex: 1000, // Ensure the active message is above the blur
  },
  messageContent: {
    maxWidth: '85%',
    position: 'relative',
  },
  messageBubble: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  userMessage: {
    backgroundColor: '#2D2D2D',
    borderTopRightRadius: 8,
    minWidth: 150,
  },
  assistantMessage: {
    backgroundColor: '#1A1A1A',
    borderTopLeftRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    minWidth: 200,
  },
  userVoiceMessage: {
    backgroundColor: '#4A4A4A',
    borderTopRightRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  assistantVoiceMessage: {
    backgroundColor: '#2A2A2A',
    borderTopLeftRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  messageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  iconContainer: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  roleText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.8)',
    flex: 1,
  },
  typeIndicator: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginRight: 8,
  },
  typeLabel: {
    fontFamily: "Inter-Medium",
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  moreButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  messageText: {
    fontFamily: "Inter-Regular",
    fontSize: 15,
    lineHeight: 20,
    color: '#FFFFFF',
  },
  timestampText: {
    fontFamily: "Inter-Regular",
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 6,
    textAlign: 'right',
  },
  actionsContainer: {
    marginTop: 8,
    overflow: 'hidden',
  },
  actionsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    borderRadius: 12,
    padding: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
    flex: 1,
    justifyContent: 'center',
  },
  reportButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
  },
  disabledButton: {
    opacity: 0.5,
  },
  actionText: {
    fontFamily: "Inter-Medium",
    fontSize: 12,
    color: '#FFFFFF',
  },
  reportText: {
    color: '#FF6B6B',
  },
  loadingContainer: {
    alignItems: 'center',
  },
  // Backdrop styles
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999, // Below the active message but above others
  },
  backdropTouchable: {
    flex: 1,
  },
  blurView: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.3)', // Additional dark overlay
  },
});