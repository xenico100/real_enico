// The corridor's photos. Dozens arriving together used to be decoded and uploaded in the same frame, which froze it.
// Now they download nearest first, decode off the main thread, and reach the GPU one per frame.
import * as THREE from './vendor/three.module.js';

const DOWNLOADS_AT_ONCE = 6;
const DECODED_AT_ONCE = 4; // decoded photos are large, so only a few wait for their upload
const HIT_TEST_WIDTH = 128;
const ANISOTROPY = 4;
const SLOW_FRAME_SECONDS = 0.025;

async function download(url, urgent) {
  const response = await fetch(url, { priority: urgent ? 'high' : 'low' });
  if (!response.ok) throw new Error(`Photo ${response.status}`);
  return response.blob();
}

/** The photo in the layout the GPU takes, and a small copy that stays in memory to tell cloth from gaps under the pointer. */
async function decode(blob) {
  try {
    return await Promise.all([
      createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
      createImageBitmap(blob, { resizeWidth: HIT_TEST_WIDTH }),
    ]);
  } catch { // browsers without these options
    const image = new Image(), url = URL.createObjectURL(blob);
    image.src = url;
    await image.decode().finally(() => URL.revokeObjectURL(url));
    return [image, image];
  }
}

function emptyTexture() {
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = ANISOTROPY;
  // Uploaded as decoded, top row first, and turned upright by the texture's own transform.
  texture.flipY = false;
  texture.repeat.y = -1;
  texture.offset.y = 1;
  return texture;
}

/**
 * distanceTo(index) is how far ahead the photo hangs; only photos within `reach` are decoded and uploaded.
 * onSize(index, width, height) runs just before a photo is shown, onMissing(index) when it cannot be.
 */
export function createPhotos({ urls, renderer, distanceTo, reach, onSize, onMissing }) {
  const photos = urls.map((url, index) => ({ index, url, state: 'waiting', texture: emptyTexture(), blob: null, decoded: null }));
  const inState = state => photos.filter(photo => photo.state === state);
  const nearest = (candidates, limit = Infinity) => candidates
    .map(photo => ({ photo, distance: distanceTo(photo.index) }))
    .filter(({ distance }) => distance <= limit)
    .sort((a, b) => a.distance - b.distance)[0]?.photo;

  const giveUp = (photo, error) => {
    photo.state = 'missing';
    console.warn('Corridor photo unavailable:', photo.url, error);
    onMissing(photo.index);
  };

  function downloadMore() {
    while (inState('downloading').length < DOWNLOADS_AT_ONCE) {
      const photo = nearest(inState('waiting'));
      if (!photo) return;
      photo.state = 'downloading';
      download(photo.url, photo.index === 0)
        .then(blob => { photo.blob = blob; photo.state = 'stored'; })
        .catch(error => giveUp(photo, error))
        .finally(downloadMore);
    }
  }

  function decodeMore() {
    while (inState('decoding').length + inState('decoded').length < DECODED_AT_ONCE) {
      const photo = nearest(inState('stored'), reach);
      if (!photo) return;
      photo.state = 'decoding';
      decode(photo.blob)
        .then(decoded => { photo.decoded = decoded; photo.state = 'decoded'; })
        .catch(error => giveUp(photo, error))
        .finally(() => { photo.blob = null; });
    }
  }

  function upload(photo) {
    const { texture, decoded: [full, small] } = photo;
    onSize(photo.index, full.width, full.height);
    texture.image = full;
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    texture.image = small;
    if (full !== small) full.close();
    photo.decoded = null;
    photo.state = 'shown';
  }

  let rested = true;
  downloadMore();
  return {
    textures: photos.map(photo => photo.texture),
    isShown: index => photos[index]?.state === 'shown',
    /** Once per frame, with the seconds the last one took: a frame that ran long is followed by one without an upload. */
    update(dt) {
      const photo = rested || dt < SLOW_FRAME_SECONDS ? nearest(inState('decoded')) : null;
      if (photo) upload(photo);
      rested = !photo;
      decodeMore();
    },
  };
}
