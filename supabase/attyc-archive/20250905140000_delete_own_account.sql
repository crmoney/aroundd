-- Self-service account deletion with preserved user-generated content.
-- Changes user FKs from CASCADE to SET NULL so reviews, comments, and photos remain
-- after auth.users is removed. Adds delete_own_account() SECURITY DEFINER RPC.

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

SELECT public.replace_user_reference_set_null('public', 'reviews', 'user_id');
SELECT public.replace_user_reference_set_null('public', 'shop_comments', 'user_id');
SELECT public.replace_user_reference_set_null('public', 'shop_photos', 'user_id');
SELECT public.replace_user_reference_set_null('public', 'shops', 'created_by');
SELECT public.replace_user_reference_set_null('public', 'shop_closure_reports', 'reported_by');
SELECT public.replace_user_reference_set_null('public', 'shop_closure_reports', 'reviewed_by');

DROP FUNCTION public.replace_user_reference_set_null(text, text, text);

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;

  DELETE FROM public.profiles WHERE id = uid;

  DELETE FROM auth.users WHERE id = uid;

  IF FOUND THEN
    RETURN;
  END IF;

  RAISE EXCEPTION 'Failed to delete account';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
