import type { MessageKey } from './t.ts';

/**
 * Khmer lines shown above the English copy. Unchecked: copied from the team's Figma prototype and
 * docs/mockups/redesign-v3.html. A native speaker must review these before showing the bank.
 * A key without an entry here shows English only.
 */
export const km: Partial<Record<MessageKey, string>> = {
  'welcome.title': 'បើកគណនី',
  'welcome.step1': 'ទូរស័ព្ទ',
  'welcome.step2': 'អត្តសញ្ញាណប័ណ្ណ',
  'welcome.step3': 'មុខរបស់អ្នក',
  'welcome.start': 'ចាប់ផ្តើម',
  'phone.title': 'លេខទូរស័ព្ទ',
  'docType.idCard': 'អត្តសញ្ញាណប័ណ្ណ',
  'docType.passport': 'លិខិតឆ្លងដែន',
  'common.continue': 'បន្ត',
  'confirm.title': 'ត្រឹមត្រូវទេ',
  'confirm.rescan': 'ថតម្តងទៀត',
  'scan.holdStill': 'កុំកម្រើក',
  'scan.glare': 'ពន្លឺចាំង',
  'scan.manual': 'ថតខ្លួនឯង',
  'selfie.title': 'មើលកាមេរ៉ា',
  'about.province': 'ខេត្ត',
  'about.job': 'ការងារ',
  'about.purpose': 'ប្រើសម្រាប់',
  'status.inReview.title': 'កំពុងពិនិត្យ',
  'status.rejected.title': 'មិនអាចបើកបាន',
  'status.tryAnother': 'ប្រើប័ណ្ណផ្សេង',
  'status.approved.title': 'រួចរាល់',
  'common.gotIt': 'យល់ហើយ',
};
