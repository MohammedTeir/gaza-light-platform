/**
 * Authoritative organizational facts, transcribed from the Gaza Light
 * Vetting Packet ("Organization Summary — For Verification", Nov 29, 2026,
 * and the Wyoming Articles / Certificate of Incorporation, filed Nov 19, 2026).
 *
 * Mutable legal milestones (EIN, 501(c)(3), bank account, donation gate) live
 * in the `organization_status` D1 row so the board can update them without a
 * deploy. Everything here is fixed public record.
 *
 * Deliberately NOT included: the incorporator's personal email/phone printed
 * on the filing, and anything from Form SS-4 (contains a personal SSN).
 */
export const ORG = {
  legalName: 'Gaza Light',
  legalForm: { en: 'Public Benefit Nonprofit Corporation', ar: 'مؤسسة غير ربحية للنفع العام' },
  jurisdiction: { en: 'State of Wyoming, USA', ar: 'ولاية وايومنغ، الولايات المتحدة الأمريكية' },
  wyomingId: '2026-002138182',
  filedAt: '2026-11-19',
  filedTime: '3:19 PM',
  verifyUrl: 'https://wyobiz.wyo.gov/Business/FilingSearch.aspx',
  vision: { en: ['Hope', 'Relief', 'Restoration'], ar: ['أمل', 'إغاثة', 'تعافٍ'] },
  registeredAgent: {
    name: 'Orren P. Janis Sr.',
    address: '81 Gabes Rd #Kinnear 67 (#K67), Riverton, WY 82501, USA',
  },
  mailingAddress: 'PO Box 67, Kinnear, WY 82516, USA',
  website: 'gazalight.org',
  phone: { display: '+1 (307) 288-2389', tel: '+13072882389' },
  emails: { general: 'contact@gazalight.org', president: 'orren@gazalight.org' },
  dualSignatureThresholdUsd: 1000,
  treasurerAgreedAt: '2026-11-26',
  packetDate: '2026-11-29',
} as const;

export type BoardMember = {
  name: string;
  role: { en: string; ar: string };
  location: { en: string; ar: string };
  note?: { en: string; ar: string };
};

/** Directors hold equal standing: one director, one vote. Titles are administrative. */
export const BOARD: readonly BoardMember[] = [
  {
    name: 'Orren P. Janis Sr.',
    role: { en: 'President & Registered Agent', ar: 'الرئيس والوكيل المسجَّل' },
    location: { en: 'Riverton, Wyoming, USA', ar: 'ريفرتون، وايومنغ، الولايات المتحدة' },
  },
  {
    name: 'Khdair K. K. Abudaqqa',
    role: { en: 'Vice President · Founder', ar: 'نائب الرئيس · المؤسس' },
    location: { en: 'Khan Younis, Gaza', ar: 'خان يونس، غزة' },
  },
  {
    name: 'Travis Coy',
    role: { en: 'Secretary', ar: 'أمين السر' },
    location: { en: 'Lander, Wyoming, USA', ar: 'لاندر، وايومنغ، الولايات المتحدة' },
  },
  {
    name: 'Kenneth Baker',
    role: { en: 'Treasurer · Second authorized signer', ar: 'أمين الصندوق · المفوَّض الثاني بالتوقيع' },
    location: { en: 'United States', ar: 'الولايات المتحدة' },
    note: { en: 'Agreed November 26, 2026', ar: 'وافق في 26 نوفمبر 2026' },
  },
] as const;

/** Documents that are board records and are never published. */
export const CONFIDENTIAL_RECORDS = {
  en: ['Bylaws', 'Board minutes', 'Banking documents', 'Tax filings', 'Form SS-4 (never shared: contains a personal SSN)'],
  ar: ['النظام الداخلي', 'محاضر مجلس الإدارة', 'المستندات المصرفية', 'الإقرارات الضريبية', 'نموذج SS-4 (لا يُشارك أبدًا لاحتوائه على رقم ضمان اجتماعي شخصي)'],
} as const;
