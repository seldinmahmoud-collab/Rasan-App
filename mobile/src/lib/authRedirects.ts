import * as Linking from 'expo-linking';

export const emailConfirmationRedirect = Linking.createURL('auth/callback', { scheme: 'rasan' });

export const passwordRecoveryRedirect = Linking.createURL('auth/reset-password', { scheme: 'rasan' });
