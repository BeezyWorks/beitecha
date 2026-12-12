-- What a member's assistant may do, per area: {"minyanim":"direct","shiurim":"approval",…}. Null = the defaults (the
-- connection's own scopes and mode). "direct" goes live, "approval" waits for a gabbai, an area left out is not allowed.
ALTER TABLE members ADD COLUMN mcp_grants TEXT;
-- The same, chosen when the owner invites someone; copied onto the member when they accept.
ALTER TABLE invites ADD COLUMN mcp_grants TEXT;
