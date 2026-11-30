-- Star = "try soon". Starred recipes sort to the top of the Recipes list. One shared star for both people.
ALTER TABLE recipes ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;
