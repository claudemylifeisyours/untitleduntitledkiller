// Makes the Ed25519 key pair that signs tokens.
// The private key goes into the Worker as a secret (wrangler secret put TOKEN_KEY); it is never committed.
// The public key goes into the app, which uses it to check certificates.
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const priv = await crypto.subtle.exportKey('jwk', privateKey), pub = await crypto.subtle.exportKey('jwk', publicKey);
console.log('PRIVATE (secret TOKEN_KEY, keep it out of git):\n' + JSON.stringify(priv));
console.log('\nPUBLIC (put in the app):\n' + JSON.stringify({ kty: pub.kty, crv: pub.crv, x: pub.x }));
