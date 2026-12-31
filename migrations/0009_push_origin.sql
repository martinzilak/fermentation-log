-- Where the device opened the app: a push names the full address of the screen it opens.
ALTER TABLE push_subscriptions ADD COLUMN origin TEXT;
