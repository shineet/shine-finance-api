// Photos for Aura. Run: node test/photos.test.mjs
import assert from 'node:assert/strict';
import { validateImages, userContent, defaultQuestion, IMAGES } from '../lib/photos.js';

let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const jpeg = (size = 100) => { const b = Buffer.alloc(size, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b.toString('base64'); };
const img = (data = jpeg()) => ({ mediaType: 'image/jpeg', data });

ok('none is fine', () => { assert.equal(validateImages(undefined), null); assert.equal(validateImages([]), null); });
ok('one to three JPEGs pass', () => { assert.equal(validateImages([img()]), null); assert.equal(validateImages([img(), img(), img()]), null); });
ok('four are refused', () => assert.match(validateImages([img(), img(), img(), img()]), /at most 3/));
ok('a PNG labelled JPEG is refused', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]).toString('base64');
  assert.match(validateImages([img(png)]), /must be image\/jpeg/);
});
ok('another media type is refused', () => assert.match(validateImages([{ mediaType: 'image/png', data: jpeg() }]), /image\/jpeg/));
ok('extra keys are refused', () => assert.match(validateImages([{ ...img(), url: 'x' }]), /mediaType and data only/));
ok('not base64 is refused', () => assert.match(validateImages([img('@@@@')]), /base64/));
ok('too large is refused', () => assert.match(validateImages([img(jpeg(IMAGES.bytesEach + 3))]), /too large/));
ok('too large together is refused', () => assert.match(validateImages([img(jpeg(1_400_000)), img(jpeg(1_400_000)), img(jpeg(1_400_000))]), /together/));
ok('not a list is refused', () => assert.match(validateImages('x'), /list/));
ok('photos go before the words', () => {
  const c = userContent('Is this bill right?', [img()]);
  assert.equal(c.length, 2); assert.equal(c[0].type, 'image'); assert.equal(c[0].source.media_type, 'image/jpeg'); assert.deepEqual(c[1], { type: 'text', text: 'Is this bill right?' });
});
ok('no photos keeps the plain question', () => assert.equal(userContent('Hi', []), 'Hi'));
ok('a photo alone gets a question', () => { assert.match(defaultQuestion(1), /this photo/); assert.match(defaultQuestion(2), /these photos/); });
console.log(`${n} passed`);
