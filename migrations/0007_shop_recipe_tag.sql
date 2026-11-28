-- Items added from a recipe remember which recipe they are for (title copied, so it survives renames/deletes).
ALTER TABLE shop_items ADD COLUMN recipe_title TEXT;
