-- What a key may do, per area, as a member's grants are: {"shiurim":"direct","notices":"approval",…}. Null = the
-- older keys' `scopes` and `mode`. Either way it is cut, when used, to what the key's maker may do.
ALTER TABLE connections ADD COLUMN levels TEXT;
