import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { AuthShell } from '@/components/auth/AuthShell';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { TextField, isValidEmail } from '@/components/ui/TextField';
import { api } from '@/lib/api';
import { colors } from '@/theme/tokens';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const goToSignIn = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/sign-in');
  };

  const handleSubmit = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const nextError = !cleanEmail
      ? 'Enter your email address.'
      : !isValidEmail(cleanEmail)
        ? 'Enter a valid email address.'
        : null;
    setEmailError(nextError);
    setFormError(null);
    if (nextError) return;

    setSubmitting(true);
    try {
      await api.forgotPassword(cleanEmail);
      setSentTo(cleanEmail);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not send the reset email. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell>
        <View className="h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
          <Feather name="mail" size={24} color={colors.accentInk} />
        </View>
        <Text className="mt-5 font-hk-extrabold text-display text-ink">Check your email</Text>
        <Text className="mt-2 font-hk text-body text-ink-muted">
          If an account exists for <Text className="font-hk-semibold text-ink">{sentTo}</Text>, we sent a link to reset
          your password. Follow the link in the email to choose a new one.
        </Text>

        <View className="mt-8">
          <Button label="Back to sign in" onPress={goToSignIn} />
        </View>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          className="mt-5 self-center"
          onPress={() => {
            setSentTo(null);
            setFormError(null);
          }}
        >
          <Text className="font-hk-semibold text-small text-accent">Use a different email</Text>
        </Pressable>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Text className="font-hk-extrabold text-display text-ink">Reset password</Text>
      <Text className="mt-1.5 font-hk text-body text-ink-muted">
        Enter your work email and we will send you a reset link.
      </Text>

      <View className="mt-7">
        <TextField
          ref={inputRef}
          label="Email"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (emailError) setEmailError(null);
          }}
          placeholder="you@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => void handleSubmit()}
          error={emailError}
          editable={!submitting}
        />
      </View>

      {formError ? (
        <View className="mt-5">
          <Banner tone="danger" icon="alert-circle" message={formError} />
        </View>
      ) : null}

      <View className="mt-6">
        <Button label="Send reset link" onPress={() => void handleSubmit()} loading={submitting} />
      </View>

      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        disabled={submitting}
        className="mt-7 flex-row items-center justify-center gap-1.5 self-center"
        onPress={goToSignIn}
      >
        <Feather name="chevron-left" size={16} color={colors.accent} />
        <Text className="font-hk-bold text-small text-accent">Back to sign in</Text>
      </Pressable>
    </AuthShell>
  );
}
