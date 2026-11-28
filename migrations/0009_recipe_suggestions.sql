-- Saved "find a similar recipe" results (JSON), so a search you paid for isn't lost when you close the recipe.
ALTER TABLE recipes ADD COLUMN suggestions TEXT;
