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

## Governance portal (admin) — in-browser review

I checked every tab, form and table in Arabic in a real browser, then ran axe (0 violations) and an overflow
check (none) on each tab.

| Where | Problem | Fix |
|---|---|---|
| Pillars / Projects / Updates / Reports tables | The "Title" column always showed the English title | Shows the Arabic title in the Arabic UI |
| Audit log → action | Raw codes (`auth.login`, `project.update`) | Arabic label («تسجيل دخول», «تعديل مشروع»); the code stays underneath as a technical reference |
| Audit log → entity | Raw table names (`admin_users`) | «المستخدمون», «المشاريع», … |
| Audit log → change | Raw JSON that overflowed into other columns | Field-by-field «الحقل: القديم ← الجديد» with Arabic field names; raw JSON in a collapsible, contained box |
| Audit log → time | Date wrapped across three lines | Date and time on two fixed lines |
| Form validation errors | Field names in Arabic, but the reason in English ("lowercase-kebab-case", "Too small") | Reason in Arabic («أحرف إنجليزية صغيرة وأرقام وشرطات فقط», «فارغ أو قصير جدًا»), including the custom rules (spent vs allocated, report totals, date order) |
| Project milestones | Status had to be typed as English codes inside an Arabic label | Accepts «لم تبدأ / قيد التنفيذ / مكتملة» (or the codes), and shows saved milestones in Arabic |
| Crypto verification results | English sentences from the server | Translated, including messages with variables (confirmations, asset, status). The database keeps the English original as the audit record |
| Crypto transactions header | «الشبكة / الأصل» | «الشبكة / العملة» (same term as the public site) |
| Users → 2FA column | «خطوتان» | «التحقق بخطوتين» |
| Role "viewer" | «مُطّلع» | «اطّلاع فقط» |

Tests now fail if a fixed server verification message or an audit action has no English and Arabic label.

Kept in Latin script on purpose: emails, URL names (slugs), coin symbols (BTC, USDC), user IDs, and the
"English" language label.

## Decisions for the board (not errors)

1. **Arabic name: decided «ضوء غزة»** (owner, 2026-12-03). It replaced the transliteration «غزة لايت» across
   the site, the portal, page titles and the donations-open email. The legal name stays "Gaza Light", and it is
   shown beside the Arabic name where identity matters: the about text, the footer, the email footer, and the
   verification search hint. «ضوء» is masculine, so where a sentence used a feminine verb or «ليست», the text now
   reads «مؤسسة «ضوء غزة»» (for example «تأسست مؤسسة «ضوء غزة»»), which keeps the agreement correct.
2. **Vision word "Restoration".** The current word is «تعافٍ» (recovery). Alternatives: «إعمار» (rebuilding)
   or «نهوض» (rising). It appears in the hero, page titles and `org.ts`.
3. **Confirmation phrase for opening donations:** «أؤكد استيفاء المتطلبات القانونية». The server accepts it
   letter for letter. If the wording changes, update `src/lib/confirm.ts` (UI and server read the same constant).
4. **"Orphan."** In Arabic usage «يتيم» usually means a child who has lost their father. The flagship text says
   «الذين فقدوا أحد والديهم» (lost a parent), which matches the English. Confirm this is the intended scope.

## Still recommended

A native speaker should read the pages in place: the home, verification and giving-status pages, and the
admin portal. Most problems that remain will only show in context.
