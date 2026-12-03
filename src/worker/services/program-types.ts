// Both projections use the parent alias from the calling query.
export const revisionTypesSql = '(SELECT json_group_array(type ORDER BY position) FROM revision_additional_types WHERE revision_id=r.id)';
export const customTypesSql = '(SELECT json_group_array(type ORDER BY position) FROM program_item_additional_types WHERE item_id=pi.id)';
