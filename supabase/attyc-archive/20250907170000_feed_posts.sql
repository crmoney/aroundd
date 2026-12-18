-- Feed posts and flat comments.

CREATE TABLE public.feed_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_id uuid REFERENCES public.shops(id) ON DELETE SET NULL,
  photo_url text,
  price numeric(10, 2),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_removed boolean NOT NULL DEFAULT false,
  CONSTRAINT feed_posts_body_not_blank CHECK (btrim(body) <> '')
);

CREATE INDEX feed_posts_created_at_idx
  ON public.feed_posts (created_at DESC)
  WHERE is_removed = false;

CREATE INDEX feed_posts_user_id_idx
  ON public.feed_posts (user_id, created_at DESC);

CREATE TABLE public.feed_post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feed_post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_removed boolean NOT NULL DEFAULT false,
  CONSTRAINT feed_post_comments_body_not_blank CHECK (btrim(body) <> '')
);

CREATE INDEX feed_post_comments_post_created_at_idx
  ON public.feed_post_comments (feed_post_id, created_at ASC)
  WHERE is_removed = false;

ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_post_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read feed posts"
  ON public.feed_posts
  FOR SELECT
  USING (is_removed = false);

CREATE POLICY "Users can create feed posts"
  ON public.feed_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authors can update own feed posts"
  ON public.feed_posts
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Anyone can read feed post comments"
  ON public.feed_post_comments
  FOR SELECT
  USING (
    is_removed = false
    AND EXISTS (
      SELECT 1
      FROM public.feed_posts
      WHERE id = feed_post_id
        AND is_removed = false
    )
  );

CREATE POLICY "Users can create feed post comments"
  ON public.feed_post_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.feed_posts
      WHERE id = feed_post_id
        AND is_removed = false
    )
  );

CREATE POLICY "Authors can update own feed post comments"
  ON public.feed_post_comments
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'feed-posts',
  'feed-posts',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Feed post images are publicly accessible"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'feed-posts');

CREATE POLICY "Users can upload feed post images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'feed-posts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can update own feed post images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'feed-posts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete own feed post images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'feed-posts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

ALTER TYPE public.content_report_type ADD VALUE IF NOT EXISTS 'feed_post';
ALTER TYPE public.content_report_type ADD VALUE IF NOT EXISTS 'feed_post_comment';

ALTER TABLE public.content_reports
  ALTER COLUMN shop_id DROP NOT NULL;
