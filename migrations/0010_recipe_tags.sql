-- Short searchable tags per recipe (JSON array), e.g. ["pasta","italian","dinner"]. Auto-suggested, editable.
ALTER TABLE recipes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
