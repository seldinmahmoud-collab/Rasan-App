import type { CountryCode } from './types';

export type Country = {
  name: string;
  flag: CountryCode;
};

export const marketplaceCountries: readonly Country[] = [
  { name: 'United Arab Emirates', flag: 'AE' },
  { name: 'Saudi Arabia', flag: 'SA' },
  { name: 'Qatar', flag: 'QA' },
  { name: 'Bahrain', flag: 'BH' },
  { name: 'Kuwait', flag: 'KW' },
  { name: 'Oman', flag: 'OM' },
];
