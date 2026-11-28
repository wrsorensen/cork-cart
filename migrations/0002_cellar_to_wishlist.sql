-- Cellar removed from the app: unrated cellar bottles become wishlist items.
UPDATE wines SET status = 'wishlist' WHERE status = 'cellar';
