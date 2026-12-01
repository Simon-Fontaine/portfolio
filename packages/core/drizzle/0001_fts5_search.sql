-- Accent-insensitive FTS5 full-text search index across applications, companies, and activities.
CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
  entity_type UNINDEXED,
  entity_id UNINDEXED,
  title,
  subtitle,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);
