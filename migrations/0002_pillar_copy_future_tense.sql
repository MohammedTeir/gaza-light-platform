-- No program has started yet: pillar summaries must describe planned work,
-- not imply existing operations or partners.
UPDATE pillars SET
  summary_en = 'Safe drinking water for families and communities, to be delivered with local partners once programs begin.',
  summary_ar = 'مياه شرب آمنة للأسر والمجتمعات، ستُوفَّر بالتعاون مع شركاء محليين حين تبدأ البرامج.'
WHERE id = 'pil_water';
--> statement-breakpoint
UPDATE pillars SET
  summary_en = 'Food parcels and nutrition support for families facing hunger, to be distributed fairly and recorded transparently.',
  summary_ar = 'سلال غذائية ودعم تغذوي للأسر التي تواجه الجوع، ستُوزَّع بعدل وتُسجَّل بشفافية.'
WHERE id = 'pil_food';
