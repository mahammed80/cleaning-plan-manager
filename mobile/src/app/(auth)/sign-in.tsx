import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { AuthShell } from '@/components/auth/AuthShell';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { TextField, isValidEmail } from '@/components/ui/TextField';
import { useAuthStore } from '@/store/authStore';
import { colors } from '@/theme/tokens';

export default function SignInScreen() {
  const signIn = useAuthStore((state) => state.signIn);
  const notice = useAuthStore((state) => state.notice);
  const clearNotice = useAuthStore((state) => state.clearNotice);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const handleSubmit = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const nextEmailError = !cleanEmail
      ? 'Enter your email address.'
      : !isValidEmail(cleanEmail)
        ? 'Enter a valid email address.'
        : null;
    const nextPasswordError = password ? null : 'Enter your password.';
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setFormError(null);
    if (nextEmailError || nextPasswordError) return;

    setSubmitting(true);
    clearNotice();
    try {
      await signIn(cleanEmail, password);
      // The root navigator switches to the tabs automatically once signed in.
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <Text className="font-hk-extrabold text-display text-ink">Sign in</Text>
      <Text className="mt-1.5 font-hk text-body text-ink-muted">Use your work email and password.</Text>

      {notice ? (
        <View className="mt-6">
          <Banner tone="info" icon="clock" message={notice} />
        </View>
      ) : null}

      <View className="mt-7 gap-4">
        <TextField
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
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          error={emailError}
          editable={!submitting}
        />
        <TextField
          ref={passwordRef}
          label="Password"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (passwordError) setPasswordError(null);
          }}
          placeholder="Your password"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
          error={passwordError}
          editable={!submitting}
          rightSlot={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              hitSlop={10}
              onPress={() => setShowPassword((current) => !current)}
            >
              <Feather name={showPassword ? 'eye-off' : 'eye'} size={18} color={colors.inkMuted} />
            </Pressable>
          }
        />
      </View>

      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        className="mt-3 self-end"
        onPress={() => router.push('/forgot-password')}
      >
        <Text className="font-hk-semibold text-small text-accent">Forgot password?</Text>
      </Pressable>

      {formError ? (
        <View className="mt-5">
          <Banner tone="danger" icon="alert-circle" message={formError} />
        </View>
      ) : null}

      <View className="mt-6">
        <Button label="Sign in" onPress={() => void handleSubmit()} loading={submitting} />
      </View>

      <View className="mt-7 flex-row items-center justify-center gap-1.5">
        <Text className="font-hk text-small text-ink-muted">New to Cleaning Plan?</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          disabled={submitting}
          onPress={() => router.push('/sign-up')}
        >
          <Text className="font-hk-bold text-small text-accent">Create an account</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}
