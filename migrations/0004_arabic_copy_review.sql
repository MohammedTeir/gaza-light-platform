-- Arabic copy review: the flagship body must describe planned support (future tense),
-- matching the English "Support will cover…".
UPDATE pillars SET
  body_ar = 'صُمّمت الكفالة لتكون التزامًا طويل الأمد لا عطاءً لمرة واحدة. وستشمل ما تحدده الأسرة أولًا: الغذاء والتعليم والرعاية الصحية والسلامة النفسية. لا نصوّر الأطفال ولا نذكر أسماءهم ولا نكشف هويتهم علنًا. وككل ركائزنا، لا يبدأ هذا البرنامج إلا بعد اكتمال الأساس القانوني والمصرفي.'
WHERE id = 'pil_orphans';
