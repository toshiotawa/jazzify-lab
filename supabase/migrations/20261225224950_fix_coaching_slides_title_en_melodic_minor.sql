-- Replace leaked Japanese 'メロディックマイナー' with 'Melodic Minor' in coaching_slides.title_en (24 rows).
UPDATE public.coaching_slides
SET title_en = regexp_replace(title_en, '([A-G][b#]?)メロディックマイナー', '\1 Melodic Minor', 'g')
WHERE title_en LIKE '%メロディックマイナー%';
