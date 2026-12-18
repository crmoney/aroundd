-- In-app notifications (comment replies, etc.).

CREATE TYPE public.notification_type AS ENUM ('comment_reply');

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type public.notification_type NOT NULL,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  comment_id uuid,
  parent_comment_id uuid
);

CREATE INDEX notifications_user_unread_idx
  ON public.notifications (user_id, read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.notify_shop_comment_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_author uuid;
BEGIN
  IF NEW.parent_id IS NULL OR NEW.is_removed = true THEN
    RETURN NEW;
  END IF;

  SELECT user_id INTO parent_author
  FROM public.shop_comments
  WHERE id = NEW.parent_id;

  IF parent_author IS NULL OR parent_author = NEW.user_id THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    shop_id,
    actor_id,
    comment_id,
    parent_comment_id
  ) VALUES (
    parent_author,
    'comment_reply',
    NEW.shop_id,
    NEW.user_id,
    NEW.id,
    NEW.parent_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shop_comments_notify_reply ON public.shop_comments;

CREATE TRIGGER shop_comments_notify_reply
  AFTER INSERT ON public.shop_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_shop_comment_reply();

CREATE OR REPLACE FUNCTION public.replace_user_reference_set_null(
  p_schema text,
  p_table text,
  p_column text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_constraint record;
BEGIN
  EXECUTE format(
    'ALTER TABLE %I.%I ALTER COLUMN %I DROP NOT NULL',
    p_schema, p_table, p_column
  );

  FOR v_constraint IN
    SELECT
      c.conname,
      nr.nspname AS ref_schema,
      cr.relname AS ref_table
    FROM pg_constraint c
    JOIN pg_class tl ON tl.oid = c.conrelid
    JOIN pg_namespace nl ON nl.oid = tl.relnamespace
    JOIN pg_class cr ON cr.oid = c.confrelid
    JOIN pg_namespace nr ON nr.oid = cr.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.contype = 'f'
      AND nl.nspname = p_schema
      AND tl.relname = p_table
      AND a.attname = p_column
      AND (
        (nr.nspname = 'auth' AND cr.relname = 'users')
        OR (nr.nspname = 'public' AND cr.relname = 'profiles')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      p_schema, p_table, v_constraint.conname
    );
    EXECUTE format(
      'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.%I(id) ON DELETE SET NULL',
      p_schema, p_table, v_constraint.conname, p_column,
      v_constraint.ref_schema, v_constraint.ref_table
    );
  END LOOP;
END;
$$;

SELECT public.replace_user_reference_set_null('public', 'notifications', 'actor_id');

DROP FUNCTION public.replace_user_reference_set_null(text, text, text);
