CREATE VIEW version_review_progress AS
SELECT f.version_id,
       count(*) FILTER (WHERE r.id IS NULL)::integer AS pending,
       count(*) FILTER (WHERE r.source_review_id IS NULL AND r.action IN ('approve','confirm_absence'))::integer AS approved,
       count(*) FILTER (WHERE r.source_review_id IS NULL AND r.action='correct')::integer AS corrected,
       count(*) FILTER (WHERE r.source_review_id IS NOT NULL)::integer AS carried_over
FROM extracted_values f LEFT JOIN reviews r ON r.value_id=f.id
GROUP BY f.version_id;
