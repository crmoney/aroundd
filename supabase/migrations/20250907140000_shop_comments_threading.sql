-- Threaded Q&A replies and question resolution on shop_comments.

ALTER TABLE public.shop_comments
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.shop_comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS resolved boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS shop_comments_shop_parent_idx
  ON public.shop_comments (shop_id, parent_id);

ALTER TABLE public.shop_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can update own shop comments" ON public.shop_comments;
CREATE POLICY "Users can update own shop comments"
  ON public.shop_comments
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own shop comments" ON public.shop_comments;
CREATE POLICY "Users can delete own shop comments"
  ON public.shop_comments
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.prevent_shop_comment_edit_with_replies()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.parent_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.body IS DISTINCT FROM NEW.body THEN
    IF EXISTS (
      SELECT 1
      FROM public.shop_comments
      WHERE parent_id = OLD.id
        AND is_removed = false
    ) THEN
      RAISE EXCEPTION 'This question can''t be edited anymore since it has replies';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shop_comments_prevent_edit_with_replies ON public.shop_comments;

CREATE TRIGGER shop_comments_prevent_edit_with_replies
  BEFORE UPDATE ON public.shop_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_shop_comment_edit_with_replies();
