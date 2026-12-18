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

interface FieldErrors {
  name?: string | null;
  email?: string | null;
  password?: string | null;
  form?: string | null;
}

export default function SignUpScreen() {
  const signUp = useAuthStore((state) => state.signUp);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const handleSubmit = async () => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const nextErrors: FieldErrors = {};
    if (cleanName.length < 2) nextErrors.name = 'Enter your full name.';
    if (!cleanEmail) nextErrors.email = 'Enter your email address.';
    else if (!isValidEmail(cleanEmail)) nextErrors.email = 'Enter a valid email address.';
    if (password.length < 8) nextErrors.password = 'Use at least 8 characters.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await signUp(cleanName, cleanEmail, password);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : 'Could not create your account. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <Text className="font-hk-extrabold text-display text-ink">Create account</Text>
      <Text className="mt-1.5 font-hk text-body text-ink-muted">
        Set up your access for cleaning shifts.
      </Text>

      <View className="mt-7 gap-4">
        <TextField
          label="Full name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (errors.name) setErrors((current) => ({ ...current, name: null }));
          }}
          placeholder="e.g. Sara Hassan"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
          error={errors.name}
          editable={!submitting}
        />
        <TextField
          ref={emailRef}
          label="Email"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (errors.email) setErrors((current) => ({ ...current, email: null }));
          }}
          placeholder="you@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          error={errors.email}
          editable={!submitting}
        />
        <TextField
          ref={passwordRef}
          label="Password"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (errors.password) setErrors((current) => ({ ...current, password: null }));
          }}
          placeholder="At least 8 characters"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
          error={errors.password}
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

      {errors.form ? (
        <View className="mt-5">
          <Banner tone="danger" icon="alert-circle" message={errors.form} />
        </View>
      ) : null}

      <View className="mt-6">
        <Button label="Create account" onPress={() => void handleSubmit()} loading={submitting} />
      </View>

      <View className="mt-7 flex-row items-center justify-center gap-1.5">
        <Text className="font-hk text-small text-ink-muted">Already have an account?</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          disabled={submitting}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))}
        >
          <Text className="font-hk-bold text-small text-accent">Sign in</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}
