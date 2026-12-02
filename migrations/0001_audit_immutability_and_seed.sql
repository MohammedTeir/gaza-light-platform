-- Gaza Light — custom migration: audit-log immutability + verified seed data.
-- Seed content is limited to facts in the Gaza Light Vetting Packet (Nov 29, 2026).
-- No projects, field updates, or financial figures are seeded: none exist yet,
-- and the platform must never imply otherwise.

-- 1) Append-only audit log ---------------------------------------------------
CREATE TRIGGER IF NOT EXISTS audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint

-- 2) Organization status singleton ------------------------------------------
INSERT OR IGNORE INTO organization_status
  (id, legal_name, legal_form, jurisdiction, wyoming_id, filed_at,
   ein_status, ein_applied_at, exempt_status, bank_account_open, donations_enabled,
   dual_signature_threshold_cents)
VALUES
  (1, 'Gaza Light', 'Public Benefit Nonprofit Corporation', 'State of Wyoming, USA',
   '2026-002138182', '2026-11-19', 'applied', '2026-11-19', 'in_preparation', 0, 0, 100000);
--> statement-breakpoint

-- 3) The six pillars (Orphan Sponsorship is the flagship) --------------------
INSERT OR IGNORE INTO pillars (id, slug, sort_order, is_flagship, icon, title_en, title_ar, summary_en, summary_ar, body_en, body_ar) VALUES
('pil_orphans', 'orphan-sponsorship', 1, 1, 'child',
 'Orphan Sponsorship & Child Well-being',
 'كفالة الأيتام ورعاية الطفل',
 'Our flagship program: steady, dignified support for children who have lost a parent, so they can grow up safe, fed, schooled and cared for.',
 'برنامجنا الرئيسي: دعم ثابت يحفظ الكرامة للأطفال الذين فقدوا أحد والديهم، ليكبروا في أمان، وينالوا الغذاء والتعليم والرعاية.',
 'Sponsorship is designed as a long-term commitment, not a one-off gift. Support will cover the needs a family names first: food, schooling, health care and emotional well-being. Children are never photographed, named or identified publicly. Like every pillar, this program begins only after the legal and banking foundation is complete.',
 'صُمّمت الكفالة لتكون التزامًا طويل الأمد لا عطاءً لمرة واحدة. وتشمل ما تحدده الأسرة أولًا: الغذاء والتعليم والرعاية الصحية والسلامة النفسية. لا نصوّر الأطفال ولا نذكر أسماءهم ولا نكشف هويتهم علنًا. وككل ركائزنا، لا يبدأ هذا البرنامج إلا بعد اكتمال الأساس القانوني والمصرفي.'),
('pil_water', 'clean-water', 2, 0, 'water',
 'Clean Water',
 'المياه النظيفة',
 'Safe drinking water for families and communities, delivered and maintained with local partners.',
 'مياه شرب آمنة للأسر والمجتمعات، تُوفَّر وتُصان بالتعاون مع شركاء محليين.',
 'Planned work includes water distribution and support for purification so that families do not have to choose between water and safety.',
 'يشمل العمل المخطط توزيع المياه ودعم وسائل التنقية، حتى لا تضطر الأسر إلى الاختيار بين الماء والأمان.'),
('pil_food', 'food-security', 3, 0, 'food',
 'Food Security',
 'الأمن الغذائي',
 'Food parcels and nutrition support for families facing hunger, distributed fairly and recorded transparently.',
 'سلال غذائية ودعم تغذوي للأسر التي تواجه الجوع، يُوزَّع بعدل ويُسجَّل بشفافية.',
 'Distributions will be reported in aggregate only, never with recipients'' names or images.',
 'ستُنشر تقارير التوزيع بأرقام إجمالية فقط، دون أسماء المستفيدين أو صورهم.'),
('pil_medical', 'medical-relief', 4, 0, 'medical',
 'Medical Relief',
 'الإغاثة الطبية',
 'Medicines, supplies and access to care for the sick and injured.',
 'أدوية ومستلزمات طبية وإتاحة الرعاية للمرضى والمصابين.',
 'Medical relief will focus on essential medicines, supplies and connecting patients with care.',
 'ستركّز الإغاثة الطبية على الأدوية الأساسية والمستلزمات وربط المرضى بالرعاية.'),
('pil_shelter', 'shelter-warmth', 5, 0, 'shelter',
 'Shelter & Warmth',
 'المأوى والدفء',
 'Shelter, bedding and winter relief so families can stay dry and warm through the cold months.',
 'مأوى وأغطية وإغاثة شتوية لتبقى الأسر في دفء وجفاف خلال الأشهر الباردة.',
 'Includes seasonal winter relief: blankets, warm clothing and weatherproofing.',
 'يشمل الإغاثة الشتوية الموسمية: البطانيات والملابس الدافئة والحماية من الطقس.'),
('pil_education', 'education-livelihoods', 6, 0, 'education',
 'Education & Livelihoods',
 'التعليم وسُبل العيش',
 'Learning for children and paths back to work for adults, helping move families from relief toward restoration.',
 'التعليم للأطفال وسُبل العودة إلى العمل للكبار، للانتقال بالأسر من الإغاثة إلى التعافي.',
 'This pillar carries the third word of our vision, restoration: rebuilding the means for families to provide for themselves.',
 'تحمل هذه الركيزة الكلمة الثالثة من رؤيتنا، التعافي: إعادة بناء قدرة الأسر على إعالة نفسها.');
--> statement-breakpoint

-- 4) Crypto networks — all disabled, no receiving addresses (no custody before EIN + bank).
INSERT OR IGNORE INTO crypto_networks (id, enabled, min_confirmations) VALUES
('bitcoin', 0, 2), ('ethereum', 0, 12), ('solana', 0, 1), ('polygon', 0, 64),
('arbitrum', 0, 1), ('bsc', 0, 15), ('tron', 0, 20);
