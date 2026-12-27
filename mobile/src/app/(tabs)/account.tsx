import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import type { TextInputProps } from 'react-native';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useRoles } from '../../context/RoleContext';
import { PageHeader } from '../../components/Marketplace';
import { TypographyText as Text } from '../../components/TypographyText';
import { useAppSettings } from '../../context/AppSettings';
import { getOrCreateCustomerProfile, updateCustomerProfile } from '../../data/customerProfiles';
import type { CustomerProfileInput } from '../../data/customerProfiles';
import type { Country } from '../../data/marketplaceCountries';
import { homeColors as palette, spacing } from '../../theme';
import { getAuthErrorMessage } from '../../lib/authErrors';
import { getConfiguredLegalUrl } from '../../lib/legalPolicyLinks.mjs';
import { requestAccountDeletion } from '../../data/accountDeletion';

type AccountItemKey = 'savedHorses' | 'enquiries';
type ProfileErrorKey = 'profileLoadError' | 'profileMigrationRequired' | 'profileUpdateError' | ProfileValidationKey;
type ProfileValidationKey = 'fullNameRequired' | 'phoneInvalid' | 'cityTooLong';
type ProfileScreenState = {
  userId: string;
  profile: CustomerProfileInput | null;
  loading: boolean;
  error: ProfileErrorKey | null;
};

function getProfileErrorKey(error: unknown, fallback: ProfileErrorKey): ProfileErrorKey {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    if (code === '42P01' || code === 'PGRST205') return 'profileMigrationRequired';
  }
  return fallback;
}

function ProfileInput({
  label,
  value,
  onChangeText,
  ...props
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
} & Pick<TextInputProps, 'autoCapitalize' | 'editable' | 'keyboardType' | 'maxLength'>) {
  return (
    <View style={styles.profileField}>
      <Text style={styles.profileFieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        style={styles.profileInput}
        selectionColor={palette.gold}
        placeholderTextColor={palette.muted}
        {...props}
      />
    </View>
  );
}

const accountItems: { key: AccountItemKey; icon: string; status: 'notConnected' | 'comingSoon' }[] = [
  { key: 'savedHorses', icon: '♡', status: 'notConnected' },
  { key: 'enquiries', icon: '✉', status: 'notConnected' },
];

const privacyPolicyUrl = getConfiguredLegalUrl(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL);
const termsConditionsUrl = getConfiguredLegalUrl(process.env.EXPO_PUBLIC_TERMS_CONDITIONS_URL);

export default function AccountScreen() {
  const { t, locale, setLocale, country, countries, setCountry } = useAppSettings();
  const { configured, loading, user, logout, initializationError } = useAuth();
  const { roles, error: roleError } = useRoles();
  const [countryPickerFor, setCountryPickerFor] = useState<'marketplace' | 'profile' | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [deletionRequesting, setDeletionRequesting] = useState(false);
  const [deletionRequestError, setDeletionRequestError] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileState, setProfileState] = useState<ProfileScreenState | null>(null);
  const [profileReloadCount, setProfileReloadCount] = useState(0);
  const userId = user?.id;
  const isProfileCurrent = Boolean(profileState && profileState.userId === userId);
  const profile = isProfileCurrent ? profileState?.profile ?? null : null;
  const profileError = isProfileCurrent ? profileState?.error ?? null : null;
  const profileLoading = Boolean(userId && (
    !isProfileCurrent || profileState?.loading
  ));

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (!active) return null;
        if (!userId) {
          setProfileState(null);
          return null;
        }
        setProfileState({ userId, profile: null, loading: true, error: null });
        return getOrCreateCustomerProfile(userId);
      })
      .then((loadedProfile) => {
        if (active && userId && loadedProfile) {
          const { full_name, phone_number, country_code, city } = loadedProfile;
          setProfileState({
            userId,
            profile: { full_name, phone_number, country_code, city },
            loading: false,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (active && userId) {
          setProfileState({
            userId,
            profile: null,
            loading: false,
            error: getProfileErrorKey(error, 'profileLoadError'),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [profileReloadCount, userId]);

  const updateProfileDraft = (updates: Partial<CustomerProfileInput>) => {
    if (!userId) return;
    setProfileState((current) => current?.userId === userId && current.profile
      ? { ...current, profile: { ...current.profile, ...updates } }
      : current);
  };

  const saveProfile = async () => {
    if (!userId || !profile) return;

    const fullName = profile.full_name.trim();
    const phoneNumber = profile.phone_number.trim();
    const city = profile.city.trim();
    const digitCount = (phoneNumber.match(/\d/g) ?? []).length;
    let validationError: ProfileValidationKey | null = null;
    if (fullName.length < 2 || fullName.length > 100) {
      validationError = 'fullNameRequired';
    } else if (phoneNumber && (!/^[+\d\s().-]+$/.test(phoneNumber) || digitCount < 7 || digitCount > 15)) {
      validationError = 'phoneInvalid';
    } else if (city.length > 100) {
      validationError = 'cityTooLong';
    }
    if (validationError) {
      setProfileState((current) => current?.userId === userId
        ? { ...current, error: validationError }
        : current);
      return;
    }

    setProfileSaving(true);
    setProfileState((current) => current?.userId === userId
      ? { ...current, error: null }
      : current);
    try {
      const saved = await updateCustomerProfile(userId, {
        full_name: fullName,
        phone_number: phoneNumber,
        country_code: profile.country_code,
        city,
      });
      setProfileState({
        userId,
        profile: {
          full_name: saved.full_name,
          phone_number: saved.phone_number,
          country_code: saved.country_code,
          city: saved.city,
        },
        loading: false,
        error: null,
      });
      Alert.alert(t('profileUpdatedTitle'), t('profileUpdated'));
    } catch (error) {
      setProfileState((current) => current?.userId === userId
        ? { ...current, error: getProfileErrorKey(error, 'profileUpdateError') }
        : current);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
    } catch (error) {
      Alert.alert('Could not sign out', getAuthErrorMessage(error));
    } finally {
      setSigningOut(false);
    }
  };

  const openLegalPage = async (url: string | null) => {
    if (!url) {
      Alert.alert(t('legalLinkUnavailableTitle'), t('legalLinkUnavailable'));
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('legalLinkOpenErrorTitle'), t('legalLinkOpenError'));
    }
  };

  const submitDeletionRequest = async () => {
    setDeletionRequesting(true);
    setDeletionRequestError(false);
    try {
      await requestAccountDeletion();
      Alert.alert(t('accountDeletionSuccessTitle'), t('accountDeletionSuccess'));
    } catch {
      setDeletionRequestError(true);
      Alert.alert(t('accountDeletionErrorTitle'), t('accountDeletionError'));
    } finally {
      setDeletionRequesting(false);
    }
  };

  const handleDeleteAccount = () => {
    if (!user) {
      Alert.alert(t('accountDeletionSignInTitle'), t('accountDeletionSignInBody'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('signIn'), onPress: () => router.push('/auth/login') },
      ]);
      return;
    }

    Alert.alert(t('accountDeletionConfirmTitle'), t('accountDeletionConfirmBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('accountDeletionConfirmAction'),
        style: 'destructive',
        onPress: () => { void submitDeletionRequest(); },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <PageHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.profileHero}>
          <LinearGradient
            colors={['#0B3528', '#06291C']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.eyebrow}>RASAN  /  {t('community')}</Text>
          <View style={[styles.profileRow, locale === 'ar' && styles.rowReverse]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarIcon}>♙</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text variant="display" style={[styles.profileTitle, locale === 'ar' && styles.rtlText]}>
                {user ? t('memberProfile') : t('guestProfile')}
              </Text>
              <Text style={[styles.profileSubtitle, locale === 'ar' && styles.rtlText]}>
                {user?.email ?? (loading ? t('loading') : t('profileNotConnected'))}
              </Text>
            </View>
            <View style={styles.profileArrow}>
              <Text style={styles.profileArrowText}>{locale === 'ar' ? '↙' : '↗'}</Text>
            </View>
          </View>
          <View style={[styles.profileFooter, locale === 'ar' && styles.rowReverse]}>
            <Text style={styles.profileFooterIcon}>◇</Text>
            <Text style={[styles.profileFooterText, locale === 'ar' && styles.rtlText]}>
              {user
                ? 'Signed in to your RASAN customer account.'
                : initializationError
                  ?? (!configured
                    ? 'Customer sign-in is unavailable until Supabase is configured.'
                    : t('accountDemoNotice'))}
            </Text>
          </View>
          {loading ? (
            <ActivityIndicator color={palette.gold} style={styles.authLoading} />
          ) : user ? (
            <Pressable
              onPress={handleLogout}
              disabled={signingOut}
              style={styles.authSecondaryButton}
              accessibilityRole="button"
              accessibilityState={{ disabled: signingOut, busy: signingOut }}
            >
              {signingOut ? <ActivityIndicator color={palette.gold} /> : <Text style={styles.authSecondaryText}>Sign out</Text>}
            </Pressable>
          ) : (
            <View style={styles.authActions}>
              <Pressable
                onPress={() => router.push('/auth/login')}
                style={styles.authPrimaryButton}
                accessibilityRole="button"
              >
                <Text style={styles.authPrimaryText}>Sign in</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/auth/register')}
                style={styles.authSecondaryButton}
                accessibilityRole="button"
              >
                <Text style={styles.authSecondaryText}>Create account</Text>
              </Pressable>
            </View>
          )}
        </View>

        {user ? (
          <>
            <View style={styles.sectionHeading}>
              <Text variant="display" style={[styles.sectionTitle, locale === 'ar' && styles.rtlText]}>
                {t('customerProfile')}
              </Text>
              <View style={styles.headingRule} />
            </View>
            <View style={styles.profileEditorCard}>
              <View style={styles.profileField}>
                <Text style={[styles.profileFieldLabel, locale === 'ar' && styles.rtlText]}>{t('registeredEmail')}</Text>
                <Text style={styles.profileReadOnlyValue}>{user.email ?? ''}</Text>
              </View>
              {profileLoading ? (
                <ActivityIndicator color={palette.gold} style={styles.profileLoading} />
              ) : profile ? (
                <>
                  <ProfileInput
                    label={t('fullName')}
                    value={profile.full_name}
                    onChangeText={(full_name) => updateProfileDraft({ full_name })}
                    autoCapitalize="words"
                    maxLength={100}
                    editable={!profileSaving}
                  />
                  <ProfileInput
                    label={t('phoneNumber')}
                    value={profile.phone_number}
                    onChangeText={(phone_number) => updateProfileDraft({ phone_number })}
                    keyboardType="phone-pad"
                    maxLength={25}
                    editable={!profileSaving}
                  />
                  <View style={styles.profileField}>
                    <Text style={styles.profileFieldLabel}>{t('country')}</Text>
                    <Pressable
                      onPress={() => setCountryPickerFor('profile')}
                      disabled={profileSaving}
                      style={styles.profileCountryButton}
                      accessibilityRole="button"
                      accessibilityLabel={t('selectProfileCountry')}
                    >
                      <Text style={styles.profileCountryCode}>{profile.country_code ?? '—'}</Text>
                      <Text style={styles.profileCountryName}>
                        {countries.find((option) => option.flag === profile.country_code)?.name ?? t('selectProfileCountry')}
                      </Text>
                      <Text style={styles.profileCountryChevron}>⌄</Text>
                    </Pressable>
                  </View>
                  <ProfileInput
                    label={t('city')}
                    value={profile.city}
                    onChangeText={(city) => updateProfileDraft({ city })}
                    autoCapitalize="words"
                    maxLength={100}
                    editable={!profileSaving}
                  />
                  {profileError ? (
                    <Text accessibilityRole="alert" style={styles.profileError}>{t(profileError)}</Text>
                  ) : null}
                  <Pressable
                    onPress={saveProfile}
                    disabled={profileSaving}
                    style={[styles.profileSaveButton, profileSaving && styles.profileSaveButtonDisabled]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: profileSaving, busy: profileSaving }}
                  >
                    {profileSaving ? (
                      <ActivityIndicator color={palette.deep} />
                    ) : (
                      <Text style={styles.profileSaveText}>{t('updateProfile')}</Text>
                    )}
                  </Pressable>
                </>
              ) : profileError ? (
                <>
                  <Text accessibilityRole="alert" style={styles.profileError}>{t(profileError)}</Text>
                  <Pressable
                    onPress={() => setProfileReloadCount((count) => count + 1)}
                    style={styles.profileRetryButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.profileRetryText}>{t('shopRetry')}</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          </>
        ) : null}

        {user ? (
          <>
            <View style={styles.sectionHeading}>
              <Text variant="display" style={[styles.sectionTitle, locale === 'ar' && styles.rtlText]}>
                {t('membership')}
              </Text>
              <View style={styles.headingRule} />
            </View>
            <View style={styles.membershipCard}>
              <View style={styles.membershipSeal}>
                <Text style={styles.membershipSealIcon}>♕</Text>
              </View>
              <View style={styles.membershipInfo}>
                <Text variant="display" style={[styles.membershipTitle, locale === 'ar' && styles.rtlText]}>
                  {t('membershipGold')}
                </Text>
                <Text style={[styles.membershipNote, locale === 'ar' && styles.rtlText]}>
                  {t('membershipGoldDescription')}
                  {'\n'}
                  {t('membershipReadOnly')}
                </Text>
              </View>
              <View style={styles.statusBadge}>
                <Text style={styles.statusBadgeText}>GOLD</Text>
              </View>
            </View>
          </>
        ) : null}

        <View style={styles.sectionHeading}>
          <Text variant="display" style={[styles.sectionTitle, locale === 'ar' && styles.rtlText]}>
            {t('accountServices')}
          </Text>
          <View style={styles.headingRule} />
        </View>
        {user && roleError ? (
          <Text accessibilityRole="alert" style={styles.roleError}>
            Seller and admin access could not be loaded: {roleError}
          </Text>
        ) : null}
        <View style={styles.accountList}>
          {accountItems.map((item) => {
            const status = item.status === 'comingSoon' ? t('comingSoon') : t('notConnected');
            return (
              <View
                key={item.key}
                style={[styles.accountRow, locale === 'ar' && styles.rowReverse]}
              >
                <View style={styles.accountIconFrame}>
                  <Text style={styles.accountIcon}>{item.icon}</Text>
                </View>
                <View style={styles.accountItemInfo}>
                  <Text style={[styles.accountItemTitle, locale === 'ar' && styles.rtlText]}>
                    {t(item.key)}
                  </Text>
                  <Text style={[styles.accountItemNote, locale === 'ar' && styles.rtlText]}>
                    {t(item.status === 'comingSoon' ? 'sellerAccessNote' : 'accountFeatureNote')}
                  </Text>
                </View>
                <Text style={styles.accountStatus}>{status}</Text>
              </View>
            );
          })}
          {user ? (
            <Pressable
              onPress={() => router.push('/seller')}
              style={[styles.accountRow, locale === 'ar' && styles.rowReverse]}
              accessibilityRole="button"
            >
              <View style={styles.accountIconFrame}>
                <Text style={styles.accountIcon}>♙</Text>
              </View>
              <View style={styles.accountItemInfo}>
                <Text style={[styles.accountItemTitle, locale === 'ar' && styles.rtlText]}>
                  {locale === 'ar' ? 'بوابة البائع' : 'Seller access'}
                </Text>
                <Text style={[styles.accountItemNote, locale === 'ar' && styles.rtlText]}>
                  {roles.includes('seller')
                    ? (locale === 'ar' ? 'حساب بائع معتمد' : 'Approved seller tools')
                    : (locale === 'ar' ? 'قدّم طلباً أو تابع حالته' : 'Apply or check your application')}
                </Text>
              </View>
              <Text style={styles.accountStatus}>›</Text>
            </Pressable>
          ) : null}
          {user && roles.includes('admin') ? (
            <Pressable
              onPress={() => router.push('/admin')}
              style={[styles.accountRow, locale === 'ar' && styles.rowReverse]}
              accessibilityRole="button"
            >
              <View style={styles.accountIconFrame}>
                <Text style={styles.accountIcon}>⚙</Text>
              </View>
              <View style={styles.accountItemInfo}>
                <Text style={[styles.accountItemTitle, locale === 'ar' && styles.rtlText]}>
                  {locale === 'ar' ? 'لوحة تحكم الإدارة' : 'Admin dashboard'}
                </Text>
                <Text style={[styles.accountItemNote, locale === 'ar' && styles.rtlText]}>
                  {locale === 'ar' ? 'مراجعة البائعين والمستندات والخيل' : 'Review sellers, documents, and horses'}
                </Text>
              </View>
              <Text style={styles.accountStatus}>›</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.sectionHeading}>
          <Text variant="display" style={[styles.sectionTitle, locale === 'ar' && styles.rtlText]}>
            {t('settings')}
          </Text>
          <View style={styles.headingRule} />
        </View>
        <View style={styles.settingsCard}>
          <View style={[styles.settingRow, locale === 'ar' && styles.rowReverse]}>
            <View style={styles.settingIconFrame}>
              <Text style={styles.settingIcon}>文</Text>
            </View>
            <View style={styles.settingInfo}>
              <Text style={[styles.settingLabel, locale === 'ar' && styles.rtlText]}>
                {t('languageTitle')}
              </Text>
              <Text style={[styles.settingValue, locale === 'ar' && styles.rtlText]}>
                {locale === 'en' ? 'English' : 'العربية'}
              </Text>
            </View>
            <Pressable
              onPress={() => setLocale(locale === 'en' ? 'ar' : 'en')}
              style={styles.settingAction}
              accessibilityRole="button"
              accessibilityLabel={t('language')}
            >
              <Text style={styles.settingActionText}>{t('language')}</Text>
            </Pressable>
          </View>
          <View style={styles.settingDivider} />
          <View style={[styles.settingRow, locale === 'ar' && styles.rowReverse]}>
            <View style={styles.settingIconFrame}>
              <Text style={styles.settingIcon}>⌖</Text>
            </View>
            <View style={styles.settingInfo}>
              <Text style={[styles.settingLabel, locale === 'ar' && styles.rtlText]}>
                {t('countryTitle')}
              </Text>
              <Text style={[styles.settingValue, locale === 'ar' && styles.rtlText]}>
                {country.name}
              </Text>
            </View>
            <Pressable
              onPress={() => setCountryPickerFor('marketplace')}
              style={styles.settingAction}
              accessibilityRole="button"
              accessibilityLabel={t('selectCountry')}
            >
              <Text style={styles.settingActionText}>{t('changeMarket')}</Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          onPress={() => router.push('/welcome')}
          style={[styles.welcomePreviewButton, locale === 'ar' && styles.rowReverse]}
          accessibilityRole="button"
          accessibilityLabel={t('welcomePreview')}
        >
          <Text style={styles.welcomePreviewIcon}>✦</Text>
          <Text style={[styles.welcomePreviewText, locale === 'ar' && styles.rtlText]}>
            {t('welcomePreview')}
          </Text>
          <Text style={styles.welcomePreviewArrow}>{locale === 'ar' ? '↙' : '↗'}</Text>
        </Pressable>

        <View style={styles.sectionHeading}>
          <Text variant="display" style={[styles.sectionTitle, locale === 'ar' && styles.rtlText]}>
            {t('privacyAndAccount')}
          </Text>
          <View style={styles.headingRule} />
        </View>
        <View style={styles.legalCard}>
          <Pressable
            onPress={() => void openLegalPage(privacyPolicyUrl)}
            style={[styles.legalRow, locale === 'ar' && styles.rowReverse]}
            accessibilityRole="link"
            accessibilityLabel={t('privacyPolicy')}
            accessibilityHint={t('legalLinkHint')}
          >
            <View style={styles.legalIconFrame}><Text style={styles.legalIcon}>◇</Text></View>
            <Text style={[styles.legalTitle, locale === 'ar' && styles.rtlText]}>{t('privacyPolicy')}</Text>
            <Text style={styles.legalArrow}>{locale === 'ar' ? '↙' : '↗'}</Text>
          </Pressable>
          <View style={styles.legalDivider} />
          <Pressable
            onPress={() => void openLegalPage(termsConditionsUrl)}
            style={[styles.legalRow, locale === 'ar' && styles.rowReverse]}
            accessibilityRole="link"
            accessibilityLabel={t('termsConditions')}
            accessibilityHint={t('legalLinkHint')}
          >
            <View style={styles.legalIconFrame}><Text style={styles.legalIcon}>§</Text></View>
            <Text style={[styles.legalTitle, locale === 'ar' && styles.rtlText]}>{t('termsConditions')}</Text>
            <Text style={styles.legalArrow}>{locale === 'ar' ? '↙' : '↗'}</Text>
          </Pressable>
          <View style={styles.legalDivider} />
          <Pressable
            onPress={handleDeleteAccount}
            disabled={deletionRequesting}
            style={[styles.legalRow, styles.deleteAccountRow, locale === 'ar' && styles.rowReverse]}
            accessibilityRole="button"
            accessibilityLabel={t('deleteAccount')}
            accessibilityHint={t('deleteAccountRequestNote')}
            accessibilityState={{ disabled: deletionRequesting, busy: deletionRequesting }}
          >
            <View style={[styles.legalIconFrame, styles.deleteIconFrame]}>
              <Text style={styles.deleteIcon}>×</Text>
            </View>
            <View style={styles.legalInfo}>
              <Text style={[styles.deleteTitle, locale === 'ar' && styles.rtlText]}>{t('deleteAccount')}</Text>
              <Text style={[styles.legalNote, locale === 'ar' && styles.rtlText]}>
                {deletionRequesting ? t('accountDeletionSubmitting') : t('deleteAccountRequestNote')}
              </Text>
            </View>
            {deletionRequesting
              ? <ActivityIndicator color={palette.gold} />
              : <Text style={styles.legalArrow}>›</Text>}
          </Pressable>
          {deletionRequestError ? (
            <Text accessibilityRole="alert" style={styles.deletionRequestError}>
              {t('accountDeletionError')}
            </Text>
          ) : null}
        </View>

        <Text style={[styles.footerNote, locale === 'ar' && styles.rtlText]}>
          {t('accountServicesNotConnected')}
        </Text>
      </ScrollView>

      <Modal
        visible={countryPickerFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setCountryPickerFor(null)}
      >
        <View style={styles.modalScrim}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCountryPickerFor(null)}
            accessibilityLabel={t('back')}
          />
          <View style={styles.countrySheet}>
            <Text style={styles.sheetEyebrow}>
              {countryPickerFor === 'profile' ? t('customerProfile').toUpperCase() : t('countryTitle').toUpperCase()}
            </Text>
            <Text variant="display" style={styles.sheetTitle}>
              {countryPickerFor === 'profile' ? t('selectProfileCountry') : t('selectCountry')}
            </Text>
            {countries.map((option: Country) => (
              <Pressable
                key={option.flag}
                style={[
                  styles.countryOption,
                  ((countryPickerFor === 'profile' ? profile?.country_code : country.flag) === option.flag)
                    && styles.countryOptionSelected,
                ]}
                onPress={() => {
                  if (countryPickerFor === 'profile') {
                    updateProfileDraft({ country_code: option.flag });
                  } else {
                    setCountry(option);
                  }
                  setCountryPickerFor(null);
                }}
                accessibilityRole="button"
                accessibilityState={{
                  selected: (countryPickerFor === 'profile' ? profile?.country_code : country.flag) === option.flag,
                }}
              >
                <Text style={styles.countryCode}>{option.flag}</Text>
                <Text style={styles.countryName}>{option.name}</Text>
                {(countryPickerFor === 'profile' ? profile?.country_code : country.flag) === option.flag
                  ? <Text style={styles.countryCheck}>✓</Text>
                  : null}
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  scrollContent: { paddingHorizontal: spacing.page, paddingTop: 16, paddingBottom: 30 },
  profileHero: {
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    padding: 17,
  },
  eyebrow: { color: palette.gold, fontSize: 8, fontWeight: '700', letterSpacing: 1.4 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 17 },
  avatar: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.gold,
    borderRadius: 27,
    backgroundColor: 'rgba(217, 182, 117, 0.08)',
  },
  avatarIcon: { color: palette.gold, fontSize: 23 },
  profileInfo: { flex: 1 },
  profileTitle: { color: palette.ivory, fontSize: 23, lineHeight: 28 },
  profileSubtitle: { color: palette.muted, fontSize: 9, lineHeight: 14, marginTop: 3 },
  profileArrow: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 15,
  },
  profileArrowText: { color: palette.gold, fontSize: 13 },
  profileFooter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
    marginTop: 15,
    paddingTop: 11,
  },
  profileFooterIcon: { color: palette.gold, fontSize: 13 },
  profileFooterText: { flex: 1, color: palette.ivory, fontSize: 9, lineHeight: 15 },
  authLoading: { marginTop: 14 },
  authActions: { flexDirection: 'row', gap: 9, marginTop: 15 },
  authPrimaryButton: {
    flex: 1,
    minHeight: 39,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: palette.gold,
  },
  authPrimaryText: { color: palette.deep, fontSize: 10, fontWeight: '700' },
  authSecondaryButton: {
    minHeight: 39,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    marginTop: 15,
  },
  authSecondaryText: { color: palette.gold, fontSize: 10, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 23, marginBottom: 11 },
  sectionTitle: { color: palette.ivory, fontSize: 23, lineHeight: 28 },
  headingRule: { flex: 1, height: 1, backgroundColor: palette.border },
  profileEditorCard: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
    padding: 14,
  },
  profileField: { marginBottom: 13 },
  profileFieldLabel: { color: palette.muted, fontSize: 9, fontWeight: '600', marginBottom: 6 },
  profileInput: {
    minHeight: 43,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 8,
    color: palette.ivory,
    backgroundColor: palette.deep,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 11,
  },
  profileReadOnlyValue: {
    minHeight: 43,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 8,
    color: palette.muted,
    backgroundColor: palette.deep,
    paddingHorizontal: 11,
    paddingVertical: 13,
    fontSize: 11,
  },
  profileCountryButton: {
    minHeight: 43,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 8,
    backgroundColor: palette.deep,
    paddingHorizontal: 11,
  },
  profileCountryCode: { minWidth: 25, color: palette.gold, fontSize: 10, fontWeight: '700' },
  profileCountryName: { flex: 1, color: palette.ivory, fontSize: 11 },
  profileCountryChevron: { color: palette.gold, fontSize: 14 },
  profileLoading: { marginVertical: 20 },
  profileError: { color: '#F3B1A5', fontSize: 10, lineHeight: 15, marginBottom: 12 },
  roleError: { color: '#A3382D', fontSize: 11, lineHeight: 16, marginBottom: 10 },
  profileSaveButton: {
    minHeight: 43,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: palette.gold,
    marginTop: 2,
  },
  profileSaveButtonDisabled: { opacity: 0.65 },
  profileSaveText: { color: palette.deep, fontSize: 10, fontWeight: '700' },
  profileRetryButton: {
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 20,
  },
  profileRetryText: { color: palette.gold, fontSize: 10, fontWeight: '600' },
  membershipCard: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
    padding: 12,
  },
  membershipSeal: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 22,
  },
  membershipSealIcon: { color: palette.gold, fontSize: 20 },
  membershipInfo: { flex: 1 },
  membershipTitle: { color: palette.ivory, fontSize: 17, lineHeight: 21 },
  membershipNote: { color: palette.muted, fontSize: 8, lineHeight: 13, marginTop: 3 },
  statusBadge: { borderWidth: 1, borderColor: palette.border, borderRadius: 12, paddingHorizontal: 7, paddingVertical: 5 },
  statusBadgeText: { color: palette.gold, fontSize: 7, fontWeight: '700', letterSpacing: 0.4 },
  accountList: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
    paddingHorizontal: 12,
  },
  accountRow: { minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 9 },
  accountIconFrame: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
  },
  accountIcon: { color: palette.gold, fontSize: 16 },
  accountItemInfo: { flex: 1 },
  accountItemTitle: { color: palette.ivory, fontSize: 11, fontWeight: '600' },
  accountItemNote: { color: palette.muted, fontSize: 8, lineHeight: 12, marginTop: 3 },
  accountStatus: { color: palette.gold, fontSize: 7, fontWeight: '600', textAlign: 'right' },
  settingsCard: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
    paddingHorizontal: 12,
  },
  settingRow: { minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 9 },
  settingIconFrame: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
  },
  settingIcon: { color: palette.gold, fontSize: 14 },
  settingInfo: { flex: 1 },
  settingLabel: { color: palette.muted, fontSize: 8 },
  settingValue: { color: palette.ivory, fontSize: 10, marginTop: 4 },
  settingAction: {
    minHeight: 33,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
    paddingHorizontal: 9,
  },
  settingActionText: { color: palette.gold, fontSize: 8, fontWeight: '600' },
  settingDivider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
  welcomePreviewButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
  },
  welcomePreviewIcon: { color: palette.gold, fontSize: 15 },
  welcomePreviewText: { flex: 1, color: palette.ivory, fontSize: 10, fontWeight: '600' },
  welcomePreviewArrow: { color: palette.gold, fontSize: 13 },
  legalCard: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.panel,
    paddingHorizontal: 12,
  },
  legalRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 10 },
  legalIconFrame: {
    width: 31,
    height: 31,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
  },
  legalIcon: { color: palette.gold, fontSize: 14 },
  legalTitle: { flex: 1, color: palette.ivory, fontSize: 10, fontWeight: '600' },
  legalInfo: { flex: 1 },
  legalNote: { color: palette.muted, fontSize: 8, lineHeight: 12, marginTop: 3 },
  legalArrow: { color: palette.gold, fontSize: 13 },
  legalDivider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
  deleteAccountRow: { minHeight: 69 },
  deleteIconFrame: { borderColor: '#80534D' },
  deleteIcon: { color: '#E8A69B', fontSize: 19, lineHeight: 22 },
  deleteTitle: { color: '#E8A69B', fontSize: 10, fontWeight: '700' },
  deletionRequestError: { color: '#F3B1A5', fontSize: 9, lineHeight: 14, marginBottom: 10 },
  footerNote: { color: palette.muted, fontSize: 8, lineHeight: 14, marginTop: 16 },
  modalScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.65)' },
  countrySheet: {
    backgroundColor: palette.deep,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: palette.gold,
  },
  sheetEyebrow: { color: palette.gold, fontSize: 9, fontWeight: '700', letterSpacing: 1.5 },
  sheetTitle: { color: palette.ivory, fontSize: 27, marginTop: 5, marginBottom: 12 },
  countryOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    paddingHorizontal: 5,
  },
  countryOptionSelected: { backgroundColor: palette.panel },
  countryCode: { color: palette.gold, fontSize: 11, fontWeight: '700', minWidth: 25 },
  countryName: { flex: 1, color: palette.ivory, fontSize: 12 },
  countryCheck: { color: palette.gold, fontSize: 16 },
  rtlText: { textAlign: 'right', writingDirection: 'rtl' },
  rowReverse: { flexDirection: 'row-reverse' },
});
