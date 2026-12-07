-- GoGol media upload compatibility.
-- The web and Android clients store the original MIME type on each media post.
-- Older posts remain valid: the new column is nullable and existing rows are untouched.

begin;

alter table public.media_posts
  add column if not exists mime_type text;

commit;
