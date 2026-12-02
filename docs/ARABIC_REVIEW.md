# Arabic copy review — 2026-12-02

Scope: every Arabic string in the project. That covers the public site (`src/i18n/dictionaries/ar.ts`), the
governance portal (`src/i18n/admin/ar.ts`), board data (`src/lib/org.ts`), seeded pillar text (`migrations/`),
the one-time email (`src/server/services/notice.ts`), and DESIGN.md §11.

The review was done by Claude, not a native speaker. It fixes clear errors, but the decisions at the end
belong to the board, ideally with Khdair K. K. Abudaqqa's review.

## Corrections made

| Where | Before | After | Why |
|---|---|---|---|
| Verification → how to verify | وزير خارجية ولاية وايومنغ | مكتب سكرتير ولاية وايومنغ (Secretary of State) | Mistranslation. A US state's Secretary of State keeps business filings; "وزير الخارجية" means foreign minister |
| Timeline, verification source | عقود التأسيس (plural) | عقد التأسيس | Standard legal term for the Articles of Incorporation |
| Verification label | الولاية القضائية | جهة التأسيس | The field shows where the corporation was formed, not a court jurisdiction |
| Treasurer (timeline, controls, board) | وافق كينيث بيكر في … | قَبِل كينيث بيكر المهمة في … | «وافق» needs an object in Arabic; the sentence was incomplete |
| Verification intro | لأي شريك أو جهة أو جهة مجتمعية | لأي شريك أو هيئة أو جهة مجتمعية | Repeated word |
| Verification source note | أورين ب. جانيس الأب | adds (Orren P. Janis Sr.) | Lets readers match the name to the legal documents |
| Waitlist success | إن كان هذا العنوان قادرًا على استقبال البريد… | إن كان العنوان صحيحًا، فستصلك منّا رسالة واحدة… | The literal translation read unnaturally |
| Card payment redirect | جارٍ التحويل… | جارٍ الانتقال إلى صفحة الدفع… | «التحويل» reads as a money transfer |
| Crypto form | الأصل | العملة | Clearer for donors |
| Crypto help | على السلسلة | على الشبكة | Plainer wording |
| Contact | الهاتف (عام، يُجاب على مدار الساعة) | الهاتف (للعموم، نردّ على مدار الساعة) | Natural phrasing |
| Flagship pillar body (D1, migration 0004) | وتشمل… | وستشمل… | Planned support (the English says "will cover"); no program exists yet |
| Admin counts and progress | أُرسلت {n} رسالة, {n} مشترك, ({n} سجل) | «label: {n}» forms | Arabic number–noun agreement changes with n; "label: number" is correct for every count |
| Admin | سقف النشر · تحقّق على السلسلة | إعداد النشر · تحقّق على الشبكة | Clarity |
| Diacritics | تحقّق منا, أشد | تحقَّق منّا, أشدّ | Shadda where meaning depends on it |
| `501(c)(3)` everywhere in Arabic | parentheses scrambled by bidi | wrapped in Unicode isolates | Rendering fix (earlier commit) |
| "public charity" claims | جمعية خيرية عامة معتمدة | معترف بها… كمنظمة معفاة من الضرائب بموجب البند 501(c)(3) | Legal accuracy (earlier commit) |

## Decisions for the board (not errors)

1. **Arabic name.** The site transliterates the legal name as «غزة لايت». A translated name such as «نور غزة»
   would read more naturally, but the legal name is "Gaza Light". If the board adopts an official Arabic name,
   change it in `ar.ts` (it appears as «غزة لايت» throughout).
2. **Vision word "Restoration".** The current word is «تعافٍ» (recovery). Alternatives: «إعمار» (rebuilding)
   or «نهوض» (rising). It appears in the hero, page titles and `org.ts`.
3. **Confirmation phrase for opening donations:** «أؤكد استيفاء المتطلبات القانونية». The server accepts it
   letter for letter. If the wording changes, update `src/lib/confirm.ts` (UI and server read the same constant).
4. **"Orphan."** In Arabic usage «يتيم» usually means a child who has lost their father. The flagship text says
   «الذين فقدوا أحد والديهم» (lost a parent), which matches the English. Confirm this is the intended scope.

## Still recommended

A native speaker should read the pages in place: the home, verification and giving-status pages, and the
admin portal. Most problems that remain will only show in context.
