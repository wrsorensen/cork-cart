-- Which Recipes section a recipe lives in: 'kitchen' or 'bbq' (BBQ & Smoker). Existing recipes stay in Kitchen.
ALTER TABLE recipes ADD COLUMN kind TEXT NOT NULL DEFAULT 'kitchen';
