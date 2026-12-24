-- Shopping items set aside for another trip ("Saved for later"). Existing items all stay on the list.
ALTER TABLE shop_items ADD COLUMN later INTEGER NOT NULL DEFAULT 0;
