-- 015: sealed copies. A new copy arrives sealed (redeemed NULL); its owner opens it once (POST /v1/tokens/:id/redeem),
-- which sets redeemed (ms) and writes an events row of kind 'redeem'. Chart services (Billboard / Luminate) count a
-- digital album sold on a store's own site only once the buyer redeems it. Until then the server refuses its audio and files.
ALTER TABLE tokens ADD COLUMN redeemed INTEGER;
-- copies people already had count as opened when they got them, so nobody loses access
UPDATE tokens SET redeemed = minted WHERE redeemed IS NULL;
