ALTER TABLE public.shop_visits ADD COLUMN drawing jsonb;
ALTER TABLE public.shop_visits ADD CONSTRAINT shop_visits_drawing_shape CHECK (drawing IS NULL OR (jsonb_typeof(drawing) = 'object' AND pg_column_size(drawing) <= 300000));
